import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/**
 * HR plan step 7 (bento-api V70): the month's compliance report. The SMIG (prorated for part time), the annual overtime
 * quota and the 10-hour day, negative leave balances and the data the payslip must show, each against a reference read
 * in the official text (or marked to verify). Read-only: Bento warns, it never blocks.
 */

export type CheckKind = 'SMIG' | 'OVERTIME_YEAR' | 'WORK_DAY' | 'LEAVE_BALANCE' | 'PAYSLIP_EMPLOYER' | 'PAYSLIP_EMPLOYEE' | 'CANDIDATE_RETENTION' | 'PARAMETER';
export type Severity = 'ERROR' | 'WARNING' | 'INFO';
export type CheckCode = 'BELOW' | 'ABOVE_MAX' | 'NEEDS_CONSULTATION' | 'NEAR_QUOTA' | 'OVER_DAY_MAX' | 'NEGATIVE' | 'MISSING' | 'NOT_CONFIRMED' | 'DUE' | 'NOT_SET';
export type ReferenceStatus = 'CONFIRMED' | 'A_VERIFIER' | 'CONVENTION' | 'OVERRIDE';

export const CHECK_KINDS: CheckKind[] = ['SMIG', 'OVERTIME_YEAR', 'WORK_DAY', 'LEAVE_BALANCE', 'PAYSLIP_EMPLOYER', 'PAYSLIP_EMPLOYEE', 'CANDIDATE_RETENTION', 'PARAMETER'];

export interface ComplianceCheck {
  kind: CheckKind;
  code: CheckCode;
  severity: Severity;
  employeeId?: string | null;
  employeeName?: string | null;
  /** The figure found and the one the law sets (MAD or hours). */
  value?: number | null;
  limit?: number | null;
  /** The missing pieces of a mandatory mention, or the parameter not confirmed. */
  fields?: string[] | null;
  date?: string | null;
  ref?: string | null;
}

export interface ComplianceReference {
  code: string;
  value?: number | null;
  unit: string;
  status: ReferenceStatus;
  sourceRef?: string | null;
  sourceUrl?: string | null;
}

export interface ComplianceReport {
  period: string;
  asOf: string;
  errors: number;
  warnings: number;
  infos: number;
  employees: number;
  checks: ComplianceCheck[];
  references: ComplianceReference[];
}

@Injectable({ providedIn: 'root' })
export class ComplianceApi extends BaseApiService {
  report(period: string): Observable<ComplianceReport> { return this.get('/hr/compliance', { period }); }
}
