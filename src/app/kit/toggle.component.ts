import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Switch from the scenario planner's assumption tiles. */
@Component({
  selector: 'app-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" role="switch" [attr.aria-checked]="checked()" [attr.aria-label]="label()" [disabled]="disabled()"
      (click)="checked.set(!checked())"
      class="relative inline-flex h-[22px] w-[40px] shrink-0 items-center rounded-full border-0 p-0 transition-colors"
      [class]="checked() ? 'bg-primary' : 'bg-toggle-off'">
      <span class="absolute top-[3px] size-4 rounded-full bg-white transition-[inset-inline-start] duration-150"
        [style.inset-inline-start.px]="checked() ? 21 : 3"></span>
    </button>
  `,
})
export class ToggleComponent {
  checked = model(false);
  label = input('');
  disabled = input(false);
}
