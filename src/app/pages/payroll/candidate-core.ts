import { Candidate, CandidateProfile, CandidateRequest, CvReading, Education, Experience } from '../../services/domains/recruitment.service';

/** The candidate form (V75): the pure rules of reading a CV into it, tested on their own. */

export interface CandidateForm {
  id: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  source: string;
  expectedSalary: number | null;
  offeredSalary: number | null;
  interviewLocal: string;
  city: string;
  currentTitle: string;
  experience: Experience[];
  education: Education[];
  /** One per line. */
  languages: string;
  skills: string;
}

/** The single-line fields a CV can fill. */
export const CV_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'city', 'currentTitle'] as const;
export type CvField = (typeof CV_FIELDS)[number];
export const CV_LISTS = ['experience', 'education', 'languages', 'skills'] as const;
export type CvList = (typeof CV_LISTS)[number];

/** read: filled from the CV. differs: already had something else, kept, with what the CV says offered next to it. */
export interface CvMerge { form: CandidateForm; read: (CvField | CvList)[]; differs: Partial<Record<CvField, string>>; listsDiffer: CvList[] }

/** An ISO instant as the value of a datetime-local field (local time), and back. */
export function toLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocal(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

export function candidateForm(c?: Candidate | null): CandidateForm {
  const p = c?.profile;
  return {
    id: c?.id ?? null, firstName: c?.firstName ?? '', lastName: c?.lastName ?? '', email: c?.email ?? '', phone: c?.phone ?? '',
    source: c?.source ?? '', expectedSalary: c?.expectedSalary ?? null, offeredSalary: c?.offeredSalary ?? null,
    interviewLocal: toLocal(c?.interviewAt), city: p?.city ?? '', currentTitle: p?.currentTitle ?? '',
    experience: (p?.experience ?? []).map(x => ({ ...x })), education: (p?.education ?? []).map(x => ({ ...x })),
    languages: (p?.languages ?? []).join('\n'), skills: (p?.skills ?? []).join('\n'),
  };
}

function valueOf(r: CvReading, f: CvField): string {
  const v = f === 'city' || f === 'currentTitle' ? r.profile?.[f] : r[f];
  return (v ?? '').trim();
}

function same(a: string, b: string): boolean {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;
}

/** The list as the form holds it, empty when the CV says nothing. */
function listOf(r: CvReading, l: CvList): string | Experience[] | Education[] {
  switch (l) {
    case 'experience': return (r.profile?.experience ?? []).map(x => ({ ...x }));
    case 'education': return (r.profile?.education ?? []).map(x => ({ ...x }));
    default: return (r.profile?.[l] ?? []).join('\n');
  }
}

/** Puts what the CV says in the empty fields. What someone typed is never replaced: the difference is offered instead. */
export function mergeCv(form: CandidateForm, r: CvReading): CvMerge {
  const out: CvMerge = { form: { ...form }, read: [], differs: {}, listsDiffer: [] };
  for (const f of CV_FIELDS) {
    const v = valueOf(r, f);
    if (!v) continue;
    if (!form[f].trim()) { out.form[f] = v; out.read.push(f); }
    else if (!same(form[f], v)) out.differs[f] = v;
  }
  for (const l of CV_LISTS) {
    const v = listOf(r, l);
    if (!v.length) continue;
    if (!form[l].length) { out.form = { ...out.form, [l]: v }; out.read.push(l); }
    else if (JSON.stringify(v) !== JSON.stringify(form[l])) out.listsDiffer.push(l);
  }
  return out;
}

/** Takes the CV's version of one list. */
export function takeList(form: CandidateForm, r: CvReading, l: CvList): CandidateForm {
  return { ...form, [l]: listOf(r, l) };
}

export function lines(text: string): string[] {
  return [...new Set(text.split('\n').map(x => x.trim()).filter(Boolean))];
}

export function candidateProfile(f: CandidateForm): CandidateProfile {
  const t = (s: string | null) => s?.trim() || null;
  return {
    city: t(f.city), currentTitle: t(f.currentTitle),
    experience: f.experience.map(x => ({ title: t(x.title), company: t(x.company), start: t(x.start), end: t(x.end), description: t(x.description) }))
      .filter(x => x.title || x.company || x.description),
    education: f.education.map(x => ({ degree: t(x.degree), school: t(x.school), year: t(x.year) })).filter(x => x.degree || x.school),
    languages: lines(f.languages), skills: lines(f.skills),
  };
}

export function candidateRequest(f: CandidateForm): CandidateRequest {
  const t = (s: string) => s.trim() || null;
  return {
    firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: t(f.email), phone: t(f.phone), source: t(f.source),
    expectedSalary: f.expectedSalary ?? null, offeredSalary: f.offeredSalary ?? null, interviewAt: fromLocal(f.interviewLocal),
    profile: candidateProfile(f),
  };
}

export function isPdf(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}
