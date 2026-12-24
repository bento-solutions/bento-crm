import { CalendarDay, CalendarEntry, CalendarRow, LeaveSettings, WeekDay } from '../../services/domains/hr-leave.service';

/** HR step 3 helpers kept pure (tested in leave-core.spec.ts): months, the calendar grid, days and names. */

/** "2026-12" moved by n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** The entry an employee has on a day: sick leave wins over leave (the law counts the sick days, not leave). */
export function entryOn(row: CalendarRow, date: string): CalendarEntry | null {
  let found: CalendarEntry | null = null;
  for (const e of row.entries) {
    if (e.from > date || e.to < date) continue;
    if (e.kind === 'SICK') return e;
    if (!found || (found.status === 'PENDING' && e.status === 'APPROVED')) found = e;
  }
  return found;
}

/** What a calendar cell shows: rest day, holiday, sick, approved or pending leave, or nothing. */
export type CellKind = 'rest' | 'holiday' | 'sick' | 'leave' | 'pending' | null;

export function cellKind(row: CalendarRow, day: CalendarDay): CellKind {
  const e = entryOn(row, day.date);
  if (e?.kind === 'SICK') return 'sick';
  if (day.holiday) return 'holiday';
  if (!day.working) return 'rest';
  if (!e) return null;
  return e.status === 'PENDING' ? 'pending' : 'leave';
}

/** Days away from work in the month shown (working days with an entry). */
export function daysAway(row: CalendarRow, days: CalendarDay[]): number {
  return days.filter(d => d.working && entryOn(row, d.date)).length;
}

/** Inclusive calendar days between two ISO dates (0 when the end is before the start). */
export function calendarDays(from: string, to: string): number {
  if (!from || !to || to < from) return 0;
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000) + 1;
}

/** 1.5 → "1,5", 2 → "2" in French; the decimal mark of the language otherwise. */
export function formatDays(v: number | null | undefined, lang = 'fr'): string {
  const n = Number(v ?? 0);
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-MA', { maximumFractionDigits: 2 }).format(n);
}

/** The people whose name holds every word said ("karim", "alaoui karim"); accents and case ignored. */
export function matchByName<T>(people: T[], name: unknown, nameOf: (p: T) => string): T[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = fold(String(name ?? '')).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return people.filter(p => { const n = fold(nameOf(p)); return words.every(w => n.includes(w)); });
}

/** The working week in the order of the week, whatever order it was ticked in. */
export function sortWeek(days: WeekDay[], week: WeekDay[]): WeekDay[] {
  return week.filter(d => days.includes(d));
}

/** Waiting days the employer does not pay, as the settings say (3 by law: dahir 1-72-184 art. 34). */
export function unpaidWaiting(s: Pick<LeaveSettings, 'waitingDaysPaid'>, waitingDays: number): number {
  return s.waitingDaysPaid ? 0 : waitingDays;
}

/** Expired or within 30 days of its expiry date. */
export function expiryOf(expiresOn: string | null, today: string): 'EXPIRED' | 'SOON' | null {
  if (!expiresOn) return null;
  if (expiresOn < today) return 'EXPIRED';
  const limit = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 86_400_000).toISOString().slice(0, 10);
  return expiresOn <= limit ? 'SOON' : null;
}

/** "12 kB", "1.4 MB". */
export function fileSize(bytes: number | null | undefined): string {
  const b = Number(bytes ?? 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} kB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
