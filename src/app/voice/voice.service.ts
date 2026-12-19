import { Injectable, computed, inject, signal } from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { ClaudeAssistantService } from '../services/claude-assistant.service';
import { VoiceActions } from './voice-actions.service';
import { soundAlike } from './voice-sound';
import { VoiceSemantics } from './voice-semantics.service';
import { VoiceRegistry } from './voice-registry.service';
import { VoiceLang, VoiceStep, VoiceSuggestion, normalize } from './voice-parser';
import { WhisperService } from './whisper.service';
import { ServerSpeech } from './server-speech.service';
import { claudeRequest } from './voice-claude';

export type VoicePhase = 'idle' | 'listening' | 'transcribing' | 'review' | 'running' | 'done' | 'nomatch' | 'error' | 'claude';

/** A failure a command wants to explain in the bar: a translation key and its parameters. */
export class VoiceError extends Error {
  constructor(readonly key: string, readonly params: Record<string, string | number> = {}) { super(key); }
}

const YES = new Set(['confirm', 'yes', 'ok', 'okay', 'go ahead', 'do it', 'confirme', 'confirmer', 'oui', 'd accord', 'vas y', 'valide', 'valider']);
const NO = new Set(['cancel', 'no', 'stop', 'never mind', 'annule', 'annuler', 'non', 'laisse tomber']);
const MIN_KEY = 'bento_next_voice_minimized';

/** Push-to-talk voice commands: record, transcribe (on the server when it is set up, else with Whisper here), match against the command list, run. */
@Injectable({ providedIn: 'root' })
export class VoiceService {
  private whisper = inject(WhisperService);
  private server = inject(ServerSpeech);
  private registry = inject(VoiceRegistry);
  private i18n = inject(TranslationService);
  private semantics = inject(VoiceSemantics);
  readonly claude = inject(ClaudeAssistantService);

  readonly phase = signal<VoicePhase>('idle');
  readonly transcript = signal('');
  readonly steps = signal<VoiceStep[]>([]);
  readonly suggestions = signal<VoiceSuggestion[]>([]);
  readonly panel = signal(false);
  readonly minimized = signal(this.read());
  /** Translation key and parameters of the line shown for an error or an unmatched sentence. */
  /** The sentence a command was matched as, when it is not word for word what was said. */
  readonly understood = signal<string | null>(null);
  readonly note = signal<{ key: string; params?: Record<string, string | number> } | null>(null);

  readonly lang = computed<VoiceLang>(() => (this.i18n.currentLang() === 'fr' ? 'fr' : 'en'));
  readonly levels = this.whisper.levels;
  readonly recording = this.whisper.recording;
  readonly model = this.whisper.model;
  readonly progress = this.whisper.progress;

  private held = false;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(VoiceActions);
    // Claude opens pages through the bar's own navigation commands, so it reaches only pages this user may see.
    const pages = () => this.registry.available().filter(c => c.target && c.id.startsWith('nav.') && !c.id.endsWith('.period'));
    this.claude.connectPages(
      () => { const g = this.registry.grammar(); return pages().map(c => ({ id: c.id, name: g.example(c, 'en') })); },
      async id => { const c = pages().find(x => x.id === id); if (c) await c.run(this.registry.context(), {}); },
    );
    // Claude may also have the bar's commands run, never those that delete, send, email or record a payment.
    const NOT_FOR_CLAUDE = /\b(delete|remove|send|sends|email|e-mail|mail|pay|paid|payment|payments|transfer|declare|file)\b/;
    this.claude.connectCommands(
      () => {
        const g = this.registry.grammar();
        // Commands that save are left out: on the screen, saving is the person's own press.
        return [...new Set(this.registry.available().filter(c => !c.writes).map(c => g.example(c, 'en')).filter(e => !NOT_FOR_CLAUDE.test(e)))];
      },
      async sentence => {
        // Only a sentence the bar understands word for word, made only of allowed commands, is run.
        const parsed = this.registry.grammar().parse(sentence, 'en');
        const g = this.registry.grammar();
        if (parsed.unmatched !== null || !parsed.steps.length
          || parsed.steps.some(st => st.command.writes || NOT_FOR_CLAUDE.test(g.example(st.command, 'en')))) return false;
        await this.handle(sentence);
        return true;
      },
    );
    this.registry.provide({
      'voice.help': () => this.help(),
      'voice.minimize': () => this.setMinimized(true),
    }, true);
  }

  private read(): boolean { try { return localStorage.getItem(MIN_KEY) === '1'; } catch { return false; } }
  setMinimized(v: boolean): void {
    this.minimized.set(v);
    if (v) this.panel.set(false);
    try { localStorage.setItem(MIN_KEY, v ? '1' : '0'); } catch { /* private mode */ }
  }

  /** Push-to-talk down. */
  async press(): Promise<void> {
    if (this.held || this.phase() === 'listening' || this.phase() === 'transcribing' || this.phase() === 'running' || this.claude.busy()) return;
    this.held = true;
    if (this.resetTimer) clearTimeout(this.resetTimer);
    if (this.minimized()) this.setMinimized(false);
    if (!WhisperService.supported()) { this.held = false; return this.fail('nx.voice.unsupported'); }
    const before = this.phase();
    this.note.set(null);
    this.phase.set('listening');
    // The similarity model loads while the first sentence is spoken; it is only needed when no phrasing matches.
    void this.semantics.prepare(this.registry.grammar(), this.lang()).catch(() => undefined);
    try {
      await this.whisper.start(!this.server.available());
      // Released before the microphone opened: nothing to transcribe.
      if (!this.held) { this.whisper.release(); this.phase.set(before === 'review' || before === 'claude' ? before : 'idle'); }
    } catch {
      this.held = false;
      this.whisper.release();
      this.fail('nx.voice.micDenied');
    }
  }

  /** Push-to-talk up. */
  async release(): Promise<void> {
    if (!this.held) return;
    this.held = false;
    if (this.phase() !== 'listening') return;
    const pending = this.steps().length > 0 && this.panel();
    this.phase.set('transcribing');
    try {
      const audio = await this.whisper.stop();
      if (!audio) { this.phase.set(pending ? 'review' : this.claude.phase() !== 'idle' ? 'claude' : 'idle'); return; }
      await this.handle(await this.recognise(audio), pending);
    } catch {
      this.fail(this.whisper.model() === 'failed' ? 'nx.voice.modelFailed' : 'nx.voice.failed');
    }
  }

  /** What was said: from the server when it transcribes for this person, from Whisper otherwise or when that fails. */
  private async recognise(audio: Float32Array): Promise<string> {
    const lang = this.i18n.currentLang();
    if (this.server.available()) {
      try { return await this.server.transcribe(audio, lang); } catch { /* Whisper takes over */ }
    }
    return this.whisper.transcribe(audio, lang === 'fr' ? 'french' : lang === 'en' ? 'english' : null);
  }

  /** Matches a sentence and runs it, or asks for the confirm when it changes data. */
  async handle(raw: string, pending = false): Promise<void> {
    // Whisper writes bracketed notes such as [BLANK_AUDIO] for silence.
    const text = raw.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) { this.transcript.set(''); this.phase.set(pending ? 'review' : 'idle'); return; }
    const said = normalize(text);
    if (pending && YES.has(said)) return this.confirm();
    if (pending && NO.has(said)) return this.cancel();
    // Claude's proposal is answered by voice as well as with its buttons.
    if (this.claude.awaitingConfirm() && YES.has(said)) return this.confirmClaude();
    // "Cancel" drops a proposal, stops Claude mid-request, or closes its answer.
    if (this.claude.phase() !== 'idle' && NO.has(said)) return this.closeClaude();
    const grammar = this.registry.grammar();
    const forClaude = claudeRequest(text);
    if (forClaude !== null) {
      // "Bento, open the customers": a command the bar knows runs as one; Claude cannot open pages.
      const known = forClaude ? grammar.parse(forClaude, this.lang()) : null;
      if (known && known.unmatched === null && known.steps.length) return this.handle(forClaude, pending);
      if (!this.claude.usable()) { this.transcript.set(text); return this.fail('nx.claude.err.off'); }
      return forClaude ? this.askClaude(forClaude) : this.fail('nx.claude.err.empty');
    }
    // A command takes the bar over from Claude's last answer.
    if (this.claude.phase() === 'answered' || this.claude.phase() === 'error') { this.claude.dismiss(); this.panel.set(false); }
    this.transcript.set(text);
    this.understood.set(null);
    let parsed = grammar.parse(text, this.lang());
    if (parsed.unmatched !== null || !parsed.steps.length) {
      // No phrasing fits word for word: compare by meaning before giving up.
      this.steps.set([]);
      this.phase.set('transcribing');
      // First by sound (a word heard wrong), then by meaning (a word or wording the commands do not use).
      const heard = parsed.steps.length ? null : soundAlike(text, grammar, this.lang());
      const found = parsed.steps.length || heard ? null : await this.semantics.rescue(text, grammar, this.lang(), c => this.registry.onScreen(c));
      if (heard) {
        parsed = heard.parsed;
        this.understood.set(heard.understood);
      } else if (found?.steps.length) {
        parsed = { steps: found.steps, unmatched: null };
        this.understood.set(found.understood);
      } else if (this.claude.usable()) {
        // No command says this: Claude takes it as a free-form request.
        return this.askClaude(text);
      } else {
        this.suggestions.set(found?.suggestions.length ? found.suggestions : grammar.suggest(parsed.unmatched ?? text, this.lang(), 3));
        this.note.set({ key: 'nx.voice.nomatch' });
        this.phase.set('nomatch');
        this.panel.set(this.suggestions().length > 0);
        return;
      }
    }
    this.steps.set(parsed.steps);
    this.suggestions.set([]);
    if (parsed.steps.some(s => s.command.writes)) { this.phase.set('review'); this.panel.set(true); return; }
    await this.run();
  }

  async confirm(): Promise<void> { if (this.steps().length) await this.run(); }
  cancel(): void {
    if (this.phase() === 'claude' || this.claude.phase() !== 'idle') void this.claude.cancel();
    this.steps.set([]); this.transcript.set(''); this.understood.set(null); this.panel.set(false); this.note.set(null); this.phase.set('idle');
  }

  /** Sends a free-form request to Claude; the bar then shows its progress, answer or proposal. */
  async askClaude(text: string): Promise<void> {
    this.transcript.set(text);
    this.understood.set(null);
    this.steps.set([]);
    this.suggestions.set([]);
    this.note.set(null);
    this.phase.set('claude');
    // With the chat box open, the answer shows there rather than above the bar.
    this.panel.set(!this.claude.chatOpen());
    await this.claude.ask(text, 'spoken');
  }

  /** Lets Claude carry out what it proposed. */
  async confirmClaude(): Promise<void> {
    this.phase.set('claude');
    this.panel.set(!this.claude.chatOpen());
    await this.claude.confirm();
  }

  /** Closes Claude's answer in the bar. */
  closeClaude(): void {
    if (this.claude.awaitingConfirm() || this.claude.busy()) { this.cancel(); return; }
    this.claude.dismiss();
    this.panel.set(false);
    this.transcript.set('');
    this.phase.set('idle');
  }

  private async run(): Promise<void> {
    this.panel.set(false);
    this.phase.set('running');
    const ctx = this.registry.context();
    try {
      for (const step of this.steps()) await step.command.run(ctx, step.slots);
      this.steps.set([]);
      this.phase.set('done');
      this.resetTimer = setTimeout(() => { if (this.phase() === 'done') { this.phase.set('idle'); this.transcript.set(''); } }, 3500);
    } catch (e) {
      this.steps.set([]);
      if (e instanceof VoiceError) this.fail(e.key, e.params); else this.fail('nx.voice.failed');
    }
  }

  private fail(key: string, params?: Record<string, string | number>): void {
    this.note.set({ key, params });
    this.phase.set('error');
  }

  /** The list of things one can say, shown from the bar's chip or by asking for help. */
  help(): void {
    this.steps.set([]);
    this.suggestions.set(this.registry.grammar().suggest('', this.lang(), 400));
    this.panel.set(true);
  }

  /** A suggestion without blanks runs as if it had been said. */
  pick(s: VoiceSuggestion): void {
    if (s.example.includes('…')) { this.transcript.set(s.example); return; }
    void this.handle(s.example);
  }
}
