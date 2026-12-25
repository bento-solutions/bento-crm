import { Injectable } from '@angular/core';
import { Observable, catchError, timeout } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/**
 * HR plan step 6 (bento-api V69): recruitment. Openings (the post to fill: department, hiring manager, grade and its
 * bracket, profile sought, hours, planned salary and its cost), the candidates on each, and Hire, which creates the
 * employee. HR sees and manages everything; a hiring manager signed in with their own account sees only the openings
 * they follow, and can add notes and move candidates.
 */

export type OpeningStatus = 'DRAFT' | 'OPEN' | 'ON_HOLD' | 'FILLED' | 'CLOSED';
export type Stage = 'RECEIVED' | 'SCREENING' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED';
export type TimeBasis = 'FULL_TIME' | 'PART_TIME';
export type Schedule = 'DAY' | 'SHIFT' | 'NIGHT';
export type WorkMode = 'ONSITE' | 'REMOTE' | 'HYBRID';

export const OPENING_STATUSES: OpeningStatus[] = ['DRAFT', 'OPEN', 'ON_HOLD', 'FILLED', 'CLOSED'];
/** In pipeline order; HIRED is reached only through Hire. */
export const STAGES: Stage[] = ['RECEIVED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];
export const SCHEDULES: Schedule[] = ['DAY', 'SHIFT', 'NIGHT'];
export const CONTRACT_TYPES = ['CDI', 'CDD', 'ANAPEC', 'INTERN', 'OTHER'] as const;

export interface Bracket { id: string; effectiveFrom: string; min: number; mid: number; max: number }

export interface OpeningCost {
  netPay: number;
  employerContributions: number;
  monthlyCost: number;
  annualCost: number;
  /** Rates still to verify: the cost is indicative. */
  missing: string[];
}

export interface Opening {
  id: string;
  title: string;
  orgUnitId: string | null;
  orgUnitName: string | null;
  orgUnitPath: string[];
  hiringManagerId: string | null;
  hiringManagerName: string | null;
  /** The department's manager in Hierarchies: the hired employee's manager. */
  unitManagerId: string | null;
  unitManagerName: string | null;
  gradeId: string | null;
  gradeCode: string | null;
  gradeName: string | null;
  bracket: Bracket | null;
  bracketStatus: 'INSIDE' | 'BELOW' | 'ABOVE' | 'NO_BRACKET' | null;
  contractType: string;
  positions: number;
  hired: number;
  education: string | null;
  experience: string | null;
  skills: string | null;
  languages: string | null;
  description: string | null;
  descriptionFileId: string | null;
  descriptionFileName: string | null;
  weeklyHours: number | null;
  timeBasis: TimeBasis;
  schedule: Schedule;
  workMode: WorkMode | null;
  remoteDays: number | null;
  status: OpeningStatus;
  openedOn: string | null;
  targetStart: string | null;
  plannedSalary: number | null;
  simulationId: string | null;
  simulationName: string | null;
  /** Only on a single opening. */
  cost: OpeningCost | null;
  closedOn: string | null;
  counts: Record<Stage, number>;
  canEdit: boolean;
  createdAt: string;
  /** V75: the public application form's address, while it takes applications. */
  applicationUrl?: string | null;
  /** Applications received through it that nobody has moved yet. */
  toReview?: number;
}

export interface Experience { title: string | null; company: string | null; start: string | null; end: string | null; description: string | null }
export interface Education { degree: string | null; school: string | null; year: string | null }

/** What a CV says (V75): typed, or read from the PDF and confirmed. */
export interface CandidateProfile {
  city: string | null;
  currentTitle: string | null;
  experience: Experience[];
  education: Education[];
  languages: string[];
  skills: string[];
}

/** READ; NOT_SET_UP: no AI on the server; OVER_BUDGET; NOT_READABLE: not a PDF, or a scan; FAILED. Nothing is saved by reading. */
export type CvStatus = 'READ' | 'NOT_SET_UP' | 'OVER_BUDGET' | 'NOT_READABLE' | 'FAILED';

export interface CvReading {
  status: CvStatus;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  profile?: Partial<CandidateProfile> | null;
}

export type QuestionKind = 'TEXT' | 'LONG_TEXT' | 'YES_NO' | 'NUMBER' | 'DATE' | 'CHOICE';
export const QUESTION_KINDS: QuestionKind[] = ['TEXT', 'LONG_TEXT', 'YES_NO', 'NUMBER', 'DATE', 'CHOICE'];
export type ProofKind = 'CIN' | 'RIB' | 'DIPLOMA' | 'CERTIFICATE' | 'OTHER';
export const PROOF_KINDS: ProofKind[] = ['CIN', 'RIB', 'DIPLOMA', 'CERTIFICATE', 'OTHER'];

export interface ApplicationQuestion { id?: string | null; label: string; kind: QuestionKind; options: string[]; required: boolean }
export interface ProofDocument { id?: string | null; label: string; kind: ProofKind; required: boolean }

/** closed: HR closed the link by hand. */
export interface ApplicationForm { url?: string | null; closed: boolean; questions: ApplicationQuestion[]; documents: ProofDocument[] }

/** The notice accepted before applying. custom: the languages the organization wrote its own text in. */
export interface ConsentTexts { en: string; fr: string; ar: string; custom: string[] }

export interface CandidateAnswer { label: string; kind: QuestionKind; answer: string }
export interface CandidateDocument {
  id: string;
  label: string;
  kind: ProofKind;
  fileName?: string | null;
  size?: number | null;
  checkedAt?: string | null;
  checkedBy?: string | null;
}

export interface OpeningRequest {
  title: string;
  orgUnitId: string | null;
  hiringManagerId: string | null;
  gradeId: string | null;
  contractType: string;
  positions: number;
  education: string | null;
  experience: string | null;
  skills: string | null;
  languages: string | null;
  description: string | null;
  weeklyHours: number | null;
  timeBasis: TimeBasis;
  schedule: Schedule;
  workMode: WorkMode | null;
  remoteDays: number | null;
  openedOn: string | null;
  targetStart: string | null;
  plannedSalary: number | null;
  simulationId: string | null;
}

export interface CandidateEvent {
  id: string;
  kind: 'NOTE' | 'STAGE';
  fromStage: Stage | null;
  toStage: Stage | null;
  note: string | null;
  byName: string | null;
  at: string;
}

export interface Candidate {
  id: string;
  openingId: string;
  openingTitle: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  cvFileId: string | null;
  cvFileName: string | null;
  cvSize: number | null;
  stage: Stage;
  stageChangedAt: string;
  expectedSalary: number | null;
  offeredSalary: number | null;
  interviewAt: string | null;
  rejectionReason: string | null;
  employeeId: string | null;
  hiredAt: string | null;
  notes: number;
  createdAt: string;
  profile?: CandidateProfile | null;
  /** Sent through the public form, and when the notice was accepted. */
  appliedAt?: string | null;
  consentAt?: string | null;
  toReview?: boolean;
  /** Someone with the same email is already on this opening. */
  duplicate?: boolean;
  documentCount?: number;
  documentsChecked?: number;
  /** Only on a single candidate; the documents only for HR. */
  answers?: CandidateAnswer[];
  documents?: CandidateDocument[];
  /** Only on a single candidate: notes and stage changes, newest first. */
  events: CandidateEvent[];
}

export interface CandidateRequest {
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  expectedSalary: number | null;
  offeredSalary: number | null;
  interviewAt: string | null;
  /** Left out: kept as it is. */
  profile?: CandidateProfile;
}

/** HR step 7 (V71), loi 09-08: a candidate not hired whose last activity is older than the retention period. */
export interface RetentionCandidate {
  id: string;
  name: string;
  openingTitle: string;
  stage: Stage;
  deleted: boolean;
  hasCv: boolean;
  lastActivity: string;
}

/** months: the organization's period (absent while none is set: nothing is purged). status: A_VERIFIER, ORGANIZATION... */
export interface Retention {
  months?: number | null;
  status?: string | null;
  sourceRef?: string | null;
  sourceUrl?: string | null;
  cutoff?: string | null;
  purged: number;
  due: RetentionCandidate[];
}

export interface PurgeResult { purged: number; files: number; retention: Retention }

export interface HireRequest {
  hireDate: string;
  cin: string | null;
  salary: number | null;
  bracketReason: string | null;
  invite: boolean;
  language: string;
}

export interface HireResult {
  candidate: Candidate;
  employeeId: string;
  employeeName: string;
  openingStatus: OpeningStatus;
  invited: boolean;
  inviteError: string | null;
}

export interface RecruitmentOverview {
  openOpenings: number;
  activeCandidates: number;
  interviews: number;
  offers: number;
  hiredThisYear: number;
  /** HR sees every opening; otherwise the reader is a hiring manager. */
  hr: boolean;
  canWrite: boolean;
}

function upload(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}

@Injectable({ providedIn: 'root' })
export class RecruitmentApi extends BaseApiService {
  overview(): Observable<RecruitmentOverview> { return this.get('/recruitment'); }

  openings(status?: OpeningStatus | null): Observable<Opening[]> { return this.get('/recruitment/openings', status ? { status } : undefined); }
  opening(id: string): Observable<Opening> { return this.get(`/recruitment/openings/${id}`); }
  createOpening(r: OpeningRequest): Observable<Opening> { return this.post('/recruitment/openings', r); }
  updateOpening(id: string, r: OpeningRequest): Observable<Opening> { return this.put(`/recruitment/openings/${id}`, r); }
  setStatus(id: string, status: OpeningStatus): Observable<Opening> { return this.put(`/recruitment/openings/${id}/status`, { status }); }
  deleteOpening(id: string): Observable<void> { return this.delete(`/recruitment/openings/${id}`); }
  uploadDescription(id: string, file: File): Observable<Opening> { return this.post(`/recruitment/openings/${id}/description-file`, upload(file)); }
  deleteDescription(id: string): Observable<Opening> { return this.delete(`/recruitment/openings/${id}/description-file`); }
  descriptionFile(id: string): Observable<Blob> { return this.getBlob(`/recruitment/openings/${id}/description-file?download=true`); }

  candidates(openingId: string): Observable<Candidate[]> { return this.get(`/recruitment/openings/${openingId}/candidates`); }
  candidate(id: string): Observable<Candidate> { return this.get(`/recruitment/candidates/${id}`); }
  addCandidate(openingId: string, r: CandidateRequest): Observable<Candidate> { return this.post(`/recruitment/openings/${openingId}/candidates`, r); }
  updateCandidate(id: string, r: CandidateRequest): Observable<Candidate> { return this.put(`/recruitment/candidates/${id}`, r); }
  deleteCandidate(id: string): Observable<void> { return this.delete(`/recruitment/candidates/${id}`); }

  retention(): Observable<Retention> { return this.get('/recruitment/retention'); }
  purge(): Observable<PurgeResult> { return this.post('/recruitment/retention/purge', {}); }
  setStage(id: string, stage: Stage, reason?: string | null): Observable<Candidate> {
    return this.put(`/recruitment/candidates/${id}/stage`, { stage, reason: reason ?? null });
  }
  addNote(id: string, note: string): Observable<Candidate> { return this.post(`/recruitment/candidates/${id}/notes`, { note }); }
  uploadCv(id: string, file: File): Observable<Candidate> { return this.post(`/recruitment/candidates/${id}/cv`, upload(file)); }
  cv(id: string): Observable<Blob> { return this.getBlob(`/recruitment/candidates/${id}/cv?download=true`); }

  /** Proposes what the PDF says; nothing is stored. */
  readCv(file: File): Observable<CvReading> { return this.slowPost('/recruitment/cv/read', upload(file)); }
  readAttachedCv(candidateId: string): Observable<CvReading> { return this.slowPost(`/recruitment/candidates/${candidateId}/cv/read`, {}); }

  applicationForm(openingId: string): Observable<ApplicationForm> { return this.get(`/recruitment/openings/${openingId}/application`); }
  saveApplicationForm(openingId: string, questions: ApplicationQuestion[], documents: ProofDocument[]): Observable<ApplicationForm> {
    return this.put(`/recruitment/openings/${openingId}/application`, { questions, documents });
  }
  newApplicationLink(openingId: string): Observable<ApplicationForm> { return this.post(`/recruitment/openings/${openingId}/application/link`, {}); }
  closeApplicationLink(openingId: string): Observable<ApplicationForm> { return this.delete(`/recruitment/openings/${openingId}/application/link`); }
  consent(): Observable<ConsentTexts> { return this.get('/recruitment/consent'); }
  saveConsent(texts: Pick<ConsentTexts, 'en' | 'fr' | 'ar'>): Observable<ConsentTexts> { return this.put('/recruitment/consent', texts); }

  document(candidateId: string, documentId: string): Observable<Blob> {
    return this.getBlob(`/recruitment/candidates/${candidateId}/documents/${documentId}?download=true`);
  }
  checkDocument(candidateId: string, documentId: string, checked: boolean): Observable<Candidate> {
    return this.put(`/recruitment/candidates/${candidateId}/documents/${documentId}/checked`, { checked });
  }

  /** Reading a CV can outlast the usual timeout; never retried. */
  private slowPost<T>(endpoint: string, body: unknown): Observable<T> {
    return this.http.post<T>(this.buildUrl(endpoint), body).pipe(timeout(120_000), catchError(e => this.handleError(e)));
  }

  hire(id: string, r: HireRequest): Observable<HireResult> { return this.post(`/recruitment/candidates/${id}/hire`, r); }
}
