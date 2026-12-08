import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { HeroComponent } from '../kit/hero.component';
import { IconComponent } from '../kit/icon.component';
import { PortalLanguageComponent } from './portal-language.component';
import { heroParts } from './portal-ui';

/** The frame the portal's sign-in, invitation and password pages share: mark, language, header, one form card. */
@Component({
  selector: 'app-portal-auth-frame',
  imports: [TranslatePipe, HeroComponent, IconComponent, PortalLanguageComponent],
  host: { class: 'block' },
  template: `
    <div class="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pb-10 min-[640px]:justify-center">
      <header class="flex items-center justify-between gap-3 py-4">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="grid size-[38px] flex-none place-items-center rounded-[10px] bg-black text-white"><app-icon name="lock" [size]="20" /></span>
          <span class="truncate text-[17px] font-semibold tracking-tight">{{ 'portal.title' | translate }}</span>
        </div>
        <app-portal-language />
      </header>
      <app-hero class="mt-2" [label]="subheading()" [figure]="parts().figure" [trailing]="parts().trailing" [compact]="true" />
      <div class="card mt-6 grid gap-4 p-6">
        <ng-content />
      </div>
    </div>
  `,
})
export class PortalAuthFrameComponent {
  heading = input.required<string>();
  subheading = input<string>('');

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected parts = computed(() => heroParts(this.heading()));
}
