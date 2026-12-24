import { describe, expect, it } from 'vitest';
import { sourceRoute } from './ledger-labels';

describe('sourceRoute', () => {
  it('opens a payroll entry on the Payroll page only for someone who may read it', () => {
    expect(sourceRoute('PAYROLL', 'run-1', true)).toEqual({ path: '/payroll', query: { tab: 'runs', payrollRun: 'run-1' } });
    expect(sourceRoute('PAYROLL', null, true)).toEqual({ path: '/payroll', query: { tab: 'runs' } });
    expect(sourceRoute('PAYROLL', 'run-1', false)).toEqual({ path: '/ledger', query: { tab: 'payroll' } });
  });

  it('leaves the other sources as they were', () => {
    expect(sourceRoute('BILL', null, false)).toEqual({ path: '/finance', query: { tab: 'Vendor' } });
    expect(sourceRoute('MANUAL', null, true)).toBeNull();
  });
});
