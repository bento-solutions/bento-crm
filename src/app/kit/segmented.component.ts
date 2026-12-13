import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface SegOption { value: string; label: string; count?: number | null }

/**
 * Segmented control from the assumptions card: grey track, white active segment. Segments share the
 * width equally but never shrink below their label (min-w-max): when they do not fit, the track
 * scrolls sideways instead of the labels running into each other.
 */
@Component({
  selector: 'app-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div role="tablist" class="hscroll flex gap-1 rounded-[12px] p-1" [class]="onWhite() ? 'bg-surface' : 'bg-tile'">
      @for (o of options(); track o.value) {
        <button type="button" role="tab" [attr.aria-selected]="o.value === value()" (click)="value.set(o.value)"
          class="h-9 min-w-max flex-1 basis-0 whitespace-nowrap rounded-[9px] border-0 px-4 text-[13px] transition-colors"
          [class]="o.value === value() ? 'bg-white font-semibold text-black' : 'bg-transparent font-medium text-secondary'">
          {{ o.label }}@if (o.count !== undefined && o.count !== null) {<span class="ms-1.5 text-faint">{{ o.count }}</span>}
        </button>
      }
    </div>
  `,
})
export class SegmentedComponent {
  options = input.required<SegOption[]>();
  value = model<string>('');
  onWhite = input(false);
}
