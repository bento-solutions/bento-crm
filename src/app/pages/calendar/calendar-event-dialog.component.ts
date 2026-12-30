import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CalendarApi, CalendarEvent, CalendarEventRequest, CalendarGuest } from '../../services/domains/calendar.service';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { RelatedEntityPickerComponent } from '../../shared/related-entity-picker.component';
import { EntityLink, isLinked } from '../../shared/related-entity.model';
import { errorDetail } from '../bank/bank-labels';
import { addDays, isoDay, parseDay, parseGuests, timeOf, toInstant } from './calendar-core';

/** What opens the dialog: an event to change, or a day (and a title, when it was said) for a new one. */
export interface EventDraft {
  event: CalendarEvent | null;
  day: string;
  /** Hour of the day a new event starts at, when a time slot was picked. */
  hour?: number;
  title?: string;
}

/** The kinds of record an event can be about: a deal, or a partner of any type. */
const LINK_KINDS = ['DEAL', 'CUSTOMER', 'PROSPECT', 'LEAD', 'VENDOR'] as const;

/**
 * Calendar → an event: title, all day or from/to, location, description, guests and the partner or deal it is about.
 * Someone who may only read the calendar sees the same form, locked.
 */
@Component({
  selector: 'app-calendar-event-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, ToggleComponent, RelatedEntityPickerComponent],
  template: `
    <app-dialog [open]="true" [width]="560" [title]="(draft().event ? 'nx.cal.e.edit' : 'nx.cal.e.new') | translate"
      [subtitle]="subtitle()" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <form (ngSubmit)="save()">
        <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0" [disabled]="busy() || !canWrite()">
          <label class="block"><span class="field-label">{{ 'nx.cal.e.title' | translate }}</span>
            <input type="text" name="title" class="field" maxlength="300" [(ngModel)]="title" [class.field-invalid]="tried() && !title.trim()" cdkFocusInitial />
          </label>

          <div class="flex items-center gap-2">
            <app-toggle [checked]="allDay()" (checkedChange)="allDay.set($event)" [label]="'nx.cal.allDay' | translate" [disabled]="busy() || !canWrite()" />
            <span class="text-[13px]">{{ 'nx.cal.allDay' | translate }}</span>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <label class="block min-w-0"><span class="field-label">{{ 'nx.cal.e.start' | translate }}</span>
              <input type="date" name="startDay" class="field num" [(ngModel)]="startDay" (ngModelChange)="startMoved()" /></label>
            @if (!allDay()) {
              <label class="block min-w-0"><span class="field-label">{{ 'nx.cal.e.time' | translate }}</span>
                <input type="time" name="startTime" class="field num" [(ngModel)]="startTime" (ngModelChange)="startMoved()" /></label>
            } @else { <span></span> }
            <label class="block min-w-0"><span class="field-label">{{ 'nx.cal.e.end' | translate }}</span>
              <input type="date" name="endDay" class="field num" [(ngModel)]="endDay" [min]="startDay" [class.field-invalid]="tried() && backwards()" /></label>
            @if (!allDay()) {
              <label class="block min-w-0"><span class="field-label">{{ 'nx.cal.e.time' | translate }}</span>
                <input type="time" name="endTime" class="field num" [(ngModel)]="endTime" [class.field-invalid]="tried() && backwards()" /></label>
            }
          </div>
          @if (tried() && backwards()) { <p class="field-error" role="alert">{{ 'nx.cal.e.endBeforeStart' | translate }}</p> }

          <label class="block"><span class="field-label">{{ 'nx.cal.e.location' | translate }}</span>
            <input type="text" name="location" class="field" maxlength="500" [(ngModel)]="location" /></label>

          <label class="block"><span class="field-label">{{ 'nx.cal.e.description' | translate }}</span>
            <textarea name="description" class="field" rows="3" maxlength="8000" [(ngModel)]="description"></textarea></label>

          <div>
            <label class="block"><span class="field-label">{{ 'nx.cal.e.guests' | translate }}</span>
              <span class="flex gap-1">
                <input type="text" name="guestText" class="field min-w-0 flex-1" inputmode="email" autocomplete="off" [(ngModel)]="guestText"
                  [placeholder]="'nx.cal.e.guestsPh' | translate" (keydown.enter)="$event.preventDefault(); addGuests()" (blur)="addGuests()" />
                <button type="button" class="btn btn-white h-[42px]" (click)="addGuests()">{{ 'nx.cal.e.addGuest' | translate }}</button>
              </span></label>
            @if (guestError()) { <p class="field-error mt-1" role="alert">{{ 'nx.cal.e.badGuest' | translate: { value: guestError() } }}</p> }
            @if (guests().length) {
              <ul class="m-0 mt-2 flex list-none flex-wrap gap-1 p-0">
                @for (g of guests(); track g.email) {
                  <li class="chip chip-neutral h-7 gap-1.5 ps-2.5 pe-1">
                    <span class="max-w-52 truncate" [title]="g.email">{{ g.name || g.email }}</span>
                    @if (g.response && g.response !== 'needsAction') {
                      <span class="font-normal" [class]="g.response === 'declined' ? 'text-danger' : g.response === 'accepted' ? 'text-conf-high' : 'text-conf-mid'">{{ ('nx.cal.e.resp.' + g.response) | translate }}</span>
                    }
                    @if (canWrite()) {
                      <button type="button" class="grid size-5 place-items-center rounded-full border-0 bg-transparent p-0 text-secondary" (click)="removeGuest(g.email)"
                        [attr.aria-label]="'nx.cal.e.removeGuest' | translate: { email: g.email }"><app-icon name="close" [size]="14" /></button>
                    }
                  </li>
                }
              </ul>
            }
            <p class="mt-1 text-[12px] text-secondary">{{ (googleConnected() ? 'nx.cal.e.guestsHint.connected' : 'nx.cal.e.guestsHint.local') | translate }}</p>
          </div>

          <app-related-entity-picker [link]="link()" (linkChange)="link.set($event)" [label]="'nx.cal.e.link' | translate" [kindKeys]="linkKinds" />
        </fieldset>

        @if (draft().event; as e) {
          <p class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-secondary">
            <span class="inline-flex items-center gap-1" [class.text-danger]="e.sync === 'ERROR'">
              <app-icon [name]="e.sync === 'SYNCED' ? 'cloud_done' : e.sync === 'LOCAL' ? 'cloud_off' : e.sync === 'ERROR' ? 'error' : 'cloud_upload'" [size]="16" />
              {{ ('nx.cal.e.sync.' + e.sync) | translate }}@if (e.syncError && e.sync !== 'SYNCED') {<span>: {{ e.syncError }}</span>}
            </span>
            @if (e.origin === 'GOOGLE') { <span>{{ 'nx.cal.e.fromGoogle' | translate }}</span> }
            @if (e.googleLink) { <a class="font-medium text-black underline" [href]="e.googleLink" target="_blank" rel="noopener noreferrer">{{ 'nx.cal.e.openGoogle' | translate }}</a> }
          </p>
        }

        <div class="mt-4 flex flex-wrap justify-end gap-1">
          @if (draft().event && canWrite()) {
            <button type="button" class="btn btn-ghost me-auto text-danger" [disabled]="busy()" (click)="remove()"><app-icon name="delete" [size]="18" />{{ 'nx.common.delete' | translate }}</button>
          }
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ (canWrite() ? 'nx.common.cancel' : 'nx.common.close') | translate }}</button>
          @if (canWrite()) {
            <button type="submit" class="btn btn-black" [disabled]="busy()"><app-icon name="check" [size]="18" />{{ 'nx.common.save' | translate }}</button>
          }
        </div>
      </form>
    </app-dialog>
  `,
})
export class CalendarEventDialogComponent implements OnInit {
  private api = inject(CalendarApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly draft = input.required<EventDraft>();
  readonly canWrite = input(false);
  readonly googleConnected = input(false);
  /** Saved or deleted: the calendar reloads. */
  readonly changed = output<void>();
  readonly closed = output<void>();

  protected readonly linkKinds = LINK_KINDS;
  protected title = '';
  protected location = '';
  protected description = '';
  protected startDay = '';
  protected endDay = '';
  protected startTime = '09:00';
  protected endTime = '10:00';
  protected guestText = '';
  protected readonly allDay = signal(false);
  protected readonly guests = signal<CalendarGuest[]>([]);
  protected readonly guestError = signal('');
  protected readonly link = signal<EntityLink>({});
  protected readonly busy = signal(false);
  protected readonly tried = signal(false);

  protected readonly subtitle = computed(() => this.draft().event?.relatedName ?? '');

  ngOnInit(): void {
    const d = this.draft();
    const e = d.event;
    if (!e) {
      this.title = d.title ?? '';
      this.startDay = this.endDay = d.day;
      // A time that was picked on the grid; else the next full hour today, nine o'clock on another day.
      const now = new Date();
      const hour = d.hour ?? (d.day === isoDay(now) ? Math.min(22, now.getHours() + 1) : 9);
      this.startTime = `${String(hour).padStart(2, '0')}:00`;
      this.endTime = hour >= 23 ? '23:59' : `${String(hour + 1).padStart(2, '0')}:00`;
      return;
    }
    this.title = e.title;
    this.location = e.location ?? '';
    this.description = e.description ?? '';
    this.allDay.set(e.allDay);
    this.guests.set(e.guests ?? []);
    this.link.set({ relatedEntityType: e.relatedEntityType ?? null, relatedEntityId: e.relatedEntityId ?? null });
    if (e.allDay && e.startDate) {
      this.startDay = e.startDate;
      this.endDay = e.endDate || e.startDate;
    } else {
      const start = new Date(e.start);
      const end = new Date(e.end);
      this.startDay = isoDay(start);
      this.endDay = isoDay(end);
      this.startTime = timeOf(start);
      this.endTime = timeOf(end);
    }
  }

  /** Moving the start keeps the end from falling before it. */
  protected startMoved(): void {
    if (this.endDay < this.startDay) this.endDay = this.startDay;
    if (!this.allDay() && this.endDay === this.startDay && this.endTime <= this.startTime) {
      const [h, m] = this.startTime.split(':').map(Number);
      if (h >= 23) { this.endDay = isoDay(addDays(parseDay(this.startDay), 1)); this.endTime = `00:${String(m).padStart(2, '0')}`; }
      else this.endTime = `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  protected backwards(): boolean {
    if (!this.startDay || !this.endDay) return true;
    if (this.allDay()) return this.endDay < this.startDay;
    return !this.startTime || !this.endTime || toInstant(this.endDay, this.endTime) < toInstant(this.startDay, this.startTime);
  }

  /** Takes what is typed in the guests field; returns false when part of it is not an address. */
  protected addGuests(): boolean {
    const { emails, invalid } = parseGuests(this.guestText);
    if (emails.length) this.guests.update(list => [...list, ...emails.filter(e => !list.some(g => g.email === e)).map(email => ({ email }))]);
    this.guestText = invalid.join(' ');
    this.guestError.set(invalid[0] ?? '');
    return !invalid.length;
  }

  protected removeGuest(email: string): void {
    this.guests.update(list => list.filter(g => g.email !== email));
  }

  protected async save(): Promise<void> {
    if (this.busy() || !this.canWrite()) return;
    this.tried.set(true);
    if (!this.addGuests() || !this.title.trim() || this.backwards()) return;
    const allDay = this.allDay();
    const link = this.link();
    const body: CalendarEventRequest = {
      title: this.title.trim(),
      description: this.description.trim() || null,
      location: this.location.trim() || null,
      allDay,
      start: allDay ? null : toInstant(this.startDay, this.startTime),
      end: allDay ? null : toInstant(this.endDay, this.endTime),
      startDate: allDay ? this.startDay : null,
      endDate: allDay ? this.endDay : null,
      guests: this.guests().map(g => ({ email: g.email, name: g.name ?? null })),
      relatedEntityType: isLinked(link) ? (link.relatedEntityType as 'PARTNER' | 'DEAL') : null,
      relatedEntityId: isLinked(link) ? link.relatedEntityId : null,
    };
    this.busy.set(true);
    try {
      const saved = await firstValueFrom(this.api.save(body, this.draft().event?.id));
      // Saved in Bento either way; say so when Google did not take it.
      if (saved.sync === 'PENDING' || saved.sync === 'ERROR') this.toast.show(this.i18n.t('nx.cal.e.savedNotSent'), { type: 'warning' });
      else this.toast.show(this.i18n.t('nx.cal.e.saved'), { type: 'success' });
      this.changed.emit();
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.cal.loadError'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const e = this.draft().event;
    if (!e || this.busy()) return;
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.cal.e.deleteTitle'),
      message: this.i18n.t(e.sync === 'LOCAL' ? 'nx.cal.e.deleteText.local' : 'nx.cal.e.deleteText.connected'),
      confirmLabel: this.i18n.t('nx.common.delete'), cancelLabel: this.i18n.t('nx.common.cancel'), danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.remove(e.id));
      this.toast.show(this.i18n.t('nx.cal.e.deleted'), { type: 'success' });
      this.changed.emit();
    } catch (err) {
      this.toast.show(errorDetail(err) || this.i18n.t('nx.cal.loadError'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }
}
