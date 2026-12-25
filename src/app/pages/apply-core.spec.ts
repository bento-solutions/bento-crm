import { describe, expect, it } from 'vitest';
import { PublicOpening } from '../services/domains/job-application.service';
import { applicationBody, applyError, applyProblems, emptyApplication, fileProblem } from './apply-core';

const MB = 1024 * 1024;
const opening: PublicOpening = {
  title: 'Accountant', contractType: 'CDI', timeBasis: 'FULL_TIME', maxFileMb: 10, maxTotalMb: 18,
  questions: [{ id: 'q1', label: 'Notice period?', kind: 'TEXT', options: [], required: true }, { id: 'q2', label: 'Licence?', kind: 'YES_NO', options: [], required: false }],
  documents: [{ id: 'd1', label: 'CIN', kind: 'CIN', required: true }, { id: 'd2', label: 'Diploma', kind: 'DIPLOMA', required: false }],
  consent: { en: 'x', fr: 'x', ar: 'x', custom: [] },
};
const file = (name: string, size = 1000) => ({ name, size });

describe('the public application form', () => {
  it('names everything missing on an empty form', () => {
    expect(Object.keys(applyProblems(emptyApplication(), {}, opening)).sort())
      .toEqual(['answer-q1', 'consent', 'cv', 'document-d1', 'email', 'firstName', 'lastName', 'phone']);
  });

  it('accepts a complete one, optional parts left out', () => {
    const f = { firstName: 'Sara', lastName: 'Alami', email: 'sara@example.test', phone: '0600000000', city: ' ', consent: true, answers: { q1: ' 1 month ', q2: '' } };
    expect(applyProblems(f, { cv: file('cv.pdf'), 'document-d1': file('cin.jpg') }, opening)).toEqual({});
    expect(applicationBody(f, 'fr')).toEqual({ firstName: 'Sara', lastName: 'Alami', email: 'sara@example.test', phone: '0600000000', city: null, consent: true, language: 'fr', answers: { q1: '1 month' } });
  });

  it('refuses the wrong files before sending them', () => {
    expect(fileProblem(file('cv.exe'), 10)).toBe('nx.apply.err.type');
    expect(fileProblem(file('cv.doc'), 10)).toBe('nx.apply.err.type');
    expect(fileProblem(file('cv.pdf', 0), 10)).toBe('nx.apply.err.empty');
    expect(fileProblem(file('cv.pdf', 11 * MB), 10)).toBe('nx.apply.err.size');
    expect(fileProblem(file('CV.PDF', 10 * MB), 10)).toBeNull();
    expect(applyProblems(emptyApplication(), { cv: file('a.pdf', 10 * MB), 'document-d1': file('b.pdf', 9 * MB) }, opening)['files']).toBe('nx.apply.err.total');
  });

  it('explains a refusal in words of its own', () => {
    expect(applyError(404)).toBe('nx.apply.err.closed');
    expect(applyError(429)).toBe('nx.apply.err.tooMany');
    expect(applyError(0)).toBe('nx.apply.err.send');
  });
});
