import { describe, expect, it } from 'vitest';
import { DeclarationState } from '../../services/domains/payroll-declarations.service';
import { daysForSituation, lateCount, natureLabel, nextDue, openCount, stateKey, stateTone, suggestNature } from './declarations-core';

const s = (over: Partial<DeclarationState>): DeclarationState => ({
  kind: 'CNSS_BDS', period: '2026-11', status: 'TO_PREPARE', dueDate: '2026-12-10', overdue: false, payrollValidated: true, amount: 100,
  filedOn: null, paidOn: null, paymentMethod: null, paymentReference: null, receiptNumber: null, principal: null, penalty: null,
  surcharge: null, note: null, fileGeneratedAt: null, ...over,
});

describe('declarations-core', () => {
  it('reads a declaration state', () => {
    expect(stateKey(s({}))).toBe('toPrepare');
    expect(stateKey(s({ payrollValidated: false }))).toBe('noPayroll');
    // A month without validated payroll is never late: there is nothing in Bento to declare.
    expect(stateKey(s({ payrollValidated: false, overdue: true }))).toBe('noPayroll');
    expect(stateKey(s({ status: 'FILED' }))).toBe('filed');
    expect(stateKey(s({ status: 'FILED', overdue: true }))).toBe('late');
    expect(stateKey(s({ status: 'PAID', overdue: false }))).toBe('done');
    // The annual declaration is done once filed.
    expect(stateKey(s({ kind: 'DTS_ANNUAL', status: 'FILED' }))).toBe('done');
    expect(stateTone(s({ overdue: true }))).toBe('neg');
    expect(stateTone(s({ status: 'PAID' }))).toBe('pos');
  });

  it('counts what is open and late, and finds the next due date', () => {
    const list = [s({ dueDate: '2026-12-10' }), s({ dueDate: '2026-11-10', overdue: true }), s({ status: 'PAID', dueDate: '2026-10-10' }),
      s({ payrollValidated: false, dueDate: '2027-01-10' })];
    expect(openCount(list)).toBe(2);
    expect(lateCount(list)).toBe(1);
    expect(nextDue(list)?.dueDate).toBe('2026-11-10');
    expect(nextDue([s({ status: 'PAID' })])).toBeNull();
  });

  it('reads the CIMR: paid or to pay, without a due date', () => {
    const cimr = (over: Partial<DeclarationState>) => s({ kind: 'CIMR', dueDate: undefined, ...over });
    expect(stateKey(cimr({}))).toBe('toPay');
    expect(stateKey(cimr({ amount: 0 }))).toBe('nothing');
    expect(stateKey(cimr({ status: 'PAID' }))).toBe('done');
    expect(stateKey(cimr({ payrollValidated: false, amount: null }))).toBe('noPayroll');
    expect(openCount([cimr({}), cimr({ amount: 0 }), cimr({ status: 'PAID' })])).toBe(1);
    expect(lateCount([cimr({})])).toBe(0);
    expect(nextDue([cimr({})])).toBeNull();
    expect(nextDue([cimr({}), s({})])?.kind).toBe('CNSS_BDS');
  });

  it('sets days to 0 for situations without pay', () => {
    expect(daysForSituation('SO', 12)).toBe(0);
    expect(daysForSituation('AT', 12)).toBe(12);
    expect(daysForSituation(null, 26)).toBe(26);
  });

  it('suggests only natures the annex settles', () => {
    expect(suggestNature('PANIER', 'Prime de panier')).toBe('NAT_ELEM_EXO_14');
    expect(suggestNature('X', 'Indemnité de téléphone')).toBe('NAT_ELEM_EXO_21');
    expect(suggestNature('TRANSPORT', 'Indemnité de transport')).toBe('NAT_ELEM_EXO_5');
    expect(suggestNature('PRIME_X', 'Prime exceptionnelle')).toBeNull();
    expect(natureLabel('NAT_ELEM_EXO_25')).toBe('25 · Autres éléments');
    expect(natureLabel('NAT_ELEM_EXO_7')).toBe('7 · Prime de tournée');
  });
});
