import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { AgingBucketKey, AgingReport, PayablesApi } from '../services/domains/payables.service';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { EmptyStateComponent } from '../kit/empty-state.component';

/** Bucket colours from the design tokens: the later the bucket, the warmer. */
const BUCKET_COLOURS: Record<AgingBucketKey, string> = {
  CURRENT: 'bg-primary',
  D1_30: 'bg-conf-mid',
  D31_60: 'bg-alert',
  D61_90: 'bg-danger',
  D90_PLUS: 'bg-neg',
};

/**
 * Finance → Aging: what customers still owe, or what is owed to suppliers, split by how many
 * days past due it is, with one row per customer or supplier. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-finance-aging',
  imports: [TranslatePipe, KpiCardComponent, SegmentedComponent, EmptyStateComponent],
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      @if (!side()) {
        <app-segmented class="w-[min(420px,100%)]" [attr.aria-label]="'aging.side' | translate" [options]="sideOptions()" [value]="type()" (valueChange)="pickSide($event)" />
      }
      @if (report(); as r) {
        <span class="px-2 text-[12px] text-secondary">{{ 'aging.asOf' | translate: { date: date(r.asOf) } }}</span>
      }
    </div>

    @if (report(); as r) {
      <div class="mt-2 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">
        <app-kpi-card [tall]="true" [value]="money(r.paid)" [label]="('aging.paid' | translate) + ' · ' + ('aging.ofInvoiced' | translate: { amount: money(r.invoiced) })" />
        <app-kpi-card [tall]="true" [value]="money(r.pending)" [label]="('aging.pending' | translate) + ' · ' + ('aging.notYetDue' | translate)" />
        <app-kpi-card [tall]="true" class="col-span-2 min-[1024px]:col-span-1" [value]="money(r.late)" [label]="('aging.late' | translate) + ' · ' + ('aging.pastDue' | translate)" />
      </div>

      <section class="card mt-2 px-5 py-4">
        <div class="flex h-2.5 overflow-hidden rounded-full bg-tile" role="img" [attr.aria-label]="'aging.breakdown' | translate">
          @for (b of r.buckets; track b.key) {
            @if (b.amount > 0) {
              <span class="block h-full" [class]="colour(b.key)" [style.width.%]="share(b.amount)"></span>
            }
          }
        </div>
        <div class="mt-4 grid grid-cols-2 gap-3 min-[640px]:grid-cols-5">
          @for (b of r.buckets; track b.key) {
            <div>
              <div class="flex items-center gap-1.5 text-[12px] text-secondary">
                <span class="inline-block size-2 rounded-full" [class]="colour(b.key)"></span>
                {{ ('aging.bucket.' + b.key) | translate }}
              </div>
              <div class="num mt-1 text-[16px] font-medium">{{ money(b.amount) }}</div>
              <div class="text-[12px] text-faint">{{ 'aging.invoices' | translate: { n: b.count } }}</div>
            </div>
          }
        </div>
      </section>

      <section class="card mt-2 px-3 pb-4 pt-3">
        @if (r.partners.length) {
          <div class="hscroll">
            <table class="ptable min-w-[860px]">
              <thead>
                <tr>
                  <th scope="col">{{ (type() === 'CUSTOMER' ? 'aging.customer' : 'aging.supplier') | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.bucket.CURRENT' | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.bucket.D1_30' | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.bucket.D31_60' | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.bucket.D61_90' | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.bucket.D90_PLUS' | translate }}</th>
                  <th scope="col" class="t-num">{{ 'aging.total' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (p of r.partners; track p.partnerId) {
                  <tr>
                    <td>
                      <div class="font-medium">{{ p.name }}</div>
                      <div class="text-[12px] text-secondary">
                        {{ 'aging.invoices' | translate: { n: p.openInvoices } }}
                        @if (p.oldestDaysLate > 0) { · {{ 'aging.oldestLate' | translate: { n: p.oldestDaysLate } }} }
                        @if (p.nextScheduledPayment) { · {{ 'aging.payOn' | translate: { date: date(p.nextScheduledPayment) } }} }
                      </div>
                    </td>
                    <td class="t-num font-normal">{{ cell(p.current) }}</td>
                    <td class="t-num font-normal">{{ cell(p.d1to30) }}</td>
                    <td class="t-num font-normal">{{ cell(p.d31to60) }}</td>
                    <td class="t-num font-normal">{{ cell(p.d61to90) }}</td>
                    <td class="t-num font-normal" [class.text-danger]="p.d90plus > 0">{{ cell(p.d90plus) }}</td>
                    <td class="t-num">{{ money(p.total) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state icon="task_alt" [title]="'aging.emptyTitle' | translate"
                           [text]="(type() === 'CUSTOMER' ? 'aging.emptyCustomers' : 'aging.emptySuppliers') | translate" />
        }
      </section>
    } @else if (loading()) {
      <div class="mt-2 grid gap-2" aria-busy="true">
        <p class="sr-only">{{ 'aging.loading' | translate }}</p>
        <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">@for (i of [1, 2, 3]; track i) { <div class="skeleton h-[108px] rounded-[20px]"></div> }</div>
        <div class="skeleton h-[120px] rounded-[20px]"></div>
      </div>
    }
  `
})
export class FinanceAgingComponent implements OnInit {
  private api = inject(PayablesApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  /** Set when the page already belongs to one side (Receivables or Payables): no side switch then. */
  side = input<'CUSTOMER' | 'VENDOR' | null>(null);
  protected type = signal<'CUSTOMER' | 'VENDOR'>('CUSTOMER');
  protected report = signal<AgingReport | null>(null);
  protected loading = signal(false);
  private outstanding = computed(() => (this.report()?.buckets ?? []).reduce((s, b) => s + Number(b.amount), 0));

  ngOnInit(): void {
    const side = this.side();
    if (side) this.type.set(side);
    this.load();
  }

  select(type: 'CUSTOMER' | 'VENDOR'): void {
    if (this.type() === type) return;
    this.type.set(type);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.report.set(null);
    this.api.aging(this.type()).subscribe({
      next: r => { this.report.set(r); this.loading.set(false); },
      error: e => {
        this.loading.set(false);
        this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.i18n.t('aging.error'), { type: 'error' });
      },
    });
  }

  protected share(amount: number): number {
    const total = this.outstanding();
    return total > 0 ? (Number(amount) / total) * 100 : 0;
  }

  protected colour(key: AgingBucketKey): string {
    return BUCKET_COLOURS[key];
  }

  protected cell(amount: number): string {
    return Number(amount) > 0 ? this.money(amount) : '—';
  }

  protected money(amount?: number | null): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 })
      .format(Number(amount) || 0);
  }

  protected date(iso?: string | null): string {
    return iso ? new Date(iso + 'T00:00:00').toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected sideOptions = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return [{ value: 'CUSTOMER', label: this.i18n.t('aging.receivables') }, { value: 'VENDOR', label: this.i18n.t('aging.payables') }];
  });
  protected pickSide(value: string): void { this.select(value as 'CUSTOMER' | 'VENDOR'); }
}
