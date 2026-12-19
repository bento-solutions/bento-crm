import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../core/config/api-config';
import { CrmStateService } from './crm-state.service';
import { TranslationService } from './translation.service';
import { ScreenAction, act, readScreen } from '../voice/screen-bridge';

/**
 * The voice assistant: free-form requests from the voice bar go to Bento's server, where an AI
 * model (DeepSeek by default) answers with the Bento tools as the signed-in user.
 *
 * A change always takes two steps: the model looks up what it needs and queues the exact calls, the
 * person checks them and confirms, then the server runs those calls as shown. The server enforces it
 * (nothing is written before the confirm); this service only shows it.
 * Who may use it, and the monthly budget, are set by an admin in Settings › AI assistant.
 */

/** Whether the assistant answers this user, and why not when it does not (the server's verdict). */
export type ClaudeHealth = 'checking' | 'ready' | 'off' | 'notAllowed' | 'budget' | 'notSetUp' | 'offline';
export type ClaudePhase = 'idle' | 'thinking' | 'proposal' | 'applying' | 'answered' | 'error';

/** One call the server will make once the person confirms, exactly as it will make it. */
export interface ClaudeStep { tool: string; label: string; arguments: Record<string, unknown> }

export interface ClaudeProposal { summary: string; tools: string[]; steps: ClaudeStep[] }

/** What one confirmed call did. */
export interface ClaudeResult { tool: string; label: string; ok: boolean; message?: string }

/**
 * One message of the conversation, as the chat box shows it: what was typed or said, and each answer
 * with the steps taken and, for a change, whether it was confirmed, cancelled or still waiting.
 */
export interface ClaudeEntry {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** How the person sent it. */
  via?: 'typed' | 'spoken';
  /** Files sent with it. */
  files?: { name: string; kind: string }[];
  steps?: string[];
  proposal?: ClaudeProposal;
  decision?: 'pending' | 'confirmed' | 'cancelled';
  /** After a confirmation: what each call did. */
  results?: ClaudeResult[];
  /** An error, as a message key. */
  error?: { key: string; params?: Record<string, string> };
}

/** A file attached in the chat box: uploaded to Bento at once, then sent with the next request. */
export interface ClaudeAttachment {
  id: number;
  name: string;
  size: number;
  kind: 'pdf' | 'sheet' | 'text' | 'picture' | 'other';
  state: 'uploading' | 'ready' | 'failed';
  fileId?: string;
  error?: string;
}

/** At most this many files go with one request, each at most this big (the server checks too). */
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

/** A page of Bento the assistant may open, named as one would ask for it. */
export interface ClaudePage { id: string; name: string }

const UUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
/** Pages that show one record, and what that record is, as the assistant's tools name it. */
const RECORDS: [RegExp, string][] = [
  [/^\/partners\/lead\/([^/?#]+)/, 'PARTNER'],
  [/^\/(?:receivables|payables)\/balances\/([^/?#]+)/, 'PARTNER'],
  [/^\/sales\/deals\/([^/?#]+)/, 'DEAL'],
  [/^\/campaigns\/([^/?#]+)/, 'CAMPAIGN'],
  [/^\/tickets\/([^/?#]+)/, 'TICKET'],
  [/^\/finance\/expense-reports\/([^/?#]+)/, 'EXPENSE_REPORT'],
  [/^\/settings\/users\/([^/?#]+)/, 'USER'],
];
const ACCESS: Record<string, ClaudeHealth> = {
  READY: 'ready', OFF: 'off', NOT_ALLOWED: 'notAllowed', BUDGET_REACHED: 'budget', NOT_SET_UP: 'notSetUp',
};

@Injectable({ providedIn: 'root' })
export class ClaudeAssistantService {
  private router = inject(Router);
  private http = inject(HttpClient);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  readonly health = signal<ClaudeHealth>('checking');
  /** The server transcribes this person's push-to-talk recordings; otherwise the browser does. */
  readonly transcription = signal(false);
  readonly phase = signal<ClaudePhase>('idle');
  /** What was asked, as sent. */
  readonly asked = signal('');
  /** Labels of the Bento tools the assistant used, in order, as the server reported them. */
  readonly progress = signal<string[]>([]);
  readonly reply = signal('');
  readonly proposal = signal<ClaudeProposal | null>(null);
  readonly error = signal<{ key: string; params?: Record<string, string> } | null>(null);
  /** Bento tools that changed data in the last confirmed step. */
  readonly changed = signal<string[]>([]);
  /** The whole conversation, typed and spoken, for the chat box (the server keeps its own copy). */
  readonly log = signal<ClaudeEntry[]>([]);
  /** Whether the chat box is open. */
  readonly chatOpen = signal(false);
  /** Files attached for the next request. */
  readonly attachments = signal<ClaudeAttachment[]>([]);
  readonly uploading = computed(() => this.attachments().some(a => a.state === 'uploading'));
  private nextId = 1;

  /** Free-form requests go to the assistant: the server says it answers this user. */
  readonly usable = computed(() => this.health() === 'ready');
  readonly busy = computed(() => this.phase() === 'thinking' || this.phase() === 'applying');
  readonly awaitingConfirm = computed(() => this.phase() === 'proposal' && this.proposal() !== null);

  private conversationId: string | null = null;
  private pages: () => ClaudePage[] = () => [];
  private opener: (id: string) => Promise<void> = async () => undefined;
  private commands: () => string[] = () => [];
  private runner: (sentence: string) => Promise<boolean> = async () => false;
  private controller: AbortController | null = null;

  constructor() {
    // Asked again at every sign-in (another person, another organization).
    effect(() => { if (this.state.isAuthenticated() && this.state.currentUserId()) void this.check(); else { this.health.set('off'); this.transcription.set(false); } });
  }

  /** The voice bar offers its commands, so the assistant can have them run on screen as if they had been said.
   *  Sent with every request; the server gives them to the model once per conversation. */
  connectCommands(list: () => string[], run: (sentence: string) => Promise<boolean>): void {
    this.commands = list;
    this.runner = run;
  }

  /**
   * Carries out a screen step the assistant asked for and returns what happened with the new screen:
   * fill / choose / tick / press (locked buttons refused by the screen bridge), a voice command, or a page.
   */
  private async screenStep(tool: string, args: Record<string, unknown>): Promise<string> {
    const settle = () => new Promise(r => setTimeout(r, 700));
    if (tool === 'screen_act') {
      const actions = Array.isArray(args['actions']) ? (args['actions'] as ScreenAction[]) : [];
      const r = await act(actions);
      return JSON.stringify(r);
    }
    if (tool === 'app_command') {
      const ran = await this.runner(String(args['sentence'] ?? ''));
      await settle();
      return JSON.stringify({ done: ran ? ['ran the command'] : [], refused: ran ? [] : ['no command matches these words: use one from the list'], screen: readScreen() });
    }
    if (tool === 'open_page') {
      const id = String(args['id'] ?? '');
      const known = this.pages().some(p => p.id === id);
      if (known) { await this.opener(id); await settle(); }
      return JSON.stringify({ done: known ? ['opened ' + id] : [], refused: known ? [] : ['no such page'], screen: readScreen() });
    }
    return JSON.stringify({ done: [], refused: ['unknown screen tool'], screen: readScreen() });
  }

  /** The voice bar offers its navigation commands as the pages the assistant may open, and opens them for it. */
  connectPages(list: () => ClaudePage[], open: (id: string) => Promise<void>): void {
    this.pages = list;
    this.opener = open;
  }

  private base(): string { return `${API_CONFIG.baseUrl}/assistant/voice`; }
  private headers(): Record<string, string> {
    let token = '';
    try { token = localStorage.getItem('accessToken') ?? ''; } catch { /* private mode */ }
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }

  /**
   * Asks the server whether the assistant answers this user. Goes through the app's HTTP client,
   * so an expired sign-in is renewed first and the streaming requests that follow carry a fresh one.
   */
  async check(): Promise<ClaudeHealth> {
    let result: ClaudeHealth;
    let transcription = false;
    try {
      const s = await firstValueFrom(this.http.get<{ access: string; transcription?: boolean }>(`${this.base()}/status`));
      result = ACCESS[s.access] ?? 'off';
      transcription = s.transcription === true;
    } catch {
      result = 'offline';
    }
    this.health.set(result);
    this.transcription.set(transcription);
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
    this.log.set([]);
    this.proposal.set(null);
    this.asked.set('');
    this.changed.set([]);
    this.phase.set('idle');
    this.reply.set('');
    this.progress.set([]);
    this.error.set(null);
  }

  /** Sends a request. A pending proposal is dropped: asking something else replaces it. */
  async ask(text: string, via: 'typed' | 'spoken' = 'spoken'): Promise<void> {
    const said = text.trim();
    const ready = this.attachments().filter(a => a.state === 'ready' && a.fileId);
    if ((!said && !ready.length) || this.busy() || this.uploading()) return;
    this.settle('cancelled');
    this.attachments.set([]);
    this.push({ role: 'user', text: said, via, files: ready.length ? ready.map(a => ({ name: a.name, kind: a.kind })) : undefined });
    if (!this.usable()) { this.fail(this.health() === 'checking' ? 'nx.claude.err.off' : this.reason()); return; }
    this.proposal.set(null);
    this.asked.set(said);
    // Renews an expired sign-in before the streaming request, which the app's HTTP client does not carry.
    if (await this.check() !== 'ready') { this.fail(this.reason()); return; }
    await this.stream('/ask', { text: said, via, fileIds: ready.map(a => a.fileId), lang: this.lang(), conversationId: this.conversationId, context: this.context(), pages: this.pages(), commands: this.commands(), screen: readScreen() }, 'thinking');
  }

  /** Uploads files for the next request; each shows as uploading, then ready (or why it failed). */
  attach(files: File[]): void {
    const room = MAX_ATTACHMENTS - this.attachments().filter(a => a.state !== 'failed').length;
    files.forEach((file, i) => {
      const entry: ClaudeAttachment = { id: this.nextId++, name: file.name, size: file.size, kind: kindOf(file), state: 'uploading' };
      if (i >= room) { entry.state = 'failed'; entry.error = 'nx.aichat.err.tooMany'; }
      else if (file.size > MAX_ATTACHMENT_BYTES) { entry.state = 'failed'; entry.error = 'nx.aichat.err.tooBig'; }
      this.attachments.update(l => [...l, entry]);
      if (entry.state === 'uploading') void this.upload(entry.id, file);
    });
  }

  /** Takes a file off the next request (it stays in Bento's drive if it was uploaded). */
  detach(id: number): void {
    this.attachments.update(l => l.filter(a => a.id !== id));
  }

  private async upload(id: number, file: File): Promise<void> {
    const form = new FormData();
    form.append('file', file, file.name);
    const update = (patch: Partial<ClaudeAttachment>) => this.attachments.update(l => l.map(a => a.id === id ? { ...a, ...patch } : a));
    try {
      const r = await firstValueFrom(this.http.post<{ fileId: string; kind?: string }>(`${this.base()}/files`, form));
      const kind = (['pdf', 'sheet', 'text', 'picture'] as const).find(k => k === r.kind) ?? 'other';
      update({ state: 'ready', fileId: r.fileId, kind });
    } catch (e: any) {
      const status = e?.status;
      update({ state: 'failed', error: status === 415 ? 'nx.aichat.err.type' : status === 413 ? 'nx.aichat.err.tooBig' : 'nx.aichat.err.upload' });
    }
  }

  /** Lets the assistant carry out the change it proposed. */
  async confirm(): Promise<void> {
    if (!this.awaitingConfirm() || !this.conversationId) return;
    this.settle('confirmed');
    this.proposal.set(null);
    await this.check();
    await this.stream('/confirm', { conversationId: this.conversationId }, 'applying');
  }

  /** Drops the proposal (nothing was written) or stops the assistant mid-request. */
  async cancel(): Promise<void> {
    const id = this.conversationId;
    this.controller?.abort();
    this.settle('cancelled');
    this.proposal.set(null);
    this.phase.set('idle');
    this.reply.set('');
    this.progress.set([]);
    if (id) {
      try { await fetch(`${this.base()}/cancel`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ conversationId: id }) }); } catch { /* offline */ }
    }
  }

  private lang(): 'en' | 'fr' | 'ar' {
    const l = this.i18n.currentLang();
    return l === 'fr' || l === 'ar' ? l : 'en';
  }

  /** The page the person is on, and the record it shows when its address names one, with its title. */
  private context(): Record<string, string> {
    return recordContext(this.router.url);
  }

  /** Why the assistant does not answer, as a message key. */
  private reason(): string {
    switch (this.health()) {
      case 'notAllowed': return 'nx.claude.err.notAllowed';
      case 'budget': return 'nx.claude.err.budget';
      case 'notSetUp': return 'nx.claude.err.notSetUp';
      case 'offline': return 'nx.claude.err.offline';
      default: return 'nx.claude.err.off';
    }
  }

  private push(entry: Omit<ClaudeEntry, 'id'>): void {
    this.log.update(l => [...l, { ...entry, id: this.nextId++ }].slice(-200));
  }

  /** The change waiting for an answer gets one: confirmed, or cancelled (asking something else drops it). */
  private settle(decision: 'confirmed' | 'cancelled'): void {
    this.log.update(l => l.map(e => e.decision === 'pending' ? { ...e, decision } : e));
  }

  private fail(key: string, params?: Record<string, string>): void {
    this.push({ role: 'assistant', text: '', error: { key, params } });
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
      return this.fail('nx.claude.err.offline');
    }
    if (!res.ok || !res.body) {
      let message = '';
      try { const b = await res.json(); message = b.detail ?? b.message ?? b.error ?? ''; } catch { /* not JSON */ }
      if (res.status === 402) { this.health.set('budget'); return this.fail('nx.claude.err.budget'); }
      if (res.status === 403) { await this.check(); return this.fail(this.reason()); }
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
      // "event:name" from the server, "event: name" from other senders: both are read.
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).replace(/^ /, '');
    }
    let payload: any = {};
    try { payload = data ? JSON.parse(data) : {}; } catch { return false; }
    switch (name) {
      case 'start':
        if (typeof payload.conversationId === 'string') this.conversationId = payload.conversationId;
        return false;
      case 'screen': {
        // A step on the screen: carried out here, and the new screen goes back so the assistant can go on.
        const conversationId = this.conversationId;
        const callId = typeof payload.callId === 'string' ? payload.callId : '';
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(typeof payload.arguments === 'string' ? payload.arguments : '{}'); } catch { /* left empty */ }
        void this.screenStep(String(payload.tool ?? ''), args)
          .catch(() => JSON.stringify({ done: [], refused: ['the step failed'], screen: readScreen() }))
          .then(result => fetch(`${this.base()}/screen-result`, {
            method: 'POST', headers: this.headers(), body: JSON.stringify({ conversationId, callId, result }),
          }))
          .catch(() => undefined);
        return false;
      }
      case 'progress':
        if (typeof payload.label === 'string') this.progress.update(p => [...p, payload.label].slice(-8));
        return false;
      case 'reply': {
        if (typeof payload.conversationId === 'string') this.conversationId = payload.conversationId;
        // Shown as plain text: Markdown emphasis would appear as asterisks.
        this.reply.set(typeof payload.text === 'string' ? payload.text.replace(/\*\*|__|`/g, '') : '');
        // The assistant asked to open one of the pages offered: nothing is written, so it opens at once.
        if (typeof payload.open === 'string' && this.pages().some(pg => pg.id === payload.open)) void this.opener(payload.open);
        // The assistant worded the request as the bar's own commands: they run on screen once this reply is shown.
        const run = typeof payload.run === 'string' ? payload.run.slice(0, 600) : '';
        if (run) setTimeout(() => void this.runner(run), 0);
        // A change to confirm; it may also come right after a confirmation, as the next one to make.
        const proposal = proposalOf(payload.proposal);
        // The reply usually is the description of the change: it is not shown twice.
        if (proposal && proposal.summary.replace(/\*\*|__|`/g, '').trim() === this.reply().trim()) proposal.summary = '';
        const results = resultsOf(payload.results);
        // The confirmed calls show as results: their progress lines would say the same thing again.
        const steps = results ? this.progress().filter(l => !results.some(r => r.label === l)) : this.progress();
        if (proposal) {
          this.push({ role: 'assistant', text: this.reply(), steps, results, proposal, decision: 'pending' });
          this.proposal.set(proposal);
          this.phase.set('proposal');
        } else {
          this.push({ role: 'assistant', text: this.reply(), steps, results });
          this.proposal.set(null);
          this.phase.set('answered');
        }
        return false;
      }
      case 'done': {
        // The month's spend moved: the next request learns whether the budget still allows it.
        void this.check();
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

  /** Reloads the page so it shows what the assistant changed. */
  private async refresh(): Promise<void> {
    const url = this.router.url;
    await this.router.navigateByUrl('/', { skipLocationChange: true });
    await this.router.navigateByUrl(url);
  }
}

/**
 * The page the person is on and the record it shows: its type as the tools name it, its id, and its
 * title as the page heads it (the dialog in front is described with the screen, not here).
 */
export function recordContext(url: string, doc: Document = document): Record<string, string> {
  const ctx: Record<string, string> = { route: url.slice(0, 300) };
  const path = url.split(/[?#]/)[0];
  for (const [pattern, type] of RECORDS) {
    const id = path.match(pattern)?.[1];
    if (id && new RegExp(`^${UUID.source}$`).test(id)) {
      ctx['recordType'] = type;
      ctx['recordId'] = id;
      break;
    }
  }
  if (!ctx['recordId']) {
    // Another page whose address names a record: its first segment says what it is.
    const id = url.match(UUID)?.[0];
    if (id) {
      ctx['recordType'] = (path.split('/').filter(Boolean)[0] ?? 'record').toUpperCase().slice(0, 40);
      ctx['recordId'] = id;
    }
  }
  if (ctx['recordId']) {
    // A page may mark its record's name; else its hero's label (the hero's h1 is a figure), its heading, its first section title.
    for (const where of ['main [data-record-title]', 'main app-hero p', 'main h1', 'main h2']) {
      const el = [...doc.querySelectorAll<HTMLElement>(where)]
        .find(h => !h.closest('[role="dialog"]') && !(where === 'main h1' && h.closest('app-hero')) && h.textContent?.trim());
      if (el) { ctx['recordTitle'] = el.textContent!.replace(/\s+/g, ' ').trim().slice(0, 160); break; }
    }
  }
  return ctx;
}

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** The change the server proposes, with each call it will make; null when there is none. */
function proposalOf(p: unknown): ClaudeProposal | null {
  if (!isJson(p) || typeof p['summary'] !== 'string') return null;
  const steps: ClaudeStep[] = (Array.isArray(p['steps']) ? p['steps'] : [])
    .filter((s): s is Json => isJson(s) && typeof s['tool'] === 'string')
    .map(s => ({
      tool: s['tool'] as string,
      label: typeof s['label'] === 'string' ? s['label'] : s['tool'] as string,
      arguments: isJson(s['arguments']) ? s['arguments'] : {},
    }));
  const tools = Array.isArray(p['tools']) ? p['tools'].filter((t): t is string => typeof t === 'string') : steps.map(s => s.tool);
  return { summary: p['summary'] as string, tools, steps };
}

/** What each confirmed call did, as the server reports it. */
function resultsOf(r: unknown): ClaudeResult[] | undefined {
  if (!Array.isArray(r) || !r.length) return undefined;
  return r.filter((x): x is Json => isJson(x) && typeof x['tool'] === 'string').map(x => ({
    tool: x['tool'] as string,
    label: typeof x['label'] === 'string' ? x['label'] : x['tool'] as string,
    ok: x['ok'] === true,
    message: typeof x['message'] === 'string' ? x['message'] : undefined,
  }));
}

function kindOf(file: File): ClaudeAttachment['kind'] {
  const n = file.name.toLowerCase(), t = file.type.toLowerCase();
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (t.startsWith('image/')) return 'picture';
  if (n.endsWith('.xlsx') || n.endsWith('.xls') || t.includes('spreadsheet') || t.includes('excel')) return 'sheet';
  if (n.endsWith('.csv') || n.endsWith('.txt') || t.startsWith('text/')) return 'text';
  return 'other';
}
