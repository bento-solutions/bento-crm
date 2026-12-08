import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { CategoriesService } from '../../services/domains/categories.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent } from '../../kit/icon.component';
import { categoryTone } from './category-pill.component';

/**
 * Choose a category by clicking its pill: at most one; clicking the chosen one again clears it.
 * Disabled (with a reason) when the category is not the user's to pick, e.g. a task on a ticket
 * takes the ticket's. Logic carried over from bento-crm.
 *
 *   <app-category-picker [(value)]="form.categoryId" />
 */
@Component({
  selector: 'app-category-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-center gap-1.5" role="group" [attr.aria-label]="'nx.atk.cat.label' | translate">
      @for (c of categories.categories(); track c.id) {
        <button type="button" class="btn btn-sm gap-1.5 px-3 disabled:opacity-60" [class]="value() === c.id ? 'btn-black' : (onWhite() ? 'btn-surface' : 'btn-white')"
                [attr.aria-pressed]="value() === c.id" [disabled]="disabled()" (click)="toggle(c.id)">
          @if (value() === c.id) {
            <app-icon name="check" [size]="14" />
          } @else {
            <span class="size-2 shrink-0 rounded-full bg-secondary" [style.background]="tone(c.color)" aria-hidden="true"></span>
          }
          <span>{{ c.name }}</span>
        </button>
      } @empty {
        <span class="text-[12px] text-secondary">{{ 'nx.atk.cat.empty' | translate }}</span>
      }
    </div>
    @if (hint()) {
      <p class="mt-1.5 text-[12px] text-secondary">{{ hint() }}</p>
    }
  `,
})
export class CategoryPickerComponent {
  categories = inject(CategoriesService);

  /** The chosen category id, or '' for none. */
  value = model<string>('');
  disabled = input(false);
  hint = input('');

  constructor() {
    this.categories.load();
  }

  toggle(id: string) {
    if (this.disabled()) return;
    this.value.set(this.value() === id ? '' : id);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** On a white surface the unselected pills turn grey. */
  onWhite = input(false);
  protected tone = categoryTone;
}
