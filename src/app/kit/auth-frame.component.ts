import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BrandMarkComponent } from './brand-mark.component';
import { HeroComponent } from './hero.component';

/** Frame of the signed-out pages: the mark where the top bar has it, the header pattern, then one form card. */
@Component({
  selector: 'app-auth-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrandMarkComponent, HeroComponent],
  host: { class: 'block' },
  template: `
    <div class="mx-auto flex min-h-dvh max-w-[1720px] flex-col px-4 pb-10 min-[1024px]:px-[22px]">
      <header class="flex items-center gap-2.5 py-4 min-[1024px]:py-[26px]">
        <app-brand-mark [size]="38" />
        <span class="text-[20px] font-semibold tracking-tight">Bento</span>
      </header>
      <app-hero [label]="label()" [figure]="parts().figure" [trailing]="parts().trailing" [compact]="true" />
      <div class="mt-6 w-full max-w-[520px]"><ng-content /></div>
    </div>
  `,
})
export class AuthFrameComponent {
  label = input.required<string>();
  title = input.required<string>();
  /** The last word of the title is the grey trailing part, as in "Cash ratio 4.2x". */
  parts = computed(() => {
    const t = this.title().trim();
    const i = t.lastIndexOf(' ');
    return i < 0 ? { figure: t, trailing: '' } : { figure: t.slice(0, i), trailing: t.slice(i) };
  });
}
