import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ApiService } from '../../services/api.service';
import { CrmStateService, Invoice } from '../../services/crm-state.service';
import { remainingAmount } from '../../services/domains/invoice.mapper';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';

type ReminderChannel = 'WhatsApp' | 'SMS' | 'Email';

/**
 * Finance → Recovery: the overdue customer invoices, ticked one by one, and the reminder sent to
 * their customers by WhatsApp, SMS or email. Logic carried over from bento-crm (finance.component.ts).
 */
@Component({
  selector: 'app-finance-recovery',
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent],
  template: `
    <p class="card flex items-start gap-3 px-5 py-4 text-[13px]">
      <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white text-conf-mid"><app-icon name="warning" [size]="18" /></span>
      <span><span class="block font-semibold">{{ 'nx.tfi.fin.rec.title' | translate }}</span>
        <span class="mt-0.5 block text-[12px] text-secondary">{{ 'nx.tfi.fin.rec.hint' | translate }}</span></span>
    </p>

    <div class="mt-2 grid gap-2 min-[1024px]:grid-cols-3">
      <section class="card px-3 py-4 min-[1024px]:col-span-2">
        <h2 class="px-2 text-[13px] font-semibold">{{ 'nx.tfi.fin.rec.overdue' | translate }}</h2>
        <div class="mt-2">
          @for (invoice of invoices(); track invoice.id) {
            <label class="arow cursor-pointer items-center" [class.is-open]="selectedInvoiceIds().includes(invoice.id)">
              <input type="checkbox" class="size-4 flex-none accent-black" [checked]="selectedInvoiceIds().includes(invoice.id)" (change)="toggleInvoiceSelect(invoice.id)" />
              <span class="min-w-0 flex-1">
                <span class="arow-title block truncate">{{ getPartnerName(invoice.partnerId) }}</span>
                <span class="arow-sub block">{{ 'nx.tfi.fin.rec.cityPhone' | translate: { city: getPartnerCity(invoice.partnerId), phone: getPartnerPhone(invoice.partnerId) } }}</span>
                <span class="mt-1 block text-[12px]"><span class="num font-semibold">{{ formatCurrency(remaining(invoice)) }}</span>
                  <span class="text-secondary"> · {{ 'nx.tfi.fin.rec.due' | translate: { date: invoice.dueDate } }}</span></span>
              </span>
              <span class="chip chip-neg flex-none">{{ 'nx.e.istatus.Overdue' | translate }}</span>
            </label>
          } @empty {
            <app-empty-state icon="verified" [title]="'nx.tfi.fin.rec.emptyTitle' | translate" [text]="'nx.tfi.fin.rec.emptyText' | translate" />
          }
        </div>
      </section>

      <section class="card self-start px-5 py-4">
        <h2 class="flex items-center gap-1.5 text-[13px] font-semibold"><app-icon name="send_time_extension" [size]="18" />{{ 'nx.tfi.fin.rec.outbound' | translate }}</h2>

        <div class="mt-3 grid gap-3">
          <div role="group" [attr.aria-label]="'nx.tfi.fin.rec.channel' | translate">
            <span class="field-label">{{ 'nx.tfi.fin.rec.channel' | translate }}</span>
            <div class="grid grid-cols-3 gap-1">
              @for (c of channels; track c.id) {
                <button type="button" class="grid h-[62px] place-items-center gap-0.5 rounded-[12px] border-0 text-[12px]" [attr.aria-pressed]="reminderChannel() === c.id"
                  [class]="reminderChannel() === c.id ? 'bg-black font-semibold text-white' : 'bg-white font-medium text-black'" (click)="reminderChannel.set(c.id)">
                  <app-icon [name]="c.icon" [size]="18" />{{ ('nx.e.channel.' + c.id) | translate }}
                </button>
              }
            </div>
          </div>

          <label class="block"><span class="field-label">{{ 'nx.tfi.fin.rec.language' | translate }}</span>
            <select class="field" [(ngModel)]="reminderLanguage" (change)="updateReminderTemplate()">
              <option value="ar">{{ 'nx.tfi.fin.rec.langAr' | translate }}</option>
              <option value="fr">{{ 'nx.tfi.fin.rec.langFr' | translate }}</option>
            </select></label>

          <label class="block"><span class="field-label">{{ 'nx.tfi.fin.rec.preview' | translate }}</span>
            <textarea class="field" rows="5" dir="auto" [(ngModel)]="reminderMessage"></textarea></label>

          @if (successMessage()) {
            <p class="tile flex items-start gap-2 px-3 py-2.5 text-[12px] text-conf-high" role="status"><app-icon name="check_circle" [size]="16" /><span>{{ successMessage() }}</span></p>
          }
          @if (errorMessage()) {
            <p class="tile flex items-start gap-2 px-3 py-2.5 text-[12px] text-danger" role="alert"><app-icon name="error" [size]="16" /><span>{{ errorMessage() }}</span></p>
          }

          <button type="button" class="btn btn-black w-full" [disabled]="selectedInvoiceIds().length === 0" (click)="sendReminders()">
            <app-icon name="send" [size]="18" />{{ 'nx.tfi.fin.rec.send' | translate: { n: selectedInvoiceIds().length } }}
          </button>
        </div>
      </section>
    </div>
  `,
})
export class FinanceRecoveryComponent {
  private state = inject(CrmStateService);
  private api = inject(ApiService);
  private translation = inject(TranslationService);

  /** The overdue customer invoices (status Overdue). */
  invoices = input.required<Invoice[]>();

  selectedInvoiceIds = signal<string[]>([]);
  reminderChannel   = signal<ReminderChannel>('WhatsApp');
  reminderLanguage  = 'ar';
  reminderMessage   = '';
  successMessage    = signal('');
  errorMessage      = signal('');
  remaining = remainingAmount;

  constructor() {
    this.updateReminderTemplate();
  }

  getPartnerName(id: string) {
    return this.state.partners().find(p => p.id === id)?.name ?? this.translation.t('nx.tfi.fin.unknown');
  }
  getPartnerCity(id: string) {
    return this.state.partners().find(p => p.id === id)?.city ?? 'Casablanca';
  }
  getPartnerPhone(id: string) {
    return this.state.partners().find(p => p.id === id)?.phone ?? 'N/A';
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  toggleInvoiceSelect(id: string) {
    this.selectedInvoiceIds.update(ids =>
      ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    );
  }

  // ── Recovery helpers ──────────────────────────────────────────────────────

  updateReminderTemplate() {
    if (this.reminderLanguage === 'ar') {
      this.reminderMessage = `السلام عليكم،\nنذكركم بلطف بضرورة تسوية الفاتورة الخاصة بكم المتبقية والبالغة قيمتها {{amount}} درهم مغربي، والتي كانت مستحقة بتاريخ {{due_date}}.\nشكرًا لتعاونكم مع شركة أكمل الرقمية.\nطاقم المالية.`;
    } else {
      this.reminderMessage = `Bonjour,\nNous vous rappelons amicalement de régler votre facture impayée d'un montant de {{amount}} MAD, échue le {{due_date}}.\nMerci pour votre confiance.\nL'équipe Finance.`;
    }
  }

  sendReminders() {
    const ids = this.selectedInvoiceIds();
    if (ids.length === 0) return;
    const channel = this.reminderChannel().toLowerCase();
    this.api.sendInvoiceReminders(ids, channel, this.reminderMessage).subscribe({
      next: (res) => {
        this.successMessage.set(this.translation.t('nx.tfi.fin.rec.sent', { channel: this.translation.t('nx.e.channel.' + this.reminderChannel()), n: res.sent }));
        setTimeout(() => this.successMessage.set(''), 4000);
        this.selectedInvoiceIds.set([]);
      },
      error: (err) => {
        this.errorMessage.set(err?.detail || this.translation.t('nx.tfi.fin.rec.sendFailed'));
        setTimeout(() => this.errorMessage.set(''), 4000);
      }
    });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly channels: { id: ReminderChannel; icon: string }[] = [
    { id: 'WhatsApp', icon: 'chat' }, { id: 'SMS', icon: 'sms' }, { id: 'Email', icon: 'email' },
  ];

  /** Voice: tick every overdue invoice, or none. */
  selectAll(on = true): void { this.selectedInvoiceIds.set(on ? this.invoices().map(i => i.id) : []); }
  setLanguage(lang: 'ar' | 'fr'): void { this.reminderLanguage = lang; this.updateReminderTemplate(); }
}
