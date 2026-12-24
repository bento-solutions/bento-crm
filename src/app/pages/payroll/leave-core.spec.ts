import { describe, expect, it } from 'vitest';
import { CalendarDay, CalendarRow, WEEK } from '../../services/domains/hr-leave.service';
import {
  calendarDays, cellKind, daysAway, entryOn, expiryOf, fileSize, formatDays, matchByName, shiftMonth, sortWeek, unpaidWaiting,
} from './leave-core';

const row: CalendarRow = {
  employeeId: 'k', name: 'Karim Alaoui', unitName: 'Ventes', entries: [
    { id: 'l1', kind: 'LEAVE', code: 'CP', label: 'Congé payé', status: 'APPROVED', from: '2026-12-14', to: '2026-12-24' },
    { id: 's1', kind: 'SICK', code: 'SICK', label: 'Arrêt maladie', status: 'ACTIVE', from: '2026-12-21', to: '2026-12-23' },
    { id: 'l2', kind: 'LEAVE', code: 'FORMATION', label: 'Formation', status: 'PENDING', from: '2026-12-28', to: '2026-12-29' },
  ],
};
const day = (date: string, working = true, holiday: string | null = null): CalendarDay => ({ date, working, holiday });

describe('HR step 3 helpers', () => {
  it('moves months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-03', -14)).toBe('2025-01');
  });

  it('shows sick days over leave, holidays and rest days, and pending leave apart', () => {
    expect(entryOn(row, '2026-12-22')?.kind).toBe('SICK');
    expect(cellKind(row, day('2026-12-15'))).toBe('leave');
    expect(cellKind(row, day('2026-12-22'))).toBe('sick');
    expect(cellKind(row, day('2026-12-18', true, 'Jour férié'))).toBe('holiday');
    expect(cellKind(row, day('2026-12-20', false))).toBe('rest');
    expect(cellKind(row, day('2026-12-28'))).toBe('pending');
    expect(cellKind(row, day('2026-12-02'))).toBeNull();
  });

  it('counts the working days away in the month', () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-20', '2026-12-22', '2026-12-28', '2026-12-30'].map(d => day(d, d !== '2026-12-20'));
    expect(daysAway(row, days)).toBe(4);
  });

  it('counts calendar days inclusively', () => {
    expect(calendarDays('2026-12-01', '2026-12-05')).toBe(5);
    expect(calendarDays('2026-12-31', '2027-01-01')).toBe(2);
    expect(calendarDays('2026-12-05', '2026-12-01')).toBe(0);
  });

  it('writes days with the language decimal mark', () => {
    expect(formatDays(1.5)).toBe('1,5');
    expect(formatDays(2)).toBe('2');
    expect(formatDays(20.75, 'en')).toBe('20.75');
  });

  it('finds people by the words said, accents ignored', () => {
    const people = [{ n: 'Karim Alaoui' }, { n: 'Nadia Tazi' }, { n: 'Karim Bennani' }, { n: 'Hélène Fassi' }];
    expect(matchByName(people, 'karim', p => p.n)).toHaveLength(2);
    expect(matchByName(people, 'alaoui karim', p => p.n).map(p => p.n)).toEqual(['Karim Alaoui']);
    expect(matchByName(people, 'helene', p => p.n).map(p => p.n)).toEqual(['Hélène Fassi']);
    expect(matchByName(people, '', p => p.n)).toEqual([]);
  });

  it('keeps the week in order, the waiting days as set, expiries and sizes readable', () => {
    expect(sortWeek(['SAT', 'MON', 'WED'], WEEK)).toEqual(['MON', 'WED', 'SAT']);
    expect(unpaidWaiting({ waitingDaysPaid: false }, 3)).toBe(3);
    expect(unpaidWaiting({ waitingDaysPaid: true }, 3)).toBe(0);
    expect(expiryOf('2026-12-01', '2026-12-14')).toBe('EXPIRED');
    expect(expiryOf('2027-01-13', '2026-12-14')).toBe('SOON');
    expect(expiryOf('2027-01-14', '2026-12-14')).toBeNull();
    expect(expiryOf(null, '2026-12-14')).toBeNull();
    expect(fileSize(900)).toBe('900 B');
    expect(fileSize(12_400)).toBe('12 kB');
    expect(fileSize(1_468_006)).toBe('1.4 MB');
  });
});
