import { describe, expect, it } from 'vitest';
import { AccessRole } from '../services/domains/access.service';
import { byArea, diff, effective, grantable, matches, ordered, parseLogged, permissionsOf } from './access-core';

const catalog: AccessRole[] = [
  { code: 'SELF_SERVICE', area: 'GENERAL', permissions: ['SELF_SERVICE'] },
  { code: 'ACCOUNTS_PAYABLE', area: 'FINANCE', permissions: ['PAYMENTS_READ', 'PAYMENTS_WRITE', 'PARTNERS_READ'] },
  { code: 'BANK', area: 'FINANCE', permissions: ['PAYMENTS_READ', 'LEDGER_READ'] },
  { code: 'HR', area: 'PEOPLE', permissions: ['HR_READ', 'HR_WRITE'] },
  { code: 'PAYROLL', area: 'PEOPLE', permissions: ['HR_READ', 'PAYROLL_READ', 'PAYROLL_WRITE'] },
];

describe('Access management helpers', () => {
  it('keeps the catalogue order and works out a user\'s access roles like the server', () => {
    expect(ordered(['PAYROLL', 'SELF_SERVICE', 'NOPE'], catalog)).toEqual(['SELF_SERVICE', 'PAYROLL']);
    expect(effective(['SELF_SERVICE', 'HR'], ['PAYROLL'], ['HR'], catalog)).toEqual(['SELF_SERVICE', 'PAYROLL']);
  });

  it('turns the chosen access roles into what they add to and take from the job role', () => {
    expect(diff(['SELF_SERVICE', 'HR'], ['SELF_SERVICE', 'PAYROLL'], catalog)).toEqual({ added: ['PAYROLL'], removed: ['HR'] });
    expect(diff(['SELF_SERVICE', 'HR'], new Set(['HR', 'SELF_SERVICE']), catalog)).toEqual({ added: [], removed: [] });
  });

  it('adds up permissions and only lets you grant what you hold', () => {
    expect(permissionsOf(['BANK', 'ACCOUNTS_PAYABLE'], catalog)).toEqual(['LEDGER_READ', 'PARTNERS_READ', 'PAYMENTS_READ', 'PAYMENTS_WRITE']);
    const mine = new Set(['HR_READ', 'HR_WRITE', 'SELF_SERVICE']);
    expect(grantable(catalog[3], mine)).toBe(true);
    expect(grantable(catalog[4], mine)).toBe(false);
  });

  it('groups access roles by area', () => {
    expect(byArea(catalog).map(g => [g.area, g.roles.length])).toEqual([['GENERAL', 1], ['FINANCE', 2], ['PEOPLE', 2]]);
  });

  it('reads the log', () => {
    expect(parseLogged('ROLE:SALESPERSON', true)).toEqual({ kind: 'role', role: 'SALESPERSON' });
    expect(parseLogged('HR_OFFICER +PAYROLL -HR', true)).toEqual({ kind: 'job', code: 'HR_OFFICER', added: ['PAYROLL'], removed: ['HR'] });
    expect(parseLogged('Access desk: SELF_SERVICE,HR', false)).toEqual({ kind: 'list', codes: ['SELF_SERVICE', 'HR'] });
    expect(parseLogged('HR', false)).toEqual({ kind: 'list', codes: ['HR'] });
    expect(parseLogged(null, true)).toBeNull();
  });

  it('finds users by any part of their name or email, accents aside', () => {
    expect(matches('Hélène Berrada helene@acme.ma', 'helene ber')).toBe(true);
    expect(matches('Hélène Berrada', 'karim')).toBe(false);
  });
});
