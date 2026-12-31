import { Component, DestroyRef, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  DataImportApi, ImportColumn, ImportEntityInfo, ImportJob, ImportPreview,
} from '../../services/domains/data-import.service';
import { PageComponent } from '../../kit/page.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { errorDetail } from '../bank/bank-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import {
  ENTITY_SECTIONS, EXPORT_PLACES, ImportSection, acceptedFile, entityOf, linkedRecords, missingColumns, sectionOf, sectionOfEntity,
  shownColumns, withMapping,
} from './data-import-core';

const MINE_KEY = 'bento.import.mine';
const ICON: Record<ImportSection, string> = {
  history: 'history', contacts: 'person', companies: 'apartment', tasks: 'task_alt', events: 'event', products: 'inventory_2', export: 'download',
};

/**
 * Data import: bringing contacts, companies, tasks, events and products in from a CSV or XLSX file.
 * A side menu lists the history of imports, one entry per kind of record, and where to export from.
 * A file goes through three steps on one screen: its columns are matched to Bento's fields, every line
 * is checked, then the lines that are right are imported. Nothing is created before the last step.
 */
@Component({
  selector: 'app-data-import',
  imports: [RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, EmptyStateComponent, SegmentedComponent],
  template: `
    <app-page [label]="'nx.dimp.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing">
      <div class="grid items-start gap-2 min-[1024px]:grid-cols-[232px_minmax(0,1fr)]">

        <nav class="card p-2" [attr.aria-label]="'nx.dimp.menu' | translate">
          <p class="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[.08em] text-faint">{{ 'nx.dimp.group.import' | translate }}</p>
          <div class="hscroll flex gap-1 min-[1024px]:flex-col">
            @for (s of importSections; track s) {
              <a class="flex h-9 flex-none items-center gap-2 rounded-[10px] px-3 text-[13px] no-underline"
                [class]="section() === s ? 'bg-black font-medium text-white' : 'text-black hover:bg-white'"
                [routerLink]="[]" [queryParams]="{ section: s === 'history' ? null : s }" [attr.aria-current]="section() === s ? 'page' : null">
                <app-icon [name]="icon[s]" [size]="18" /><span class="whitespace-nowrap">{{ ('nx.dimp.sec.' + s) | translate }}</span>
              </a>
            }
          </div>
          <p class="px-3 pb-1 pt-4 text-[11px] font-medium uppercase tracking-[.08em] text-faint">{{ 'nx.dimp.group.export' | translate }}</p>
          <a class="flex h-9 items-center gap-2 rounded-[10px] px-3 text-[13px] no-underline"
            [class]="section() === 'export' ? 'bg-black font-medium text-white' : 'text-black hover:bg-white'"
            [routerLink]="[]" [queryParams]="{ section: 'export' }" [attr.aria-current]="section() === 'export' ? 'page' : null">
            <app-icon [name]="icon.export" [size]="18" /><span>{{ 'nx.dimp.sec.export' | translate }}</span>
          </a>
        </nav>

        <div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          @switch (section()) {

            @case ('history') {
              <section class="card min-w-0 p-5">
                <h2 class="card-title">{{ 'nx.dimp.sec.history' | translate }}</h2>
                <div class="tile-white mt-3 flex gap-3 p-4">
                  <app-icon name="info" [size]="20" class="flex-none text-secondary" />
                  <div class="grid gap-2 text-[13px]">
                    <p>{{ 'nx.dimp.history.info1' | translate }}</p>
                    <p>{{ 'nx.dimp.history.info2' | translate }}</p>
                  </div>
                </div>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <app-segmented class="w-full min-[640px]:w-[280px]" [options]="ownerOptions()" [value]="mine() ? 'mine' : 'all'" (valueChange)="setMine($event === 'mine')" />
                  @if (loading()) { <span class="text-[12px] text-secondary" role="status">{{ 'nx.common.loading' | translate }}</span> }
                </div>

                @if (error()) {
                  <div class="tile-white mt-3 flex flex-wrap items-center gap-3 px-4 py-3" role="alert">
                    <span class="text-[13px]">{{ error() }}</span>
                    <button type="button" class="btn btn-surface btn-sm" (click)="loadJobs()">{{ 'nx.common.retry' | translate }}</button>
                  </div>
                } @else if (!jobs().length && !loading()) {
                  <app-empty-state icon="upload_file" [title]="'nx.dimp.history.emptyTitle' | translate" [text]="'nx.dimp.history.emptyText' | translate" />
                } @else if (jobs().length) {
                  <div class="hscroll relative mt-2">
                    <table class="ptable">
                      <thead>
                        <tr>
                          <th>{{ 'nx.dimp.col.owner' | translate }}</th>
                          <th>{{ 'nx.dimp.col.date' | translate }}</th>
                          <th>{{ 'nx.dimp.col.name' | translate }}</th>
                          <th class="t-num">{{ 'nx.dimp.col.lines' | translate }}</th>
                          <th class="t-num">{{ 'nx.dimp.col.linked' | translate }}</th>
                          <th class="t-num">{{ 'nx.dimp.col.duplicates' | translate }}</th>
                          <th class="t-num">{{ 'nx.dimp.col.errors' | translate }}</th>
                          <th><span class="sr-only">{{ 'nx.dimp.col.actions' | translate }}</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (j of jobs(); track j.id) {
                          <tr>
                            <td class="whitespace-nowrap">{{ j.ownerName || '—' }}</td>
                            <td class="num whitespace-nowrap t-muted">{{ date(j.createdAt) }}</td>
                            <td class="min-w-[180px]">
                              <span class="block max-w-[280px] truncate font-medium" [title]="j.fileName">{{ j.fileName }}</span>
                              <span class="flex flex-wrap items-center gap-1.5 text-[12px] text-secondary">
                                {{ ('nx.dimp.sec.' + sectionOfEntity(j.entity)) | translate }}
                                @if (j.status === 'UNDONE') { <span class="chip chip-neutral">{{ 'nx.dimp.removed' | translate }}</span> }
                                @else if (j.kept > 0) { <span class="chip chip-neutral">{{ 'nx.dimp.kept' | translate: { n: j.kept } }}</span> }
                              </span>
                            </td>
                            <td class="t-num">{{ j.totalRows }}</td>
                            <td class="t-num">{{ linked(j) }}</td>
                            <td class="t-num" [class.t-muted]="!j.duplicates">{{ j.duplicates }}</td>
                            <td class="t-num" [class.t-muted]="!j.errors">
                              @if (j.hasErrorFile) {
                                <button type="button" class="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-semibold text-danger underline" [disabled]="busy() === j.id"
                                  (click)="downloadErrors(j)" [attr.aria-label]="'nx.dimp.downloadErrors' | translate: { n: j.errors, file: j.fileName }">
                                  <app-icon name="download" [size]="16" />{{ j.errors }}</button>
                              } @else { {{ j.errors }} }
                            </td>
                            <td class="text-end">
                              @if (j.canUndo) {
                                <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy() === j.id" (click)="undo(j)"
                                  [attr.aria-label]="'nx.dimp.undo' | translate: { file: j.fileName }" [title]="'nx.dimp.undoHint' | translate"><app-icon name="delete" [size]="18" /></button>
                              }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </section>
            }

            @case ('export') {
              <section class="card min-w-0 p-5">
                <h2 class="card-title">{{ 'nx.dimp.sec.export' | translate }}</h2>
                <div class="tile-white mt-3 flex gap-3 p-4">
                  <app-icon name="info" [size]="20" class="flex-none text-secondary" />
                  <p class="text-[13px]">{{ 'nx.dimp.export.info' | translate }}</p>
                </div>
                <ul class="m-0 mt-3 grid list-none gap-1 p-0">
                  @for (p of exportPlaces(); track p.key) {
                    <li>
                      <a class="tile-white flex items-center justify-between gap-3 px-4 py-3 text-black no-underline" [routerLink]="p.route" [queryParams]="p.query ?? null">
                        <span class="min-w-0">
                          <span class="block text-[13px] font-medium">{{ ('nx.dimp.export.' + p.key) | translate }}</span>
                          <span class="block text-[12px] text-secondary">{{ ('nx.dimp.export.' + p.key + '.how') | translate }}</span>
                        </span>
                        <app-icon name="arrow_forward" [size]="18" class="flex-none text-secondary rtl:-scale-x-100" />
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }

            @default {
              <section class="card min-w-0 p-5">
                <h2 class="card-title">{{ ('nx.dimp.sec.' + section()) | translate }}</h2>

                <div class="tile-white mt-3 flex gap-3 p-4">
                  <app-icon name="info" [size]="20" class="flex-none text-secondary" />
                  <div class="grid gap-2 text-[13px]">
                    <p>{{ ('nx.dimp.intro.' + section()) | translate }}
                      <button type="button" class="border-0 bg-transparent p-0 font-medium text-black underline" [disabled]="!info()" (click)="helpOpen.set(true)">{{ 'nx.dimp.learnMore' | translate }}</button>
                    </p>
                    <!-- The Excel file first: it opens the same on every PC, whatever its list separator. -->
                    <p class="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <button type="button" class="btn btn-surface btn-sm" [disabled]="!info()" (click)="sample('xlsx')">
                        <app-icon name="table_view" [size]="18" />{{ 'nx.dimp.sampleXlsx' | translate }}</button>
                      <button type="button" class="inline-flex items-center gap-1.5 border-0 bg-transparent p-0 font-medium text-black underline" [disabled]="!info()" (click)="sample('csv')">
                        <app-icon name="description" [size]="18" />{{ 'nx.dimp.sampleCsv' | translate }}</button>
                    </p>
                  </div>
                </div>

                @if (entitiesError()) {
                  <div class="tile-white mt-3 flex flex-wrap items-center gap-3 px-4 py-3" role="alert">
                    <span class="text-[13px]">{{ entitiesError() }}</span>
                    <button type="button" class="btn btn-surface btn-sm" (click)="loadEntities()">{{ 'nx.common.retry' | translate }}</button>
                  </div>
                } @else if (info() && !info()!.allowed) {
                  <p class="mt-4 text-[13px] text-secondary" role="note">{{ 'nx.dimp.notAllowed' | translate }}</p>
                } @else if (done(); as job) {
                  <!-- After the import: what happened to the file. -->
                  <div class="mt-4" role="status">
                    <h3 class="text-[15px] font-medium">{{ 'nx.dimp.done.title' | translate: { file: job.fileName } }}</h3>
                    <div class="mt-3 grid gap-1 min-[640px]:grid-cols-3">
                      <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.done.created' | translate }}</p><p class="num text-[24px] font-medium">{{ job.created }}</p></div>
                      <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.check.duplicates' | translate }}</p><p class="num text-[24px] font-medium">{{ job.duplicates }}</p></div>
                      <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.check.errors' | translate }}</p><p class="num text-[24px] font-medium" [class.text-danger]="job.errors > 0">{{ job.errors }}</p></div>
                    </div>
                    @if (job.hasErrorFile) { <p class="mt-3 text-[13px]">{{ 'nx.dimp.done.errorsHint' | translate }}</p> }
                    <div class="mt-4 flex flex-wrap gap-1">
                      @if (job.hasErrorFile) {
                        <button type="button" class="btn btn-black" [disabled]="busy() === job.id" (click)="downloadErrors(job)"><app-icon name="download" [size]="18" />{{ 'nx.dimp.done.download' | translate }}</button>
                      }
                      <button type="button" class="btn btn-white" (click)="reset()">{{ 'nx.dimp.done.another' | translate }}</button>
                      <a class="btn btn-white no-underline" [routerLink]="[]" [queryParams]="{ section: null }">{{ 'nx.dimp.done.history' | translate }}</a>
                    </div>
                  </div>
                } @else {
                  <h3 class="mt-5 text-[15px] font-medium" id="dimp-choose">{{ 'nx.dimp.choose' | translate }}</h3>
                  <div class="mt-2 flex flex-wrap items-center gap-3">
                    <label class="btn btn-white cursor-pointer" [class.opacity-50]="checking() || running()">
                      <app-icon name="upload_file" [size]="18" />{{ (file() ? 'nx.dimp.chooseOther' : 'nx.dimp.chooseButton') | translate }}
                      <input #picker type="file" class="sr-only" accept=".csv,.xlsx,.xls,.tsv,.txt" aria-labelledby="dimp-choose" [disabled]="!info() || checking() || running()"
                        (change)="pick(picker.files?.[0]); picker.value = ''" />
                    </label>
                    @if (file(); as f) {
                      <span class="min-w-0 text-[13px]"><span class="font-medium">{{ f.name }}</span>
                        @if (preview(); as p) { <span class="num text-secondary"> · {{ 'nx.dimp.lines' | translate: { n: p.total } }}</span> }</span>
                    } @else {
                      <span class="text-[13px] text-secondary">{{ 'nx.dimp.noFile' | translate }}</span>
                    }
                    @if (checking()) { <span class="text-[12px] text-secondary" role="status">{{ 'nx.dimp.checking' | translate }}</span> }
                  </div>
                  @if (fileError()) { <p class="field-error mt-2" role="alert">{{ fileError() }}</p> }

                  @if (preview(); as p) {
                    <h3 class="mt-6 text-[15px] font-medium">{{ 'nx.dimp.map.title' | translate }}</h3>
                    <div class="hscroll relative mt-2">
                      <table class="ptable">
                        <thead><tr><th>{{ 'nx.dimp.map.field' | translate }}</th><th>{{ 'nx.dimp.map.column' | translate }}</th><th>{{ 'nx.dimp.map.first' | translate }}</th></tr></thead>
                        <tbody>
                          @for (c of columns(); track c.key) {
                            <tr>
                              <td class="whitespace-nowrap font-medium"><label [attr.for]="'dimp-map-' + c.key">{{ c.label }}@if (c.required) { <span class="text-danger" aria-hidden="true"> *</span><span class="sr-only"> ({{ 'nx.dimp.required' | translate }})</span> }</label></td>
                              <td>
                                <select class="field h-9 min-w-[180px] max-w-[260px] bg-white" [id]="'dimp-map-' + c.key" [disabled]="checking() || running()"
                                  [class.field-invalid]="c.required && mapping()[c.key] === undefined" (change)="map(c.key, $any($event.target).value)">
                                  <option value="" [selected]="mapping()[c.key] === undefined">{{ 'nx.dimp.map.skip' | translate }}</option>
                                  @for (h of p.headers; track $index) { <option [value]="$index" [selected]="mapping()[c.key] === $index">{{ h || ('nx.dimp.map.untitled' | translate: { n: $index + 1 }) }}</option> }
                                </select>
                              </td>
                              <td class="max-w-[240px] truncate t-muted">{{ firstValue(c) }}</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>

                    @if (missing().length) {
                      <p class="field-error mt-3" role="alert">{{ 'nx.dimp.map.missing' | translate: { fields: missingLabels() } }}</p>
                    } @else {
                      <h3 class="mt-6 text-[15px] font-medium">{{ 'nx.dimp.check.title' | translate }}</h3>
                      <div class="mt-2 grid gap-1 min-[640px]:grid-cols-3" [class.opacity-50]="checking()">
                        <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.check.ready' | translate }}</p><p class="num text-[24px] font-medium">{{ p.ready }}</p></div>
                        <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.check.duplicates' | translate }}</p><p class="num text-[24px] font-medium">{{ p.duplicates }}</p></div>
                        <div class="tile-white px-4 py-3"><p class="text-[12px] text-secondary">{{ 'nx.dimp.check.errors' | translate }}</p><p class="num text-[24px] font-medium" [class.text-danger]="p.errors > 0">{{ p.errors }}</p></div>
                      </div>
                      <div class="hscroll relative mt-2 max-h-[420px] overflow-y-auto" [class.opacity-50]="checking()">
                        <table class="ptable">
                          <thead>
                            <tr><th class="t-num">{{ 'nx.dimp.check.line' | translate }}</th><th>{{ 'nx.dimp.check.state' | translate }}</th>
                              @for (c of shown(); track c.key) { <th>{{ c.label }}</th> }</tr>
                          </thead>
                          <tbody>
                            @for (r of p.rows; track r.line) {
                              <tr>
                                <td class="t-num">{{ r.line }}</td>
                                <td class="min-w-[200px]">
                                  <span class="chip" [class]="r.status === 'READY' ? 'chip-pos' : r.status === 'ERROR' ? 'chip-neg' : 'chip-neutral'">{{ ('nx.dimp.status.' + r.status) | translate }}</span>
                                  @if (r.message) { <span class="mt-1 block text-[12px]" [class]="r.status === 'ERROR' ? 'text-danger' : 'text-secondary'">{{ r.message }}</span> }
                                </td>
                                @for (c of shown(); track c.key) { <td class="max-w-[200px] truncate">{{ r.values[c.key] }}</td> }
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                      @if (p.rows.length < p.total) { <p class="mt-2 text-[12px] text-secondary">{{ 'nx.dimp.check.partial' | translate: { shown: p.rows.length, total: p.total } }}</p> }
                      @if (p.errors > 0) { <p class="mt-2 text-[12px] text-secondary">{{ 'nx.dimp.check.errorsHint' | translate }}</p> }
                    }

                    <div class="mt-4 flex flex-wrap justify-end gap-1">
                      <button type="button" class="btn btn-white" [disabled]="running()" (click)="reset()">{{ 'nx.common.cancel' | translate }}</button>
                      <button type="button" class="btn btn-black" [disabled]="!canRun()" (click)="run()">
                        {{ (running() ? 'nx.dimp.running' : 'nx.dimp.run') | translate: { n: p.ready } }}</button>
                    </div>
                  }
                }
              </section>
            }
          }
        </div>
      </div>
    </app-page>

    @if (helpOpen() && info(); as i) {
      <app-dialog [open]="true" [width]="640" [title]="'nx.dimp.help.title' | translate: { what: (('nx.dimp.sec.' + section()) | translate) }"
        [subtitle]="'nx.dimp.help.subtitle' | translate" [closeLabel]="'nx.common.close' | translate" (closed)="helpOpen.set(false)">
        <div class="hscroll relative max-h-[60dvh] overflow-y-auto">
          <table class="ptable">
            <thead><tr><th>{{ 'nx.dimp.help.column' | translate }}</th><th>{{ 'nx.dimp.help.required' | translate }}</th><th>{{ 'nx.dimp.help.holds' | translate }}</th></tr></thead>
            <tbody>
              @for (c of i.columns; track c.key) {
                <tr>
                  <td class="whitespace-nowrap font-medium">{{ c.label }}</td>
                  <td>{{ (c.required ? 'nx.dimp.yes' : 'nx.dimp.no') | translate }}</td>
                  <td>{{ holds(c) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="mt-4 flex justify-end"><button type="button" class="btn btn-black" (click)="helpOpen.set(false)">{{ 'nx.common.close' | translate }}</button></div>
      </app-dialog>
    }
  `,
})
export class DataImportComponent implements OnInit {
  private api = inject(DataImportApi);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  protected readonly icon = ICON;
  protected readonly importSections: ImportSection[] = ['history', ...ENTITY_SECTIONS.map(s => s.section)];
  protected readonly sectionOfEntity = sectionOfEntity;
  protected readonly linked = linkedRecords;

  readonly section = signal<ImportSection>('history');

  // What can be imported
  private readonly entities = signal<ImportEntityInfo[]>([]);
  protected readonly entitiesError = signal('');
  protected readonly info = computed(() => {
    const entity = entityOf(this.section());
    return this.entities().find(e => e.entity === entity) ?? null;
  });
  protected readonly columns = computed<ImportColumn[]>(() => this.info()?.columns ?? []);
  protected readonly helpOpen = signal(false);

  // History
  protected readonly jobs = signal<ImportJob[]>([]);
  protected readonly mine = signal(stored());
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  /** The import a download or an undo is running for. */
  protected readonly busy = signal('');
  private jobsSeq = 0;

  // The file being imported
  protected readonly file = signal<File | null>(null);
  protected readonly preview = signal<ImportPreview | null>(null);
  protected readonly mapping = signal<Record<string, number>>({});
  protected readonly checking = signal(false);
  protected readonly running = signal(false);
  protected readonly fileError = signal('');
  protected readonly done = signal<ImportJob | null>(null);
  private checkSeq = 0;

  protected readonly missing = computed(() => missingColumns(this.columns(), this.mapping()));
  protected readonly missingLabels = computed(() => this.missing().map(c => c.label).join(', '));
  protected readonly shown = computed(() => shownColumns(this.columns(), this.preview()?.mapping ?? {}));
  protected readonly canRun = computed(() => {
    const p = this.preview();
    return !!p && p.ready > 0 && !this.missing().length && !this.checking() && !this.running();
  });

  protected readonly ownerOptions = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return [{ value: 'mine', label: this.i18n.t('nx.dimp.owner.mine') }, { value: 'all', label: this.i18n.t('nx.dimp.owner.all') }];
  });

  protected readonly exportPlaces = computed(() =>
    EXPORT_PLACES.filter(p => !p.authorities.length || p.authorities.some(a => this.state.hasAuthority(a))));

  /** The number of imports listed, as the page's figure. */
  protected readonly hero = computed(() => {
    this.i18n.currentLang();
    const n = this.jobs().length;
    return { figure: String(n), trailing: ' ' + this.i18n.t(n === 1 ? 'nx.dimp.hero.one' : 'nx.dimp.hero.many') };
  });

  constructor() {
    // Column titles, choices and messages are written in the language of the page.
    effect(() => {
      this.i18n.currentLang();
      untracked(() => {
        void this.loadEntities();
        if (this.file() && !this.done()) void this.check(true);
      });
    });
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('nx.dimp.title'));
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(q => {
      const next = sectionOf(q.get('section'));
      if (next !== this.section()) {
        this.section.set(next);
        this.helpOpen.set(false);
        this.reset();
      }
      // The list also feeds the page's figure, whatever the section.
      void this.loadJobs();
    });
  }

  // ── What can be imported ──

  async loadEntities(): Promise<void> {
    this.entitiesError.set('');
    try {
      this.entities.set(await firstValueFrom(this.api.entities(this.i18n.currentLang())) ?? []);
    } catch (e) {
      this.entitiesError.set(errorDetail(e) || this.i18n.t('nx.dimp.loadError'));
    }
  }

  /** What a column may hold, for the help dialog. */
  protected holds(c: ImportColumn): string {
    if (c.choices.length) return this.i18n.t('nx.dimp.kind.CHOICE', { values: c.choices.join(', ') });
    return this.i18n.t('nx.dimp.kind.' + c.kind);
  }

  async sample(format: 'csv' | 'xlsx'): Promise<void> {
    const entity = entityOf(this.section());
    if (!entity) return;
    try {
      const blob = await firstValueFrom(this.api.sample(entity, format, this.i18n.currentLang()));
      saveBlob(blob, `bento-${this.section()}.${format}`);
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.dimp.loadError'), { type: 'error' });
    }
  }

  // ── History ──

  async loadJobs(): Promise<void> {
    const run = ++this.jobsSeq;
    this.loading.set(true);
    this.error.set('');
    try {
      const jobs = await firstValueFrom(this.api.list(this.mine()));
      if (run === this.jobsSeq) this.jobs.set(jobs ?? []);
    } catch (e) {
      if (run === this.jobsSeq) this.error.set(errorDetail(e) || this.i18n.t('nx.dimp.loadError'));
    } finally {
      if (run === this.jobsSeq) this.loading.set(false);
    }
  }

  setMine(mine: boolean): void {
    if (mine === this.mine()) return;
    this.mine.set(mine);
    try { localStorage.setItem(MINE_KEY, mine ? '1' : '0'); } catch { /* private mode: the choice lasts for the visit */ }
    void this.loadJobs();
  }

  protected date(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  }

  async downloadErrors(job: ImportJob): Promise<void> {
    this.busy.set(job.id);
    try {
      const blob = await firstValueFrom(this.api.errorFile(job.id));
      saveBlob(blob, job.fileName.replace(/\.[A-Za-z0-9]{1,5}$/, '') + '-errors.csv');
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.dimp.loadError'), { type: 'error' });
    } finally {
      this.busy.set('');
    }
  }

  /** Removes the records an import created, after the person confirms. */
  async undo(job: ImportJob): Promise<void> {
    const n = linkedRecords(job);
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.dimp.undo.title', { file: job.fileName }),
      message: this.i18n.t('nx.dimp.undo.message', { n }),
      confirmLabel: this.i18n.t('nx.dimp.undo.confirm', { n }),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(job.id);
    try {
      const after = await firstValueFrom(this.api.undo(job.id, this.i18n.currentLang()));
      this.jobs.update(list => list.map(j => j.id === after.id ? after : j));
      this.toast.show(this.i18n.t(after.kept > 0 ? 'nx.dimp.undo.partial' : 'nx.dimp.undo.done', { n: n - linkedRecords(after), kept: after.kept }),
        { type: after.kept > 0 ? 'warning' : 'success' });
    } catch (e) {
      this.toast.show(errorDetail(e) || this.i18n.t('nx.dimp.undo.error'), { type: 'error' });
    } finally {
      this.busy.set('');
    }
  }

  // ── Importing a file ──

  pick(file: File | null | undefined): void {
    if (!file) return;
    this.done.set(null);
    this.preview.set(null);
    this.mapping.set({});
    if (!acceptedFile(file.name)) {
      this.file.set(null);
      this.fileError.set(this.i18n.t('nx.dimp.badType'));
      return;
    }
    this.file.set(file);
    void this.check(false);
  }

  /** A field now comes from another column of the file (or from none): the lines are checked again. */
  map(key: string, value: string): void {
    this.mapping.update(m => withMapping(m, key, value === '' ? null : Number(value)));
    if (!this.missing().length) void this.check(true);
  }

  protected firstValue(c: ImportColumn): string {
    const i = this.mapping()[c.key];
    return i === undefined ? '' : this.preview()?.firstRow[i] ?? '';
  }

  /** Has the server read the file through the column choices; the first time, the server matches the titles itself. */
  private async check(withMapping: boolean): Promise<void> {
    const entity = entityOf(this.section());
    const file = this.file();
    if (!entity || !file) return;
    const run = ++this.checkSeq;
    this.checking.set(true);
    this.fileError.set('');
    try {
      const p = await firstValueFrom(this.api.preview(entity, file, withMapping ? this.mapping() : null, this.i18n.currentLang()));
      if (run !== this.checkSeq) return;
      this.preview.set(p);
      this.mapping.set(p.mapping ?? {});
    } catch (e) {
      if (run !== this.checkSeq) return;
      this.fileError.set(errorDetail(e) || this.i18n.t('nx.dimp.checkError'));
      if (!withMapping) {
        this.file.set(null);
        this.preview.set(null);
      }
    } finally {
      if (run === this.checkSeq) this.checking.set(false);
    }
  }

  async run(): Promise<void> {
    const entity = entityOf(this.section());
    const file = this.file();
    if (!entity || !file || !this.canRun()) return;
    this.running.set(true);
    this.fileError.set('');
    try {
      const job = await firstValueFrom(this.api.run(entity, file, this.mapping(), this.i18n.currentLang()));
      this.done.set(job);
      void this.loadJobs();
      this.file.set(null);
      this.preview.set(null);
      this.toast.show(this.i18n.t('nx.dimp.done.toast', { n: job.created }), { type: job.errors > 0 ? 'warning' : 'success' });
    } catch (e) {
      this.fileError.set(errorDetail(e) || this.i18n.t('nx.dimp.runError'));
    } finally {
      this.running.set(false);
    }
  }

  reset(): void {
    this.checkSeq++;
    this.file.set(null);
    this.preview.set(null);
    this.mapping.set({});
    this.fileError.set('');
    this.done.set(null);
    this.checking.set(false);
  }

  private open(section: ImportSection): Promise<boolean> {
    return this.router.navigate([], { relativeTo: this.route, queryParams: { section: section === 'history' ? null : section } });
  }

  // Voice commands of the import page (voice/commands/data-import.commands.ts) act through these.
  private voiceActions = this.destroyRef.onDestroy(inject(VoiceRegistry).provide({
    'import.section': async section => { await this.open(sectionOf(String(section))); },
    'import.owner': async mine => {
      await this.open('history');
      this.setMine(!!mine);
    },
    'import.sample': async (section, format) => {
      await this.open(sectionOf(String(section)));
      if (!this.entities().length) await this.loadEntities();
      await this.sample(format === 'xlsx' ? 'xlsx' : 'csv');
    },
    'import.help': async section => {
      await this.open(sectionOf(String(section)));
      this.helpOpen.set(true);
    },
    'import.run': async () => {
      if (!this.preview()) throw new VoiceError('nx.dimp.voice.noFile');
      if (!this.canRun()) throw new VoiceError('nx.dimp.voice.notReady');
      await this.run();
    },
    'import.cancel': () => this.reset(),
  }));
}

function stored(): boolean {
  try { return localStorage.getItem(MINE_KEY) !== '0'; } catch { return true; }
}
