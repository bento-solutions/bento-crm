/** Number presentation for the hero and KPI figures. Locale and currency follow bento-crm's shared/format.ts (fr-MA, MAD). */
const LOCALE = 'fr-MA';

export interface FigureParts { figure: string; trailing: string }

/** "422 525" + ",82 MAD": the integer part is the figure, decimals and currency are the grey trailing part. */
export function moneyParts(value: number | null | undefined, currency = 'MAD'): FigureParts {
  const v = Number.isFinite(value as number) ? (value as number) : 0;
  const parts = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).formatToParts(v);
  let figure = '', trailing = '', seenDecimal = false;
  for (const p of parts) {
    if (p.type === 'decimal') seenDecimal = true;
    if (seenDecimal) trailing += p.value; else figure += p.value;
  }
  return { figure, trailing: `${trailing} ${currency}` };
}

/** Compact amount for cards: "186,4 k". The unit is given separately so cards can grey it. */
export function compact(value: number | null | undefined): string {
  const v = Number.isFinite(value as number) ? (value as number) : 0;
  return new Intl.NumberFormat(LOCALE, { notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 1 }).format(v);
}

export function integer(value: number | null | undefined): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(Number.isFinite(value as number) ? (value as number) : 0);
}

export function percent(fraction: number | null | undefined, digits = 0): string {
  const v = Number.isFinite(fraction as number) ? (fraction as number) : 0;
  return new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: digits }).format(v);
}

export function ratio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

/** "2h", "3d": short age of a timestamp, for alert rows. */
export function shortAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return '0m';
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d` : `${Math.round(d / 30)}mo`;
}
