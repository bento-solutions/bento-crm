import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/** HR plan step 3 (bento-api V65): leave, balances, sick leave, holidays and each employee's documents. */

export type WeekDay = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export const WEEK: WeekDay[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export type LeaveKind = 'ANNUAL' | 'UNPAID' | 'FAMILY' | 'MATERNITY' | 'PATERNITY' | 'OTHER';
export const LEAVE_KINDS: LeaveKind[] = ['ANNUAL', 'UNPAID', 'FAMILY', 'MATERNITY', 'PATERNITY', 'OTHER'];
/** Who pays the days: the employer (salary kept), the CNSS (off the gross, indemnified), or nobody (off the gross). */
export type PaidBy = 'EMPLOYER' | 'CNSS' | 'NONE';
export const PAID_BY: PaidBy[] = ['EMPLOYER', 'CNSS', 'NONE'];
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REFUSED' | 'CANCELLED';
export const LEAVE_STATUSES: LeaveStatus[] = ['PENDING', 'APPROVED', 'REFUSED', 'CANCELLED'];
export type DocumentKind = 'CONTRACT' | 'AMENDMENT' | 'CIN' | 'RIB' | 'DIPLOMA' | 'CERTIFICATE' | 'MEDICAL' | 'OTHER';
export const DOCUMENT_KINDS: DocumentKind[] = ['CONTRACT', 'AMENDMENT', 'CIN', 'RIB', 'DIPLOMA', 'CERTIFICATE', 'MEDICAL', 'OTHER'];

export interface Holiday { id: string; day: string; name: string }

/** The legal values in force (payroll parameters, with their sources), null when not confirmed. */
export interface LeaveRules {
  daysPerMonth: number | null;
  eligibilityMonths: number | null;
  seniorityDays: number | null;
  seniorityYears: number | null;
  annualMax: number | null;
  sickWaitingDays: number | null;
  cnssNoticeDays: number | null;
  certificateAfterDays: number | null;
}

export interface LeaveSettings {
  workingDays: WeekDay[];
  /** The employer pays the 3 waiting days (not a legal obligation: art. 273). */
  waitingDaysPaid: boolean;
  /** The employer keeps paying the salary from the 4th day (the CNSS indemnity is then the employer's). */
  sickSalaryMaintained: boolean;
  holidays: Holiday[];
  rules: LeaveRules;
}

export interface LeaveType {
  id: string;
  code: string;
  name: string;
  kind: LeaveKind;
  paidBy: PaidBy;
  usesBalance: boolean;
  maxDays: number | null;
  sourceRef: string | null;
  /** Set by law: only the name, the days allowed and active change. */
  system: boolean;
  active: boolean;
  position: number;
}

export interface LeaveTypeRequest { code: string; name: string; kind: LeaveKind; paidBy: PaidBy; usesBalance: boolean; maxDays: number | null; active?: boolean }

export interface LeaveRequestBody {
  employeeId: string;
  typeId: string;
  startDate: string;
  endDate: string;
  reason?: string | null;
  approve?: boolean;
  overrideReason?: string | null;
}

export type LeaveWarning = 'NO_DAYS' | 'BALANCE' | 'NOT_ELIGIBLE' | 'MAX_DAYS';

export interface LeavePreview {
  days: number;
  calendarDays: number;
  balanceBefore: number | null;
  balanceAfter: number | null;
  warnings: LeaveWarning[];
  managerName: string | null;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  unitName: string | null;
  managerName: string | null;
  typeId: string;
  typeCode: string;
  typeName: string;
  typeKind: LeaveKind;
  paidBy: PaidBy;
  usesBalance: boolean;
  startDate: string;
  endDate: string;
  days: number;
  status: LeaveStatus;
  reason: string | null;
  overrideReason: string | null;
  requestedAt: string;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** In a validated payroll month: reopen it to change. */
  locked: boolean;
}

export interface LeaveBalance {
  employeeId: string;
  employeeName: string;
  hireDate: string | null;
  accrualFrom: string | null;
  opening: number;
  accrued: number;
  adjustments: number;
  taken: number;
  planned: number;
  balance: number;
  annualRight: number;
  eligible: boolean;
  pendingDays: number;
}

export type AdjustmentKind = 'OPENING' | 'ADJUSTMENT';

export interface LeaveAdjustment {
  id: string;
  employeeId: string;
  kind: AdjustmentKind;
  onDate: string;
  days: number;
  reason: string;
  createdByName: string | null;
  createdAt: string;
}

export interface BalanceDetail { balance: LeaveBalance; adjustments: LeaveAdjustment[]; requests: LeaveRequest[] }

export interface SickLeaveRequest {
  employeeId: string;
  startDate: string;
  endDate: string;
  extendsId?: string | null;
  doctor?: string | null;
  certificateReceivedOn?: string | null;
  cnssFiledOn?: string | null;
  documentId?: string | null;
  note?: string | null;
}

export type SickWarning = 'CERTIFICATE_MISSING' | 'CNSS_TO_FILE' | 'CNSS_LATE' | 'OVER_52_WEEKS';

export interface SickLeave {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  extendsId: string | null;
  /** The first day of the sickness, through the extensions. */
  sicknessStart: string;
  days: number;
  waitingDays: number;
  cnssDays: number;
  waitingDaysPaid: boolean;
  salaryMaintained: boolean;
  doctor: string | null;
  certificateReceivedOn: string | null;
  cnssFiledOn: string | null;
  cnssDeadline: string | null;
  documentId: string | null;
  documentTitle: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  note: string | null;
  locked: boolean;
  warnings: SickWarning[];
}

export interface CalendarDay { date: string; working: boolean; holiday: string | null }
export interface CalendarEntry { id: string; kind: 'LEAVE' | 'SICK'; code: string; label: string; status: string; from: string; to: string }
export interface CalendarRow { employeeId: string; name: string; unitName: string | null; entries: CalendarEntry[] }
export interface LeaveCalendar { month: string; days: CalendarDay[]; rows: CalendarRow[] }

export interface HrDocument {
  id: string;
  employeeId: string;
  employeeName: string;
  fileId: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  contentType: string | null;
  kind: DocumentKind;
  title: string;
  issuedOn: string | null;
  expiresOn: string | null;
  note: string | null;
  uploadedByName: string | null;
  createdAt: string;
  expiry: 'EXPIRED' | 'SOON' | null;
}

export interface DocumentUpdate { kind: DocumentKind; title: string; issuedOn: string | null; expiresOn: string | null; note: string | null }
export interface DocumentUpload extends DocumentUpdate { employeeId: string; file: File }

export interface LeaveSummary { pending: number; absentToday: number; sickActive: number; documentsExpiring: number; cnssToFile: number }

@Injectable({ providedIn: 'root' })
export class HrLeaveApi extends BaseApiService {
  settings(): Observable<LeaveSettings> { return this.get('/hr/leave/settings'); }
  saveSettings(body: { workingDays: WeekDay[]; waitingDaysPaid: boolean; sickSalaryMaintained: boolean }): Observable<LeaveSettings> {
    return this.put('/hr/leave/settings', body);
  }
  addHoliday(body: { day: string; name: string }): Observable<Holiday> { return this.post('/hr/holidays', body); }
  removeHoliday(id: string): Observable<void> { return this.delete(`/hr/holidays/${id}`); }

  types(): Observable<LeaveType[]> { return this.get('/hr/leave-types'); }
  saveType(body: LeaveTypeRequest, id?: string): Observable<LeaveType> {
    return id ? this.put(`/hr/leave-types/${id}`, body) : this.post('/hr/leave-types', body);
  }
  /** Deleted when never used and not set by law, otherwise deactivated. */
  removeType(id: string): Observable<void> { return this.delete(`/hr/leave-types/${id}`); }

  requests(filter: { status?: LeaveStatus | null; employeeId?: string | null; from?: string; to?: string } = {}): Observable<LeaveRequest[]> {
    const params: Record<string, string> = {};
    Object.entries(filter).forEach(([k, v]) => { if (v) params[k] = v; });
    return this.get('/hr/leave-requests', params);
  }
  preview(body: LeaveRequestBody): Observable<LeavePreview> { return this.post('/hr/leave-requests/preview', body); }
  create(body: LeaveRequestBody): Observable<LeaveRequest> { return this.post('/hr/leave-requests', body); }
  approve(id: string, body: { note?: string | null; overrideReason?: string | null } = {}): Observable<LeaveRequest> {
    return this.post(`/hr/leave-requests/${id}/approve`, body);
  }
  refuse(id: string, note?: string | null): Observable<LeaveRequest> { return this.post(`/hr/leave-requests/${id}/refuse`, { note }); }
  cancel(id: string): Observable<LeaveRequest> { return this.post(`/hr/leave-requests/${id}/cancel`, {}); }

  balances(asOf?: string): Observable<LeaveBalance[]> { return this.get('/hr/leave-balances', asOf ? { asOf } : undefined); }
  balance(employeeId: string, asOf?: string): Observable<BalanceDetail> {
    return this.get(`/hr/leave-balances/${employeeId}`, asOf ? { asOf } : undefined);
  }
  adjust(body: { employeeId: string; kind: AdjustmentKind; onDate: string; days: number; reason: string }): Observable<LeaveAdjustment> {
    return this.post('/hr/leave-adjustments', body);
  }
  removeAdjustment(id: string): Observable<void> { return this.delete(`/hr/leave-adjustments/${id}`); }

  sickLeaves(filter: { status?: string | null; employeeId?: string | null } = {}): Observable<SickLeave[]> {
    const params: Record<string, string> = {};
    Object.entries(filter).forEach(([k, v]) => { if (v) params[k] = v; });
    return this.get('/hr/sick-leaves', params);
  }
  saveSick(body: SickLeaveRequest, id?: string): Observable<SickLeave> {
    return id ? this.put(`/hr/sick-leaves/${id}`, body) : this.post('/hr/sick-leaves', body);
  }
  cancelSick(id: string): Observable<SickLeave> { return this.post(`/hr/sick-leaves/${id}/cancel`, {}); }

  calendar(month: string): Observable<LeaveCalendar> { return this.get('/hr/leave/calendar', { month }); }
  summary(): Observable<LeaveSummary> { return this.get('/hr/leave/summary'); }

  documents(filter: { employeeId?: string | null; kind?: string | null; expiring?: boolean } = {}): Observable<HrDocument[]> {
    const params: Record<string, string | boolean> = {};
    Object.entries(filter).forEach(([k, v]) => { if (v) params[k] = v; });
    return this.get('/hr/documents', params);
  }
  upload(d: DocumentUpload): Observable<HrDocument> {
    const form = new FormData();
    form.append('file', d.file);
    form.append('employeeId', d.employeeId);
    form.append('kind', d.kind);
    if (d.title.trim()) form.append('title', d.title.trim());
    if (d.issuedOn) form.append('issuedOn', d.issuedOn);
    if (d.expiresOn) form.append('expiresOn', d.expiresOn);
    if (d.note?.trim()) form.append('note', d.note.trim());
    return this.post('/hr/documents', form);
  }
  updateDocument(id: string, body: DocumentUpdate): Observable<HrDocument> { return this.put(`/hr/documents/${id}`, body); }
  removeDocument(id: string): Observable<void> { return this.delete(`/hr/documents/${id}`); }
  /** The file's bytes, fetched with the session. */
  content(id: string, download = false): Observable<Blob> {
    return this.getBlob(`/hr/documents/${id}/content${download ? '?download=true' : ''}`);
  }
}
