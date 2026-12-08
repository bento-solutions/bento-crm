import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { CrmStateService, Notification } from '../services/crm-state.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './icon.component';
import { shortAge } from './money';

const ICONS: Record<string, string> = {
  DEAL: 'handshake', LEAD: 'person_add', TASK: 'task_alt', TICKET: 'support_agent', MENTION: 'alternate_email',
  WHATSAPP: 'chat', WA_CONVERSATION: 'chat', INVITATION: 'verified_user', SUPPLIER_BILLS: 'timer', INVOICE: 'payments',
  PRODUCT: 'inventory_2', SYSTEM: 'info',
};

/**
 * Alert rows of screenshot 3. An invitation row expands to say it is accepted from the emailed link;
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
            <!-- Only the emailed link proves the invited address, so an invitation is accepted from there (bento-crm e793eaa). -->
            <p class="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-secondary"><app-icon name="mark_email_unread" [size]="16" class="flex-none" />{{ 'nx.alerts.acceptFromEmail' | translate }}</p>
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

  rows = input.required<Notification[]>();
  opened = output<void>();
  protected open = signal<string | null>(null);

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
}
