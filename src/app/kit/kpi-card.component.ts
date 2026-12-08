import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DeltaChipComponent } from './delta-chip.component';

export interface KpiDelta { text: string; direction: 'up' | 'down' | 'flat'; good: boolean | null }

/** KPI card: number, corner delta chip, small label. `selected` turns it black (screenshot 5). */
@Component({
  selector: 'app-kpi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DeltaChipComponent],
  host: { class: 'block min-w-0' },
  template: `
    <button type="button" (click)="pick.emit()" [attr.aria-pressed]="selectable() ? selected() : null" [disabled]="!selectable() && !clickable()"
      class="flex w-full flex-col justify-between border-0 text-start disabled:cursor-default disabled:opacity-100"
      [class]="(selected() ? 'card-dark' : 'card') + (tall() ? ' h-[108px] px-5 py-4' : ' h-[78px] px-5 py-3.5')">
      <span class="flex w-full items-start justify-between gap-2">
        @if (loading()) {
          <span class="skeleton h-7 w-20"></span>
        } @else {
          <span class="num truncate text-kpi font-medium">{{ value() }}</span>
        }
        @if (delta(); as d) { <app-delta-chip [text]="d.text" [direction]="d.direction" [good]="d.good" /> }
      </span>
      <span class="truncate text-[12px]" [class]="selected() ? 'text-faint' : 'text-secondary'">{{ label() }}</span>
    </button>
  `,
})
export class KpiCardComponent {
  value = input.required<string>();
  label = input.required<string>();
  delta = input<KpiDelta | null>(null);
  selected = input(false);
  selectable = input(false);
  clickable = input(false);
  tall = input(false);
  loading = input(false);
  pick = output<void>();
}
