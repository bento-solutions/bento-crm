import { TranslationService } from '../../services/translation.service';

/** "NONE" (or no category) reads "Uncategorized"; an unknown code falls back to a readable form. */
export function categoryLabel(i18n: TranslationService, c: string | null | undefined): string {
  const code = c || 'NONE';
  const key = `bank.cat.${code}`;
  const label = i18n.t(key);
  return label === key ? code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ') : label;
}

export function bankLabel(i18n: TranslationService, b: string | null | undefined): string {
  if (!b) return '—';
  const key = `bank.bankName.${b}`;
  const label = i18n.t(key);
  return label === key ? b : label;
}

/** The toast text for a failed call: the API's own detail when it sent one. */
export function errorDetail(e: unknown): string | null {
  const err = e as { detail?: string; error?: { detail?: string } } | null;
  return err?.detail || err?.error?.detail || null;
}

// ── New front end: presentation helpers (not in bento-crm) ──
/** Token colour of a signed amount: green in, red out, plain at zero. */
export function amountTone(v: number | null | undefined): string {
  const n = Number(v) || 0;
  return n > 0 ? 'text-conf-high' : n < 0 ? 'text-danger' : '';
}

/** Chip classes of the four badge tones the bank screens use. */
export const CHIP_TONE = { success: 'chip-pos', info: 'chip-axis', warning: 'chip-neutral text-conf-mid', neutral: 'chip-neutral', danger: 'chip-neg' } as const;
