import { describe, expect, it } from 'vitest';
import { ImportColumn, ImportJob } from '../../services/domains/data-import.service';
import {
  ENTITY_SECTIONS, EXPORT_PLACES, SECTIONS, acceptedFile, entityOf, linkedRecords, missingColumns, sectionOf, sectionOfEntity, shownColumns, withMapping,
} from './data-import-core';

const col = (key: string, required = false): ImportColumn => ({ key, label: key, required, kind: 'TEXT', choices: [] });
const COLUMNS = [col('name', true), col('email'), col('phone'), col('city'), col('country'), col('notes')];

describe('data import sections', () => {
  it('reads the section of the address, falling back to the history', () => {
    expect(sectionOf('companies')).toBe('companies');
    expect(sectionOf('export')).toBe('export');
    expect(sectionOf(null)).toBe('history');
    expect(sectionOf('invoices')).toBe('history');
  });

  it('pairs each kind of record with one section', () => {
    for (const s of ENTITY_SECTIONS) {
      expect(entityOf(s.section)).toBe(s.entity);
      expect(sectionOfEntity(s.entity)).toBe(s.section);
    }
    expect(entityOf('history')).toBeNull();
    expect(entityOf('export')).toBeNull();
    expect(new Set(SECTIONS).size).toBe(SECTIONS.length);
  });
});

describe('column matching', () => {
  it('gives a column of the file to one field at most', () => {
    expect(withMapping({ name: 0, email: 1 }, 'phone', 2)).toEqual({ name: 0, email: 1, phone: 2 });
    expect(withMapping({ name: 0, email: 1 }, 'phone', 1)).toEqual({ name: 0, phone: 1 });
    expect(withMapping({ name: 0, email: 1 }, 'name', 1)).toEqual({ name: 1 });
  });

  it('stops importing a field', () => {
    expect(withMapping({ name: 0, email: 1 }, 'email', null)).toEqual({ name: 0 });
    expect(withMapping({ name: 0 }, 'email', null)).toEqual({ name: 0 });
  });

  it('keeps column 0 as a real choice', () => {
    expect(missingColumns(COLUMNS, { name: 0 })).toEqual([]);
    expect(missingColumns(COLUMNS, { email: 0 }).map(c => c.key)).toEqual(['name']);
  });

  it('shows the first four fields the file fills', () => {
    expect(shownColumns(COLUMNS, { notes: 0, name: 1, city: 2, phone: 3, country: 4 }).map(c => c.key)).toEqual(['name', 'phone', 'city', 'country']);
    expect(shownColumns(COLUMNS, { name: 0 }).map(c => c.key)).toEqual(['name']);
  });
});

describe('imports', () => {
  it('counts the records still in Bento', () => {
    const job = { created: 10, removed: 0 } as ImportJob;
    expect(linkedRecords(job)).toBe(10);
    expect(linkedRecords({ ...job, removed: 7 })).toBe(3);
    expect(linkedRecords({ ...job, removed: 12 })).toBe(0);
  });

  it('accepts the files the server reads', () => {
    for (const name of ['a.csv', 'A.XLSX', 'old.xls', 'tabs.tsv', 'export.txt']) expect(acceptedFile(name)).toBe(true);
    for (const name of ['a.pdf', 'a.docx', 'csv', 'a.csv.exe']) expect(acceptedFile(name)).toBe(false);
  });

  it('lists each export page once', () => {
    expect(new Set(EXPORT_PLACES.map(p => p.key)).size).toBe(EXPORT_PLACES.length);
    expect(EXPORT_PLACES.every(p => p.route.startsWith('/'))).toBe(true);
  });
});
