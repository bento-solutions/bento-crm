import {
  AfterViewChecked, Component, ElementRef, computed, inject, input, output, signal, viewChild
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { WaMessage } from '../../services/domains/whatsapp-inbox.service';
import { IconComponent } from '../../kit/icon.component';
import { bubbleTime, dayKey, isPending } from './wa-format';

interface ThreadItem {
  kind: 'day' | 'message';
  key: string;
  label?: string;
  message?: WaMessage;
}

/**
 * The message thread: day separators, in/out bubbles with delivery ticks, source chips for
 * messages the CRM user did not type themselves (AI agent, phone, campaign), and approve/edit/
 * discard controls on agent drafts. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-wa-thread',
  imports: [FormsModule, TranslatePipe, IconComponent],
  host: { class: 'block h-full min-h-0' },
  template: `
    <div #scroller class="h-full space-y-1.5 overflow-y-auto bg-surface px-3 py-4 min-[640px]:px-6" (scroll)="onScroll()">
      @if (hasOlder()) {
        <div class="pb-2 text-center"><button type="button" class="btn btn-white btn-sm" [disabled]="loading()" (click)="loadOlder.emit()">{{ (loading() ? 'inbox.loading' : 'inbox.loadOlder') | translate }}</button></div>
      }
      @if (!loading() && messages().length === 0) { <p class="py-10 text-center text-[13px] text-secondary">{{ 'inbox.noMessages' | translate }}</p> }
      @for (item of items(); track item.key) {
        @if (item.kind === 'day') {
          <div class="flex justify-center py-2"><span class="chip chip-white">{{ item.label }}</span></div>
        } @else {
          @let m = item.message!;
          <div class="flex" [class.justify-end]="m.direction === 'OUT'">
            <div class="max-w-[85%] rounded-[16px] border px-3 py-2 min-[640px]:max-w-[70%]"
              [class]="m.status === 'DRAFT' ? 'border-dashed border-conf-mid bg-tile' : m.status === 'FAILED' ? 'border-danger ' + (m.direction === 'IN' ? 'bg-white' : 'bg-primary-pale') : m.direction === 'IN' ? 'border-line bg-white' : 'border-transparent bg-primary-pale'">
              @if (m.status === 'DRAFT') {
                <div class="mb-1 flex items-center gap-1 text-[11px] font-semibold text-conf-mid"><app-icon name="edit_note" [size]="14" />{{ (m.source === 'AGENT' ? 'inbox.draft.agentLabel' : 'inbox.draft.label') | translate }}</div>
              } @else if (chip(m); as c) {
                <div class="mb-1"><span class="chip chip-neutral gap-1"><app-icon [name]="c.icon" [size]="14" />{{ c.label | translate }}</span></div>
              }

              @if (editingId() === m.id) {
                <textarea class="field h-auto w-full bg-white py-2" rows="3" dir="auto" [ngModel]="editText()" (ngModelChange)="editText.set($event)" [attr.aria-label]="'inbox.draft.edit' | translate"></textarea>
              } @else if (m.body) {
                <p class="whitespace-pre-wrap break-words text-[13px]" dir="auto">{{ m.body }}</p>
              } @else {
                <p class="text-[13px] italic text-secondary">[{{ m.messageType }}]</p>
              }

              @if (m.status === 'FAILED') {
                <p class="mt-1 flex items-center gap-1 text-[11px] text-danger"><app-icon name="error_outline" [size]="14" />{{ 'inbox.failed' | translate }}{{ m.errorTitle ? ': ' + m.errorTitle : '' }}</p>
              }

              <div class="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-secondary">
                <span class="num">{{ time(m.occurredAt) }}</span>
                @if (m.direction === 'OUT' && m.status !== 'DRAFT') {
                  <app-icon [name]="tick(m)" [size]="14" [class.text-conf-high]="m.status === 'READ'" role="img" [attr.aria-label]="('inbox.status.' + m.status) | translate" [title]="('inbox.status.' + m.status) | translate" />
                }
              </div>

              @if (m.status === 'DRAFT' && canApprove()) {
                <div class="mt-2 flex flex-wrap justify-end gap-1.5">
                  @if (editingId() === m.id) {
                    <button type="button" class="btn btn-white btn-sm" (click)="editingId.set(null)">{{ 'inbox.cancel' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" [disabled]="!editText().trim()" (click)="approve.emit({ id: m.id, text: editText() }); editingId.set(null)">{{ 'inbox.draft.sendEdited' | translate }}</button>
                  } @else {
                    <button type="button" class="btn btn-white btn-sm" (click)="discard.emit(m.id)">{{ 'inbox.draft.discard' | translate }}</button>
                    <button type="button" class="btn btn-white btn-sm" (click)="startEdit(m)">{{ 'inbox.draft.edit' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" (click)="approve.emit({ id: m.id })">{{ 'inbox.draft.approve' | translate }}</button>
                  }
                </div>
              } @else if (m.status === 'QUEUED' && canApprove()) {
                <div class="mt-1 flex justify-end"><button type="button" class="border-0 bg-transparent p-0 text-[11px] text-secondary underline" (click)="discard.emit(m.id)">{{ 'inbox.withdraw' | translate }}</button></div>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class WaThreadComponent implements AfterViewChecked {
  private i18n = inject(TranslationService);

  messages = input.required<WaMessage[]>();
  loading = input(false);
  hasOlder = input(false);
  /** Whether the viewer may approve/withdraw (WHATSAPP_SEND). */
  canApprove = input(false);

  loadOlder = output<void>();
  approve = output<{ id: string; text?: string }>();
  discard = output<string>();

  protected editingId = signal<string | null>(null);
  protected editText = signal('');
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private stickToBottom = true;
  private lastConversationId: string | undefined;
  private lastNewestId: string | undefined;
  private lastOldestId: string | undefined;
  private lastScrollHeight = 0;

  protected items = computed<ThreadItem[]>(() => {
    const out: ThreadItem[] = [];
    let currentDay = '';
    for (const m of this.messages()) {
      const day = dayKey(m.occurredAt);
      if (day !== currentDay) {
        currentDay = day;
        out.push({ kind: 'day', key: 'day-' + day, label: this.dayLabel(m.occurredAt) });
      }
      out.push({ kind: 'message', key: m.id, message: m });
    }
    return out;
  });

  ngAfterViewChecked(): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    const list = this.messages();
    const conversation = list[0]?.conversationId;
    const newest = list.at(-1)?.id;
    const oldest = list[0]?.id;
    if (conversation !== this.lastConversationId) {
      this.stickToBottom = true;
      el.scrollTop = el.scrollHeight;
    } else if (newest !== this.lastNewestId) {
      if (this.stickToBottom) el.scrollTop = el.scrollHeight;
    } else if (oldest !== this.lastOldestId && this.lastScrollHeight) {
      // Older messages were prepended: keep the viewport on what the user was reading.
      el.scrollTop += el.scrollHeight - this.lastScrollHeight;
    }
    this.lastConversationId = conversation;
    this.lastNewestId = newest;
    this.lastOldestId = oldest;
    this.lastScrollHeight = el.scrollHeight;
  }

  onScroll(): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    this.stickToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  startEdit(m: WaMessage): void {
    this.editText.set(m.body ?? '');
    this.editingId.set(m.id);
  }

  time(iso: string): string {
    return bubbleTime(iso, this.i18n.currentLang());
  }

  tick(m: WaMessage): string {
    if (isPending(m)) return 'schedule';
    switch (m.status) {
      case 'SENT': return 'done';
      case 'DELIVERED':
      case 'READ': return 'done_all';
      case 'FAILED': return 'error_outline';
      default: return 'done';
    }
  }

  chip(m: WaMessage): { icon: string; label: string } | null {
    switch (m.source) {
      case 'AGENT': return { icon: 'smart_toy', label: 'inbox.source.AGENT' };
      case 'PHONE': return { icon: 'smartphone', label: 'inbox.source.PHONE' };
      case 'CAMPAIGN': return { icon: 'campaign', label: 'inbox.source.CAMPAIGN' };
      default: return null;
    }
  }

  private dayLabel(iso: string): string {
    const d = new Date(iso);
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    if (d.toDateString() === today.toDateString()) return this.i18n.t('inbox.today');
    if (d.toDateString() === yesterday.toDateString()) return this.i18n.t('inbox.yesterday');
    return d.toLocaleDateString(this.i18n.currentLang(), { weekday: 'long', day: 'numeric', month: 'long' });
  }
}
