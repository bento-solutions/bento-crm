import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';
import { EmployeeProfile, ProfileRequest } from './hr.service';

export interface CostCenterAllocation {
  costCenterId: string;
  percent: number;
}

/** One month's payroll totals, typed or computed from the employees, and the OD entry they post. */
export interface PayrollRun {
  id: string;
  /** YYYY-MM */
  period: string;
  date?: string | null;
  grossSalaries: number;
  employeeSocial: number;
  incomeTax: number;
  otherDeductions?: number | null;
  netPay: number;
  employerSocial: number;
  costCenterAllocations?: CostCenterAllocation[] | null;
  notes?: string | null;
  entryId?: string | null;
}

export interface PayrollRunRequest {
  period: string;
  date?: string | null;
  grossSalaries: number;
  employeeSocial: number;
  incomeTax: number;
  otherDeductions?: number | null;
  employerSocial: number;
  costCenterAllocations?: CostCenterAllocation[] | null;
  notes?: string | null;
}

export type ContractType = 'CDI' | 'CDD' | 'ANAPEC' | 'INTERN' | 'OTHER';
export const CONTRACT_TYPES: ContractType[] = ['CDI', 'CDD', 'ANAPEC', 'INTERN', 'OTHER'];

/** An employee (new front end, bento-api V51). active: no exit date, or one still ahead. */
export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  cin?: string | null;
  cnssNumber?: string | null;
  jobTitle?: string | null;
  department?: string | null;
  contractType: ContractType;
  hireDate: string;
  exitDate?: string | null;
  monthlyGross: number;
  costCenterId?: string | null;
  costCenterCode?: string | null;
  costCenterName?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  active: boolean;
  /** 0 to 6 (bento-api V52): each lowers the IR. */
  dependents?: number | null;
  /** bento-api V61: printed on the payslip. */
  maritalStatus?: MaritalStatus | null;
  /** When seniority runs from another date than the hire date. */
  seniorityDate?: string | null;
  /** Recurring monthly allowances. In a request, null keeps them and a list replaces them. */
  allowances?: EmployeeAllowance[] | null;
  /** bento-api V63: CIMR (rates of the employer's contract, 0.06 for 6 %) and monthly IR deductions. */
  cimrNumber?: string | null;
  cimrEmployeeRate?: number | null;
  cimrEmployerRate?: number | null;
  irHomeLoanInterest?: number | null;
  irVoluntaryPension?: number | null;
  /** bento-api V64 (HR step 2): grade, org unit, work mode, housing, RIB… */
  profile?: EmployeeProfile | null;
  /** bento-api V77: worked out from the family records; typed values are then kept but not used. */
  dependentsFromFamily?: boolean;
  maritalFromFamily?: boolean;
}

export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED';
export const MARITAL_STATUSES: MaritalStatus[] = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'];

export interface EmployeeAllowance {
  id?: string | null;
  label: string;
  amount: number;
  taxable: boolean;
  cnssSubject: boolean;
  /** Counts in the seniority bonus base (art. 353) / the overtime hourly rate (art. 202); null: follows taxable. */
  inSeniorityBase?: boolean | null;
  inOvertimeBase?: boolean | null;
}

export type EmployeeRequest = Omit<Employee, 'id' | 'active' | 'costCenterCode' | 'costCenterName' | 'profile'> & {
  /** Replaces the profile; left out, it is kept. */
  profile?: ProfileRequest | null;
};

/** One employee's computed month (GET /payroll-runs/compute). note: CHECK_EXEMPTION for ANAPEC and interns. */
export interface Payslip {
  employeeId: string;
  name: string;
  contractType: ContractType;
  dependents: number;
  daysEmployed: number;
  daysInMonth: number;
  gross: number;
  cnssEmployee: number;
  amoEmployee: number;
  professionalExpenses: number;
  netTaxable: number;
  incomeTaxBeforeFamily: number;
  familyReduction: number;
  incomeTax: number;
  netPay: number;
  cnssEmployer: number;
  familyAllowances: number;
  trainingTax: number;
  amoEmployer: number;
  employerSocial: number;
  costCenterId?: string | null;
  note?: 'CHECK_EXEMPTION' | null;
}

/** The month's payroll computed from the employees, with the totals a run takes. rulesYear: the rates used. */
export interface PayrollComputation {
  period: string;
  rulesYear: number;
  payslips: Payslip[];
  grossSalaries: number;
  employeeSocial: number;
  incomeTax: number;
  netPay: number;
  employerSocial: number;
  costCenterAllocations: CostCenterAllocation[];
}

// ── Payroll engine (bento-api V61): Bento calculates the month ──

export type PayrollMode = 'MANUAL' | 'CALCULATED';

export interface PayrollParameter {
  code: string;
  /** null: not confirmed from an official source yet ([À VÉRIFIER]). */
  value: number | null;
  unit: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  sourceRef: string;
  sourceUrl?: string | null;
  status: ParamStatus;
  notes?: string | null;
  /** Bento's legal value and status when the organization set its own (status ORGANIZATION). */
  legalValue?: number | null;
  legalStatus?: ParamStatus;
  override?: OverrideInfo | null;
}

export type ParamStatus = 'CONFIRMED' | 'A_VERIFIER' | 'CONVENTION' | 'ORGANIZATION';

/** Who changed a parameter for the organization, from which date, and why. */
export interface OverrideInfo { effectiveFrom: string; reason?: string | null; byName?: string | null; at: string }

export interface PayrollScaleRow {
  scale: string;
  position: number;
  lowerBound: number | null;
  upperBound: number | null;
  rate: number | null;
  effectiveFrom: string;
  sourceRef: string;
  sourceUrl?: string | null;
  status: ParamStatus;
  notes?: string | null;
  override?: OverrideInfo | null;
}

export interface PayrollParameterSheet {
  date: string;
  parameters: PayrollParameter[];
  scales: PayrollScaleRow[];
}

export type PayrollItemKind = 'BONUS_TAXABLE' | 'BONUS_NON_TAXABLE' | 'OVERTIME_25' | 'OVERTIME_50' | 'OVERTIME_100'
  | 'UNPAID_LEAVE_DAYS' | 'ADVANCE' | 'LEAVE_PAYOUT_DAYS';
export const ITEM_KINDS: PayrollItemKind[] = ['BONUS_TAXABLE', 'BONUS_NON_TAXABLE', 'OVERTIME_25', 'OVERTIME_50', 'OVERTIME_100',
  'UNPAID_LEAVE_DAYS', 'ADVANCE', 'LEAVE_PAYOUT_DAYS'];
/** Kinds entered as hours or days; the others as an amount. */
export const QUANTITY_KINDS: PayrollItemKind[] = ['OVERTIME_25', 'OVERTIME_50', 'OVERTIME_100', 'UNPAID_LEAVE_DAYS', 'LEAVE_PAYOUT_DAYS'];
/** Kinds where 0 is a value (a leaver's leave reviewed by HR: nothing owed). */
export const ZERO_ALLOWED_KINDS: PayrollItemKind[] = ['LEAVE_PAYOUT_DAYS'];

export interface PayrollItem {
  employeeId: string;
  kind: PayrollItemKind;
  label?: string | null;
  quantity?: number | null;
  amount?: number | null;
}

/** One calculation step of a payslip. section: GAIN, DEDUCTION, EMPLOYER or INFO. */
export interface PayslipLine {
  position: number;
  code: string;
  label: string;
  section: 'GAIN' | 'DEDUCTION' | 'EMPLOYER' | 'INFO';
  base?: number | null;
  rate?: number | null;
  quantity?: number | null;
  amount: number;
  parameterCode?: string | null;
  /** bento-api V63: ADD_TO_NET, GROSS, CONTRIBUTION or DEDUCT_FROM_NET. */
  group?: PayGroup | null;
}

export type PayGroup = 'ADD_TO_NET' | 'GROSS' | 'CONTRIBUTION' | 'DEDUCT_FROM_NET';
export const ELEMENT_GROUPS: PayGroup[] = ['GROSS', 'ADD_TO_NET', 'DEDUCT_FROM_NET'];
export type InputMode = 'AMOUNT' | 'PERCENT_OF_BASE' | 'QTY_X_RATE';
export const INPUT_MODES: InputMode[] = ['AMOUNT', 'PERCENT_OF_BASE', 'QTY_X_RATE'];

/**
 * Where a payslip line sits on the payslip: its group when the API gives one (V63), else as bento-api places it.
 * Totals and the IR steps (INFO) go with the contributions; the net to pay gets its own block (NET).
 */
export function slipGroup(l: Pick<PayslipLine, 'code' | 'section' | 'group'>): PayGroup | 'NET' {
  if (l.code === 'NET_PAY') return 'NET';
  if (l.code === 'GROSS') return 'GROSS';
  if (l.group) return l.group;
  if (l.section === 'INFO' || l.section === 'EMPLOYER') return 'CONTRIBUTION';
  switch (l.code) {
    case 'ALLOWANCE_NON_TAXABLE': case 'BONUS_NON_TAXABLE': return 'ADD_TO_NET';
    case 'CNSS_EMPLOYEE': case 'AMO_EMPLOYEE': case 'CIMR_EMPLOYEE': case 'IR': return 'CONTRIBUTION';
    case 'ADVANCE': return 'DEDUCT_FROM_NET';
    default: return 'GROSS';
  }
}

export interface CalcPayslip {
  id: string;
  employeeId: string;
  employeeName: string;
  cin?: string | null;
  cnssNumber?: string | null;
  jobTitle?: string | null;
  maritalStatus?: MaritalStatus | null;
  dependents: number;
  hireDate: string;
  contractType?: string | null;
  costCenterId?: string | null;
  baseSalary: number;
  daysWorked: number;
  daysInMonth: number;
  seniorityYears: number;
  seniorityRate: number;
  gross: number;
  grossCnss: number;
  cnssEmployee: number;
  amoEmployee: number;
  proExpenses: number;
  netTaxable: number;
  irBeforeFamily: number;
  familyDeduction: number;
  ir: number;
  nonTaxable: number;
  advances: number;
  netPay: number;
  cnssEmployer: number;
  amoEmployer: number;
  familyAllowance: number;
  trainingTax: number;
  employerTotal: number;
  warnings: string[];
  lines: PayslipLine[];
  department?: string | null;
  cimrNumber?: string | null;
  cimrEmployee?: number;
  cimrEmployer?: number;
  irDeductions?: number;
  /** HR step 3 (null on months calculated before): days present, paid leave taken and left, sick days by who pays. */
  daysPresent?: number | null;
  paidLeaveDays?: number | null;
  paidLeaveBalance?: number | null;
  sickDaysEmployer?: number | null;
  sickDaysCnss?: number | null;
  sickDaysUnpaid?: number | null;
  otherAbsenceDays?: number | null;
  /** The month's seniority bonus base (art. 353) and the leave days paid to a leaver (art. 251-252). */
  seniorityBase?: number | null;
  leavePayoutDays?: number | null;
}

/** One change of the organization's parameters (kind PARAMETER or SCALE). */
export interface OverrideAudit {
  id: string;
  kind: 'PARAMETER' | 'SCALE';
  code: string;
  oldValue?: number | null;
  newValue?: number | null;
  oldRows?: ScaleStep[] | null;
  newRows?: ScaleStep[] | null;
  effectiveFrom: string;
  reason?: string | null;
  byName?: string | null;
  at: string;
}

export interface ScaleStep { lowerBound: number | null; upperBound: number | null; rate: number | null }

export interface ElementAssignment {
  id?: string | null;
  targetType: 'EMPLOYEE' | 'DEPARTMENT';
  employeeId?: string | null;
  employeeName?: string | null;
  department?: string | null;
  value?: number | null;
  quantity?: number | null;
}

/** A pay element (bento-api V63). system: Bento's own (its group and cap are fixed). used: deactivated, not deleted. */
export interface PayElement {
  id: string;
  code: string;
  label: string;
  group: PayGroup;
  inputMode: InputMode;
  defaultValue?: number | null;
  cnssSubject: boolean;
  irSubject: boolean;
  exemptCap?: number | null;
  capParameter?: string | null;
  recurring: boolean;
  accountCode?: string | null;
  system: boolean;
  active: boolean;
  position: number;
  used: boolean;
  assignments: ElementAssignment[];
  /** Counts in the seniority base (art. 353) / the overtime hourly rate (art. 202); commission pay (art. 354); loan (art. 386). */
  inSeniorityBase?: boolean;
  inOvertimeBase?: boolean;
  variablePay?: boolean;
  loanRepayment?: boolean;
}

export interface PayElementRequest {
  code?: string;
  label: string;
  group: PayGroup;
  inputMode: InputMode;
  defaultValue?: number | null;
  cnssSubject?: boolean;
  irSubject?: boolean;
  exemptCap?: number | null;
  recurring?: boolean;
  accountCode?: string | null;
  active?: boolean;
  inSeniorityBase?: boolean;
  inOvertimeBase?: boolean;
  variablePay?: boolean;
  loanRepayment?: boolean;
}

export interface CommissionRate {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  rate?: number | null;
  dailyThreshold?: number | null;
  active: boolean;
}

/** One variable of the month: an element, or a product commission. */
export interface PayrollVariable {
  id?: string | null;
  employeeId: string;
  employeeName?: string | null;
  elementId?: string | null;
  elementCode?: string | null;
  productId?: string | null;
  productSku?: string | null;
  label?: string | null;
  quantity?: number | null;
  rate?: number | null;
  amount?: number | null;
  days?: number | null;
  unitPrice?: number | null;
  source?: 'MANUAL' | 'IMPORT';
}

export interface ImportResult { added: number; errors: { row: number; message: string }[] }

export interface AccountMapping { elementCode: string; label: string; debitAccount?: string | null; creditAccount?: string | null; isDefault: boolean }

export interface BreakdownRow {
  payslipId: string;
  employeeId: string;
  employeeName: string;
  department?: string | null;
  costCenterId?: string | null;
  costCenterCode?: string | null;
  elementCode: string;
  label: string;
  group: PayGroup;
  base?: number | null;
  quantity?: number | null;
  employeeRate?: number | null;
  employeeAmount: number;
  employerRate?: number | null;
  employerAmount: number;
  debitAccount?: string | null;
  creditAccount?: string | null;
  employerCreditAccount?: string | null;
}

export interface Breakdown { calcRunId: string; period: string; status: string; entryId?: string | null; rows: BreakdownRow[] }

export interface BreakdownFilter { employeeId?: string | null; elementCode?: string | null; costCenterId?: string | null; group?: PayGroup | null }

/** The breakdown rows a filter keeps, and their totals (pay, employee deductions, employer share). */
export function filterBreakdown(rows: BreakdownRow[], f: BreakdownFilter): { rows: BreakdownRow[]; pay: number; deducted: number; employer: number } {
  const kept = rows.filter(r => (!f.employeeId || r.employeeId === f.employeeId) && (!f.elementCode || r.elementCode === f.elementCode)
    && (!f.costCenterId || (f.costCenterId === 'none' ? !r.costCenterId : r.costCenterId === f.costCenterId))
    && (!f.group || r.group === f.group));
  let pay = 0, deducted = 0, employer = 0;
  for (const r of kept) {
    const a = Number(r.employeeAmount) || 0;
    if (r.group === 'GROSS' || r.group === 'ADD_TO_NET') pay += a; else deducted += a;
    employer += Number(r.employerAmount) || 0;
  }
  const c = (n: number) => Math.round(n * 100) / 100;
  return { rows: kept, pay: c(pay), deducted: c(deducted), employer: c(employer) };
}

export type SimulationDirection = 'GROSS_TO_NET' | 'NET_TO_GROSS';

export interface SimulationInput {
  direction: SimulationDirection;
  amount: number | null;
  maritalStatus?: MaritalStatus | null;
  dependents?: number | null;
  seniorityYears?: number | null;
  transport?: number | null;
  meal?: number | null;
  travel?: number | null;
  otherTaxable?: number | null;
  cimrEmployeeRate?: number | null;
  cimrEmployerRate?: number | null;
  homeLoanInterest?: number | null;
  voluntaryPension?: number | null;
  date?: string | null;
}

export interface SimulationResult {
  baseSalary: number;
  gross: number;
  nonTaxable: number;
  employeeContributions: number;
  ir: number;
  netPay: number;
  employerContributions: number;
  monthlyCost: number;
  annualCost: number;
  lines: PayslipLine[];
  missing: string[];
}

export interface Simulation { id: string; name: string; direction: SimulationDirection; input: SimulationInput; result: SimulationResult; byName?: string | null; createdAt: string }

/** Side by side figures of saved simulations, and each one's difference with the first. */
export function compareSimulations(list: Simulation[]): { key: keyof SimulationResult; values: number[]; deltas: number[] }[] {
  const keys: (keyof SimulationResult)[] = ['baseSalary', 'gross', 'nonTaxable', 'employeeContributions', 'ir', 'netPay',
    'employerContributions', 'monthlyCost', 'annualCost'];
  return keys.map(key => {
    const values = list.map(s => Number(s.result[key]) || 0);
    return { key, values, deltas: values.map(v => Math.round((v - (values[0] ?? 0)) * 100) / 100) };
  });
}

/** A month calculated in Bento. grossSalaries includes the non-taxable allowances (6171). */
export interface CalcRun {
  id: string;
  period: string;
  status: 'DRAFT' | 'VALIDATED';
  paymentDate: string;
  calculatedAt?: string | null;
  validatedAt?: string | null;
  payrollRunId?: string | null;
  entryId?: string | null;
  employees: number;
  grossSalaries: number;
  employeeSocial: number;
  incomeTax: number;
  advances: number;
  netPay: number;
  employerSocial: number;
  payslips: CalcPayslip[];
  items: PayrollItem[];
}

/** Parameters and scales not confirmed from an official source yet: a month that needs one is refused. */
export function unconfirmedParameters(sheet: PayrollParameterSheet | null | undefined): string[] {
  if (!sheet) return [];
  return [...sheet.parameters.filter(p => p.status === 'A_VERIFIER').map(p => p.code),
    ...new Set(sheet.scales.filter(r => r.status === 'A_VERIFIER').map(r => r.scale))];
}

/** One item as the API wants it: hours or days in quantity, money (to the centime) in amount. */
export function payrollItem(employeeId: string, kind: PayrollItemKind, label: string, value: number | string | null): PayrollItem {
  const n = Number(value) || 0;
  const quantity = QUANTITY_KINDS.includes(kind);
  return { employeeId, kind, label: label.trim() || null, quantity: quantity ? n : null, amount: quantity ? null : Math.round(n * 100) / 100 };
}

/** Payroll runs and employees (backend: PayrollController; LEDGER_READ to read, LEDGER_WRITE to write). */
@Injectable({ providedIn: 'root' })
export class PayrollApi extends BaseApiService {
  employees(): Observable<Employee[]> {
    return this.get('/employees');
  }

  /** One employee with everything: the list leaves out the RIB, bank, address and insurance number. */
  employee(id: string): Observable<Employee> {
    return this.get(`/employees/${id}`);
  }

  saveEmployee(body: EmployeeRequest, id?: string): Observable<Employee> {
    return id ? this.put(`/employees/${id}`, body) : this.post('/employees', body);
  }

  removeEmployee(id: string): Observable<void> {
    return this.delete(`/employees/${id}`);
  }

  list(year: number): Observable<PayrollRun[]> {
    return this.get('/payroll-runs', { year });
  }

  /** Computes the month from the employees; saves nothing. */
  compute(period: string): Observable<PayrollComputation> {
    return this.get('/payroll-runs/compute', { period });
  }

  save(body: PayrollRunRequest, id?: string): Observable<PayrollRun> {
    return id ? this.put(`/payroll-runs/${id}`, body) : this.post('/payroll-runs', body);
  }

  /** Reverses the entry. */
  remove(id: string): Observable<void> {
    return this.delete(`/payroll-runs/${id}`);
  }

  // ── Payroll engine (PayrollEngineController) ──

  settings(): Observable<{ mode: PayrollMode }> {
    return this.get('/payroll-settings');
  }

  saveSettings(mode: PayrollMode): Observable<{ mode: PayrollMode }> {
    return this.put('/payroll-settings', { mode });
  }

  parameters(date?: string): Observable<PayrollParameterSheet> {
    return this.get('/payroll-parameters', date ? { date } : {});
  }

  calcs(year: number): Observable<CalcRun[]> {
    return this.get('/payroll-calcs', { year });
  }

  calc(id: string): Observable<CalcRun> {
    return this.get(`/payroll-calcs/${id}`);
  }

  /** Calculates the month: a draft with a payslip per employee. Refused while a rate is [À VÉRIFIER]. */
  calculate(period: string, paymentDate?: string | null): Observable<CalcRun> {
    return this.post('/payroll-calcs', { period, paymentDate: paymentDate || null });
  }

  /** Replaces the month's one-off items and recalculates. */
  saveItems(id: string, items: PayrollItem[]): Observable<CalcRun> {
    return this.put(`/payroll-calcs/${id}/items`, items);
  }

  recalculate(id: string, paymentDate?: string | null): Observable<CalcRun> {
    return this.post(`/payroll-calcs/${id}/recalculate`, { paymentDate: paymentDate || null });
  }

  /** Locks the month and posts its payroll entry. */
  validateCalc(id: string): Observable<CalcRun> {
    return this.post(`/payroll-calcs/${id}/validate`, {});
  }

  /** Reverses the entry and returns the month to draft. */
  reopen(id: string): Observable<CalcRun> {
    return this.post(`/payroll-calcs/${id}/reopen`, {});
  }

  removeCalc(id: string): Observable<void> {
    return this.delete(`/payroll-calcs/${id}`);
  }

  payslipPdf(id: string, payslipId: string): Observable<Blob> {
    return this.getBlob(`/payroll-calcs/${id}/payslips/${payslipId}/pdf`);
  }

  payslipsZip(id: string): Observable<Blob> {
    return this.getBlob(`/payroll-calcs/${id}/payslips.zip`);
  }

  /** The month in Excel; lang: the language of the headers. */
  calcXlsx(id: string, lang: string): Observable<Blob> {
    return this.getBlob(`/payroll-calcs/${id}/export.xlsx?lang=${encodeURIComponent(lang)}`);
  }

  /** These employees in Excel, in this order, with their family and qualifications. */
  employeesXlsx(employeeIds: string[], lang: string): Observable<Blob> {
    return this.postBlob('/employees/export.xlsx', { employeeIds, lang });
  }

  // ── Payroll core (bento-api V63) ──

  /** Whether the user may change the payroll settings (PAYROLL_SETTINGS_WRITE). */
  settingsAccess(): Observable<{ canWrite: boolean }> {
    return this.get('/payroll-settings/access');
  }

  /** The organization's own value from a date; value null goes back to Bento's legal value. */
  overrideParameter(code: string, value: number | null, effectiveFrom: string, reason: string): Observable<PayrollParameterSheet> {
    return this.put(`/payroll-settings/parameters/${encodeURIComponent(code)}`, { value, effectiveFrom, reason: reason.trim() || null });
  }

  overrideScale(scale: string, rows: ScaleStep[] | null, effectiveFrom: string, reason: string): Observable<PayrollParameterSheet> {
    return this.put(`/payroll-settings/scales/${encodeURIComponent(scale)}`, { rows, effectiveFrom, reason: reason.trim() || null });
  }

  audit(): Observable<OverrideAudit[]> {
    return this.get('/payroll-settings/audit');
  }

  commissionRates(): Observable<CommissionRate[]> {
    return this.get('/payroll-settings/commission-rates');
  }

  saveCommissionRates(rates: CommissionRate[]): Observable<CommissionRate[]> {
    return this.put('/payroll-settings/commission-rates', rates);
  }

  accounts(): Observable<AccountMapping[]> {
    return this.get('/payroll-settings/accounts');
  }

  saveAccounts(rows: { elementCode: string; debitAccount?: string | null; creditAccount?: string | null }[]): Observable<AccountMapping[]> {
    return this.put('/payroll-settings/accounts', rows);
  }

  elements(): Observable<PayElement[]> {
    return this.get('/payroll-elements');
  }

  saveElement(body: PayElementRequest, id?: string): Observable<PayElement> {
    return id ? this.put(`/payroll-elements/${id}`, body) : this.post('/payroll-elements', body);
  }

  /** Deletes an unused custom element; a used one comes back deactivated. */
  removeElement(id: string): Observable<PayElement | null> {
    return this.delete(`/payroll-elements/${id}`);
  }

  saveAssignments(id: string, rows: ElementAssignment[]): Observable<PayElement> {
    return this.put(`/payroll-elements/${id}/assignments`, rows);
  }

  variables(id: string): Observable<PayrollVariable[]> {
    return this.get(`/payroll-calcs/${id}/variables`);
  }

  /** Replaces the month's variables and recalculates; refused once validated. */
  saveVariables(id: string, rows: PayrollVariable[]): Observable<CalcRun> {
    return this.put(`/payroll-calcs/${id}/variables`, rows);
  }

  importVariables(id: string, file: File): Observable<ImportResult> {
    const form = new FormData();
    form.append('file', file);
    return this.post(`/payroll-calcs/${id}/variables/import`, form);
  }

  breakdown(id: string): Observable<Breakdown> {
    return this.get(`/payroll-calcs/${id}/breakdown`);
  }

  /** The calculated month whose validation posted this payroll run (from a journal entry's origin). */
  calcByPayrollRun(payrollRunId: string): Observable<CalcRun> {
    return this.get(`/payroll-calcs/by-payroll-run/${payrollRunId}`);
  }

  simulate(input: SimulationInput): Observable<SimulationResult> {
    return this.post('/payroll-simulations/calculate', input);
  }

  simulations(): Observable<Simulation[]> {
    return this.get('/payroll-simulations');
  }

  saveSimulation(name: string, input: SimulationInput): Observable<Simulation> {
    return this.post('/payroll-simulations', { name, input });
  }

  removeSimulation(id: string): Observable<void> {
    return this.delete(`/payroll-simulations/${id}`);
  }

  simulationPdf(id: string): Observable<Blob> {
    return this.getBlob(`/payroll-simulations/${id}/pdf`);
  }
}

/** net = gross − employee social − IR − other deductions, to the cent. */
export function payrollNet(r: { grossSalaries: number; employeeSocial: number; incomeTax: number; otherDeductions?: number | null }): number {
  const n = (Number(r.grossSalaries) || 0) - (Number(r.employeeSocial) || 0) - (Number(r.incomeTax) || 0) - (Number(r.otherDeductions) || 0);
  return Math.round(n * 100) / 100;
}

/** The last day of a YYYY-MM month, as YYYY-MM-DD. */
export function monthEnd(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return '';
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}
