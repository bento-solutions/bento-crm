import { PayElement, PayrollVariable, SimulationInput } from '../../services/domains/payroll.service';

// Pure helpers of the payroll step 1 screens (settings, variables, simulation), kept apart so they are tested without Angular.

/** Rates are typed in % on screen and sent as a fraction (4.48 → 0.0448). */
export function toFraction(pct: number | null | undefined): number | null {
  if (pct === null || pct === undefined || `${pct}` === '') return null;
  return Math.round(Number(pct) * 1e6) / 1e8;
}

export function toPercent(rate: number | null | undefined): number | null {
  if (rate === null || rate === undefined) return null;
  return Math.round(Number(rate) * 1e8) / 1e6;
}

/** A row on screen: what = 'e:<elementId>' or 'p:<productId>'. Percentages are typed in %. */
export interface VariableRow {
  uid: number;
  employeeId: string | null;
  what: string | null;
  label: string;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
  days: number | null;
  unitPrice: number | null;
}


/** The row as the API takes it; null when it is incomplete. */
export function toVariable(r: VariableRow, elements: Pick<PayElement, 'id' | 'inputMode'>[]): PayrollVariable | null {
  if (!r.employeeId || !r.what) return null;
  const n = (v: number | null) => (v === null || v === undefined || `${v}` === '' ? null : Number(v));
  if (r.what.startsWith('p:')) {
    if (!(Number(r.quantity) > 0)) return null;
    return { employeeId: r.employeeId, productId: r.what.slice(2), label: r.label.trim() || null, quantity: n(r.quantity), days: n(r.days), unitPrice: n(r.unitPrice) };
  }
  const el = elements.find(e => e.id === r.what!.slice(2));
  if (!el) return null;
  const base = { employeeId: r.employeeId, elementId: el.id, label: r.label.trim() || null };
  switch (el.inputMode) {
    case 'AMOUNT': return Number(r.amount) > 0 ? { ...base, amount: Math.round(Number(r.amount) * 100) / 100 } : null;
    case 'PERCENT_OF_BASE': return Number(r.rate) > 0 ? { ...base, rate: toFraction(r.rate) } : null;
    default: return Number(r.quantity) > 0 ? { ...base, quantity: n(r.quantity), rate: n(r.rate) } : null;
  }
}

/** The form's input as the API takes it: CIMR rates typed in %, empty fields left out. */
export function simulationInput(f: SimulationInput): SimulationInput {
  const n = (v: number | null | undefined) => (v === null || v === undefined || `${v}` === '' ? null : Number(v));
  return {
    direction: f.direction, amount: n(f.amount), maritalStatus: f.maritalStatus || null, dependents: n(f.dependents) ?? 0,
    seniorityYears: n(f.seniorityYears) ?? 0, transport: n(f.transport), meal: n(f.meal), travel: n(f.travel), otherTaxable: n(f.otherTaxable),
    cimrEmployeeRate: toFraction(f.cimrEmployeeRate), cimrEmployerRate: toFraction(f.cimrEmployerRate),
    homeLoanInterest: n(f.homeLoanInterest), voluntaryPension: n(f.voluntaryPension), date: f.date || null,
  };
}
