import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CalendarApi, GoogleCalendarStatus } from '../../services/domains/calendar.service';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { errorDetail } from '../bank/bank-labels';

/**
 * Calendar → Google Calendar: which mailbox is connected, when it last synchronised, and connect / disconnect.
 * Connecting sends the administrator to Google's own consent page; Bento never sees the mailbox password.
 */
@Component({
  selector: 'app-calendar-google-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [width]="480" [title]="'nx.cal.g.title' | translate" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      @if (status(); as s) {
        @if (!s.configured) {
          <p class="flex items-start gap-2 text-[13px]"><app-icon class="flex-none text-secondary" name="info" [size]="18" /><span>{{ 'nx.cal.g.notConfigured' | translate }}</span></p>
        } @else if (s.status === 'CONNECTED' || s.status === 'NEEDS_RECONNECT') {
          <dl class="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
            <dt class="text-secondary">{{ 'nx.cal.g.mailbox' | translate }}</dt>
            <dd class="m-0 truncate font-medium" dir="ltr">{{ s.email || '—' }}</dd>
            <dt class="text-secondary">{{ 'nx.cal.g.state' | translate }}</dt>
            <dd class="m-0">
              @if (s.status === 'CONNECTED') { <span class="chip chip-pos">{{ 'nx.cal.g.connected' | translate }}</span> }
              @else { <span class="chip chip-neg">{{ 'nx.cal.g.needsReconnect' | translate }}</span> }
            </dd>
            <dt class="text-secondary">{{ 'nx.cal.g.lastSync' | translate }}</dt>
            <dd class="m-0">
              @if (s.lastSyncAt) {
                <span class="num">{{ when(s.lastSyncAt) }}</span>
                @if (s.lastSyncOk === false) { <span class="ms-1 text-danger">{{ 'nx.cal.g.syncFailed' | translate }}</span> }
              } @else { {{ 'nx.cal.g.never' | translate }} }
            </dd>
            @if (s.pending > 0) {
              <dt class="text-secondary">{{ 'nx.cal.g.pending' | translate }}</dt>
              <dd class="num m-0">{{ s.pending }}</dd>
            }
          </dl>
          @if (s.lastSyncOk === false && s.lastSyncError) { <p class="mt-2 text-[12px] text-danger" role="alert">{{ s.lastSyncError }}</p> }
          @if (s.status === 'NEEDS_RECONNECT') { <p class="mt-3 text-[13px]">{{ 'nx.cal.g.reconnectText' | translate }}</p> }
          <p class="mt-3 text-[12px] text-secondary">{{ 'nx.cal.g.what' | translate }}</p>
        } @else {
          <p class="text-[13px]">{{ 'nx.cal.g.intro' | translate }}</p>
          <p class="mt-2 text-[12px] text-secondary">{{ 'nx.cal.g.what' | translate }}</p>
        }

        @if (s.configured && !canAdmin()) { <p class="mt-3 text-[12px] text-secondary">{{ 'nx.cal.g.adminOnly' | translate }}</p> }

        <div class="mt-4 flex flex-wrap justify-end gap-1">
          @if (s.configured && canAdmin() && (s.status === 'CONNECTED' || s.status === 'NEEDS_RECONNECT')) {
            <button type="button" class="btn btn-ghost me-auto text-danger" [disabled]="busy()" (click)="disconnect()">{{ 'nx.cal.g.disconnect' | translate }}</button>
          }
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.common.close' | translate }}</button>
          @if (s.configured && s.status === 'CONNECTED' && canWrite()) {
            <button type="button" class="btn btn-black" [disabled]="busy()" (click)="sync()"><app-icon name="sync" [size]="18" />{{ 'nx.cal.g.syncNow' | translate }}</button>
          }
          @if (s.configured && canAdmin() && s.status !== 'CONNECTED') {
            <button type="button" class="btn btn-black" [disabled]="busy()" (click)="connect()">
              <app-icon name="link" [size]="18" />{{ (s.status === 'NEEDS_RECONNECT' ? 'nx.cal.g.reconnect' : 'nx.cal.g.connect') | translate }}</button>
          }
        </div>
      } @else {
        <div class="skeleton h-24 w-full" role="status" [attr.aria-label]="'nx.common.loading' | translate"></div>
      }
    </app-dialog>
  `,
})
export class CalendarGoogleDialogComponent {
  private api = inject(CalendarApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly status = input<GoogleCalendarStatus | null>(null);
  /** Connecting and disconnecting the mailbox is the administrator's. */
  readonly canAdmin = input(false);
  readonly canWrite = input(false);
  /** The account changed or a synchronisation ran: the calendar takes the new status and reloads. */
  readonly changed = output<GoogleCalendarStatus>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);

  protected when(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }

  /** Leaves for Google's consent page; Google sends the browser back to /calendar with a code. */
  protected async connect(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const { url } = await firstValueFrom(this.api.connectUrl());
      window.location.assign(url);
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.cal.loadError'), { type: 'error' });
      this.busy.set(false);
    }
  }

  async sync(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const s = await firstValueFrom(this.api.sync());
      this.changed.emit(s);
      if (s.lastSyncOk === false) this.toast.show(s.lastSyncError || this.i18n.t('nx.cal.g.syncFailed'), { type: 'error' });
      else this.toast.show(this.i18n.t('nx.cal.g.synced'), { type: 'success' });
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.cal.loadError'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async disconnect(): Promise<void> {
    if (this.busy()) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.cal.g.disconnectTitle'), message: this.i18n.t('nx.cal.g.disconnectText'),
      confirmLabel: this.i18n.t('nx.cal.g.disconnect'), cancelLabel: this.i18n.t('nx.common.cancel'), danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      this.changed.emit(await firstValueFrom(this.api.disconnect()));
      this.toast.show(this.i18n.t('nx.cal.g.disconnected'), { type: 'success' });
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.cal.loadError'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }
}
