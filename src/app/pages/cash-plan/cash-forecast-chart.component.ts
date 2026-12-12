import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ForecastBasisService } from './forecast-basis';
import { ForecastBasisSwitchComponent } from './forecast-basis-switch.component';
import { TranslationService } from '../../services/translation.service';
import { ForecastGroup, ForecastMonth } from '../../services/domains/cash-plan.service';
import { compactMoney, formatMoney } from '../../shared/bank.util';

/** Fill of each of the four series: greens in (solid realistic, light estimated), reds out. Tokens only. */
export const GROUP_BG: Record<ForecastGroup, string> = {
  REALISTIC_IN: 'bg-conf-high', ESTIMATED_IN: 'bg-primary-soft', REALISTIC_OUT: 'bg-neg', ESTIMATED_OUT: 'bg-neg-bg',
};
const KEYS: { group: ForecastGroup; key: keyof ForecastMonth }[] = [
  { group: 'REALISTIC_IN', key: 'realisticIn' }, { group: 'ESTIMATED_IN', key: 'estimatedIn' },
  { group: 'REALISTIC_OUT', key: 'realisticOut' }, { group: 'ESTIMATED_OUT', key: 'estimatedOut' },
];


/**
 * Cash forecast chart: for each month two thin poles, income and expenses, each with its realistic part
 * (dark) under its estimated part (light), and the cash balance as a smooth curve through them, green, orange
 * or red by whether the month's cash covers its expenses. Hovering a month shows its figures.
 */
@Component({
  selector: 'app-cash-forecast-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ForecastBasisSwitchComponent],
  host: { class: 'flex flex-col', '[class.min-h-0]': 'fill()' },
  template: `
    <!-- The keys: each pole's two shades, the curve's three colours -->
    <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
      <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-secondary">
      <span class="flex items-center gap-2">
        <span class="flex h-4 w-[4px] flex-col overflow-hidden rounded-full" aria-hidden="true"><span class="flex-1 bg-primary-soft"></span><span class="flex-1 bg-conf-high"></span></span>
        {{ 'nx.fc.legend.income' | translate }}
      </span>
      <span class="flex items-center gap-2">
        <span class="flex h-4 w-[4px] flex-col overflow-hidden rounded-full" aria-hidden="true"><span class="flex-1 bg-neg-bg"></span><span class="flex-1 bg-neg"></span></span>
        {{ 'nx.fc.legend.expenses' | translate }}
      </span>
      <span class="flex items-center gap-2">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M1 5 C5 1 8 1 10 3.5 S15 6 19 2" fill="none" class="stroke-flow-ok" stroke-width="2" stroke-linecap="round" />
          <path d="M1 11 C5 7 8 7 10 9.5 S15 12 19 8" fill="none" class="stroke-flow-tight" stroke-width="2" stroke-linecap="round" />
          <path d="M1 17 C5 13 8 13 10 15.5 S15 18 19 14" fill="none" class="stroke-flow-short" stroke-width="2" stroke-linecap="round" />
        </svg>
        {{ 'nx.fc.legend.cash' | translate }}
      </span>
      </div>
    </div>
    <div class="mt-5 flex items-start gap-4" [class.min-h-0]="fill()" [class.flex-1]="fill()" [class.items-stretch]="fill()">
    <div class="flex min-w-0 flex-1 flex-col ps-1">
    <div class="relative" [class.flex-1]="fill()" [class.min-h-[120px]]="fill()" [style.height.px]="fill() ? null : height()" (mouseleave)="hover.set(-1)" role="img" [attr.aria-label]="'nx.fc.chartLabel' | translate">
      <!-- Gridlines and the zero line -->
      @for (t of [0.25, 0.5, 0.75]; track t) {
        <div class="absolute inset-x-0 border-t border-line" [style.top.%]="t * 100" aria-hidden="true"></div>
      }
      <div class="absolute inset-x-0 border-t border-bar" [style.top.%]="g().basePct" aria-hidden="true"></div>
      <!-- Per month: two thin poles, income and expenses, each realistic (dark) under estimated (light) -->
      <div class="absolute inset-0 flex">
        @for (p of g().poles; track $index; let i = $index) {
          <div class="relative flex flex-1 justify-center" [class.bg-tile]="hover() === i" (mouseenter)="hover.set(i)">
            <div class="absolute flex items-end gap-[5px]" [style.bottom.%]="100 - g().basePct" [style.height.%]="g().basePct">
              <div class="flex w-[4px] flex-col justify-end" style="height: 100%">
                <span class="w-full rounded-t-full bg-primary-soft" [style.height.%]="p.inEst"></span>
                <span class="w-full bg-conf-high" [class.rounded-t-full]="!p.inEst" [style.height.%]="p.inReal"></span>
              </div>
              <div class="flex w-[4px] flex-col justify-end" style="height: 100%">
                <span class="w-full rounded-t-full bg-neg-bg" [style.height.%]="p.outEst"></span>
                <span class="w-full bg-neg" [class.rounded-t-full]="!p.outEst" [style.height.%]="p.outReal"></span>
              </div>
            </div>
          </div>
        }
      </div>
      <!-- The cash balance through them, flowing: green when the month's cash covers all its expenses,
           orange when it covers only the due ones, red when it does not cover those -->
      <svg class="pointer-events-none absolute inset-0 h-full w-full rtl:-scale-x-100" [attr.viewBox]="'0 0 ' + g().width + ' 100'" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient [attr.id]="gradientId" gradientUnits="userSpaceOnUse" [attr.x1]="g().x1" [attr.x2]="g().x2" y1="0" y2="0">
            @for (st of g().stops; track $index) {
              <stop [attr.offset]="st.offset + '%'" [attr.stop-color]="st.color" />
            }
          </linearGradient>
        </defs>
        <path [attr.d]="g().line" fill="none" [attr.stroke]="'url(#' + gradientId + ')'" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      @if (hover() >= 0 && months()[hover()]; as m) {
        <div class="popover pointer-events-none absolute top-2 z-10 grid min-w-[210px] gap-1 p-3 text-[12px]"
          [style.inset-inline-start.%]="tipLeft()">
          <p class="font-medium">{{ label(m.month, true) }}</p>
          @for (k of keys; track k.group) {
            <p class="flex items-center justify-between gap-3">
              <span class="flex items-center gap-1.5 text-secondary"><span class="size-2 rounded-[2px]" [class]="groupBg[k.group]"></span>{{ ('nx.fc.group.' + k.group) | translate }}</span>
              <span class="num">{{ money(m[k.key]) }}</span>
            </p>
          }
          <p class="flex justify-between gap-3 border-t border-line pt-1"><span class="text-secondary">{{ 'nx.fc.net' | translate }}</span>
            <span class="num font-medium" [class.text-danger]="m.net < 0">{{ money(m.net) }}</span></p>
          <p class="flex justify-between gap-3"><span class="text-secondary">{{ 'nx.fc.balance' | translate }}</span>
            <span class="num font-medium" [class.text-danger]="g().balances[hover()] < 0">{{ money(g().balances[hover()]) }}</span></p>
        </div>
      }
    </div>
    <div class="mt-1 flex" aria-hidden="true">
      @for (m of months(); track m.month) {
        <span class="flex-1 text-center text-[11px] text-secondary">{{ label(m.month) }}</span>
      }
    </div>
    </div>
    @if (showSwitch()) { <app-forecast-basis-switch class="pt-1" /> }
    </div>
  `,
})
export class CashForecastChartComponent {
  private i18n = inject(TranslationService);
  readonly months = input.required<ForecastMonth[]>();
  /** The cash today: where the balance line starts. */
  readonly cash = input(0);
  readonly height = input(200);

  protected readonly keys = KEYS;
  protected readonly groupBg = GROUP_BG;
  protected hover = signal(-1);

  private basisService = inject(ForecastBasisService);
  protected basis = this.basisService.basis;
  /** Shows the Cash switch beside the chart; a page can place it elsewhere instead. */
  readonly showSwitch = input(true);
  /** Fills the height it is given instead of a fixed height. */
  readonly fill = input(false);
  protected readonly gradientId = 'fc-flow-' + Math.random().toString(36).slice(2, 8);

  protected tipLeft = computed(() => {
    const n = Math.max(1, this.months().length);
    const left = ((this.hover() + 0.5) / n) * 100;
    return Math.min(Math.max(left - 15, 0), 62);
  });

  /**
   * Poles grow up from the zero line, on one scale with the balance, so a balance below zero dips under it.
   * Heights are percentages of the chart; the line and its dots use the same percentages.
   */
  protected g = computed(() => {
    const ms = this.months();
    const n = Math.max(1, ms.length);
    const width = n * 100;
    const ins = ms.map(m => m.realisticIn + m.estimatedIn);
    const outs = ms.map(m => m.realisticOut + m.estimatedOut);
    // The cash at each month's end, from today's cash: invoiced income (plus estimated deals when chosen)
    // minus every expense, due or estimated.
    const withEstimates = this.basis() === 'all';
    const balances: number[] = [];
    let running = this.cash();
    for (const m of ms) {
      running += m.realisticIn + (withEstimates ? m.estimatedIn : 0) - m.realisticOut - m.estimatedOut;
      balances.push(running);
    }
    const top = Math.max(1, ...ins, ...outs, ...balances, this.cash()) * 1.08;
    const bottom = Math.min(0, ...balances, this.cash()) * 1.08;
    const span = top - bottom || 1;
    const pct = (v: number) => ((top - v) / span) * 100;      // distance from the top, in %
    const basePct = pct(0);
    // The poles have their own scale (the largest month fills 90 % of the room above zero), so a month's
    // flows stay readable next to a much larger balance; the line keeps the chart's scale.
    const flowTop = Math.max(1, ...ins, ...outs);
    const poles = ms.map(m => {
      const scale = (v: number) => Math.max(0, (v / flowTop) * 90);
      return { inReal: scale(m.realisticIn), inEst: scale(m.estimatedIn), outReal: scale(m.realisticOut), outEst: scale(m.estimatedOut) };
    });
    const pts = balances.map((b, i) => [((i + 0.5) / n) * width, pct(b)] as const);
    // A smooth curve through the month ends (Catmull-Rom as cubic Béziers): it flows, no corners.
    let line = '';
    if (pts.length) {
      line = `M${pts[0][0]} ${pts[0][1]}`;
      const t = 0.18;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
        line += ` C${p1[0] + (p2[0] - p0[0]) * t} ${p1[1] + (p2[1] - p0[1]) * t}`
          + ` ${p2[0] - (p3[0] - p1[0]) * t} ${p2[1] - (p3[1] - p1[1]) * t} ${p2[0]} ${p2[1]}`;
      }
    }
    // Each month's colour: does the cash it starts with cover its own expenses?
    const colour = (i: number) => {
      const start = i ? balances[i - 1] : this.cash();
      const m = ms[i];
      return start >= m.realisticOut + m.estimatedOut ? 'var(--color-flow-ok)'
        : start >= m.realisticOut ? 'var(--color-flow-tight)' : 'var(--color-flow-short)';
    };
    const x1 = pts.length ? pts[0][0] : 0;
    const x2 = pts.length > 1 ? pts[pts.length - 1][0] : x1 + 1;
    const stops = pts.map((p, i) => ({ offset: ((p[0] - x1) / (x2 - x1 || 1)) * 100, color: colour(i) }));
    return { width, poles, line, basePct, stops, x1, x2, balances };
  });

  protected money(v: unknown): string { return formatMoney(Number(v) || 0); }
  protected compact(v: number): string { return compactMoney(v); }

  protected label(month: string, long = false): string {
    const [y, m] = month.split('-').map(Number);
    const lang = this.i18n.currentLang();
    const locale = lang === 'ar' ? 'ar-MA' : lang === 'fr' ? 'fr-FR' : 'en-GB';
    return new Date(y, m - 1, 1).toLocaleDateString(locale, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
  }
}
