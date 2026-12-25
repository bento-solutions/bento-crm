import { describe, expect, it } from 'vitest';
import { CvReading } from '../../services/domains/recruitment.service';
import { candidateForm, candidateRequest, fromLocal, isPdf, mergeCv, takeList, toLocal } from './candidate-core';

const cv: CvReading = {
  status: 'READ', firstName: 'Sara', lastName: 'Alami', email: 'sara@example.test', phone: '0600000000',
  profile: { city: 'Rabat', currentTitle: 'Accountant', experience: [{ title: 'Accountant', company: 'Atlas', start: '2020', end: null, description: null }],
    education: [], languages: ['Arabic', 'French'], skills: ['Excel'] },
};

describe('reading a CV into the candidate form', () => {
  it('fills an empty form and says which fields came from the CV', () => {
    const m = mergeCv(candidateForm(), cv);
    expect(m.form.firstName).toBe('Sara');
    expect(m.form.city).toBe('Rabat');
    expect(m.form.languages).toBe('Arabic\nFrench');
    expect(m.read).toEqual(['firstName', 'lastName', 'email', 'phone', 'city', 'currentTitle', 'experience', 'languages', 'skills']);
    expect(m.differs).toEqual({});
  });

  it('never replaces what was typed: it offers the difference', () => {
    const typed = { ...candidateForm(), firstName: 'sara', phone: '0611111111', skills: 'SAP' };
    const m = mergeCv(typed, cv);
    expect(m.form.firstName).toBe('sara');
    expect(m.form.phone).toBe('0611111111');
    expect(m.differs).toEqual({ phone: '0600000000' });
    expect(m.form.skills).toBe('SAP');
    expect(m.listsDiffer).toEqual(['skills']);
    expect(takeList(m.form, cv, 'skills').skills).toBe('Excel');
  });

  it('leaves the reading untouched when the form is corrected', () => {
    const m = mergeCv(candidateForm(), cv);
    m.form.experience[0].title = 'Chief accountant';
    expect(cv.profile?.experience?.[0].title).toBe('Accountant');
  });

  it('copes with a CV that says almost nothing', () => {
    const m = mergeCv(candidateForm(), { status: 'READ' });
    expect(m.read).toEqual([]);
    expect(m.form).toEqual(candidateForm());
  });

  it('sends trimmed values, without empty rows or repeated lines', () => {
    const f = { ...candidateForm(), firstName: ' Sara ', lastName: 'Alami', email: ' ', languages: 'Arabic\n\nArabic\n French ',
      experience: [{ title: ' ', company: '', start: '2020', end: '', description: '' }], education: [{ degree: 'Master', school: '', year: '' }] };
    const r = candidateRequest(f);
    expect(r.firstName).toBe('Sara');
    expect(r.email).toBeNull();
    expect(r.profile).toEqual({ city: null, currentTitle: null, experience: [], education: [{ degree: 'Master', school: null, year: null }], languages: ['Arabic', 'French'], skills: [] });
  });

  it('knows a PDF, and keeps an interview time through the form', () => {
    expect(isPdf({ name: 'Profile.PDF', type: '' })).toBe(true);
    expect(isPdf({ name: 'cv.docx', type: '' })).toBe(false);
    expect(fromLocal(toLocal('2026-12-28T09:30:00.000Z'))).toBe('2026-12-28T09:30:00.000Z');
    expect(fromLocal('')).toBeNull();
  });
});
