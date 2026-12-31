import { CalendarEvent, CalendarFeedItem, FeedSource } from '../../services/domains/calendar.service';

/** The calendar's date arithmetic and layout, kept apart from the page so it can be tested without a browser. */

export type CalView = 'month' | 'week' | 'day';
export const CAL_VIEWS: CalView[] = ['month', 'week', 'day'];

/** What the calendar shows, each with its own filter and colour. */
export type SourceKey = 'events' | 'tasks' | 'missions' | 'tax' | 'leave' | 'invoices';
export const SOURCES: SourceKey[] = ['events', 'tasks', 'missions', 'tax', 'leave', 'invoices'];

/** The authorities that let someone see a source (any one of them); events need the calendar's own. */
export const SOURCE_AUTHORITIES: Record<SourceKey, string[]> = {
  events: ['CALENDAR_READ'],
  tasks: ['TASKS_READ'],
  missions: ['PARTNERS_READ'],
  tax: ['INVOICES_READ', 'PAYMENTS_READ'],
  leave: ['HR_READ'],
  invoices: ['INVOICES_READ'],
};

const FEED_SOURCE: Record<FeedSource, SourceKey> = {
  TASK: 'tasks', MISSION: 'missions', TAX: 'tax', LEAVE: 'leave', SICK_LEAVE: 'leave', INVOICE: 'invoices', BILL: 'invoices',
};

/** One thing on the calendar: an event or another module's dated item. */
export interface CalItem {
  key: string;
  source: SourceKey;
  title: string;
  /** Without a time of day: all-day events and every item of another module. */
  allDay: boolean;
  /** Timed items only. */
  start: Date | null;
  end: Date | null;
  /** First and last day it touches, yyyy-mm-dd, both included. */
  startDay: string;
  endDay: string;
  /** Finished or settled, shown faded. */
  done: boolean;
  event?: CalendarEvent;
  feed?: CalendarFeedItem;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** yyyy-mm-dd of a date in the browser's time zone. */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Midnight (browser time) of a yyyy-mm-dd day. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** The Monday of the week a date is in. */
export function startOfWeek(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}

/** The days a view shows around a date: six full weeks for a month, Monday to Sunday (or to Friday, without the weekend) for a week, the day itself. */
export function viewDays(view: CalView, anchor: Date, weekends = true): Date[] {
  if (view === 'day') return [addDays(anchor, 0)];
  if (view === 'week') { const first = startOfWeek(anchor); return Array.from({ length: weekends ? 7 : 5 }, (_, i) => addDays(first, i)); }
  const first = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** ISO week number: weeks start on Monday and week 1 holds the year's first Thursday. */
export function weekNumber(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3);
  const jan4 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}

/** The date a view moves to with "next" (1) or "previous" (-1). A month keeps to its first day, so 31 January goes to February. */
export function shiftAnchor(view: CalView, anchor: Date, step: number): Date {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + step, 1);
  return addDays(anchor, step * (view === 'week' ? 7 : 1));
}

export function fromEvent(e: CalendarEvent): CalItem {
  if (e.allDay && e.startDate) {
    return { key: 'e-' + e.id, source: 'events', title: e.title, allDay: true, start: null, end: null, startDay: e.startDate, endDay: e.endDate || e.startDate, done: false, event: e };
  }
  const start = new Date(e.start);
  const end = new Date(e.end);
  // An event that ends at midnight does not touch the day that starts then.
  const lastMoment = end.getTime() > start.getTime() ? new Date(end.getTime() - 1) : end;
  return { key: 'e-' + e.id, source: 'events', title: e.title, allDay: false, start, end, startDay: isoDay(start), endDay: isoDay(lastMoment), done: false, event: e };
}

const DONE = new Set(['DONE', 'PAID', 'CANCELLED']);

export function fromFeed(f: CalendarFeedItem, title: string): CalItem {
  return { key: f.source + '-' + f.id, source: FEED_SOURCE[f.source], title, allDay: true, start: null, end: null, startDay: f.start, endDay: f.end || f.start, done: DONE.has(f.status ?? ''), feed: f };
}

/** All-day items first (events before the other modules' items), then by time, then by name. */
export function compareItems(a: CalItem, b: CalItem): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.allDay && (a.source === 'events') !== (b.source === 'events')) return a.source === 'events' ? -1 : 1;
  const t = (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0);
  return t !== 0 ? t : a.title.localeCompare(b.title);
}

/** The items of each day shown; an item that spans several days is listed on each. */
export function itemsByDay(items: CalItem[], days: Date[]): Map<string, CalItem[]> {
  const out = new Map<string, CalItem[]>();
  for (const d of days) out.set(isoDay(d), []);
  for (const item of items) {
    for (const [day, list] of out) if (item.startDay <= day && day <= item.endDay) list.push(item);
  }
  for (const list of out.values()) list.sort(compareItems);
  return out;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Drawn as one bar across its days: an all-day item of several days, or a timed one of a day or longer. */
export function isBar(i: CalItem): boolean {
  if (i.startDay === i.endDay) return false;
  return i.allDay || (!!i.start && !!i.end && i.end.getTime() - i.start.getTime() >= DAY_MS);
}

/** A bar's stretch in one row of days: its first column, how many it covers, its lane, and whether it goes on before or after the row. */
export interface BarSegment {
  item: CalItem;
  col: number;
  span: number;
  lane: number;
  before: boolean;
  after: boolean;
}

/**
 * Lays the bars of a row of days (a week, or a week without its weekend) in lanes, longest first.
 * Bars beyond `maxLanes` are left out and counted per day in `hidden`, for the day's "+n".
 */
export function barSegments(items: CalItem[], days: string[], maxLanes = Infinity): { bars: BarSegment[]; hidden: Map<string, number> } {
  const bars: BarSegment[] = [];
  const hidden = new Map<string, number>();
  if (!days.length) return { bars, hidden };
  const placed = items.filter(isBar).map(item => {
    const col = days.findIndex(d => d >= item.startDay);
    let last = -1;
    days.forEach((d, i) => { if (d <= item.endDay) last = i; });
    return { item, col, last };
  }).filter(p => p.col >= 0 && p.last >= p.col)
    .sort((a, b) => a.col - b.col || b.last - a.last || compareItems(a.item, b.item));
  const laneEnd: number[] = [];
  for (const p of placed) {
    let lane = 0;
    while (lane < laneEnd.length && laneEnd[lane] >= p.col) lane++;
    if (lane >= maxLanes) {
      for (let i = p.col; i <= p.last; i++) hidden.set(days[i], (hidden.get(days[i]) ?? 0) + 1);
      continue;
    }
    laneEnd[lane] = p.last;
    bars.push({ item: p.item, col: p.col, span: p.last - p.col + 1, lane, before: p.item.startDay < days[0], after: p.item.endDay > days[days.length - 1] });
  }
  return { bars, hidden };
}

/** The working day the hour rows show unless an event starts outside it. */
export const DAY_FROM = 8;
export const DAY_TO = 17;

/** The hours listed for the days on screen: the working day, widened to the earliest and latest start, or all 24. */
export function hourRange(items: CalItem[], all: boolean): number[] {
  let from = all ? 0 : DAY_FROM;
  let to = all ? 23 : DAY_TO;
  for (const i of items) {
    if (i.allDay || !i.start || isBar(i)) continue;
    from = Math.min(from, i.start.getHours());
    to = Math.max(to, i.start.getHours());
  }
  return Array.from({ length: to - from + 1 }, (_, n) => from + n);
}

/** The timed items that start on a day, by the hour they start in. */
export function itemsByHour(items: CalItem[], day: string): Map<number, CalItem[]> {
  const out = new Map<number, CalItem[]>();
  for (const i of items) {
    if (i.allDay || !i.start || isBar(i) || i.startDay !== day) continue;
    const h = i.start.getHours();
    out.set(h, [...(out.get(h) ?? []), i]);
  }
  for (const list of out.values()) list.sort(compareItems);
  return out;
}

/** Minutes of a day taken by timed events (each cut to the day; overlapping events both count). */
export function bookedMinutes(items: CalItem[], day: string): number {
  const from = parseDay(day).getTime();
  const to = addDays(parseDay(day), 1).getTime();
  let ms = 0;
  for (const i of items) {
    if (i.source !== 'events' || i.allDay || !i.start || !i.end) continue;
    ms += Math.max(0, Math.min(to, i.end.getTime()) - Math.max(from, i.start.getTime()));
  }
  return Math.round(ms / 60000);
}

export interface EventCount { count: number; minutes: number; }

/** The events among some items: all of them, those already over, and those still to come, with their hours (timed events only). */
export function eventStats(items: CalItem[], now: Date): { all: EventCount; past: EventCount; upcoming: EventCount } {
  const all = { count: 0, minutes: 0 };
  const past = { count: 0, minutes: 0 };
  const upcoming = { count: 0, minutes: 0 };
  const today = isoDay(now);
  for (const i of items) {
    if (i.source !== 'events') continue;
    const minutes = !i.allDay && i.start && i.end ? Math.max(0, Math.round((i.end.getTime() - i.start.getTime()) / 60000)) : 0;
    const over = i.allDay || !i.end ? i.endDay < today : i.end.getTime() <= now.getTime();
    for (const c of [all, over ? past : upcoming]) { c.count++; c.minutes += minutes; }
  }
  return { all, past, upcoming };
}

/** The people an item names: who a task is assigned to, who is on leave, an event's guests. */
export function peopleOf(i: CalItem): string[] {
  if (i.feed) return i.feed.person ? [i.feed.person] : [];
  return (i.event?.guests ?? []).map(g => (g.name || g.email || '').trim()).filter(Boolean);
}

/** Whether an item answers a search: its title, partner, place or people, whatever the case. */
export function matchesQuery(i: CalItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [i.title, i.feed?.partnerName, i.feed?.title, i.event?.location, i.event?.relatedName, ...peopleOf(i)];
  return hay.some(v => !!v && v.toLowerCase().includes(q));
}

/** A form's day and time as the instant the API expects (browser time zone, with its offset). */
export function toInstant(day: string, time: string): string {
  const [h, m] = time.split(':').map(Number);
  const d = parseDay(day);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toISOString();
}

/** hh:mm of a date, for a time field. */
export function timeOf(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Addresses typed in the guests field, separated by commas, semicolons or spaces; what is not an address comes back as invalid. */
export function parseGuests(text: string): { emails: string[]; invalid: string[] } {
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const value = raw.trim().toLowerCase();
    if (!value) continue;
    if (!EMAIL.test(value)) invalid.push(raw.trim());
    else if (!emails.includes(value)) emails.push(value);
  }
  return { emails, invalid };
}
