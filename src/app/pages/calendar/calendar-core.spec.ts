import { describe, expect, it } from 'vitest';
import { CalendarEvent, CalendarFeedItem } from '../../services/domains/calendar.service';
import {
  CalItem, barSegments, bookedMinutes, compareItems, eventStats, fromEvent, fromFeed, hourRange, isBar, isoDay, itemsByDay, itemsByHour, matchesQuery, parseDay, parseGuests,
  peopleOf, shiftAnchor, startOfWeek, timeOf, toInstant, viewDays, weekNumber,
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

describe('compact layout', () => {
  const leave = (id: string, start: string, end: string): CalItem => fromFeed({ source: 'LEAVE', id, start, end, person: 'Sara Idrissi' }, 'Sara on leave');
  const week = viewDays('week', parseDay('2026-12-30'), false).map(isoDay);

  it('leaves the weekend out of a week on request, and numbers weeks the ISO way', () => {
    expect(week).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    expect(weekNumber(parseDay('2026-12-28'))).toBe(53);
    expect(weekNumber(parseDay('2027-01-03'))).toBe(53);
    expect(weekNumber(parseDay('2027-01-04'))).toBe(1);
    expect(weekNumber(parseDay('2026-01-01'))).toBe(1);
  });

  it('draws leave of several days as one bar, cut at the row it leaves', () => {
    const { bars } = barSegments([leave('a', '2026-12-29', '2026-12-31'), leave('b', '2026-12-24', '2027-01-08'), leave('one', '2026-12-30', '2026-12-30')], week);
    const of = (k: string) => bars.find(b => b.item.key === 'LEAVE-' + k)!;
    expect(bars.length).toBe(2);
    expect([of('b').col, of('b').span, of('b').before, of('b').after, of('b').lane]).toEqual([0, 5, true, true, 0]);
    expect([of('a').col, of('a').span, of('a').before, of('a').after, of('a').lane]).toEqual([1, 3, false, false, 1]);
  });

  it('reuses a lane once it is free, and counts the bars it has no lane for', () => {
    const { bars, hidden } = barSegments([leave('a', '2026-12-28', '2026-12-29'), leave('b', '2026-12-30', '2026-12-31'), leave('c', '2026-12-28', '2026-12-30'), leave('d', '2026-12-29', '2026-12-30')], week, 2);
    expect(bars.map(b => [b.item.key, b.lane])).toEqual([['LEAVE-c', 0], ['LEAVE-a', 1], ['LEAVE-b', 1]]);
    expect([hidden.get('2026-12-29'), hidden.get('2026-12-30'), hidden.get('2026-12-28')]).toEqual([1, 1, undefined]);
  });

  it('keeps a bar that starts on a hidden weekend from the first day shown, and drops one that only touches the weekend', () => {
    const next = viewDays('week', parseDay('2027-01-06'), false).map(isoDay);
    const { bars } = barSegments([leave('w', '2027-01-02', '2027-01-05'), leave('x', '2027-01-09', '2027-01-10')], next);
    expect(bars.map(b => [b.item.key, b.col, b.span, b.before])).toEqual([['LEAVE-w', 0, 2, true]]);
  });

  it('treats a night event as a timed one and a two-day seminar as a bar', () => {
    expect(isBar(fromEvent(event({ start: at('2026-12-30', '22:00'), end: at('2026-12-31', '02:00') })))).toBe(false);
    expect(isBar(fromEvent(event({ start: at('2026-12-29', '09:00'), end: at('2026-12-31', '17:00') })))).toBe(true);
    expect(isBar(fromEvent(event({ allDay: true, startDate: '2026-12-30', endDate: '2026-12-30' })))).toBe(false);
  });

  it('lists the working day, widened to an early or late start, or all 24 hours', () => {
    expect(hourRange([], false)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    const range = hourRange([timed('a', '2026-12-30', '06:30', '07:00'), timed('b', '2026-12-30', '20:00', '21:00')], false);
    expect([range[0], range[range.length - 1]]).toEqual([6, 20]);
    expect(hourRange([], true).length).toBe(24);
  });

  it('puts each event in the hour it starts in, on its first day only', () => {
    const by = itemsByHour([timed('b', '2026-12-30', '14:30', '15:00'), timed('a', '2026-12-30', '14:00', '15:00'), timed('c', '2026-12-31', '14:00', '15:00'), leave('l', '2026-12-30', '2026-12-30')], '2026-12-30');
    expect([...by.keys()]).toEqual([14]);
    expect(by.get(14)!.map(i => i.key)).toEqual(['a', 'b']);
  });

  it('adds up the hours of a day, cutting an event at midnight', () => {
    const night = fromEvent(event({ id: 'n', start: at('2026-12-30', '22:00'), end: at('2026-12-31', '02:00') }));
    const items = [timed('a', '2026-12-30', '09:00', '11:30'), night, leave('l', '2026-12-30', '2026-12-30')];
    expect(bookedMinutes(items, '2026-12-30')).toBe(270);
    expect(bookedMinutes(items, '2026-12-31')).toBe(120);
  });

  it('counts the events that are over and those to come, with their hours', () => {
    const s = eventStats([timed('a', '2026-12-30', '09:00', '10:00'), timed('b', '2026-12-30', '15:00', '17:00'), leave('l', '2026-12-30', '2026-12-30')], new Date(at('2026-12-30', '12:00')));
    expect([s.all, s.past, s.upcoming]).toEqual([{ count: 2, minutes: 180 }, { count: 1, minutes: 60 }, { count: 1, minutes: 120 }]);
  });

  it('finds an item by its title, partner, place or people', () => {
    const e = fromEvent(event({ title: 'Visite', location: 'Casablanca', relatedName: 'Atlas SARL', guests: [{ email: 'omar@atlas.ma', name: 'Omar' }] }));
    expect(['visite', 'CASA', 'atlas', 'omar', ''].map(q => matchesQuery(e, q))).toEqual([true, true, true, true, true]);
    expect(matchesQuery(e, 'rabat')).toBe(false);
    expect(peopleOf(e)).toEqual(['Omar']);
    expect(peopleOf(leave('l', '2026-12-30', '2026-12-30'))).toEqual(['Sara Idrissi']);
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
