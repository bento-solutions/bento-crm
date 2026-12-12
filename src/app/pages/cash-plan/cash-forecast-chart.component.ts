import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ForecastGroup, ForecastMonth } from '../../services/domains/cash-plan.service';
import { compactMoney, formatMoney } from '../../shared/bank.util';

/** Fill of each of the four series: greens in (solid realistic, light estimated), reds out. Tokens only. */
export const GROUP_FILL: Record<ForecastGroup, string> = {
  REALISTIC_IN: 'fill-conf-high', ESTIMATED_IN: 'fill-primary-soft', REALISTIC_OUT: 'fill-neg', ESTIMATED_OUT: 'fill-neg-bg',
};
export const GROUP_BG: Record<ForecastGroup, string> = {
  REALISTIC_IN: 'bg-conf-high', ESTIMATED_IN: 'bg-primary-soft', REALISTIC_OUT: 'bg-neg', ESTIMATED_OUT: 'bg-neg-bg',
};
const KEYS: { group: ForecastGroup; key: keyof ForecastMonth }[] = [
  { group: 'REALISTIC_IN', key: 'realisticIn' }, { group: 'ESTIMATED_IN', key: 'estimatedIn' },
  { group: 'REALISTIC_OUT', key: 'realisticOut' }, { group: 'ESTIMATED_OUT', key: 'estimatedOut' },
];

const COL = 100;   // width of a month in the view box
const BAR = 15;    // width of a bar
const H = 200;     // chart height

/**
 * Cash forecast chart: for each month four bars (realistic and estimated income, realistic and
 * estimated expenses) and the cash balance at the month's end as a line. Hovering a month shows its
 * figures.
 */
@Component({
  selector: 'app-cash-forecast-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-secondary">
      @for (k of keys; track k.group) {
        <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-[3px]" [class]="groupBg[k.group]"></span>{{ ('nx.fc.group.' + k.group) | translate }}</span>
      }
      <span class="flex items-center gap-1.5"><span class="h-0.5 w-4 rounded-full bg-black"></span>{{ 'nx.fc.balance' | translate }}</span>
    </div>
    <div class="relative mt-2" (mouseleave)="hover.set(-1)">
      <svg class="block w-full rtl:-scale-x-100" [style.height.px]="height()" [attr.viewBox]="'0 0 ' + g().width + ' ' + H" preserveAspectRatio="none"
        role="img" [attr.aria-label]="'nx.fc.chartLabel' | translate">
        @for (t of g().grid; track $index) {
          <line x1="0" [attr.x2]="g().width" [attr.y1]="t" [attr.y2]="t" class="stroke-line" stroke-width="1" vector-effect="non-scaling-stroke" />
        }
        @if (hover() >= 0) { <rect [attr.x]="hover() * COL" [attr.width]="COL" y="0" [attr.height]="H" class="fill-tile" /> }
        @for (b of g().bars; track $index) {
          <rect [attr.x]="b.x" [attr.width]="BAR" [attr.y]="b.y" [attr.height]="b.h" [class]="b.fill" rx="2" />
        }
        <line x1="0" [attr.x2]="g().width" [attr.y1]="g().base" [attr.y2]="g().base" class="stroke-black" stroke-width="1" vector-effect="non-scaling-stroke" />
        <path [attr.d]="g().line" fill="none" class="stroke-black" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        @for (p of g().points; track $index) {
          <circle [attr.cx]="p.x" [attr.cy]="p.y" r="2.5" class="fill-black" vector-effect="non-scaling-stroke" />
        }
        @for (m of months(); track m.month; let i = $index) {
          <rect [attr.x]="i * COL" [attr.width]="COL" y="0" [attr.height]="H" fill="transparent" (mouseenter)="hover.set(i)" />
        }
      </svg>
      <div class="mt-1 flex" aria-hidden="true">
        @for (m of months(); track m.month) {
          <span class="flex-1 text-center text-[11px] text-secondary">{{ label(m.month) }}</span>
        }
      </div>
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
            <span class="num font-medium" [class.text-danger]="m.balance < 0">{{ money(m.balance) }}</span></p>
        </div>
      }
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
  protected readonly COL = COL;
  protected readonly BAR = BAR;
  protected readonly H = H;
  protected hover = signal(-1);

  protected tipLeft = computed(() => {
    const n = Math.max(1, this.months().length);
    const left = ((this.hover() + 0.5) / n) * 100;
    return Math.min(Math.max(left - 15, 0), 62);
  });

  /** Bars grow up from the zero line; the balance shares the scale, so a negative balance dips below it. */
  protected g = computed(() => {
    const ms = this.months();
    const width = Math.max(1, ms.length) * COL;
    const values = ms.flatMap(m => [m.realisticIn, m.estimatedIn, m.realisticOut, m.estimatedOut, m.balance]);
    const top = Math.max(1, ...values, this.cash());
    const bottom = Math.min(0, ...ms.map(m => m.balance), this.cash());
    const span = top - bottom || 1;
    const pad = 8;
    const y = (v: number) => pad + ((top - v) / span) * (H - 2 * pad);
    const base = y(0);
    const bars: { x: number; y: number; h: number; fill: string }[] = [];
    ms.forEach((m, i) => {
      const start = i * COL + (COL - 4 * BAR - 9) / 2;
      KEYS.forEach((k, j) => {
        const v = Math.max(0, Number(m[k.key]) || 0);
        const yy = y(v);
        bars.push({ x: start + j * (BAR + 3), y: yy, h: Math.max(v > 0 ? 1.5 : 0, base - yy), fill: GROUP_FILL[k.group] });
      });
    });
    const points = ms.map((m, i) => ({ x: i * COL + COL / 2, y: y(m.balance) }));
    const line = points.length ? `M0 ${y(this.cash())} ` + points.map(p => `L${p.x} ${p.y}`).join(' ') : '';
    const grid = [0.25, 0.5, 0.75].map(f => pad + f * (H - 2 * pad));
    return { width, bars, points, line, base, grid };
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
