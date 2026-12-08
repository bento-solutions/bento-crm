import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { CrmStateService, Notification } from '../services/crm-state.service';
import { InvitationApiService } from '../core/services/invitation-api.service';
import { ToastService } from '../services/toast.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './icon.component';
import { shortAge } from './money';

const ICONS: Record<string, string> = {
  DEAL: 'handshake', LEAD: 'person_add', TASK: 'task_alt', TICKET: 'support_agent', MENTION: 'alternate_email',
  WHATSAPP: 'chat', WA_CONVERSATION: 'chat', INVITATION: 'verified_user', SUPPLIER_BILLS: 'timer', INVOICE: 'payments',
  PRODUCT: 'inventory_2', SYSTEM: 'info',
};

/**
 * Alert rows of screenshot 3. A row with a decision (an invitation) expands to show Accept and Decline;
 * every other row opens its record and is marked read, as the old notification drawer did.
 */
@Component({
  selector: 'app-alert-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  host: { class: 'block' },
  template: `
    @for (n of rows(); track n.id) {
      <div class="arow" [class.is-open]="open() === n.id">
        <span class="arow-icon"><app-icon [name]="icon(n)" /></span>
        <div class="min-w-0 flex-1">
          <button type="button" class="block w-full border-0 bg-transparent p-0 text-start" (click)="activate(n)" [attr.aria-expanded]="actionable(n) ? open() === n.id : null">
            <span class="arow-title block truncate">{{ n.title }}</span>
            <span class="arow-sub block truncate">{{ n.message }}</span>
          </button>
          @if (actionable(n) && open() === n.id) {
            <div class="mt-3 flex gap-2">
              <button type="button" class="btn btn-ghost btn-sm h-9 px-5" disabled [title]="'nx.alerts.declineUnavailable' | translate">{{ 'nx.alerts.decline' | translate }}</button>
              <button type="button" class="btn btn-black btn-sm h-9 px-5" (click)="accept(n)" [disabled]="busy()">{{ 'nx.alerts.accept' | translate }}</button>
            </div>
          }
        </div>
        <span class="flex flex-none items-center gap-3 pt-0.5">
          <span class="arow-age num">{{ age(n) }}</span>
          <span class="size-[7px] rounded-full" [class]="n.read ? 'bg-transparent' : 'bg-alert'" [attr.aria-label]="n.read ? null : ('nx.alerts.unread' | translate)" [attr.role]="n.read ? null : 'img'"></span>
        </span>
      </div>
    } @empty {
      <p class="px-3 py-8 text-center text-[13px] text-secondary">{{ (state.notificationsLoading() ? 'nx.common.loading' : 'nx.alerts.empty') | translate }}</p>
    }
  `,
})
export class AlertRowsComponent {
  protected state = inject(CrmStateService);
  private invitations = inject(InvitationApiService);
  private toasts = inject(ToastService);
  private i18n = inject(TranslationService);

  rows = input.required<Notification[]>();
  opened = output<void>();
  protected open = signal<string | null>(null);
  protected busy = signal(false);

  protected icon(n: Notification): string {
    return ICONS[(n.relatedEntityType || '').toUpperCase()] ?? ICONS[(n.type || '').toUpperCase()] ?? 'notifications';
  }
  protected age(n: Notification): string { return shortAge(n.timestamp); }
  protected actionable(n: Notification): boolean {
    return (n.relatedEntityType || n.type || '').toUpperCase() === 'INVITATION' && !!n.relatedId;
  }

  protected activate(n: Notification): void {
    if (this.actionable(n)) { this.open.set(this.open() === n.id ? null : n.id); return; }
    this.state.openNotification(n);
    this.opened.emit();
  }

  /** Same call and same follow-up as the invitation page's one-click accept. */
  protected accept(n: Notification): void {
    if (!n.relatedId) return;
    this.busy.set(true);
    this.invitations.acceptLoggedIn(n.relatedId).subscribe({
      next: response => {
        this.state.markNotificationRead(n.id);
        this.state.startSession(response);
        window.location.href = '/';
      },
      error: err => {
        this.busy.set(false);
        this.toasts.show(err?.error?.detail || err?.detail || this.i18n.t('nx.alerts.acceptFailed'), { type: 'error' });
      },
    });
  }
}
