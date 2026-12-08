import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService, Invoice } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { remainingAmount } from '../../services/domains/invoice.mapper';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { PAYMENT_METHODS, PaymentInput, PaymentMethodCode, PaymentRow, PaymentsListApi } from './payments-list.api';

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Records a payment against an invoice or a supplier bill (any amount up to what is left, with its
 * date, method and reference), or edits a recorded payment. Not in bento-crm, where the only way was
 * "Mark paid" for the whole balance: PLAN.md section 9, row X-02. The host mounts it while it is open.
 */
@Component({
  selector: 'app-record-payment-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent],
  template: `
    <app-dialog [open]="true" [title]="(payment() ? 'nx.tfi.fin.pay.editTitle' : 'nx.tfi.fin.pay.recordTitle') | translate" [width]="560"
      [subtitle]="subtitle()" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4 min-[560px]:grid-cols-2" [disabled]="busy()">
        @if (!invoice() && !payment()) {
          <label class="block min-[560px]:col-span-2"><span class="field-label">{{ 'nx.tfi.fin.pay.invoice' | translate }} *</span>
            <select class="field" [ngModel]="invoiceId()" (ngModelChange)="pickInvoice($event)">
              <option value="">{{ 'nx.tfi.fin.pay.pickInvoice' | translate }}</option>
              @for (i of openInvoices(); track i.id) {
                <option [value]="i.id">{{ i.invoiceNumber || '#' + i.id.slice(0, 8) }} · {{ partnerName(i.partnerId) }} · {{ money(remaining(i)) }}</option>
              }
            </select></label>
        }
        <label class="block"><span class="field-label">{{ 'nx.col.amount' | translate }} *</span>
          <input type="number" min="0" step="0.01" class="field num" [ngModel]="amount()" (ngModelChange)="amount.set($event === null || $event === '' ? null : +$event)" />
          @if (tooMuch()) { <span class="field-error mt-1 block">{{ 'nx.tfi.fin.pay.tooMuch' | translate: { left: money(left()) } }}</span> }</label>
        <label class="block"><span class="field-label">{{ 'nx.col.date' | translate }} *</span>
          <input type="date" class="field num" [ngModel]="date()" (ngModelChange)="date.set($event)" /></label>
        <label class="block"><span class="field-label">{{ 'nx.tfi.fin.pay.method' | translate }}</span>
          <select class="field" [ngModel]="method()" (ngModelChange)="method.set($event)">
            @for (m of methods; track m) { <option [value]="m">{{ ('expenses.method.' + m) | translate }}</option> }
          </select></label>
        <label class="block"><span class="field-label">{{ 'nx.tfi.fin.pay.reference' | translate }}</span>
          <input class="field" maxlength="100" [ngModel]="reference()" (ngModelChange)="reference.set($event)" /></label>
        <label class="block min-[560px]:col-span-2"><span class="field-label">{{ 'nx.col.note' | translate }}</span>
          <input class="field" maxlength="500" [ngModel]="notes()" (ngModelChange)="notes.set($event)" /></label>
      </fieldset>
      <div class="mt-4 flex justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.common.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || !valid()" (click)="save()">{{ (payment() ? 'nx.common.save' : 'nx.tfi.fin.pay.record') | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class RecordPaymentDialogComponent implements OnInit {
  private api = inject(PaymentsListApi);
  private state = inject(CrmStateService);
  private invoicesService = inject(InvoicesService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  /** The invoice the payment is for; without it (and without a payment) the form asks for one. */
  invoice = input<Invoice | null>(null);
  /** A recorded payment to edit. */
  payment = input<PaymentRow | null>(null);
  /** Amount the form starts with instead of the open balance (voice commands). */
  presetAmount = input<number | null>(null);
  saved = output<void>();
  closed = output<void>();

  readonly methods = PAYMENT_METHODS;
  readonly remaining = remainingAmount;
  invoiceId = signal('');
  amount = signal<number | null>(null);
  date = signal(isoDate(new Date()));
  method = signal<PaymentMethodCode>('BANK_TRANSFER');
  reference = signal('');
  notes = signal('');
  busy = signal(false);

  /** Invoices and bills a payment can still go on. */
  openInvoices = computed(() => this.invoicesService.allInvoices().filter(i =>
    i.status !== 'Paid' && i.status !== 'Credited' && i.status !== 'Draft' && i.kind !== 'CREDIT_NOTE' && !!i.partnerId && remainingAmount(i) > 0));
  private target = computed(() => this.invoice() ?? this.invoicesService.getInvoiceById(this.invoiceId() || this.payment()?.invoiceId || '') ?? null);
  /** What the invoice still accepts; an edited payment's own amount counts as free again. */
  left = computed(() => {
    const inv = this.target();
    return inv ? Math.round((remainingAmount(inv) + (this.payment() ? Number(this.payment()!.amount) || 0 : 0)) * 100) / 100 : 0;
  });
  tooMuch = computed(() => !!this.target() && this.amount() !== null && this.amount()! > this.left() + 0.005);

  subtitle = computed(() => {
    const inv = this.target();
    return inv ? this.i18n.t('nx.tfi.fin.pay.forInvoice', { number: inv.invoiceNumber || '#' + inv.id.slice(0, 8), partner: this.partnerName(inv.partnerId), left: this.money(remainingAmount(inv)) }) : '';
  });

  ngOnInit(): void {
    const p = this.payment();
    if (p) {
      this.amount.set(Number(p.amount) || null);
      this.date.set(p.paymentDate);
      this.method.set(p.method && p.method !== 'EMPLOYEE' ? p.method : 'OTHER');
      this.reference.set(p.reference ?? '');
      this.notes.set(p.notes ?? '');
      return;
    }
    const inv = this.invoice();
    if (inv) this.amount.set(this.presetAmount() ?? (remainingAmount(inv) || null));
  }

  pickInvoice(id: string): void {
    this.invoiceId.set(id);
    const inv = this.invoicesService.getInvoiceById(id);
    if (inv) this.amount.set(remainingAmount(inv) || null);
  }

  valid(): boolean {
    const a = this.amount();
    return a !== null && a > 0 && !!this.date() && !this.tooMuch() && (!!this.payment() || !!this.target());
  }

  save(): void {
    if (!this.valid()) return;
    const p = this.payment();
    const inv = this.target();
    const body: PaymentInput = {
      partnerId: p ? p.partnerId : inv!.partnerId, invoiceId: p ? p.invoiceId ?? null : inv!.id,
      paymentDate: this.date(), amount: this.amount()!, method: this.method(),
      reference: this.reference().trim() || null, notes: this.notes().trim() || null,
    };
    this.busy.set(true);
    (p ? this.api.update(p.id, body) : this.api.create(body)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t(p ? 'nx.tfi.fin.pay.updated' : 'nx.tfi.fin.pay.recorded'), { type: 'success' });
        // The server moved the invoice's paid amount and status.
        this.invoicesService.load(undefined, true);
        this.saved.emit();
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('invoices.markPaidFailed'), { type: 'error' });
      },
    });
  }

  partnerName(id: string): string { return this.state.partners().find(x => x.id === id)?.name ?? '—'; }
  money(v: number | null | undefined): string { return formatMoney(v); }
}
