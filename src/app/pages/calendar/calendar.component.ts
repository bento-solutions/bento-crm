import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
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
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import {
  CAL_VIEWS, CalItem, CalView, DayBlock, SOURCES, SOURCE_AUTHORITIES, SourceKey, addDays, fromEvent, fromFeed, isoDay, itemsByDay,
  layoutDay, parseDay, shiftAnchor, timeOf, viewDays,
} from './calendar-core';
import { CalendarEventDialogComponent, EventDraft } from './calendar-event-dialog.component';
import { CalendarGoogleDialogComponent } from './calendar-google-dialog.component';

/** Colours of each source, from the tokens: the item itself, and the dot of its filter. */
const TONE: Record<SourceKey, { item: string; dot: string }> = {
  events: { item: 'bg-black text-white', dot: 'bg-black' },
  tasks: { item: 'bg-cover-tight-bg text-cover-tight', dot: 'bg-cover-tight' },
  missions: { item: 'bg-axis text-black', dot: 'bg-bar-dark' },
  tax: { item: 'bg-cover-short-bg text-cover-short', dot: 'bg-cover-short' },
  leave: { item: 'bg-cover-ok-bg text-cover-ok', dot: 'bg-cover-ok' },
  invoices: { item: 'bg-white text-conf-mid', dot: 'bg-conf-mid' },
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

const HOURS = Array.from({ length: 24 }, (_, h) => h);
/** Height of one hour in the week and day views. */
const HOUR_PX = 48;
/** Items a month cell lists before "+n". */
const MONTH_MAX = 3;
const VIEW_KEY = 'bento.calendar.view';
const HIDDEN_KEY = 'bento.calendar.hidden';

interface DayCell {
  day: string;
  date: Date;
  number: number;
  inMonth: boolean;
  today: boolean;
  items: CalItem[];
  allDay: CalItem[];
  blocks: DayBlock[];
}

/**
 * Calendar: the organisation's events by month, week or day, together with what the other modules have due
 * (tasks, missions, tax deadlines, leave, invoices). Events follow the connected Google Calendar both ways;
 * the other modules' items are read-only here and never leave Bento.
 */
@Component({
  selector: 'app-calendar',
  imports: [RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, SegmentedComponent, CalendarEventDialogComponent, CalendarGoogleDialogComponent],
  template: `
    <app-page [label]="'nx.cal.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing"
      [action]="canWrite() ? ('nx.cal.newEvent' | translate) : ''" (act)="newEvent()">

      <section class="card flex flex-wrap items-center gap-2 px-3 py-3">
        <div class="flex items-center gap-1">
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="shift(-1)" [attr.aria-label]="('nx.cal.prev.' + view()) | translate"><app-icon name="chevron_left" [size]="18" class="rtl:-scale-x-100" /></button>
          <button type="button" class="btn btn-white btn-sm" (click)="today()">{{ 'nx.cal.today' | translate }}</button>
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="shift(1)" [attr.aria-label]="('nx.cal.next.' + view()) | translate"><app-icon name="chevron_right" [size]="18" class="rtl:-scale-x-100" /></button>
        </div>
        <app-segmented class="min-w-0 max-w-full min-[640px]:w-[300px]" [options]="viewOptions()" [value]="view()" (valueChange)="setView($event)" />
        <button type="button" class="btn btn-white btn-sm ms-auto" (click)="googleOpen.set(true)">
          <app-icon [name]="googleIcon()" [size]="16" [class.text-danger]="googleTrouble()" />
          <span class="max-w-[200px] truncate">{{ googleLabel() }}</span>
        </button>
      </section>

      <div class="mt-2 flex flex-wrap gap-1.5" role="group" [attr.aria-label]="'nx.cal.filters' | translate">
        @for (s of sources(); track s) {
          <button type="button" class="pill gap-2" [class.opacity-50]="hidden().has(s)" [attr.aria-pressed]="!hidden().has(s)" (click)="toggleSource(s)">
            <span class="size-2 rounded-full" [class]="tone[s].dot"></span>{{ ('nx.cal.src.' + s) | translate }}
          </button>
        }
        @if (loading()) { <span class="self-center text-[12px] text-secondary" role="status">{{ 'nx.common.loading' | translate }}</span> }
      </div>

      @if (error()) {
        <section class="card mt-2 flex flex-wrap items-center gap-3 px-5 py-4" role="alert">
          <span class="text-[13px]">{{ error() }}</span>
          <button type="button" class="btn btn-white btn-sm" (click)="load()">{{ 'nx.common.retry' | translate }}</button>
        </section>
      }

      @if (view() === 'month') {
        <section class="card mt-2 p-2">
          <div class="grid grid-cols-7 gap-0.5 pb-1">
            @for (d of weekdays(); track $index) { <span class="truncate px-1 text-center text-[11px] font-medium text-faint">{{ d }}</span> }
          </div>
          <div class="grid grid-cols-7 gap-0.5">
            @for (c of cells(); track c.day) {
              <div class="group flex min-h-[64px] min-w-0 flex-col gap-0.5 rounded-[8px] p-1 min-[640px]:min-h-[104px]" [class]="c.inMonth ? 'bg-white' : 'bg-tile'">
                <div class="flex items-center justify-between">
                  <button type="button" class="num grid size-6 place-items-center rounded-full border-0 p-0 text-[12px]"
                    [class]="c.today ? 'bg-black font-semibold text-white' : c.inMonth ? 'bg-transparent font-medium text-black' : 'bg-transparent text-faint'"
                    (click)="openDay(c.day)" [attr.aria-label]="dayLabel(c)" [attr.aria-current]="c.today ? 'date' : null">{{ c.number }}</button>
                  @if (canWrite()) {
                    <button type="button" class="hidden size-6 place-items-center rounded-full border-0 bg-transparent p-0 text-secondary opacity-0 focus-visible:opacity-100 group-hover:opacity-100 min-[640px]:grid"
                      (click)="newEvent(c.day)" [attr.aria-label]="'nx.cal.newOn' | translate: { day: longDay(c.date) }"><app-icon name="add" [size]="16" /></button>
                  }
                </div>
                <!-- Narrow screens: one dot per item; the day opens with its number. -->
                <div class="flex flex-wrap gap-0.5 px-1 min-[640px]:hidden" aria-hidden="true">
                  @for (i of c.items.slice(0, 6); track i.key) { <span class="size-1.5 rounded-full" [class]="tone[i.source].dot"></span> }
                </div>
                <div class="hidden min-w-0 flex-col gap-0.5 min-[640px]:flex">
                  @for (i of c.items.slice(0, monthMax); track i.key) {
                    <button type="button" class="block h-5 w-full truncate rounded-[6px] border-0 px-1.5 text-start text-[11px] font-medium" [class]="tone[i.source].item"
                      [class.opacity-50]="i.done" [title]="i.title" (click)="open(i)">@if (!i.allDay && i.start && i.startDay === c.day) {<span class="num me-1 font-normal">{{ time(i.start) }}</span>}{{ i.title }}</button>
                  }
                  @if (c.items.length > monthMax) {
                    <button type="button" class="h-5 rounded-[6px] border-0 bg-transparent px-1.5 text-start text-[11px] font-medium text-secondary" (click)="openDay(c.day)">{{ 'nx.cal.more' | translate: { n: c.items.length - monthMax } }}</button>
                  }
                </div>
              </div>
            }
          </div>
        </section>
      } @else {
        <section class="card mt-2 p-2">
          <div #scroller class="max-h-[68vh] overflow-auto">
            <div [class]="view() === 'week' ? 'min-w-[760px]' : ''">
              <div class="sticky top-0 z-10 grid gap-0.5 bg-surface pb-1" [style.grid-template-columns]="columns()">
                <span></span>
                @for (c of cells(); track c.day) {
                  <div class="flex min-w-0 flex-col gap-0.5">
                    <button type="button" class="flex h-8 items-center justify-center gap-1.5 rounded-[8px] border-0 text-[12px]" [class]="c.today ? 'bg-black font-semibold text-white' : 'bg-white font-medium text-black'"
                      (click)="openDay(c.day)" [attr.aria-label]="dayLabel(c)" [attr.aria-current]="c.today ? 'date' : null">{{ shortDay(c.date) }}</button>
                    @for (i of c.allDay; track i.key) {
                      <button type="button" class="block h-5 w-full truncate rounded-[6px] border-0 px-1.5 text-start text-[11px] font-medium" [class]="tone[i.source].item"
                        [class.opacity-50]="i.done" [title]="i.title" (click)="open(i)">{{ i.title }}</button>
                    }
                  </div>
                }
              </div>
              <div class="grid gap-0.5" [style.grid-template-columns]="columns()">
                <div aria-hidden="true">
                  @for (h of hours; track h) { <div class="num pe-1 text-end text-[10px] leading-none text-faint" [style.height.px]="hourPx">{{ hourLabel(h) }}</div> }
                </div>
                @for (c of cells(); track c.day) {
                  <div class="relative min-w-0 overflow-hidden rounded-[8px] bg-white" [style.height.px]="hourPx * 24">
                    @for (h of hours; track h) {
                      @if (canWrite()) {
                        <button type="button" tabindex="-1" class="block w-full border-0 border-t border-solid border-line bg-transparent p-0" [style.height.px]="hourPx"
                          (click)="newEvent(c.day, h)" [attr.aria-label]="'nx.cal.newAt' | translate: { day: longDay(c.date), time: hourLabel(h) }"></button>
                      } @else {
                        <div class="border-0 border-t border-solid border-line" [style.height.px]="hourPx"></div>
                      }
                    }
                    @for (b of c.blocks; track b.item.key) {
                      <button type="button" class="absolute overflow-hidden rounded-[6px] border border-solid border-white px-1.5 py-0.5 text-start text-[11px] font-medium leading-tight" [class]="tone[b.item.source].item"
                        [style.top.%]="b.top" [style.height.%]="b.height" [style.inset-inline-start.%]="(b.lane / b.lanes) * 100" [style.width.%]="100 / b.lanes"
                        [title]="b.item.title" (click)="open(b.item)">
                        <span class="block truncate">{{ b.item.title }}</span>
                        @if (b.item.start; as st) { <span class="num block truncate font-normal">{{ time(st) }}@if (b.item.end; as en) { – {{ time(en) }} }</span> }
                      </button>
                    }
                  </div>
                }
              </div>
            </div>
          </div>
        </section>
      }

      @if (!loading() && !error() && !visible().length) {
        <p class="mt-2 text-[13px] text-secondary">{{ 'nx.cal.empty' | translate }}</p>
      }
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
  protected readonly hours = HOURS;
  protected readonly hourPx = HOUR_PX;
  protected readonly monthMax = MONTH_MAX;

  readonly view = signal<CalView>(storedView());
  readonly anchor = signal<Date>(addDays(new Date(), 0));
  readonly hidden = signal<ReadonlySet<SourceKey>>(storedHidden());
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private readonly events = signal<CalendarEvent[]>([]);
  private readonly feed = signal<CalendarFeedItem[]>([]);
  protected readonly google = signal<GoogleCalendarStatus | null>(null);
  protected readonly googleOpen = signal(false);
  protected readonly draft = signal<EventDraft | null>(null);
  protected readonly detail = signal<CalendarFeedItem | null>(null);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private seq = 0;

  protected readonly canWrite = computed(() => this.state.hasAuthority('CALENDAR_WRITE'));
  protected readonly canAdmin = computed(() => this.state.hasAuthority('ADMIN_ACCESS'));
  /** The sources this person may see at all. */
  protected readonly sources = computed(() => SOURCES.filter(s => SOURCE_AUTHORITIES[s].some(a => this.state.hasAuthority(a))));

  protected readonly days = computed(() => viewDays(this.view(), this.anchor()));

  private readonly items = computed<CalItem[]>(() => {
    this.i18n.currentLang();
    return [...this.events().map(fromEvent), ...this.feed().map(f => fromFeed(f, this.feedTitle(f)))];
  });
  protected readonly visible = computed(() => {
    const hidden = this.hidden();
    const first = isoDay(this.days()[0]);
    const last = isoDay(this.days()[this.days().length - 1]);
    return this.items().filter(i => !hidden.has(i.source) && i.startDay <= last && i.endDay >= first);
  });

  protected readonly cells = computed<DayCell[]>(() => {
    const days = this.days();
    const byDay = itemsByDay(this.visible(), days);
    const month = this.anchor().getMonth();
    const today = isoDay(new Date());
    const timed = this.view() !== 'month';
    return days.map(date => {
      const day = isoDay(date);
      const items = byDay.get(day) ?? [];
      return {
        day, date, number: date.getDate(), inMonth: !timed ? date.getMonth() === month : true, today: day === today, items,
        allDay: timed ? items.filter(i => i.allDay) : [], blocks: timed ? layoutDay(items, day) : [],
      };
    });
  });

  protected readonly columns = computed(() => `40px repeat(${this.days().length}, minmax(0, 1fr))`);

  protected readonly weekdays = computed(() => {
    const f = new Intl.DateTimeFormat(this.i18n.currentLang(), { weekday: 'short' });
    return this.days().slice(0, 7).map(d => f.format(d));
  });

  protected readonly viewOptions = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return CAL_VIEWS.map(v => ({ value: v, label: this.i18n.t('nx.cal.view.' + v) }));
  });

  /** The period on screen, as the page's figure: "December 2026", "28 Dec – 3 Jan 2027", "Wed 30 December 2026". */
  protected readonly hero = computed(() => {
    const lang = this.i18n.currentLang();
    const a = this.anchor();
    const days = this.days();
    const year = (d: Date): string => ' ' + new Intl.DateTimeFormat(lang, { year: 'numeric' }).format(d);
    if (this.view() === 'month') return { figure: new Intl.DateTimeFormat(lang, { month: 'long' }).format(a), trailing: year(a) };
    if (this.view() === 'day') return { figure: new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'long' }).format(a), trailing: year(a) };
    const short = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
    return { figure: `${short.format(days[0])} – ${short.format(days[6])}`, trailing: year(days[6]) };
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

  constructor() {
    // The working day comes into sight when a week or a day opens.
    effect(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = 7 * HOUR_PX;
    });
  }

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
    const days = this.days();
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

  protected day(iso: string): Date { return parseDay(iso); }
  protected money(v: number): string { return formatMoney(v); }
  protected time(d: Date): string { return timeOf(d); }
  protected hourLabel(h: number): string { return `${String(h).padStart(2, '0')}:00`; }

  protected shortDay(d: Date): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { weekday: 'short', day: 'numeric' }).format(d);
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

function read(key: string): string {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function store(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts for the visit */ }
}
