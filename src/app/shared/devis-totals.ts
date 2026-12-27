/**
 * A devis's totals, worked out the way its PDF prints them (crm-backend DevisPdfRenderer):
 * each line is qty × unit price rounded to the centime, the VAT is taken per rate on the summed
 * lines of that rate, and Total TTC is HT plus that VAT. The backend stores only the lines, so the
 * app computes these instead of reading a stored amount.
 */

/** The default rate of a line that names none, as on the PDF. */
export const DEFAULT_DEVIS_VAT = 0.2;

export interface DevisLineLike {
  product?: unknown;
  description?: unknown;
  qty?: unknown;
  unitPrice?: unknown;
  vatRate?: unknown;
  taxRate?: unknown;
}

export interface DevisTotals { ht: number; vat: number; ttc: number }

const cents = (n: number) => Math.round(n * 100);

function num(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** "20", "0.2" and 0.2 all mean 20 %, like the PDF reads them. */
function vatRate(line: DevisLineLike): number {
  const rate = num(line.vatRate ?? line.taxRate, DEFAULT_DEVIS_VAT);
  return rate > 1 ? rate / 100 : rate;
}

/** qty × unit price, rounded to the centime; a line without a quantity counts once. */
export function devisLineTotal(line: DevisLineLike): number {
  return cents(num(line.qty, 1) * num(line.unitPrice, 0)) / 100;
}

/**
 * HT, VAT and TTC of a devis. Blank lines (no product, no description, no price) are skipped, and a
 * devis with no lines counts as one line of `fallbackHt` at the default rate, as the PDF prints it.
 * A devis sent without VAT (`withVat` false) taxes no line, whatever its rate: the total is the HT.
 */
export function devisTotals(lines: readonly DevisLineLike[] | null | undefined, fallbackHt = 0, withVat = true): DevisTotals {
  const kept = (lines ?? []).filter(l => l && (l.product || l.description || num(l.unitPrice, 0) !== 0));
  const priced = kept.length ? kept : [{ qty: 1, unitPrice: fallbackHt }];
  const baseByRate = new Map<number, number>();
  let htCents = 0;
  for (const line of priced) {
    const c = cents(devisLineTotal(line));
    htCents += c;
    const rate = vatRate(line);
    baseByRate.set(rate, (baseByRate.get(rate) ?? 0) + c);
  }
  if (!withVat) return { ht: htCents / 100, vat: 0, ttc: htCents / 100 };
  let vatCents = 0;
  for (const [rate, base] of baseByRate) vatCents += Math.round(base * rate);
  return { ht: htCents / 100, vat: vatCents / 100, ttc: (htCents + vatCents) / 100 };
}
