import { CustodyHolder, EndReason, Family, Marriage, Qualification, QualificationCategory, QualificationRequest, Relationship, Relative, RelativeRequest, WorkStatus } from '../../services/domains/employee-record.service';

// Pure helpers of the profile's Family and Qualifications tabs, kept apart so they are tested without Angular.

export interface MarriageForm { startedOn: string; endedOn: string; endReason: EndReason | null }

export interface RelativeForm {
  id?: string;
  relationship: Relationship;
  name: string;
  cin: string;
  birthDate: string;
  note: string;
  atCharge: boolean;
  marriages: MarriageForm[];
  workStatus: WorkStatus | null;
  socialCover: boolean | null;
  otherParentId: string | null;
  disabled: boolean;
  disabilityApprovedOn: string;
  custodyHolder: CustodyHolder | null;
  custodyDecidedOn: string;
  custodyFinal: boolean;
}

export const isChild = (r: Relationship): boolean => r === 'CHILD' || r === 'ADOPTED_CHILD';
export const newMarriage = (): MarriageForm => ({ startedOn: '', endedOn: '', endReason: null });

/** A new relative: a spouse first, then children, whose other parent is the current spouse. */
export function blankRelative(relatives: Relative[]): RelativeForm {
  const spouse = relatives.find(r => r.currentSpouse);
  return {
    relationship: relatives.some(r => r.relationship === 'SPOUSE') ? 'CHILD' : 'SPOUSE', name: '', cin: '', birthDate: '', note: '', atCharge: true,
    marriages: [newMarriage()], workStatus: null, socialCover: null, otherParentId: spouse?.id ?? null, disabled: false,
    disabilityApprovedOn: '', custodyHolder: null, custodyDecidedOn: '', custodyFinal: false,
  };
}

export function relativeForm(r: Relative): RelativeForm {
  return {
    id: r.id, relationship: r.relationship, name: r.name, cin: r.cin ?? '', birthDate: r.birthDate ?? '', note: r.note ?? '', atCharge: r.atCharge,
    marriages: r.marriages?.length ? r.marriages.map(m => ({ startedOn: m.startedOn, endedOn: m.endedOn ?? '', endReason: m.endReason ?? null })) : [newMarriage()],
    workStatus: r.workStatus ?? null, socialCover: r.socialCover ?? null, otherParentId: r.otherParentId ?? null, disabled: r.disabled,
    disabilityApprovedOn: r.disabilityApprovedOn ?? '', custodyHolder: r.custodyHolder ?? null, custodyDecidedOn: r.custodyDecidedOn ?? '',
    custodyFinal: r.custodyFinal,
  };
}

/** The first thing to correct (an nx.fm.err.* key), or null when it can be saved. */
export function relativeProblem(f: RelativeForm, today: string): string | null {
  const later = (d: string) => !!d && d > today;
  if (!f.name.trim()) return 'name';
  if (later(f.birthDate)) return 'future';
  if (f.relationship === 'SPOUSE') {
    if (!f.marriages.length || f.marriages.some(m => !m.startedOn)) return 'marriageDate';
    if (f.marriages.some(m => !!m.endedOn !== !!m.endReason)) return 'marriageEnd';
    if (f.marriages.some(m => m.endedOn && m.endedOn < m.startedOn)) return 'marriageOrder';
    if (f.marriages.some(m => later(m.startedOn) || later(m.endedOn))) return 'future';
    const sorted = [...f.marriages].sort((a, b) => a.startedOn.localeCompare(b.startedOn));
    if (sorted.some((m, i) => i > 0 && (!sorted[i - 1].endedOn || sorted[i - 1].endedOn > m.startedOn))) return 'marriageOverlap';
  }
  if (isChild(f.relationship)) {
    if (!f.birthDate) return 'birthDate';
    if (f.disabled && later(f.disabilityApprovedOn)) return 'future';
    if (f.custodyHolder && !f.custodyDecidedOn) return 'custodyDate';
    if (f.custodyHolder && later(f.custodyDecidedOn)) return 'future';
  }
  return null;
}

/** What is sent: only what belongs to the relationship chosen. */
export function relativeRequest(f: RelativeForm): RelativeRequest {
  const t = (s: string) => s.trim() || null;
  const spouse = f.relationship === 'SPOUSE';
  const child = isChild(f.relationship);
  const custody = child ? f.custodyHolder : null;
  return {
    relationship: f.relationship, name: f.name.trim(), cin: t(f.cin), birthDate: f.birthDate || null, note: t(f.note),
    atCharge: (spouse || child) && f.atCharge,
    marriages: spouse ? f.marriages.map(m => ({ startedOn: m.startedOn, endedOn: m.endedOn || null, endReason: m.endReason })) : [],
    workStatus: spouse ? f.workStatus : null, socialCover: spouse ? f.socialCover : null,
    otherParentId: child ? f.otherParentId : null, disabled: child && f.disabled,
    disabilityApprovedOn: child && f.disabled ? f.disabilityApprovedOn || null : null,
    custodyHolder: custody, custodyDecidedOn: custody ? f.custodyDecidedOn || null : null, custodyFinal: !!custody && f.custodyFinal,
  };
}

/** The latest marriage: the API gives them in date order. */
export function lastMarriage(r: Relative | undefined): Marriage | null { return r?.marriages?.[r.marriages.length - 1] ?? null; }

/** Custody is asked for a child whose parents divorced (or once a decision is recorded). */
export function asksCustody(f: RelativeForm, relatives: Relative[]): boolean {
  if (!isChild(f.relationship)) return false;
  return !!f.custodyHolder || lastMarriage(relatives.find(r => r.id === f.otherParentId))?.endReason === 'DIVORCE';
}

export interface FamilyBranch { spouse: Relative; children: Relative[] }
export interface FamilyTree { branches: FamilyBranch[]; children: Relative[] }

/** Each spouse with the children they share with the employee; the children without a recorded other parent apart. */
export function familyTree(family: Family): FamilyTree {
  const children = family.relatives.filter(r => isChild(r.relationship));
  const spouses = family.relatives.filter(r => r.relationship === 'SPOUSE')
    .sort((a, b) => (a.marriages?.[0]?.startedOn ?? '').localeCompare(b.marriages?.[0]?.startedOn ?? ''));
  const ids = new Set(spouses.map(s => s.id));
  return {
    branches: spouses.map(spouse => ({ spouse, children: children.filter(c => c.otherParentId === spouse.id) })),
    children: children.filter(c => !c.otherParentId || !ids.has(c.otherParentId)),
  };
}

/** The sentence about a child's family allowance: an nx.fm.al.* key. */
export function allowanceKey(r: Relative): string | null {
  const a = r.allowance;
  if (!a) return null;
  if (a.status === 'HELD') return a.heldAmount === null || a.heldAmount === undefined ? 'held' : 'heldAmount';
  if (a.status === 'STOPPED') return 'stopped';
  if (a.status === 'TO_CONFIRM') return 'toConfirm';
  return a.forLife ? 'forLife' : a.endsOn ? 'until' : 'eligible';
}

// ── Qualifications ──

export interface QualificationForm {
  id?: string;
  title: string; school: string; level: string; specialty: string; obtainedOn: string; obtainedYear: number | null;
  mention: string; comment: string; category: QualificationCategory; documentId: string | null;
}

export function qualificationForm(q?: Qualification): QualificationForm {
  return {
    id: q?.id, title: q?.title ?? '', school: q?.school ?? '', level: q?.level ?? '', specialty: q?.specialty ?? '',
    obtainedOn: q?.obtainedOn ?? '', obtainedYear: q?.obtainedYear ?? null, mention: q?.mention ?? '', comment: q?.comment ?? '',
    category: q?.category ?? 'PERSONAL', documentId: q?.documentId ?? null,
  };
}

const yearOf = (f: QualificationForm): number | null => f.obtainedYear === null || `${f.obtainedYear}` === '' ? null : Number(f.obtainedYear);

export function qualificationProblem(f: QualificationForm, today: string): string | null {
  if (!f.title.trim()) return 'title';
  if (f.obtainedOn) return f.obtainedOn > today ? 'future' : null;
  const y = yearOf(f);
  if (y !== null && (!Number.isInteger(y) || y < 1900)) return 'year';
  return y !== null && y > Number(today.slice(0, 4)) ? 'future' : null;
}

export function qualificationRequest(f: QualificationForm): QualificationRequest {
  const t = (s: string) => s.trim() || null;
  return {
    title: f.title.trim(), school: t(f.school), level: t(f.level), specialty: t(f.specialty), obtainedOn: f.obtainedOn || null,
    obtainedYear: f.obtainedOn ? Number(f.obtainedOn.slice(0, 4)) : yearOf(f), mention: t(f.mention), comment: t(f.comment),
    category: f.category, documentId: f.documentId,
  };
}
