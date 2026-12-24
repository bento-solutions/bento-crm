import { DayEntry, DayInfo, Timesheet } from '../../services/domains/hr-time.service';

/** HR step 4: pure helpers of the weekly timesheet (Pointage) and its checks, kept apart for the tests. */

/** One editable row of the week: numbers as typed (null when empty). */
export interface DayDraft {
  date: string;
  info: DayInfo | null;
  hours: number | null;
  ot25: number | null;
  ot50: number | null;
  ot100: number | null;
  reason: string;
  note: string;
}

export type DayProblem = 'reason' | 'over24' | 'negative' | null;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (date: string) => new Date(date + 'T12:00:00Z');

export function addDays(date: string, n: number): string {
  const d = at(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** The Monday of the week holding date. */
export function mondayOf(date: string): string {
  const d = at(date);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

export function todayIso(now = new Date()): string {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

const n = (v: number | null | undefined) => Number(v) || 0;

/** The seven rows of the week, Monday first, from what is saved and what the days already are. */
export function draftOf(t: Timesheet): DayDraft[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(t.weekStart, i);
    const d = t.days.find(x => x.date === date);
    const zeroToNull = (v: number | null | undefined) => (v ? Number(v) : null);
    return {
      date, info: t.calendar.find(c => c.date === date) ?? null,
      hours: d ? zeroToNull(d.hours) : null, ot25: d ? zeroToNull(d.overtime25) : null, ot50: d ? zeroToNull(d.overtime50) : null,
      ot100: d ? zeroToNull(d.overtime100) : null, reason: d?.overtimeReason ?? '', note: d?.note ?? '',
    };
  });
}

export function overtimeOf(d: DayDraft): number { return n(d.ot25) + n(d.ot50) + n(d.ot100); }

/** A day of approved leave or sick leave: hours typed on it stay on the week but are not worked time. */
export function onLeave(d: DayDraft): boolean { return !!(d.info?.leave || d.info?.sick); }

/** Hours typed on a leave day: shown, never counted or paid (the server does the same). */
export function notCountedOf(d: DayDraft): number { return onLeave(d) ? n(d.hours) + overtimeOf(d) : 0; }

/** What stops a day from being saved, as the server would refuse it. */
export function problemOf(d: DayDraft): DayProblem {
  if ([d.hours, d.ot25, d.ot50, d.ot100].some(v => n(v) < 0)) return 'negative';
  if (n(d.hours) + overtimeOf(d) > 24) return 'over24';
  if (overtimeOf(d) > 0 && !d.reason.trim()) return 'reason';
  return null;
}

/** The days to send: only those with something in them. */
export function entriesOf(draft: DayDraft[]): DayEntry[] {
  return draft
    .filter(d => n(d.hours) || overtimeOf(d) || d.note.trim())
    .map(d => ({
      date: d.date, hours: n(d.hours), overtime25: n(d.ot25), overtime50: n(d.ot50), overtime100: n(d.ot100),
      overtimeReason: d.reason.trim() || null, note: d.note.trim() || null,
    }));
}

/** notCounted: the hours typed on leave days, left out of every other total. */
export interface WeekTotals { hours: number; ot25: number; ot50: number; ot100: number; overtime: number; notCounted: number }

export function totalsOf(draft: DayDraft[]): WeekTotals {
  const t = { hours: 0, ot25: 0, ot50: 0, ot100: 0, overtime: 0, notCounted: 0 };
  for (const d of draft) {
    if (onLeave(d)) { t.notCounted += notCountedOf(d); continue; }
    t.hours += n(d.hours); t.ot25 += n(d.ot25); t.ot50 += n(d.ot50); t.ot100 += n(d.ot100);
  }
  t.overtime = t.ot25 + t.ot50 + t.ot100;
  return t;
}

/** Hours as people read them: 7.5 → "7,5" in French, "7.5" in English; nothing for zero. */
export function hoursText(v: number | null | undefined, lang = 'fr'): string {
  const x = n(v);
  if (!x) return '—';
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 2 }).format(x);
}
