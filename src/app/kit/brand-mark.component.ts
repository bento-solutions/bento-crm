import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Bento's mark (a lunch box seen from above), drawn solid like the reference monogram. */
@Component({
  selector: 'app-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0 text-black', '[style.width.px]': 'size()', '[style.height.px]': 'size()', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24" class="size-full" fill="currentColor">
      <rect x="2" y="2" width="8.5" height="20" rx="2.4" />
      <rect x="12.5" y="2" width="9.5" height="9" rx="2.4" />
      <rect x="12.5" y="13" width="9.5" height="9" rx="2.4" />
    </svg>
  `,
})
export class BrandMarkComponent {
  size = input(30);
}
