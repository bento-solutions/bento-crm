import { Candidate, Opening, OpeningRequest, OpeningStatus, Stage, STAGES } from '../../services/domains/recruitment.service';

/** Recruitment (HR plan step 6): the pure rules of the screen, tested on their own. */

/** The board's columns: the pipeline, then the rejected. HIRED shows only once someone is hired. */
export const BOARD_STAGES: Stage[] = STAGES;

/** The stages a candidate can be moved to by hand (HIRED only through Hire). */
export const MOVABLE_STAGES: Stage[] = ['RECEIVED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED'];

export function stageTone(s: Stage): string {
  switch (s) {
    case 'HIRED': return 'pos';
    case 'OFFER': return 'axis';
    case 'INTERVIEW': return 'white';
    case 'REJECTED': return 'neg';
    default: return 'neutral';
  }
}

export function openingTone(s: OpeningStatus): string {
  switch (s) {
    case 'OPEN': return 'pos';
    case 'ON_HOLD': return 'axis';
    case 'FILLED': return 'white';
    case 'CLOSED': return 'neg';
    default: return 'neutral';
  }
}

/** The next step forward in the pipeline, or null (offer: the next step is Hire). */
export function nextStage(s: Stage): Stage | null {
  const order: Stage[] = ['RECEIVED', 'SCREENING', 'INTERVIEW', 'OFFER'];
  const i = order.indexOf(s);
  return i < 0 || i === order.length - 1 ? null : order[i + 1];
}

export function isActive(s: Stage): boolean {
  return s === 'RECEIVED' || s === 'SCREENING' || s === 'INTERVIEW' || s === 'OFFER';
}

/** Candidates by stage, each column newest move first. */
export function byStage(candidates: Candidate[]): Record<Stage, Candidate[]> {
  const out = Object.fromEntries(STAGES.map(s => [s, [] as Candidate[]])) as Record<Stage, Candidate[]>;
  for (const c of candidates) (out[c.stage] ?? out.RECEIVED).push(c);
  for (const s of STAGES) out[s].sort((a, b) => b.stageChangedAt.localeCompare(a.stageChangedAt));
  return out;
}

/** The salary Hire proposes: the offer, then the opening's planned salary. */
export function hireSalary(c: Candidate, o: Opening): number | null {
  return c.offeredSalary ?? o.plannedSalary ?? null;
}

/** Where a salary sits against the grade's bracket. */
export function bracketStatus(salary: number | null | undefined, o: { bracket: { min: number; max: number } | null | undefined }): 'INSIDE' | 'BELOW' | 'ABOVE' | 'NO_BRACKET' {
  const b = o.bracket;
  if (!b || salary == null || !Number.isFinite(Number(salary))) return 'NO_BRACKET';
  if (Number(salary) < Number(b.min)) return 'BELOW';
  if (Number(salary) > Number(b.max)) return 'ABOVE';
  return 'INSIDE';
}

/** Whether Hire can start: an open opening with a free position, and a candidate still in the pipeline. */
export function canHire(c: Candidate, o: Opening): boolean {
  return o.canEdit && o.status === 'OPEN' && o.hired < o.positions && isActive(c.stage);
}

/** What the form edits, from an opening (or empty for a new one). */
export function openingForm(o?: Opening | null): OpeningRequest {
  return {
    title: o?.title ?? '',
    orgUnitId: o?.orgUnitId ?? null,
    hiringManagerId: o?.hiringManagerId ?? null,
    gradeId: o?.gradeId ?? null,
    contractType: o?.contractType ?? 'CDI',
    positions: o?.positions ?? 1,
    education: o?.education ?? null,
    experience: o?.experience ?? null,
    skills: o?.skills ?? null,
    languages: o?.languages ?? null,
    description: o?.description ?? null,
    weeklyHours: o?.weeklyHours ?? 44,
    timeBasis: o?.timeBasis ?? 'FULL_TIME',
    schedule: o?.schedule ?? 'DAY',
    workMode: o?.workMode ?? 'ONSITE',
    remoteDays: o?.remoteDays ?? null,
    openedOn: o?.openedOn ?? null,
    targetStart: o?.targetStart ?? null,
    plannedSalary: o?.plannedSalary ?? null,
    simulationId: o?.simulationId ?? null,
  };
}

/** The form's problems, as translation keys (empty: it can be saved). */
export function openingProblems(f: OpeningRequest): string[] {
  const out: string[] = [];
  if (!f.title?.trim()) out.push('nx.rc.err.title');
  if (!Number.isInteger(Number(f.positions)) || Number(f.positions) < 1 || Number(f.positions) > 500) out.push('nx.rc.err.positions');
  if (f.weeklyHours != null && (Number(f.weeklyHours) <= 0 || Number(f.weeklyHours) > 80)) out.push('nx.rc.err.hours');
  if (f.workMode === 'HYBRID' && (f.remoteDays == null || f.remoteDays < 1 || f.remoteDays > 6)) out.push('nx.rc.err.remoteDays');
  if (f.openedOn && f.targetStart && f.targetStart < f.openedOn) out.push('nx.rc.err.dates');
  if (f.plannedSalary != null && Number(f.plannedSalary) < 0) out.push('nx.rc.err.salary');
  return out;
}

/** The request as sent: trimmed text, no remote days unless hybrid. */
export function cleanOpening(f: OpeningRequest): OpeningRequest {
  const t = (s: string | null) => (s == null || !s.trim() ? null : s.trim());
  return {
    ...f, title: f.title.trim(), education: t(f.education), experience: t(f.experience), skills: t(f.skills), languages: t(f.languages),
    description: t(f.description), remoteDays: f.workMode === 'HYBRID' ? f.remoteDays : null,
    positions: Number(f.positions) || 1,
  };
}

export function fullName(c: Pick<Candidate, 'firstName' | 'lastName'>): string {
  return `${c.firstName} ${c.lastName}`.trim();
}
