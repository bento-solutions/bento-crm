import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Lead } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

/** A `Lead` field an imported column can be mapped onto. */
interface LeadField {
  key: keyof Lead;
  label: string;
  /** Header fragments (lowercase) that auto-map onto this field. */
  aliases: string[];
  required?: boolean;
}

const LEAD_FIELDS: LeadField[] = [
  { key: 'name', label: 'Name', aliases: ['name', 'full name', 'contact', 'nom'], required: true },
  { key: 'companyName', label: 'Company', aliases: ['company', 'company name', 'organisation', 'organization', 'société', 'societe'] },
  { key: 'email', label: 'Email', aliases: ['email', 'e-mail', 'mail', 'courriel'] },
  { key: 'phone', label: 'Phone', aliases: ['phone', 'telephone', 'téléphone', 'mobile', 'tel'] },
  { key: 'status', label: 'Status', aliases: ['status', 'stage', 'statut'] },
  { key: 'priority', label: 'Priority', aliases: ['priority', 'priorité', 'priorite'] },
  { key: 'temperature', label: 'Temperature', aliases: ['temperature', 'température'] },
  { key: 'qualification', label: 'Qualification', aliases: ['qualification', 'qualified'] },
  { key: 'score', label: 'Score', aliases: ['score', 'rating', 'note'] },
  { key: 'source', label: 'Source', aliases: ['source', 'origin', 'origine', 'channel'] },
  { key: 'city', label: 'City', aliases: ['city', 'ville', 'town'] },
  { key: 'assignedSalesperson', label: 'Assigned To', aliases: ['assigned', 'assigned to', 'owner', 'salesperson', 'commercial'] },
  { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'comments', 'commentaires', 'remarks'] },
];

// Kept in step with the values the leads page filters on; anything outside these lists is
// reported as a row error rather than silently written through.
const STATUSES: Lead['status'][] = ['New', 'Contacted', 'Attempted Contact', 'Meeting Scheduled', 'Qualified', 'Proposal Requested', 'Converted', 'Lost', 'Disqualified'];
const PRIORITIES: Lead['priority'][] = ['Low', 'Medium', 'High'];
const TEMPERATURES: Lead['temperature'][] = ['Cold', 'Warm', 'Hot'];
const QUALIFICATIONS: Lead['qualification'][] = ['Qualified', 'Unqualified', 'Pending'];
const SOURCES: NonNullable<Lead['source']>[] = ['Website form', 'Trade show', 'LinkedIn', 'Marketing campaign', 'Referral'];

interface ParsedRow {
  rowNumber: number;
  lead: Partial<Lead>;
  errors: string[];
}

/**
 * Three-step bulk import for leads: pick a file, confirm how its columns map onto lead fields,
 * then review what will be created before committing. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-import-leads',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.imp.title' | translate" [subtitle]="'nx.imp.step.' + step() | translate" [width]="760" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div class="card grid max-h-[62dvh] gap-3 overflow-y-auto p-4">
        @switch (step()) {
          @case ('upload') {
            <label class="grid min-h-[180px] cursor-pointer place-items-center rounded-[14px] border border-dashed border-bar px-6 py-8 text-center" (dragover)="$event.preventDefault()" (drop)="onDrop($event)">
              <span>
                <app-icon name="upload_file" [size]="32" class="text-secondary" />
                <span class="mt-2 block text-[14px] font-medium">{{ (parsing() ? 'nx.imp.reading' : 'nx.imp.drop') | translate }}</span>
                <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.imp.hint' | translate }}</span>
              </span>
              <input type="file" class="sr-only" accept=".csv,.xls,.xlsx" (change)="onFileSelected($event)" />
            </label>
            @if (parseError(); as err) { <p class="field-error" role="alert">{{ err | translate }}</p> }
          }
          @case ('map') {
            <p class="text-[12px] text-secondary">{{ 'nx.imp.summary' | translate: { file: fileName(), rows: rawRows().length, cols: headers().length } }}</p>
            @for (h of headers(); track h) {
              <label class="tile-white flex items-center justify-between gap-3 px-4 py-2">
                <span class="min-w-0 truncate text-[13px] font-medium">{{ h }}</span>
                <select class="field w-[220px] flex-none bg-surface" [ngModel]="mapping()[h] || ''" (ngModelChange)="setMapping(h, $event)" [attr.aria-label]="h">
                  <option value="">{{ 'nx.imp.ignore' | translate }}</option>
                  @for (f of fields; track f.key) { <option [value]="f.key">{{ 'nx.imp.f.' + f.key | translate }}{{ f.required ? ' *' : '' }}</option> }
                </select>
              </label>
            }
            @if (!hasNameMapping()) { <p class="field-error" role="alert">{{ 'nx.imp.needName' | translate }}</p> }
          }
          @case ('preview') {
            <p class="flex flex-wrap gap-1"><span class="chip chip-pos">{{ 'nx.imp.ready' | translate: { n: validRows().length } }}</span>
              @if (invalidRows().length) { <span class="chip chip-neg">{{ 'nx.imp.skipped' | translate: { n: invalidRows().length } }}</span> }</p>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr><th>{{ 'nx.imp.row' | translate }}</th>@for (f of mappedFields(); track f.key) { <th>{{ 'nx.imp.f.' + f.key | translate }}</th> }<th>{{ 'nx.imp.issues' | translate }}</th></tr></thead>
                <tbody>
                  @for (r of previewRows(); track r.rowNumber) {
                    <tr>
                      <td class="num">{{ r.rowNumber }}</td>
                      @for (f of mappedFields(); track f.key) { <td class="max-w-[160px] truncate">{{ cell(r.lead, f.key) }}</td> }
                      <td class="text-danger">{{ r.errors.join('; ') }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (parsedRows().length > 10) { <p class="text-[12px] text-secondary">{{ 'nx.imp.first10' | translate: { total: parsedRows().length } }}</p> }
          }
        }
      </div>
      <div class="mt-3 flex items-center justify-between gap-2">
        <button type="button" class="btn btn-white" [disabled]="step() === 'upload'" (click)="back()">{{ 'nx.imp.back' | translate }}</button>
        <div class="flex gap-1">
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.common.cancel' | translate }}</button>
          @if (step() === 'map') { <button type="button" class="btn btn-black" [disabled]="!hasNameMapping()" (click)="step.set('preview')">{{ 'nx.imp.preview' | translate }}</button> }
          @if (step() === 'preview') { <button type="button" class="btn btn-black" [disabled]="validRows().length === 0" (click)="runImport()">{{ 'nx.imp.run' | translate: { n: validRows().length } }}</button> }
        </div>
      </div>
    </app-dialog>
  `,
})

export class ImportLeadsComponent {
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);

   
  closed = output<void>();
  imported = output<{ imported: number; skipped: number }>();

  readonly fields = LEAD_FIELDS;

  step = signal<'upload' | 'map' | 'preview'>('upload');
  fileName = signal('');
  headers = signal<string[]>([]);
  rawRows = signal<Record<string, unknown>[]>([]);
  mapping = signal<Record<string, string>>({});
  parseError = signal<string | null>(null);
  parsing = signal(false);

  onFileSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.readFile(file);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) this.readFile(file);
  }

  private readFile(file: File) {
    this.parseError.set(null);
    this.parsing.set(true);
    const reader = new FileReader();
    reader.onerror = () => {
      this.parsing.set(false);
      this.parseError.set('nx.imp.err.read');
    };
    reader.onload = async () => {
      try {
        // SheetJS is ~390 kB, and most visits to this page never import anything, so it is
        // fetched on the first parse rather than bundled into the partners chunk.
        const XLSX = await import('xlsx');
        // `raw` disables type inference. Without it a CSV cell like the Moroccan phone number
        // "0661234567" is read as the number 661234567 and loses its leading zero.
        const workbook = XLSX.read(reader.result, { type: 'array', raw: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) throw new Error('empty workbook');
        // `defval` keeps blank cells as empty strings so every row has the same keys, which
        // is what lets the preview table line up with the header list.
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        if (rows.length === 0) {
          this.parseError.set('nx.imp.err.empty');
          return;
        }
        this.fileName.set(file.name);
        this.headers.set(Object.keys(rows[0]));
        this.rawRows.set(rows);
        this.mapping.set(this.autoMap(Object.keys(rows[0])));
        this.step.set('map');
      } catch {
        this.parseError.set('nx.imp.err.parse');
      } finally {
        this.parsing.set(false);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  /** Best-effort header matching so the common case needs no manual mapping at all. */
  private autoMap(headers: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    const taken = new Set<string>();
    for (const header of headers) {
      const normalized = header.trim().toLowerCase();
      const match = LEAD_FIELDS.find(f =>
        !taken.has(f.key) && f.aliases.some(a => a === normalized || normalized.includes(a)));
      if (match) {
        result[header] = match.key;
        taken.add(match.key);
      }
    }
    return result;
  }

  setMapping(header: string, field: string) {
    this.mapping.update(current => {
      const next = { ...current };
      // A lead field can only come from one column, so claiming it releases the previous one.
      if (field) {
        for (const key of Object.keys(next)) {
          if (next[key] === field) delete next[key];
        }
        next[header] = field;
      } else {
        delete next[header];
      }
      return next;
    });
  }

  hasNameMapping = computed(() => Object.values(this.mapping()).includes('name'));

  mappedFields = computed(() => {
    const used = new Set(Object.values(this.mapping()));
    return LEAD_FIELDS.filter(f => used.has(f.key));
  });

  parsedRows = computed<ParsedRow[]>(() => {
    const map = this.mapping();
    return this.rawRows().map((raw, index) => {
      const lead: Partial<Lead> = {};
      const errors: string[] = [];

      for (const [header, field] of Object.entries(map)) {
        const value = String(raw[header] ?? '').trim();
        if (!value) continue;
        this.assign(lead, field as keyof Lead, value, errors);
      }

      if (!lead.name) errors.push(this.i18n.t('nx.imp.row.noName'));

      // `+2` because row 1 is the header and spreadsheets are 1-indexed, so this matches what
      // the user sees in Excel when they go to fix a bad row.
      return { rowNumber: index + 2, lead, errors };
    });
  });

  private assign(lead: Partial<Lead>, field: keyof Lead, value: string, errors: string[]) {
    switch (field) {
      case 'score': {
        const score = Number(value);
        if (isNaN(score)) { errors.push(this.i18n.t('nx.imp.row.score', { value })); return; }
        lead.score = Math.max(0, Math.min(100, score));
        return;
      }
      case 'status':
        lead.status = this.parseEnum(STATUSES, value, 'status', errors);
        return;
      case 'priority':
        lead.priority = this.parseEnum(PRIORITIES, value, 'priority', errors);
        return;
      case 'temperature':
        lead.temperature = this.parseEnum(TEMPERATURES, value, 'temperature', errors);
        return;
      case 'qualification':
        lead.qualification = this.parseEnum(QUALIFICATIONS, value, 'qualification', errors);
        return;
      case 'source':
        lead.source = this.parseEnum(SOURCES, value, 'source', errors);
        return;
      default:
        (lead as Record<string, unknown>)[field] = value;
    }
  }

  /**
   * Resolves a spreadsheet cell onto one of the allowed values, recording a row error when it
   * matches none. An unrecognised value fails the row rather than silently defaulting, so a
   * mistyped column never quietly writes the wrong status onto every lead in the file.
   */
  private parseEnum<T extends string>(allowed: readonly T[], value: string, label: string, errors: string[]): T | undefined {
    const match = this.matchEnum(allowed, value);
    if (!match) errors.push(this.i18n.t('nx.imp.row.unknown', { field: this.i18n.t('nx.imp.f.' + label), value }));
    return match;
  }

  /** Case- and spacing-insensitive enum match, so "qualified" and "QUALIFIED" both land. */
  private matchEnum<T extends string>(allowed: readonly T[], value: string): T | undefined {
    const normalized = value.trim().toLowerCase();
    return allowed.find(a => a.toLowerCase() === normalized);
  }

  validRows = computed(() => this.parsedRows().filter(r => r.errors.length === 0));
  invalidRows = computed(() => this.parsedRows().filter(r => r.errors.length > 0));

  /** Bad rows first, so a user checking the preview sees what needs fixing without scrolling. */
  previewRows = computed(() =>
    [...this.invalidRows(), ...this.validRows()].slice(0, 10));

  cell(lead: Partial<Lead>, key: keyof Lead): string { const v = lead[key]; return v == null ? String() : String(v); }

  back() {
    if (this.step() === 'preview') this.step.set('map');
    else if (this.step() === 'map') this.step.set('upload');
  }

  runImport() {
    const rows = this.validRows();
    const imported = this.state.importLeads(rows.map(r => this.toNewLead(r.lead)));
    this.imported.emit({ imported, skipped: this.invalidRows().length });
    this.closed.emit();
  }

  /** Fills the fields `addLead` requires but an import file will not usually carry. */
  private toNewLead(partial: Partial<Lead>) {
    return {
      ...partial,
      name: partial.name!,
      companyName: partial.companyName ?? '',
      status: partial.status ?? 'New',
      qualification: partial.qualification ?? 'Pending',
      priority: partial.priority ?? 'Medium',
      score: partial.score ?? 0,
      temperature: partial.temperature ?? 'Cold',
      stage: partial.stage ?? 'New',
    } as Parameters<CrmStateService['addLead']>[0];
  }
}
