import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';
import type { MaritalStatus } from './payroll.service';

/** The employee record's family and qualifications (bento-api V77). HR_READ or PAYROLL_READ to see, HR_WRITE to change. */

export type Relationship = 'SPOUSE' | 'CHILD' | 'ADOPTED_CHILD' | 'OTHER';
export const RELATIONSHIPS: Relationship[] = ['SPOUSE', 'CHILD', 'ADOPTED_CHILD', 'OTHER'];
export type WorkStatus = 'WORKING' | 'NOT_WORKING' | 'RETIRED';
export const WORK_STATUSES: WorkStatus[] = ['WORKING', 'NOT_WORKING', 'RETIRED'];
export type EndReason = 'DIVORCE' | 'DEATH';
export const END_REASONS: EndReason[] = ['DIVORCE', 'DEATH'];
export type CustodyHolder = 'EMPLOYEE' | 'OTHER_PARENT' | 'OTHER';
export const CUSTODY_HOLDERS: CustodyHolder[] = ['EMPLOYEE', 'OTHER_PARENT', 'OTHER'];

export interface Marriage { startedOn: string; endedOn?: string | null; endReason?: EndReason | null }

/** Whether someone counts as a dependant for the income tax this month, and why. */
export interface TaxStatus {
  counted: boolean;
  reason: 'COUNTED' | 'NEXT_MONTH' | 'NOT_AT_CHARGE' | 'MARRIAGE_ENDED' | 'AGE_LIMIT' | 'LIMIT_UNKNOWN' | 'NOT_COVERED';
}

/** The CNSS family allowance of a child, as information: the payroll does not pay it. */
export interface FamilyAllowance {
  status: 'ELIGIBLE' | 'HELD' | 'STOPPED' | 'TO_CONFIRM';
  payee?: CustodyHolder | null;
  /** The day the age limit is reached. */
  endsOn?: string | null;
  forLife: boolean;
  heldSince?: string | null;
  heldMonths: number;
  /** Missing while the monthly amount has no value. */
  heldAmount?: number | null;
  released: boolean;
  monthly?: number | null;
}

export interface RelativeRequest {
  relationship: Relationship;
  name: string;
  cin: string | null;
  birthDate: string | null;
  note: string | null;
  atCharge: boolean;
  marriages: Marriage[];
  workStatus: WorkStatus | null;
  socialCover: boolean | null;
  otherParentId: string | null;
  disabled: boolean;
  disabilityApprovedOn: string | null;
  custodyHolder: CustodyHolder | null;
  custodyDecidedOn: string | null;
  custodyFinal: boolean;
}

export interface Relative {
  id: string;
  relationship: Relationship;
  name: string;
  cin?: string | null;
  birthDate?: string | null;
  age?: number | null;
  note?: string | null;
  atCharge: boolean;
  marriages?: Marriage[] | null;
  workStatus?: WorkStatus | null;
  socialCover?: boolean | null;
  currentSpouse: boolean;
  /** Of a current spouse: declare them on the insurance, or not because they have their own cover. */
  insurance?: 'DECLARE' | 'COVERED_ELSEWHERE' | 'TO_CHECK' | null;
  otherParentId?: string | null;
  otherParentName?: string | null;
  disabled: boolean;
  disabilityApprovedOn?: string | null;
  custodyHolder?: CustodyHolder | null;
  custodyDecidedOn?: string | null;
  custodyFinal: boolean;
  tax: TaxStatus;
  allowance?: FamilyAllowance | null;
}

export interface Family {
  employeeId: string;
  month: string;
  /** What the employee record and the payroll use; *FromFamily: worked out from the records, else as typed. */
  maritalStatus?: MaritalStatus | null;
  maritalFromFamily: boolean;
  typedMaritalStatus?: MaritalStatus | null;
  dependents: number;
  dependentsFromFamily: boolean;
  typedDependents: number;
  /** Before the maximum of 6. */
  counted: number;
  children: number;
  dependentChildren: number;
  relatives: Relative[];
  /** Payroll parameters without a value that the family allowance needs. */
  toConfirm: string[];
}

export type QualificationCategory = 'RECRUITMENT' | 'PERSONAL' | 'COMPANY';
export const QUALIFICATION_CATEGORIES: QualificationCategory[] = ['RECRUITMENT', 'PERSONAL', 'COMPANY'];

export interface QualificationRequest {
  title: string;
  school: string | null;
  level: string | null;
  specialty: string | null;
  obtainedOn: string | null;
  /** When only the year is known. */
  obtainedYear: number | null;
  mention: string | null;
  comment: string | null;
  category: QualificationCategory;
  documentId: string | null;
}

export interface Qualification {
  id: string;
  title: string;
  school?: string | null;
  level?: string | null;
  specialty?: string | null;
  obtainedOn?: string | null;
  obtainedYear?: number | null;
  mention?: string | null;
  comment?: string | null;
  category: QualificationCategory;
  documentId?: string | null;
  documentTitle?: string | null;
}

export type QualificationListKind = 'SCHOOL' | 'LEVEL' | 'SPECIALTY';
export interface QualificationReference { id: string; label: string }
export interface QualificationLists { schools: QualificationReference[]; levels: QualificationReference[]; specialties: QualificationReference[] }

@Injectable({ providedIn: 'root' })
export class EmployeeRecordApi extends BaseApiService {
  family(employeeId: string): Observable<Family> { return this.get(`/employees/${employeeId}/family`); }
  saveRelative(employeeId: string, r: RelativeRequest, id?: string): Observable<Family> {
    return id ? this.put(`/employees/${employeeId}/family/${id}`, r) : this.post(`/employees/${employeeId}/family`, r);
  }
  removeRelative(employeeId: string, id: string): Observable<Family> { return this.delete(`/employees/${employeeId}/family/${id}`); }

  qualifications(employeeId: string): Observable<Qualification[]> { return this.get(`/employees/${employeeId}/qualifications`); }
  saveQualification(employeeId: string, q: QualificationRequest, id?: string): Observable<Qualification[]> {
    return id ? this.put(`/employees/${employeeId}/qualifications/${id}`, q) : this.post(`/employees/${employeeId}/qualifications`, q);
  }
  removeQualification(employeeId: string, id: string): Observable<void> { return this.delete(`/employees/${employeeId}/qualifications/${id}`); }

  lists(): Observable<QualificationLists> { return this.get('/hr/qualification-lists'); }
  addReference(kind: QualificationListKind, label: string): Observable<QualificationLists> { return this.post('/hr/qualification-lists', { kind, label }); }
  renameReference(id: string, label: string): Observable<QualificationLists> { return this.put(`/hr/qualification-lists/${id}`, { label }); }
  removeReference(id: string): Observable<QualificationLists> { return this.delete(`/hr/qualification-lists/${id}`); }
}
