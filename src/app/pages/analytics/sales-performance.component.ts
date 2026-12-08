import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { CrmStateService } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { AvatarComponent } from '../../kit/avatar.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { integer } from '../../kit/money';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { LineChartComponent, LineSeries } from './line-chart.component';

interface Stat { key: string; label: string; value: string; hint: string }

/**
 * Analytics › Sales performance: bento-crm's Analytics "Overview" tab (activity and performance
 * figures, forecast per salesperson, sales by region, top customers, lost opportunities).
 * Computations carried over from bento-crm's analytics.component.ts; the Chart.js canvases are SVG here.
 */
@Component({
  selector: 'app-sales-performance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SegmentedComponent, AvatarComponent, EmptyStateComponent, LineChartComponent],
  host: { class: 'block' },
  template: `
    <div class="mb-2 flex flex-wrap items-center justify-between gap-3">
      <p class="text-[13px] text-secondary">{{ 'nx.msc.sales.subtitle' | translate }}</p>
      <div class="flex items-center gap-2">
        <span class="text-[12px] text-secondary" id="sales-currency">{{ 'nx.msc.sales.currency' | translate }}</span>
        <app-segmented class="w-[210px]" aria-labelledby="sales-currency" [options]="currencies" [value]="state.globalCurrency()" (valueChange)="state.globalCurrency.set($event)" />
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
      @for (s of stats(); track s.key) {
        <section class="card flex min-h-[108px] min-w-0 flex-col justify-between px-5 py-4" [attr.title]="s.hint">
          <p class="num truncate text-kpi font-medium">{{ s.value }}</p>
          <div class="min-w-0">
            <p class="truncate text-[12px] font-medium">{{ s.label }}</p>
            <p class="num truncate text-[11px] text-secondary">{{ s.hint }}</p>
          </div>
        </section>
      }
    </div>

    <div class="mt-2 grid grid-cols-1 gap-2 min-[1024px]:grid-cols-2">
      <section class="card-white px-5 py-4">
        <h2 class="card-title">{{ 'nx.msc.sales.forecast.title' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'nx.msc.sales.forecast.desc' | translate }}</p>
        @if (forecast().series.length) {
          <app-line-chart class="mt-4" [labels]="forecast().labels" [series]="forecast().series" [format]="compactFormat" [ariaLabel]="'nx.msc.sales.forecast.title' | translate" />
        } @else {
          <app-empty-state icon="show_chart" [onWhite]="true" [title]="'nx.msc.sales.forecast.empty' | translate" />
        }
      </section>

      <section class="card px-5 py-4">
        <h2 class="card-title">{{ 'nx.msc.sales.region.title' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'analytics.totalWon' | translate }}</p>
        @if (regions().length) {
          <ul class="m-0 mt-4 grid list-none gap-3 p-0" [attr.aria-label]="'analytics.wonRevenue' | translate">
            @for (r of regions(); track r.region) {
              <li>
                <div class="flex items-baseline justify-between gap-3 text-[13px]">
                  <span class="truncate">{{ r.label }}</span><span class="num flex-none font-medium">{{ formatCurrency(r.total) }}</span>
                </div>
                <div class="mt-1 h-2 overflow-hidden rounded-full bg-tile"><div class="h-full rounded-full bg-black" [style.width.%]="r.pct"></div></div>
              </li>
            }
          </ul>
        } @else {
          <app-empty-state icon="public" [title]="'nx.msc.sales.region.empty' | translate" />
        }
      </section>
    </div>

    <div class="mt-2 grid grid-cols-1 gap-2 min-[1024px]:grid-cols-2">
      <section class="card px-5 py-4">
        <h2 class="card-title">{{ 'nx.msc.sales.top.title' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'analytics.ranked' | translate }}</p>
        <div class="mt-3 grid gap-1">
          @for (cust of state.topCustomers(); track cust.name) {
            <div class="tile-white flex items-center justify-between gap-4 px-3 py-2.5">
              <div class="flex min-w-0 items-center gap-3">
                <app-avatar [name]="cust.name" [size]="32" />
                <div class="min-w-0">
                  <span class="block truncate text-[13px] font-semibold">{{ unknownName(cust.name) }}</span>
                  <span class="num text-[11px] text-secondary">{{ 'nx.msc.sales.top.deals' | translate: { n: cust.dealCount } }}</span>
                </div>
              </div>
              <span class="num flex-none text-[13px] font-semibold">{{ formatCurrency(cust.totalValue) }}</span>
            </div>
          } @empty {
            <app-empty-state icon="groups" [compact]="true" [title]="'nx.msc.sales.top.empty' | translate" />
          }
        </div>
      </section>

      <section class="card px-5 py-4">
        <h2 class="card-title">{{ 'nx.msc.sales.lost.title' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'nx.msc.sales.lost.desc' | translate }}</p>
        @if (state.lostOpportunities().length) {
          <div class="hscroll mt-3">
            <table class="ptable">
              <thead>
                <tr>
                  <th scope="col">{{ 'nx.msc.sales.lost.opportunity' | translate }}</th>
                  <th scope="col">{{ 'nx.p.col.owner' | translate }}</th>
                  <th scope="col" class="text-end">{{ 'nx.col.amount' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (lost of state.lostOpportunities(); track lost.id) {
                  <tr>
                    <td>
                      <span class="block max-w-[200px] truncate font-semibold">{{ lost.title }}</span>
                      <span class="text-[11px] text-secondary">{{ getPartnerName(lost.partnerId) }}</span>
                    </td>
                    <td class="text-secondary">{{ lost.salesPerson || ('nx.p.unassigned' | translate) }}</td>
                    <td class="num text-end">{{ formatCurrency(lost.amount) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state icon="emoji_events" [compact]="true" [title]="'nx.msc.sales.lost.empty' | translate" />
        }
      </section>
    </div>
  `,
})
export class SalesPerformanceComponent {
  state = inject(CrmStateService);

  // ── New KPI Computed Signals ────────────────────────────────

  /** Deals created in the current calendar month */
  newDealsKPI = computed(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const periodDeals = this.state.deals().filter(d => {
      if (!d.orderDate) return false;
      const dt = new Date(d.orderDate);
      return dt.getFullYear() === year && dt.getMonth() === month;
    });
    return {
      count: periodDeals.length,
      profit: periodDeals.reduce((s, d) => s + d.amount, 0)
    };
  });

  /** Partners with type === 'Prospect', aggregating linked proposal opportunity values */
  newProspectsKPI = computed(() => {
    const prospects = this.state.partners().filter(p => p.type === 'Prospect');
    const proposals = this.state.proposals();
    const potential = prospects.reduce((sum, p) => {
      const linked = proposals.filter(pr => pr.partnerId === p.id);
      const val = linked.reduce((s, pr) => s + (pr.opportunityValue ?? pr.amount ?? 0), 0);
      return sum + val;
    }, 0);
    return { count: prospects.length, potential };
  });

  /** Deals with stage 'Closed Lost' — count and total value lost */
  lostProspectsKPI = computed(() => {
    const lost = this.state.deals().filter(d => d.stage === 'Closed Lost');
    return {
      count: lost.length,
      potentialLost: lost.reduce((s, d) => s + d.amount, 0)
    };
  });

  /** Highest-value deal with an orderDate matching today */
  todaysDealKPI = computed((): { name: string; profit: number } | null => {
    const today = new Date().toISOString().split('T')[0];
    const todays = this.state.deals()
      .filter(d => d.orderDate === today)
      .sort((a, b) => b.amount - a.amount);
    if (!todays.length) return null;
    const top = todays[0];
    return {
      name: top.customerAccount || top.title,
      profit: top.amount
    };
  });

  // ── Formatters ─────────────────────────────────────────────
  formatCurrency(value: number) {
    const cur = this.state.globalCurrency();
    const locale = cur === 'MAD' ? 'fr-MA' : cur === 'EUR' ? 'fr-FR' : 'en-US';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(value);
  }

  formatCompactMAD(value: number) {
    const cur = this.state.globalCurrency();
    const suffix = cur === 'MAD' ? ' DH' : cur === 'EUR' ? ' €' : ' $';
    if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M' + suffix;
    if (value >= 1000) return (value / 1000).toFixed(0) + 'k' + suffix;
    return value + suffix;
  }

  getPartnerName(id: string) {
    return this.state.partners().find(p => p.id === id)?.name || this.t('nx.msc.unknown');
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };

  protected readonly currencies: SegOption[] = ['MAD', 'USD', 'EUR'].map(c => ({ value: c, label: c }));
  /** Stable reference for the chart's axis and legend. */
  protected compactFormat = (v: number) => this.formatCompactMAD(v);

  /** The state names a partner it cannot find "Unknown Client"; shown translated. */
  protected unknownName(name: string): string { return name === 'Unknown Client' ? this.t('nx.msc.unknown') : name; }

  /** The eight figures of the old Activity and Performance rows. */
  protected stats = computed<Stat[]>(() => {
    const cur = this.state.globalCurrency();
    const amount = (v: number) => `${integer(v)} ${cur}`;
    const deal = this.todaysDealKPI();
    return [
      { key: 'newDeals', label: this.t('analytics.newDeals'), value: integer(this.newDealsKPI().count), hint: this.t('nx.msc.sales.hint.thisMonth', { amount: amount(this.newDealsKPI().profit) }) },
      { key: 'newProspects', label: this.t('analytics.newProspects'), value: integer(this.newProspectsKPI().count), hint: this.t('nx.msc.sales.hint.potential', { amount: amount(this.newProspectsKPI().potential) }) },
      { key: 'lostProspects', label: this.t('nx.msc.sales.lostProspects'), value: integer(this.lostProspectsKPI().count), hint: this.t('nx.msc.sales.hint.lost', { amount: amount(this.lostProspectsKPI().potentialLost) }) },
      { key: 'todaysDeal', label: this.t('nx.msc.sales.todaysDeal'), value: deal ? deal.name : '—', hint: deal ? this.t('nx.msc.sales.hint.dealValue', { amount: amount(deal.profit) }) : this.t('nx.msc.sales.hint.noneToday') },
      { key: 'salesMonth', label: this.t('nx.msc.sales.salesThisMonth'), value: this.formatCurrency(this.state.salesThisMonth()), hint: this.t('analytics.monthWon') },
      { key: 'conversion', label: this.t('nx.msc.sales.conversion'), value: this.state.conversionRate() + '%', hint: this.t('nx.msc.sales.hint.conversion') },
      { key: 'winRate', label: this.t('nx.kpi.winRate'), value: this.state.winRate() + '%', hint: this.t('nx.msc.sales.hint.winRate') },
      { key: 'avgDeal', label: this.t('nx.msc.sales.avgDeal'), value: this.formatCurrency(this.state.avgDealSize()), hint: this.t('nx.msc.sales.hint.avgDeal') },
    ];
  });

  /** Same grouping as the old forecast chart: months in order, one line per salesperson. */
  protected forecast = computed<{ labels: string[]; series: LineSeries[] }>(() => {
    const data = this.state.salesForecast();
    const months = Array.from(new Set(data.map(d => d.month))).sort();
    const reps = Array.from(new Set(data.map(d => d.salesperson)));
    const lang = this.i18n.currentLang();
    return {
      labels: months.map(m => {
        const parts = m.split('-');
        if (parts.length === 2) return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { month: 'short', year: 'numeric' });
        return m === 'Future' ? this.t('nx.msc.sales.forecast.future') : m;
      }),
      series: reps.map(rep => ({
        name: rep === 'Unassigned' ? this.t('nx.p.unassigned') : rep,
        values: months.map(m => data.find(d => d.month === m && d.salesperson === rep)?.total ?? 0),
      })),
    };
  });

  protected regions = computed(() => {
    const rows = this.state.dealsByRegion();
    const max = Math.max(1, ...rows.map(r => r.total));
    return rows.map(r => ({ ...r, label: r.region === 'Unspecified' ? this.t('nx.msc.sales.region.unspecified') : r.region, pct: Math.max(2, (r.total / max) * 100) }));
  });

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'analytics.currency': code => this.state.globalCurrency.set(String(code)),
  }));
}
