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

/** The days a view shows around a date: six full weeks for a month, Monday to Sunday for a week, the day itself. */
export function viewDays(view: CalView, anchor: Date): Date[] {
  if (view === 'day') return [addDays(anchor, 0)];
  if (view === 'week') { const first = startOfWeek(anchor); return Array.from({ length: 7 }, (_, i) => addDays(first, i)); }
  const first = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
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

/** A timed item placed in a day column: where it starts and how tall it is (percent of the day), and its lane among overlapping items. */
export interface DayBlock {
  item: CalItem;
  top: number;
  height: number;
  lane: number;
  lanes: number;
}

const DAY_MINUTES = 24 * 60;
/** Short events stay tall enough to read and click. */
const MIN_MINUTES = 30;

/** Lays out a day's timed items side by side where they overlap. */
export function layoutDay(items: CalItem[], day: string): DayBlock[] {
  const dayStart = parseDay(day).getTime();
  const timed = items.filter(i => !i.allDay && i.start && i.end).map(item => {
    const from = Math.max(0, Math.round((item.start!.getTime() - dayStart) / 60000));
    const to = Math.min(DAY_MINUTES, Math.max(from + MIN_MINUTES, Math.round((item.end!.getTime() - dayStart) / 60000)));
    return { item, from: Math.min(from, DAY_MINUTES - MIN_MINUTES), to };
  }).sort((a, b) => a.from - b.from || b.to - a.to);

  const blocks: DayBlock[] = [];
  let group: { block: DayBlock; to: number }[] = [];
  let groupEnd = -1;
  const close = (): void => {
    const lanes = Math.max(0, ...group.map(g => g.block.lane)) + 1;
    for (const g of group) g.block.lanes = lanes;
    group = [];
  };
  for (const t of timed) {
    if (group.length && t.from >= groupEnd) close();
    const taken = new Set(group.filter(g => g.to > t.from).map(g => g.block.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    const block: DayBlock = { item: t.item, top: (t.from / DAY_MINUTES) * 100, height: ((t.to - t.from) / DAY_MINUTES) * 100, lane, lanes: 1 };
    blocks.push(block);
    group.push({ block, to: t.to });
    groupEnd = Math.max(groupEnd, t.to);
  }
  if (group.length) close();
  return blocks;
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
