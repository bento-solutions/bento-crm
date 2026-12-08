import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Mint sparkline with an end dot (dark mini widget, screenshot 4). */
@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <svg viewBox="0 0 200 44" preserveAspectRatio="none" class="block h-11 w-full overflow-visible rtl:-scale-x-100" aria-hidden="true">
      @if (path()) {
        <path [attr.d]="path()" fill="none" stroke="var(--color-primary)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        <circle [attr.cx]="end().x" [attr.cy]="end().y" r="3.5" fill="var(--color-primary)" />
      }
    </svg>
  `,
})
export class SparklineComponent {
  series = input<number[]>([]);
  private pts = computed(() => {
    const s = this.series();
    if (s.length < 2) return [];
    const min = Math.min(...s), span = (Math.max(...s) - min) || 1;
    return s.map((v, i) => ({ x: 4 + i * (190 / (s.length - 1)), y: 38 - 30 * ((v - min) / span) }));
  });
  path = computed(() => {
    const p = this.pts();
    if (!p.length) return '';
    let d = `M ${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
    for (let i = 1; i < p.length; i++) {
      const mx = (p[i - 1].x + p[i].x) / 2;
      d += ` C ${mx.toFixed(1)} ${p[i - 1].y.toFixed(1)} ${mx.toFixed(1)} ${p[i].y.toFixed(1)} ${p[i].x.toFixed(1)} ${p[i].y.toFixed(1)}`;
    }
    return d;
  });
  end = computed(() => this.pts()[this.pts().length - 1] ?? { x: 0, y: 0 });
}
