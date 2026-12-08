import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CategoriesService } from '../../services/domains/categories.service';
import type { Category, CategoryColor } from '../../services/crm-state.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IDENTITY_PALETTE } from './identity-color';

/**
 * The colour a category was given in Settings, as a data colour for its dot. The design tokens hold no
 * categorical hues, so each of the seven names takes the nearest entry of the identity palette.
 */
const TONE_INDEX: Record<CategoryColor, number> = { blue: 0, sky: 8, emerald: 1, amber: 2, rose: 5, violet: 4, slate: 6 };
export function categoryTone(color: CategoryColor | null | undefined): string | null {
  const i = color ? TONE_INDEX[color] : undefined;
  return i === undefined ? null : IDENTITY_PALETTE[i];
}

/**
 * The one-word label of a ticket or task with its colour dot. Pass `categoryId` (resolved against the shared
 * store, so a rename in Settings shows everywhere) or a `category` directly. With nothing to show
 * it renders nothing, or a quiet dash when `showEmpty` is set, for table cells that must stay aligned.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-category-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'inline-flex min-w-0 max-w-full', '[attr.title]': 'title()' },
  template: `
    @if (resolved(); as c) {
      <span class="chip chip-white min-w-0 gap-1.5">
        <span class="size-2 shrink-0 rounded-full bg-secondary" [style.background]="tone()" aria-hidden="true"></span>
        <span class="truncate">{{ c.name }}</span>
      </span>
    } @else if (showEmpty()) {
      <span class="text-faint" [attr.aria-label]="'nx.atk.cat.none' | translate">—</span>
    }
  `,
})
export class CategoryPillComponent {
  private categories = inject(CategoriesService);

  categoryId = input<string | null | undefined>(undefined);
  category = input<Category | null | undefined>(undefined);
  showEmpty = input(false);
  /** Extra tooltip detail, e.g. "Inherited from the ticket". */
  note = input('');

  constructor() {
    this.categories.load();
  }

  resolved = computed(() => this.category() ?? this.categories.get(this.categoryId()));
  title = computed(() => {
    const c = this.resolved();
    return c ? (this.note() ? `${c.name} — ${this.note()}` : c.name) : null;
  });

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  tone = computed(() => categoryTone(this.resolved()?.color));
}
