import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { CalendarApi, CalendarEvent, CalendarFeedItem, FeedSource, GoogleCalendarStatus } from '../../services/domains/calendar.service';
import { PageComponent } from '../../kit/page.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { AvatarStackComponent } from '../../kit/avatar-stack.component';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import {
  BarSegment, CAL_VIEWS, CalItem, CalView, EventCount, SOURCES, SOURCE_AUTHORITIES, SourceKey, addDays, barSegments, bookedMinutes, eventStats, fromEvent,
  fromFeed, hourRange, isBar, isoDay, itemsByDay, itemsByHour, matchesQuery, parseDay, peopleOf, shiftAnchor, timeOf, viewDays, weekNumber,
} from './calendar-core';
import { CalendarEventDialogComponent, EventDraft } from './calendar-event-dialog.component';
import { CalendarGoogleDialogComponent } from './calendar-google-dialog.component';

/** Colours of each source, from the tokens: its chip or bar, the icon in it, and the dot of its filter. */
const TONE: Record<SourceKey, { item: string; icon: string; dot: string }> = {
  events: { item: 'bg-black text-white', icon: '', dot: 'bg-black' },
  tasks: { item: 'bg-cover-tight-bg text-cover-tight', icon: '', dot: 'bg-cover-tight' },
  missions: { item: 'bg-axis text-black', icon: '', dot: 'bg-bar-dark' },
  tax: { item: 'bg-cover-short-bg text-cover-short', icon: '', dot: 'bg-cover-short' },
  leave: { item: 'bg-cover-ok-bg text-cover-ok', icon: '', dot: 'bg-cover-ok' },
  invoices: { item: 'bg-surface text-black', icon: 'text-conf-mid', dot: 'bg-conf-mid' },
};

const FEED_ICON: Record<FeedSource, string> = {
  TASK: 'task_alt', MISSION: 'work', TAX: 'account_balance', LEAVE: 'beach_access', SICK_LEAVE: 'medical_services', INVOICE: 'receipt_long', BILL: 'request_quote',
};

/** Where each module's item is looked at and changed. */
const MODULE: Record<FeedSource, { route: string; query?: Record<string, string>; label: string }> = {
  TASK: { route: '/tasks', label: 'nx.cal.open.tasks' },
  MISSION: { route: '/missions', label: 'nx.cal.open.missions' },
  TAX: { route: '/tax-calendar', label: 'nx.cal.open.tax' },
  LEAVE: { route: '/payroll', query: { tab: 'hr' }, label: 'nx.cal.open.hr' },
  SICK_LEAVE: { route: '/payroll', query: { tab: 'hr' }, label: 'nx.cal.open.hr' },
  INVOICE: { route: '/finance', query: { tab: 'Customer' }, label: 'nx.cal.open.invoices' },
  BILL: { route: '/finance', query: { tab: 'Vendor' }, label: 'nx.cal.open.bills' },
};

/** Items a month cell lists before "+n", and the bars a month week draws before counting the rest there too. */
const MONTH_MAX = 3;
const MONTH_BARS = 3;
/** The day a column's bar of booked hours is measured against. */
const DAY_MINUTES = 8 * 60;
const VIEW_KEY = 'bento.calendar.view';
const HIDDEN_KEY = 'bento.calendar.hidden';
const DISPLAY_KEY = 'bento.calendar.display';

/** What "Display" switches: the weekend in the week view, every hour of the day, and finished items. */
type DisplayFlag = 'weekends' | 'allHours' | 'hideDone';
const DISPLAY_FLAGS: DisplayFlag[] = ['weekends', 'allHours', 'hideDone'];
type Menu = '' | 'person' | 'view' | 'filter' | 'display';

interface HourRow { hour: number; items: CalItem[]; }

interface DayCell {
  day: string;
  date: Date;
  number: number;
  inMonth: boolean;
  today: boolean;
  /** Everything of the day, bars included (count and dots). */
  items: CalItem[];
  /** What the day lists itself: all but the bars. */
  own: CalItem[];
  /** Bars a month week had no lane for. */
  more: number;
  /** Week and day views: what sits above the hours, the hours, the day's tasks and its booked time. */
  top: CalItem[];
  rows: HourRow[];
  tasks: number;
  booked: number;
  fill: number;
  over: number;
}

interface WeekRow { cells: DayCell[]; bars: BarSegment[]; }

/**
 * Calendar: the organisation's events by month, week or day, together with what the other modules have due
 * (tasks, missions, tax deadlines, leave, invoices). Events follow the connected Google Calendar both ways;
 * the other modules' items are read-only here and never leave Bento.
 *
 * Compact layout: one bar of pickers and a search, the period with its navigation, then day columns whose
 * hours are plain rows; an event takes the place of the hour it starts in, and what lasts several days is one bar.
 */
@Component({
  selector: 'app-calendar',
  imports: [NgTemplateOutlet, RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, AvatarStackComponent, CalendarEventDialogComponent, CalendarGoogleDialogComponent],
  host: { '(document:keydown.escape)': 'menu.set("")' },
  template: `
    <!-- One of another module's items, or an all-day event, as it is listed in a day. -->
    <ng-template #chip let-i let-day="day" let-full="full">
      <button type="button" class="flex w-full items-start gap-1 rounded-[6px] border-0 px-1.5 py-[3px] text-start text-[11px] font-medium leading-[14px]" [class]="toneOf(i).item"
        [class.opacity-50]="i.done" [title]="i.title" [attr.aria-label]="i.title" (click)="open(i)">
        <app-icon [name]="icon(i)" [size]="13" class="mt-px shrink-0" [class]="toneOf(i).icon" />
        <span class="min-w-0 break-words" [class.line-clamp-2]="!full">@if (!i.allDay && i.start) {<span class="num me-1 font-normal">{{ i.startDay === day ? time(i.start) : '…' }}</span>}{{ chipLabel(i) }}</span>
      </button>
    </ng-template>

    <!-- What lasts several days, as one bar over them. -->
    <ng-template #bars let-list>
      <div class="col-span-full grid grid-cols-subgrid gap-y-0.5 py-0.5">
        @for (b of list; track b.item.key) {
          <button type="button" class="flex h-5 min-w-0 items-center gap-1 rounded-[6px] border-0 px-1.5 text-start text-[11px] font-medium" [class]="toneOf(b.item).item"
            [class.rounded-s-none]="b.before" [class.rounded-e-none]="b.after" [class.opacity-50]="b.item.done"
            [style.grid-column]="(b.col + 1) + ' / span ' + b.span" [style.grid-row]="b.lane + 1" [title]="barTitle(b.item)" [attr.aria-label]="barTitle(b.item)" (click)="open(b.item)">
            <app-icon [name]="icon(b.item)" [size]="13" class="shrink-0" [class]="toneOf(b.item).icon" />
            <span class="truncate">{{ b.item.title }}</span>
          </button>
        }
      </div>
    </ng-template>

    <app-page [label]="'nx.cal.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing"
      [action]="canWrite() ? ('nx.cal.newEvent' | translate) : ''" (act)="newEvent()">

      <section class="card-white p-2 min-[640px]:p-3">
        <!-- Pickers and search -->
        <div class="tile relative z-30 flex flex-wrap items-center gap-1.5 p-1.5">
          @if (people().length) {
            <div class="relative">
              <button type="button" class="btn btn-white btn-sm gap-1.5 px-3" (click)="toggleMenu('person')" aria-haspopup="menu" [attr.aria-expanded]="menu() === 'person'">
                <app-icon name="person" [size]="16" /><span class="max-w-[150px] truncate">{{ person() || ('nx.cal.everyone' | translate) }}</span><app-icon name="expand_more" [size]="16" />
              </button>
              @if (menu() === 'person') {
                <div class="popover absolute start-0 top-9 z-30 max-h-[320px] w-60 overflow-y-auto p-1.5" role="menu" [attr.aria-label]="'nx.cal.person' | translate">
                  <button type="button" role="menuitemradio" [attr.aria-checked]="!person()" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="setPerson('')">
                    <app-icon name="groups" [size]="18" /><span class="min-w-0 flex-1 text-[13px] font-medium">{{ 'nx.cal.everyone' | translate }}</span>@if (!person()) { <app-icon name="check" [size]="16" /> }
                  </button>
                  @for (p of people(); track p) {
                    <button type="button" role="menuitemradio" [attr.aria-checked]="person() === p" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="setPerson(p)">
                      <app-icon name="person" [size]="18" /><span class="min-w-0 flex-1 truncate text-[13px] font-medium">{{ p }}</span>@if (person() === p) { <app-icon name="check" [size]="16" /> }
                    </button>
                  }
                </div>
              }
            </div>
          }
          <div class="relative">
            <button type="button" class="btn btn-white btn-sm gap-1.5 px-3" (click)="toggleMenu('view')" aria-haspopup="menu" [attr.aria-expanded]="menu() === 'view'" [attr.aria-label]="'nx.cal.viewPick' | translate: { view: ('nx.cal.view.' + view()) | translate }">
              {{ ('nx.cal.view.' + view()) | translate }}<app-icon name="expand_more" [size]="16" />
            </button>
            @if (menu() === 'view') {
              <div class="popover absolute start-0 top-9 z-30 w-44 p-1.5" role="menu">
                @for (v of views; track v) {
                  <button type="button" role="menuitemradio" [attr.aria-checked]="view() === v" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="setView(v); menu.set('')">
                    <span class="min-w-0 flex-1 text-[13px] font-medium">{{ ('nx.cal.view.' + v) | translate }}</span>@if (view() === v) { <app-icon name="check" [size]="16" /> }
                  </button>
                }
              </div>
            }
          </div>
          <div class="relative">
            <button type="button" class="btn btn-sm gap-1.5 bg-transparent px-3" (click)="toggleMenu('filter')" aria-haspopup="menu" [attr.aria-expanded]="menu() === 'filter'">
              <app-icon name="filter_alt" [size]="16" />{{ 'nx.cal.filter' | translate }}
              @if (hiddenCount(); as n) { <span class="chip chip-white num">{{ sources().length - n }}/{{ sources().length }}</span> }
              <app-icon name="expand_more" [size]="16" />
            </button>
            @if (menu() === 'filter') {
              <div class="popover absolute start-0 top-9 z-30 w-64 p-1.5" role="menu" [attr.aria-label]="'nx.cal.filters' | translate">
                @for (s of sources(); track s) {
                  <button type="button" role="menuitemcheckbox" [attr.aria-checked]="!hidden().has(s)" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="toggleSource(s)">
                    <span class="size-2 shrink-0 rounded-full" [class]="tone[s].dot"></span>
                    <span class="min-w-0 flex-1 text-[13px] font-medium" [class.text-faint]="hidden().has(s)">{{ ('nx.cal.src.' + s) | translate }}</span>
                    @if (!hidden().has(s)) { <app-icon name="check" [size]="16" /> }
                  </button>
                }
              </div>
            }
          </div>
          <div class="relative">
            <button type="button" class="btn btn-sm gap-1.5 bg-transparent px-3" (click)="toggleMenu('display')" aria-haspopup="menu" [attr.aria-expanded]="menu() === 'display'">
              <app-icon name="tune" [size]="16" />{{ 'nx.cal.display' | translate }}<app-icon name="expand_more" [size]="16" />
            </button>
            @if (menu() === 'display') {
              <div class="popover absolute start-0 top-9 z-30 w-64 p-1.5" role="menu">
                @for (f of flags; track f) {
                  <button type="button" role="menuitemcheckbox" [attr.aria-checked]="flagOn(f)" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="toggleFlag(f)">
                    <span class="min-w-0 flex-1 text-[13px] font-medium">{{ ('nx.cal.show.' + f) | translate }}</span>
                    @if (flagOn(f)) { <app-icon name="check" [size]="16" /> }
                  </button>
                }
              </div>
            }
          </div>
          @if (loading()) { <span class="px-1 text-[12px] text-secondary" role="status">{{ 'nx.common.loading' | translate }}</span> }
          <div class="relative ms-auto w-full min-[640px]:w-[220px]">
            <app-icon name="search" [size]="16" class="pointer-events-none absolute start-2.5 top-2 text-secondary" />
            <input #q class="field h-8 ps-8 text-[12px]" type="search" [value]="query()" (input)="query.set(q.value)" [placeholder]="'nx.cal.search' | translate" [attr.aria-label]="'nx.cal.search' | translate" />
          </div>
        </div>
        @if (menu()) { <button type="button" tabindex="-1" aria-hidden="true" class="fixed inset-0 z-20 cursor-default border-0 bg-transparent" (click)="menu.set('')"></button> }

        <!-- The period, moving through it, and what sits beside the calendar -->
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-3 min-[640px]:px-2">
          <p class="m-0 min-w-0 basis-full text-[15px] leading-tight min-[900px]:flex-1 min-[900px]:basis-0 min-[900px]:truncate"><span class="font-semibold">{{ period().main }}</span>@if (period().rest) { <span class="text-secondary"> {{ period().rest }}</span> }</p>
          <div class="flex items-center">
            <button type="button" class="btn btn-sm gap-1 bg-transparent px-2" (click)="shift(-1)" [attr.aria-label]="('nx.cal.prev.' + view()) | translate"><app-icon name="chevron_left" [size]="16" class="rtl:-scale-x-100" /><span class="hidden min-[640px]:inline">{{ 'nx.cal.prev' | translate }}</span></button>
            <button type="button" class="btn btn-sm bg-transparent px-2" (click)="today()">{{ 'nx.cal.today' | translate }}</button>
            <span class="relative">
              <button type="button" class="btn btn-icon btn-sm w-8 bg-transparent" (click)="pickDate(picker)" [attr.aria-label]="'nx.cal.pickDate' | translate" [title]="'nx.cal.pickDate' | translate"><app-icon name="calendar_month" [size]="16" /></button>
              <input #picker type="date" tabindex="-1" aria-hidden="true" class="pointer-events-none absolute bottom-0 start-0 size-px border-0 p-0 opacity-0" [value]="anchorDay()" (change)="goTo(picker.value)" />
            </span>
            <button type="button" class="btn btn-sm gap-1 bg-transparent px-2" (click)="shift(1)" [attr.aria-label]="('nx.cal.next.' + view()) | translate"><span class="hidden min-[640px]:inline">{{ 'nx.cal.next' | translate }}</span><app-icon name="chevron_right" [size]="16" class="rtl:-scale-x-100" /></button>
          </div>
          <div class="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            @if (weekendHidden(); as n) {
              <button type="button" class="btn btn-sm bg-transparent px-2 text-secondary" (click)="toggleFlag('weekends')">{{ 'nx.cal.onWeekend' | translate: { n } }}</button>
            }
            @if (canHr()) {
              <a class="btn btn-sm gap-1.5 bg-transparent px-2 no-underline" [routerLink]="module.LEAVE.route" [queryParams]="module.LEAVE.query ?? null"><app-icon name="beach_access" [size]="16" />{{ 'nx.cal.absences' | translate }}</a>
            }
            <button type="button" class="btn btn-surface btn-sm gap-1.5 px-3" (click)="googleOpen.set(true)">
              <app-icon [name]="googleIcon()" [size]="16" [class.text-danger]="googleTrouble()" />
              <span class="max-w-[180px] truncate">{{ googleLabel() }}</span>
            </button>
          </div>
        </div>

        @if (error()) {
          <div class="tile mb-2 flex flex-wrap items-center gap-3 px-4 py-3" role="alert">
            <span class="text-[13px]">{{ error() }}</span>
            <button type="button" class="btn btn-white btn-sm" (click)="load()">{{ 'nx.common.retry' | translate }}</button>
          </div>
        }

        @if (view() === 'month') {
          <div class="grid grid-cols-7 gap-x-1 px-1 pb-1">
            @for (d of weekdays(); track $index) { <span class="truncate text-center text-[11px] font-medium text-secondary">{{ d }}</span> }
          </div>
          @for (w of weeks(); track w.cells[0].day) {
            <div class="grid grid-cols-7 gap-x-1 border-0 border-t border-solid border-line px-1 pb-1.5 pt-1">
              @for (c of w.cells; track c.day) {
                <div class="group flex items-center justify-between">
                  <button type="button" class="num grid size-6 place-items-center rounded-full border-0 p-0 text-[12px]"
                    [class]="c.today ? 'bg-black font-semibold text-white' : c.inMonth ? 'bg-transparent font-medium text-black' : 'bg-transparent text-faint'"
                    (click)="openDay(c.day)" [attr.aria-label]="dayLabel(c)" [attr.aria-current]="c.today ? 'date' : null">{{ c.number }}</button>
                  @if (canWrite()) {
                    <button type="button" class="hidden size-6 place-items-center rounded-full border-0 bg-transparent p-0 text-secondary opacity-0 focus-visible:opacity-100 group-hover:opacity-100 min-[640px]:grid"
                      (click)="newEvent(c.day)" [attr.aria-label]="'nx.cal.newOn' | translate: { day: longDay(c.date) }"><app-icon name="add" [size]="16" /></button>
                  }
                </div>
              }
              @if (w.bars.length) { <ng-container [ngTemplateOutlet]="bars" [ngTemplateOutletContext]="{ $implicit: w.bars }" /> }
              @for (c of w.cells; track c.day) {
                <div class="min-w-0">
                  <!-- Narrow screens: one dot per item; the day opens with its number. -->
                  <div class="flex min-h-[14px] flex-wrap gap-0.5 px-1 min-[640px]:hidden" aria-hidden="true">
                    @for (i of c.own.slice(0, 6); track i.key) { <span class="size-1.5 rounded-full" [class]="tone[i.source].dot"></span> }
                  </div>
                  <div class="hidden min-h-[40px] min-w-0 flex-col gap-0.5 min-[640px]:flex">
                    @for (i of c.own.slice(0, monthMax); track i.key) { <ng-container [ngTemplateOutlet]="chip" [ngTemplateOutletContext]="{ $implicit: i, day: c.day }" /> }
                    @if (c.own.length - monthMax + c.more > 0) {
                      <button type="button" class="h-5 rounded-[6px] border-0 bg-transparent px-1.5 text-start text-[11px] font-medium text-secondary" (click)="openDay(c.day)">{{ 'nx.cal.more' | translate: { n: max0(c.own.length - monthMax) + c.more } }}</button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        } @else {
          <div class="overflow-x-auto">
            @for (w of weeks(); track w.cells[0].day) {
              <div class="grid gap-x-3 px-1 min-[1024px]:gap-x-5" [class]="w.cells.length > 5 ? 'min-w-[880px]' : w.cells.length > 1 ? 'min-w-[680px]' : ''" [style.grid-template-columns]="'repeat(' + w.cells.length + ', minmax(0, 1fr))'">
                @for (c of w.cells; track c.day) {
                  <div class="min-w-0 pb-1">
                    <button type="button" class="block w-full border-0 bg-transparent p-0 text-center text-[16px] leading-tight" [class]="c.today ? 'font-bold text-black' : c.inMonth ? 'font-medium text-black' : 'font-medium text-muted'"
                      (click)="openDay(c.day)" [attr.aria-label]="dayLabel(c)" [attr.aria-current]="c.today ? 'date' : null"><span class="num">{{ c.number }}</span> {{ weekday(c.date) }}</button>
                    <div class="mt-2 flex h-[3px] overflow-hidden rounded-full bg-line" role="img" [attr.aria-label]="'nx.cal.booked' | translate: { time: duration(c.booked) }">
                      <span class="bg-cover-tight" [style.width.%]="c.fill"></span><span class="bg-danger" [style.width.%]="c.over"></span>
                    </div>
                    <div class="mt-1 flex items-baseline justify-between gap-2 text-[11px]">
                      <span class="truncate text-secondary">@if (showsTasks()) { {{ tasksLabel(c.tasks) }} }</span>
                      <span class="num shrink-0 font-medium" aria-hidden="true">{{ duration(c.booked) }}</span>
                    </div>
                  </div>
                }
                @if (w.bars.length) { <ng-container [ngTemplateOutlet]="bars" [ngTemplateOutletContext]="{ $implicit: w.bars }" /> }
                @for (c of w.cells; track c.day) {
                  <div class="flex min-w-0 flex-col gap-0.5 pb-1">
                    @for (i of c.top; track i.key) { <ng-container [ngTemplateOutlet]="chip" [ngTemplateOutletContext]="{ $implicit: i, day: c.day, full: true }" /> }
                  </div>
                }
                @for (c of w.cells; track c.day) {
                  <div class="flex min-w-0 flex-col">
                    @for (r of c.rows; track r.hour) {
                      @if (r.items.length) {
                        <div class="flex flex-col gap-1 border-0 border-t border-solid border-line py-1">
                          @for (i of r.items; track i.key) {
                            <button type="button" class="block w-full rounded-[10px] border-0 px-2.5 pb-2.5 pt-2 text-start" [class]="i.event?.relatedName ? 'bg-cover-tight-bg' : 'bg-tile'" [attr.aria-label]="cardLabel(i)" (click)="open(i)">
                              <span class="flex min-h-[20px] items-center gap-1.5">
                                <span class="num inline-flex h-[18px] items-center rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">{{ time(i.start!) }}</span>
                                @if (i.end; as en) { <span class="num text-[11px] text-secondary">{{ time(en) }}</span> }
                                @if (guests(i); as g) { @if (g.length) { <app-avatar-stack class="ms-auto" [names]="g" [max]="3" [size]="20" /> } }
                              </span>
                              <span class="mt-1 block break-words text-[12px] font-semibold leading-tight text-black">{{ i.title }}</span>
                              @if (i.event?.relatedName; as n) { <span class="mt-1 flex items-start gap-1 text-[11px] leading-[14px] text-secondary"><app-icon name="apartment" [size]="13" class="mt-px shrink-0" /><span class="min-w-0 break-words">{{ n }}</span></span> }
                              @if (i.event?.location; as l) { <span class="mt-1 flex items-start gap-1 text-[11px] leading-[14px] text-secondary"><app-icon name="location_on" [size]="13" class="mt-px shrink-0" /><span class="min-w-0 break-words">{{ l }}</span></span> }
                              @if (i.event?.sync === 'ERROR' || i.event?.sync === 'PENDING') { <span class="mt-1 flex items-start gap-1 text-[11px] leading-[14px] text-danger"><app-icon name="sync_problem" [size]="13" class="mt-px shrink-0" /><span class="min-w-0 break-words">{{ ('nx.cal.e.sync.' + i.event!.sync) | translate }}</span></span> }
                            </button>
                          }
                        </div>
                      } @else if (canWrite()) {
                        <button type="button" class="num h-8 border-0 border-t border-solid border-line bg-transparent px-3 text-start text-[12px] text-secondary hover:bg-surface"
                          (click)="newEvent(c.day, r.hour)" [attr.aria-label]="'nx.cal.newAt' | translate: { day: longDay(c.date), time: hourLabel(r.hour) }">{{ hourLabel(r.hour) }}</button>
                      } @else {
                        <div class="num flex h-8 items-center border-0 border-t border-solid border-line px-3 text-[12px] text-secondary">{{ hourLabel(r.hour) }}</div>
                      }
                    }
                  </div>
                }
              </div>
            }
          </div>
        }

        @if (!loading() && !error() && !visible().length) {
          <p class="m-0 px-2 pt-3 text-[13px] text-secondary">{{ ((query() || person()) ? 'nx.cal.emptyFiltered' : 'nx.cal.empty') | translate }}</p>
        }

        @if (sources().includes('events') && !hidden().has('events')) {
          <div class="tile mt-3 flex flex-wrap gap-x-8 gap-y-1 px-4 py-2.5 text-[12px] text-secondary">
            @for (s of stats(); track s.key) {
              <span>{{ ('nx.cal.sum.' + s.key) | translate }} <span class="font-semibold text-black">{{ eventsLabel(s.count) }}</span> <span class="num ms-1 font-semibold text-black">{{ duration(s.minutes) }}</span></span>
            }
          </div>
        }
      </section>
    </app-page>

    @if (draft(); as d) {
      <app-calendar-event-dialog [draft]="d" [canWrite]="canWrite()" [googleConnected]="google()?.status === 'CONNECTED'" (changed)="draft.set(null); load()" (closed)="draft.set(null)" />
    }

    @if (detail(); as f) {
      <app-dialog [open]="true" [width]="440" [title]="feedTitle(f)" [subtitle]="('nx.cal.kind.' + f.source) | translate" [closeLabel]="'nx.common.close' | translate" (closed)="detail.set(null)">
        <dl class="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
          <dt class="text-secondary">{{ (f.end && f.end !== f.start ? 'nx.cal.d.dates' : 'nx.cal.d.due') | translate }}</dt>
          <dd class="num m-0">{{ longDay(day(f.start)) }}@if (f.end && f.end !== f.start) { – {{ longDay(day(f.end)) }} }</dd>
          @if (f.partnerName) { <dt class="text-secondary">{{ 'nx.cal.d.partner' | translate }}</dt><dd class="m-0">{{ f.partnerName }}</dd> }
          @if (f.person) { <dt class="text-secondary">{{ ((f.source === 'LEAVE' || f.source === 'SICK_LEAVE') ? 'nx.cal.d.employee' : 'nx.cal.d.assignee') | translate }}</dt><dd class="m-0">{{ f.person }}</dd> }
          @if (f.source === 'LEAVE' && f.kind) { <dt class="text-secondary">{{ 'nx.cal.d.leaveType' | translate }}</dt><dd class="m-0">{{ f.kind }}</dd> }
          @if (f.amount !== null && f.amount !== undefined) { <dt class="text-secondary">{{ 'nx.cal.d.amount' | translate }}</dt><dd class="num m-0 font-semibold">{{ money(f.amount) }}</dd> }
          @if (f.status && f.source !== 'LEAVE' && f.source !== 'SICK_LEAVE') { <dt class="text-secondary">{{ 'nx.cal.d.status' | translate }}</dt><dd class="m-0">{{ ('nx.cal.st.' + f.status) | translate }}</dd> }
        </dl>
        <p class="mt-3 text-[12px] text-secondary">{{ 'nx.cal.d.readOnly' | translate }}</p>
        <div class="mt-4 flex flex-wrap justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="detail.set(null)">{{ 'nx.common.close' | translate }}</button>
          <a class="btn btn-black no-underline" [routerLink]="module[f.source].route" [queryParams]="module[f.source].query ?? null">{{ module[f.source].label | translate }}<app-icon name="arrow_forward" [size]="18" class="rtl:-scale-x-100" /></a>
        </div>
      </app-dialog>
    }

    @if (googleOpen()) {
      <app-calendar-google-dialog [status]="google()" [canAdmin]="canAdmin()" [canWrite]="canWrite()" (changed)="google.set($event); load()" (closed)="googleOpen.set(false)" />
    }
  `,
})
export class CalendarComponent implements OnInit {
  private api = inject(CalendarApi);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected readonly tone = TONE;
  protected readonly module = MODULE;
  protected readonly monthMax = MONTH_MAX;
  protected readonly views = CAL_VIEWS;
  protected readonly flags = DISPLAY_FLAGS;

  readonly view = signal<CalView>(storedView());
  readonly anchor = signal<Date>(addDays(new Date(), 0));
  readonly hidden = signal<ReadonlySet<SourceKey>>(storedHidden());
  readonly display = signal<ReadonlySet<DisplayFlag>>(storedDisplay());
  readonly query = signal('');
  readonly person = signal('');
  protected readonly menu = signal<Menu>('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private readonly events = signal<CalendarEvent[]>([]);
  private readonly feed = signal<CalendarFeedItem[]>([]);
  protected readonly google = signal<GoogleCalendarStatus | null>(null);
  protected readonly googleOpen = signal(false);
  protected readonly draft = signal<EventDraft | null>(null);
  protected readonly detail = signal<CalendarFeedItem | null>(null);
  private seq = 0;

  protected readonly canWrite = computed(() => this.state.hasAuthority('CALENDAR_WRITE'));
  protected readonly canAdmin = computed(() => this.state.hasAuthority('ADMIN_ACCESS'));
  protected readonly canHr = computed(() => this.state.hasAuthority('HR_READ'));
  /** The sources this person may see at all. */
  protected readonly sources = computed(() => SOURCES.filter(s => SOURCE_AUTHORITIES[s].some(a => this.state.hasAuthority(a))));
  protected readonly hiddenCount = computed(() => this.sources().filter(s => this.hidden().has(s)).length);
  protected readonly showsTasks = computed(() => this.sources().includes('tasks') && !this.hidden().has('tasks'));

  protected readonly days = computed(() => viewDays(this.view(), this.anchor(), this.display().has('weekends')));

  private readonly items = computed<CalItem[]>(() => {
    this.i18n.currentLang();
    return [...this.events().map(fromEvent), ...this.feed().map(f => fromFeed(f, this.feedTitle(f)))];
  });

  /** Everyone named by what was read for the period, for the person picker; the one picked stays listed. */
  protected readonly people = computed(() => {
    const names = new Set(this.items().flatMap(peopleOf));
    if (this.person()) names.add(this.person());
    return [...names].sort((a, b) => a.localeCompare(b));
  });

  /** What passes the pickers and the search, whatever its day. */
  private readonly kept = computed(() => {
    const hidden = this.hidden();
    const hideDone = this.display().has('hideDone');
    const person = this.person();
    const query = this.query();
    return this.items().filter(i => !hidden.has(i.source) && !(hideDone && i.done) && (!person || peopleOf(i).includes(person)) && matchesQuery(i, query));
  });

  protected readonly visible = computed(() => {
    const first = isoDay(this.days()[0]);
    const last = isoDay(this.days()[this.days().length - 1]);
    return this.kept().filter(i => i.startDay <= last && i.endDay >= first);
  });

  /** A week shown without its weekend: how many items wait on the Saturday and Sunday. */
  protected readonly weekendHidden = computed(() => {
    if (this.view() !== 'week' || this.display().has('weekends')) return 0;
    const all = viewDays('week', this.anchor(), true);
    const sat = isoDay(all[5]);
    const sun = isoDay(all[6]);
    return this.kept().filter(i => i.startDay <= sun && i.endDay >= sat).length;
  });

  /** The rows of days on screen: six weeks for a month, one row for a week or a day. */
  protected readonly weeks = computed<WeekRow[]>(() => {
    const days = this.days();
    const visible = this.visible();
    const byDay = itemsByDay(visible, days);
    const month = this.anchor().getMonth();
    const today = isoDay(new Date());
    const timed = this.view() !== 'month';
    const hours = timed ? hourRange(visible, this.display().has('allHours')) : [];
    const rows: WeekRow[] = [];
    for (let at = 0; at < days.length; at += 7) {
      const slice = days.slice(at, at + 7);
      const { bars, hidden } = barSegments(visible, slice.map(isoDay), timed ? Infinity : MONTH_BARS);
      rows.push({
        bars,
        cells: slice.map(date => {
          const day = isoDay(date);
          const items = byDay.get(day) ?? [];
          const own = items.filter(i => !isBar(i));
          const byHour = timed ? itemsByHour(own, day) : new Map<number, CalItem[]>();
          const booked = timed ? bookedMinutes(items, day) : 0;
          const fill = booked <= DAY_MINUTES ? (booked / DAY_MINUTES) * 100 : (DAY_MINUTES / booked) * 100;
          return {
            day, date, number: date.getDate(), inMonth: date.getMonth() === month, today: day === today, items, own, more: hidden.get(day) ?? 0,
            // Above the hours: what has no time of day, and a night event on the day it runs into.
            top: timed ? own.filter(i => i.allDay || !i.start || i.startDay !== day) : [],
            rows: hours.map(hour => ({ hour, items: byHour.get(hour) ?? [] })),
            tasks: items.filter(i => i.source === 'tasks').length,
            booked, fill, over: booked > DAY_MINUTES ? 100 - fill : 0,
          };
        }),
      });
    }
    return rows;
  });

  protected readonly weekdays = computed(() => {
    const f = new Intl.DateTimeFormat(this.i18n.currentLang(), { weekday: 'short' });
    return this.days().slice(0, 7).map(d => f.format(d));
  });

  /** The month on screen, as the page's figure: "December 2026". A week takes the month of its Monday. */
  protected readonly hero = computed(() => {
    const lang = this.i18n.currentLang();
    const d = this.view() === 'week' ? this.days()[0] : this.anchor();
    return { figure: new Intl.DateTimeFormat(lang, { month: 'long' }).format(d), trailing: ' ' + new Intl.DateTimeFormat(lang, { year: 'numeric' }).format(d) };
  });

  /** The period above the days: "December 2026", "Week 53 · 28 Dec – 1 Jan", "Thursday 31 December · Week 53". */
  protected readonly period = computed(() => {
    const lang = this.i18n.currentLang();
    const a = this.anchor();
    const days = this.days();
    const week = this.i18n.t('nx.cal.week', { n: String(weekNumber(days[0])) });
    if (this.view() === 'month') return { main: new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(a), rest: '' };
    if (this.view() === 'day') return { main: new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' }).format(a), rest: week };
    const short = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
    return { main: week, rest: `${short.format(days[0])} – ${short.format(days[days.length - 1])}` };
  });

  protected readonly anchorDay = computed(() => isoDay(this.anchor()));

  /** The events on screen: all, those over, those to come. */
  protected readonly stats = computed(() => {
    const s = eventStats(this.visible(), new Date());
    const row = (key: string, c: EventCount) => ({ key, ...c });
    return [row('all', s.all), row('past', s.past), row('upcoming', s.upcoming)];
  });

  protected readonly googleTrouble = computed(() => {
    const g = this.google();
    return !!g && (g.status === 'NEEDS_RECONNECT' || (g.status === 'CONNECTED' && g.lastSyncOk === false));
  });
  protected readonly googleIcon = computed(() => {
    const g = this.google();
    if (g?.status === 'CONNECTED') return this.googleTrouble() ? 'sync_problem' : 'cloud_done';
    return g?.status === 'NEEDS_RECONNECT' ? 'sync_problem' : 'cloud_off';
  });
  protected readonly googleLabel = computed(() => {
    this.i18n.currentLang();
    const g = this.google();
    if (g?.status === 'CONNECTED') return g.email || this.i18n.t('nx.cal.g.connected');
    return this.i18n.t(g?.status === 'NEEDS_RECONNECT' ? 'nx.cal.g.needsReconnect' : 'nx.cal.g.button');
  });

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('nx.cal.title'));
    const q = this.route.snapshot.queryParamMap;
    const code = q.get('code');
    const stateParam = q.get('state');
    if (code && stateParam) void this.finishConnect(code, stateParam);
    else {
      if (q.get('error')) {
        this.toast.show(this.i18n.t('nx.cal.g.refused'), { type: 'warning' });
        this.clearQuery();
      }
      void this.loadGoogle();
    }
    void this.load();
  }

  // ── Data ──

  async load(): Promise<void> {
    // The whole week is read even when its weekend is not shown, so the page can say what waits there.
    const days = viewDays(this.view(), this.anchor(), true);
    // A day more on each side: an event is stored as an instant, and the browser's day may not be the server's.
    const from = isoDay(addDays(days[0], -1));
    const to = isoDay(addDays(days[days.length - 1], 1));
    const run = ++this.seq;
    this.loading.set(true);
    this.error.set('');
    try {
      const wantsFeed = this.sources().some(s => s !== 'events');
      const [events, feed] = await Promise.all([
        firstValueFrom(this.api.events(from, to)),
        wantsFeed ? firstValueFrom(this.api.feed(from, to)) : Promise.resolve([]),
      ]);
      if (run !== this.seq) return;
      this.events.set(events ?? []);
      this.feed.set(feed ?? []);
    } catch (e) {
      if (run !== this.seq) return;
      this.error.set(errorDetail(e) || this.i18n.t('nx.cal.loadError'));
    } finally {
      if (run === this.seq) this.loading.set(false);
    }
  }

  private async loadGoogle(): Promise<void> {
    try {
      this.google.set(await firstValueFrom(this.api.google()));
    } catch {
      // The calendar works without Google; the button then just says "not connected".
      this.google.set(null);
    }
  }

  /** Back from Google's consent page with a code: hand it to the server, which exchanges it and runs the first synchronisation. */
  private async finishConnect(code: string, state: string): Promise<void> {
    this.clearQuery();
    try {
      const g = await firstValueFrom(this.api.connect(code, state));
      this.google.set(g);
      this.toast.show(this.i18n.t('nx.cal.g.connectedAs', { email: g.email ?? '' }), { type: 'success' });
      void this.load();
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.cal.g.refused'), { type: 'error' });
      void this.loadGoogle();
    }
  }

  private clearQuery(): void {
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  // ── Moving around ──

  shift(step: number): void {
    this.anchor.set(shiftAnchor(this.view(), this.anchor(), step));
    void this.load();
  }

  today(): void {
    this.anchor.set(addDays(new Date(), 0));
    void this.load();
  }

  /** The date picked in the date field (yyyy-mm-dd). */
  goTo(day: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    this.anchor.set(parseDay(day));
    void this.load();
  }

  protected pickDate(input: HTMLInputElement): void {
    try { input.showPicker(); } catch { input.focus(); input.click(); }
  }

  setView(v: string): void {
    if (!CAL_VIEWS.includes(v as CalView) || v === this.view()) return;
    this.view.set(v as CalView);
    store(VIEW_KEY, v);
    void this.load();
  }

  protected openDay(day: string): void {
    this.anchor.set(parseDay(day));
    this.view.set('day');
    store(VIEW_KEY, 'day');
    void this.load();
  }

  toggleSource(s: SourceKey, show?: boolean): void {
    const next = new Set(this.hidden());
    const hide = show === undefined ? !next.has(s) : !show;
    if (hide) next.add(s); else next.delete(s);
    this.hidden.set(next);
    store(HIDDEN_KEY, [...next].join(','));
  }

  protected flagOn(f: DisplayFlag): boolean {
    // "Finished items" is ticked while they show; the stored flag is the opposite.
    return f === 'hideDone' ? !this.display().has(f) : this.display().has(f);
  }

  toggleFlag(f: DisplayFlag, on?: boolean): void {
    const next = new Set(this.display());
    const set = on === undefined ? !next.has(f) : on;
    if (set) next.add(f); else next.delete(f);
    this.display.set(next);
    store(DISPLAY_KEY, [...next].join(','));
  }

  setPerson(name: string): void {
    this.person.set(name);
    this.menu.set('');
  }

  protected toggleMenu(m: Menu): void {
    this.menu.set(this.menu() === m ? '' : m);
  }

  // ── Opening things ──

  /** A new event on a day (and hour) that was picked; without one, on the day shown, today, or the first day on screen. */
  newEvent(day?: string, hour?: number, title?: string): void {
    if (!this.canWrite()) return;
    const days = this.days().map(isoDay);
    const today = isoDay(new Date());
    const fallback = this.view() === 'day' ? days[0] : days.includes(today) ? today : this.view() === 'month' ? isoDay(new Date(this.anchor().getFullYear(), this.anchor().getMonth(), 1)) : days[0];
    this.draft.set({ event: null, day: day ?? fallback, hour, title });
  }

  protected open(item: CalItem): void {
    if (item.event) this.draft.set({ event: item.event, day: item.startDay });
    else if (item.feed) this.detail.set(item.feed);
  }

  // ── Labels ──

  /** How another module's item reads on the calendar. */
  protected feedTitle(f: CalendarFeedItem): string {
    const t = (key: string, params?: Record<string, string>): string => this.i18n.t(key, params);
    const withPartner = (s: string): string => (f.partnerName ? `${s} · ${f.partnerName}` : s);
    switch (f.source) {
      case 'TAX': return withPartner([f.kind ? t('tax.kind.' + f.kind) : '', f.title ?? ''].filter(Boolean).join(' '));
      case 'LEAVE': return t('nx.cal.t.leave', { name: f.person ?? f.title ?? '' });
      case 'SICK_LEAVE': return t('nx.cal.t.sick', { name: f.person ?? f.title ?? '' });
      case 'INVOICE': return withPartner(t('nx.cal.t.invoice', { n: f.title ?? '' }));
      case 'BILL': return withPartner(t('nx.cal.t.bill', { n: f.title ?? '' }));
      case 'MISSION': return withPartner(f.title ?? '');
      default: return f.title ?? '';
    }
  }

  /** The shared chip and bar templates hand their item over untyped; this gives it its type back. */
  protected toneOf(i: CalItem): { item: string; icon: string; dot: string } { return TONE[i.source]; }

  protected icon(i: CalItem): string {
    return i.feed ? FEED_ICON[i.feed.source] : 'event';
  }

  /** What a chip reads: an invoice by its number and partner (the icon says which kind), the rest by its title. */
  protected chipLabel(i: CalItem): string {
    const f = i.feed;
    if (f && (f.source === 'INVOICE' || f.source === 'BILL')) return [f.title, f.partnerName].filter(Boolean).join(' · ') || i.title;
    return i.title;
  }

  protected barTitle(i: CalItem): string {
    const short = new Intl.DateTimeFormat(this.i18n.currentLang(), { day: 'numeric', month: 'short' });
    return `${i.title} · ${short.format(parseDay(i.startDay))} – ${short.format(parseDay(i.endDay))}`;
  }

  protected guests(i: CalItem): string[] {
    return peopleOf(i);
  }

  protected cardLabel(i: CalItem): string {
    return [i.start ? timeOf(i.start) : '', i.title, i.event?.relatedName, i.event?.location].filter(Boolean).join(', ');
  }

  /** "2 h 30"; "0 h 00" for a free day. */
  protected duration(minutes: number): string {
    return this.i18n.t('nx.cal.dur', { h: String(Math.floor(minutes / 60)), m: String(minutes % 60).padStart(2, '0') });
  }

  protected tasksLabel(n: number): string {
    return this.i18n.t(n === 0 ? 'nx.cal.tasks.none' : n === 1 ? 'nx.cal.tasks.one' : 'nx.cal.tasks.many', { n: String(n) });
  }

  protected eventsLabel(n: number): string {
    return this.i18n.t(n === 1 ? 'nx.cal.events.one' : 'nx.cal.events.many', { n: String(n) });
  }

  protected max0(n: number): number { return Math.max(0, n); }
  protected day(iso: string): Date { return parseDay(iso); }
  protected money(v: number): string { return formatMoney(v); }
  protected time(d: Date): string { return timeOf(d); }
  protected hourLabel(h: number): string { return `${String(h).padStart(2, '0')}:00`; }

  protected weekday(d: Date): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { weekday: 'long' }).format(d);
  }

  protected longDay(d: Date): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  }

  protected dayLabel(c: DayCell): string {
    return this.i18n.t('nx.cal.dayLabel', { day: this.longDay(c.date), n: String(c.items.length) });
  }

  // Voice commands of the calendar (voice/commands/calendar.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'calendar.next': () => this.shift(1),
    'calendar.prev': () => this.shift(-1),
    'calendar.today': () => this.today(),
    'calendar.view': v => this.setView(String(v)),
    'calendar.new': title => {
      if (!this.canWrite()) throw new VoiceError('nx.cal.voice.noRight');
      this.newEvent(undefined, undefined, title ? String(title) : undefined);
    },
    'calendar.source': (source, show) => {
      const s = String(source) as SourceKey;
      if (!this.sources().includes(s)) throw new VoiceError('nx.cal.voice.noRight');
      this.toggleSource(s, !!show);
    },
    'calendar.display': (flag, on) => {
      const f = String(flag) as DisplayFlag;
      // Said as "show / hide the finished items": the stored flag hides them.
      if (DISPLAY_FLAGS.includes(f)) this.toggleFlag(f, f === 'hideDone' ? !on : !!on);
    },
    'calendar.search': text => this.query.set(text ? String(text).trim() : ''),
    'calendar.person': name => {
      const said = name ? String(name).trim().toLowerCase() : '';
      if (!said) { this.person.set(''); return; }
      const found = this.people().find(p => p.toLowerCase() === said) ?? this.people().find(p => p.toLowerCase().includes(said));
      if (!found) throw new VoiceError('nx.cal.voice.noPerson');
      this.person.set(found);
    },
    'calendar.google': () => this.googleOpen.set(true),
    'calendar.sync': async () => {
      if (!this.canWrite()) throw new VoiceError('nx.cal.voice.noRight');
      if (this.google()?.status !== 'CONNECTED') throw new VoiceError('nx.cal.voice.notConnected');
      const g = await firstValueFrom(this.api.sync());
      this.google.set(g);
      await this.load();
    },
  }));
}

function storedView(): CalView {
  const v = read(VIEW_KEY) as CalView;
  return CAL_VIEWS.includes(v) ? v : 'month';
}

function storedHidden(): ReadonlySet<SourceKey> {
  return new Set(read(HIDDEN_KEY).split(',').filter((s): s is SourceKey => SOURCES.includes(s as SourceKey)));
}

function storedDisplay(): ReadonlySet<DisplayFlag> {
  return new Set(read(DISPLAY_KEY).split(',').filter((s): s is DisplayFlag => DISPLAY_FLAGS.includes(s as DisplayFlag)));
}

function read(key: string): string {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function store(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts for the visit */ }
}
