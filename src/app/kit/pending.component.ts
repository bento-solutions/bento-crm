import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './icon.component';

/** Empty state on a card surface. Also marks the screens that are rebuilt in Phase 2. */
@Component({
  selector: 'app-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  host: { class: 'card grid min-h-[260px] place-items-center p-8 text-center' },
  template: `
    <div class="max-w-[420px]">
      <span class="mx-auto grid size-11 place-items-center rounded-[12px] bg-white"><app-icon [name]="icon()" /></span>
      <p class="card-title mt-4">{{ title() || ('nx.pending.title' | translate) }}</p>
      <p class="card-desc mt-1.5">{{ text() || ('nx.pending.text' | translate) }}</p>
      <ng-content />
    </div>
  `,
})
export class EmptyComponent {
  icon = input('construction');
  title = input('');
  text = input('');
}
