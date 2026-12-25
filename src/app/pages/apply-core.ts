import { JobApplication, PublicOpening } from '../services/domains/job-application.service';

/** The public application form: what is missing before it can be sent. The server checks all of it again. */

export interface ApplyForm { firstName: string; lastName: string; email: string; phone: string; city: string; consent: boolean; answers: Record<string, string> }

export const APPLY_TYPES = '.pdf,.docx,.png,.jpg,.jpeg,.webp';
const EXTENSION = /\.(pdf|docx|png|jpe?g|webp)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MB = 1024 * 1024;

export function emptyApplication(): ApplyForm {
  return { firstName: '', lastName: '', email: '', phone: '', city: '', consent: false, answers: {} };
}

export function documentPart(id: string | null | undefined): string { return `document-${id}`; }

/** Why a file cannot be sent, as a translation key, or null. */
export function fileProblem(file: Pick<File, 'name' | 'size'>, maxMb: number): string | null {
  if (!EXTENSION.test(file.name)) return 'nx.apply.err.type';
  if (file.size === 0) return 'nx.apply.err.empty';
  return file.size > maxMb * MB ? 'nx.apply.err.size' : null;
}

/** By field name ("answer-{id}", "document-{id}", "cv", "files"...), the translation key of what is wrong. */
export function applyProblems(f: ApplyForm, files: Record<string, Pick<File, 'name' | 'size'>>, o: PublicOpening): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['firstName', 'lastName', 'phone'] as const) if (!f[k].trim()) out[k] = 'nx.apply.err.required';
  if (!EMAIL.test(f.email.trim())) out['email'] = f.email.trim() ? 'nx.apply.err.email' : 'nx.apply.err.required';
  for (const q of o.questions) if (q.required && !String(f.answers[q.id ?? ''] ?? '').trim()) out[`answer-${q.id}`] = 'nx.apply.err.required';
  if (!files['cv']) out['cv'] = 'nx.apply.err.required';
  for (const d of o.documents) if (d.required && !files[documentPart(d.id)]) out[documentPart(d.id)] = 'nx.apply.err.required';
  if (Object.values(files).reduce((s, x) => s + x.size, 0) > o.maxTotalMb * MB) out['files'] = 'nx.apply.err.total';
  if (!f.consent) out['consent'] = 'nx.apply.err.consent';
  return out;
}

export function applicationBody(f: ApplyForm, language: string): JobApplication {
  const answers = Object.fromEntries(Object.entries(f.answers).map(([k, v]) => [k, String(v ?? '').trim()]).filter(([, v]) => v));
  return {
    firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim(), city: f.city.trim() || null,
    consent: f.consent, language, answers,
  };
}

/** The message for a refusal: the server's own texts are in English and for developers. */
export function applyError(status: number | undefined): string {
  switch (status) {
    case 404: return 'nx.apply.err.closed';
    case 413: return 'nx.apply.err.total';
    case 429: return 'nx.apply.err.tooMany';
    case 400: return 'nx.apply.err.refused';
    default: return 'nx.apply.err.send';
  }
}
