import { describe, expect, it } from 'vitest';
import { Timesheet } from '../../services/domains/hr-time.service';
import { addDays, draftOf, entriesOf, hoursText, mondayOf, problemOf, totalsOf } from './time-core';

const sheet: Timesheet = {
  id: 't1', employeeId: 'e1', employeeName: 'Karim Alaoui', weekStart: '2026-12-07', status: 'DRAFT',
  days: [
    { date: '2026-12-08', hours: 8, overtime25: 2, overtime50: 0, overtime100: 0, overtimeReason: 'Inventaire', note: null },
    { date: '2026-12-13', hours: 0, overtime25: 0, overtime50: 0, overtime100: 3, overtimeReason: 'Livraison', note: null },
  ],
  calendar: [{ date: '2026-12-13', working: false, holiday: null, leave: null, sick: false, locked: false }],
  hours: 8, overtime25: 2, overtime50: 0, overtime100: 3, expectedHours: 44, submittedAt: null, decidedByName: null, decidedAt: null,
  decisionNote: null, editable: true, notCountedHours: 0,
};

describe('time-core', () => {
  it('finds the Monday of a week', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('lays the week out Monday to Sunday with what is saved', () => {
    const d = draftOf(sheet);
    expect(d.map(x => x.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(d[1]).toMatchObject({ hours: 8, ot25: 2, ot50: null, reason: 'Inventaire' });
    expect(d[6].info?.working).toBe(false);
    expect(d[6].hours).toBeNull();
    expect(totalsOf(d)).toEqual({ hours: 8, ot25: 2, ot50: 0, ot100: 3, overtime: 5, notCounted: 0 });
  });

  it('keeps hours typed on a leave or sick day out of the totals', () => {
    const onLeave = { ...sheet, calendar: [
      { date: '2026-12-08', working: true, holiday: null, leave: 'Congé payé annuel', sick: false, locked: false },
      { date: '2026-12-13', working: false, holiday: null, leave: null, sick: true, locked: false },
    ] };
    expect(totalsOf(draftOf(onLeave))).toEqual({ hours: 0, ot25: 0, ot50: 0, ot100: 0, overtime: 0, notCounted: 13 });
  });

  it('checks a day as the server does', () => {
    const d = draftOf(sheet);
    expect(problemOf(d[1])).toBeNull();
    expect(problemOf({ ...d[1], reason: ' ' })).toBe('reason');
    expect(problemOf({ ...d[1], hours: 20, ot50: 3 })).toBe('over24');
    expect(problemOf({ ...d[1], hours: -1 })).toBe('negative');
  });

  it('sends only the days with something in them', () => {
    const d = draftOf(sheet);
    d[0].hours = 8;
    d[2].note = '  ';
    const e = entriesOf(d);
    expect(e.map(x => x.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-13']);
    expect(e[0]).toEqual({ date: '2026-12-07', hours: 8, overtime25: 0, overtime50: 0, overtime100: 0, overtimeReason: null, note: null });
  });

  it('writes hours in the reader\'s language', () => {
    expect(hoursText(7.5, 'fr')).toBe('7,5');
    expect(hoursText(7.5, 'en')).toBe('7.5');
    expect(hoursText(0)).toBe('—');
  });
});
