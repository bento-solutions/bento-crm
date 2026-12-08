import { Component, computed, inject, input, signal, effect } from '@angular/core';
import { ApiService } from '../services/api.service';
import { PartnerLedger } from './partner-ledger.model';
import { formatCurrency, formatSignedCurrency, formatDate } from './format';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { IconComponent } from '../kit/icon.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';

type LedgerTab = 'open' | 'closed' | 'transactions';

/**
 * The three account views for one partner: open invoices, closed invoices, and the signed
 * movement list ("le grand livre").
 *
 * `mode` only changes wording: which side money is owed from, and the legend explaining the
 * signs. The amounts themselves arrive already signed from the server, so the customer and
 * supplier views are the same data path and cannot drift apart. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-partner-ledger',
  imports: [TranslatePipe, IconComponent, SegmentedComponent],
  host: { class: 'block' },
  template: `
    <section class="card px-5 py-4">
      <div class="flex items-center gap-3">
        <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="account_balance" [size]="18" /></span>
        <h3 class="card-title">{{ (mode() === 'supplier' ? 'nx.sh.pl.supplierAccount' : 'nx.sh.pl.customerAccount') | translate }}</h3>
      </div>

      @if (ledger(); as data) {
        <!-- Summary strip -->
        <div class="mt-3 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'nx.sh.pl.totalInvoiced' | translate }}</span>
            <span class="num text-[18px] font-semibold">{{ money(data.totals.totalInvoiced) }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'nx.sh.pl.totalPaid' | translate }}</span>
            <span class="num text-[18px] font-semibold">{{ money(data.totals.totalPaid) }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'nx.sh.pl.outstanding' | translate }}</span>
            <span class="num text-[18px] font-semibold">{{ money(data.totals.totalOpen) }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'nx.sh.pl.overdue' | translate }}</span>
            <span class="num text-[18px] font-semibold" [class.text-danger]="data.totals.totalOverdue > 0">{{ money(data.totals.totalOverdue) }}</span>
          </div>
        </div>

        <!-- Tabs -->
        <app-segmented class="mt-3" [options]="tabOptions()" [value]="activeTab()" (valueChange)="setTab($event)" />

        <!-- 1. Open invoices -->
        @if (activeTab() === 'open') {
          <div class="hscroll mt-2">
            <table class="ptable">
              <thead>
                <tr>
                  <th scope="col">{{ 'nx.sh.pl.invoice' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.invoiceDate' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.dueDate' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.total' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.paid' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.remaining' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.vat' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (inv of data.openInvoices; track inv.id) {
                  <tr>
                    <td class="num t-muted whitespace-nowrap">
                      {{ inv.invoiceNumber }}
                      @if (inv.overdue) { <span class="chip chip-neg ms-2">{{ 'nx.sh.pl.overdue' | translate }}</span> }
                    </td>
                    <td class="t-muted whitespace-nowrap">{{ date(inv.invoiceDate) }}</td>
                    <td class="whitespace-nowrap" [class]="inv.overdue ? 'font-semibold text-danger' : 't-muted'">{{ date(inv.dueDate) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(inv.totalAmount) }}</td>
                    <td class="t-num t-muted whitespace-nowrap">{{ money(inv.paidAmount) }}</td>
                    <td class="t-num whitespace-nowrap" [class.text-danger]="inv.overdue">{{ money(inv.remainingAmount) }}</td>
                    <td class="t-num t-muted whitespace-nowrap">{{ money(inv.vatAmount) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="py-5 text-center text-[12px] text-secondary">{{ 'nx.sh.pl.noOpen' | translate }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- 2. Closed invoices -->
        @if (activeTab() === 'closed') {
          <div class="hscroll mt-2">
            <table class="ptable">
              <thead>
                <tr>
                  <th scope="col">{{ 'nx.sh.pl.invoice' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.paymentDate' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.invoiceDate' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.dueDate' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.total' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (inv of data.closedInvoices; track inv.id) {
                  <tr>
                    <td class="num t-muted whitespace-nowrap">{{ inv.invoiceNumber }}</td>
                    <td class="whitespace-nowrap">{{ date(inv.paymentDate) }}</td>
                    <td class="t-muted whitespace-nowrap">{{ date(inv.invoiceDate) }}</td>
                    <td class="t-muted whitespace-nowrap">{{ date(inv.dueDate) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(inv.totalAmount) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="py-5 text-center text-[12px] text-secondary">{{ 'nx.sh.pl.noClosed' | translate }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- 3. Transactions (grand livre) -->
        @if (activeTab() === 'transactions') {
          <p class="mt-3 text-[12px] text-secondary">{{ (mode() === 'supplier' ? 'nx.sh.pl.legendSupplier' : 'nx.sh.pl.legendCustomer') | translate }}</p>
          <div class="hscroll mt-1">
            <table class="ptable">
              <thead>
                <tr>
                  <th scope="col">{{ 'nx.col.date' | translate }}</th>
                  <th scope="col">{{ 'nx.col.type' | translate }}</th>
                  <th scope="col">{{ 'nx.sh.pl.document' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.col.amount' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.sh.pl.balance' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (row of runningLedger(); track $index) {
                  <tr>
                    <td class="t-muted whitespace-nowrap">{{ date(row.date) }}</td>
                    <td>
                      <span class="chip" [class]="row.type === 'PAYMENT' ? 'chip-pos' : 'chip-axis'">
                        {{ (row.type === 'PAYMENT' ? 'nx.sh.pl.payment' : 'nx.sh.pl.invoice') | translate }}
                      </span>
                    </td>
                    <td class="num t-muted whitespace-nowrap">{{ row.documentNumber || '—' }}</td>
                    <td class="t-num whitespace-nowrap" [class.text-danger]="row.amount < 0">{{ signedMoney(row.amount) }}</td>
                    <td class="t-num t-muted whitespace-nowrap">{{ signedMoney(row.balance) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="py-5 text-center text-[12px] text-secondary">{{ 'nx.sh.pl.noTransactions' | translate }}</td></tr>
                }
              </tbody>
              @if (data.transactions.length > 0) {
                <tfoot>
                  <tr>
                    <td colspan="4" class="text-end font-semibold">{{ 'nx.sh.pl.closingBalance' | translate }}</td>
                    <td class="t-num whitespace-nowrap">{{ signedMoney(data.totals.balance) }}</td>
                  </tr>
                </tfoot>
              }
            </table>
          </div>
        }
      } @else if (error()) {
        <p class="mt-3 text-[13px] text-danger" role="alert">{{ error() }}</p>
      } @else {
        <p class="mt-3 text-[13px] text-secondary">{{ 'nx.sh.pl.loading' | translate }}</p>
      }
    </section>
  `,
})
export class PartnerLedgerComponent {
  private api = inject(ApiService);
  private i18n = inject(TranslationService);

  partnerId = input.required<string>();
  mode = input<'customer' | 'supplier'>('customer');

  ledger = signal<PartnerLedger | null>(null);
  error = signal<string | null>(null);
  activeTab = signal<LedgerTab>('open');

  constructor() {
    effect(() => {
      const id = this.partnerId();
      if (!id) return;
      this.ledger.set(null);
      this.error.set(null);
      this.api.getPartnerLedger(id).subscribe({
        next: (data) => this.ledger.set(data as PartnerLedger),
        error: () => this.error.set(this.i18n.t('nx.sh.pl.loadError')),
      });
    });
  }

  /**
   * The transaction list with a running balance attached. Computed here rather than served,
   * because the balance only makes sense in the order the table happens to be showing.
   */
  runningLedger = computed(() => {
    let balance = 0;
    return (this.ledger()?.transactions ?? []).map(t => {
      balance += t.amount ?? 0;
      return { ...t, balance };
    });
  });

  money = formatCurrency;
  signedMoney = formatSignedCurrency;
  date = formatDate;

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  tabOptions = computed<SegOption[]>(() => {
    const d = this.ledger();
    return [
      { value: 'open', label: this.i18n.t('nx.sh.pl.openInvoices'), count: d?.openInvoices.length ?? 0 },
      { value: 'closed', label: this.i18n.t('nx.sh.pl.closedInvoices'), count: d?.closedInvoices.length ?? 0 },
      { value: 'transactions', label: this.i18n.t('nx.sh.pl.transactions'), count: d?.transactions.length ?? 0 },
    ];
  });
  setTab(v: string): void { this.activeTab.set(v === 'closed' || v === 'transactions' ? v : 'open'); }
}
