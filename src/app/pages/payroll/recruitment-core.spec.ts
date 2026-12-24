import { describe, expect, it } from 'vitest';
import { Candidate, Opening } from '../../services/domains/recruitment.service';
import {
  bracketStatus, byStage, canHire, cleanOpening, hireSalary, isActive, nextStage, openingForm, openingProblems, openingTone, stageTone,
} from './recruitment-core';

const opening = (over: Partial<Opening> = {}): Opening => ({
  id: 'o1', title: 'Commercial terrain', orgUnitId: 'u1', orgUnitName: 'Ventes', orgUnitPath: ['Ventes'], hiringManagerId: 'e1',
  hiringManagerName: 'Salma Berrada', unitManagerId: 'e1', unitManagerName: 'Salma Berrada', gradeId: 'g1', gradeCode: 'C2',
  gradeName: 'Commercial confirmé', bracket: { id: 'b1', effectiveFrom: '2026-01-01', min: 8000, mid: 10000, max: 12000 },
  bracketStatus: 'INSIDE', contractType: 'CDI', positions: 1, hired: 0, education: null, experience: null, skills: null, languages: null,
  description: null, descriptionFileId: null, descriptionFileName: null, weeklyHours: 44, timeBasis: 'FULL_TIME', schedule: 'DAY',
  workMode: 'ONSITE', remoteDays: null, status: 'OPEN', openedOn: '2026-12-01', targetStart: '2027-02-01', plannedSalary: 10000,
  simulationId: null, simulationName: null, cost: null, closedOn: null,
  counts: { RECEIVED: 0, SCREENING: 0, INTERVIEW: 0, OFFER: 0, HIRED: 0, REJECTED: 0 }, canEdit: true, createdAt: '2026-12-01T10:00:00Z',
  ...over,
});

const cand = (over: Partial<Candidate> = {}): Candidate => ({
  id: 'c1', openingId: 'o1', openingTitle: 'Commercial terrain', firstName: 'Amine', lastName: 'Tazi', email: null, phone: null,
  source: null, cvFileId: null, cvFileName: null, cvSize: null, stage: 'OFFER', stageChangedAt: '2026-12-10T10:00:00Z',
  expectedSalary: null, offeredSalary: null, interviewAt: null, rejectionReason: null, employeeId: null, hiredAt: null, notes: 0,
  createdAt: '2026-12-01T10:00:00Z', events: [], ...over,
});

describe('recruitment-core', () => {
  it('walks the pipeline', () => {
    expect(nextStage('RECEIVED')).toBe('SCREENING');
    expect(nextStage('INTERVIEW')).toBe('OFFER');
    expect(nextStage('OFFER')).toBeNull(); // next is Hire
    expect(nextStage('REJECTED')).toBeNull();
    expect(isActive('OFFER')).toBe(true);
    expect(isActive('HIRED')).toBe(false);
    expect(stageTone('HIRED')).toBe('pos');
    expect(stageTone('REJECTED')).toBe('neg');
    expect(openingTone('OPEN')).toBe('pos');
    expect(openingTone('DRAFT')).toBe('neutral');
  });

  it('groups candidates on the board, latest move first', () => {
    const b = byStage([
      cand({ id: 'a', stage: 'INTERVIEW', stageChangedAt: '2026-12-01T00:00:00Z' }),
      cand({ id: 'b', stage: 'INTERVIEW', stageChangedAt: '2026-12-05T00:00:00Z' }),
      cand({ id: 'c', stage: 'REJECTED' }),
    ]);
    expect(b.INTERVIEW.map(c => c.id)).toEqual(['b', 'a']);
    expect(b.REJECTED).toHaveLength(1);
    expect(b.RECEIVED).toHaveLength(0);
  });

  it('proposes the hire salary and reads it against the bracket', () => {
    expect(hireSalary(cand({ offeredSalary: 12500 }), opening())).toBe(12500);
    expect(hireSalary(cand(), opening())).toBe(10000);
    expect(hireSalary(cand(), opening({ plannedSalary: null }))).toBeNull();
    expect(bracketStatus(12500, opening())).toBe('ABOVE');
    expect(bracketStatus(7000, opening())).toBe('BELOW');
    expect(bracketStatus(9000, opening())).toBe('INSIDE');
    expect(bracketStatus(9000, opening({ bracket: null }))).toBe('NO_BRACKET');
  });

  it('allows Hire only on an open opening with a free position', () => {
    expect(canHire(cand(), opening())).toBe(true);
    expect(canHire(cand(), opening({ status: 'ON_HOLD' }))).toBe(false);
    expect(canHire(cand(), opening({ hired: 1 }))).toBe(false);
    expect(canHire(cand({ stage: 'REJECTED' }), opening())).toBe(false);
    expect(canHire(cand(), opening({ canEdit: false }))).toBe(false); // a hiring manager does not hire
  });

  it('checks and cleans the opening form', () => {
    const f = openingForm();
    expect(openingProblems(f)).toEqual(['nx.rc.err.title']);
    f.title = '  Comptable  ';
    f.workMode = 'HYBRID';
    expect(openingProblems(f)).toEqual(['nx.rc.err.remoteDays']);
    f.remoteDays = 2;
    f.openedOn = '2027-01-10';
    f.targetStart = '2027-01-01';
    expect(openingProblems(f)).toEqual(['nx.rc.err.dates']);
    f.targetStart = null;
    expect(openingProblems(f)).toEqual([]);
    const c = cleanOpening({ ...f, skills: '  ', workMode: 'ONSITE' });
    expect(c.title).toBe('Comptable');
    expect(c.skills).toBeNull();
    expect(c.remoteDays).toBeNull();
    expect(openingForm(opening()).plannedSalary).toBe(10000);
  });
});
