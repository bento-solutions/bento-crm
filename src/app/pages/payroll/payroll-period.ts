import { PayrollMode } from '../../services/domains/payroll.service';

/** Why a voice command of one payroll mode can't run in the other (a translation key); null when it can, or before the mode is known. */
export function modeNotice(needs: PayrollMode, mode: PayrollMode | null): string | null {
  if (!mode || mode === needs) return null;
  return needs === 'CALCULATED' ? 'nx.pe.voice.needsCalculated' : 'nx.pe.voice.needsManual';
}

/** "Atlas-Trading-payroll-2026-12.xlsx": the organization, what it holds and the period, without what a file name refuses. */
export function excelName(...parts: string[]): string {
  return parts.map(p => p.trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^[-.]+|[-.]+$/g, '')).filter(Boolean).join('-') + '.xlsx';
}

/** The latest month of a list (the API lists them oldest first). */
export function latestRun<T extends { period: string }>(runs: T[]): T | undefined {
  return runs.reduce<T | undefined>((last, r) => !last || r.period > last.period ? r : last, undefined);
}

/** YYYY-MM of a spoken month (1–12; 0: this month) near today: one more than 6 months back is next year's. */
export function periodFor(month: number, today: Date): string {
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  if (!month) return `${y}-${String(m).padStart(2, '0')}`;
  const year = month < m - 6 ? y + 1 : month > m + 5 ? y - 1 : y;
  return `${year}-${String(month).padStart(2, '0')}`;
}
