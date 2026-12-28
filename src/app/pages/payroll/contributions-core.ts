import { normalize } from '../../voice/voice-parser';

/** The contributions the Excel statement can hold, in its order. AMO brings its solidarity part. */
export const CONTRIBUTIONS = ['CNSS', 'AMO', 'CIMR', 'IR', 'FAMILY_ALLOWANCE', 'TRAINING_TAX'] as const;
export type Contribution = typeof CONTRIBUTIONS[number];

export interface ContributionsAsk {
  /** YYYY-MM or YYYY; null when none was understood. */
  period: string | null;
  /** Empty: none named. */
  contributions: Contribution[];
  family: boolean;
}

const MONTHS: string[][] = [
  ['january', 'janvier'], ['february', 'fevrier'], ['march', 'mars'], ['april', 'avril'], ['may', 'mai'], ['june', 'juin'],
  ['july', 'juillet'], ['august', 'aout'], ['september', 'septembre'], ['october', 'octobre'], ['november', 'novembre'], ['december', 'decembre'],
];

const NAMES: [Contribution, RegExp][] = [
  ['CNSS', /\bcnss\b/],
  ['AMO', /\bamo\b/],
  ['CIMR', /\bcimr\b/],
  ['IR', /\bir\b|\bincome tax\b|\bimpot sur le revenu\b/],
  ['FAMILY_ALLOWANCE', /\bfamily allowances?\b|\b(?:allocations|prestations) familiales\b/],
  ['TRAINING_TAX', /\btraining tax\b|\btaxe de formation\b/],
];

const key = (y: number, m: number): string => `${y}-${String(m).padStart(2, '0')}`;

/** What a spoken request asks for: "cnss and cimr details for 2026", "amo de janvier". A month without a year is the latest one. */
export function readContributions(text: string, today = new Date()): ContributionsAsk {
  const t = normalize(text);
  const y = today.getFullYear(), m = today.getMonth() + 1;
  const year = Number(/\b(20\d\d)\b/.exec(t)?.[1]) || null;
  const words = t.split(' ');
  const named = MONTHS.findIndex(names => names.some(n => words.includes(n))) + 1;
  let period: string | null = null;
  if (named) period = key(year ?? (named > m ? y - 1 : y), named);
  else if (year) period = String(year);
  else if (/\blast month\b|\bmois (?:dernier|passe)\b/.test(t)) period = m === 1 ? key(y - 1, 12) : key(y, m - 1);
  else if (/\bthis month\b|\bce mois\b|\bmois en cours\b/.test(t)) period = key(y, m);
  else if (/\blast year\b|\bannee (?:derniere|passee)\b/.test(t)) period = String(y - 1);
  else if (/\bthis year\b|\bcette annee\b|\bannee en cours\b/.test(t)) period = String(y);
  return {
    period,
    contributions: NAMES.filter(([, re]) => re.test(t)).map(([c]) => c),
    family: /\bfamily members\b|\bmembres de (?:la )?famille\b/.test(t),
  };
}
