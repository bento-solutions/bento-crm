import { describe, expect, it } from 'vitest';
import { BreakdownRow, Simulation, SimulationResult, compareSimulations, filterBreakdown, slipGroup } from '../../services/domains/payroll.service';
import { VariableRow, simulationInput, toFraction, toPercent, toVariable } from './payroll-core';

const row = (r: Partial<VariableRow>): VariableRow =>
  ({ uid: 1, employeeId: 'e1', what: null, label: '', quantity: null, rate: null, amount: null, days: null, unitPrice: null, ...r });
const els = [
  { id: 'a', inputMode: 'AMOUNT' as const }, { id: 'p', inputMode: 'PERCENT_OF_BASE' as const }, { id: 'q', inputMode: 'QTY_X_RATE' as const },
];

describe('payroll step 1 helpers', () => {
  it('types rates in % and sends fractions', () => {
    expect(toFraction(4.48)).toBe(0.0448);
    expect(toFraction(null)).toBeNull();
    expect(toPercent(0.0226)).toBe(2.26);
    expect(toPercent(toFraction(7.8))).toBe(7.8);
  });

  it('turns a variable row into what the API takes, or null while incomplete', () => {
    expect(toVariable(row({ what: 'e:a', amount: 300.456 }), els)).toEqual({ employeeId: 'e1', elementId: 'a', label: null, amount: 300.46 });
    expect(toVariable(row({ what: 'e:a' }), els)).toBeNull();
    expect(toVariable(row({ what: 'e:p', rate: 5 }), els)).toMatchObject({ elementId: 'p', rate: 0.05 });
    expect(toVariable(row({ what: 'e:q', quantity: 22, rate: 30 }), els)).toMatchObject({ quantity: 22, rate: 30 });
    expect(toVariable(row({ what: 'p:x', quantity: 55, days: 20, unitPrice: 100, label: ' Tablets ' }), els))
      .toEqual({ employeeId: 'e1', productId: 'x', label: 'Tablets', quantity: 55, days: 20, unitPrice: 100 });
    expect(toVariable(row({ what: 'p:x', quantity: 0 }), els)).toBeNull();
    expect(toVariable(row({ employeeId: null, what: 'e:a', amount: 10 }), els)).toBeNull();
  });

  it('sends a simulation with CIMR in fractions and empty fields left out', () => {
    expect(simulationInput({ direction: 'NET_TO_GROSS', amount: 7000, cimrEmployeeRate: 6, transport: null, dependents: null }))
      .toMatchObject({ direction: 'NET_TO_GROSS', amount: 7000, cimrEmployeeRate: 0.06, transport: null, dependents: 0, seniorityYears: 0 });
  });

  it('places payslip lines in the payslip blocks', () => {
    expect(slipGroup({ code: 'TRANSPORT', section: 'GAIN', group: 'ADD_TO_NET' })).toBe('ADD_TO_NET');
    expect(slipGroup({ code: 'TRANSPORT_EXCESS', section: 'GAIN', group: 'GROSS' })).toBe('GROSS');
    expect(slipGroup({ code: 'NET_TAXABLE', section: 'INFO' })).toBe('CONTRIBUTION');
    expect(slipGroup({ code: 'ADVANCE', section: 'DEDUCTION' })).toBe('DEDUCT_FROM_NET');
    expect(slipGroup({ code: 'NET_PAY', section: 'INFO' })).toBe('NET');
    expect(slipGroup({ code: 'BASE', section: 'GAIN' })).toBe('GROSS');
  });

  it('filters the breakdown and totals what is kept', () => {
    const b = (r: Partial<BreakdownRow>): BreakdownRow => ({ payslipId: 's', employeeId: 'e1', employeeName: 'A', elementCode: 'BASE', label: 'Base',
      group: 'GROSS', employeeAmount: 0, employerAmount: 0, ...r });
    const rows = [
      b({ employeeAmount: 8000, costCenterId: 'c1' }),
      b({ elementCode: 'CNSS', group: 'CONTRIBUTION', employeeAmount: 268.8, employerAmount: 538.8, costCenterId: 'c1' }),
      b({ employeeId: 'e2', employeeAmount: 12000 }),
      b({ employeeId: 'e2', elementCode: 'RETENUE', group: 'DEDUCT_FROM_NET', employeeAmount: 250 }),
    ];
    expect(filterBreakdown(rows, {})).toMatchObject({ pay: 20000, deducted: 518.8, employer: 538.8 });
    expect(filterBreakdown(rows, { costCenterId: 'none' }).rows.map(r => r.employeeId)).toEqual(['e2', 'e2']);
    expect(filterBreakdown(rows, { employeeId: 'e1', group: 'CONTRIBUTION' }).rows).toHaveLength(1);
  });

  it('compares saved simulations with the first', () => {
    const res = (net: number, cost: number) => ({ baseSalary: 0, gross: 0, nonTaxable: 0, employeeContributions: 0, ir: 0, netPay: net,
      employerContributions: 0, monthlyCost: cost, annualCost: cost * 12, lines: [], missing: [] }) as SimulationResult;
    const sim = (id: string, r: SimulationResult) => ({ id, name: id, direction: 'GROSS_TO_NET', input: { direction: 'GROSS_TO_NET' }, result: r, createdAt: '' }) as Simulation;
    const c = compareSimulations([sim('a', res(7000, 10000)), sim('b', res(7500, 10800.5))]);
    expect(c.find(x => x.key === 'netPay')).toEqual({ key: 'netPay', values: [7000, 7500], deltas: [0, 500] });
    expect(c.find(x => x.key === 'annualCost')!.deltas[1]).toBe(9606);
  });
});
