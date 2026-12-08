import { TrashButtonComponent } from '../../shared/trash/trash-button.component';
import { Component, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { PaymentRow, PaymentsListApi } from './payments-list.api';
import { RecordPaymentDialogComponent } from './record-payment-dialog.component';

type Direction = 'all' | 'in' | 'out';

/**
 * Transactions › Payments: every payment recorded against a customer invoice or a supplier bill,
 * with record, edit and delete. Not in bento-crm (PLAN.md section 9, row X-02); built on bento-api's
 * /payments endpoints.
 */
@Component({
  selector: 'app-finance-payments',
  imports: [TrashButtonComponent, FormsModule, TranslatePipe, KpiCardComponent, SegmentedComponent, PaginatorComponent, EmptyStateComponent, IconComponent, RecordPaymentDialogComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">
      <app-kpi-card [value]="money0(received())" [label]="'nx.tfi.fin.pay.kpi.received' | translate" [loading]="loading()" />
      <app-kpi-card [value]="money0(paidOut())" [label]="'nx.tfi.fin.pay.kpi.paidOut' | translate" [loading]="loading()" />
      <app-kpi-card class="col-span-2 min-[1024px]:col-span-1" [value]="'' + filtered().length" [label]="'nx.tfi.fin.pay.kpi.count' | translate" [loading]="loading()" />
    </div>

    <section class="card mt-2 px-3 pb-4 pt-3">
      <div class="flex flex-wrap items-end gap-2 px-2">
        <app-segmented class="w-[min(420px,100%)]" [options]="directionOptions()" [value]="direction()" (valueChange)="setDirection($event)" />
        <label class="ms-auto block"><span class="field-label">{{ 'expenses.from' | translate }}</span>
          <input type="date" class="field num h-9 w-auto" [ngModel]="from()" (ngModelChange)="from.set($event); page.set(0)" /></label>
        <label class="block"><span class="field-label">{{ 'expenses.to' | translate }}</span>
          <input type="date" class="field num h-9 w-auto" [ngModel]="to()" (ngModelChange)="to.set($event); page.set(0)" /></label>
        <app-trash-button type="payments" (restored)="load()" />
      </div>

      @if (loading()) {
        <div class="mt-3 grid gap-2 px-2" aria-busy="true">@for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton h-10"></div> }</div>
      } @else if (failed()) {
        <app-empty-state icon="error" [title]="'nx.tfi.fin.pay.loadFailed' | translate">
          <button type="button" class="btn btn-black btn-sm" (click)="load()">{{ 'nx.common.retry' | translate }}</button>
        </app-empty-state>
      } @else if (!filtered().length) {
        <app-empty-state icon="payments" [title]="'nx.tfi.fin.pay.emptyTitle' | translate" [text]="'nx.tfi.fin.pay.emptyText' | translate" />
      } @else {
        <div class="hscroll mt-2">
          <table class="ptable min-w-[820px]">
            <thead><tr>
              <th scope="col">{{ 'nx.col.date' | translate }}</th><th scope="col">{{ 'nx.tfi.fin.col.partner' | translate }}</th><th scope="col">{{ 'nx.tfi.fin.pay.invoice' | translate }}</th>
              <th scope="col">{{ 'nx.tfi.fin.pay.method' | translate }}</th><th scope="col" class="t-num">{{ 'nx.col.amount' | translate }}</th>
              <th scope="col" class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (p of paged(); track p.id) {
                <tr>
                  <td class="t-muted num whitespace-nowrap">{{ shortDate(p.paymentDate) }}</td>
                  <td>
                    <div class="font-medium">{{ partnerName(p.partnerId) }}</div>
                    <div class="text-[12px] text-secondary">{{ (directionOf(p) === 'out' ? 'nx.tfi.fin.pay.out' : 'nx.tfi.fin.pay.in') | translate }}</div>
                  </td>
                  <td>
                    @if (p.invoiceId) {
                      <button type="button" class="num border-0 bg-transparent p-0 text-[13px] font-medium underline-offset-2 hover:underline" (click)="showInvoice.emit(p.invoiceId)">{{ invoiceNumber(p.invoiceId) }}</button>
                    } @else if (p.advance) {
                      <span class="chip chip-axis">{{ 'advances.badge' | translate }}</span>
                    } @else { <span class="text-faint">—</span> }
                  </td>
                  <td class="t-muted">{{ methodLabel(p) }}@if (p.reference) { <span class="num"> · {{ p.reference }}</span> }
                    @if (p.notes) { <div class="max-w-[280px] truncate text-[12px] text-faint">{{ p.notes }}</div> }</td>
                  <td class="t-num" [class.text-danger]="directionOf(p) === 'out'">{{ directionOf(p) === 'out' ? '−' : '' }}{{ money(p.amount) }}</td>
                  <td class="t-num">
                    <div class="inline-flex gap-1">
                      @if (canWrite()) {
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="editing.set(p)" [attr.aria-label]="'nx.tfi.fin.pay.edit' | translate" [title]="'nx.tfi.fin.pay.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                      }
                      @if (canDelete()) {
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" [disabled]="busy()" (click)="remove(p)" [attr.aria-label]="'nx.tfi.fin.pay.delete' | translate" [title]="'nx.tfi.fin.pay.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-paginator [total]="filtered().length" [sizes]="[5, 10, 20, 50]" [(size)]="pageSize" [(page)]="page" />
      }
    </section>

    @if (recording()) {
      <app-record-payment-dialog (saved)="onSaved()" (closed)="recording.set(false)" />
    }
    @if (editing(); as p) {
      <app-record-payment-dialog [payment]="p" (saved)="onSaved()" (closed)="editing.set(null)" />
    }
  `,
})
export class FinancePaymentsComponent implements OnInit {
  private api = inject(PaymentsListApi);
  private state = inject(CrmStateService);
  private invoicesService = inject(InvoicesService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);

  /** A period the page was opened with (?from= and ?to=), as yyyy-mm-dd. */
  periodFrom = input<string | null>(null);
  periodTo = input<string | null>(null);
  /** The invoice of a payment was clicked: the page shows its row. */
  showInvoice = output<string>();

  readonly shortDate = shortDate;
  payments = signal<PaymentRow[]>([]);
  loading = signal(false);
  failed = signal(false);
  busy = signal(false);
  direction = signal<Direction>('all');
  from = signal('');
  to = signal('');
  page = signal(0);
  pageSize = signal(10);
  recording = signal(false);
  editing = signal<PaymentRow | null>(null);

  canCreate(): boolean { return this.state.hasAuthority('PAYMENTS_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('PAYMENTS_DELETE'); }

  private inPeriod = computed(() => this.payments().filter(p =>
    (!this.from() || p.paymentDate >= this.from()) && (!this.to() || p.paymentDate <= this.to())));
  filtered = computed(() => this.direction() === 'all' ? this.inPeriod() : this.inPeriod().filter(p => this.directionOf(p) === this.direction()));
  paged = computed(() => this.filtered().slice(this.page() * this.pageSize(), (this.page() + 1) * this.pageSize()));
  private sumOf = (d: Direction) => this.inPeriod().filter(p => this.directionOf(p) === d).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  received = computed(() => this.sumOf('in'));
  paidOut = computed(() => this.sumOf('out'));
  /** Received less paid out over the period, for the page's hero figure. */
  net = computed(() => this.received() - this.paidOut());

  directionOptions = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return [
      { value: 'all', label: this.i18n.t('nx.table.all'), count: this.inPeriod().length },
      { value: 'in', label: this.i18n.t('nx.tfi.fin.pay.in') },
      { value: 'out', label: this.i18n.t('nx.tfi.fin.pay.out') },
    ];
  });

  constructor() {
    effect(() => {
      const f = this.periodFrom(), t = this.periodTo();
      untracked(() => { this.from.set(f ?? ''); this.to.set(t ?? ''); this.page.set(0); });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list().subscribe({
      next: list => { this.payments.set(list); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  /** Money in (a customer paid) or out (a supplier was paid): the invoice's side, else the partner's. */
  directionOf(p: PaymentRow): 'in' | 'out' {
    const inv = p.invoiceId ? this.invoicesService.getInvoiceById(p.invoiceId) : undefined;
    if (inv) return inv.type === 'Vendor' ? 'out' : 'in';
    return this.state.partners().find(x => x.id === p.partnerId)?.type === 'Vendor' ? 'out' : 'in';
  }

  setDirection(value: string): void {
    this.direction.set(value as Direction);
    this.page.set(0);
  }

  openRecord(): void {
    if (this.canCreate()) this.recording.set(true);
  }

  onSaved(): void {
    this.recording.set(false);
    this.editing.set(null);
    this.load();
  }

  async remove(p: PaymentRow): Promise<void> {
    if (!this.canDelete()) return;
    if (!(await this.confirm.ask({
      title: this.i18n.t('nx.tfi.fin.pay.deleteAsk'), message: this.i18n.t('nx.tfi.fin.pay.deleteText', { amount: this.money(p.amount), partner: this.partnerName(p.partnerId) }),
      confirmLabel: this.i18n.t('nx.common.delete'), danger: true,
    }))) return;
    this.busy.set(true);
    this.api.remove(p.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.payments.update(list => list.filter(x => x.id !== p.id));
        this.toast.show(this.i18n.t('nx.tfi.fin.pay.deleted'), { type: 'success' });
        this.invoicesService.load(undefined, true);
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('nx.tfi.fin.pay.deleteFailed'), { type: 'error' });
      },
    });
  }

  partnerName(id: string): string { return this.state.partners().find(x => x.id === id)?.name ?? '—'; }
  invoiceNumber(id: string): string { return this.invoicesService.getInvoiceById(id)?.invoiceNumber || '#' + id.slice(0, 8); }
  methodLabel(p: PaymentRow): string { return p.method ? this.i18n.t('expenses.method.' + p.method) : '—'; }
  money(v: number | null | undefined): string { return formatMoney(v); }
  money0(value: number): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(value);
  }
}
