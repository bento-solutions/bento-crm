import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { CrmStateService } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { identityColor } from '../../shared/ui/identity-color';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';

interface CalendarDay {
  day: number;
  dateStr: string;
  isToday: boolean;
  isPast: boolean;
  teamMembers: string[];
}

/** Month calendar of who is engaged each day (task due dates and deal meetings). Logic carried over from bento-crm. */
@Component({
  selector: 'app-partner-schedule-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  host: { class: 'flex min-h-0 flex-1 flex-col' },
  template: `
    <div class="flex min-h-0 flex-1 flex-col" [class]="bare() ? '' : 'card px-5 py-4'">
      @if (!bare()) {
        <h3 class="card-title mb-2">{{ 'dashboard.partnerSchedule' | translate }}</h3>
      }

      <div class="mb-1.5 flex items-center gap-1">
        <button type="button" class="btn btn-white btn-icon btn-sm w-7 flex-none" data-no-drag (click)="prevMonth()" [attr.aria-label]="'nx.msc.cal.prev' | translate">
          <app-icon name="chevron_left" [size]="16" class="rtl:-scale-x-100" />
        </button>
        <span class="num px-1 text-[12px] font-semibold" aria-live="polite">{{ monthLabel() }}</span>
        <button type="button" class="btn btn-white btn-icon btn-sm w-7 flex-none" data-no-drag (click)="nextMonth()" [attr.aria-label]="'nx.msc.cal.next' | translate">
          <app-icon name="chevron_right" [size]="16" class="rtl:-scale-x-100" />
        </button>
        @if (bare()) {
          <button type="button" class="btn btn-white btn-sm ms-auto h-7" data-no-drag (click)="goToday()">{{ 'nx.calendar.today' | translate }}</button>
        }
      </div>

      <div class="mb-[3px] grid grid-cols-7 gap-[3px]" aria-hidden="true">
        @for (h of dayHeaders(); track $index) {
          <span class="truncate text-center text-[11px] font-semibold text-faint">{{ h }}</span>
        }
      </div>

      <div class="grid min-h-0 flex-1 auto-rows-fr grid-cols-7 gap-[3px]">
        @for (cell of calendarDays(); track cell ? cell.dateStr : 'pad-' + $index) {
          @if (cell) {
            <div class="flex min-h-0 min-w-0 flex-col items-start gap-0.5 overflow-hidden rounded-[6px] p-1"
              [class]="cell.isToday ? 'bg-black text-white' : cell.isPast ? 'bg-tile' : 'bg-white'">
              <span class="num text-[11px] leading-[1.1]" [class]="cell.isToday ? 'font-semibold' : cell.teamMembers.length ? 'font-medium' : 'font-medium text-secondary'">{{ cell.day }}</span>
              @if (cell.teamMembers.length) {
                <div class="flex flex-wrap items-center gap-[3px]">
                  @for (member of cell.teamMembers.slice(0, 3); track member) {
                    <span class="size-2.5 flex-none rounded-full" [style.background-color]="getUserColor(member)" [title]="member" role="img" [attr.aria-label]="member"></span>
                  }
                  @if (cell.teamMembers.length > 3) {
                    <span class="num text-[11px] font-semibold leading-none">+{{ cell.teamMembers.length - 3 }}</span>
                  }
                </div>
              }
            </div>
          } @else {
            <div></div>
          }
        }
      </div>
    </div>
  `,
})
export class PartnerScheduleCalendarComponent {
  state = inject(CrmStateService);

  /** Rendered inside a bento tile, which already supplies the card surface and title. */
  readonly bare = input(false);

  currentMonth = signal(new Date().getMonth());
  currentYear = signal(new Date().getFullYear());

  private today = new Date();

  calendarDays = computed(() => {
    const year = this.currentYear();
    const month = this.currentMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();
    const startOffset = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;

    const days: (CalendarDay | null)[] = [];

    for (let i = 0; i < startOffset; i++) {
      days.push(null);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const date = new Date(year, month, d);
      const isToday = this.today.getFullYear() === year && this.today.getMonth() === month && this.today.getDate() === d;
      const isPast = date < new Date(this.today.getFullYear(), this.today.getMonth(), this.today.getDate());

      const teamMembers = this.getTeamMembersForDate(dateStr);

      days.push({ day: d, dateStr, isToday, isPast, teamMembers });
    }

    return days;
  });

  private getTeamMembersForDate(dateStr: string): string[] {
    const membersSet = new Set<string>();

    for (const task of this.state.tasks()) {
      if (task.dueDate === dateStr && task.assignedToUserId) {
        const name = this.state.users().find(u => u.id === task.assignedToUserId)?.displayName;
        if (name) membersSet.add(name);
      }
    }

    for (const deal of this.state.deals()) {
      for (const meeting of (deal.activityLog?.meetings || [])) {
        if (meeting.date === dateStr) {
          for (const attendee of meeting.attendees) {
            membersSet.add(attendee);
          }
        }
      }
    }

    return Array.from(membersSet);
  }

  prevMonth() {
    if (this.currentMonth() === 0) {
      this.currentMonth.set(11);
      this.currentYear.update(y => y - 1);
    } else {
      this.currentMonth.update(m => m - 1);
    }
  }

  nextMonth() {
    if (this.currentMonth() === 11) {
      this.currentMonth.set(0);
      this.currentYear.update(y => y + 1);
    } else {
      this.currentMonth.update(m => m + 1);
    }
  }

  goToday() {
    const now = new Date();
    this.currentMonth.set(now.getMonth());
    this.currentYear.set(now.getFullYear());
  }

  getUserColor(name: string): string {
    return identityColor(name);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private locale = computed(() => { const l = this.i18n.currentLang(); return l === 'en' ? 'en-GB' : l; });

  /** Month and year in the interface language (the old arrays were English only). */
  protected monthLabel = computed(() => new Date(this.currentYear(), this.currentMonth(), 1).toLocaleDateString(this.locale(), { month: 'long', year: 'numeric' }));
  /** Monday to Sunday, short. 2024-01-01 was a Monday. */
  protected dayHeaders = computed(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(this.locale(), { weekday: 'short' })));

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'overview.calendar': step => {
      if (step === 'next') this.nextMonth(); else if (step === 'prev') this.prevMonth(); else this.goToday();
    },
  }));
}
