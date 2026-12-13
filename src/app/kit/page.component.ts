import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TabsService } from '../tabs.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { HeroComponent } from './hero.component';

/**
 * Frame of every page: hero block, the sub-tab pill row of the current tab, then the content.
 * With `split`, the hero, pills and content share the first column and [aside] fills the second,
 * as on the reference Overview and Scenario planner. [below] spans both columns.
 */
@Component({
  selector: 'app-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeroComponent, RouterLink, TranslatePipe],
  host: { class: 'block' },
  template: `
    <div [class]="split() ? 'grid gap-2 min-[1024px]:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]' : ''">
      <div class="flex min-w-0 flex-col">
        <app-hero [label]="label()" [figure]="figure()" [trailing]="trailing()" [action]="action()" [actionDisabled]="actionDisabled()" [loading]="loading()" (act)="act.emit()" [action2]="action2()" (act2)="act2.emit()" />
        @if (tabs.pills().length > 1) {
          <nav class="print:hidden hscroll -mx-4 mt-4 flex flex-none gap-1.5 px-4 min-[1024px]:mx-0 min-[1024px]:flex-wrap min-[1024px]:px-0" [attr.aria-label]="'nx.a11y.sections' | translate">
            @for (p of tabs.pills(); track p.key) {
              <a class="pill" [routerLink]="p.route" [queryParams]="tabs.query(p)" [attr.aria-current]="tabs.activePill()?.key === p.key ? 'page' : null" (click)="tabs.stayInModule()">{{ p.label | translate }}
                @if (tabs.badge(p); as count) {
                  <span class="chip chip-white num" [attr.aria-label]="'nx.grp.unread' | translate: { n: count }">{{ count > 99 ? '99+' : count }}</span>
                }
              </a>
            }
          </nav>
        }
        <div class="mt-3 flex min-h-0 flex-1 flex-col"><ng-content /></div>
      </div>
      @if (split()) { <div class="flex min-w-0 flex-col gap-2"><ng-content select="[aside]" /></div> }
    </div>
    <ng-content select="[below]" />
  `,
})
export class PageComponent {
  protected tabs = inject(TabsService);
  label = input.required<string>();
  figure = input.required<string>();
  trailing = input('');
  action = input('');
  actionDisabled = input(false);
  loading = input(false);
  split = input(false);
  act = output<void>();
  action2 = input('');
  act2 = output<void>();
}
