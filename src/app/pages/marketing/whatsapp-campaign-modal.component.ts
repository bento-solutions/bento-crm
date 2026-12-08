import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PartnersService } from '../../services/domains';
import { WhatsAppCampaignsService } from '../../services/domains/whatsapp-campaigns.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

/**
 * Composer for a WhatsApp campaign: pick contacts, pick an approved template,
 * configure the relance, send. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-whatsapp-campaign-modal',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="open()" [title]="'whatsapp.newCampaign' | translate" [width]="720" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div class="card grid max-h-[62dvh] gap-4 overflow-y-auto p-4">

        <!-- No connected number means nothing can send; say so before the agent fills in the whole form. -->
        @if (!wa.hasAccount()) {
          <div class="tile-white flex items-start gap-3 px-4 py-3" role="status">
            <app-icon name="warning" [size]="20" class="flex-none text-conf-mid" />
            <div class="min-w-0 flex-1">
              <p class="text-[13px] font-semibold">{{ 'nx.mk.wa.noAccount' | translate }}</p>
              <p class="mt-0.5 text-[12px] text-secondary">{{ 'nx.mk.wa.noAccountHint' | translate }}</p>
              <button type="button" class="btn btn-surface btn-sm mt-2" (click)="wa.connectMock()">{{ 'nx.mk.wa.connectMock' | translate }}</button>
            </div>
          </div>
        }

        <label for="campaign_title"><span class="field-label">{{ 'whatsapp.campaignTitle' | translate }} *</span>
          <input class="field" id="campaign_title" name="title" type="text" [(ngModel)]="title" [placeholder]="'whatsapp.relanceDevis' | translate" /></label>

        <!-- Contact picker -->
        <div>
          <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span class="field-label mb-0" id="wa_recipients_label">{{ 'nx.mk.recipients' | translate }} *
              <span class="num text-black">({{ 'nx.mk.nSelected' | translate: { n: selectedIds().size } }})</span></span>
            <span class="flex gap-1">
              <button type="button" class="btn btn-white btn-sm" (click)="selectAllVisible()">{{ 'whatsapp.selectAll' | translate }}</button>
              <button type="button" class="btn btn-white btn-sm" (click)="clearSelection()">{{ 'whatsapp.clear' | translate }}</button>
            </span>
          </div>
          <label class="relative mb-2 block">
            <app-icon name="search" [size]="18" class="absolute start-3 top-3 text-faint" />
            <input class="field ps-10" type="search" name="search" [(ngModel)]="search" [placeholder]="'whatsapp.searchContacts' | translate" [attr.aria-label]="'whatsapp.searchContacts' | translate" />
          </label>
          <div class="tile-white max-h-56 overflow-y-auto p-1" role="group" aria-labelledby="wa_recipients_label">
            @for (p of filteredPartners(); track p.id) {
              <button type="button" class="flex w-full items-center gap-3 rounded-[10px] border-0 px-3 py-2 text-start" [class]="selectedIds().has(p.id) ? 'bg-primary-wash' : 'bg-transparent'"
                [attr.aria-pressed]="selectedIds().has(p.id)" (click)="toggle(p.id)">
                <span class="grid size-[18px] flex-none place-items-center rounded-[5px] border" [class]="selectedIds().has(p.id) ? 'border-black bg-black text-white' : 'border-bar bg-white'">
                  @if (selectedIds().has(p.id)) { <app-icon name="check" [size]="14" /> }
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[13px] font-medium">{{ p.name }}</span>
                  <span class="block truncate text-[12px] text-secondary"><span class="num" dir="ltr">{{ p.phone || ('nx.mk.wa.noPhoneNumber' | translate) }}</span>@if (p.city) { · {{ p.city }} }</span>
                </span>
                <!-- Flagged before sending rather than after: a contact with no phone can never receive the campaign. -->
                @if (!p.phone) { <span class="chip chip-neutral flex-none text-conf-mid">{{ 'nx.mk.noPhone' | translate }}</span> }
              </button>
            } @empty {
              <p class="px-3 py-6 text-center text-[13px] text-secondary">{{ 'nx.mk.wa.noMatch' | translate }}</p>
            }
          </div>
          @if (selectedWithoutPhone() > 0) {
            <p class="mt-1.5 text-[12px] text-conf-mid">{{ 'nx.mk.wa.withoutPhone' | translate: { n: selectedWithoutPhone() } }}</p>
          }
        </div>

        @if (linked()) {
          <!-- Linked personal number: plain text, paced to protect the number. -->
          <div class="tile-white px-4 py-3 text-[12px] text-secondary" role="note">
            <p class="font-semibold text-black">{{ (wa.account()?.linkedPhone ? 'nx.mk.wa.linkedFromPhone' : 'nx.mk.wa.linkedFrom') | translate: { phone: wa.account()?.linkedPhone || '' } }}</p>
            <p class="mt-1">{{ 'nx.mk.wa.linkedPacing' | translate: { days: estimatedDays() } }}</p>
          </div>
          <label for="linked_body"><span class="field-label">{{ 'nx.mk.message' | translate }} *</span>
            <textarea class="field h-auto py-2.5" id="linked_body" name="body" rows="4" maxlength="4096" [(ngModel)]="bodyPreview" [placeholder]="'nx.mk.wa.linkedBodyPh' | translate"></textarea></label>
        } @else {
          <!-- Template -->
          <div class="grid gap-3 min-[560px]:grid-cols-3">
            <label class="min-[560px]:col-span-2" for="approved_template_na"><span class="field-label">{{ 'whatsapp.approvedTemplate' | translate }} *</span>
              <input class="field num" id="approved_template_na" name="templateName" type="text" dir="ltr" [(ngModel)]="templateName" [placeholder]="'whatsapp.firstContact' | translate" /></label>
            <label for="language"><span class="field-label">{{ 'whatsapp.language' | translate }}</span>
              <select class="field" id="language" name="templateLang" [(ngModel)]="templateLang">
                <option value="fr">fr</option>
                <option value="ar">ar</option>
                <option value="en">en</option>
              </select></label>
          </div>
          <label for="template_params"><span class="field-label">{{ 'nx.mk.wa.variables' | translate }} <span class="font-normal">{{ 'nx.mk.wa.variablesHint' | translate: { a: token1, b: token2 } }}</span></span>
            <input class="field" id="template_params" name="params" type="text" [(ngModel)]="paramsRaw" [placeholder]="'nx.mk.wa.variablesPh' | translate" /></label>
          <label for="body_preview"><span class="field-label">{{ 'nx.mk.wa.preview' | translate }} <span class="font-normal">{{ 'nx.mk.wa.previewHint' | translate }}</span></span>
            <textarea class="field h-auto py-2.5" id="body_preview" name="preview" rows="2" [(ngModel)]="bodyPreview" [placeholder]="'nx.mk.wa.previewPh' | translate"></textarea></label>
        }

        <!-- Relance -->
        <div class="tile-white grid gap-3 px-4 py-3">
          <label class="flex cursor-pointer items-center gap-2.5" for="followup_enabled">
            <input id="followup_enabled" name="followupEnabled" type="checkbox" [(ngModel)]="followupEnabled" />
            <span class="text-[13px] font-medium">{{ 'nx.mk.wa.followup' | translate }}</span>
          </label>

          @if (followupEnabled()) {
            <div class="grid gap-3 min-[560px]:grid-cols-2">
              <label for="delay_days"><span class="field-label">{{ 'whatsapp.delay' | translate }}</span>
                <input class="field num bg-surface" id="delay_days" name="delayDays" type="number" min="1" [(ngModel)]="followupDelayDays" /></label>
              @if (!linked()) {
                <label for="relance_template"><span class="field-label">{{ 'whatsapp.relanceTemplate' | translate }}</span>
                  <input class="field num bg-surface" id="relance_template" name="followupTemplate" type="text" dir="ltr" [(ngModel)]="followupTemplateName" [placeholder]="'whatsapp.relanceTemplateCode' | translate" /></label>
              }
            </div>
            @if (linked()) {
              <label for="relance_body"><span class="field-label">{{ 'nx.mk.wa.followupBody' | translate }} *</span>
                <textarea class="field h-auto bg-surface py-2.5" id="relance_body" name="followupBody" rows="2" maxlength="4096" [(ngModel)]="followupBody" [placeholder]="'nx.mk.wa.followupBodyPh' | translate"></textarea></label>
            }

            <!-- Turns a three-day test cycle into a three-minute one. -->
            @if (wa.isMock()) {
              <div class="flex flex-wrap items-center gap-2 text-[12px] text-conf-mid">
                <label class="flex cursor-pointer items-center gap-2.5" for="test_mode">
                  <input id="test_mode" name="testMode" type="checkbox" [(ngModel)]="testMode" />
                  <span>{{ 'nx.mk.wa.testBefore' | translate }}</span>
                </label>
                <input class="field num h-8 w-16 bg-surface px-2" name="delayMinutes" type="number" min="1" [(ngModel)]="followupDelayMinutes" [attr.aria-label]="'nx.mk.wa.testMinutes' | translate" />
                <span>{{ 'nx.mk.wa.testAfter' | translate }}</span>
              </div>
            }
          }
        </div>
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p class="min-w-0 flex-1 text-[12px] text-secondary" aria-live="polite">
          @if (validationError()) {
            <span class="font-medium text-danger">{{ validationError() }}</span>
          } @else if (launchBlocker()) {
            <span class="font-medium text-conf-mid">{{ launchBlocker() }}</span>
          } @else {
            {{ 'nx.mk.wa.sendingTo' | translate: { n: sendableCount() } }}
          }
        </p>
        <div class="flex flex-wrap gap-1">
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-white" [disabled]="!!validationError() || wa.isSending()" (click)="submit(false)">{{ 'nx.mk.wa.saveDraft' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="!!validationError() || !!launchBlocker() || wa.isSending()" (click)="submit(true)">
            <app-icon name="send" [size]="18" class="rtl:-scale-x-100" />
            {{ (wa.isSending() ? 'nx.mk.wa.sending' : linked() ? 'nx.mk.wa.startSending' : 'nx.mk.wa.sendNow') | translate }}
          </button>
        </div>
      </div>
    </app-dialog>
  `,
})
export class WhatsAppCampaignModalComponent {
  open = input<boolean>(false);
  closed = output<void>();
  created = output<string>();

  partnersService = inject(PartnersService);
  wa = inject(WhatsAppCampaignsService);

  title = signal('');
  search = signal('');
  templateName = signal('');
  templateLang = signal('fr');
  paramsRaw = signal('');
  bodyPreview = signal('');
  followupEnabled = signal(true);
  followupDelayDays = signal(3);
  followupTemplateName = signal('');
  followupBody = signal('');
  testMode = signal(false);
  followupDelayMinutes = signal(2);

  selectedIds = signal<Set<string>>(new Set());

  constructor() {
    this.partnersService.load();
    this.wa.loadAccount();
  }

  filteredPartners = computed(() => {
    const q = this.search().toLowerCase().trim();
    const all = this.partnersService.allPartners();
    if (!q) return all;
    return all.filter(p =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q) ||
      (p.city || '').toLowerCase().includes(q)
    );
  });

  private selectedPartners = computed(() =>
    this.partnersService.allPartners().filter(p => this.selectedIds().has(p.id))
  );

  selectedWithoutPhone = computed(() => this.selectedPartners().filter(p => !p.phone).length);
  sendableCount = computed(() => this.selectedPartners().filter(p => !!p.phone).length);

  /** A personal number linked through the bot: plain text, paced, no templates. */
  linked = computed(() => this.wa.account()?.provider === 'BAILEYS');

  /** Rough duration at the default cap of 15 new chats a day. */
  estimatedDays = computed(() => Math.max(1, Math.ceil(this.sendableCount() / 15)));

  validationError = computed(() => {
    if (!this.wa.hasAccount()) return this.t('nx.mk.wa.err.account');
    if (!this.title().trim()) return this.t('whatsapp.giveTitle');
    if (this.linked()) {
      if (!this.bodyPreview().trim()) return this.t('nx.mk.wa.err.body');
      if (this.followupEnabled() && !this.followupBody().trim()) return this.t('nx.mk.wa.err.followupBody');
    } else if (!this.templateName().trim()) return this.t('nx.mk.wa.err.template');
    if (this.selectedIds().size === 0) return this.t('nx.mk.wa.err.noContact');
    if (this.sendableCount() === 0) return this.t('nx.mk.wa.err.noPhone');
    return null;
  });

  /** A draft can be saved while the linked number is offline; launching needs a live session. */
  launchBlocker = computed(() =>
    this.linked() && this.wa.account()?.sessionState !== 'open'
      ? this.t('nx.mk.wa.err.offline')
      : null);

  toggle(id: string): void {
    // Signals compare by reference, so mutating the existing Set would not trigger
    // recomputation of the derived counts.
    const next = new Set(this.selectedIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.selectedIds.set(next);
  }

  selectAllVisible(): void {
    const next = new Set(this.selectedIds());
    this.filteredPartners().forEach(p => next.add(p.id));
    this.selectedIds.set(next);
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  submit(launchNow: boolean): void {
    if (this.validationError() || (launchNow && this.launchBlocker())) return;

    this.wa.create({
      title: this.title().trim(),
      templateName: this.linked() ? undefined : this.templateName().trim(),
      templateLang: this.templateLang(),
      templateParams: this.paramsRaw().split(',').map(s => s.trim()).filter(Boolean),
      bodyPreview: this.bodyPreview().trim() || undefined,
      partnerIds: Array.from(this.selectedIds()),
      followupEnabled: this.followupEnabled(),
      followupDelayDays: this.followupDelayDays(),
      followupTemplateName: this.linked() ? undefined : this.followupTemplateName().trim() || undefined,
      followupBody: this.linked() ? this.followupBody().trim() || undefined : undefined,
      followupDelayMinutes: this.testMode() ? this.followupDelayMinutes() : undefined,
      launchNow,
    }, (campaignId) => {
      this.reset();
      this.created.emit(campaignId);
      this.closed.emit();
    });
  }

  private reset(): void {
    this.title.set('');
    this.search.set('');
    this.templateName.set('');
    this.paramsRaw.set('');
    this.bodyPreview.set('');
    this.followupTemplateName.set('');
    this.followupBody.set('');
    this.selectedIds.set(new Set());
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  /** The messages above are translated; reading the language keeps them in step when it changes. */
  private t(key: string, params?: Record<string, string | number>): string { this.i18n.currentLang(); return this.i18n.t(key, params); }
  /** Literal WhatsApp template placeholders, shown in the variables hint. */
  readonly token1 = '{{1}}';
  readonly token2 = '{{2}}';
}
