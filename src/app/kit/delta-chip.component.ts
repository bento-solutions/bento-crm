import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Small pill with an arrow and a value. `good` picks mint or pale red; null is neutral. */
@Component({
  selector: 'app-delta-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'chip num', '[class]': 'tone()' },
  template: `@if (direction() !== 'flat') {<span aria-hidden="true">{{ direction() === 'up' ? '↑' : '↓' }}</span>}<span>{{ text() }}</span>`,
})
export class DeltaChipComponent {
  text = input.required<string>();
  direction = input<'up' | 'down' | 'flat'>('flat');
  good = input<boolean | null>(null);
  tone = computed(() => this.good() === null ? 'chip-neutral' : this.good() ? 'chip-pos' : 'chip-neg');
}
