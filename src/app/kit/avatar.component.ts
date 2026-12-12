import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Initials avatar in token neutrals (users have no photo; the API colour is not used); a company's logo when it has one. */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-grid place-items-center shrink-0 font-semibold select-none',
    '[class]': 'src() ? "overflow-hidden" : toneClass()',
    '[style.width.px]': 'size()', '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.36',
    '[style.border-radius]': 'square() ? "10px" : "999px"',
    '[attr.title]': 'name() || null',
  },
  template: `@if (src(); as s) { <img [src]="s" alt="" class="block size-full object-contain" /> } @else { {{ initials() }} }`,
})
export class AvatarComponent {
  name = input('');
  text = input('');
  size = input(34);
  square = input(false);
  tone = input<'dark' | 'light' | 'grey'>('grey');
  /** A logo to show instead of the initials. */
  src = input<string | null | undefined>(null);

  initials = computed(() => {
    if (this.text()) return this.text();
    const parts = this.name().trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
  });
  toneClass = computed(() => this.tone() === 'dark' ? 'bg-black text-white' : this.tone() === 'light' ? 'bg-white text-black' : 'bg-bar text-black');
}
