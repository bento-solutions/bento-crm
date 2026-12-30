import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { ApiScope, ApiTokenView, ApiTokensApi } from '../services/domains/api-tokens.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

type ScopeGroup = 'whatsapp' | 'crm' | 'finance' | 'payroll';

interface ScopeOption {
  scope: ApiScope;
  group: ScopeGroup;
  /** Any of these authorities on the user's role makes the scope grantable. */
  needs: string[];
  /** Translation key of its description, when it is not 'tokens.scope.' + scope. */
  text?: string;
}

/** A ready-made choice of scopes for a job. */
interface Preset {
  id: 'financial' | 'hr';
  scopes: ApiScope[];
}

const SCOPE_GROUPS: ScopeGroup[] = ['whatsapp', 'crm', 'finance', 'payroll'];

/** The server keeps the same list (ApiScope) and refuses a scope the role cannot grant. No scope deletes. */
const SCOPES: ScopeOption[] = [
  { scope: 'whatsapp:read', group: 'whatsapp', needs: ['WHATSAPP_READ'] },
  { scope: 'whatsapp:draft', group: 'whatsapp', needs: ['WHATSAPP_DRAFT'] },
  { scope: 'whatsapp:send', group: 'whatsapp', needs: ['WHATSAPP_SEND'] },
  { scope: 'partners:read', group: 'crm', needs: ['PARTNERS_READ'] },
  { scope: 'partners:write', group: 'crm', needs: ['PARTNERS_CREATE', 'PARTNERS_WRITE'] },
  { scope: 'tasks:read', group: 'crm', needs: ['TASKS_READ'] },
  { scope: 'tasks:write', group: 'crm', needs: ['TASKS_CREATE', 'TASKS_WRITE'] },
  { scope: 'calendar:read', group: 'crm', needs: ['CALENDAR_READ'], text: 'nx.tok.s.calendarRead' },
  { scope: 'calendar:write', group: 'crm', needs: ['CALENDAR_WRITE'], text: 'nx.tok.s.calendarWrite' },
  { scope: 'files:read', group: 'crm', needs: ['FILES_READ'] },
  { scope: 'files:write', group: 'crm', needs: ['FILES_WRITE'] },
  { scope: 'invoices:read', group: 'finance', needs: ['INVOICES_READ'] },
  { scope: 'invoices:write', group: 'finance', needs: ['INVOICES_CREATE', 'INVOICES_WRITE'] },
  { scope: 'purchases:read', group: 'finance', needs: ['PURCHASE_ORDERS_READ'], text: 'nx.tok.s.purchasesRead' },
  { scope: 'purchases:write', group: 'finance', needs: ['PURCHASE_ORDERS_CREATE', 'PURCHASE_ORDERS_WRITE'], text: 'nx.tok.s.purchasesWrite' },
  { scope: 'payments:read', group: 'finance', needs: ['PAYMENTS_READ'], text: 'nx.tok.s.paymentsRead' },
  { scope: 'payments:write', group: 'finance', needs: ['PAYMENTS_CREATE', 'PAYMENTS_WRITE'], text: 'nx.tok.s.paymentsWrite' },
  { scope: 'bank:read', group: 'finance', needs: ['PAYMENTS_READ'], text: 'nx.tok.s.bankRead' },
  { scope: 'bank:write', group: 'finance', needs: ['PAYMENTS_WRITE'], text: 'nx.tok.s.bankWrite' },
  { scope: 'cashplan:read', group: 'finance', needs: ['PAYMENTS_READ'] },
  { scope: 'ledger:read', group: 'finance', needs: ['LEDGER_READ'] },
  { scope: 'ledger:write', group: 'finance', needs: ['LEDGER_WRITE'], text: 'nx.tok.s.ledgerWrite' },
  // The payroll scopes also read the ledger, but only payroll or HR rights grant them (the server's ApiScope.grantedBy).
  { scope: 'payroll:read', group: 'payroll', needs: ['PAYROLL_READ', 'HR_READ'] },
  { scope: 'payroll:write', group: 'payroll', needs: ['PAYROLL_WRITE', 'HR_WRITE'] },
];

/** Financial manager: payables, receivables, cash and bank, general ledger, and the payroll read-only. HR manager: employees and payroll (with the ledger read-only). */
const PRESETS: Preset[] = [
  { id: 'financial', scopes: ['partners:read', 'partners:write', 'invoices:read', 'invoices:write', 'purchases:read', 'purchases:write',
    'payments:read', 'payments:write', 'bank:read', 'bank:write', 'cashplan:read', 'ledger:read', 'ledger:write', 'payroll:read', 'files:read', 'files:write'] },
  { id: 'hr', scopes: ['payroll:read', 'payroll:write'] },
];

/**
 * Settings → API tokens: personal tokens that let an AI agent (Claude, n8n, …) read the WhatsApp
 * inbox and propose or send messages as the person who created them, narrowed to chosen scopes.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-api-tokens',
  imports: [FormsModule, TranslatePipe, PageComponent, IconComponent],
  template: `
    <app-page [label]="'tokens.title' | translate" [figure]="'' + tokens().length" [trailing]="heroTrailing()"
      [action]="!creating() && !created() ? ('tokens.new' | translate) : ''" (act)="startCreate()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'tokens.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        @if (created() || creating()) {
          <section class="card grid gap-4 px-5 py-4">

            @if (created(); as c) {
              <div class="tile-white grid gap-3 px-4 py-4" role="alert">
                <p class="flex items-center gap-2 text-[13px] font-semibold"><app-icon name="check_circle" [size]="18" class="text-conf-high" />{{ 'tokens.copyNow' | translate }}</p>
                <div class="flex items-center gap-1">
                  <code class="tile min-w-0 flex-1 break-all px-3 py-2 font-mono text-[12px]" dir="ltr">{{ c.token }}</code>
                  <button type="button" class="btn btn-surface btn-sm shrink-0" (click)="copy(c.token, 'token')">
                    <app-icon name="content_copy" [size]="14" />{{ (copied() === 'token' ? 'tokens.copied' : 'tokens.copy') | translate }}
                  </button>
                </div>
                <div>
                  <p class="mb-1 text-[12px] font-semibold">{{ 'tokens.claudeCode' | translate }}</p>
                  <div class="flex items-start gap-1">
                    <code class="tile min-w-0 flex-1 break-all px-3 py-2 font-mono text-[12px]" dir="ltr">{{ claudeCommand(c.token) }}</code>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8 shrink-0" (click)="copy(claudeCommand(c.token), 'claude')" [attr.aria-label]="'tokens.copy' | translate">
                      <app-icon [name]="copied() === 'claude' ? 'check' : 'content_copy'" [size]="16" />
                    </button>
                  </div>
                </div>
                <div>
                  <p class="mb-1 text-[12px] font-semibold">{{ 'tokens.claudeDesktop' | translate }}</p>
                  <div class="flex items-start gap-1">
                    <code class="tile min-w-0 flex-1 break-all px-3 py-2 font-mono text-[12px]" dir="ltr">{{ desktopCommand() }}</code>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8 shrink-0" (click)="copy(desktopCommand(), 'desktop')" [attr.aria-label]="'tokens.copy' | translate">
                      <app-icon [name]="copied() === 'desktop' ? 'check' : 'content_copy'" [size]="16" />
                    </button>
                  </div>
                  <p class="mt-1 text-[12px] text-secondary">{{ 'tokens.desktopHint' | translate }}</p>
                </div>
                <div><button type="button" class="btn btn-black btn-sm" (click)="created.set(null)">{{ 'tokens.done' | translate }}</button></div>
              </div>
            }

            @if (creating()) {
              <div class="grid gap-4">
                <h2 class="card-title">{{ 'tokens.new' | translate }}</h2>
                <label class="block max-w-[380px]">
                  <span class="field-label">{{ 'tokens.name' | translate }}</span>
                  <input class="field" [placeholder]="'tokens.namePlaceholder' | translate"
                    [ngModel]="name()" (ngModelChange)="name.set($event)" maxlength="100" />
                </label>
                @if (presets().length) {
                  <div role="group" [attr.aria-label]="'nx.tok.preset.title' | translate">
                    <span class="field-label">{{ 'nx.tok.preset.title' | translate }}</span>
                    <div class="grid gap-1 min-[640px]:grid-cols-2">
                      @for (p of presets(); track p.id) {
                        <button type="button" class="flex items-start gap-3 rounded-[12px] border-0 px-4 py-3 text-start" [class]="p.on ? 'bg-black text-white' : 'bg-white text-black'"
                          [attr.aria-pressed]="p.on" (click)="setPreset(p.id, !p.on)">
                          <app-icon [name]="p.id === 'hr' ? 'badge' : 'account_balance'" [size]="22" />
                          <span><span class="block text-[13px] font-semibold">{{ ('nx.tok.preset.' + p.id) | translate }}</span>
                            <span class="block text-[12px] opacity-70">{{ ('nx.tok.preset.' + p.id + 'Hint') | translate }}</span></span>
                        </button>
                      }
                    </div>
                  </div>
                }
                <fieldset class="m-0 grid gap-1 border-0 p-0">
                  <legend class="field-label p-0">{{ 'tokens.scopes' | translate }}</legend>
                  @for (group of grantableGroups(); track group.id) {
                    <p class="mt-2 text-[12px] font-semibold text-secondary first:mt-0">{{ ('tokens.group.' + group.id) | translate }}</p>
                    @for (opt of group.options; track opt.scope) {
                      <label class="tile-white flex cursor-pointer items-start gap-3 px-4 py-3">
                        <input type="checkbox" class="mt-1 accent-black" [checked]="scopes().has(opt.scope)" (change)="toggleScope(opt.scope)" />
                        <span>
                          <span class="block text-[13px] font-semibold"><code class="font-mono" dir="ltr">{{ opt.scope }}</code></span>
                          <span class="text-[12px] text-secondary">{{ (opt.text ?? 'tokens.scope.' + opt.scope) | translate }}</span>
                        </span>
                      </label>
                    }
                  }
                </fieldset>
                @if (scopes().has('whatsapp:send')) {
                  <p class="tile-white flex items-start gap-2 px-4 py-3 text-[13px] text-conf-mid">
                    <app-icon name="warning" [size]="18" class="shrink-0" />{{ 'tokens.sendWarning' | translate }}
                  </p>
                }
                <div class="grid max-w-[520px] gap-3 min-[640px]:grid-cols-2">
                  <label>
                    <span class="field-label">{{ 'tokens.expiry' | translate }}</span>
                    <select class="field" [ngModel]="expiry()" (ngModelChange)="expiry.set(+$event)">
                      @for (d of expiryChoices; track d) {
                        <option [value]="d">{{ 'tokens.days' | translate: { n: d } }}</option>
                      }
                    </select>
                  </label>
                  <label>
                    <span class="field-label">{{ 'tokens.cap' | translate }}</span>
                    <input type="number" min="1" max="200" class="field num"
                      [ngModel]="cap()" (ngModelChange)="cap.set(+$event)" />
                  </label>
                </div>
                <div class="flex gap-1">
                  <button type="button" class="btn btn-black"
                    [disabled]="busy() || !name().trim() || scopes().size === 0" (click)="create()">
                    {{ 'tokens.create' | translate }}
                  </button>
                  <button type="button" class="btn btn-white" (click)="creating.set(false)">{{ 'inbox.cancel' | translate }}</button>
                </div>
              </div>
            }
          </section>
        }

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'tokens.yours' | translate }}</h2>
          <div class="mt-2 divide-y divide-line">
            @for (t of tokens(); track t.id) {
              <div class="flex flex-wrap items-center justify-between gap-2 py-3">
                <div class="min-w-0">
                  <p class="text-[14px] font-medium">{{ t.name }} <code class="font-mono text-[12px] text-faint" dir="ltr">{{ t.tokenPrefix }}…</code></p>
                  <p class="text-[12px] text-secondary"><span dir="ltr">{{ t.scopes.join(', ') }}</span> · {{ 'tokens.capShort' | translate: { n: t.maxSendsPerHour ?? 20 } }}</p>
                  <p class="text-[12px] text-secondary">
                    @if (t.revokedAt) {
                      <span class="text-danger">{{ 'tokens.revoked' | translate }}</span>
                    } @else if (expired(t)) {
                      <span class="text-danger">{{ 'tokens.expired' | translate }}</span>
                    } @else {
                      {{ 'tokens.expires' | translate: { date: date(t.expiresAt) } }}
                    }
                    · {{ t.lastUsedAt ? ('tokens.lastUsed' | translate: { date: date(t.lastUsedAt) }) : ('tokens.neverUsed' | translate) }}
                  </p>
                </div>
                @if (!t.revokedAt) {
                  <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="revoke(t)">{{ 'tokens.revoke' | translate }}</button>
                }
              </div>
            } @empty {
              <p class="py-1 text-[12px] text-secondary">{{ 'tokens.none' | translate }}</p>
            }
          </div>
        </section>
      </div>
    </app-page>
  `
})
export class SettingsApiTokensComponent implements OnInit {
  private confirmDialog = inject(ConfirmService);
  private api = inject(ApiTokensApi);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected tokens = signal<ApiTokenView[]>([]);
  protected created = signal<{ token: string } | null>(null);
  protected creating = signal(false);
  protected busy = signal(false);
  protected copied = signal<string | null>(null);
  protected name = signal('');
  protected scopes = signal(new Set<ApiScope>(['whatsapp:read', 'whatsapp:draft']));
  protected expiry = signal(90);
  protected cap = signal(20);

  protected grantable = computed(() =>
    SCOPES.filter(s => s.needs.some(a => this.state.hasAuthority(a))));

  /** The grantable scopes under their headings, empty headings left out. */
  protected grantableGroups = computed(() => SCOPE_GROUPS
    .map(id => ({ id, options: this.grantable().filter(o => o.group === id) }))
    .filter(g => g.options.length > 0));

  /** The ready-made choices this role can grant something of, and whether all of it is ticked. */
  protected presets = computed(() => PRESETS
    .map(p => ({ id: p.id, scopes: p.scopes.filter(s => this.grantable().some(g => g.scope === s)) }))
    .filter(p => p.scopes.length > 0)
    .map(p => ({ ...p, on: p.scopes.every(s => this.scopes().has(s)) })));

  /** Ticks or unticks everything a ready-made choice holds; the boxes below stay editable. */
  setPreset(id: string, on: boolean): boolean {
    const preset = this.presets().find(p => p.id === id);
    if (!preset) return false;
    const next = new Set(this.scopes());
    for (const s of preset.scopes) if (on) next.add(s); else next.delete(s);
    this.scopes.set(next);
    return true;
  }

  ngOnInit(): void {
    this.reload();
  }

  private reload(): void {
    this.api.list().subscribe({ next: list => { this.tokens.set(list); this.listed.set(true); }, error: () => { this.listed.set(true); } });
  }

  startCreate(): void {
    this.name.set('');
    this.scopes.set(new Set<ApiScope>(['whatsapp:read', 'whatsapp:draft'].filter(s =>
      this.grantable().some(g => g.scope === s)) as ApiScope[]));
    this.creating.set(true);
  }

  toggleScope(scope: ApiScope): void {
    const next = new Set(this.scopes());
    if (next.has(scope)) next.delete(scope); else next.add(scope);
    this.scopes.set(next);
  }

  async create(): Promise<void> {
    this.busy.set(true);
    try {
      const result = await firstValueFrom(this.api.create(this.name().trim(), [...this.scopes()], this.expiry(), this.cap()));
      this.created.set({ token: result.token });
      this.creating.set(false);
      this.reload();
    } catch (e) {
      this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.i18n.t('waSettings.error'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  async revoke(t: ApiTokenView): Promise<void> {
    if (!(await this.confirmDialog.ask({ title: this.i18n.t('tokens.revoke'), message: this.i18n.t('tokens.revokeConfirm', { name: t.name }), danger: true, confirmLabel: this.i18n.t('tokens.revoke') }))) return;
    try {
      await firstValueFrom(this.api.revoke(t.id));
      this.reload();
    } catch (e) {
      this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.i18n.t('waSettings.error'), { type: 'error' });
    }
  }

  claudeCommand(token: string): string {
    return `claude mcp add --transport http bento ${this.api.mcpUrl()} --header "Authorization: Bearer ${token}"`;
  }

  desktopCommand(): string {
    return `npx mcp-remote ${this.api.mcpUrl()} --header "Authorization: Bearer \${BENTO_TOKEN}"`;
  }

  copy(text: string, key: string): void {
    navigator.clipboard.writeText(text).then(() => {
      this.copied.set(key);
      setTimeout(() => { if (this.copied() === key) this.copied.set(null); }, 2000);
    });
  }

  expired(t: ApiTokenView): boolean {
    return !!t.expiresAt && new Date(t.expiresAt).getTime() < Date.now();
  }

  date(iso?: string): string {
    return iso ? new Date(iso).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected readonly expiryChoices = [30, 90, 365];
  /** The token list has arrived (or failed to): a voice command that names a token waits for it. */
  private listed = signal(false);

  /** Grey part of the hero figure: how many of the tokens still work. */
  protected heroTrailing(): string {
    const all = this.tokens();
    return all.length ? ' ' + this.i18n.t('nx.stb.activeN', { n: all.filter(t => !t.revokedAt && !this.expired(t)).length }) : '';
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  // A token's value is never spoken or heard: commands name a token by the name it was given.
  private async tokenNamed(spoken: unknown): Promise<ApiTokenView> {
    for (let waited = 0; !this.listed() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken));
    const list = this.tokens().filter(t => !t.revokedAt);
    const hit = list.find(t => normalize(t.name) === wanted) ?? list.find(t => normalize(t.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** The creation form, opened if it was not. */
  private formOpen(): void {
    if (!this.creating()) { this.created.set(null); this.startCreate(); }
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.tokens.form': name => { this.created.set(null); this.startCreate(); if (name !== undefined) this.name.set(String(name)); },
    'settings.tokens.create': async name => {
      this.created.set(null);
      this.startCreate();
      this.name.set(String(name));
      if (this.scopes().size === 0) throw new VoiceError('nx.stb.voice.tokNoScope');
      await this.create();
    },
    'settings.tokens.scope': (scope, on) => {
      this.formOpen();
      if (!this.grantable().some(g => g.scope === scope)) throw new VoiceError('nx.stb.voice.tokScopeDenied', { scope: String(scope) });
      if (this.scopes().has(scope as ApiScope) !== (on === true)) this.toggleScope(scope as ApiScope);
    },
    'settings.tokens.preset': (id, on) => {
      this.formOpen();
      if (!this.setPreset(String(id), on === true)) throw new VoiceError('nx.stb.voice.tokScopeDenied', { scope: this.i18n.t('nx.tok.preset.' + id) });
    },
    'settings.tokens.expiry': days => {
      if (!this.expiryChoices.includes(Number(days))) throw new VoiceError('nx.stb.voice.tokExpiry');
      this.formOpen();
      this.expiry.set(Number(days));
    },
    'settings.tokens.cap': n => {
      const cap = Number(n);
      if (!Number.isInteger(cap) || cap < 1 || cap > 200) throw new VoiceError('nx.stb.voice.tokCap');
      this.formOpen();
      this.cap.set(cap);
    },
    'settings.tokens.submit': async () => {
      if (!this.creating() || !this.name().trim() || this.scopes().size === 0) throw new VoiceError('nx.stb.voice.tokIncomplete');
      await this.create();
    },
    'settings.tokens.cancel': () => this.creating.set(false),
    'settings.tokens.copy': () => {
      const c = this.created();
      if (!c) throw new VoiceError('nx.stb.voice.tokNothingToCopy');
      this.copy(c.token, 'token');
    },
    'settings.tokens.done': () => this.created.set(null),
    'settings.tokens.revoke': async name => this.revoke(await this.tokenNamed(name)),
  }));
}
