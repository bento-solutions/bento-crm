import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { CASH_IN, CASH_OUT, CashSource, CashWeek, Coverage } from '../../services/domains/cash-plan.service';
import { compactMoney, formatMoney, shortDate } from '../../shared/bank.util';

/** Fill of each source in the stacked bars: greens in, reds and greys out. Tokens only. */
export const SOURCE_FILL: Record<CashSource, string> = {
  RECEIVABLE: 'fill-conf-high', RECURRING_INVOICE: 'fill-primary-soft', PIPELINE: 'fill-primary',
  PAYABLE: 'fill-neg', FIXED_CHARGE: 'fill-dark-2', RECURRING_COST: 'fill-bar-dark', PURCHASE_ORDER: 'fill-bar',
  VAT: 'fill-conf-mid', TAX: 'fill-neg-bg', PAYROLL: 'fill-alert',
};
export const SOURCE_BG: Record<CashSource, string> = {
  RECEIVABLE: 'bg-conf-high', RECURRING_INVOICE: 'bg-primary-soft', PIPELINE: 'bg-primary',
  PAYABLE: 'bg-neg', FIXED_CHARGE: 'bg-dark-2', RECURRING_COST: 'bg-bar-dark', PURCHASE_ORDER: 'bg-bar',
  VAT: 'bg-conf-mid', TAX: 'bg-neg-bg', PAYROLL: 'bg-alert',
};
export const COVER_STROKE: Record<Coverage, string> = { RED: 'stroke-cover-short', BLUE: 'stroke-cover-tight', GREEN: 'stroke-cover-ok' };
export const COVER_BG: Record<Coverage, string> = { RED: 'bg-cover-short', BLUE: 'bg-cover-tight', GREEN: 'bg-cover-ok' };
export const COVER_CHIP: Record<Coverage, string> = {
  RED: 'bg-cover-short-bg text-cover-short', BLUE: 'bg-cover-tight-bg text-cover-tight', GREEN: 'bg-cover-ok-bg text-cover-ok',
};

const W = 10;       // width of a week in the view box
const TOP_H = 220;  // balance panel
const BOT_H = 130;  // in/out panel

/**
 * Cash plan chart (new front end): on top, the cash at the end of each week as a step line coloured
 * by coverage over the ±band area and the zero line; below, money in stacked up and money out
 * stacked down, by source. One hover column shows the week's detail.
 */
@Component({
  selector: 'app-cash-plan-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'block' },
  template: `
    <div class="hscroll">
      <div class="flex min-w-[560px] gap-3">
        <div class="num flex w-14 flex-none flex-col text-end text-[10px] text-faint" aria-hidden="true">
          <ul class="m-0 mt-[calc(var(--text-th--line-height)*11px+4px)] flex list-none flex-col justify-between p-0" [style.height.px]="TOP_H">
            @for (t of g().ticks; track $index) { <li>{{ t }}</li> }
          </ul>
          <ul class="m-0 mt-[calc(1rem+var(--text-th--line-height)*11px+4px)] flex list-none flex-col justify-between p-0" [style.height.px]="BOT_H">
            <li>+{{ g().flowTick }}</li><li>0</li><li>−{{ g().flowTick }}</li>
          </ul>
        </div>
        <div class="relative min-w-0 flex-1" (mouseleave)="hover.set(-1)">
          <div class="text-[11px] text-secondary">{{ 'nx.cp.chart.balance' | translate }}</div>
          <svg class="mt-1 block w-full rtl:-scale-x-100" [style.height.px]="TOP_H" [attr.viewBox]="'0 0 ' + g().width + ' ' + TOP_H" preserveAspectRatio="none"
            role="img" [attr.aria-label]="ariaLabel()">
            <rect x="0" [attr.width]="g().width" [attr.y]="g().bandTop" [attr.height]="g().bandHeight" class="fill-cover-tight-bg" />
            <line x1="0" [attr.x2]="g().width" [attr.y1]="g().zero" [attr.y2]="g().zero" class="stroke-black" stroke-width="1" vector-effect="non-scaling-stroke" />
            @if (hover() >= 0) {
              <rect [attr.x]="hover() * W" [attr.width]="W" y="0" [attr.height]="TOP_H" class="fill-tile" />
            }
            <path [attr.d]="g().risers" fill="none" class="stroke-bar" stroke-width="1" vector-effect="non-scaling-stroke" />
            @for (s of g().steps; track $index) {
              <line [attr.x1]="s.x1" [attr.x2]="s.x2" [attr.y1]="s.y" [attr.y2]="s.y" [class]="s.stroke" stroke-width="2.5" vector-effect="non-scaling-stroke" />
            }
          </svg>
          <div class="mt-4 text-[11px] text-secondary">{{ 'nx.cp.chart.flows' | translate }}</div>
          <svg class="mt-1 block w-full rtl:-scale-x-100" [style.height.px]="BOT_H" [attr.viewBox]="'0 0 ' + g().width + ' ' + BOT_H" preserveAspectRatio="none" aria-hidden="true">
            @if (hover() >= 0) {
              <rect [attr.x]="hover() * W" [attr.width]="W" y="0" [attr.height]="BOT_H" class="fill-tile" />
            }
            @for (b of g().bars; track $index) {
              <rect [attr.x]="b.x" width="7" [attr.y]="b.y" [attr.height]="b.h" [class]="b.fill" />
            }
            <line x1="0" [attr.x2]="g().width" [attr.y1]="BOT_H / 2" [attr.y2]="BOT_H / 2" class="stroke-black" stroke-width="1" vector-effect="non-scaling-stroke" />
          </svg>
          <!-- Coverage strip -->
          <div class="mt-2 flex h-2 gap-px overflow-hidden rounded-full" aria-hidden="true">
            @for (w of weeks(); track w.weekStart) { <span class="flex-1" [class]="coverBg[w.status]"></span> }
          </div>
          <!-- Month labels -->
          <div class="relative mt-1.5 h-4" aria-hidden="true">
            @for (m of g().months; track m.left) {
              <span class="num absolute whitespace-nowrap text-[10px] text-faint" [style.inset-inline-start.%]="m.left">{{ m.label }}</span>
            }
          </div>
          <!-- Hover columns over both panels -->
          <div class="absolute inset-x-0 top-0 flex" [style.height.px]="TOP_H + BOT_H + 60">
            @for (w of weeks(); track w.weekStart; let i = $index) {
              <div class="flex-1" (mouseenter)="hover.set(i)"></div>
            }
          </div>
          @if (tip(); as t) {
            <div class="tile-white pointer-events-none absolute top-6 z-10 grid w-64 gap-1 px-3.5 py-3 text-[12px] shadow-pop"
              [style.inset-inline-start.%]="t.left" [class]="t.flip ? '-translate-x-full rtl:translate-x-full' : ''">
              <div class="flex items-center justify-between gap-2">
                <span class="font-medium">{{ 'nx.cp.tip.week' | translate: { date: t.date } }}</span>
                <span class="chip h-[18px] px-1.5 text-[10px]" [class]="coverChip[t.week.status]">{{ ('nx.cp.status.' + t.week.status) | translate }}</span>
              </div>
              @for (r of t.rows; track r.source) {
                <div class="flex items-center justify-between gap-2">
                  <span class="flex min-w-0 items-center gap-1.5 text-secondary"><span class="size-2 flex-none rounded-[2px]" [class]="sourceBg[r.source]"></span>
                    <span class="truncate">{{ ('nx.cp.src.' + r.source) | translate }}</span></span>
                  <span class="num whitespace-nowrap" [class]="r.amount < 0 ? 'text-danger' : 'text-conf-high'">{{ money(r.amount) }}</span>
                </div>
              } @empty {
                <div class="text-secondary">{{ 'nx.cp.tip.none' | translate }}</div>
              }
              <div class="flex justify-between gap-2 border-t border-line pt-1">
                <span>{{ 'nx.cp.tip.balance' | translate }}</span>
                <span class="num font-semibold" [class]="t.week.balance < 0 ? 'text-cover-short' : ''">{{ money(t.week.balance) }}</span>
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class CashPlanChartComponent {
  private i18n = inject(TranslationService);

  weeks = input<CashWeek[]>([]);
  band = input(1000);
  ariaLabel = input('');

  protected readonly W = W;
  protected readonly TOP_H = TOP_H;
  protected readonly BOT_H = BOT_H;
  protected readonly coverBg = COVER_BG;
  protected readonly coverChip = COVER_CHIP;
  protected readonly sourceBg = SOURCE_BG;
  protected hover = signal(-1);

  protected g = computed(() => {
    const weeks = this.weeks();
    const band = Math.abs(this.band());
    const n = Math.max(1, weeks.length);
    const balances = weeks.map(w => w.balance);
    let min = Math.min(0, -band, ...balances), max = Math.max(0, band, ...balances);
    const pad = (max - min || 1) * 0.08;
    min -= pad; max += pad;
    const y = (v: number) => TOP_H - TOP_H * ((v - min) / (max - min));

    const stroke: Record<Coverage, string> = COVER_STROKE;
    const steps = weeks.map((w, i) => ({ x1: i * W, x2: (i + 1) * W, y: y(w.balance), stroke: stroke[w.status] }));
    let risers = '';
    for (let i = 1; i < weeks.length; i++) risers += `M ${i * W} ${y(weeks[i - 1].balance).toFixed(2)} V ${y(weeks[i].balance).toFixed(2)} `;

    const flowMax = Math.max(1, ...weeks.flatMap(w => [w.totalIn, w.totalOut]));
    const half = BOT_H / 2;
    const scale = (v: number) => (v / flowMax) * (half - 2);
    const bars: { x: number; y: number; h: number; fill: string }[] = [];
    weeks.forEach((w, i) => {
      let up = half, down = half;
      for (const s of CASH_IN) {
        const h = scale(w.inflow[s] ?? 0);
        if (h > 0) { up -= h; bars.push({ x: i * W + 1.5, y: up, h, fill: SOURCE_FILL[s] }); }
      }
      for (const s of CASH_OUT) {
        const h = scale(w.outflow[s] ?? 0);
        if (h > 0) { bars.push({ x: i * W + 1.5, y: down, h, fill: SOURCE_FILL[s] }); down += h; }
      }
    });

    const ticks = Array.from({ length: 5 }, (_, i) => compactMoney(max - (i * (max - min)) / 4));
    const lang = this.i18n.currentLang();
    const months: { left: number; label: string }[] = [];
    let last = '';
    weeks.forEach((w, i) => {
      const ym = w.weekStart.slice(0, 7);
      if (ym === last) return;
      last = ym;
      if (i === 0 && weeks.length > 1 && weeks[1].weekStart.slice(0, 7) !== ym) return;
      const [yy, mm] = ym.split('-').map(Number);
      const label = new Date(yy, mm - 1, 1).toLocaleDateString(lang, { month: 'short' });
      // Skip a label that would sit on top of the previous one.
      if (months.length && (i / n) * 100 - months[months.length - 1].left < 5) return;
      months.push({ left: (i / n) * 100, label });
    });

    return {
      width: n * W, steps, risers, bars, ticks, months, flowTick: compactMoney(flowMax),
      zero: y(0), bandTop: y(band), bandHeight: Math.max(0, y(-band) - y(band)),
    };
  });

  protected tip = computed(() => {
    const i = this.hover();
    const w = this.weeks()[i];
    if (!w) return null;
    const n = this.weeks().length;
    const rows = [
      ...CASH_IN.filter(s => w.inflow[s]).map(s => ({ source: s, amount: w.inflow[s] ?? 0 })),
      ...CASH_OUT.filter(s => w.outflow[s]).map(s => ({ source: s, amount: -(w.outflow[s] ?? 0) })),
    ];
    const flip = i > n / 2;
    return { week: w, rows, date: shortDate(w.weekStart), flip, left: ((flip ? i : i + 1) / n) * 100 };
  });

  protected money(v: number): string { return formatMoney(v); }
}
