import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Line ribbon of the trend card: thin vertical bars around the series, edge dots, a marker with a mint tag. */
@Component({
  selector: 'app-ribbon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="relative h-[150px]" role="img" [attr.aria-label]="ariaLabel()">
      <svg viewBox="0 0 600 150" preserveAspectRatio="none" class="absolute inset-0 size-full rtl:-scale-x-100">
        @for (b of geo().bars; track $index) {
          <line [attr.x1]="b.x" [attr.x2]="b.x" [attr.y1]="b.y1" [attr.y2]="b.y2" stroke="var(--color-bar)" stroke-width="2.2" vector-effect="non-scaling-stroke" />
        }
        @if (geo().mark; as m) {
          <line [attr.x1]="m.x" [attr.x2]="m.x" [attr.y1]="m.y1 - 12" [attr.y2]="m.y2 + 12" stroke="var(--color-black)" stroke-width="1" vector-effect="non-scaling-stroke" />
        }
      </svg>
      @for (d of geo().dots; track $index) {
        <span class="absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black rtl:translate-x-1/2" [style.inset-inline-start.%]="d.x / 6" [style.top.%]="d.y / 1.5"></span>
      }
      @if (geo().mark; as m) {
        @if (tag()) {
          <span class="chip chip-pos num absolute h-7 -translate-x-1/2 -translate-y-1/2 px-3.5 text-[12px] rtl:translate-x-1/2" [style.inset-inline-start.%]="m.x / 6" [style.top.%]="(m.y1 + m.y2) / 3">{{ tag() }}</span>
        }
      }
    </div>
  `,
})
export class RibbonComponent {
  series = input<number[]>([]);
  tag = input('');
  ariaLabel = input('');

  geo = computed(() => {
    const src = this.series();
    if (src.length < 2) return { bars: [], dots: [], mark: null as null | { x: number; y1: number; y2: number } };
    // Resample to a fixed number of bars so the ribbon keeps the reference density.
    const N = 84;
    const s = Array.from({ length: N }, (_, i) => {
      const f = i / (N - 1) * (src.length - 1);
      const a = Math.floor(f), b = Math.min(src.length - 1, a + 1);
      return src[a] + (src[b] - src[a]) * (f - a);
    });
    const min = Math.min(...s), max = Math.max(...s);
    const span = max - min || 1;
    const y = (v: number) => 112 - 74 * ((v - min) / span);
    const bars = s.map((v, i) => {
      // The band widens along the series, like the reference ribbon.
      const half = 7 + 21 * (i / (N - 1));
      const c = y(v);
      return { x: 6 + i * (588 / (N - 1)), y1: c - half, y2: c + half };
    });
    const dots: { x: number; y: number }[] = [];
    for (let i = 8; i < N; i += 17) { dots.push({ x: bars[i].x, y: bars[i].y1 - 5 }); dots.push({ x: bars[Math.min(N - 1, i + 8)].x, y: bars[Math.min(N - 1, i + 8)].y2 + 5 }); }
    const mi = Math.round(N * 0.66);
    const mark = { x: bars[mi].x, y1: bars[mi].y1, y2: bars[mi].y2 };
    dots.push({ x: mark.x, y: mark.y1 - 12 }, { x: mark.x, y: mark.y2 + 12 });
    return { bars, dots, mark };
  });
}
