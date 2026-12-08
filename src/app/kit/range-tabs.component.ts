import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Text tabs with an underline on the active one (1m 3m 6m 1y All). */
@Component({
  selector: 'app-range-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex gap-3', role: 'tablist' },
  template: `
    @for (o of options(); track o) {
      <button type="button" role="tab" [attr.aria-selected]="o === value()" (click)="value.set(o)"
        class="border-0 border-b bg-transparent px-0.5 pb-0.5 text-[12px]"
        [class]="o === value() ? 'border-black font-semibold text-black' : 'border-transparent font-medium text-faint'">{{ o }}</button>
    }
  `,
})
export class RangeTabsComponent {
  options = input.required<string[]>();
  value = model<string>('');
}
