import { describe, expect, it } from 'vitest';
import { Family, Relative } from '../../services/domains/employee-record.service';
import {
  RelativeForm, allowanceKey, asksCustody, blankRelative, familyTree, qualificationForm, qualificationProblem, qualificationRequest, relativeForm, relativeProblem,
  relativeRequest,
} from './family-core';

const TODAY = '2026-06-15';
const rel = (p: Partial<Relative>): Relative => ({
  id: p.name ?? 'x', relationship: 'CHILD', name: 'x', atCharge: true, currentSpouse: false, disabled: false, custodyFinal: false,
  tax: { counted: true, reason: 'COUNTED' }, ...p,
});
const ex = rel({ name: 'Nadia', relationship: 'SPOUSE', marriages: [{ startedOn: '2010-01-01', endedOn: '2016-01-01', endReason: 'DIVORCE' }] });
const wife = rel({ name: 'Lamia', relationship: 'SPOUSE', currentSpouse: true, marriages: [{ startedOn: '2018-01-01' }] });
const yanis = rel({ name: 'Yanis', birthDate: '2012-01-01', otherParentId: 'Nadia' });
const lina = rel({ name: 'Lina', birthDate: '2019-01-01', otherParentId: 'Lamia' });
const adam = rel({ name: 'Adam', relationship: 'ADOPTED_CHILD', birthDate: '2020-01-01' });
const family = (relatives: Relative[]) => ({ relatives } as Family);
const child = (p: Partial<RelativeForm> = {}): RelativeForm => ({ ...blankRelative([ex]), name: 'Yanis', birthDate: '2012-01-01', ...p });

describe('family helpers', () => {
  it('puts the children under their other parent, spouses by marriage date', () => {
    const t = familyTree(family([wife, ex, yanis, lina, adam, rel({ name: 'Mother', relationship: 'OTHER' })]));
    expect(t.branches.map(b => [b.spouse.name, b.children.map(c => c.name)])).toEqual([['Nadia', ['Yanis']], ['Lamia', ['Lina']]]);
    expect(t.children.map(c => c.name)).toEqual(['Adam']);
  });

  it('starts with the spouse, then a child of the current one', () => {
    expect(blankRelative([]).relationship).toBe('SPOUSE');
    expect(blankRelative([ex, wife])).toMatchObject({ relationship: 'CHILD', otherParentId: 'Lamia', atCharge: true });
  });

  it('says what is missing before saving', () => {
    expect(relativeProblem(child({ name: ' ' }), TODAY)).toBe('name');
    expect(relativeProblem(child({ birthDate: '' }), TODAY)).toBe('birthDate');
    expect(relativeProblem(child({ birthDate: '2027-01-01' }), TODAY)).toBe('future');
    expect(relativeProblem(child({ custodyHolder: 'EMPLOYEE' }), TODAY)).toBe('custodyDate');
    expect(relativeProblem(child(), TODAY)).toBeNull();
    const spouse = (...marriages: RelativeForm['marriages']) => relativeProblem({ ...blankRelative([]), name: 'Nadia', marriages }, TODAY);
    expect(spouse({ startedOn: '', endedOn: '', endReason: null })).toBe('marriageDate');
    expect(spouse({ startedOn: '2015-01-01', endedOn: '2016-01-01', endReason: null })).toBe('marriageEnd');
    expect(spouse({ startedOn: '2015-01-01', endedOn: '2014-01-01', endReason: 'DIVORCE' })).toBe('marriageOrder');
    expect(spouse({ startedOn: '2015-01-01', endedOn: '', endReason: null }, { startedOn: '2010-01-01', endedOn: '', endReason: null })).toBe('marriageOverlap');
    expect(spouse({ startedOn: '2015-01-01', endedOn: '', endReason: null }, { startedOn: '2010-01-01', endedOn: '2012-01-01', endReason: 'DIVORCE' })).toBeNull();
  });

  it('asks for custody only after a divorce', () => {
    expect(asksCustody(child({ otherParentId: 'Nadia' }), [ex, wife])).toBe(true);
    expect(asksCustody(child({ otherParentId: 'Lamia' }), [ex, wife])).toBe(false);
    expect(asksCustody(child({ otherParentId: null, custodyHolder: 'OTHER' }), [])).toBe(true);
  });

  it('sends only what belongs to the relationship', () => {
    const f = child({ relationship: 'OTHER', custodyHolder: 'EMPLOYEE', custodyDecidedOn: '2020-01-01', disabled: true, workStatus: 'WORKING' });
    expect(relativeRequest(f)).toMatchObject({ atCharge: false, marriages: [], custodyHolder: null, custodyDecidedOn: null, disabled: false, workStatus: null, otherParentId: null });
    expect(relativeRequest(relativeForm(ex)).marriages).toEqual([{ startedOn: '2010-01-01', endedOn: '2016-01-01', endReason: 'DIVORCE' }]);
  });

  it('describes the allowance without inventing an amount', () => {
    const a = { forLife: false, heldMonths: 0, released: false };
    expect(allowanceKey(wife)).toBeNull();
    expect(allowanceKey(rel({ allowance: { ...a, status: 'ELIGIBLE', endsOn: '2033-01-01' } }))).toBe('until');
    expect(allowanceKey(rel({ allowance: { ...a, status: 'ELIGIBLE', forLife: true } }))).toBe('forLife');
    expect(allowanceKey(rel({ allowance: { ...a, status: 'HELD', heldMonths: 3 } }))).toBe('held');
    expect(allowanceKey(rel({ allowance: { ...a, status: 'HELD', heldMonths: 3, heldAmount: 900 } }))).toBe('heldAmount');
    expect(allowanceKey(rel({ allowance: { ...a, status: 'TO_CONFIRM' } }))).toBe('toConfirm');
  });
});

describe('qualification helpers', () => {
  it('needs a title and a past date or year', () => {
    const q = (p = {}) => qualificationProblem({ ...qualificationForm(), title: 'Master', ...p }, TODAY);
    expect(q({ title: '' })).toBe('title');
    expect(q({ obtainedYear: 19 })).toBe('year');
    expect(q({ obtainedYear: 2027 })).toBe('future');
    expect(q({ obtainedOn: '2026-07-01' })).toBe('future');
    expect(q({ obtainedYear: '' })).toBeNull();
    expect(q({ obtainedYear: 2019 })).toBeNull();
  });

  it('takes the year from the exact date', () => {
    expect(qualificationRequest({ ...qualificationForm(), title: ' Master ', obtainedOn: '2022-07-01', obtainedYear: 2010 }))
      .toMatchObject({ title: 'Master', obtainedOn: '2022-07-01', obtainedYear: 2022, school: null, category: 'PERSONAL' });
  });
});
