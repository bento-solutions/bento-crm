import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './icon.component';

/** Page switcher under a table: range text, first, previous, next and last. */
@Component({
  selector: 'app-paginator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe, FormsModule],
  host: { class: 'flex items-center justify-between gap-3 px-3.5 pt-3 text-[12px] text-secondary' },
  template: `
    <span class="num">{{ 'nx.table.range' | translate: { from: from(), to: to(), total: total() } }}</span>
    <span class="flex items-center gap-1">
      @if (sizes().length) {
        <select class="field h-8 w-auto pe-7 text-[12px]" [ngModel]="size()" (ngModelChange)="size.set(+$event); page.set(0)" [attr.aria-label]="'nx.table.pageSize' | translate">
          @for (s of sizes(); track s) { <option [value]="s">{{ s }}</option> }
        </select>
      }
      <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="page() <= 0" (click)="page.set(0)" [attr.aria-label]="'nx.table.first' | translate" [title]="'nx.table.first' | translate"><app-icon name="first_page" [size]="18" class="rtl:-scale-x-100" /></button>
      <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="page() <= 0" (click)="page.set(page() - 1)" [attr.aria-label]="'nx.table.previous' | translate"><app-icon name="chevron_left" [size]="18" class="rtl:-scale-x-100" /></button>
      <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="to() >= total()" (click)="page.set(page() + 1)" [attr.aria-label]="'nx.table.next' | translate"><app-icon name="chevron_right" [size]="18" class="rtl:-scale-x-100" /></button>
      <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="to() >= total()" (click)="page.set(lastPage())" [attr.aria-label]="'nx.table.last' | translate" [title]="'nx.table.last' | translate"><app-icon name="last_page" [size]="18" class="rtl:-scale-x-100" /></button>
    </span>
  `,
})
export class PaginatorComponent {
  total = input.required<number>();
  size = model(10);
  /** Page sizes offered; none hides the selector. */
  sizes = input<number[]>([]);
  page = model(0);
  from = computed(() => this.total() ? this.page() * this.size() + 1 : 0);
  lastPage = computed(() => Math.max(0, Math.ceil(this.total() / this.size()) - 1));
  to = computed(() => Math.min(this.total(), (this.page() + 1) * this.size()));
}
