import { Injectable, computed, inject, signal } from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { VoiceActions } from './voice-actions.service';
import { soundAlike } from './voice-sound';
import { VoiceSemantics } from './voice-semantics.service';
import { VoiceRegistry } from './voice-registry.service';
import { VoiceLang, VoiceStep, VoiceSuggestion, normalize } from './voice-parser';
import { WhisperService } from './whisper.service';

export type VoicePhase = 'idle' | 'listening' | 'transcribing' | 'review' | 'running' | 'done' | 'nomatch' | 'error';

/** A failure a command wants to explain in the bar: a translation key and its parameters. */
export class VoiceError extends Error {
  constructor(readonly key: string, readonly params: Record<string, string | number> = {}) { super(key); }
}

const YES = new Set(['confirm', 'yes', 'ok', 'okay', 'go ahead', 'do it', 'confirme', 'confirmer', 'oui', 'd accord', 'vas y', 'valide', 'valider']);
const NO = new Set(['cancel', 'no', 'stop', 'never mind', 'annule', 'annuler', 'non', 'laisse tomber']);
const MIN_KEY = 'bento_next_voice_minimized';

/** Push-to-talk voice commands: record, transcribe with Whisper, match against the command list, run. */
@Injectable({ providedIn: 'root' })
export class VoiceService {
  private whisper = inject(WhisperService);
  private registry = inject(VoiceRegistry);
  private i18n = inject(TranslationService);
  private semantics = inject(VoiceSemantics);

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
    if (this.held || this.phase() === 'listening' || this.phase() === 'transcribing' || this.phase() === 'running') return;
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
      await this.whisper.start();
      // Released before the microphone opened: nothing to transcribe.
      if (!this.held) { this.whisper.release(); this.phase.set(before === 'review' ? 'review' : 'idle'); }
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
      if (!audio) { this.phase.set(pending ? 'review' : 'idle'); return; }
      const language = this.i18n.currentLang() === 'fr' ? 'french' : this.i18n.currentLang() === 'en' ? 'english' : null;
      await this.handle(await this.whisper.transcribe(audio, language), pending);
    } catch {
      this.fail(this.whisper.model() === 'failed' ? 'nx.voice.modelFailed' : 'nx.voice.failed');
    }
  }

  /** Matches a sentence and runs it, or asks for the confirm when it changes data. */
  async handle(raw: string, pending = false): Promise<void> {
    // Whisper writes bracketed notes such as [BLANK_AUDIO] for silence.
    const text = raw.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) { this.transcript.set(''); this.phase.set(pending ? 'review' : 'idle'); return; }
    const said = normalize(text);
    if (pending && YES.has(said)) return this.confirm();
    if (pending && NO.has(said)) return this.cancel();
    this.transcript.set(text);
    const grammar = this.registry.grammar();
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
  cancel(): void { this.steps.set([]); this.transcript.set(''); this.understood.set(null); this.panel.set(false); this.note.set(null); this.phase.set('idle'); }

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
