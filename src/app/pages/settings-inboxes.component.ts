import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { normaliseSender } from '../shared/documents.util';
import { InboundApi, InboundMailbox, InboundSettings, MailboxKind } from '../services/domains/inbound.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { ToggleComponent } from '../kit/toggle.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';

/**
 * Settings → Inboxes: the two addresses suppliers and the bank send documents to, who may send
 * to them, whether confident invoices are booked without review, and whether documents sent on
 * WhatsApp go to the documents inbox too. Admins edit; finance readers can see the addresses.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-inboxes',
  imports: [FormsModule, TranslatePipe, PageComponent, IconComponent, ToggleComponent],
  template: `
    <app-page [label]="'inboxes.title' | translate" [figure]="'' + (settings()?.mailboxes?.length ?? 0)" [trailing]="heroTrailing()" [loading]="!settings() && !failed()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'inboxes.subtitle' | translate }}</p>

      @if (settings(); as s) {
        <div class="grid max-w-[860px] gap-2">
          @if (s.aiEnabled) {
            <p class="tile flex items-center gap-2 px-4 py-3 text-[13px]">
              <app-icon name="document_scanner" [size]="18" class="shrink-0 text-conf-high" />
              <span>{{ 'inboxes.aiOn' | translate: { model: s.documentModel || '—' } }}</span>
            </p>
          } @else {
            <p class="tile px-4 py-3 text-[13px] text-secondary">{{ 'inboxes.aiOff' | translate }}</p>
          }

          @for (m of s.mailboxes; track m.id) {
            <section class="card grid gap-5 px-5 py-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="card-title flex items-center gap-2">
                  <app-icon [name]="m.kind === 'VENDOR_INVOICES' ? 'receipt_long' : 'account_balance'" class="text-secondary" />
                  {{ ('inboxes.kind.' + m.kind) | translate }}
                </h2>
                @if (!m.active) { <span class="chip chip-neutral">{{ 'inboxes.paused' | translate }}</span> }
              </div>

              <div>
                <span class="field-label">{{ 'inboxes.address' | translate }}</span>
                <div class="flex min-w-0 items-center gap-1">
                  <code class="field flex min-w-0 items-center font-mono text-[12px]" dir="ltr"><span class="truncate">{{ m.address }}</span></code>
                  <button type="button" class="btn btn-white shrink-0" (click)="copy(m.address)"><app-icon name="content_copy" [size]="18" />{{ 'inboxes.copy' | translate }}</button>
                </div>
                <p class="mt-1.5 text-[12px] text-secondary">{{ ('inboxes.addressHint.' + m.kind) | translate }}</p>
              </div>

              <div>
                <span class="field-label">{{ 'inboxes.trusted' | translate }}</span>
                <div class="flex flex-wrap gap-1.5">
                  @for (a of m.allowedSenders; track a) {
                    <span class="chip chip-white h-7 gap-1 text-[12px] font-medium" dir="ltr">{{ a }}
                      @if (canEdit()) {
                        <button type="button" class="inline-flex items-center border-0 bg-transparent p-0 text-secondary hover:text-black" (click)="removeSender(m, a)" [attr.aria-label]="'inboxes.removeSender' | translate: { sender: a }">
                          <app-icon name="close" [size]="14" /></button>
                      }
                    </span>
                  } @empty {
                    <span class="text-[12px] text-secondary">{{ 'inboxes.anySender' | translate }}</span>
                  }
                </div>
                @if (canEdit()) {
                  <div class="mt-2 flex gap-1">
                    <input class="field" dir="ltr" [id]="'inbox-sender-' + m.kind" [placeholder]="'inboxes.senderPlaceholder' | translate" [attr.aria-label]="'inboxes.trusted' | translate"
                      [(ngModel)]="drafts[m.id]" (keydown.enter)="addSender(m)" />
                    <button type="button" class="btn btn-white shrink-0" [disabled]="busy() || !drafts[m.id]" (click)="addSender(m)">{{ 'inboxes.add' | translate }}</button>
                  </div>
                }
                <p class="mt-1.5 text-[12px] text-secondary">{{ 'inboxes.trustedHint' | translate }}</p>
              </div>

              @if (m.kind === 'VENDOR_INVOICES') {
                <div class="flex items-start gap-3">
                  <app-toggle class="mt-0.5" [checked]="m.autoBook" (checkedChange)="save(m, { autoBook: !m.autoBook })"
                    [disabled]="!canEdit() || busy()" [label]="'inboxes.autoBook' | translate" />
                  <span>
                    <span class="block text-[13px] font-medium">{{ 'inboxes.autoBook' | translate }}</span>
                    <span class="text-[12px] text-secondary">{{ 'inboxes.autoBookHint' | translate }}</span>
                  </span>
                </div>
              }

              <div class="flex items-start gap-3">
                <app-toggle class="mt-0.5" [checked]="m.active" (checkedChange)="save(m, { active: !m.active })"
                  [disabled]="!canEdit() || busy()" [label]="'inboxes.active' | translate" />
                <span>
                  <span class="block text-[13px] font-medium">{{ 'inboxes.active' | translate }}</span>
                  <span class="text-[12px] text-secondary">{{ 'inboxes.activeHint' | translate }}</span>
                </span>
              </div>

              @if (canEdit()) {
                <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                  <span class="text-[12px] text-secondary">{{ 'inboxes.rotateHint' | translate }}</span>
                  <button type="button" class="btn btn-sm bg-neg-bg text-neg" [disabled]="busy()" (click)="rotate(m)"><app-icon name="autorenew" [size]="16" />{{ 'inboxes.rotate' | translate }}</button>
                </div>
              }
            </section>
          }

          <section class="card px-5 py-4">
            <div class="flex items-start gap-3">
              <app-toggle class="mt-0.5" [checked]="s.whatsappDocuments" (checkedChange)="saveWhatsapp(!s.whatsappDocuments)"
                [disabled]="!canEdit() || busy()" [label]="'inboxes.whatsapp' | translate" />
              <span>
                <span class="block text-[13px] font-medium">{{ 'inboxes.whatsapp' | translate }}</span>
                <span class="text-[12px] text-secondary">{{ 'inboxes.whatsappHint' | translate }}</span>
              </span>
            </div>
          </section>
          @if (!canEdit()) {
            <p class="text-[12px] text-secondary">{{ 'inboxes.readOnly' | translate }}</p>
          }
        </div>
      }
    </app-page>
  `,
})
export class SettingsInboxesComponent implements OnInit {
  private api = inject(InboundApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  settings = signal<InboundSettings | null>(null);
  busy = signal(false);
  drafts: Record<string, string> = {};

  canEdit(): boolean {
    return this.state.hasAuthority('ADMIN_ACCESS');
  }

  ngOnInit(): void {
    this.api.settings().subscribe({ next: s => this.settings.set(s), error: e => { this.failed.set(true); this.fail(e); } });
  }

  copy(address: string): void {
    navigator.clipboard?.writeText(address).then(
      () => this.toast.show(this.i18n.t('inboxes.copied'), { type: 'success' }),
      () => this.toast.show(address, { type: 'info' }),
    );
  }

  addSender(m: InboundMailbox): void {
    const value = normaliseSender(this.drafts[m.id] ?? '');
    if (!value) {
      this.toast.show(this.i18n.t('inboxes.invalidSender'), { type: 'error' });
      return;
    }
    if (m.allowedSenders.includes(value)) {
      this.drafts[m.id] = '';
      return;
    }
    this.save(m, { allowedSenders: [...m.allowedSenders, value] }, () => { this.drafts[m.id] = ''; });
  }

  removeSender(m: InboundMailbox, sender: string): void {
    this.save(m, { allowedSenders: m.allowedSenders.filter(a => a !== sender) });
  }

  save(m: InboundMailbox, change: { allowedSenders?: string[]; autoBook?: boolean; active?: boolean }, after?: () => void): void {
    this.busy.set(true);
    this.api.updateMailbox(m.id, change).subscribe({
      next: updated => {
        this.busy.set(false);
        this.replace(updated);
        after?.();
        this.toast.show(this.i18n.t('inboxes.saved'), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  async rotate(m: InboundMailbox): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('inboxes.rotateTitle'),
      message: this.i18n.t('inboxes.rotateText', { address: m.address }),
      confirmLabel: this.i18n.t('inboxes.rotate'), cancelLabel: this.i18n.t('inboxes.cancel'), danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.rotate(m.id).subscribe({
      next: updated => {
        this.busy.set(false);
        this.replace(updated);
        this.toast.show(this.i18n.t('inboxes.rotated'), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  saveWhatsapp(on: boolean): void {
    this.busy.set(true);
    this.api.saveSettings(on).subscribe({
      next: s => {
        this.busy.set(false);
        this.settings.set(s);
        this.toast.show(this.i18n.t('inboxes.saved'), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  private replace(m: InboundMailbox): void {
    this.settings.update(s => s ? { ...s, mailboxes: s.mailboxes.map(x => x.id === m.id ? m : x) } : s);
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    this.toast.show(err?.error?.detail || this.i18n.t('inboxes.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The settings could not be read: the hero stops showing its loading state. */
  protected failed = signal(false);

  /** Grey part of the hero figure: how many of the inboxes accept documents. */
  protected heroTrailing(): string {
    const boxes = this.settings()?.mailboxes ?? [];
    return boxes.length ? ' ' + this.i18n.t('nx.stb.activeN', { n: boxes.filter(m => m.active).length }) : '';
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  /** The page may have just been opened by the command: the inboxes get a moment to arrive. */
  private async box(kind: unknown): Promise<InboundMailbox> {
    for (let waited = 0; !this.settings() && !this.failed() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const hit = this.settings()?.mailboxes.find(m => m.kind === (kind as MailboxKind));
    if (!hit) throw new VoiceError('nx.stb.voice.inbNone');
    return hit;
  }
  /** "billing at acme dot com", "acme.com" (heard as "acme com"): the address or domain it stands for. */
  private spokenSender(spoken: unknown): string {
    const words = String(spoken).toLowerCase().replace(/\b(?:dot|point)\b/g, ' ').replace(/\b(?:at|arobase|chez)\b|@/g, ' @ ').split(/[\s.]+/).filter(Boolean);
    const at = words.indexOf('@');
    const raw = at > 0 ? words.slice(0, at).join('.') + '@' + words.slice(at + 1).join('.') : '@' + words.filter(w => w !== '@').join('.');
    const value = normaliseSender(raw);
    if (!value) throw new VoiceError('inboxes.invalidSender');
    return value;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.inboxes.copy': async kind => this.copy((await this.box(kind)).address),
    'settings.inboxes.active': async (kind, on) => { const m = await this.box(kind); if (m.active !== (on === true)) this.save(m, { active: on === true }); },
    'settings.inboxes.autoBook': async on => { const m = await this.box('VENDOR_INVOICES'); if (m.autoBook !== (on === true)) this.save(m, { autoBook: on === true }); },
    'settings.inboxes.whatsapp': async on => { await this.box('VENDOR_INVOICES'); if (this.settings()?.whatsappDocuments !== (on === true)) this.saveWhatsapp(on === true); },
    'settings.inboxes.rotate': async kind => this.rotate(await this.box(kind)),
    'settings.inboxes.sender.form': async kind => {
      const m = await this.box(kind);
      setTimeout(() => document.getElementById('inbox-sender-' + m.kind)?.focus());
    },
    // The address is only written into the field: a spoken address is checked by eye before it is trusted.
    'settings.inboxes.sender.fill': async (kind, spoken) => {
      const m = await this.box(kind);
      this.drafts[m.id] = this.spokenSender(spoken);
      setTimeout(() => document.getElementById('inbox-sender-' + m.kind)?.focus());
    },
    'settings.inboxes.sender.remove': async (kind, spoken) => {
      const m = await this.box(kind);
      const plain = (v: string): string => v.toLowerCase().replace(/\b(?:dot|point|at|arobase|chez)\b/g, '').replace(/[^a-z0-9]/g, '');
      const wanted = plain(String(spoken));
      const hit = wanted ? m.allowedSenders.find(a => plain(a) === wanted) ?? m.allowedSenders.find(a => plain(a).endsWith(wanted)) : undefined;
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
      this.removeSender(m, hit);
    },
  }));
}
