import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Semicircle gauge of the dark card: grey track from the start, mint arc for the value at the end. */
@Component({
  selector: 'app-gauge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <svg viewBox="0 0 200 104" class="block w-full rtl:-scale-x-100" role="img" [attr.aria-label]="ariaLabel()">
      <path [attr.d]="arc(0, 1 - v())" fill="none" stroke="var(--color-toggle-off)" stroke-width="5" stroke-linecap="round" />
      <path [attr.d]="arc(1 - v() + gap(), 1)" fill="none" stroke="var(--color-primary)" stroke-width="5" stroke-linecap="round" />
    </svg>
  `,
})
export class GaugeComponent {
  value = input(0);
  ariaLabel = input('');
  v = computed(() => Math.min(0.97, Math.max(0.03, this.value())));
  gap = computed(() => 0.035);

  /** Arc along a half circle, from fraction a to b (0 = start, 1 = end). */
  arc(a: number, b: number): string {
    if (b <= a) return '';
    const p = (f: number) => {
      const ang = Math.PI * (1 - f);
      return `${(100 + 92 * Math.cos(ang)).toFixed(2)} ${(98 - 92 * Math.sin(ang)).toFixed(2)}`;
    };
    return `M ${p(a)} A 92 92 0 0 1 ${p(b)}`;
  }
}
