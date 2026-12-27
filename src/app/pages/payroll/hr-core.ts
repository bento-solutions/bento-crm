import { Bracket, BracketStatus, Grade, MAX_LEVEL, OrgUnit, RaiseType } from '../../services/domains/hr.service';

// Pure helpers of the HR step 2 screens (org chart, grades, promotions, profile), kept apart so they are tested without Angular.

/** A unit with its place in the tree, parents before children, siblings by position then name. */
export interface TreeUnit extends OrgUnit {
  depth: number;
  children: TreeUnit[];
}

export function orgTree(units: OrgUnit[]): TreeUnit[] {
  const byId = new Map<string, TreeUnit>();
  units.forEach(u => byId.set(u.id, { ...u, depth: 0, children: [] }));
  const roots: TreeUnit[] = [];
  for (const u of byId.values()) {
    const parent = u.parentId ? byId.get(u.parentId) : undefined;
    if (parent) parent.children.push(u); else roots.push(u);
  }
  const order = (a: TreeUnit, b: TreeUnit) => a.position - b.position || a.name.localeCompare(b.name);
  const walk = (list: TreeUnit[], depth: number) => {
    list.sort(order);
    list.forEach(u => { u.depth = depth; walk(u.children, depth + 1); });
  };
  walk(roots, 0);
  return roots;
}

/** The tree flattened for the list view and the selects. */
export function flatTree(roots: TreeUnit[]): TreeUnit[] {
  const out: TreeUnit[] = [];
  const walk = (list: TreeUnit[]) => list.forEach(u => { out.push(u); walk(u.children); });
  walk(roots);
  return out;
}

/** A unit and those under it: where it cannot be moved. */
export function subtreeIds(units: OrgUnit[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const u of units) if (u.parentId && out.has(u.parentId) && !out.has(u.id)) { out.add(u.id); grew = true; }
  }
  return out;
}

/** How many levels sit under a unit (0 for a unit without units). */
export function depthBelow(units: OrgUnit[], id: string): number {
  const kids = units.filter(u => u.parentId === id);
  return kids.length ? 1 + Math.max(...kids.map(k => depthBelow(units, k.id))) : 0;
}

/** The parents a unit can move under: not itself or its own units, and the chart stays 4 levels deep. */
export function possibleParents(units: OrgUnit[], id: string | null): OrgUnit[] {
  const blocked = id ? subtreeIds(units, id) : new Set<string>();
  const below = id ? depthBelow(units, id) : 0;
  return units.filter(u => !blocked.has(u.id) && u.level + 1 + below <= MAX_LEVEL);
}

/** A promotion decided on a day applies on the 1st of the following month (YYYY-MM-DD). */
export function promotionDate(decidedOn: string): string {
  const [y, m] = decidedOn.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1)); // month m (0-based) is the following month
  return d.toISOString().slice(0, 10);
}

export function raised(salary: number, type: RaiseType, value: number): number {
  const v = type === 'PERCENT' ? salary * (1 + value) : salary + value;
  return Math.round(v * 100) / 100;
}

/** 0 at the minimum, 100 at the maximum; null without a range. */
export function bracketPosition(salary: number | null | undefined, b: Bracket | null | undefined): number | null {
  if (!b || salary === null || salary === undefined || `${salary}` === '' || Number(b.max) <= Number(b.min)) return null;
  return Math.round(((Number(salary) - Number(b.min)) / (Number(b.max) - Number(b.min))) * 1000) / 10;
}

export function bracketStatus(salary: number | null | undefined, b: Bracket | null | undefined): BracketStatus {
  if (!b || salary === null || salary === undefined || `${salary}` === '') return 'NO_BRACKET';
  if (Number(salary) < Number(b.min)) return 'BELOW';
  if (Number(salary) > Number(b.max)) return 'ABOVE';
  return 'INSIDE';
}

/** The bracket of a grade in force on a day (brackets newest first). */
export function bracketOn(grade: Pick<Grade, 'brackets'> | null | undefined, day: string): Bracket | null {
  return grade?.brackets.find(b => b.effectiveFrom <= day) ?? null;
}

/** A Moroccan RIB: 24 digits, spaces allowed while typing. */
export function ribValid(rib: string | null | undefined): boolean {
  const v = (rib ?? '').replace(/\s/g, '');
  return v === '' || /^[0-9]{24}$/.test(v);
}

/** Where a marker sits on a bracket bar, kept inside it (0–100 %). */
export function barPercent(position: number | null | undefined): number {
  if (position === null || position === undefined) return 0;
  return Math.max(0, Math.min(100, position));
}

/** Space around a unit in a row, and how far a unit is indented under the one above in a column (px). */
export const CHART_GAP = 12;
export const CHART_INDENT = 16;
/** A unit is never narrower than this, so its name stays readable, and never wider than it needs. */
export const CHART_MIN = 144;
export const CHART_MAX = 192;
const CHART_LIST_MAX = 640;

export interface ChartLayout {
  /** Units at this depth and below list their units under them instead of side by side; -1 lists the top units too. */
  stackFrom: number;
  /** Width of a unit side by side with others, or of the whole list (px). */
  width: number;
  /** Everything in a single indented list: one line per unit. */
  list: boolean;
}

/** How the org chart fits a width without scrolling: side by side as long as it is readable, then the lowest levels in columns, last one list. */
export function chartLayout(roots: TreeUnit[], available: number): ChartLayout {
  const levels = (list: TreeUnit[]): number => list.length ? 1 + Math.max(...list.map(u => levels(u.children))) : 0;
  const columns = (u: TreeUnit, from: number): number =>
    u.depth >= from || !u.children.length ? 1 : u.children.reduce((n, c) => n + columns(c, from), 0);
  const deepest = levels(roots) - 1;
  for (let from = deepest; from >= 0; from--) {
    const count = roots.reduce((n, u) => n + columns(u, from), 0);
    // One column per tree is the list: reached below, with its one-line units.
    if (count === 1 && deepest > 0) break;
    const width = Math.min(CHART_MAX + (deepest - from) * CHART_INDENT, Math.floor(available / Math.max(count, 1)) - CHART_GAP);
    if (width >= CHART_MIN + (deepest - from) * CHART_INDENT) return { stackFrom: from, width, list: false };
  }
  return { stackFrom: -1, width: Math.min(CHART_LIST_MAX, Math.floor(available)), list: true };
}
