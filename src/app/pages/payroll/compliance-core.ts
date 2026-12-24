import { CHECK_KINDS, CheckKind, ComplianceCheck, ComplianceReference, Severity } from '../../services/domains/compliance.service';

/** HR step 7: the pure parts of the compliance screen (grouping, filtering, tones), tested on their own. */

export type SeverityFilter = 'ALL' | Severity;

/** The checks of each kind, in the report's order, kinds with nothing left out. */
export function groupByKind(checks: ComplianceCheck[], filter: SeverityFilter = 'ALL'): { kind: CheckKind; checks: ComplianceCheck[] }[] {
  const kept = filter === 'ALL' ? checks : checks.filter(c => c.severity === filter);
  return CHECK_KINDS.map(kind => ({ kind, checks: kept.filter(c => c.kind === kind) })).filter(g => g.checks.length > 0);
}

export function severityTone(s: Severity): string {
  return s === 'ERROR' ? 'neg' : s === 'WARNING' ? 'axis' : 'neutral';
}

export function referenceTone(r: ComplianceReference): string {
  return r.status === 'CONFIRMED' ? 'pos' : r.status === 'A_VERIFIER' ? 'neg' : 'neutral';
}

/** How far a figure is from the limit: the missing amount under a floor, the excess over a ceiling. */
export function gap(c: ComplianceCheck): number | null {
  if (c.value == null || c.limit == null) return null;
  return Math.round(Math.abs(Number(c.value) - Number(c.limit)) * 100) / 100;
}

/** The kinds the report has, with their worst severity: what the summary chips show. */
export function worstByKind(checks: ComplianceCheck[]): Map<CheckKind, Severity> {
  const rank: Record<Severity, number> = { ERROR: 0, WARNING: 1, INFO: 2 };
  const out = new Map<CheckKind, Severity>();
  for (const c of checks) {
    const cur = out.get(c.kind);
    if (!cur || rank[c.severity] < rank[cur]) out.set(c.kind, c.severity);
  }
  return out;
}

/** References confirmed in an official text (or overridden by the organization) out of all. */
export function confirmedCount(refs: ComplianceReference[]): number {
  return refs.filter(r => r.status === 'CONFIRMED' || r.status === 'OVERRIDE').length;
}
