import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { InboxFilter, WaConversation } from '../../services/domains/whatsapp-inbox.service';
import { IconComponent } from '../../kit/icon.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { conversationTitle, formatPhone, initials, listTime } from './wa-format';

/** The conversation list of the WhatsApp inbox: search, filter, rows, "load more". Logic carried over from bento-crm. */
@Component({
  selector: 'app-wa-conversation-list',
  imports: [FormsModule, TranslatePipe, IconComponent, SegmentedComponent],
  host: { class: 'flex h-full min-h-0 flex-col' },
  template: `
    <div class="grid gap-2 p-3">
      <label class="relative block">
        <app-icon name="search" [size]="18" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-secondary" />
        <input type="search" class="field ps-10" [placeholder]="'inbox.search' | translate" [attr.aria-label]="'inbox.search' | translate"
          [ngModel]="query()" (ngModelChange)="onQuery($event)" />
      </label>
      <app-segmented [options]="filterOptions()" [value]="filter()" (valueChange)="filterChange.emit($any($event))" [attr.aria-label]="'inbox.filter.label' | translate" />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-2" role="list">
      @for (c of conversations(); track c.id) {
        <button type="button" role="listitem" class="flex w-full items-start gap-3 rounded-[14px] border-0 px-2.5 py-2.5 text-start transition-colors hover:bg-white"
          [class]="c.id === selectedId() ? 'bg-white' : 'bg-transparent'" [attr.aria-current]="c.id === selectedId()" (click)="selectConversation.emit(c.id)">
          <span class="grid size-10 flex-none place-items-center rounded-full text-[13px] font-semibold" [class]="c.id === selectedId() ? 'bg-surface' : 'bg-tile'">{{ avatar(c) }}</span>
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline justify-between gap-2">
              <span class="truncate text-[14px]" [class]="c.unreadCount > 0 ? 'font-semibold' : 'font-medium'">{{ title(c) }}</span>
              <span class="num flex-none text-[11px]" [class]="c.unreadCount > 0 ? 'font-semibold text-conf-high' : 'text-faint'">{{ time(c.lastMessageAt) }}</span>
            </span>
            <span class="mt-0.5 flex items-center justify-between gap-2">
              <span class="flex min-w-0 items-center gap-1 text-[12px] text-secondary">
                @if (c.lastMessageDirection === 'OUT') { <app-icon name="done_all" [size]="14" class="flex-none" /> }
                <span class="truncate" dir="auto">{{ c.lastMessagePreview }}</span>
              </span>
              @if (c.unreadCount > 0) {
                <span class="num grid h-5 min-w-5 flex-none place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold">{{ c.unreadCount }}</span>
              }
            </span>
            @if (c.partnerName && c.displayName && c.displayName !== c.partnerName) {
              <span class="block truncate text-[11px] text-faint">~ {{ c.displayName }}</span>
            } @else if (!c.partnerId) {
              <span class="num block text-[11px] text-faint" dir="ltr">{{ phone(c.phone) }}</span>
            }
          </span>
        </button>
      } @empty {
        @if (!loading()) {
          <div class="grid place-items-center gap-2 px-6 py-10 text-center">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="forum" /></span>
            <p class="text-[13px] text-secondary">{{ (filter() === 'all' && !query() ? 'inbox.empty' : 'inbox.emptyFiltered') | translate }}</p>
          </div>
        }
      }
      @if (loading()) {
        <p class="p-4 text-center text-[12px] text-secondary" aria-live="polite">{{ 'inbox.loading' | translate }}</p>
      } @else if (hasMore()) {
        <div class="p-2 text-center"><button type="button" class="btn btn-white btn-sm" (click)="loadMore.emit()">{{ 'inbox.loadMore' | translate }}</button></div>
      }
    </div>
  `
})
export class WaConversationListComponent {
  private i18n = inject(TranslationService);

  conversations = input.required<WaConversation[]>();
  selectedId = input<string | null>(null);
  filter = input<InboxFilter>('all');
  query = input('');
  loading = input(false);
  hasMore = input(false);

  selectConversation = output<string>();
  filterChange = output<InboxFilter>();
  queryChange = output<string>();
  loadMore = output<void>();

  readonly filters: InboxFilter[] = ['all', 'unread', 'unanswered', 'mine'];
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private locale = computed(() => this.i18n.currentLang());
  protected pendingQuery = signal('');

  onQuery(value: string): void {
    this.pendingQuery.set(value);
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.queryChange.emit(value.trim()), 300);
  }

  title(c: WaConversation): string { return conversationTitle(c); }
  avatar(c: WaConversation): string { return initials(conversationTitle(c)); }
  phone(p: string): string { return formatPhone(p); }
  time(iso?: string): string { return listTime(iso, this.locale()); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected filterOptions = computed<SegOption[]>(() => {
    this.locale();
    return this.filters.map(f => ({ value: f, label: this.i18n.t('inbox.filter.' + f) }));
  });
}
