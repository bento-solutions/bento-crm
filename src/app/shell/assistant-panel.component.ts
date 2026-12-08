import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import {
  AssistantApi, AssistantProposal, ChatMessage, ReminderInvoice, ReminderProposalParams, TaskProposalParams,
} from '../services/domains/assistant.service';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';

type ProposalState = 'pending' | 'busy' | 'done' | 'dismissed';

interface ProposalCard {
  proposal: AssistantProposal;
  state: ProposalState;
}

interface Turn extends ChatMessage {
  proposals?: ProposalCard[];
  lookedUp?: string[];
  failed?: boolean;
}

const STARTERS = ['assistant.starter.owed', 'assistant.starter.supplierBills', 'assistant.starter.toCheck'];

/**
 * The AI assistant: a side panel opened from the account menu, or the Overview's Assistant tab
 * (`inline`). The whole conversation is sent on each question (it lives only in this session).
 * The assistant never acts by itself: anything it proposes (a task, payment reminders) shows as
 * a card the person confirms or dismisses here. Logic and API calls carried over from bento-crm.
 */
@Component({
  selector: 'app-assistant-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, IconComponent],
  host: { '[class]': 'inline() ? "flex min-h-0 flex-1 flex-col" : "contents"' },
  template: `
    @if (open()) {
      <aside role="dialog" aria-modal="false" aria-labelledby="assistant-title"
        [class]="inline() ? 'card flex min-h-[520px] flex-1 flex-col' : 'fixed bottom-[calc(8px+var(--voice-h,0px))] end-2 top-2 z-50 flex w-[min(440px,calc(100vw-1rem))] flex-col rounded-[20px] bg-surface shadow-pop'">
        <header class="flex flex-none items-center justify-between gap-2 px-5 pb-3 pt-5">
          <h2 id="assistant-title" class="card-title flex items-center gap-2">
            <app-icon name="chat_bubble" class="text-secondary" />{{ 'assistant.title' | translate }}
          </h2>
          <div class="flex items-center gap-1">
            @if (turns().length) {
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reset()">{{ 'assistant.newChat' | translate }}</button>
            }
            @if (!inline()) {
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="closed.emit()" [attr.aria-label]="'assistant.close' | translate"><app-icon name="close" [size]="18" /></button>
            }
          </div>
        </header>

        <div #scroller class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-3" aria-live="polite">
          @if (enabled() === false) {
            <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]"><app-icon name="info" [size]="18" class="flex-none" />{{ 'assistant.notSetUp' | translate }}</p>
          } @else if (enabled() === null) {
            <div class="grid gap-2 py-4" role="status" [attr.aria-label]="'nx.common.loading' | translate">
              <div class="skeleton h-4 w-3/4"></div><div class="skeleton h-10 w-full"></div><div class="skeleton h-10 w-full"></div>
            </div>
          } @else {
            @if (!turns().length) {
              <p class="text-[13px] text-secondary">{{ 'assistant.intro' | translate }}</p>
              <div class="flex flex-col gap-1.5">
                @for (s of starters; track s) {
                  <button type="button" class="btn btn-white h-auto min-h-10 justify-start whitespace-normal py-2 text-start" [disabled]="busy()" (click)="sendStarter(s)">{{ s | translate }}</button>
                }
              </div>
            }
            @for (t of turns(); track $index) {
              @if (t.role === 'user') {
                <div class="flex justify-end">
                  <div class="max-w-[85%] whitespace-pre-wrap break-words rounded-[14px] bg-black px-3.5 py-2 text-[13px] text-white">{{ t.content }}</div>
                </div>
              } @else {
                <div class="grid justify-items-start gap-2">
                  <div class="max-w-[95%] whitespace-pre-wrap break-words rounded-[14px] bg-white px-3.5 py-2 text-[13px]" [class.text-danger]="t.failed">{{ t.content }}</div>
                  @if (t.lookedUp?.length) {
                    <p class="text-[11px] text-secondary">{{ 'assistant.lookedUp' | translate: { what: t.lookedUp!.join(', ') } }}</p>
                  }
                  @for (c of t.proposals ?? []; track $index) {
                    <div class="tile-white grid w-full gap-2 p-3">
                      @if (c.proposal.kind === 'task') {
                        <div class="flex items-center gap-2 text-[13px] font-semibold"><app-icon name="task_alt" [size]="16" class="text-secondary" />{{ 'assistant.proposeTask' | translate }}</div>
                        <p class="text-[13px]">{{ taskParams(c).title }}</p>
                        <p class="num text-[12px] text-secondary">
                          {{ 'assistant.priority' | translate }}: {{ ('assistant.priorityValue.' + taskPriority(c)) | translate }}
                          @if (taskParams(c).due_date) { · {{ 'assistant.due' | translate: { date: shortDate(taskParams(c).due_date!) } }} }
                          @if (contactName(taskParams(c).contact_id); as name) { · {{ name }} }
                        </p>
                      } @else {
                        <div class="flex items-center gap-2 text-[13px] font-semibold"><app-icon name="notifications_active" [size]="16" class="text-secondary" />{{ 'assistant.proposeReminders' | translate }}</div>
                        <p class="text-[13px]">{{ 'assistant.remindersText' | translate: { n: reminderInvoices(c).length, channel: reminderParams(c).channel || 'email' } }}</p>
                        <ul class="m-0 grid list-none gap-1 p-0">
                          @for (i of reminderInvoices(c).slice(0, 5); track i.id) {
                            <li class="flex items-baseline justify-between gap-2 text-[12px]">
                              <span class="min-w-0 truncate">{{ i.invoice_number || '—' }} · {{ i.customer_name || '—' }}</span>
                              <span class="num whitespace-nowrap text-secondary">{{ amount(i.owed) }}@if (i.due_date) { · {{ shortDate(i.due_date) }} }</span>
                            </li>
                          }
                        </ul>
                        @if (reminderInvoices(c).length > 5) {
                          <p class="text-[12px] text-secondary">{{ 'assistant.remindersMore' | translate: { n: reminderInvoices(c).length - 5 } }}</p>
                        }
                      }
                      @switch (c.state) {
                        @case ('done') { <span class="chip chip-pos justify-self-start">{{ 'assistant.done' | translate }}</span> }
                        @case ('dismissed') { <span class="chip chip-neutral justify-self-start">{{ 'assistant.dismissed' | translate }}</span> }
                        @default {
                          @if (c.proposal.kind === 'invoice_reminders' && !reminderInvoices(c).length) {
                            <p class="text-[12px] text-secondary">{{ 'assistant.remindersNothing' | translate }}</p>
                          } @else if (allowed(c)) {
                            <div class="flex gap-2">
                              <button type="button" class="btn btn-black btn-sm" [disabled]="c.state === 'busy'" (click)="confirmProposal(c)">{{ 'assistant.confirm' | translate }}</button>
                              <button type="button" class="btn btn-ghost btn-sm" [disabled]="c.state === 'busy'" (click)="dismiss(c)">{{ 'assistant.dismiss' | translate }}</button>
                            </div>
                          } @else {
                            <p class="text-[12px] text-secondary">{{ 'assistant.noRight' | translate }}</p>
                          }
                        }
                      }
                    </div>
                  }
                </div>
              }
            }
            @if (busy()) {
              <div class="flex items-center gap-1 px-3 py-2" role="status">
                <span class="size-2 animate-pulse rounded-full bg-bar-dark"></span>
                <span class="size-2 animate-pulse rounded-full bg-bar-dark [animation-delay:150ms]"></span>
                <span class="size-2 animate-pulse rounded-full bg-bar-dark [animation-delay:300ms]"></span>
                <span class="ms-2 text-[12px] text-secondary">{{ 'assistant.thinking' | translate }}</span>
              </div>
            }
          }
        </div>

        @if (enabled()) {
          <form class="flex flex-none items-end gap-2 px-5 pb-5 pt-3" (ngSubmit)="send(draft)">
            <textarea #box class="field min-h-[58px] flex-1 resize-none" rows="2" name="message" [(ngModel)]="draft" maxlength="4000"
              [placeholder]="'assistant.placeholder' | translate" [attr.aria-label]="'assistant.placeholder' | translate"
              (keydown.enter)="onEnter($event)"></textarea>
            <button type="submit" class="btn btn-black btn-icon h-[58px] w-11 flex-none" [disabled]="busy() || !draft.trim()" [attr.aria-label]="'assistant.send' | translate">
              <app-icon name="send" class="rtl:-scale-x-100" />
            </button>
          </form>
        }
      </aside>
    }
  `,
})
export class AssistantPanelComponent {
  private api = inject(AssistantApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  open = input(false);
  closed = output<void>();
  /** New front end: rendered as a card inside a page (Overview › Assistant) instead of a floating side panel. */
  inline = input(false);

  private scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly starters = STARTERS;
  /** null while the status is being checked. */
  enabled = signal<boolean | null>(null);
  turns = signal<Turn[]>([]);
  busy = signal(false);
  draft = '';
  private statusChecked = false;

  constructor() {
    effect(() => {
      if (this.open() && !this.statusChecked) {
        this.statusChecked = true;
        this.api.status().subscribe({
          next: s => this.enabled.set(!!s?.enabled),
          error: () => this.enabled.set(false),
        });
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open() && !this.inline()) this.closed.emit();
  }

  onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey) return;
    e.preventDefault();
    this.send(this.draft);
  }

  sendStarter(key: string): void {
    this.send(this.i18n.t(key));
  }

  reset(): void {
    this.turns.set([]);
    this.draft = '';
  }

  send(text: string): void {
    const content = (text ?? '').trim();
    if (!content || this.busy()) return;
    this.draft = '';
    this.turns.update(t => [...t, { role: 'user', content }]);
    const messages: ChatMessage[] = this.turns().filter(t => !t.failed).map(t => ({ role: t.role, content: t.content }));
    this.busy.set(true);
    this.scrollDown();
    this.api.chat(messages).subscribe({
      next: r => {
        this.busy.set(false);
        this.turns.update(t => [...t, {
          role: 'assistant', content: r.reply ?? '',
          lookedUp: r.lookedUp ?? [],
          proposals: (r.proposals ?? []).filter(p => p.kind === 'task' || p.kind === 'invoice_reminders')
            .map(p => ({ proposal: p, state: 'pending' as ProposalState })),
        }]);
        this.scrollDown();
      },
      error: (e: { status?: number; error?: { detail?: string } }) => {
        this.busy.set(false);
        if (e?.status === 409) {
          this.enabled.set(false);
          return;
        }
        this.turns.update(t => [...t, { role: 'assistant', content: e?.error?.detail || this.i18n.t('assistant.error'), failed: true }]);
        this.scrollDown();
      },
    });
  }

  private scrollDown(): void {
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  // Proposals
  taskParams(c: ProposalCard): TaskProposalParams {
    return c.proposal.params as TaskProposalParams;
  }

  reminderParams(c: ProposalCard): ReminderProposalParams {
    return c.proposal.params as ReminderProposalParams;
  }

  /** Only invoices the server checked: a proposal without that list names nothing to send. */
  reminderInvoices(c: ProposalCard): ReminderInvoice[] {
    return this.reminderParams(c).invoices ?? [];
  }

  amount(v?: number | null): string {
    return v == null ? '—' : Number(v).toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
  }

  taskPriority(c: ProposalCard): string {
    const p = (this.taskParams(c).priority ?? 'MEDIUM').toUpperCase();
    return ['URGENT', 'MEDIUM', 'LOW'].includes(p) ? p : 'MEDIUM';
  }

  contactName(id?: string | null): string | null {
    return id ? this.state.partners().find(p => p.id === id)?.name ?? null : null;
  }

  allowed(c: ProposalCard): boolean {
    return c.proposal.kind === 'task' ? this.state.hasAuthority('TASKS_CREATE') : this.state.hasAuthority('INVOICES_WRITE');
  }

  dismiss(c: ProposalCard): void {
    this.setState(c, 'dismissed');
  }

  confirmProposal(c: ProposalCard): void {
    this.setState(c, 'busy');
    const done = (key: string, params?: Record<string, string | number>) => {
      this.setState(c, 'done');
      this.toast.show(this.i18n.t(key, params), { type: 'success' });
    };
    const fail = (e: { error?: { detail?: string } }) => {
      this.setState(c, 'pending');
      this.toast.show(e?.error?.detail || this.i18n.t('assistant.actionError'), { type: 'error' });
    };
    if (c.proposal.kind === 'task') {
      const p = this.taskParams(c);
      const me = this.state.currentUserId();
      const body: Record<string, unknown> = {
        title: p.title, priority: this.taskPriority(c), status: 'TODO',
        // The API needs who assigned it; the person confirming takes it on.
        assignedByUserId: me, assignedToUserId: me,
      };
      if (p.due_date) body['dueDate'] = p.due_date;
      if (p.contact_id) {
        body['relatedEntityType'] = 'PARTNER';
        body['relatedEntityId'] = p.contact_id;
      }
      this.api.createTask(body).subscribe({ next: () => done('assistant.taskCreated'), error: fail });
    } else {
      const p = this.reminderParams(c);
      const ids = this.reminderInvoices(c).map(i => i.id);
      if (!ids.length) {
        this.setState(c, 'pending');
        return;
      }
      this.api.sendReminders(ids, p.channel).subscribe({
        next: r => {
          const sent = r?.sent ?? 0;
          if (sent > 0) {
            done('assistant.remindersSent', { n: sent });
          } else {
            this.setState(c, 'pending');
            this.toast.show(this.i18n.t('assistant.remindersNoneSent'), { type: 'error' });
          }
        },
        error: fail,
      });
    }
  }

  private setState(c: ProposalCard, state: ProposalState): void {
    c.state = state;
    // New array references so the view refreshes (zoneless, signal-driven).
    this.turns.update(t => t.map(turn => turn.proposals?.includes(c) ? { ...turn, proposals: [...turn.proposals] } : turn));
  }

  shortDate(iso: string): string {
    const d = new Date(iso.slice(0, 10) + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR');
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Voice only clears the conversation; a question is always typed or picked by the person. */
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'assistant.reset': () => { if (!this.busy()) this.reset(); },
  }, true));
}
