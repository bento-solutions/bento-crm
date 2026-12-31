import { ImportColumn, ImportEntity, ImportJob } from '../../services/domains/data-import.service';

/** The entries of the page's side menu: the history, one per kind of record, and the export help. */
export type ImportSection = 'history' | 'companies' | 'contacts' | 'products' | 'tasks' | 'events' | 'export';

export const ENTITY_SECTIONS: { section: ImportSection; entity: ImportEntity }[] = [
  { section: 'contacts', entity: 'CONTACTS' },
  { section: 'companies', entity: 'COMPANIES' },
  { section: 'tasks', entity: 'TASKS' },
  { section: 'events', entity: 'EVENTS' },
  { section: 'products', entity: 'PRODUCTS' },
];

export const SECTIONS: ImportSection[] = ['history', ...ENTITY_SECTIONS.map(s => s.section), 'export'];

/** The section a ?section= value names; anything else is the history. */
export function sectionOf(value: string | null | undefined): ImportSection {
  return SECTIONS.includes(value as ImportSection) ? (value as ImportSection) : 'history';
}

export function entityOf(section: ImportSection): ImportEntity | null {
  return ENTITY_SECTIONS.find(s => s.section === section)?.entity ?? null;
}

export function sectionOfEntity(entity: ImportEntity): ImportSection {
  return ENTITY_SECTIONS.find(s => s.entity === entity)?.section ?? 'history';
}

/**
 * The column choices after one of them changed. A column of the file fills one field at most,
 * so giving it to a field takes it from the field that had it. `index` null: the field is not imported.
 */
export function withMapping(mapping: Record<string, number>, key: string, index: number | null): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(mapping)) if (k !== key && v !== index) next[k] = v;
  if (index !== null) next[key] = index;
  return next;
}

/** Required fields no column of the file fills yet. */
export function missingColumns(columns: ImportColumn[], mapping: Record<string, number>): ImportColumn[] {
  return columns.filter(c => c.required && mapping[c.key] === undefined);
}

/** The fields the check table shows next to each line: the first ones the file fills. */
export function shownColumns(columns: ImportColumn[], mapping: Record<string, number>, max = 4): ImportColumn[] {
  return columns.filter(c => mapping[c.key] !== undefined).slice(0, max);
}

/** Records of an import still in Bento. */
export function linkedRecords(job: ImportJob): number {
  return Math.max(0, job.created - job.removed);
}

/** Whether a chosen file is one the import reads, by its name. */
export function acceptedFile(name: string): boolean {
  return /\.(csv|xlsx|xls|tsv|txt)$/i.test(name);
}

/** A page that already has an export, for the "how to export" section. */
export interface ExportPlace {
  key: string;
  route: string;
  query?: Record<string, string>;
  /** Any one of these lets the person open the page; none: everyone may. */
  authorities: string[];
}

export const EXPORT_PLACES: ExportPlace[] = [
  { key: 'leads', route: '/partners', query: { tab: 'Lead' }, authorities: ['PARTNERS_READ'] },
  { key: 'customers', route: '/partners', query: { tab: 'Customer' }, authorities: ['PARTNERS_READ'] },
  { key: 'suppliers', route: '/partners', query: { tab: 'Vendor' }, authorities: ['PARTNERS_READ'] },
  { key: 'tasks', route: '/tasks', authorities: [] },
  { key: 'tickets', route: '/tickets', authorities: [] },
  { key: 'customerBalances', route: '/receivables/balances', authorities: ['LEDGER_READ'] },
  { key: 'supplierBalances', route: '/payables/balances', authorities: ['LEDGER_READ'] },
  { key: 'generalLedger', route: '/ledger', query: { tab: 'ledger' }, authorities: ['LEDGER_READ'] },
  { key: 'trialBalance', route: '/ledger', query: { tab: 'trial' }, authorities: ['LEDGER_READ'] },
  { key: 'payroll', route: '/payroll', authorities: ['PAYROLL_READ'] },
];
