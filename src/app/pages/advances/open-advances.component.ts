import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { AdvancesApi, OpenAdvance, OpenAdvancePayment } from '../../services/domains/advances.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { IconComponent } from '../../kit/icon.component';

/**
 * Partner page → "Open advances": advance invoices not yet deducted from a final invoice, and
 * payments received or paid as advances that no invoice uses yet (with "Apply to an invoice").
 * Hidden when the partner has none (the host takes no room then). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-open-advances',
  imports: [FormsModule, TranslatePipe, IconComponent],
  host: { class: 'contents' },
  template: `@if (invoices().length || payments().length) {
      <section class="card px-5 py-4">
        <div class="flex flex-wrap items-center gap-3">
          <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="request_quote" [size]="18" /></span>
          <h3 class="card-title">{{ 'advances.openTitle' | translate }}</h3>
          <span class="num ms-auto text-[13px] font-semibold">{{ 'advances.openTotal' | translate: { amount: money(total()) } }}</span>
        </div>

        @if (invoices().length) {
          <div class="hscroll mt-2">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'advances.invoice' | translate }}</th>
                <th>{{ 'advances.date' | translate }}</th>
                <th class="text-end">{{ 'advances.base' | translate }}</th>
                <th class="text-end">{{ 'advances.vat' | translate }}</th>
                <th class="text-end">{{ 'advances.remaining' | translate }}</th>
                <th>{{ 'advances.statusLabel' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (a of invoices(); track a.id) {
                  <tr>
                    <td class="num whitespace-nowrap font-medium">{{ a.number || '—' }}</td>
                    <td class="t-muted whitespace-nowrap">{{ date(a.date) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(a.base) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(a.vat) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(a.remainingBase + a.remainingVat) }}</td>
                    <td><span class="chip" [class]="a.status === 'PAID' ? 'chip-pos' : 'chip-neutral'">{{ ('advances.apiStatus.' + a.status) | translate }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        @if (payments().length) {
          <div class="mt-3 grid gap-1">
            <h4 class="text-[13px] font-semibold">{{ 'advances.payments' | translate }}</h4>
            @for (p of payments(); track p.id) {
              <div class="tile-white flex flex-wrap items-center gap-2 px-3 py-2">
                <div class="me-auto min-w-0">
                  <div class="num text-[13px] font-medium">{{ money(p.amount) }} · {{ date(p.paymentDate || p.date) }}</div>
                  @if (p.reference) { <div class="truncate text-[11px] text-secondary">{{ p.reference }}</div> }
                </div>
                @if (canApply()) {
                  @if (applying() === p.id) {
                    <select class="field h-8 w-auto bg-surface text-[12px]" [attr.aria-label]="'advances.applyTo' | translate" [ngModel]="applyInvoiceId()" (ngModelChange)="applyInvoiceId.set($event)">
                      <option value="">{{ 'advances.pickInvoice' | translate }}</option>
                      @for (i of openInvoices(); track i.id) { <option [value]="i.id">{{ i.invoiceNumber || i.id.slice(0, 8) }} · {{ money(i.amount) }}</option> }
                    </select>
                    <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !applyInvoiceId()" (click)="apply(p)">{{ 'advances.apply' | translate }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="applying.set(null)">{{ 'advances.cancel' | translate }}</button>
                  } @else {
                    <button type="button" class="btn btn-surface btn-sm" (click)="startApply(p)"><app-icon name="link" [size]="16" />{{ 'advances.applyTo' | translate }}</button>
                  }
                }
              </div>
            }
          </div>
        }
      </section>
    }`,
})
export class OpenAdvancesComponent {
  private api = inject(AdvancesApi);
  private state = inject(CrmStateService);
  private invoicesService = inject(InvoicesService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  partnerId = input<string>('');

  invoices = signal<OpenAdvance[]>([]);
  payments = signal<OpenAdvancePayment[]>([]);
  applying = signal<string | null>(null);
  applyInvoiceId = signal('');
  busy = signal(false);

  total = computed(() =>
    this.invoices().reduce((s, a) => s + (Number(a.remainingBase) || 0) + (Number(a.remainingVat) || 0), 0)
    + this.payments().reduce((s, p) => s + (Number(p.amount) || 0), 0));

  /** The partner's unpaid final invoices and bills, which an advance payment can be applied to. */
  openInvoices = computed(() => this.invoicesService.allInvoices().filter(i =>
    i.partnerId === this.partnerId() && (i.kind ?? 'INVOICE') === 'INVOICE' && i.status !== 'Draft' && i.status !== 'Paid' && i.status !== 'Credited'));

  constructor() {
    effect(() => {
      const id = this.partnerId();
      untracked(() => this.load(id));
    });
  }

  canApply(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  private load(partnerId: string): void {
    this.invoices.set([]);
    this.payments.set([]);
    if (!partnerId) return;
    if (this.state.hasAuthority('INVOICES_READ')) {
      this.api.openAdvances(partnerId).subscribe({ next: l => this.invoices.set(l ?? []), error: () => { /* none to show */ } });
    }
    if (this.state.hasAuthority('PAYMENTS_READ')) {
      this.api.openAdvancePayments(partnerId).subscribe({ next: l => this.payments.set(l ?? []), error: () => { /* none to show */ } });
    }
  }

  startApply(p: OpenAdvancePayment): void {
    this.invoicesService.load();
    this.applying.set(p.id);
    this.applyInvoiceId.set('');
  }

  apply(p: OpenAdvancePayment): void {
    const invoiceId = this.applyInvoiceId();
    if (!invoiceId) return;
    this.busy.set(true);
    this.api.applyPayment(p.id, invoiceId).subscribe({
      next: () => {
        this.busy.set(false);
        this.applying.set(null);
        this.toast.show(this.i18n.t('advances.applied'), { type: 'success' });
        this.load(this.partnerId());
        this.invoicesService.load(undefined, true);
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('advances.error'), { type: 'error' });
      },
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return shortDate(v); }
}
