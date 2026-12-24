import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/**
 * HR plan step 5 (bento-api V68): the payroll declarations. CNSS (the monthly BDS file for DAMANCOM, from the
 * préétabli), IR (the monthly summary that goes with the payment) and the annual DTS (ex 9421, the Simpl-IR XML).
 * The company's identifiers are read from Settings → Invoice template; only the DGI commune is set here.
 */

export type DeclarationKind = 'CNSS_BDS' | 'IR_MONTHLY' | 'DTS_ANNUAL';
export type DeclarationStatus = 'TO_PREPARE' | 'FILED' | 'PAID';
export type PaymentMethod = 'ES' | 'CH' | 'SIR';

export interface Employer {
  name: string | null;
  address: string | null;
  activity: string | null;
  fiscalId: string | null;
  ice: string | null;
  rc: string | null;
  patente: string | null;
  cnss: string | null;
  cnssValid: boolean;
  phone: string | null;
  email: string | null;
  communeCode: string | null;
  communeName: string | null;
  /** legalName, address, fiscalId, cnss, communeCode: what is still to fill in. */
  missing: string[];
}

export interface DeclarationState {
  kind: DeclarationKind;
  period: string;
  status: DeclarationStatus;
  dueDate: string;
  overdue: boolean;
  payrollValidated: boolean;
  amount: number | null;
  filedOn: string | null;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  receiptNumber: string | null;
  principal: number | null;
  penalty: number | null;
  surcharge: number | null;
  note: string | null;
  fileGeneratedAt: string | null;
}

export interface DeclarationMonth { period: string; cnss: DeclarationState; ir: DeclarationState }
export interface DeclarationOverview { year: number; employer: Employer; months: DeclarationMonth[]; dts: DeclarationState }

export interface Preetabli { fileName: string | null; affiliate: string; transferId: string; insured: number; importedAt: string; affiliateMatches: boolean }

export type CnssProblem = 'NEEDS_SITUATION' | 'DAYS' | 'SITUATION_WITH_SALARY' | 'INSURED_NUMBER' | 'MISSING_ID';

export interface CnssLine {
  id: string | null;
  employeeId: string | null;
  entrant: boolean;
  insuredNumber: string | null;
  insuredValid: boolean;
  cin: string | null;
  name: string;
  children: number;
  afToPay: number;
  afToDeduct: number;
  afNet: number;
  days: number;
  salaryReal: number;
  salaryCapped: number;
  situation: string | null;
  onPayroll: boolean;
  problem: CnssProblem | null;
}

export interface CnssTotals { insured: number; entrants: number; days: number; salaryReal: number; salaryCapped: number; afNet: number; contributions: number | null }

export interface CnssDeclaration {
  state: DeclarationState;
  preetabli: Preetabli | null;
  prepared: boolean;
  editable: boolean;
  fileReady: boolean;
  fileName: string | null;
  ceiling: number | null;
  lines: CnssLine[];
  totals: CnssTotals;
  warnings: string[];
}

export interface IrRow { employeeId: string; name: string; paid: number; grossTaxable: number; netTaxable: number; ir: number }
export interface IrDeclaration {
  state: DeclarationState;
  employer: Employer;
  employees: number;
  paid: number;
  grossTaxable: number;
  netTaxable: number;
  ir: number;
  rows: IrRow[];
}

export interface DtsRow {
  employeeId: string;
  name: string;
  list: 'PERMANENT' | 'INTERN';
  cin: string | null;
  cnss: string | null;
  months: number;
  days: number;
  gross: number;
  exempt: number;
  grossTaxable: number;
  deductions: number;
  netTaxable: number;
  ir: number;
  maritalCode: string | null;
  rateCode: string | null;
  problems: string[];
}
export interface ExemptNature { lineCode: string; label: string; amount: number; natureCode: string | null }
export interface DtsPayment { month: number; amount: number; paidOn: string | null; method: string | null; receiptNumber: string | null }
export interface DtsDeclaration {
  state: DeclarationState;
  employer: Employer;
  headcount: number;
  rows: DtsRow[];
  exempts: ExemptNature[];
  payments: DtsPayment[];
  monthsNotValidated: string[];
  fileReady: boolean;
  fileName: string | null;
  warnings: string[];
}

export interface Commune { code: string; name: string }

export interface StatusRequest {
  status: DeclarationStatus;
  filedOn?: string | null;
  paidOn?: string | null;
  paymentMethod?: PaymentMethod | null;
  paymentReference?: string | null;
  receiptNumber?: string | null;
  principal?: number | null;
  penalty?: number | null;
  surcharge?: number | null;
  note?: string | null;
}

/** CNSS situations a line can carry (cahier e-BDS): SO left, DE deceased, AT work accident, CS unpaid leave, MS laid off, MP sickness. */
export const CNSS_SITUATIONS = ['SO', 'DE', 'AT', 'CS', 'MS', 'MP'] as const;

/** The DGI natures of exempt elements (Annexe 2 of the Simpl-IR EDI cahier V5.1): 1 to 25, there is no 10. */
export const EXEMPT_NATURES = Array.from({ length: 25 }, (_, i) => `NAT_ELEM_EXO_${i + 1}`).filter(c => c !== 'NAT_ELEM_EXO_10');

@Injectable({ providedIn: 'root' })
export class PayrollDeclarationsApi extends BaseApiService {
  overview(year: number): Observable<DeclarationOverview> { return this.get('/payroll-declarations', { year }); }
  employer(): Observable<Employer> { return this.get('/payroll-declarations/employer'); }
  saveCommune(communeCode: string | null): Observable<Employer> { return this.put('/payroll-declarations/employer/commune', { communeCode }); }
  communes(q: string): Observable<Commune[]> { return this.get('/payroll-declarations/communes', { q }); }

  cnss(period: string): Observable<CnssDeclaration> { return this.get(`/payroll-declarations/cnss/${period}`); }
  importPreetabli(period: string, file: File): Observable<CnssDeclaration> {
    const form = new FormData();
    form.append('file', file);
    return this.post(`/payroll-declarations/cnss/${period}/preetabli`, form);
  }
  prepareCnss(period: string): Observable<CnssDeclaration> { return this.post(`/payroll-declarations/cnss/${period}/prepare`, {}); }
  updateLine(lineId: string, days: number, situation: string | null): Observable<CnssDeclaration> {
    return this.put(`/payroll-declarations/cnss/lines/${lineId}`, { days, situation });
  }
  cnssFile(period: string): Observable<Blob> { return this.getBlob(`/payroll-declarations/cnss/${period}/file`); }

  ir(period: string): Observable<IrDeclaration> { return this.get(`/payroll-declarations/ir/${period}`); }
  irPdf(period: string): Observable<Blob> { return this.getBlob(`/payroll-declarations/ir/${period}/pdf`); }

  dts(year: number): Observable<DtsDeclaration> { return this.get(`/payroll-declarations/dts/${year}`); }
  dtsFile(year: number): Observable<Blob> { return this.getBlob(`/payroll-declarations/dts/${year}/file`); }
  setNature(lineCode: string, natureCode: string): Observable<void> {
    return this.put(`/payroll-declarations/exempt-natures/${encodeURIComponent(lineCode)}`, { natureCode });
  }

  setStatus(kind: 'cnss' | 'ir' | 'dts', period: string, body: StatusRequest): Observable<DeclarationState> {
    return this.put(`/payroll-declarations/${kind}/${period}/status`, body);
  }
}
