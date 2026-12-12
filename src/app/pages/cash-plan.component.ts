import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { CASH_IN, CASH_OUT, CashGap, CashItem, CashPlan, CashPlanApi, CashSource, Coverage } from '../services/domains/cash-plan.service';
import { compactMoney, formatMoney, shortDate } from '../shared/bank.util';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { ToggleComponent } from '../kit/toggle.component';
import { IconComponent } from '../kit/icon.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { moneyParts, percent } from '../kit/money';
import { errorDetail } from './bank/bank-labels';
import { COVER_CHIP, CashPlanChartComponent, SOURCE_BG } from './cash-plan/cash-plan-chart.component';
import { CashForecastChartComponent, GROUP_BG } from './cash-plan/cash-forecast-chart.component';
import { CashForecast, CashForecastApi, FORECAST_GROUPS, ForecastGroup, ForecastLine, ForecastSettings } from '../services/domains/cash-plan.service';

export const PLAN_MONTHS = [3, 6, 12, 24];

/** Where each gap is fixed. */
const GAP_LINK: Record<CashGap['code'], { route: string; query?: Record<string, string> }> = {
  DEALS_WITHOUT_DATE: { route: '/sales', query: { tab: 'deals' } },
  OVERDUE_RECEIVABLES: { route: '/finance', query: { tab: 'Aging' } },
  FIXED_CHARGES_FROM_BANK: { route: '/finance', query: { tab: 'Expenses' } },
  NO_TAX_PROFILE: { route: '/tax-calendar' },
  TAX_AMOUNT_UNKNOWN: { route: '/tax-calendar' },
  VAT_FROM_LEDGER_FAILED: { route: '/ledger' },
};

/**
 * Cash plan (new front end, bento-api GET /bank/cash-plan): cash today, open invoices and bills,
 * recurring invoices, fixed charges, open deals, purchase orders, VAT and taxes, week by week, and
 * whether the cash covers them: red below -band, blue within ±band, green above.
 */
@Component({
  selector: 'app-cash-plan',
  imports: [FormsModule, TranslatePipe, PageComponent, SegmentedComponent, KpiCardComponent, ToggleComponent, IconComponent,
    PaginatorComponent, EmptyStateComponent, CashPlanChartComponent, CashForecastChartComponent],
  template: `
    <app-page [label]="'nx.cp.hero' | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="!plan() && loading()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.cp.subtitle' | translate }}</p>

      <!-- Forecast: realistic and estimated income and expenses, month by month -->
      <section class="card mb-2 grid grid-cols-[minmax(0,1fr)] gap-4 px-5 py-4" aria-labelledby="fc-title">
        <div class="flex flex-wrap items-center gap-3">
          <h2 id="fc-title" class="card-title flex-1">{{ 'nx.fc.title' | translate }}</h2>
          <app-segmented [onWhite]="true" [options]="forecastOptions()" [value]="'' + forecastMonths()" (valueChange)="setForecastMonths(+$event)" />
        </div>
        @if (forecast(); as f) {
          <div class="grid grid-cols-2 gap-2 min-[960px]:grid-cols-5">
            @for (g of forecastGroups; track g) {
              <div class="tile-white px-4 py-3">
                <p class="flex items-center gap-1.5 text-[12px] text-secondary"><span class="size-2.5 rounded-[3px]" [class]="groupBg[g]"></span>{{ ('nx.fc.group.' + g) | translate }}</p>
                <p class="num mt-1 text-[18px] font-medium">{{ money(f.groups[g].total) }}</p>
                <p class="truncate text-[11px] text-secondary" [attr.title]="parts(f, g)">{{ parts(f, g) }}</p>
              </div>
            }
            <div class="tile-white col-span-2 px-4 py-3 min-[960px]:col-span-1">
              <p class="text-[12px] text-secondary">{{ 'nx.board.capital.title' | translate }}</p>
              <p class="num mt-1 text-[18px] font-medium" [class.text-danger]="f.netWorkingCapital < 0">{{ money(f.netWorkingCapital) }}</p>
              <p class="text-[11px] text-secondary">{{ 'nx.fc.endBalance' | translate }} {{ money(f.endBalance) }}</p>
            </div>
          </div>

          <app-cash-forecast-chart [months]="f.monthly" [cash]="f.cash" [height]="220" />

          <div class="grid gap-4 min-[960px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div class="min-w-0">
              <h3 class="mb-2 text-[13px] font-medium">{{ 'nx.fc.taxes' | translate }}</h3>
              @if (f.taxDeadlines.length) {
                <ul class="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-1 p-0">
                  @for (t of f.taxDeadlines; track $index) {
                    <li class="tile-white flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                      <span class="min-w-0 truncate"><span class="num text-secondary">{{ date(t.date) }}</span> · {{ taxLabel(t) }}</span>
                      <span class="num flex-none font-medium">{{ money(t.amount) }}</span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="text-[12px] text-secondary">{{ 'nx.fc.noTaxes' | translate }}</p>
              }
            </div>
            <div class="min-w-0">
              <h3 class="mb-2 text-[13px] font-medium">{{ 'nx.fc.estimates' | translate }}</h3>
              <ul class="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-1 p-0">
                @for (l of estimateLines(); track $index) {
                  <li class="tile-white flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                    <span class="flex min-w-0 items-center gap-2"><span class="size-2 flex-none rounded-[2px]" [class]="groupBg[l.group]"></span>
                      <span class="min-w-0 truncate"><span class="num text-secondary">{{ date(l.date) }}</span> · {{ l.label || l.source }}
                        <span class="text-secondary">({{ basis(l) }})</span></span></span>
                    <span class="num flex-none font-medium">{{ money(l.amount) }}</span>
                  </li>
                }
              </ul>
            </div>
          </div>

          @for (n of f.notes; track n) { <p class="text-[12px] text-secondary">{{ note(n) }}</p> }

          @if (isAdmin()) {
            <details class="tile-white px-4 py-3">
              <summary class="cursor-pointer text-[13px] font-medium">{{ 'nx.fc.settings' | translate }}</summary>
              <div class="mt-3 grid gap-3 min-[640px]:grid-cols-4">
                <label><span class="field-label">{{ 'nx.fc.set.provision' | translate }}</span>
                  <input class="field num" type="number" min="0" max="50" [(ngModel)]="draft.provisionPercent" /></label>
                <label><span class="field-label">{{ 'nx.fc.set.probability' | translate }}</span>
                  <input class="field num" type="number" min="0" max="100" [(ngModel)]="draft.openDealProbability" /></label>
                <label><span class="field-label">{{ 'nx.fc.set.projectDays' | translate }}</span>
                  <input class="field num" type="number" min="0" max="730" [(ngModel)]="draft.projectDays" /></label>
                <label><span class="field-label">{{ 'nx.fc.set.isRate' | translate }}</span>
                  <input class="field num" type="number" min="0" max="40" [(ngModel)]="draft.isRate" /></label>
              </div>
              <div class="mt-3 flex justify-end"><button type="button" class="btn btn-black" (click)="saveForecastSettings()">{{ 'nx.claude.settings.save' | translate }}</button></div>
            </details>
          }
        } @else if (forecastFailed()) {
          <p class="text-[13px] text-secondary">{{ 'nx.board.capital.failed' | translate }}</p>
        } @else {
          <p class="text-[13px] text-secondary">{{ 'nx.board.capital.loading' | translate }}</p>
        }
      </section>

      <!-- Controls -->
      <section class="card flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3.5">
        <div class="flex min-w-[280px] flex-1 items-center gap-3">
          <span class="text-[12px] text-secondary">{{ 'nx.cp.horizon' | translate }}</span>
          <app-segmented class="flex-1" [onWhite]="true" [options]="monthOptions()" [value]="'' + months()" (valueChange)="setMonths(+$event)" />
        </div>
        <div class="flex items-center gap-3" [title]="'nx.cp.pipelineHelp' | translate">
          <app-toggle [checked]="pipeline()" (checkedChange)="setPipeline($event)" [label]="'nx.cp.pipeline' | translate" />
          <span class="text-[13px] font-medium">{{ 'nx.cp.pipeline' | translate }}</span>
        </div>
        <label class="flex items-center gap-2 text-[13px]">
          <span class="text-secondary">{{ 'nx.cp.band' | translate }}</span>
          <input type="number" min="0" step="500" class="field num h-9 w-28" [ngModel]="band()" (ngModelChange)="bandDraft = $event" (blur)="commitBand()" (keydown.enter)="commitBand()" />
          <span class="text-secondary">{{ 'nx.cp.bandUnit' | translate }}</span>
        </label>
      </section>

      @if (plan(); as p) {
        <!-- KPIs -->
        <div class="mt-2 grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
          <app-kpi-card [value]="short(p.totals.receivables)" [label]="'nx.cp.kpi.receivables' | translate" [title]="money(p.totals.receivables)" />
          <app-kpi-card [value]="short(-p.totals.payables)" [label]="'nx.cp.kpi.payables' | translate" [title]="money(-p.totals.payables)" />
          <app-kpi-card [value]="short(p.totals.netWorkingCapital)" [label]="'nx.cp.kpi.nwc' | translate" [title]="money(p.totals.netWorkingCapital)" [selected]="true" />
          <app-kpi-card [value]="short(p.totals.pipeline)" [label]="'nx.cp.kpi.pipeline' | translate" [title]="money(p.totals.pipeline)" />
          <!-- With employees, the payroll joins the fixed charges: the eight cards keep their grid. -->
          <app-kpi-card [value]="short(-(p.totals.fixedCharges + (p.totals.payroll ?? 0)))" [label]="(p.totals.payroll ? 'nx.cp.kpi.fixedPayroll' : 'nx.cp.kpi.fixed') | translate"
            [title]="p.totals.payroll ? ('nx.cp.kpi.fixedPayrollTitle' | translate: { fixed: money(-p.totals.fixedCharges), payroll: money(-p.totals.payroll) }) : money(-p.totals.fixedCharges)" />
          <app-kpi-card [value]="short(-(p.totals.vat + p.totals.otherTaxes))" [label]="'nx.cp.kpi.taxes' | translate" [title]="money(-(p.totals.vat + p.totals.otherTaxes))" />
          <app-kpi-card [value]="short(p.totals.endBalance)" [label]="'nx.cp.kpi.end' | translate" [title]="money(p.totals.endBalance)" />
          <app-kpi-card [value]="short(p.coverage.lowestBalance)" [label]="'nx.cp.kpi.lowest' | translate: { date: date(p.coverage.lowestWeek) }" [title]="money(p.coverage.lowestBalance)" />
        </div>

        <!-- Chart -->
        <section class="card mt-2 px-5 py-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="card-title">{{ 'nx.cp.chart.title' | translate }}</h2>
            <span class="chip gap-1" [class]="coverChip[p.coverage.status]">
              <span class="size-2 rounded-full bg-current"></span>{{ coverageText() }}
            </span>
          </div>
          <app-cash-plan-chart class="mt-3" [weeks]="p.weeks" [band]="p.band" [ariaLabel]="coverageText()" />
          <div class="flex flex-wrap gap-x-4 gap-y-1.5 pt-3 text-[12px] text-secondary">
            @for (s of legend(); track s) {
              <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px]" [class]="sourceBg[s]"></span>{{ ('nx.cp.src.' + s) | translate }}</span>
            }
            <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px] bg-cover-tight-bg"></span>{{ 'nx.cp.chart.band' | translate: { band: money(p.band) } }}</span>
            @for (c of statuses; track c) {
              <span class="flex items-center gap-1.5"><span class="h-0.5 w-3 rounded-full" [class]="coverLine[c]"></span>{{ ('nx.cp.status.' + c) | translate }}</span>
            }
          </div>
        </section>

        <div class="mt-2 grid gap-2 min-[1024px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <!-- Pipeline lanes -->
          <section class="card px-5 py-4">
            <h3 class="card-title">{{ 'nx.cp.lanes.title' | translate }}</h3>
            <p class="card-desc mt-1">{{ 'nx.cp.lanes.desc' | translate }}</p>
            @if (!p.pipelineIncluded) {
              <p class="mt-3 text-[13px] text-secondary">{{ 'nx.cp.lanes.off' | translate }}</p>
            } @else if (lanes().length) {
              <ul class="m-0 mt-3 grid list-none gap-3 p-0">
                @for (l of lanes(); track $index) {
                  <li class="grid gap-1">
                    <div class="flex items-baseline justify-between gap-2 text-[13px]">
                      <span class="truncate font-medium">{{ l.label || '—' }}</span>
                      <span class="num whitespace-nowrap text-conf-high">{{ money(l.amount) }}</span>
                    </div>
                    <div class="relative h-2.5 rounded-full bg-tile" aria-hidden="true">
                      <span class="absolute top-1/2 h-0.5 -translate-y-1/2 bg-primary-soft" [style.inset-inline-start.%]="l.from" [style.width.%]="l.to - l.from"></span>
                      <span class="absolute top-0 size-2.5 rounded-full border-2 border-conf-high bg-white" [style.inset-inline-start.%]="l.from"></span>
                      <span class="absolute top-0 size-2.5 rounded-full bg-conf-high" [style.inset-inline-start.%]="l.to"></span>
                    </div>
                    <div class="flex justify-between gap-2 text-[11px] text-secondary">
                      <span>{{ 'nx.cp.lanes.finish' | translate: { date: date(l.basisDate) } }}</span>
                      <span>{{ 'nx.cp.lanes.paid' | translate: { date: date(l.date) } }}</span>
                    </div>
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-3 text-[13px] text-secondary">{{ 'nx.cp.lanes.empty' | translate }}</p>
            }
          </section>

          <!-- Gaps -->
          <section class="card px-5 py-4">
            <h3 class="card-title">{{ 'nx.cp.gaps.title' | translate }}</h3>
            @if (p.gaps.length) {
              <ul class="m-0 mt-3 grid list-none gap-2 p-0">
                @for (gap of p.gaps; track gap.code) {
                  <li class="tile-white grid gap-1.5 px-4 py-3">
                    <div class="flex items-start gap-2 text-[13px]">
                      <app-icon name="error_outline" [size]="16" class="mt-0.5 flex-none text-conf-mid" />
                      <span class="flex-1">{{ ('nx.cp.gap.' + gap.code) | translate: { n: gap.count } }}
                        @if (gap.amount) { <span class="num text-secondary"> · {{ money(gap.amount) }}</span> }</span>
                    </div>
                    @if (gap.items.length) {
                      <div class="truncate ps-6 text-[12px] text-secondary">{{ gapNames(gap) }}</div>
                    }
                    <button type="button" class="btn btn-white btn-sm ms-6 w-fit" (click)="openGap(gap)">{{ ('nx.cp.fix.' + gap.code) | translate }}</button>
                  </li>
                }
              </ul>
            } @else {
              <p class="mt-3 text-[13px] text-secondary">{{ 'nx.cp.gaps.none' | translate }}</p>
            }
            <p class="mt-3 text-[11px] text-faint">{{ 'nx.cp.assume' | translate: assumeParams() }}</p>
          </section>
        </div>

        <!-- Flows -->
        <section class="card mt-2 px-3 py-4">
          <div class="flex flex-wrap items-center justify-between gap-2 px-2">
            <h3 class="card-title">{{ 'nx.cp.flows.title' | translate }}</h3>
            <select class="field h-9 w-auto text-[13px]" [ngModel]="source()" (ngModelChange)="source.set($event); page.set(0)" [attr.aria-label]="'nx.cp.flows.source' | translate">
              <option value="">{{ 'nx.cp.flows.all' | translate }}</option>
              @for (s of sources(); track s) { <option [value]="s">{{ ('nx.cp.src.' + s) | translate }}</option> }
            </select>
          </div>
          <div class="hscroll mt-1">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'nx.cp.flows.date' | translate }}</th>
                <th>{{ 'nx.cp.flows.source' | translate }}</th>
                <th>{{ 'nx.cp.flows.label' | translate }}</th>
                <th>{{ 'nx.cp.flows.basis' | translate }}</th>
                <th class="text-end">{{ 'nx.cp.flows.amount' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (it of pageItems(); track $index) {
                  <tr>
                    <td class="t-muted num whitespace-nowrap">{{ date(it.date) }}</td>
                    <td class="whitespace-nowrap"><span class="flex items-center gap-1.5"><span class="size-2 rounded-[2px]" [class]="sourceBg[it.source]"></span>{{ ('nx.cp.src.' + it.source) | translate }}</span></td>
                    <td class="max-w-80">
                      <span class="truncate">{{ itemLabel(it) }}</span>
                      @if (it.estimated) { <span class="chip chip-neutral ms-1.5 h-[18px] px-1.5 text-[10px]">{{ 'nx.cp.flows.estimated' | translate }}</span> }
                    </td>
                    <td class="t-muted num whitespace-nowrap">{{ it.basisDate ? date(it.basisDate) : '—' }}</td>
                    <td class="t-num whitespace-nowrap" [class]="it.amount < 0 ? 'text-danger' : 'text-conf-high'">{{ money(it.amount) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="t-muted text-center">{{ 'nx.cp.flows.empty' | translate }}</td></tr>
                }
              </tbody>
            </table>
          </div>
          @if (filtered().length > size()) {
            <app-paginator [total]="filtered().length" [(page)]="page" [(size)]="size" [sizes]="[10, 25, 50]" />
          }
        </section>
      } @else if (loading()) {
        <div class="mt-2 grid grid-cols-2 gap-2 min-[900px]:grid-cols-4" role="status" [attr.aria-label]="'nx.common.loading' | translate">
          @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) { <div class="skeleton h-[78px]"></div> }
        </div>
        <div class="skeleton mt-2 h-96"></div>
      } @else {
        <app-empty-state class="mt-2" icon="error_outline" [title]="'nx.cp.error' | translate" />
      }
    </app-page>
  `,
})
export class CashPlanComponent implements OnInit {
  private api = inject(CashPlanApi);
  private forecastApi = inject(CashForecastApi);

  // ── Forecast ──
  protected readonly forecastGroups = FORECAST_GROUPS;
  protected readonly groupBg = GROUP_BG;
  protected forecast = signal<CashForecast | null>(null);
  protected forecastFailed = signal(false);
  protected forecastMonths = signal(6);
  protected draft: ForecastSettings = { provisionPercent: 5, openDealProbability: 40, projectDays: 30, isRate: 20 };
  protected isAdmin = computed(() => this.state.hasAuthority('ADMIN_ACCESS'));
  protected forecastOptions = computed<SegOption[]>(() => [3, 6, 12].map(m => ({ value: '' + m, label: this.i18n.t('nx.fc.months', { n: m }) })));
  /** The estimates, largest first: what the forecast assumes. */
  protected estimateLines = computed(() => (this.forecast()?.lines ?? [])
    .filter(l => l.group === 'ESTIMATED_IN' || l.group === 'ESTIMATED_OUT' || (l.basis ?? '').startsWith('DELAY'))
    .sort((a, b) => b.amount - a.amount).slice(0, 8));

  protected loadForecast(): void {
    this.forecastApi.forecast(this.forecastMonths()).subscribe({
      next: f => { this.forecast.set(f); this.draft = { ...f.settings }; this.forecastFailed.set(false); },
      error: () => this.forecastFailed.set(true),
    });
  }

  protected setForecastMonths(m: number): void { this.forecastMonths.set(m); this.loadForecast(); }

  protected saveForecastSettings(): void {
    this.forecastApi.saveSettings(this.draft).subscribe({
      next: () => { this.toast.show(this.i18n.t('nx.claude.settings.saved')); this.loadForecast(); },
      error: e => this.toast.show(errorDetail(e) || this.i18n.t('nx.claude.admin.saveFailed')),
    });
  }

  protected parts(f: CashForecast, g: ForecastGroup): string {
    return Object.entries(f.groups[g].bySource).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([k, v]) => `${this.sourceName(k)} ${compactMoney(v)}`).join(' · ');
  }

  protected sourceName(k: string): string {
    const key = 'nx.fc.src.' + k;
    const t = this.i18n.t(key);
    return t === key ? k : t;
  }

  protected taxLabel(t: ForecastLine): string {
    // IS lines already name themselves ("IS RETURN FY2026"); VAT and other taxes get their kind first.
    return t.source === 'CORPORATE_TAX' ? (t.label ?? 'IS') : `${this.sourceName(t.source)} ${t.label ?? ''}`.trim();
  }

  /** Why an estimate has this amount or date. */
  protected basis(l: ForecastLine): string {
    return (l.basis ?? '').split(';').map(part => {
      const [k, v] = part.split(':');
      const key = 'nx.fc.basis.' + k;
      const t = this.i18n.t(key, { n: v ?? '' });
      return t === key ? this.sourceName(k) : t;
    }).join(', ');
  }

  protected note(n: string): string {
    const [k, v] = n.split(':');
    const key = 'nx.fc.note.' + k;
    const t = this.i18n.t(key, { n: v ?? '' });
    return t === key ? n : t;
  }

  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private state = inject(CrmStateService);
  private router = inject(Router);

  protected readonly coverChip = COVER_CHIP;
  protected readonly sourceBg = SOURCE_BG;
  protected readonly statuses: Coverage[] = ['RED', 'BLUE', 'GREEN'];
  protected readonly coverLine: Record<Coverage, string> = { RED: 'bg-cover-short', BLUE: 'bg-cover-tight', GREEN: 'bg-cover-ok' };

  plan = signal<CashPlan | null>(null);
  loading = signal(true);
  months = signal(12);
  pipeline = signal(true);
  band = signal(1000);
  protected bandDraft: number | string | null = 1000;
  protected source = signal<'' | CashSource>('');
  protected page = signal(0);
  protected size = signal(10);
  private request = 0;

  ngOnInit(): void {
    this.loadForecast();
    this.state.breadcrumbLabel.set(this.i18n.t('nx.cp.title'));
    this.load();
  }

  load(): void {
    const ticket = ++this.request;
    this.loading.set(true);
    this.api.plan(this.months(), this.band(), this.pipeline()).subscribe({
      next: p => { if (ticket !== this.request) return; this.plan.set(p); this.loading.set(false); },
      error: e => {
        if (ticket !== this.request) return;
        this.loading.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('nx.cp.error'), { type: 'error' });
      },
    });
  }

  setMonths(n: number): void {
    if (!PLAN_MONTHS.includes(n) || n === this.months()) return;
    this.months.set(n);
    this.load();
  }

  setPipeline(on: boolean): void {
    if (on === this.pipeline()) return;
    this.pipeline.set(on);
    this.load();
  }

  setBand(v: number): void {
    const b = Math.max(0, Math.round(Number(v) || 0));
    this.bandDraft = b;
    if (b === this.band()) return;
    this.band.set(b);
    this.load();
  }

  protected commitBand(): void {
    if (this.bandDraft === null || this.bandDraft === '') { this.bandDraft = this.band(); return; }
    this.setBand(Number(this.bandDraft));
  }

  protected openGap(gap: CashGap): void {
    const l = GAP_LINK[gap.code];
    if (l) this.router.navigate([l.route], { queryParams: l.query ?? {} });
  }

  protected gapNames(gap: CashGap): string {
    const names = gap.items.slice(0, 4).map(i => i.label || '—');
    return names.join(' · ') + (gap.items.length > 4 ? ' …' : '');
  }

  // ── Derived ──

  hero = computed(() => moneyParts(this.plan()?.cash.total));

  monthOptions = computed<SegOption[]>(() => PLAN_MONTHS.map(n => ({ value: String(n), label: this.i18n.t('nx.cp.months', { n }) })));

  coverageText = computed(() => {
    const c = this.plan()?.coverage;
    if (!c) return '';
    if (c.status === 'RED') return this.i18n.t('nx.cp.cov.RED', { n: c.redWeeks, date: shortDate(c.firstRedWeek) });
    if (c.status === 'BLUE') return this.i18n.t('nx.cp.cov.BLUE', { n: c.blueWeeks, band: formatMoney(this.plan()?.band) });
    return this.i18n.t('nx.cp.cov.GREEN');
  });

  /** Sources present in the plan, in stacking order. */
  sources = computed(() => {
    const seen = new Set((this.plan()?.items ?? []).map(i => i.source));
    return [...CASH_IN, ...CASH_OUT].filter(s => seen.has(s));
  });
  legend = this.sources;

  lanes = computed(() => {
    const p = this.plan();
    if (!p) return [];
    const start = Date.parse(p.today), span = Math.max(1, Date.parse(p.end) - start);
    const pos = (iso: string | null) => Math.min(97, Math.max(0, ((Date.parse(iso ?? p.today) - start) / span) * 100));
    return p.items.filter(i => i.source === 'PIPELINE')
      .map(i => ({ ...i, from: pos(i.basisDate ?? i.date), to: pos(i.date) }));
  });

  filtered = computed<CashItem[]>(() => {
    const s = this.source();
    const items = this.plan()?.items ?? [];
    return s ? items.filter(i => i.source === s) : items;
  });
  pageItems = computed(() => this.filtered().slice(this.page() * this.size(), (this.page() + 1) * this.size()));

  assumeParams = computed(() => {
    const a = this.plan()?.assumptions;
    return { vat: percent(a?.defaultVatRate ?? 0.2), c: a?.customerTermsDays ?? 30, s: a?.supplierTermsDays ?? 30 };
  });

  /** A payroll flow reads "Net pay · December 2026"; the others show their label. */
  itemLabel(it: CashItem): string {
    if (it.source !== 'PAYROLL' || !it.label) return it.label || '—';
    const [y, m] = it.label.split('-').map(Number);
    const month = new Date(y, (m || 1) - 1, 1).toLocaleDateString(this.i18n.currentLang(), { month: 'long', year: 'numeric' });
    return this.i18n.t('nx.cp.pay.' + (it.category ?? 'NET_PAY')) + ' · ' + month;
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  short(v: number | null | undefined): string { return compactMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  // ── Voice (new front end): the cashplan.* commands act through these ──

  /** The worst week of a calendar month (1-12) inside the plan, from today on. */
  monthCoverage(month: number): { status: Coverage; lowest: number } | null {
    const weeks = (this.plan()?.weeks ?? []).filter(w => Number(w.weekStart.slice(5, 7)) === month);
    if (!weeks.length) return null;
    const first = weeks[0].weekStart.slice(0, 7);
    const same = weeks.filter(w => w.weekStart.startsWith(first));
    const rank: Record<Coverage, number> = { RED: 0, BLUE: 1, GREEN: 2 };
    const worst = same.reduce((a, w) => rank[w.status] < rank[a.status] ? w : a, same[0]);
    return { status: worst.status, lowest: Math.min(...same.map(w => w.balance)) };
  }

  private monthName(month: number): string {
    return new Date(2026, month - 1, 1).toLocaleDateString(this.i18n.currentLang(), { month: 'long' });
  }

  private async ready(): Promise<CashPlan | null> {
    for (let waited = 0; this.loading() && waited < 15000; waited += 100) await new Promise(r => setTimeout(r, 100));
    return this.plan();
  }

  private say(text: string): void { this.toast.show(text, { type: 'info' }); }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'cashplan.months': (n: unknown) => {
      const want = Number(n) || 12;
      const pick = PLAN_MONTHS.reduce((a, m) => Math.abs(m - want) < Math.abs(a - want) ? m : a, PLAN_MONTHS[0]);
      this.setMonths(pick);
      this.say(this.i18n.t('nx.cp.v.months', { n: pick }));
    },
    'cashplan.pipeline': (on: unknown) => {
      this.setPipeline(!!on);
      this.say(this.i18n.t(on ? 'nx.cp.v.pipelineOn' : 'nx.cp.v.pipelineOff'));
    },
    'cashplan.band': (amount: unknown) => {
      this.setBand(Number(amount));
      this.say(this.i18n.t('nx.cp.v.band', { amount: formatMoney(this.band()) }));
    },
    'cashplan.red': async () => {
      const p = await this.ready();
      if (!p) return;
      const c = p.coverage;
      this.say(c.redWeeks ? this.i18n.t('nx.cp.cov.RED', { n: c.redWeeks, date: shortDate(c.firstRedWeek) }) : this.i18n.t('nx.cp.v.allCovered'));
    },
    'cashplan.lowest': async () => {
      const p = await this.ready();
      if (!p) return;
      this.say(this.i18n.t('nx.cp.v.lowest', { amount: formatMoney(p.coverage.lowestBalance), date: shortDate(p.coverage.lowestWeek) }));
    },
    'cashplan.payroll': async () => {
      const p = await this.ready();
      if (!p) return;
      const total = -(p.totals.payroll ?? 0);
      this.say(total ? this.i18n.t('nx.cp.v.payroll', { amount: formatMoney(total), n: p.weeks.length }) : this.i18n.t('nx.cp.v.noPayroll'));
    },
    'cashplan.month': async (month: unknown) => {
      const m = Number(month);
      const p = await this.ready();
      if (!p || !(m >= 1 && m <= 12)) return;
      const c = this.monthCoverage(m);
      this.say(c
        ? this.i18n.t('nx.cp.v.month', { month: this.monthName(m), status: this.i18n.t('nx.cp.status.' + c.status).toLowerCase(), amount: formatMoney(c.lowest) })
        : this.i18n.t('nx.cp.v.monthOut', { month: this.monthName(m) }));
    },
  }));
}
