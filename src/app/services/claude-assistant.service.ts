import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslationService } from './translation.service';

/**
 * The Claude assistant: free-form requests from the voice bar go to the Bento Claude helper on
 * this PC (bento-claude-bridge), which has Claude Code act on Bento through its connector.
 *
 * A change always takes two steps: Claude reads and proposes, the person confirms, then Claude
 * writes. The helper enforces it (no write tool before the confirm); this service only shows it.
 * Personal: the helper runs on the owner's PC with their own Claude plan, paired by a code.
 */

export type ClaudeHealth = 'off' | 'checking' | 'ready' | 'offline' | 'unpaired' | 'noToken' | 'noClaude';
export type ClaudePhase = 'idle' | 'thinking' | 'proposal' | 'applying' | 'answered' | 'error';

export interface ClaudeProposal { summary: string; tools: string[] }

/** A page of Bento Claude may open, named as one would ask for it. */
export interface ClaudePage { id: string; name: string }

interface Settings { enabled: boolean; code: string; port: number }

const KEY = 'bento_next_claude_assistant';
const DEFAULT_PORT = 47821;
const UUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;

@Injectable({ providedIn: 'root' })
export class ClaudeAssistantService {
  private router = inject(Router);
  private i18n = inject(TranslationService);

  private readonly settings = signal<Settings>(this.read());
  readonly enabled = computed(() => this.settings().enabled);
  readonly paired = computed(() => this.settings().code.length >= 24);
  readonly port = computed(() => this.settings().port);

  readonly health = signal<ClaudeHealth>('off');
  readonly phase = signal<ClaudePhase>('idle');
  /** What was asked, as sent. */
  readonly asked = signal('');
  /** Labels of the Bento tools Claude used, in order, as the helper reported them. */
  readonly progress = signal<string[]>([]);
  readonly reply = signal('');
  readonly proposal = signal<ClaudeProposal | null>(null);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  /** Bento tools that changed data in the last confirmed step. */
  readonly changed = signal<string[]>([]);

  /** Free-form requests go to Claude: switched on and paired. */
  readonly usable = computed(() => this.enabled() && this.paired());
  readonly busy = computed(() => this.phase() === 'thinking' || this.phase() === 'applying');
  readonly awaitingConfirm = computed(() => this.phase() === 'proposal' && this.proposal() !== null);

  private conversationId: string | null = null;
  private pages: () => ClaudePage[] = () => [];
  private opener: (id: string) => Promise<void> = async () => undefined;
  private commands: () => string[] = () => [];
  private runner: (sentence: string) => Promise<boolean> = async () => false;

  /** The voice bar offers its commands, so Claude can have them run on screen as if they had been said.
   *  Sent with every request (it stays on this computer); the helper gives them to Claude once per conversation. */
  connectCommands(list: () => string[], run: (sentence: string) => Promise<boolean>): void {
    this.commands = list;
    this.runner = run;
  }

  /** The voice bar offers its navigation commands as the pages Claude may open, and opens them for it. */
  connectPages(list: () => ClaudePage[], open: (id: string) => Promise<void>): void {
    this.pages = list;
    this.opener = open;
  }
  private controller: AbortController | null = null;

  private read(): Settings {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || '{}');
      return {
        enabled: s.enabled === true,
        code: typeof s.code === 'string' ? s.code : '',
        port: Number.isInteger(s.port) && s.port > 1024 && s.port < 65536 ? s.port : DEFAULT_PORT,
      };
    } catch {
      return { enabled: false, code: '', port: DEFAULT_PORT };
    }
  }

  private write(next: Partial<Settings>): void {
    this.settings.update(s => ({ ...s, ...next }));
    try { localStorage.setItem(KEY, JSON.stringify(this.settings())); } catch { /* private mode */ }
  }

  setEnabled(on: boolean): void { this.write({ enabled: on }); if (!on) this.reset(); void this.check(); }
  setCode(code: string): void { this.write({ code: code.trim() }); void this.check(); }
  setPort(port: number): void { if (Number.isInteger(port) && port > 1024 && port < 65536) { this.write({ port }); void this.check(); } }
  forget(): void { this.write({ code: '', enabled: false }); this.reset(); this.health.set('off'); }

  private base(): string { return `http://127.0.0.1:${this.port()}`; }
  private headers(): Record<string, string> { return { 'Content-Type': 'application/json', 'X-Bento-Bridge-Key': this.settings().code }; }

  /** Asks the helper whether it runs, knows this pairing code, and can reach Claude and Bento. */
  async check(): Promise<ClaudeHealth> {
    if (!this.enabled()) { this.health.set('off'); return 'off'; }
    this.health.set('checking');
    let result: ClaudeHealth;
    try {
      const res = await fetch(`${this.base()}/health`, { headers: this.headers() });
      const h = await res.json();
      result = !h.paired ? 'unpaired' : !h.claudeFound ? 'noClaude' : !h.tokenSet ? 'noToken' : 'ready';
    } catch {
      result = 'offline';
    }
    this.health.set(result);
    return result;
  }

  /** Clears the conversation shown in the bar (Claude still remembers it for follow-ups). */
  dismiss(): void {
    if (this.busy()) return;
    this.phase.set('idle');
    this.reply.set('');
    this.progress.set([]);
    this.error.set(null);
  }

  /** Forgets the conversation entirely: the next request starts afresh. */
  reset(): void {
    this.controller?.abort();
    this.conversationId = null;
    this.proposal.set(null);
    this.asked.set('');
    this.changed.set([]);
    this.phase.set('idle');
    this.reply.set('');
    this.progress.set([]);
    this.error.set(null);
  }

  /** Sends a request. A pending proposal is dropped: asking something else replaces it. */
  async ask(text: string): Promise<void> {
    const said = text.trim();
    if (!said || this.busy()) return;
    if (!this.usable()) { this.fail('nx.claude.err.off'); return; }
    this.proposal.set(null);
    this.asked.set(said);
    await this.stream('/ask', { text: said, lang: this.lang(), conversationId: this.conversationId, context: this.context(), pages: this.pages(), commands: this.commands() }, 'thinking');
  }

  /** Lets Claude carry out the change it proposed. */
  async confirm(): Promise<void> {
    if (!this.awaitingConfirm() || !this.conversationId) return;
    this.proposal.set(null);
    await this.stream('/confirm', { conversationId: this.conversationId }, 'applying');
  }

  /** Drops the proposal (nothing was written) or stops Claude mid-request. */
  async cancel(): Promise<void> {
    const id = this.conversationId;
    this.controller?.abort();
    this.proposal.set(null);
    this.phase.set('idle');
    this.reply.set('');
    this.progress.set([]);
    if (id) {
      try { await fetch(`${this.base()}/cancel`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ conversationId: id }) }); } catch { /* helper gone */ }
    }
  }

  private lang(): 'en' | 'fr' | 'ar' {
    const l = this.i18n.currentLang();
    return l === 'fr' || l === 'ar' ? l : 'en';
  }

  /** The page the person is on, and the record it shows when its address names one. */
  private context(): Record<string, string> {
    const url = this.router.url;
    const ctx: Record<string, string> = { route: url.slice(0, 300) };
    const id = url.match(UUID)?.[0];
    if (id) {
      const segment = url.split('?')[0].split('/').filter(Boolean)[0] ?? 'record';
      ctx['recordType'] = segment.toUpperCase().slice(0, 40);
      ctx['recordId'] = id;
    }
    return ctx;
  }

  private fail(key: string, params?: Record<string, string>): void {
    this.error.set({ key, params });
    this.phase.set('error');
  }

  private async stream(path: string, body: unknown, phase: ClaudePhase): Promise<void> {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.phase.set(phase);
    this.progress.set([]);
    this.reply.set('');
    this.error.set(null);
    let res: Response;
    try {
      res = await fetch(`${this.base()}${path}`, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: controller.signal });
    } catch {
      if (controller.signal.aborted) return;
      this.health.set('offline');
      return this.fail('nx.claude.err.offline');
    }
    if (!res.ok || !res.body) {
      let message = '';
      try { message = (await res.json()).error ?? ''; } catch { /* not JSON */ }
      if (res.status === 401) { this.health.set('unpaired'); return this.fail('nx.claude.err.unpaired'); }
      if (res.status === 409 && path === '/ask') return this.fail('nx.claude.err.busy');
      return this.fail('nx.claude.err.helper', { message: message || String(res.status) });
    }
    let done = false;
    try {
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buffer += value;
        let cut: number;
        while ((cut = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          if (this.event(block)) done = true;
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      return this.fail('nx.claude.err.lost');
    }
    if (!done && this.phase() === phase) this.fail('nx.claude.err.lost');
  }

  /** Handles one server-sent event; true when the request is over. */
  private event(block: string): boolean {
    let name = '';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event: ')) name = line.slice(7).trim();
      else if (line.startsWith('data: ')) data += line.slice(6);
    }
    let payload: any = {};
    try { payload = data ? JSON.parse(data) : {}; } catch { return false; }
    switch (name) {
      case 'start':
        if (typeof payload.conversationId === 'string') this.conversationId = payload.conversationId;
        return false;
      case 'progress':
        if (typeof payload.label === 'string') this.progress.update(p => [...p, payload.label].slice(-8));
        return false;
      case 'reply': {
        if (typeof payload.conversationId === 'string') this.conversationId = payload.conversationId;
        // Shown as plain text: Markdown emphasis would appear as asterisks.
        this.reply.set(typeof payload.text === 'string' ? payload.text.replace(/\*\*|__|`/g, '') : '');
        // Claude asked to open one of the pages offered: nothing is written, so it opens at once.
        if (typeof payload.open === 'string' && this.pages().some(pg => pg.id === payload.open)) void this.opener(payload.open);
        // Claude worded the request as the bar's own commands: they run on screen once this reply is shown.
        const run = typeof payload.run === 'string' ? payload.run.slice(0, 600) : '';
        if (run) setTimeout(() => void this.runner(run), 0);
        const p = payload.proposal;
        if (p && typeof p.summary === 'string' && Array.isArray(p.tools)) {
          this.proposal.set({ summary: p.summary, tools: p.tools.filter((t: unknown) => typeof t === 'string') });
          this.phase.set('proposal');
        } else {
          this.proposal.set(null);
          this.phase.set('answered');
        }
        return false;
      }
      case 'done': {
        const changed = Array.isArray(payload.changed) ? payload.changed.filter((t: unknown) => typeof t === 'string') : [];
        this.changed.set(changed);
        if (changed.length) void this.refresh();
        return true;
      }
      case 'error':
        this.fail('nx.claude.err.helper', { message: typeof payload.message === 'string' ? payload.message : '' });
        return true;
      default:
        return false;
    }
  }

  /** Reloads the page so it shows what Claude changed. */
  private async refresh(): Promise<void> {
    const url = this.router.url;
    await this.router.navigateByUrl('/', { skipLocationChange: true });
    await this.router.navigateByUrl(url);
  }
}
