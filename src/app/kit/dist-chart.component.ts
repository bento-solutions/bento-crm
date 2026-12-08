import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface DistItem { score: number; weight: number }
export interface DistBand { key: string; label: string; from: number; to: number }

interface Bar { h: number; tone: string }
interface Tag { pct: number; label: string; left: number; bottom: number; lead: boolean }

/** Distribution chart of screenshot 1: thin bars, floating band tags, pill axis from 0 to 100. */
@Component({
  selector: 'app-dist-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="relative h-[190px]" role="img" [attr.aria-label]="ariaLabel()">
      <div class="absolute inset-x-0 bottom-0 flex h-[130px] items-end justify-between gap-px">
        @for (b of bars(); track $index) {
          <span class="w-[3px] min-w-[1px] flex-none rounded-t-[1px]" [class]="b.tone" [style.height.%]="b.h"></span>
        }
        @if (!bars().length) {
          @for (i of placeholder; track i) { <span class="w-[3px] flex-none rounded-t-[1px] bg-tile" [style.height.%]="18 + (i * 37 % 40)"></span> }
        }
      </div>
      @for (t of tags(); track t.label) {
        <div class="absolute -translate-x-1/2 rounded-[10px] bg-surface/85 px-2.5 py-1.5 text-center backdrop-blur-[2px] rtl:translate-x-1/2"
          [style.inset-inline-start.%]="t.left" [style.bottom.px]="t.bottom">
          <p class="num text-[19px] font-medium leading-none">{{ t.pct }}%</p>
          <p class="mt-1 text-[11px] leading-none text-secondary">{{ t.label }}</p>
          @if (t.lead) { <span class="absolute start-1/2 top-full h-[22px] w-px bg-primary-soft"></span> }
        </div>
      }
    </div>
    <div class="mt-3 flex items-center justify-between" aria-hidden="true">
      @for (a of axis(); track a.v) {
        <span class="chip num h-[18px] min-w-[30px] justify-center px-2 text-[10px] font-medium" [class]="a.tone">{{ a.v }}</span>
      }
    </div>
  `,
})
export class DistChartComponent {
  items = input<DistItem[]>([]);
  bands = input.required<DistBand[]>();
  ariaLabel = input('');
  placeholder = Array.from({ length: 96 }, (_, i) => i);

  private sorted = computed(() => [...this.items()].sort((a, b) => a.score - b.score).slice(-110));
  private bandOf(score: number): number {
    const bs = this.bands();
    const i = bs.findIndex(b => score >= b.from && score < b.to);
    return i < 0 ? bs.length - 1 : i;
  }
  private tone(band: number): string {
    const n = this.bands().length;
    if (band >= n - 2) return 'bg-primary-soft';
    if (band === n - 3) return 'bg-bar-dark';
    return 'bg-bar';
  }

  bars = computed<Bar[]>(() => {
    const s = this.sorted();
    const max = Math.max(1, ...s.map(i => i.weight));
    // Square-root scale: one very large balance must not flatten every other bar.
    return s.map(i => ({ h: 14 + 86 * Math.sqrt(Math.max(0, i.weight) / max), tone: this.tone(this.bandOf(i.score)) }));
  });

  tags = computed<Tag[]>(() => {
    const s = this.sorted();
    const n = s.length;
    if (!n) return [];
    const bars = this.bars();
    const out: Tag[] = [];
    let best = -1, bestCount = 0;
    this.bands().forEach((band, bi) => {
      const idx = s.map((it, i) => this.bandOf(it.score) === bi ? i : -1).filter(i => i >= 0);
      if (!idx.length) return;
      if (idx.length >= bestCount && bi >= this.bands().length - 2) { best = out.length; bestCount = idx.length; }
      const mid = (idx[0] + idx[idx.length - 1]) / 2;
      const peak = Math.max(...idx.map(i => bars[i].h));
      out.push({ pct: Math.round(idx.length / n * 100), label: band.label, left: Math.min(94, Math.max(6, (mid + 0.5) / n * 100)), bottom: Math.min(134, peak * 1.3 + 6), lead: false });
    });
    if (best >= 0) { out[best].lead = true; out[best].bottom = Math.min(140, out[best].bottom + 22); }
    return out;
  });

  axis = computed(() => {
    const n = this.bands().length;
    return Array.from({ length: 11 }, (_, i) => i * 10).map(v => {
      const b = this.bandOf(Math.min(v, 99.9));
      return { v, tone: b >= n - 2 ? 'chip-pos' : b === n - 3 ? 'chip-white' : 'chip-axis' };
    });
  });
}
