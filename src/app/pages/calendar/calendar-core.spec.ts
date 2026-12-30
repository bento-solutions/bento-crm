import { describe, expect, it } from 'vitest';
import { CalendarEvent, CalendarFeedItem } from '../../services/domains/calendar.service';
import {
  CalItem, compareItems, fromEvent, fromFeed, isoDay, itemsByDay, layoutDay, parseDay, parseGuests, shiftAnchor, startOfWeek, timeOf, toInstant, viewDays,
} from './calendar-core';

const at = (day: string, time: string): string => toInstant(day, time);
const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: '1', title: 'Meeting', allDay: false, start: at('2026-12-30', '09:00'), end: at('2026-12-30', '10:00'), timeZone: 'Africa/Casablanca',
  guests: [], origin: 'BENTO', sync: 'LOCAL', updatedAt: at('2026-12-01', '08:00'), ...over,
});
const timed = (key: string, day: string, from: string, to: string): CalItem => ({ ...fromEvent(event({ id: key, start: at(day, from), end: at(day, to) })), key });

describe('calendar dates', () => {
  it('starts weeks on Monday', () => {
    expect(isoDay(startOfWeek(parseDay('2026-12-30')))).toBe('2026-12-28');
    expect(isoDay(startOfWeek(parseDay('2027-01-03')))).toBe('2026-12-28');
    expect(isoDay(startOfWeek(parseDay('2026-12-28')))).toBe('2026-12-28');
  });

  it('shows six full weeks for a month, seven days for a week, one for a day', () => {
    const month = viewDays('month', parseDay('2026-12-30'));
    expect(month.length).toBe(42);
    expect(isoDay(month[0])).toBe('2026-11-30');
    expect(isoDay(month[41])).toBe('2027-01-10');
    expect(viewDays('week', parseDay('2026-12-30')).map(isoDay)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(viewDays('day', parseDay('2026-12-30')).map(isoDay)).toEqual(['2026-12-30']);
  });

  it('moves by a month, a week or a day, without skipping a short month', () => {
    expect(isoDay(shiftAnchor('month', parseDay('2027-01-31'), 1))).toBe('2027-02-01');
    expect(isoDay(shiftAnchor('month', parseDay('2027-01-15'), -1))).toBe('2026-12-01');
    expect(isoDay(shiftAnchor('week', parseDay('2026-12-30'), 1))).toBe('2027-01-06');
    expect(isoDay(shiftAnchor('day', parseDay('2026-12-31'), 1))).toBe('2027-01-01');
  });

  it('turns a form day and time into an instant and back', () => {
    const d = new Date(toInstant('2026-12-30', '14:30'));
    expect(isoDay(d)).toBe('2026-12-30');
    expect(timeOf(d)).toBe('14:30');
  });
});

describe('calendar items', () => {
  it('keeps an all-day event on its own days, the last one included', () => {
    const i = fromEvent(event({ allDay: true, startDate: '2026-12-30', endDate: '2027-01-01' }));
    expect([i.allDay, i.startDay, i.endDay]).toEqual([true, '2026-12-30', '2027-01-01']);
  });

  it('does not spill an event that ends at midnight onto the next day', () => {
    const i = fromEvent(event({ start: at('2026-12-30', '22:00'), end: at('2026-12-31', '00:00') }));
    expect([i.startDay, i.endDay]).toEqual(['2026-12-30', '2026-12-30']);
  });

  it('reads another module\'s item as an all-day item of its source, faded once settled', () => {
    const feed = (over: Partial<CalendarFeedItem>): CalendarFeedItem => ({ source: 'TASK', id: 't', start: '2026-12-30', end: '2026-12-30', ...over });
    expect(fromFeed(feed({ status: 'DONE' }), 'Call back').done).toBe(true);
    expect(fromFeed(feed({ status: 'TODO' }), 'Call back').done).toBe(false);
    expect(fromFeed(feed({ source: 'SICK_LEAVE', end: '2027-01-02' }), 'Sara').source).toBe('leave');
    expect(fromFeed(feed({ source: 'BILL' }), 'Bill 12').source).toBe('invoices');
    expect(fromFeed(feed({ source: 'LEAVE', end: '2027-01-02' }), 'Sara').endDay).toBe('2027-01-02');
  });

  it('lists an item on every day it touches, all-day first, then by time', () => {
    const days = viewDays('week', parseDay('2026-12-30'));
    const leave = fromFeed({ source: 'LEAVE', id: 'l', start: '2026-12-29', end: '2026-12-31' }, 'Sara');
    const late = timed('late', '2026-12-30', '15:00', '16:00');
    const early = timed('early', '2026-12-30', '09:00', '10:00');
    const by = itemsByDay([late, early, leave], days);
    expect(by.get('2026-12-28')).toEqual([]);
    expect(by.get('2026-12-29')!.map(i => i.key)).toEqual(['LEAVE-l']);
    expect(by.get('2026-12-30')!.map(i => i.key)).toEqual(['LEAVE-l', 'early', 'late']);
    expect([late, early, leave].sort(compareItems).map(i => i.key)).toEqual(['LEAVE-l', 'early', 'late']);
  });
});

describe('day layout', () => {
  it('places an event by its time of day', () => {
    const [b] = layoutDay([timed('a', '2026-12-30', '06:00', '12:00')], '2026-12-30');
    expect([b.top, b.height, b.lane, b.lanes]).toEqual([25, 25, 0, 1]);
  });

  it('puts overlapping events side by side and reuses a lane once it is free', () => {
    const blocks = layoutDay([
      timed('a', '2026-12-30', '09:00', '11:00'), timed('b', '2026-12-30', '10:00', '12:00'), timed('c', '2026-12-30', '11:00', '12:00'),
      timed('d', '2026-12-30', '14:00', '15:00'),
    ], '2026-12-30');
    const of = (k: string) => blocks.find(b => b.item.key === k)!;
    expect([of('a').lane, of('b').lane, of('c').lane]).toEqual([0, 1, 0]);
    expect([of('a').lanes, of('b').lanes, of('c').lanes]).toEqual([2, 2, 2]);
    expect([of('d').lane, of('d').lanes]).toEqual([0, 1]);
  });

  it('keeps a short event tall enough to click, cuts one that runs past midnight, and leaves all-day items out', () => {
    const short = layoutDay([timed('s', '2026-12-30', '09:00', '09:05')], '2026-12-30')[0];
    expect(short.height).toBeCloseTo((30 / 1440) * 100, 5);
    const night = fromEvent(event({ id: 'n', start: at('2026-12-30', '22:00'), end: at('2026-12-31', '02:00') }));
    expect(layoutDay([night], '2026-12-30')[0].height).toBeCloseTo((120 / 1440) * 100, 5);
    expect(layoutDay([night], '2026-12-31')[0].top).toBe(0);
    expect(layoutDay([fromEvent(event({ allDay: true, startDate: '2026-12-30', endDate: '2026-12-30' }))], '2026-12-30')).toEqual([]);
  });
});

describe('guests', () => {
  it('reads addresses separated by commas, semicolons or spaces, once each, in lower case', () => {
    expect(parseGuests('Sara@Atlas.ma, omar@atlas.ma; sara@atlas.ma')).toEqual({ emails: ['sara@atlas.ma', 'omar@atlas.ma'], invalid: [] });
  });

  it('hands back what is not an address', () => {
    expect(parseGuests('sara@atlas.ma omar')).toEqual({ emails: ['sara@atlas.ma'], invalid: ['omar'] });
    expect(parseGuests('  ')).toEqual({ emails: [], invalid: [] });
  });
});
