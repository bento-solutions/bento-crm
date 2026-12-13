import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ClaudeAssistantService } from '../services/claude-assistant.service';
import { VoiceService } from '../voice/voice.service';
import { IconComponent } from '../kit/icon.component';

const STARTERS = ['nx.aichat.starter.owed', 'nx.aichat.starter.month', 'nx.aichat.starter.task'];
const UUIDS = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;

/** "dueDate" → "due date", "vat_rate" → "vat rate". */
const words = (key: string): string => key.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, n) + '…' : s);

/**
 * The assistant's chat box: a panel on the right of every page, opened from the voice bar. Typed and
 * spoken requests go to the same conversation (ClaudeAssistantService), so the panel shows both.
 * A change is only proposed here: it is written once the person presses Confirm.
 */
@Component({
  selector: 'app-chat-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    @if (claude.chatOpen()) {
      <aside role="dialog" aria-modal="false" aria-labelledby="chat-title"
        class="fixed bottom-[calc(16px+var(--voice-h,0px))] end-3 top-3 z-[60] flex w-[min(400px,calc(100vw-1.5rem))] flex-col rounded-[20px] bg-white shadow-pop print:hidden"
        (dragenter)="onDrag($event, true)" (dragover)="onDrag($event, true)" (dragleave)="onDragLeave($event)" (drop)="onDrop($event)">
        @if (dragging()) {
          <div class="pointer-events-none absolute inset-2 z-10 grid place-items-center rounded-[16px] border-2 border-dashed border-black bg-white/90 text-center">
            <p class="grid justify-items-center gap-1.5 text-[14px] font-medium"><app-icon name="upload_file" [size]="28" />{{ 'nx.aichat.drop' | translate }}</p>
          </div>
        }
        <header class="flex flex-none items-center gap-2 border-b border-line px-4 py-3">
          <span class="grid size-7 place-items-center rounded-[9px] bg-black text-primary" aria-hidden="true"><app-icon name="auto_awesome" [size]="16" /></span>
          <h2 id="chat-title" class="flex-1 text-[15px] font-medium">{{ 'nx.aichat.title' | translate }}</h2>
          @if (claude.log().length) {
            <button type="button" class="grid size-8 place-items-center rounded-full border-0 bg-transparent text-secondary hover:bg-tile" (click)="newChat()"
              [attr.aria-label]="'nx.aichat.new' | translate" [title]="'nx.aichat.new' | translate"><app-icon name="edit_square" [size]="18" /></button>
          }
          <button type="button" class="grid size-8 place-items-center rounded-full border-0 bg-transparent text-secondary hover:bg-tile" (click)="claude.chatOpen.set(false)"
            [attr.aria-label]="'nx.common.close' | translate" [title]="'nx.common.close' | translate"><app-icon name="close" [size]="18" /></button>
        </header>

        <div #scroller class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 text-[13px] leading-normal" aria-live="polite">
          @if (blocked(); as key) {
            <p class="flex items-start gap-2 rounded-[12px] bg-tile px-3 py-2.5"><app-icon name="info" [size]="18" class="flex-none text-secondary" />{{ key | translate }}</p>
          }
          @if (!claude.log().length) {
            <div class="my-auto grid gap-3 text-center">
              <p class="text-[16px] font-medium">{{ 'nx.aichat.empty.title' | translate }}</p>
              <p class="text-secondary">{{ 'nx.aichat.empty.body' | translate }}</p>
              <div class="mt-1 grid gap-2">
                @for (s of starters; track s) {
                  <button type="button" class="rounded-full border-0 bg-tile px-3 py-2 text-[13px] hover:bg-line" (click)="sendStarter(s)">{{ s | translate }}</button>
                }
              </div>
            </div>
          }
          @for (e of claude.log(); track e.id) {
            @if (e.role === 'user') {
              <div class="max-w-[85%] self-end whitespace-pre-line rounded-[14px] rounded-ee-[4px] bg-black px-3 py-2 text-white" dir="auto">
                @if (e.files?.length) {
                  <span class="mb-1 flex flex-wrap gap-1" [class.mb-0]="!e.text">
                    @for (f of e.files; track $index) {
                      <span class="inline-flex max-w-full items-center gap-1 rounded-[8px] bg-white/15 px-2 py-0.5 text-[12px]"><app-icon [name]="fileIcon(f.kind)" [size]="13" /><span class="truncate">{{ f.name }}</span></span>
                    }
                  </span>
                }
                @if (e.via === 'spoken') { <app-icon name="mic" [size]="13" class="me-1 align-[-2px] opacity-70" /> }{{ e.text }}
              </div>
            } @else {
              <div class="max-w-[92%] self-start rounded-[14px] rounded-es-[4px] bg-tile px-3 py-2">
                @if (e.steps?.length) {
                  <ul class="mb-1.5 grid gap-0.5">
                    @for (p of e.steps; track $index) {
                      <li class="flex items-center gap-1.5 text-[12px] text-secondary"><app-icon name="check" [size]="13" />{{ stepLabel(p) }}</li>
                    }
                  </ul>
                }
                @if (e.results?.length) {
                  <ul class="mb-1.5 grid gap-0.5" [attr.aria-label]="'nx.aichat.results' | translate">
                    @for (r of e.results; track $index) {
                      <li class="flex items-start gap-1.5 text-[12px]" [class]="r.ok ? 'text-secondary' : 'text-neg'">
                        <app-icon [name]="r.ok ? 'check_circle' : 'error'" [size]="13" class="mt-[3px] flex-none" />
                        <span dir="auto">{{ stepLabel(r.label) }}@if (!r.ok) { · {{ r.message || ('nx.aichat.notDone' | translate) }} }</span>
                      </li>
                    }
                  </ul>
                }
                @if (e.error; as err) {
                  <p class="text-neg">{{ err.key | translate: err.params }}</p>
                } @else if (e.text) {
                  <p class="whitespace-pre-line" dir="auto">{{ e.text }}</p>
                }
                @if (e.proposal; as p) {
                  <div class="mt-2 grid gap-1 rounded-[10px] bg-white px-3 py-2.5">
                    <p class="text-[11px] text-secondary">{{ 'nx.claude.willWrite' | translate }}</p>
                    @if (p.summary) { <p class="font-medium" dir="auto">{{ p.summary }}</p> }
                    @if (p.steps.length) {
                      <!-- The exact calls Confirm runs, in order, with what each one writes. -->
                      <ol class="mt-1 grid max-h-64 gap-1.5 overflow-y-auto text-[12px]" [attr.aria-label]="'nx.aichat.stepsTitle' | translate">
                        @for (st of p.steps; track $index) {
                          <li>
                            <p class="flex gap-1.5 font-medium"><span class="num flex-none text-secondary">{{ $index + 1 }}.</span>{{ stepLabel(st.label) }}</p>
                            @for (f of argLines(st.arguments); track $index) {
                              <p class="ps-4 text-secondary" dir="auto"><span class="text-faint">{{ f.key }}</span> {{ f.value }}</p>
                            }
                          </li>
                        }
                      </ol>
                    }
                    @switch (e.decision) {
                      @case ('pending') {
                        <div class="mt-1.5 flex gap-1.5">
                          <button type="button" class="flex-1 rounded-full border-0 bg-black px-3 py-1.5 text-[13px] text-white" (click)="confirm()">{{ 'nx.common.confirm' | translate }}</button>
                          <button type="button" class="flex-1 rounded-full border-0 bg-tile px-3 py-1.5 text-[13px]" (click)="claude.cancel()">{{ 'nx.common.cancel' | translate }}</button>
                        </div>
                      }
                      @case ('confirmed') { <p class="mt-1 flex items-center gap-1 text-[12px] text-secondary"><app-icon name="check" [size]="14" />{{ 'nx.aichat.confirmed' | translate }}</p> }
                      @case ('cancelled') { <p class="mt-1 flex items-center gap-1 text-[12px] text-secondary"><app-icon name="close" [size]="14" />{{ 'nx.aichat.cancelled' | translate }}</p> }
                    }
                  </div>
                }
              </div>
            }
          }
          @if (claude.busy()) {
            <div class="max-w-[92%] self-start rounded-[14px] rounded-es-[4px] bg-tile px-3 py-2">
              @for (p of claude.progress(); track $index) {
                <p class="flex items-center gap-1.5 text-[12px] text-secondary"><app-icon [name]="$last ? 'progress_activity' : 'check'" [size]="13" [class.animate-spin]="$last" />{{ stepLabel(p) }}</p>
              }
              <p class="text-secondary">{{ (claude.phase() === 'applying' ? 'nx.claude.applying' : 'nx.claude.thinking') | translate }}</p>
              <button type="button" class="mt-1.5 rounded-full border-0 bg-white px-3 py-1 text-[12px]" (click)="claude.cancel()">{{ 'nx.claude.stop' | translate }}</button>
            </div>
          }
        </div>

        <form class="flex-none border-t border-line px-3 py-3" (submit)="$event.preventDefault(); send(draft())">
          @if (claude.attachments().length) {
            <ul class="mb-2 flex flex-wrap gap-1.5" [attr.aria-label]="'nx.aichat.attached' | translate">
              @for (a of claude.attachments(); track a.id) {
                <li class="flex max-w-full items-center gap-1.5 rounded-[10px] py-1 pe-1 ps-2 text-[12px]" [class]="a.state === 'failed' ? 'bg-[#FDECEC] text-neg' : 'bg-tile'">
                  <app-icon [name]="a.state === 'uploading' ? 'progress_activity' : a.state === 'failed' ? 'error' : fileIcon(a.kind)" [size]="14" [class.animate-spin]="a.state === 'uploading'" class="flex-none" />
                  <span class="min-w-0 max-w-[180px] truncate" [title]="a.name">{{ a.name }}</span>
                  @if (a.error) { <span class="whitespace-nowrap">· {{ a.error | translate }}</span> }
                  <button type="button" class="grid size-5 flex-none place-items-center rounded-full border-0 bg-transparent text-secondary hover:bg-line"
                    (click)="claude.detach(a.id)" [attr.aria-label]="('nx.aichat.remove' | translate) + ' ' + a.name"><app-icon name="close" [size]="13" /></button>
                </li>
              }
            </ul>
          }
          <input #picker type="file" class="hidden" multiple accept=".pdf,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp" (change)="onPick(picker)" />
          <div class="flex items-end gap-1 rounded-[22px] bg-surface py-1.5 pe-1.5 ps-1.5">
            <button type="button" class="grid size-8 flex-none place-items-center rounded-full border-0 bg-transparent text-secondary hover:bg-tile"
              (click)="picker.click()" [attr.aria-label]="'nx.aichat.attach' | translate" [title]="'nx.aichat.attach' | translate">
              <app-icon name="attach_file" [size]="18" />
            </button>
            <textarea #box rows="1" maxlength="8000" class="ms-1 max-h-32 min-h-[28px] flex-1 resize-none border-0 bg-transparent py-1 text-[13px] leading-normal outline-none"
              [value]="draft()" (input)="onInput(box)" (keydown.enter)="onEnter($event)" dir="auto"
              [placeholder]="'nx.aichat.placeholder' | translate" [attr.aria-label]="'nx.aichat.placeholder' | translate"></textarea>
            <button type="button" class="grid size-8 flex-none touch-none select-none place-items-center rounded-full border-0 transition-colors"
              [class]="voice.phase() === 'listening' ? 'bg-primary text-black' : 'bg-transparent text-secondary hover:bg-tile'"
              (pointerdown)="$event.preventDefault(); voice.press()" (pointerup)="voice.release()" (pointercancel)="voice.release()" (pointerleave)="voice.release()"
              (contextmenu)="$event.preventDefault()" [attr.aria-label]="'nx.aichat.speak' | translate" [title]="'nx.aichat.speak' | translate">
              <app-icon name="mic" [size]="18" />
            </button>
            <button type="submit" class="grid size-8 flex-none place-items-center rounded-full border-0 bg-primary text-black disabled:opacity-40" [disabled]="claude.uploading()"
              [attr.aria-label]="'nx.aichat.send' | translate" [title]="'nx.aichat.send' | translate">
              <app-icon name="arrow_upward" [size]="18" />
            </button>
          </div>
        </form>
      </aside>
    }
  `,
})
export class ChatPanelComponent {
  protected claude = inject(ClaudeAssistantService);
  protected voice = inject(VoiceService);
  private i18n = inject(TranslationService);
  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly starters = STARTERS;
  protected draft = signal('');

  /** Why the assistant does not answer this person, when it does not. */
  protected blocked = computed(() => {
    switch (this.claude.health()) {
      case 'notAllowed': return 'nx.claude.err.notAllowed';
      case 'budget': return 'nx.claude.err.budget';
      case 'notSetUp': return 'nx.claude.err.notSetUp';
      case 'offline': return 'nx.claude.err.offline';
      case 'off': return 'nx.claude.err.off';
      default: return null;
    }
  });

  constructor() {
    // The newest message stays in view, and the box is ready to type in when the panel opens.
    effect(() => {
      this.claude.log(); this.claude.progress(); this.claude.busy();
      const el = this.scroller()?.nativeElement;
      if (el) queueMicrotask(() => el.scrollTo({ top: el.scrollHeight }));
    });
    effect(() => { const b = this.box()?.nativeElement; if (b && this.claude.chatOpen()) queueMicrotask(() => b.focus()); });
  }

  protected send(text: string): void {
    const t = text.trim();
    const files = this.claude.attachments().some(a => a.state === 'ready');
    if ((!t && !files) || this.claude.busy() || this.claude.uploading()) return;
    this.draft.set('');
    const b = this.box()?.nativeElement;
    // Cleared here too: sent before the page drew the typed text, the binding sees no change ('' to '').
    if (b) { b.value = ''; b.style.height = ''; }
    void this.claude.ask(t, 'typed');
  }

  protected dragging = signal(false);

  protected fileIcon(kind: string): string {
    return kind === 'pdf' ? 'picture_as_pdf' : kind === 'sheet' ? 'table_chart' : kind === 'picture' ? 'image' : 'description';
  }

  protected onPick(input: HTMLInputElement): void {
    if (input.files?.length) this.claude.attach(Array.from(input.files));
    input.value = '';
  }

  protected onDrag(e: DragEvent, on: boolean): void {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    this.dragging.set(on);
  }

  protected onDragLeave(e: DragEvent): void {
    const to = e.relatedTarget as Node | null;
    if (!to || !(e.currentTarget as HTMLElement).contains(to)) this.dragging.set(false);
  }

  protected onDrop(e: DragEvent): void {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    this.dragging.set(false);
    this.claude.attach(Array.from(e.dataTransfer.files));
  }

  protected sendStarter(key: string): void { this.send(this.i18n.t(key)); }

  protected confirm(): void { void this.claude.confirm(); }

  protected newChat(): void { if (!this.claude.busy()) this.claude.reset(); }

  /** Enter sends; Shift+Enter starts a new line. */
  protected onEnter(e: Event): void {
    const k = e as KeyboardEvent;
    if (k.shiftKey || k.isComposing) return;
    e.preventDefault();
    this.send(this.draft());
  }

  /** The box grows with the text, up to a few lines. */
  protected onInput(b: HTMLTextAreaElement): void {
    this.draft.set(b.value);
    b.style.height = 'auto';
    b.style.height = Math.min(b.scrollHeight, 128) + 'px';
  }

  protected onEscape(): void {
    if (this.claude.chatOpen() && !this.claude.busy() && !this.claude.awaitingConfirm()) this.claude.chatOpen.set(false);
  }

  /**
   * A step's arguments as short lines to check before confirming: names in words, ids shortened,
   * and "$2.id" (what step 2 creates) said as such.
   */
  protected argLines(args: Record<string, unknown>): { key: string; value: string }[] {
    this.i18n.currentLang();
    return Object.entries(args ?? {})
      .filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
      .slice(0, 24)
      .map(([k, v]) => ({ key: words(k), value: clip(this.valueText(v), 300) }));
  }

  private valueText(v: unknown): string {
    if (typeof v === 'string') {
      const ref = v.match(/^\$(\d+)(?:\.[A-Za-z0-9_.]+)?$/);
      if (ref) return this.i18n.t('nx.aichat.fromStep', { n: ref[1] });
      return v.replace(UUIDS, id => id.slice(0, 8) + '…');
    }
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return v.map(x => this.valueText(x)).join(' ; ');
    if (v && typeof v === 'object') {
      return Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== '')
        .map(([k, x]) => `${words(k)} ${this.valueText(x)}`).join(', ');
    }
    return '';
  }

  /** The server reports English labels for Bento's tools; known ones are shown in the person's language. */
  protected stepLabel(label: string): string {
    this.i18n.currentLang();
    const key = 'nx.claude.tool.' + label.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');
    const t = this.i18n.t(key);
    return t === key ? label : t;
  }
}
