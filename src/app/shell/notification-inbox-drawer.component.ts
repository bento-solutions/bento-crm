import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { DrawerComponent } from '../kit/drawer.component';
import { IconComponent } from '../kit/icon.component';
import { AvatarComponent } from '../kit/avatar.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';

/** The side drawer with two lists: notifications and inbox messages. Logic carried over from bento-crm. */
@Component({
  selector: 'app-notification-inbox-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, DrawerComponent, IconComponent, AvatarComponent, EmptyStateComponent, SegmentedComponent],
  template: `
    <app-drawer [open]="open()" [title]="heading()" [closeLabel]="'notifications.close' | translate" (closed)="closeDrawer()">
      <div head class="flex flex-wrap items-center gap-2.5">
        <app-icon [name]="drawerType() === 'notifications' ? 'notifications' : 'mail'" />
        <h2 class="card-title" id="drawer-title">{{ heading() }}</h2>
        @if (unreadCount() > 0) {
          <span class="chip chip-neutral num">{{ 'nx.msc.drawer.newCount' | translate: { n: unreadCount() } }}</span>
          <button type="button" class="btn btn-white btn-sm ms-auto" (click)="markAllRead()">{{ 'nx.alerts.markAllRead' | translate }}</button>
        }
      </div>

      <!-- Tab switcher (the old floating buttons) -->
      <app-segmented class="mb-2" [options]="tabs()" [value]="drawerType()" (valueChange)="switchTo($event === 'inbox' ? 'inbox' : 'notifications')" />

      @if (drawerType() === 'notifications') {
        <!-- Notifications list -->
        @if (loading()) {
          <p class="px-3 py-8 text-center text-[13px] font-semibold text-secondary" role="status">{{ 'nx.msc.drawer.loading' | translate }}</p>
        } @else if (loadError()) {
          <app-empty-state icon="cloud_off" [compact]="true" [title]="'nx.msc.drawer.loadFailed' | translate">
            <button type="button" class="btn btn-white btn-sm" (click)="retry()">{{ 'nx.common.retry' | translate }}</button>
          </app-empty-state>
        }
        @for (notif of notifications(); track notif.id) {
          <button type="button" class="arow w-full border-0 text-start" [class]="notif.read ? 'bg-transparent' : 'bg-white'" (click)="openNotification(notif.id)">
            <span class="arow-icon" [class]="notifIconBg(notif.type) || (notif.read ? 'bg-white' : '')"><app-icon [name]="notifIcon(notif.type)" [size]="18" [class]="notifIconColor(notif.type)" /></span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="arow-title truncate" [class.font-semibold]="!notif.read">{{ notif.title }}</span>
                <span class="arow-age num flex-none">{{ formatTime(notif.timestamp) }}</span>
              </span>
              <span class="arow-sub block">{{ notif.message }}</span>
            </span>
            @if (!notif.read) {
              <span class="mt-2 size-[7px] flex-none rounded-full bg-alert" role="img" [attr.aria-label]="'nx.alerts.unread' | translate"></span>
            }
          </button>
        } @empty {
          <app-empty-state icon="notifications_off" [title]="'nx.msc.drawer.noNotifications' | translate" [text]="'nx.msc.drawer.caughtUp' | translate" />
        }
      } @else {
        <!-- Inbox messages -->
        @for (msg of inboxMessages(); track msg.id) {
          <button type="button" class="arow w-full border-0 text-start" [class]="msg.read ? 'bg-transparent' : 'bg-white'" (click)="markInboxRead(msg.id)">
            <app-avatar [text]="getInitials(msg.sender)" [name]="msg.sender" [size]="36" tone="dark" />
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="arow-title truncate" [class.font-semibold]="!msg.read">{{ msg.sender }}</span>
                <span class="arow-age num flex-none">{{ formatTime(msg.timestamp) }}</span>
              </span>
              <span class="block truncate text-[12px] font-medium" [class.text-secondary]="msg.read">{{ msg.subject }}</span>
              <span class="arow-sub block truncate">{{ msg.preview }}</span>
              <span class="mt-1.5 flex items-center gap-2">
                @if (!msg.read) { <span class="chip chip-pos">{{ 'notifications.new' | translate }}</span> }
                @if (msg.hasAttachments) {
                  <span class="flex items-center gap-0.5 text-[11px] text-secondary"><app-icon name="attach_file" [size]="14" /> {{ 'nx.msc.drawer.attachment' | translate }}</span>
                }
              </span>
            </span>
          </button>
        } @empty {
          <app-empty-state icon="mail" [title]="'notifications.noMessages' | translate" [text]="'nx.msc.drawer.inboxEmpty' | translate" />
        }
      }
    </app-drawer>
  `,
})
export class NotificationInboxDrawerComponent {
  private state = inject(CrmStateService);

  drawerType = input<'notifications' | 'inbox'>('notifications');
  open = input(false);
  closed = output<void>();
  switchType = output<'notifications' | 'inbox'>();
  /** Emitted when a notification is opened so the host can close the drawer / navigate. */
  notificationOpened = output<string>();

  notifications = computed(() => this.state.notifications());
  inboxMessages = computed(() => this.state.inboxMessages());
  loading = computed(() => this.state.notificationsLoading());
  loadError = computed(() => this.state.notificationsError());

  unreadCount = computed(() =>
    this.drawerType() === 'notifications'
      ? this.state.unreadNotificationsCount()
      : this.state.unreadInboxCount()
  );

  notifUnreadCount = computed(() => this.state.unreadNotificationsCount());
  inboxUnreadCount = computed(() => this.state.unreadInboxCount());

  closeDrawer() {
    this.closed.emit();
  }

  switchTo(type: 'notifications' | 'inbox') {
    this.switchType.emit(type);
  }

  markAllRead() {
    if (this.drawerType() === 'notifications') {
      this.state.markAllNotificationsRead();
    } else {
      this.state.markAllInboxMessagesRead();
    }
  }

  markNotificationRead(id: string) {
    this.state.markNotificationRead(id);
  }

  openNotification(id: string) {
    const notif = this.state.notifications().find(n => n.id === id);
    if (notif) this.state.openNotification(notif);
    this.notificationOpened.emit(id);
  }

  retry() {
    this.state.refreshNotifications();
  }

  markInboxRead(id: string) {
    this.state.markInboxMessageRead(id);
  }

  notifIcon(type: string): string {
    switch (type) {
      case 'deal': return 'monetization_on';
      case 'lead': return 'person_add';
      case 'task': return 'task_alt';
      case 'ticket': return 'support_agent';
      case 'mention': return 'alternate_email';
      case 'whatsapp': return 'chat';
      case 'invitation': return 'group_add';
      default: return 'circle_notifications';
    }
  }

  /** Token classes of the icon tile: an invitation stands out in mint, everything else is neutral. */
  notifIconBg(type: string): string {
    return type === 'invitation' ? 'bg-primary-pale' : '';
  }

  notifIconColor(type: string): string {
    switch (type) {
      case 'deal':
      case 'lead':
      case 'task':
      case 'ticket':
      case 'mention':
      case 'whatsapp':
      case 'invitation': return 'text-black';
      default: return 'text-secondary';
    }
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0][0] || '?';
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  formatTime(timestamp: string): string {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return this.t('nx.msc.drawer.justNow');
    if (diffMins < 60) return this.t('nx.msc.drawer.minsAgo', { n: diffMins });
    if (diffHours < 24) return this.t('nx.msc.drawer.hoursAgo', { n: diffHours });
    if (diffDays < 7) return this.t('nx.msc.drawer.daysAgo', { n: diffDays });

    const lang = this.i18n.currentLang();
    return date.toLocaleDateString(lang === 'en' ? 'en-US' : lang, { month: 'short', day: 'numeric' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };

  protected heading = computed(() => this.t(this.drawerType() === 'notifications' ? 'notifications.notifications' : 'nx.pill.inbox'));
  /** The two lists with their unread counts, as the old floating switcher showed them. */
  protected tabs = computed<SegOption[]>(() => [
    { value: 'notifications', label: this.t('notifications.notifications'), count: this.notifUnreadCount() || null },
    { value: 'inbox', label: this.t('notifications.mail'), count: this.inboxUnreadCount() || null },
  ]);
}
