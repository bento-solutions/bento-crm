import { ACCESS_AREAS, AccessArea, AccessRole } from '../services/domains/access.service';

/** Pure helpers of Settings → Access management, kept apart for the tests. */

/** The access roles in catalogue order. */
export function ordered(codes: Iterable<string>, catalog: AccessRole[]): string[] {
  const wanted = new Set(codes);
  return catalog.filter(r => wanted.has(r.code)).map(r => r.code);
}

/** A job role's defaults plus a user's additions, less their removals (as the server works it out). */
export function effective(defaults: string[], added: string[], removed: string[], catalog: AccessRole[]): string[] {
  const out = new Set([...defaults, ...added]);
  removed.forEach(r => out.delete(r));
  return ordered(out, catalog);
}

/** What a user's chosen access roles add to, and take from, their job role's defaults. */
export function diff(defaults: string[], chosen: Iterable<string>, catalog: AccessRole[]): { added: string[]; removed: string[] } {
  const want = new Set(chosen);
  const base = new Set(defaults);
  return {
    added: ordered([...want].filter(c => !base.has(c)), catalog),
    removed: ordered(defaults.filter(c => !want.has(c)), catalog),
  };
}

/** The permissions a set of access roles adds up to, sorted. */
export function permissionsOf(codes: Iterable<string>, catalog: AccessRole[]): string[] {
  const wanted = new Set(codes);
  const out = new Set<string>();
  catalog.filter(r => wanted.has(r.code)).forEach(r => r.permissions.forEach(p => out.add(p)));
  return [...out].sort();
}

/** Whether someone holding {@code mine} may grant this access role: only rights they hold themselves. */
export function grantable(role: AccessRole, mine: ReadonlySet<string>): boolean {
  return role.permissions.every(p => mine.has(p));
}

/** The access roles grouped by area, areas in their screen order, empty areas left out. */
export function byArea(catalog: AccessRole[]): { area: AccessArea; roles: AccessRole[] }[] {
  return ACCESS_AREAS.map(area => ({ area, roles: catalog.filter(r => r.area === area) })).filter(g => g.roles.length);
}

/**
 * A logged state. A user's access is logged as a Bento role ("ROLE:ADMIN") or a job role with the user's changes
 * ("FINANCIAL_ANALYST +PAYROLL -BANK"); a job role's own change as its access roles ("SELF_SERVICE,HR"), after its
 * name when it was created ("Access desk: SELF_SERVICE,USERS_AND_ACCESS").
 */
export type LoggedAccess =
  | { kind: 'role'; role: string }
  | { kind: 'job'; code: string; added: string[]; removed: string[] }
  | { kind: 'list'; codes: string[] };

export function parseLogged(value: string | null, userAccess: boolean): LoggedAccess | null {
  if (!value) return null;
  if (!userAccess) {
    const list = value.includes(': ') ? value.slice(value.lastIndexOf(': ') + 2) : value;
    return { kind: 'list', codes: list.split(',').map(c => c.trim()).filter(Boolean) };
  }
  if (value.startsWith('ROLE:')) return { kind: 'role', role: value.slice(5) };
  const [code, ...rest] = value.split(' ').filter(Boolean);
  return {
    kind: 'job', code,
    added: rest.filter(r => r.startsWith('+')).map(r => r.slice(1)),
    removed: rest.filter(r => r.startsWith('-')).map(r => r.slice(1)),
  };
}

/** Users whose name or email holds every word of the search. */
export function matches(text: string, query: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hay = norm(text);
  return norm(query).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}
