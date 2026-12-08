import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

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
}

export type EmployeeRequest = Omit<Employee, 'id' | 'active' | 'costCenterCode' | 'costCenterName'>;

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

/** Payroll runs and employees (backend: PayrollController; LEDGER_READ to read, LEDGER_WRITE to write). */
@Injectable({ providedIn: 'root' })
export class PayrollApi extends BaseApiService {
  employees(): Observable<Employee[]> {
    return this.get('/employees');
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
