import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface LineSeries { name: string; values: number[] }

/** Stroke per series, in order; all from the tokens. */
const STROKES = ['var(--color-black)', 'var(--color-conf-high)', 'var(--color-bar-dark)', 'var(--color-conf-mid)', 'var(--color-neg)', 'var(--color-secondary)'];

/** Several lines over the same months (sales forecast per salesperson), with a legend. Drawn in SVG, no chart library. */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex gap-3" role="img" [attr.aria-label]="ariaLabel()">
      <div class="num flex h-[220px] flex-none flex-col justify-between text-end text-[11px] text-faint" aria-hidden="true">
        @for (t of ticks(); track $index) { <span>{{ t }}</span> }
      </div>
      <div class="min-w-0 flex-1">
        <svg viewBox="0 0 600 220" preserveAspectRatio="none" class="block h-[220px] w-full overflow-visible rtl:-scale-x-100" aria-hidden="true">
          @for (y of grid; track y) {
            <line x1="0" x2="600" [attr.y1]="y" [attr.y2]="y" stroke="var(--color-line)" stroke-width="1" vector-effect="non-scaling-stroke" />
          }
          @for (l of lines(); track l.name) {
            <path [attr.d]="l.area" [attr.fill]="l.color" fill-opacity="0.06" />
            <path [attr.d]="l.path" fill="none" [attr.stroke]="l.color" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          }
        </svg>
        <div class="num mt-2 flex justify-between gap-2 text-[11px] text-faint" aria-hidden="true">
          @for (l of labels(); track $index) { <span class="truncate">{{ l }}</span> }
        </div>
      </div>
    </div>
    <ul class="m-0 mt-3 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[12px]">
      @for (l of lines(); track l.name) {
        <li class="flex items-center gap-1.5"><span class="size-2 rounded-full" [style.background]="l.color"></span>{{ l.name }}<span class="num text-secondary">{{ format()(l.total) }}</span></li>
      }
    </ul>
  `,
})
export class LineChartComponent {
  labels = input.required<string[]>();
  series = input.required<LineSeries[]>();
  format = input<(v: number) => string>(v => String(v));
  ariaLabel = input('');

  protected readonly grid = [0.5, 55, 110, 165, 219.5];

  private max = computed(() => Math.max(1, ...this.series().flatMap(s => s.values)));

  /** Five labels from the maximum down to zero, matching the grid lines. */
  protected ticks = computed(() => [1, 0.75, 0.5, 0.25, 0].map(f => this.format()(Math.round(this.max() * f))));

  protected lines = computed(() => {
    const n = this.labels().length, max = this.max();
    const x = (i: number) => (n > 1 ? (i * 600) / (n - 1) : 300);
    const y = (v: number) => 216 - (v / max) * 212;
    return this.series().map((s, idx) => {
      const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      // A single month has no line to draw: a short flat stroke marks its level.
      const path = pts.length > 1 ? 'M' + pts.join(' L') : `M270,${y(s.values[0] ?? 0).toFixed(1)} L330,${y(s.values[0] ?? 0).toFixed(1)}`;
      return {
        name: s.name, color: STROKES[idx % STROKES.length], path,
        area: pts.length > 1 ? `${path} L600,220 L0,220 Z` : '',
        total: s.values.reduce((a, b) => a + b, 0),
      };
    });
  });
}
