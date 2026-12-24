import { describe, expect, it } from 'vitest';
import { PayrollParameterSheet, payrollItem, unconfirmedParameters } from './payroll.service';

const sheet = (statuses: { p: [string, string][]; s: [string, string][] }): PayrollParameterSheet => ({
  date: '2026-12-31',
  parameters: statuses.p.map(([code, status]) => ({
    code, status: status as 'CONFIRMED', value: status === 'A_VERIFIER' ? null : 1, unit: 'RATE', effectiveFrom: '2026-01-01', sourceRef: 'x',
  })),
  scales: statuses.s.map(([scale, status], i) => ({
    scale, position: i, status: status as 'CONFIRMED', lowerBound: 0, upperBound: null, rate: null, effectiveFrom: '2026-01-01', sourceRef: 'x',
  })),
});

describe('payroll engine helpers', () => {
  it('lists the parameters and scales still to verify, each scale once', () => {
    const s = sheet({
      p: [['FAMILY_DEDUCTION_PER_DEPENDANT', 'CONFIRMED'], ['CNSS_PS_EMPLOYEE', 'A_VERIFIER'], ['AMOUNT_ROUNDING', 'CONVENTION']],
      s: [['IR_ANNUAL', 'CONFIRMED'], ['SENIORITY', 'A_VERIFIER'], ['SENIORITY', 'A_VERIFIER']],
    });
    expect(unconfirmedParameters(s)).toEqual(['CNSS_PS_EMPLOYEE', 'SENIORITY']);
    expect(unconfirmedParameters(null)).toEqual([]);
  });

  it('sends hours and days as a quantity and money as an amount to the centime', () => {
    expect(payrollItem('e1', 'OVERTIME_25', ' ', '10')).toEqual({ employeeId: 'e1', kind: 'OVERTIME_25', label: null, quantity: 10, amount: null });
    expect(payrollItem('e1', 'UNPAID_LEAVE_DAYS', '', 2)).toMatchObject({ quantity: 2, amount: null });
    // A leaver's leave reviewed by HR is days, and 0 (nothing owed) is sent as 0.
    expect(payrollItem('e1', 'LEAVE_PAYOUT_DAYS', '', 0)).toMatchObject({ kind: 'LEAVE_PAYOUT_DAYS', quantity: 0, amount: null });
    expect(payrollItem('e1', 'BONUS_TAXABLE', ' Prime de fin d\'année ', 1999.999))
      .toEqual({ employeeId: 'e1', kind: 'BONUS_TAXABLE', label: 'Prime de fin d\'année', quantity: null, amount: 2000 });
  });
});
