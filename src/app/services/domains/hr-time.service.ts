import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';
import { BalanceDetail, LeaveCalendar, LeavePreview, LeaveRequest, LeaveType } from './hr-leave.service';

/**
 * HR plan step 4 (bento-api V67): Pointage (each employee's own week, leave and payslips), Validation (the manager's
 * team) and the HR confirmation of the month's time, which locks it and gives payroll the validated overtime.
 */

export type TimesheetStatus = 'DRAFT' | 'SUBMITTED' | 'VALIDATED' | 'RETURNED';

export interface DayEntry {
  date: string;
  hours: number | null;
  overtime25: number | null;
  overtime50: number | null;
  overtime100: number | null;
  overtimeReason: string | null;
  note: string | null;
}

/** What the day already is: a rest day, a public holiday, a leave, a sick leave, a day of a confirmed month. */
export interface DayInfo { date: string; working: boolean; holiday: string | null; leave: string | null; sick: boolean; locked: boolean }

export interface Timesheet {
  /** Null while nothing is saved for the week. */
  id: string | null;
  employeeId: string;
  employeeName: string;
  weekStart: string;
  status: TimesheetStatus;
  days: DayEntry[];
  calendar: DayInfo[];
  hours: number;
  overtime25: number;
  overtime50: number;
  overtime100: number;
  expectedHours: number | null;
  submittedAt: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** The viewer can change it now: their own open week, not all in a confirmed month. */
  editable: boolean;
  /** Hours (normal and overtime) typed on a day of leave or sick leave: kept on the week, never counted or paid. */
  notCountedHours: number;
}

export interface CareerEvent { id: string; kind: string; status: string; gradeAfterCode: string | null; gradeAfterName: string | null; salaryAfter: number | null; effectiveDate: string }

export interface Me {
  employeeId: string;
  name: string;
  jobTitle: string | null;
  unitName: string | null;
  gradeCode: string | null;
  gradeName: string | null;
  managerName: string | null;
  weeklyHours: number | null;
  hireDate: string;
  /** Someone reports to them in Hierarchies: they get Validation. */
  manager: boolean;
  teamSize: number;
  career: CareerEvent[];
}

export interface MyLeave { balance: BalanceDetail; types: LeaveType[] }
export interface MyLeaveRequest { typeId: string; startDate: string; endDate: string; reason?: string | null }
export interface MyPayslip { runId: string; payslipId: string; period: string; gross: number; netPay: number; validatedAt: string }

export interface TeamMember { employeeId: string; name: string; jobTitle: string | null; unitName: string | null; hasAccount: boolean }
export type TeamStatus = TimesheetStatus | 'MISSING';
export interface TeamRow {
  employeeId: string;
  name: string;
  timesheetId: string | null;
  status: TeamStatus;
  hours: number;
  overtime25: number;
  overtime50: number;
  overtime100: number;
  expectedHours: number | null;
  submittedAt: string | null;
  /** Hours typed on leave days: not in hours or overtime. */
  notCountedHours: number;
}
export interface TeamWeek { weekStart: string; rows: TeamRow[] }
export interface TeamLeave { pending: LeaveRequest[]; calendar: LeaveCalendar }
export interface TeamAbsence { employeeId: string; typeId: string; startDate: string; endDate: string; reason?: string | null; overrideReason?: string | null }

export interface MonthRow {
  employeeId: string;
  name: string;
  managerName: string | null;
  weeksValidated: number;
  weeksSubmitted: number;
  weeksOpen: number;
  weeksMissing: number;
  overtime25: number;
  overtime50: number;
  overtime100: number;
  /** Overtime in weeks not validated: not paid. */
  pendingOvertime: number;
  yearOvertime: number;
  overLimit: boolean;
}
export interface TimeMonth {
  period: string;
  confirmed: boolean;
  confirmedByName: string | null;
  confirmedAt: string | null;
  payrollValidated: boolean;
  /** Null while the annual limit is not confirmed from an official text. */
  annualLimit: number | null;
  rows: MonthRow[];
}

export type AccountStatus = 'NONE' | 'INVITED' | 'ACTIVE';
export interface EmployeeAccount {
  employeeId: string;
  name: string;
  email: string | null;
  status: AccountStatus;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  invitationId: string | null;
  invitationEmail: string | null;
  jobRole: string | null;
}

@Injectable({ providedIn: 'root' })
export class HrTimeApi extends BaseApiService {
  // Pointage
  me(): Observable<Me> { return this.get('/self'); }
  myWeek(date: string): Observable<Timesheet> { return this.get(`/self/timesheets/${date}`); }
  saveMyWeek(date: string, days: DayEntry[]): Observable<Timesheet> { return this.put(`/self/timesheets/${date}`, { days }); }
  submitMyWeek(date: string): Observable<Timesheet> { return this.post(`/self/timesheets/${date}/submit`, {}); }
  myLeave(): Observable<MyLeave> { return this.get('/self/leave'); }
  previewMyLeave(body: MyLeaveRequest): Observable<LeavePreview> { return this.post('/self/leave-requests/preview', body); }
  requestLeave(body: MyLeaveRequest): Observable<LeaveRequest> { return this.post('/self/leave-requests', body); }
  cancelMyLeave(id: string): Observable<LeaveRequest> { return this.post(`/self/leave-requests/${id}/cancel`, {}); }
  myPayslips(): Observable<MyPayslip[]> { return this.get('/self/payslips'); }
  myPayslipPdf(id: string): Observable<Blob> { return this.getBlob(`/self/payslips/${id}/pdf`); }

  // Validation
  team(): Observable<TeamMember[]> { return this.get('/team'); }
  teamWeek(week: string): Observable<TeamWeek> { return this.get('/team/timesheets', { week }); }
  timesheet(id: string): Observable<Timesheet> { return this.get(`/timesheets/${id}`); }
  validate(id: string): Observable<Timesheet> { return this.post(`/timesheets/${id}/validate`, {}); }
  sendBack(id: string, note: string): Observable<Timesheet> { return this.post(`/timesheets/${id}/send-back`, { note }); }
  teamLeave(period: string): Observable<TeamLeave> { return this.get('/team/leave', { period }); }
  approveLeave(id: string, body: { note?: string | null; overrideReason?: string | null } = {}): Observable<LeaveRequest> {
    return this.post(`/team/leave-requests/${id}/approve`, body);
  }
  refuseLeave(id: string, note?: string | null): Observable<LeaveRequest> { return this.post(`/team/leave-requests/${id}/refuse`, { note }); }
  recordAbsence(body: TeamAbsence): Observable<LeaveRequest> { return this.post('/team/absences', body); }

  // HR
  month(period: string): Observable<TimeMonth> { return this.get(`/hr/time/${period}`); }
  employeeWeek(employeeId: string, date: string): Observable<Timesheet> { return this.get(`/hr/time/employees/${employeeId}/weeks/${date}`); }
  confirm(period: string): Observable<TimeMonth> { return this.post(`/hr/time/${period}/confirm`, {}); }
  reopen(period: string): Observable<TimeMonth> { return this.post(`/hr/time/${period}/reopen`, {}); }
  accounts(): Observable<EmployeeAccount[]> { return this.get('/hr/accounts'); }
  invite(employeeId: string, body: { email?: string | null; language?: string | null }): Observable<EmployeeAccount> {
    return this.post(`/employees/${employeeId}/invite`, body);
  }
  link(employeeId: string, userId: string | null): Observable<EmployeeAccount> { return this.put(`/employees/${employeeId}/account`, { userId }); }
}
