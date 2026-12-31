import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { BaseApiService } from '../../core/services/base-api.service';

/** What a file can hold. */
export type ImportEntity = 'COMPANIES' | 'CONTACTS' | 'PRODUCTS' | 'TASKS' | 'EVENTS';
export type ImportColumnKind = 'TEXT' | 'EMAIL' | 'CHOICE' | 'DATE' | 'TIME' | 'NUMBER' | 'YES_NO' | 'PERSON' | 'COMPANY';
export type ImportRowStatus = 'READY' | 'DUPLICATE' | 'ERROR';

/** A column of an import file. Its title and choices come from the server, in the language asked for: they are what the file itself must say. */
export interface ImportColumn {
  key: string;
  label: string;
  required: boolean;
  kind: ImportColumnKind;
  /** The accepted values of a CHOICE or YES_NO column. */
  choices: string[];
}

export interface ImportEntityInfo {
  entity: ImportEntity;
  /** Whether the signed-in person may create these records. */
  allowed: boolean;
  columns: ImportColumn[];
}

export interface ImportPreviewRow {
  /** The line's number in the file, the title line being 1. */
  line: number;
  status: ImportRowStatus;
  message?: string | null;
  /** The line's cells, by column key. */
  values: Record<string, string>;
}

/** What importing a file would do. The JSON API omits null fields. */
export interface ImportPreview {
  entity: ImportEntity;
  fileName: string;
  headers: string[];
  firstRow: string[];
  /** For each column key, the position of the file's column that fills it. */
  mapping: Record<string, number>;
  /** Keys of required columns no column of the file fills yet; while there is one, nothing is checked. */
  missing: string[];
  total: number;
  ready: number;
  duplicates: number;
  errors: number;
  rows: ImportPreviewRow[];
}

export interface ImportJob {
  id: string;
  entity: ImportEntity;
  fileName: string;
  createdAt: string;
  ownerId?: string | null;
  ownerName?: string | null;
  totalRows: number;
  created: number;
  duplicates: number;
  errors: number;
  hasErrorFile: boolean;
  status: 'DONE' | 'UNDONE';
  /** Of the records created: removed by an undo, and left in place because something else uses them. */
  removed: number;
  kept: number;
  canUndo: boolean;
}

/** Data import (backend: DataImportController). */
@Injectable({ providedIn: 'root' })
export class DataImportApi extends BaseApiService {
  entities(lang: string): Observable<ImportEntityInfo[]> {
    return this.get('/imports/entities', { lang });
  }

  sample(entity: ImportEntity, format: 'csv' | 'xlsx', lang: string): Observable<Blob> {
    return this.getBlob(`/imports/entities/${entity}/sample?format=${format}&lang=${encodeURIComponent(lang)}`);
  }

  /** Checks a file; nothing is created. Without a mapping, the titles of the file are matched. */
  preview(entity: ImportEntity, file: File, mapping: Record<string, number> | null, lang: string): Observable<ImportPreview> {
    return this.slowPost('/imports/preview', form(entity, file, mapping, lang));
  }

  run(entity: ImportEntity, file: File, mapping: Record<string, number>, lang: string): Observable<ImportJob> {
    return this.slowPost('/imports', form(entity, file, mapping, lang));
  }

  list(mine: boolean): Observable<ImportJob[]> {
    return this.get('/imports', { mine });
  }

  errorFile(id: string): Observable<Blob> {
    return this.getBlob(`/imports/${id}/errors`);
  }

  undo(id: string, lang: string): Observable<ImportJob> {
    return this.slowPost(`/imports/${id}/undo?lang=${encodeURIComponent(lang)}`, {});
  }

  /** A long file can outlast the usual timeout; never retried, so nothing is imported twice. */
  private slowPost<T>(endpoint: string, body: unknown): Observable<T> {
    return this.http.post<T>(this.buildUrl(endpoint), body).pipe(
      timeout(600_000),
      catchError(e => this.handleError(e)),
    );
  }
}

function form(entity: ImportEntity, file: File, mapping: Record<string, number> | null, lang: string): FormData {
  const data = new FormData();
  data.append('entity', entity);
  data.append('lang', lang);
  if (mapping) data.append('mapping', JSON.stringify(mapping));
  data.append('file', file);
  return data;
}
