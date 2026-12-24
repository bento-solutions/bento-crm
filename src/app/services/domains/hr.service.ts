import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';
import type { Schedule, TimeBasis } from './recruitment.service';

/** HR plan step 2 (bento-api V64): the org chart, grades and brackets, the promotion grid, careers. */

export type WorkMode = 'ONSITE' | 'REMOTE' | 'HYBRID';
export const WORK_MODES: WorkMode[] = ['ONSITE', 'REMOTE', 'HYBRID'];
/** FREE: housed, nothing on the payslip; BENEFIT: a benefit in kind (taxed, not paid); ALLOWANCE: paid with the salary. */
export type Housing = 'NONE' | 'FREE' | 'BENEFIT' | 'ALLOWANCE';
export const HOUSING: Housing[] = ['NONE', 'FREE', 'BENEFIT', 'ALLOWANCE'];
export type BracketStatus = 'INSIDE' | 'BELOW' | 'ABOVE' | 'NO_BRACKET';
export type RaiseType = 'AMOUNT' | 'PERCENT';
export type CareerKind = 'HIRE' | 'PROMOTION' | 'CHANGE';
export type CareerStatus = 'PLANNED' | 'APPLIED' | 'CANCELLED';
/** Level 1 Direction générale, 2 Direction, 3 Département, 4 Cellule. */
export const MAX_LEVEL = 4;

export interface Bracket {
  id?: string | null;
  effectiveFrom: string;
  min: number;
  mid: number;
  max: number;
}

export interface EmployeeProfile {
  address?: string | null;
  rib?: string | null;
  bankName?: string | null;
  weeklyHours?: number | null;
  insuranceProvider?: string | null;
  insuranceNumber?: string | null;
  gradeId?: string | null;
  gradeCode?: string | null;
  gradeName?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  /** From the top unit down to the employee's. */
  orgUnitPath?: string[] | null;
  managerId?: string | null;
  managerName?: string | null;
  workMode?: WorkMode | null;
  remoteDays?: number | null;
  housing?: Housing | null;
  housingAmount?: number | null;
  bracket?: Bracket | null;
  /** 0 at the bracket's minimum, 100 at its maximum. */
  bracketPosition?: number | null;
  bracketStatus?: BracketStatus | null;
  plannedPromotion?: CareerEvent | null;
  /** HR step 7: full or part time and the schedule, carried from the opening at hire. */
  timeBasis?: TimeBasis | null;
  schedule?: Schedule | null;
}

/** The profile part of an employee request: replaces the profile; leave it out to keep it. */
export interface ProfileRequest {
  address: string | null;
  rib: string | null;
  bankName: string | null;
  weeklyHours: number | null;
  insuranceProvider: string | null;
  insuranceNumber: string | null;
  gradeId: string | null;
  orgUnitId: string | null;
  workMode: WorkMode | null;
  remoteDays: number | null;
  housing: Housing | null;
  housingAmount: number | null;
  /** Why a salary outside the grade's bracket is kept. */
  bracketOverrideReason?: string | null;
  /** A note for the career history when the grade or salary changes. */
  changeNote?: string | null;
  timeBasis?: TimeBasis | null;
  schedule?: Schedule | null;
}

export interface OrgUnit {
  id: string;
  parentId: string | null;
  level: number;
  name: string;
  costCenterId: string | null;
  costCenterCode: string | null;
  costCenterName: string | null;
  /** Where its payroll posts: its own cost centre or the nearest parent's. */
  postsToCode: string | null;
  postsToName: string | null;
  managerEmployeeId: string | null;
  managerName: string | null;
  headcount: number;
  position: number;
}

export interface OrgUnitRequest {
  parentId: string | null;
  name: string;
  costCenterId: string | null;
  managerEmployeeId: string | null;
  position?: number | null;
}

export interface Grade {
  id: string;
  code: string;
  name: string;
  rank: number;
  active: boolean;
  /** In force today. */
  bracket: Bracket | null;
  /** Newest first. */
  brackets: Bracket[];
  headcount: number;
}

export interface PromotionRule {
  id: string;
  fromGradeId: string;
  fromGradeCode: string;
  fromGradeName: string;
  toGradeId: string;
  toGradeCode: string;
  toGradeName: string;
  raiseType: RaiseType;
  /** An amount, or a rate (0.08 for 8 %). */
  raiseValue: number;
  minMonthsInGrade: number;
  active: boolean;
}

export interface PromotionRuleRequest {
  fromGradeId: string;
  toGradeId: string;
  raiseType: RaiseType;
  raiseValue: number;
  minMonthsInGrade: number;
  active: boolean;
}

export type PromotionWarning = 'CONDITION' | 'ABOVE_BRACKET' | 'BELOW_BRACKET';

export interface CareerEvent {
  id: string | null;
  employeeId: string;
  employeeName: string;
  kind: CareerKind;
  status: CareerStatus;
  gradeBeforeId: string | null;
  gradeBeforeCode: string | null;
  gradeAfterId: string | null;
  gradeAfterCode: string | null;
  gradeAfterName: string | null;
  salaryBefore: number | null;
  salaryAfter: number | null;
  decidedOn: string;
  effectiveDate: string;
  raisedToMinimum: boolean;
  overrideReason: string | null;
  note: string | null;
  decidedByName: string | null;
  /** A promotion whose month's payroll is not validated yet. */
  cancellable: boolean;
  /** A preview only. */
  monthsInGrade?: number | null;
  warnings?: PromotionWarning[];
}

export interface PromotionRequest {
  employeeId: string;
  toGradeId: string;
  decidedOn?: string | null;
  overrideReason?: string | null;
  note?: string | null;
}

export interface BracketRow {
  employeeId: string;
  name: string;
  jobTitle: string | null;
  gradeId: string;
  gradeCode: string;
  gradeName: string;
  gradeRank: number;
  orgUnitName: string | null;
  salary: number;
  min: number | null;
  mid: number | null;
  max: number | null;
  position: number | null;
  /** Salary ÷ midpoint. */
  compaRatio: number | null;
  status: BracketStatus;
}

export interface HistoryLine {
  code: string;
  label: string;
  group: string;
  amount: number;
}

export interface HistoryMonth {
  period: string;
  status: string | null;
  gross: number;
  employeeContributions: number;
  incomeTax: number;
  netPay: number;
  employerTotal: number;
  lines: HistoryLine[];
}

export interface PayrollHistory {
  year: number;
  months: HistoryMonth[];
  ytd: HistoryMonth;
  ytdLines: HistoryLine[];
}

@Injectable({ providedIn: 'root' })
export class HrApi extends BaseApiService {
  units(): Observable<OrgUnit[]> { return this.get('/hr/org-units'); }
  saveUnit(body: OrgUnitRequest, id?: string): Observable<OrgUnit> {
    return id ? this.put(`/hr/org-units/${id}`, body) : this.post('/hr/org-units', body);
  }
  removeUnit(id: string): Observable<void> { return this.delete(`/hr/org-units/${id}`); }

  grades(): Observable<Grade[]> { return this.get('/hr/grades'); }
  saveGrade(body: { code: string; name: string; rank: number; active: boolean }, id?: string): Observable<Grade> {
    return id ? this.put(`/hr/grades/${id}`, body) : this.post('/hr/grades', body);
  }
  /** Deleted when never used, otherwise deactivated. */
  removeGrade(id: string): Observable<void> { return this.delete(`/hr/grades/${id}`); }
  saveBracket(gradeId: string, body: { effectiveFrom: string; min: number; mid: number | null; max: number }): Observable<Grade> {
    return this.put(`/hr/grades/${gradeId}/brackets`, body);
  }
  removeBracket(gradeId: string, bracketId: string): Observable<Grade> {
    return this.delete(`/hr/grades/${gradeId}/brackets/${bracketId}`);
  }
  bracketReport(): Observable<BracketRow[]> { return this.get('/hr/brackets/report'); }

  rules(): Observable<PromotionRule[]> { return this.get('/hr/promotion-rules'); }
  saveRule(body: PromotionRuleRequest, id?: string): Observable<PromotionRule> {
    return id ? this.put(`/hr/promotion-rules/${id}`, body) : this.post('/hr/promotion-rules', body);
  }
  removeRule(id: string): Observable<void> { return this.delete(`/hr/promotion-rules/${id}`); }

  promotions(status?: CareerStatus): Observable<CareerEvent[]> {
    return this.get('/hr/promotions', status ? { status } : undefined);
  }
  previewPromotion(body: PromotionRequest): Observable<CareerEvent> { return this.post('/hr/promotions/preview', body); }
  promote(body: PromotionRequest): Observable<CareerEvent> { return this.post('/hr/promotions', body); }
  cancelPromotion(id: string): Observable<CareerEvent> { return this.post(`/hr/promotions/${id}/cancel`, {}); }

  career(employeeId: string): Observable<CareerEvent[]> { return this.get(`/employees/${employeeId}/career`); }
  payrollHistory(employeeId: string, year: number): Observable<PayrollHistory> {
    return this.get(`/employees/${employeeId}/payroll-history`, { year });
  }
}
