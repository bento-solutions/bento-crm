import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';

/**
 * Empty / zero-data state inside a card or a table cell: icon tile, title, one line of text, and
 * the next action through the projected content. Strings are passed in already translated.
 *
 *   <app-empty-state icon="local_shipping" [title]="'x.emptyTitle' | translate" [text]="'x.emptyText' | translate">
 *     <button type="button" class="btn btn-black btn-sm">…</button>
 *   </app-empty-state>
 */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: 'grid place-items-center gap-1 text-center', '[class]': 'compact() ? "py-5" : "py-10"' },
  template: `
    @if (icon()) {
      <span class="grid size-11 place-items-center rounded-[12px]" [class]="onWhite() ? 'bg-surface' : 'bg-white'"><app-icon [name]="icon()" /></span>
    }
    <p class="mt-2 text-[14px] font-medium">{{ title() }}</p>
    @if (text()) { <p class="max-w-[420px] text-[12px] text-secondary">{{ text() }}</p> }
    <div class="mt-3 flex flex-wrap justify-center gap-2 empty:hidden"><ng-content /></div>
  `,
})
export class EmptyStateComponent {
  icon = input<string>('inbox');
  title = input.required<string>();
  text = input<string>('');
  /** On a white surface (a dialog, a white card) the icon tile turns grey. */
  onWhite = input(false);
  /** Less vertical padding, for a small panel. */
  compact = input(false);
}
