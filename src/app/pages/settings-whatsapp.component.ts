import { Component, DestroyRef, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { UserPickerComponent } from '../shared/user-picker.component';
import { formatPhone } from '../shared/whatsapp/wa-format';
import {
  AutoCreateLeads, InboxVisibility, WhatsAppAccountApi, WhatsAppSession, WhatsAppSettings
} from '../services/domains/whatsapp-account.service';
import { BlockedNumber, WhatsAppInboxStore } from '../services/domains/whatsapp-inbox.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const PAIRING_STATES = new Set(['pairing', 'connecting']);

type LimitKey = 'replyMinGapSeconds' | 'outreachMinGapSeconds' | 'outreachPerHour' | 'newChatsPerDay';

/**
 * Settings → WhatsApp: link the organization's number as a device (pairing code typed on the
 * phone), watch its state live, and choose how the inbox treats new numbers, who sees what, and
 * how fast outreach may go. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-whatsapp',
  imports: [FormsModule, TranslatePipe, UserPickerComponent, PageComponent, IconComponent],
  template: `
    <app-page [label]="'waSettings.title' | translate" [figure]="chip().label | translate" [trailing]="heroTrailing()" [loading]="loading()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'waSettings.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        @if (session(); as s) {
          @if (!s.botConfigured) {
            <p class="tile flex items-start gap-2 px-4 py-3 text-[13px] text-conf-mid">
              <app-icon name="warning" [size]="18" class="shrink-0" />{{ 'waSettings.botMissing' | translate }}
            </p>
          }
        }

        <!-- Connection -->
        <section class="card grid gap-4 px-5 py-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="card-title">{{ 'nx.stb.wa.connection' | translate }}</h2>
            <span class="chip" [class]="chip().cls">{{ chip().label | translate }}</span>
          </div>
          @if (loading()) {
            <p class="text-[13px] text-secondary">{{ 'inbox.loading' | translate }}</p>
          } @else if (state() === 'open') {
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p class="num text-[20px] font-medium" dir="ltr">{{ phone(session()?.linkedPhone) }}</p>
                @if (session()?.linkedAt) {
                  <p class="text-[12px] text-secondary">{{ 'waSettings.linkedSince' | translate: { date: date(session()?.linkedAt) } }}</p>
                }
              </div>
              <button type="button" class="btn bg-neg-bg text-neg" [disabled]="busy()" (click)="unlink()">
                {{ 'waSettings.unlink' | translate }}
              </button>
            </div>
          } @else if (state() === 'pairing' && session()?.pairingCode) {
            <div class="grid items-start gap-4 min-[640px]:grid-cols-2">
              <div class="tile-white px-5 py-5 text-center">
                <p class="mb-2 text-[12px] text-secondary">{{ 'waSettings.codeFor' | translate: { phone: phone(session()?.requestedPhone) } }}</p>
                <p class="num font-mono text-[30px] font-semibold tracking-[0.25em]" dir="ltr" aria-live="polite">{{ session()?.pairingCode }}</p>
                <p class="mt-3 text-[12px] text-secondary">
                  {{ 'waSettings.expiresIn' | translate: { time: countdown() } }}
                  · {{ 'waSettings.attempt' | translate: { n: session()?.pairingAttempt ?? 1, max: 5 } }}
                </p>
              </div>
              <ol class="grid list-decimal gap-2 ps-5 text-[13px]">
                <li>{{ 'waSettings.step1' | translate }}</li>
                <li>{{ 'waSettings.step2' | translate }}</li>
                <li>{{ 'waSettings.step3' | translate }}</li>
                <li>{{ 'waSettings.step4' | translate }}</li>
              </ol>
            </div>
            <p class="text-[12px] text-secondary">{{ 'waSettings.pairingHint' | translate }}</p>
          } @else if (state() === 'connecting' || state() === 'reconnecting' || (state() === 'pairing' && !session()?.pairingCode)) {
            <p class="flex items-center gap-2 text-[13px] text-secondary">
              <app-icon name="progress_activity" [size]="18" class="animate-spin" />{{ 'waSettings.connecting' | translate }}
            </p>
          } @else {
            @if (state() === 'replaced') {
              <p class="tile-white px-4 py-3 text-[13px] text-conf-mid">{{ 'waSettings.replacedHelp' | translate }}</p>
            } @else if (state() === 'logged_out') {
              <p class="tile-white px-4 py-3 text-[13px] text-conf-mid">{{ 'waSettings.loggedOutHelp' | translate }}</p>
            } @else if (state() === 'pairing_failed') {
              <p class="tile-white px-4 py-3 text-[13px] text-conf-mid">{{ 'waSettings.pairingFailedHelp' | translate }}</p>
            }
            @if (session()?.error && state() !== 'stopped') {
              <p class="field-error">{{ session()?.error }}</p>
            }
            <div class="flex flex-wrap items-end gap-2">
              <label class="min-w-[220px] flex-1">
                <span class="field-label">{{ 'waSettings.phoneLabel' | translate }}</span>
                <input type="tel" dir="ltr" class="field num" [placeholder]="phonePlaceholder"
                  [ngModel]="phoneInput()" (ngModelChange)="phoneInput.set($event)" autocomplete="tel" />
              </label>
              <button type="button" class="btn btn-black"
                [disabled]="busy() || !phoneInput().trim() || !session()?.botConfigured" (click)="link()">
                {{ 'waSettings.getCode' | translate }}
              </button>
              @if (state() === 'replaced' || (state() === 'stopped' && session()?.linkedPhone)) {
                <button type="button" class="btn btn-white" [disabled]="busy()" (click)="reconnect()">
                  {{ 'waSettings.reconnect' | translate }}
                </button>
              }
            </div>
            <p class="text-[12px] text-secondary">{{ 'waSettings.linkHint' | translate }}</p>
          }
        </section>

        <!-- Leads & visibility -->
        @if (settings(); as st) {
          <section class="card grid gap-5 px-5 py-4">
            <h2 class="card-title">{{ 'waSettings.leadsTitle' | translate }}</h2>
            <fieldset class="m-0 grid gap-1 border-0 p-0">
              <legend class="mb-2 p-0 text-[13px] font-semibold">{{ 'waSettings.autoLeads' | translate }}</legend>
              @for (opt of autoOptions; track opt) {
                <label class="tile-white flex cursor-pointer items-start gap-3 px-4 py-3">
                  <input type="radio" name="autoLeads" class="mt-1 accent-black" [value]="opt" [ngModel]="st.autoCreateLeads"
                    (ngModelChange)="patch({ autoCreateLeads: $event })" />
                  <span>
                    <span class="block text-[13px] font-semibold">{{ ('waSettings.auto.' + opt) | translate }}</span>
                    <span class="text-[12px] text-secondary">{{ ('waSettings.auto.' + opt + '.hint') | translate }}</span>
                  </span>
                </label>
              }
            </fieldset>
            <fieldset class="m-0 grid gap-1 border-0 p-0">
              <legend class="mb-2 p-0 text-[13px] font-semibold">{{ 'waSettings.visibility' | translate }}</legend>
              @for (opt of visibilityOptions; track opt) {
                <label class="tile-white flex cursor-pointer items-start gap-3 px-4 py-3">
                  <input type="radio" name="visibility" class="mt-1 accent-black" [value]="opt" [ngModel]="st.visibility"
                    (ngModelChange)="patch({ visibility: $event })" />
                  <span>
                    <span class="block text-[13px] font-semibold">{{ ('waSettings.visibility.' + opt) | translate }}</span>
                    <span class="text-[12px] text-secondary">{{ ('waSettings.visibility.' + opt + '.hint') | translate }}</span>
                  </span>
                </label>
              }
            </fieldset>
            <div class="max-w-[380px]">
              <p class="text-[13px] font-semibold">{{ 'waSettings.defaultAssignee' | translate }}</p>
              <p class="mb-2 text-[12px] text-secondary">{{ 'waSettings.defaultAssigneeHint' | translate }}</p>
              <app-user-picker [value]="st.defaultAssigneeUserId ?? ''" (valueChange)="patch({ defaultAssigneeUserId: $event || null })" />
            </div>

            <details [open]="limitsOpen()" #limits (toggle)="limitsOpen.set(limits.open)">
              <summary class="cursor-pointer text-[13px] font-semibold">{{ 'waSettings.limits' | translate }}</summary>
              <p class="mb-3 mt-2 text-[12px] text-secondary">{{ 'waSettings.limitsHint' | translate }}</p>
              <div class="grid gap-3 min-[640px]:grid-cols-2">
                @for (f of limitFields; track f.key) {
                  <label>
                    <span class="field-label">{{ f.label | translate }}</span>
                    <input type="number" min="0" class="field num" [placeholder]="f.placeholder"
                      [ngModel]="st[f.key]" (ngModelChange)="patchNumber(f.key, $event)" />
                  </label>
                }
              </div>
            </details>

            <div class="flex justify-end">
              <button type="button" class="btn btn-black" [disabled]="busy() || !dirty()" (click)="saveSettings()">
                {{ 'waSettings.save' | translate }}
              </button>
            </div>
          </section>
        }

        <!-- Ignored numbers -->
        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'waSettings.ignoredTitle' | translate }}</h2>
          <p class="mt-1 text-[13px] text-secondary">{{ 'waSettings.ignoredHint' | translate }}</p>
          <div class="mt-2 divide-y divide-line">
            @for (b of blocked(); track b.id) {
              <div class="flex items-center justify-between gap-3 py-2.5">
                <span class="num text-[13px]" dir="ltr">{{ phone(b.phone) }}</span>
                <button type="button" class="btn btn-white btn-sm" (click)="unblock(b)">{{ 'waSettings.stopIgnoring' | translate }}</button>
              </div>
            } @empty {
              <p class="py-1 text-[12px] text-secondary">{{ 'waSettings.noIgnored' | translate }}</p>
            }
          </div>
        </section>
      </div>
    </app-page>
  `
})
export class SettingsWhatsAppComponent implements OnInit, OnDestroy {
  private confirmDialog = inject(ConfirmService);
  private api = inject(WhatsAppAccountApi);
  private inbox = inject(WhatsAppInboxStore);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected session = signal<WhatsAppSession | null>(null);
  protected settings = signal<WhatsAppSettings | null>(null);
  protected blocked = signal<BlockedNumber[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);
  protected dirty = signal(false);
  protected phoneInput = signal('');
  private now = signal(Date.now());

  protected readonly autoOptions: AutoCreateLeads[] = ['OFF', 'INBOUND', 'INBOUND_AND_PHONE'];
  protected readonly visibilityOptions: InboxVisibility[] = ['ASSIGNED', 'ALL'];
  protected readonly limitFields: { key: LimitKey; label: string; placeholder: string }[] = [
    { key: 'replyMinGapSeconds', label: 'waSettings.replyGap', placeholder: '3' },
    { key: 'outreachMinGapSeconds', label: 'waSettings.outreachGap', placeholder: '10' },
    { key: 'outreachPerHour', label: 'waSettings.outreachPerHour', placeholder: '30' },
    { key: 'newChatsPerDay', label: 'waSettings.newChatsPerDay', placeholder: '15' },
  ];

  protected state = computed(() => {
    const s = this.session();
    return s?.provider === 'BAILEYS' ? (s.state ?? 'stopped') : 'none';
  });

  protected chip = computed(() => {
    switch (this.state()) {
      case 'open': return { label: 'waSettings.state.open', cls: 'chip-pos' };
      case 'pairing':
      case 'connecting':
      case 'reconnecting': return { label: 'waSettings.state.' + this.state(), cls: 'chip-neutral text-conf-mid' };
      case 'logged_out':
      case 'replaced':
      case 'pairing_failed':
      case 'error': return { label: 'waSettings.state.' + this.state(), cls: 'chip-neg' };
      default: return { label: 'waSettings.state.notLinked', cls: 'chip-neutral' };
    }
  });

  protected countdown = computed(() => {
    const expires = this.session()?.pairingExpiresAt;
    if (!expires) return '—';
    const ms = Math.max(0, new Date(expires).getTime() - this.now());
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${m}:${s.toString().padStart(2, '0')}`;
  });

  private ticker: ReturnType<typeof setInterval> | null = null;
  private poller: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Live updates arrive as stream hints; refetch the session whenever one does.
    effect(() => {
      if (this.inbox.sessionVersion() > 0) this.refreshSession();
    });
  }

  ngOnInit(): void {
    this.load();
    this.ticker = setInterval(() => this.now.set(Date.now()), 1000);
    // Fallback while pairing, in case the stream is reconnecting at that moment.
    this.poller = setInterval(() => {
      if (PAIRING_STATES.has(this.state())) this.refreshSession();
    }, 2000);
  }

  ngOnDestroy(): void {
    if (this.ticker) clearInterval(this.ticker);
    if (this.poller) clearInterval(this.poller);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const s = await firstValueFrom(this.api.session());
      this.session.set(s);
      this.phoneInput.set(s.requestedPhone ?? s.linkedPhone ?? '');
      this.settings.set(await firstValueFrom(this.api.settings()));
      this.blocked.set(await firstValueFrom(this.api.blocked()));
    } catch {
      // No WhatsApp account yet: the connection card offers to link one.
      this.session.set({ accountId: '', provider: 'MOCK', botConfigured: true });
    } finally {
      this.loading.set(false);
    }
  }

  private refreshSession(): void {
    this.api.session().subscribe({
      next: s => {
        const wasOpen = this.session()?.state === 'open';
        this.session.set(s);
        if (!wasOpen && s.state === 'open') {
          this.toast.show(this.i18n.t('waSettings.linkedToast', { phone: formatPhone(s.linkedPhone) }));
          if (!this.settings()) this.api.settings().subscribe(st => this.settings.set(st));
        }
      },
      error: () => undefined
    });
  }

  async link(): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.prepare(this.phoneInput().trim()));
      this.session.set(await firstValueFrom(this.api.link()));
      if (!this.settings()) this.settings.set(await firstValueFrom(this.api.settings()));
    });
  }

  async reconnect(): Promise<void> {
    await this.run(async () => this.session.set(await firstValueFrom(this.api.start())));
  }

  async unlink(): Promise<void> {
    const phone = formatPhone(this.session()?.linkedPhone);
    if (!(await this.confirmDialog.ask({ title: this.i18n.t('waSettings.unlink'), message: this.i18n.t('waSettings.unlinkConfirm', { phone }), danger: true, confirmLabel: this.i18n.t('waSettings.unlink') }))) return;
    await this.run(async () => this.session.set(await firstValueFrom(this.api.unlink())));
  }

  patch(change: Partial<WhatsAppSettings>): void {
    const current = this.settings();
    if (!current) return;
    this.settings.set({ ...current, ...change });
    this.dirty.set(true);
  }

  patchNumber(key: LimitKey, value: unknown): void {
    const n = value === '' || value === null || value === undefined ? null : Number(value);
    this.patch({ [key]: Number.isFinite(n as number) ? n : null } as Partial<WhatsAppSettings>);
  }

  async saveSettings(): Promise<void> {
    const current = this.settings();
    if (!current) return;
    await this.run(async () => {
      this.settings.set(await firstValueFrom(this.api.saveSettings(current)));
      this.dirty.set(false);
      this.toast.show(this.i18n.t('waSettings.saved'));
    });
  }

  async unblock(b: BlockedNumber): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.unblock(b.id));
      this.blocked.update(list => list.filter(x => x.id !== b.id));
    });
  }

  phone(p?: string): string {
    return formatPhone(p);
  }

  date(iso?: string): string {
    return iso ? new Date(iso).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      const detail = ((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail);
      this.toast.show(detail || this.i18n.t('waSettings.error'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private users = inject(CrmStateService).users;
  /** A phone number shown as an example of the expected format; not a sentence, so not translated. */
  protected readonly phonePlaceholder = '+212 6 12 34 56 78';
  protected limitsOpen = signal(false);

  /** Grey part of the hero figure: the linked number, once there is one. */
  protected heroTrailing(): string {
    const linked = this.state() === 'open' ? this.session()?.linkedPhone : undefined;
    return linked ? ' ' + formatPhone(linked) : '';
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  /** The page may have just been opened by the command: its data gets a moment to arrive. */
  private async ready(): Promise<WhatsAppSettings> {
    for (let waited = 0; (this.loading() || !this.settings()) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const st = this.settings();
    if (!st) throw new VoiceError('nx.stb.voice.waNotReady');
    return st;
  }
  /** Changes one inbox setting and saves through the page's own save. */
  private async change(patch: Partial<WhatsAppSettings>): Promise<void> {
    await this.ready();
    this.patch(patch);
    await this.saveSettings();
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.whatsapp.link': async () => {
      for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      if (!this.phoneInput().trim() || !this.session()?.botConfigured || this.state() === 'open') throw new VoiceError('nx.stb.voice.waNeedPhone');
      await this.link();
    },
    'settings.whatsapp.reconnect': async () => {
      for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      await this.reconnect();
    },
    'settings.whatsapp.unlink': async () => {
      for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      if (this.state() !== 'open') throw new VoiceError('nx.stb.voice.waNotLinked');
      await this.unlink();
    },
    'settings.whatsapp.autoLeads': mode => this.change({ autoCreateLeads: mode as AutoCreateLeads }),
    'settings.whatsapp.visibility': v => this.change({ visibility: v as InboxVisibility }),
    'settings.whatsapp.assignee': async spoken => {
      await this.ready();
      const wanted = normalize(String(spoken));
      const hit = this.users().find(u => normalize(u.displayName) === wanted) ?? this.users().find(u => normalize(u.displayName).includes(wanted));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
      await this.change({ defaultAssigneeUserId: hit.id });
    },
    'settings.whatsapp.assignee.clear': () => this.change({ defaultAssigneeUserId: null }),
    'settings.whatsapp.limit': async (key, n) => {
      await this.ready();
      this.limitsOpen.set(true);
      this.patchNumber(key as LimitKey, n);
      await this.saveSettings();
    },
    'settings.whatsapp.save': async () => { await this.ready(); await this.saveSettings(); },
    'settings.whatsapp.unblock': async spoken => {
      await this.ready();
      const digits = String(spoken).replace(/\D/g, '').replace(/^0+/, '');
      const hit = digits ? this.blocked().find(b => b.phone.replace(/\D/g, '').endsWith(digits)) : undefined;
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
      await this.unblock(hit);
    },
  }));
}
