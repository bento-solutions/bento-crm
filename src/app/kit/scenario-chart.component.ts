import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ChartDay { date: string; base: number; scenario: number }

/**
 * Chart of the scenario planner (screenshot 5): thin bars for the scenario's daily balance, darker
 * while it is under the floor, a black line for the base case, a grey line for the scenario, and a
 * floating tag at the marked day.
 */
@Component({
  selector: 'app-scenario-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex gap-3" role="img" [attr.aria-label]="ariaLabel()">
      <ul class="num m-0 flex h-[230px] list-none flex-col justify-between p-0 text-end text-[10px] text-faint" aria-hidden="true">
        @for (t of g().ticks; track $index) { <li>{{ t }}</li> }
      </ul>
      <div class="min-w-0 flex-1">
        <div class="relative h-[230px]">
          <svg viewBox="0 0 1000 230" preserveAspectRatio="none" class="absolute inset-0 size-full rtl:-scale-x-100">
            @for (b of g().bars; track $index) {
              <line [attr.x1]="b.x" [attr.x2]="b.x" y1="230" [attr.y2]="b.y" [attr.stroke]="b.dark ? 'var(--color-bar-dark)' : 'var(--color-bar-pale)'" stroke-width="2.4" vector-effect="non-scaling-stroke" />
            }
            <path [attr.d]="g().scenLine" fill="none" stroke="var(--color-bar)" stroke-width="1.4" vector-effect="non-scaling-stroke" />
            <path [attr.d]="g().baseLine" fill="none" stroke="var(--color-black)" stroke-width="1.4" vector-effect="non-scaling-stroke" />
          </svg>
          @if (g().mark; as m) {
            <div class="tile-white absolute -translate-x-1/2 px-3.5 py-2.5 rtl:translate-x-1/2" [style.inset-inline-start.%]="m.left" [style.top.px]="m.top">
              <p class="whitespace-nowrap text-[13px] font-medium">{{ markTitle() }}</p>
              <span class="chip chip-pos mt-1.5 h-[16px] px-1.5 text-[9px]">{{ markChip() }}</span>
            </div>
          }
        </div>
        <ul class="num m-0 mt-2 flex list-none justify-between p-0 text-[10px] text-faint" aria-hidden="true">
          @for (l of xLabels(); track $index) { <li>{{ l }}</li> }
        </ul>
      </div>
    </div>
  `,
})
export class ScenarioChartComponent {
  days = input<ChartDay[]>([]);
  /** Index of the day the tag points at, or -1. */
  markIndex = input(-1);
  /** Indexes from which the bars are dark (scenario under the floor). */
  darkFrom = input(-1);
  darkTo = input(-1);
  markTitle = input('');
  markChip = input('');
  xLabels = input<string[]>([]);
  tickFormat = input<(v: number) => string>(v => String(Math.round(v)));
  ariaLabel = input('');

  g = computed(() => {
    const d = this.days();
    if (d.length < 2) return { bars: [], baseLine: '', scenLine: '', ticks: [] as string[], mark: null as null | { left: number; top: number } };
    const all = d.flatMap(p => [p.base, p.scenario]);
    let min = Math.min(...all), max = Math.max(...all);
    const pad = (max - min || Math.abs(max) || 1) * 0.18;
    min -= pad * 1.6; max += pad;
    const y = (v: number) => 230 - 230 * ((v - min) / (max - min));
    const n = d.length;
    const x = (i: number) => 4 + i * (992 / (n - 1));
    // At most ~120 bars, so long ranges keep the thin-bar look.
    const step = Math.max(1, Math.ceil(n / 120));
    const bars = [];
    for (let i = 0; i < n; i += step) bars.push({ x: x(i), y: y(d[i].scenario), dark: this.darkFrom() >= 0 && i >= this.darkFrom() && i <= this.darkTo() });
    const smooth = (pick: (p: ChartDay) => number) => {
      const w = Math.max(1, Math.round(n / 26));
      let path = '';
      for (let i = 0; i < n; i += Math.max(1, Math.floor(step / 2) || 1)) {
        let s = 0, c = 0;
        for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { s += pick(d[k]); c++; }
        path += `${path ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(s / c).toFixed(1)} `;
      }
      return path;
    };
    const ticks = Array.from({ length: 5 }, (_, i) => this.tickFormat()(max - (i * (max - min)) / 4));
    const mi = this.markIndex();
    const mark = mi >= 0 && mi < n ? { left: Math.min(88, Math.max(12, x(mi) / 10)), top: Math.max(4, Math.min(150, y(Math.max(d[mi].base, d[mi].scenario)) - 78)) } : null;
    return { bars, baseLine: smooth(p => p.base), scenLine: smooth(p => p.scenario), ticks, mark };
  });
}
