import { Component, input } from '@angular/core';
import { IconComponent } from '../kit/icon.component';

/**
 * Drop-in loading state for pages backed by a lazy load call on a domain service.
 * Bind `loading`/`error` to the matching `isLoading$`/`error$` signals.
 *
 * `variant="rows"` (default) renders `rows` skeleton row-blocks of `columns` cells each, in the place
 * of a table. `variant="tiles"` renders a grid of `tiles` skeleton cards. `variant="none"` renders
 * no skeleton (only the error banner). Carried over from bento-crm.
 */
@Component({
  selector: 'app-data-status-banner',
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    @if (loading()) {
      @if (variant() === 'rows') {
        <div class="card overflow-hidden" aria-hidden="true">
          @for (r of rowsArray(); track r) {
            <div class="flex items-center gap-4 border-b border-line px-5 py-3.5 last:border-b-0">
              @for (c of columnsArray(); track c) {
                <div class="flex-1"><div class="skeleton h-3.5" [style.width.%]="skeletonWidth(c)"></div></div>
              }
            </div>
          }
        </div>
      }
      @if (variant() === 'tiles') {
        <div class="grid grid-cols-1 gap-2 min-[768px]:grid-cols-2 min-[1024px]:grid-cols-3" aria-hidden="true">
          @for (t of tilesArray(); track t) {
            <div class="card p-5">
              <div class="mb-4 flex items-center gap-3">
                <div class="skeleton size-10 shrink-0 rounded-full"></div>
                <div class="grid flex-1 gap-2">
                  <div class="skeleton h-3.5 w-3/5"></div>
                  <div class="skeleton h-2.5 w-2/5"></div>
                </div>
              </div>
              <div class="grid gap-2">
                <div class="skeleton h-2.5 w-full"></div>
                <div class="skeleton h-2.5 w-4/5"></div>
              </div>
            </div>
          }
        </div>
      }
    }
    @if (error()) {
      <div class="mb-2 flex items-center gap-2 rounded-[14px] bg-neg-bg px-4 py-3 text-[13px] text-neg" role="alert">
        <app-icon name="warning" [size]="18" />
        <span>{{ error() }}</span>
      </div>
    }
  `,
})
export class DataStatusBannerComponent {
  loading = input<boolean>(false);
  error = input<string | null>(null);
  variant = input<'rows' | 'tiles' | 'none'>('rows');
  rows = input<number>(6);
  columns = input<number>(6);
  tiles = input<number>(6);

  rowsArray() {
    return Array.from({ length: this.rows() }, (_, i) => i);
  }

  columnsArray() {
    return Array.from({ length: this.columns() }, (_, i) => i);
  }

  tilesArray() {
    return Array.from({ length: this.tiles() }, (_, i) => i);
  }

  skeletonWidth(colIndex: number): number {
    const widths = [70, 55, 40, 60, 45, 35, 50, 65];
    return widths[colIndex % widths.length];
  }
}
