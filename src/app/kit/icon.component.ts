import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** One icon from the Material Symbols font, light weight. Decorative unless a label is given. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'msym',
    '[style.font-size.px]': 'size()',
    '[style.font-variation-settings]': 'fill() ? "\'FILL\' 1" : null',
    '[attr.aria-hidden]': 'label() ? null : "true"',
    '[attr.aria-label]': 'label() || null',
    '[attr.role]': 'label() ? "img" : null',
  },
  template: `{{ name() }}`,
})
export class IconComponent {
  name = input.required<string>();
  size = input(20);
  fill = input(false);
  label = input<string>('');
}
