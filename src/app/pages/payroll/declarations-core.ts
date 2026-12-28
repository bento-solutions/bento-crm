import { CnssLine, DeclarationState } from '../../services/domains/payroll-declarations.service';

/** Pure helpers of Payroll → Declarations (HR plan step 5). */

export type Tone = 'pos' | 'neg' | 'axis' | 'neutral';

/**
 * How a declaration reads in the year's table: paid (or, for the annual one, filed) is done; past its due date and
 * not done is late; with no validated payroll there is nothing to declare yet. The CIMR is only paid: to pay, or nothing
 * to pay in a month without anyone affiliated.
 */
export function stateKey(s: DeclarationState): 'done' | 'filed' | 'late' | 'toPrepare' | 'noPayroll' | 'toPay' | 'nothing' {
  const done = s.kind === 'DTS_ANNUAL' ? s.status !== 'TO_PREPARE' : s.status === 'PAID';
  if (done) return 'done';
  if (!s.payrollValidated) return 'noPayroll';
  if (s.kind === 'CIMR') return Number(s.amount) > 0 ? 'toPay' : 'nothing';
  if (s.overdue) return 'late';
  if (s.status === 'FILED') return 'filed';
  return 'toPrepare';
}

export function stateTone(s: DeclarationState): Tone {
  switch (stateKey(s)) {
    case 'done': return 'pos';
    case 'late': return 'neg';
    case 'filed': return 'axis';
    default: return 'neutral';
  }
}

const isOpen = (s: DeclarationState): boolean => s.payrollValidated && !['done', 'nothing'].includes(stateKey(s));

/** What is still to do in the year (validated payroll; CNSS, IR or CIMR not paid). */
export function openCount(states: DeclarationState[]): number {
  return states.filter(isOpen).length;
}

export function lateCount(states: DeclarationState[]): number {
  return states.filter(s => stateKey(s) === 'late').length;
}

/** The next due date among declarations not done yet (null when none); the CIMR has none. */
export function nextDue(states: DeclarationState[]): DeclarationState | null {
  return states.filter(s => isOpen(s) && !!s.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0] ?? null;
}

/** Lines that stop the BDS file. */
export function problemLines(lines: CnssLine[]): CnssLine[] {
  return lines.filter(l => l.problem != null);
}

/** Situations that carry no days and no salary (left, unpaid leave, laid off): picking one sets the days to 0. */
export const NO_PAY_SITUATIONS = ['SO', 'CS', 'MS'];

export function daysForSituation(situation: string | null, days: number): number {
  return situation && NO_PAY_SITUATIONS.includes(situation) ? 0 : days;
}

/** The natures of exempt elements, Annexe 2 of the Simpl-IR EDI cahier V5.1 (official French labels; there is no 10). */
export const NATURE_LABELS: Record<string, string> = {
  NAT_ELEM_EXO_1: 'Indemnité de déplacement et frais de déplacement sur pièces justificatives',
  NAT_ELEM_EXO_2: 'Indemnité de déplacement forfaitaire, déplacements ponctuels',
  NAT_ELEM_EXO_3: 'Indemnité de déplacement forfaitaire, déplacements réguliers',
  NAT_ELEM_EXO_4: 'Indemnité kilométrique',
  NAT_ELEM_EXO_5: 'Indemnité de transport domicile-travail, périmètre urbain',
  NAT_ELEM_EXO_6: 'Indemnité de transport domicile-travail, hors périmètre urbain',
  NAT_ELEM_EXO_7: 'Prime de tournée',
  NAT_ELEM_EXO_8: 'Indemnité de caisse',
  NAT_ELEM_EXO_9: 'Indemnité de représentation',
  NAT_ELEM_EXO_11: "Prime d'outillage",
  NAT_ELEM_EXO_12: 'Prime de salissure',
  NAT_ELEM_EXO_13: 'Indemnité de lait',
  NAT_ELEM_EXO_14: 'Prime de panier ou de casse-croûte',
  NAT_ELEM_EXO_15: 'Nourriture accordée aux officiers marins',
  NAT_ELEM_EXO_16: "Réduction d'intérêt de prêts consentis aux employés",
  NAT_ELEM_EXO_17: 'Gratifications sociales liées à un évènement familial',
  NAT_ELEM_EXO_18: 'Prime de voyage à la Mecque pour le pèlerinage',
  NAT_ELEM_EXO_19: "Allocation versée à un enfant d'un travailleur de l'entreprise",
  NAT_ELEM_EXO_20: 'Indemnité de déménagement suite à mutation',
  NAT_ELEM_EXO_21: 'Dépenses relatives aux postes de téléphone',
  NAT_ELEM_EXO_22: "Bons représentatifs des frais de nourriture ou d'alimentation",
  NAT_ELEM_EXO_23: 'Aide médicale',
  NAT_ELEM_EXO_24: 'Indemnité de licenciement',
  NAT_ELEM_EXO_25: 'Autres éléments',
};

/**
 * A nature to suggest from a payslip line's code or label; null when nothing fits for sure. Only a suggestion: the
 * nature is saved when someone picks it. Transport is suggested as urban (5); outside the urban perimeter is 6.
 */
export function suggestNature(code: string, label: string): string | null {
  const t = `${code} ${label}`.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (/panier|casse.?croute/.test(t)) return 'NAT_ELEM_EXO_14';
  if (/transport/.test(t)) return 'NAT_ELEM_EXO_5';
  if (/kilometrique/.test(t)) return 'NAT_ELEM_EXO_4';
  if (/representation/.test(t)) return 'NAT_ELEM_EXO_9';
  if (/salissure/.test(t)) return 'NAT_ELEM_EXO_12';
  if (/outillage/.test(t)) return 'NAT_ELEM_EXO_11';
  if (/tournee/.test(t)) return 'NAT_ELEM_EXO_7';
  if (/caisse/.test(t)) return 'NAT_ELEM_EXO_8';
  if (/\blait\b/.test(t)) return 'NAT_ELEM_EXO_13';
  if (/telephone/.test(t)) return 'NAT_ELEM_EXO_21';
  if (/licenciement/.test(t)) return 'NAT_ELEM_EXO_24';
  if (/demenagement/.test(t)) return 'NAT_ELEM_EXO_20';
  if (/aide medicale/.test(t)) return 'NAT_ELEM_EXO_23';
  return null;
}

export function natureLabel(code: string): string {
  const n = code.replace('NAT_ELEM_EXO_', '');
  return NATURE_LABELS[code] ? `${n} · ${NATURE_LABELS[code]}` : n;
}
