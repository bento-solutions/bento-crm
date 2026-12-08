import { Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ApiService } from '../../services/api.service';
import { ClosingApi, FiscalYear } from '../../services/domains/closing.service';
import {
  Bilan, BilanSection, Cpc, StatementsApi, fiscalYearOf, fiscalYearRange, plainAmount, rubricRange, rowRange, yearChoices,
} from '../../services/domains/statements.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { isoDate } from '../../shared/ledger.util';
import { errorDetail } from './ledger-labels';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import type { VoicePeriod } from '../../voice/voice-parser';

type Kind = 'bilan' | 'cpc';

/** What a click on a rubric asks the page for: the general ledger on that account range. */
export interface LedgerRangeRequest {
  from: string;
  to: string;
  accountFrom: string;
  accountTo: string;
}

/** One displayed line of a bilan side. */
interface BilanLine {
  kind: 'section' | 'row' | 'total';
  code?: string | null;
  label: string;
  gross?: number | null;
  amortProv?: number | null;
  net?: number | null;
  netPrior?: number | null;
  range: { from: string; to: string } | null;
}

/** One displayed line of the CPC: a section heading, a rubric, a section total, or a result (III, VI…). */
interface CpcLine {
  kind: 'section' | 'row' | 'total' | 'result';
  code?: string | null;
  label: string;
  current?: number | null;
  prior?: number | null;
  range: { from: string; to: string } | null;
}

const num = (v: unknown): number => Number(v) || 0;

function bilanLines(sections: BilanSection[] | null | undefined): BilanLine[] {
  const out: BilanLine[] = [];
  for (const s of sections ?? []) {
    const rows = s.rows ?? [];
    const t = s.total ?? {
      gross: s.totalGross ?? rows.reduce((a, r) => a + num(r.gross), 0),
      amortProv: s.totalAmortProv ?? rows.reduce((a, r) => a + num(r.amortProv), 0),
      net: s.totalNet ?? rows.reduce((a, r) => a + num(r.net), 0),
      netPrior: s.totalNetPrior ?? rows.reduce((a, r) => a + num(r.netPrior), 0),
    };
    if (!rows.length) {
      out.push({ kind: 'row', code: s.code, label: s.label, ...t, range: rubricRange(s.code) });
      continue;
    }
    out.push({ kind: 'section', code: s.code, label: s.label, range: rubricRange(s.code) });
    for (const r of rows) out.push({ kind: 'row', ...r, range: rowRange(r) });
    out.push({ kind: 'total', label: s.label, ...t, range: null });
  }
  return out;
}

function cpcLines(c: Cpc | null): CpcLine[] {
  if (!c) return [];
  const out: CpcLine[] = [];
  if (c.sections?.length) {
    for (const s of c.sections) {
      const rows = s.rows ?? [];
      const code = s.code ?? s.key;
      const current = s.total ?? s.current ?? rows.reduce((a, r) => a + num(r.current), 0);
      const prior = s.totalPrior ?? s.prior ?? rows.reduce((a, r) => a + num(r.prior), 0);
      if (!rows.length) {
        out.push({ kind: 'result', code, label: s.label, current, prior, range: null });
        continue;
      }
      out.push({ kind: 'section', code, label: s.label, range: null });
      for (const r of rows) out.push({ kind: 'row', code: r.code, label: r.label, current: r.current, prior: r.prior, range: rowRange(r) });
      out.push({ kind: 'total', code, label: s.label, current, prior, range: null });
    }
    return out;
  }
  for (const r of c.rows ?? []) {
    const k = (r.kind ?? 'ROW').toUpperCase();
    const kind: CpcLine['kind'] = k === 'RESULT' || k === 'SUBTOTAL' ? 'result' : k === 'SECTION' || k === 'TOTAL' ? 'total' : 'row';
    out.push({ kind, code: r.code, label: r.label, current: r.current, prior: r.prior, range: kind === 'row' ? rowRange(r) : null });
  }
  return out;
}

/**
 * General Ledger → Financial statements: the bilan (Actif / Passif) and the CPC in the CGNC
 * format, for a fiscal year, with the prior year beside it. Rubric labels come from the API in
 * French and stay as they are in every language. A rubric opens the general ledger on its accounts.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-statements',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent, SegmentedComponent, ToggleComponent],
  template: `
    <section class="card flex flex-wrap items-end gap-2 px-5 py-4 print:hidden">
      <label class="w-full min-w-0 min-[640px]:w-44"><span class="field-label">{{ 'ledger.statements.year' | translate }}</span>
        <select class="field" [ngModel]="year()" (ngModelChange)="setYear($event)">
          @for (y of years(); track y.year) { <option [ngValue]="y.year">{{ yearLabel(y) }}</option> }
        </select></label>
      <div class="w-full min-w-0 min-[640px]:w-56">
        <span class="field-label">{{ 'ledger.statements.statement' | translate }}</span>
        <app-segmented [options]="kindOptions()" [value]="kind()" (valueChange)="setKind($event === 'cpc' ? 'cpc' : 'bilan')" />
      </div>
      @if (kind() === 'bilan') {
        <label class="w-full min-w-0 min-[640px]:w-44"><span class="field-label">{{ 'ledger.statements.asOf' | translate }}</span>
          <input type="date" class="field num" [ngModel]="asOf()" (ngModelChange)="asOf.set($event || ''); load()" /></label>
      } @else {
        <label class="w-full min-w-0 min-[640px]:w-44"><span class="field-label">{{ 'ledger.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="cpcFrom()" (ngModelChange)="cpcFrom.set($event || ''); load()" /></label>
        <label class="w-full min-w-0 min-[640px]:w-44"><span class="field-label">{{ 'ledger.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="cpcTo()" (ngModelChange)="cpcTo.set($event || ''); load()" /></label>
      }
      <div class="flex h-[42px] items-center gap-2 text-[13px]">
        <app-toggle [checked]="comparative()" (checkedChange)="comparative.set($event); load()" [label]="'ledger.statements.compare' | translate" />
        <span aria-hidden="true">{{ 'ledger.statements.compare' | translate }}</span>
      </div>
      <div class="ms-auto flex flex-wrap gap-1">
        <button type="button" class="btn btn-white" [disabled]="busy() || !hasData()" (click)="downloadExcel()"><app-icon name="download" [size]="18" />{{ 'ledger.statements.downloadExcel' | translate }}</button>
        <button type="button" class="btn btn-white" [disabled]="!hasData()" (click)="print()"><app-icon name="print" [size]="18" />{{ 'ledger.statements.print' | translate }}</button>
      </div>
    </section>

    <div class="hidden print:mb-3 print:block">
      <div class="text-[13px] text-secondary">{{ orgName() }}</div>
      <h2 class="text-[20px] font-semibold">{{ title() }}</h2>
    </div>

    @if (kind() === 'bilan' && bilan(); as b) {
      @if (!b.balanced) {
        <p class="tile flex items-start gap-2 px-4 py-3 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" />
          <span>{{ 'ledger.statements.unbalanced' | translate: { actif: money(b.totalActif), passif: money(b.totalPassif) } }}</span></p>
      }
      @if (b.warnings?.length) {
        <div class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status"><span class="text-conf-mid"><app-icon name="warning" [size]="18" /></span>
          <div class="min-w-0">
            <div class="font-medium">{{ 'ledger.statements.warningsTitle' | translate }}</div>
            <ul class="m-0 mt-1 grid list-none gap-0.5 p-0">
              @for (w of b.warnings; track w.accountCode) {
                <li><span class="num">{{ w.accountCode }}</span>@if (w.accountName) { · {{ w.accountName }} } · <span class="num">{{ money(w.balance) }}</span> — {{ w.message }}</li>
              }
            </ul>
          </div>
        </div>
      }

      <div class="grid grid-cols-1 items-start gap-2 min-[1760px]:grid-cols-2 print:grid-cols-1">
        <!-- Actif -->
        <section class="card break-inside-avoid px-3 pb-4 pt-4">
          <div class="flex flex-wrap items-baseline gap-3 px-2 pb-3">
            <h3 class="card-title">{{ 'ledger.statements.actif' | translate }}</h3>
            <span class="ms-auto text-[12px] text-secondary">{{ 'ledger.statements.asOfDate' | translate: { date: date(b.asOf) } }} · {{ 'ledger.statements.inMad' | translate }}</span>
          </div>
          <div class="hscroll">
            <table class="ptable [&_td]:py-2">
              <thead><tr>
                <th>{{ 'ledger.statements.rubric' | translate }}</th>
                <th class="text-end">{{ 'ledger.statements.gross' | translate }}</th>
                <th class="text-end">{{ 'ledger.statements.amortProv' | translate }}</th>
                <th class="text-end">{{ 'ledger.statements.net' | translate }}</th>
                @if (b.priorAsOf || comparative()) { <th class="text-end">{{ 'ledger.statements.netPrior' | translate }}</th> }
              </tr></thead>
              <tbody>
                @for (l of actif(); track $index) {
                  <tr [class]="lineClass(l.kind)">
                    @if (l.kind === 'section') {
                      <td [attr.colspan]="actifCols()" class="pt-4 font-medium">{{ l.label }}</td>
                    } @else {
                      <td class="min-w-48" [class.ps-6]="l.kind === 'row'">
                        @if (l.kind === 'total') { {{ 'ledger.statements.totalOf' | translate: { label: l.label } }} }
                        @else if (l.range) {
                          <button type="button" class="cursor-pointer border-0 bg-transparent p-0 text-start hover:underline print:no-underline" (click)="openRange(l.range)" [title]="'ledger.statements.openLedger' | translate">
                            @if (l.code) { <span class="num me-1 text-secondary">{{ l.code }}</span> }{{ l.label }}</button>
                        } @else { @if (l.code) { <span class="num me-1 text-secondary">{{ l.code }}</span> }{{ l.label }} }
                      </td>
                      <td class="t-num whitespace-nowrap">{{ amount(l.gross) }}</td>
                      <td class="t-num whitespace-nowrap">{{ amount(l.amortProv) }}</td>
                      <td class="t-num whitespace-nowrap">{{ amount(l.net) }}</td>
                      @if (b.priorAsOf || comparative()) { <td class="t-num t-muted whitespace-nowrap">{{ amount(l.netPrior) }}</td> }
                    }
                  </tr>
                }
                <tr class="bg-white font-semibold">
                  <td>{{ 'ledger.statements.totalActif' | translate }}</td>
                  <td></td><td></td>
                  <td class="t-num whitespace-nowrap">{{ amount(b.totalActif) }}</td>
                  @if (b.priorAsOf || comparative()) { <td class="t-num whitespace-nowrap">{{ amount(b.totalActifPrior) }}</td> }
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Passif -->
        <section class="card break-inside-avoid px-3 pb-4 pt-4">
          <div class="flex flex-wrap items-baseline gap-3 px-2 pb-3">
            <h3 class="card-title">{{ 'ledger.statements.passif' | translate }}</h3>
            <span class="ms-auto text-[12px] text-secondary">{{ 'ledger.statements.asOfDate' | translate: { date: date(b.asOf) } }} · {{ 'ledger.statements.inMad' | translate }}</span>
          </div>
          <div class="hscroll">
            <table class="ptable [&_td]:py-2">
              <thead><tr>
                <th>{{ 'ledger.statements.rubric' | translate }}</th>
                <th class="text-end">{{ 'ledger.statements.net' | translate }}</th>
                @if (b.priorAsOf || comparative()) { <th class="text-end">{{ 'ledger.statements.netPrior' | translate }}</th> }
              </tr></thead>
              <tbody>
                @for (l of passif(); track $index) {
                  <tr [class]="lineClass(l.kind)">
                    @if (l.kind === 'section') {
                      <td [attr.colspan]="passifCols()" class="pt-4 font-medium">{{ l.label }}</td>
                    } @else {
                      <td class="min-w-48" [class.ps-6]="l.kind === 'row'">
                        @if (l.kind === 'total') { {{ 'ledger.statements.totalOf' | translate: { label: l.label } }} }
                        @else if (l.range) {
                          <button type="button" class="cursor-pointer border-0 bg-transparent p-0 text-start hover:underline print:no-underline" (click)="openRange(l.range)" [title]="'ledger.statements.openLedger' | translate">
                            @if (l.code) { <span class="num me-1 text-secondary">{{ l.code }}</span> }{{ l.label }}</button>
                        } @else { @if (l.code) { <span class="num me-1 text-secondary">{{ l.code }}</span> }{{ l.label }} }
                      </td>
                      <td class="t-num whitespace-nowrap">{{ amount(l.net) }}</td>
                      @if (b.priorAsOf || comparative()) { <td class="t-num t-muted whitespace-nowrap">{{ amount(l.netPrior) }}</td> }
                    }
                  </tr>
                }
                <tr class="bg-white font-semibold">
                  <td>{{ 'ledger.statements.totalPassif' | translate }}</td>
                  <td class="t-num whitespace-nowrap">{{ amount(b.totalPassif) }}</td>
                  @if (b.priorAsOf || comparative()) { <td class="t-num whitespace-nowrap">{{ amount(b.totalPassifPrior) }}</td> }
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    } @else if (kind() === 'cpc' && cpc(); as c) {
      <section class="card break-inside-avoid px-3 pb-4 pt-4">
        <div class="flex flex-wrap items-baseline gap-3 px-2 pb-3">
          <h3 class="card-title">{{ 'ledger.statements.cpcTitle' | translate }}</h3>
          <span class="num ms-auto text-[12px] text-secondary">{{ date(c.from) }} – {{ date(c.to) }} · {{ 'ledger.statements.inMad' | translate }}</span>
        </div>
        <div class="hscroll">
          <table class="ptable [&_td]:py-2">
            <thead><tr>
              <th>{{ 'ledger.statements.rubric' | translate }}</th>
              <th class="text-end">{{ 'ledger.statements.current' | translate }}</th>
              @if (showPrior()) { <th class="text-end">{{ 'ledger.statements.prior' | translate }}</th> }
            </tr></thead>
            <tbody>
              @for (l of cpcRows(); track $index) {
                <tr [class]="lineClass(l.kind)">
                  @if (l.kind === 'section') {
                    <td [attr.colspan]="showPrior() ? 3 : 2" class="pt-4 font-medium">@if (l.code) { <span class="me-1">{{ l.code }}.</span> }{{ l.label }}</td>
                  } @else {
                    <td class="min-w-48" [class.ps-6]="l.kind === 'row'">
                      @if (l.kind === 'total') { {{ 'ledger.statements.totalOf' | translate: { label: (l.code ? l.code + '. ' : '') + l.label } }} }
                      @else if (l.range) {
                        <button type="button" class="cursor-pointer border-0 bg-transparent p-0 text-start hover:underline print:no-underline" (click)="openRange(l.range)" [title]="'ledger.statements.openLedger' | translate">
                          @if (l.code) { <span class="num me-1 text-secondary">{{ l.code }}</span> }{{ l.label }}</button>
                      } @else { @if (l.code) { <span class="me-1" [class]="l.kind === 'row' ? 'num text-secondary' : ''">{{ l.code }}@if (l.kind === 'result') {.}</span> }{{ l.label }} }
                    </td>
                    <td class="t-num whitespace-nowrap" [class.text-danger]="l.kind === 'result' && (l.current ?? 0) < 0">{{ amount(l.current) }}</td>
                    @if (showPrior()) { <td class="t-num t-muted whitespace-nowrap">{{ amount(l.prior) }}</td> }
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else {
      <section class="card px-5 py-4">
        <app-empty-state icon="account_balance" [title]="(loading() ? 'ledger.loading' : 'ledger.statements.emptyTitle') | translate"
                         [text]="loading() ? '' : ('ledger.statements.emptyText' | translate)" />
      </section>
    }
  `,
})
export class LedgerStatementsComponent implements OnInit {
  private api = inject(StatementsApi);
  private closing = inject(ClosingApi);
  private files = inject(ApiService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  /** A rubric was clicked: the page opens the general ledger on its account range. */
  openLedger = output<LedgerRangeRequest>();

  kind = signal<Kind>('bilan');
  years = signal<FiscalYear[]>([]);
  startMonth = signal(1);
  year = signal(new Date().getFullYear());
  asOf = signal('');
  cpcFrom = signal('');
  cpcTo = signal('');
  comparative = signal(true);

  bilan = signal<Bilan | null>(null);
  cpc = signal<Cpc | null>(null);
  loading = signal(true);
  busy = signal(false);

  actif = computed(() => bilanLines(this.bilan()?.actif));
  passif = computed(() => bilanLines(this.bilan()?.passif));
  cpcRows = computed(() => cpcLines(this.cpc()));
  actifCols = computed(() => (this.bilan()?.priorAsOf || this.comparative()) ? 5 : 4);
  passifCols = computed(() => (this.bilan()?.priorAsOf || this.comparative()) ? 3 : 2);
  showPrior = computed(() => this.comparative() || !!this.cpc()?.priorFrom);
  hasData = computed(() => this.kind() === 'bilan' ? !!this.bilan() : !!this.cpc());
  orgName = computed(() => this.state.organization()?.name ?? '');
  /** The fiscal year's first and last days. */
  range = computed(() => fiscalYearRange(this.year(), this.startMonth(), this.years().find(y => y.year === this.year())));
  title = computed(() => {
    if (this.kind() === 'bilan') {
      return this.i18n.t('ledger.statements.bilanTitle', { date: this.date(this.bilan()?.asOf ?? (this.asOf() || this.range().to)) });
    }
    const c = this.cpc();
    return `${this.i18n.t('ledger.statements.cpcTitle')} — ${this.date(c?.from ?? this.range().from)} – ${this.date(c?.to ?? this.range().to)}`;
  });

  ngOnInit(): void {
    const today = isoDate(new Date());
    this.closing.settings().subscribe({
      next: s => {
        this.startMonth.set(s?.fiscalYearStartMonth || 1);
        this.loadYears(today);
      },
      error: () => this.loadYears(today),
    });
  }

  private loadYears(today: string): void {
    this.closing.years().subscribe({
      next: list => this.initYears(list, today),
      error: () => this.initYears([], today),
    });
  }

  private initYears(list: FiscalYear[] | null, today: string): void {
    const current = fiscalYearOf(today, this.startMonth(), list ?? []);
    this.years.set(yearChoices(list, current));
    this.year.set(current);
    this.ready.set(true);
    this.load();
  }

  yearLabel(y: FiscalYear): string {
    const r = fiscalYearRange(y.year, this.startMonth(), y);
    const label = r.from.slice(5) === '01-01' ? String(y.year) : `${y.year}/${y.year + 1}`;
    return y.status === 'CLOSED' ? `${label} · ${this.i18n.t('ledger.closing.yearStatusName.CLOSED')}` : label;
  }

  setYear(y: number): void {
    this.year.set(Number(y));
    this.asOf.set('');
    this.cpcFrom.set('');
    this.cpcTo.set('');
    this.load();
  }

  setKind(k: Kind): void {
    if (k === this.kind()) return;
    this.kind.set(k);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const done = () => this.loading.set(false);
    if (this.kind() === 'bilan') {
      this.bilan.set(null);
      this.api.bilan(this.year(), this.asOf() || null, this.comparative()).subscribe({
        next: b => { this.bilan.set(b); done(); },
        error: e => { done(); this.fail(e); },
      });
    } else {
      this.cpc.set(null);
      this.api.cpc(this.year(), this.cpcFrom() || null, this.cpcTo() || null, this.comparative()).subscribe({
        next: c => { this.cpc.set(c); done(); },
        error: e => { done(); this.fail(e); },
      });
    }
  }

  downloadExcel(): void {
    this.busy.set(true);
    const bilan = this.kind() === 'bilan';
    const call = bilan
      ? this.api.bilanXlsx(this.year(), this.asOf() || null, this.comparative())
      : this.api.cpcXlsx(this.year(), this.cpcFrom() || null, this.cpcTo() || null, this.comparative());
    const name = bilan
      ? `bilan-${this.bilan()?.asOf ?? this.year()}.xlsx`
      : `cpc-${this.cpc()?.from ?? this.year()}-${this.cpc()?.to ?? ''}.xlsx`.replace('-.xlsx', '.xlsx');
    call.subscribe({
      next: blob => { this.busy.set(false); this.files.downloadBlob(blob, name); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  print(): void {
    window.print();
  }

  /** The general ledger on a rubric's accounts, over the statement's period. */
  openRange(r: { from: string; to: string }): void {
    const period = this.kind() === 'bilan'
      ? { from: this.range().from, to: this.bilan()?.asOf ?? this.range().to }
      : { from: this.cpc()?.from ?? this.range().from, to: this.cpc()?.to ?? this.range().to };
    this.openLedger.emit({ ...period, accountFrom: r.from, accountTo: r.to });
  }

  /** A statement amount: blank when the API left it out, so liability rows show no gross column. */
  amount(v: number | null | undefined): string {
    return plainAmount(v);
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  kindOptions = computed<SegOption[]>(() => [
    { value: 'bilan', label: this.i18n.t('ledger.statements.bilan') },
    { value: 'cpc', label: this.i18n.t('ledger.statements.cpc') },
  ]);

  /** Section heading, rubric, section total (grey band) or result line (white band). */
  lineClass(kind: 'section' | 'row' | 'total' | 'result'): string {
    return kind === 'total' ? 'bg-tile font-semibold' : kind === 'result' ? 'bg-white font-semibold' : '';
  }

  /** The fiscal years are known: a spoken year can be checked against them. */
  private ready = signal(false);
  private async settled(): Promise<void> {
    for (let waited = 0; (!this.ready() || this.loading()) && waited < 6000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private async show(kind: Kind, year?: unknown): Promise<void> {
    for (let waited = 0; !this.ready() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const y = Number(year);
    if (year !== undefined && year !== null && year !== '') {
      if (!this.years().some(x => x.year === y)) throw new VoiceError('nx.tgc.voice.noYear', { year: String(year) });
      this.kind.set(kind);
      this.setYear(y);
    } else if (kind !== this.kind()) {
      this.setKind(kind);
    }
  }
  /** "Balance sheet as of last month" / "income statement for last month": the date overrides of the fiscal year holding the period's end. */
  private async showPeriod(kind: Kind, when: unknown): Promise<void> {
    for (let waited = 0; !this.ready() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const p = when as VoicePeriod;
    const end = new Date(p.to);
    // A period that ends at midnight ends the day before ("last month" stops on the 1st at 00:00).
    if (end.getHours() + end.getMinutes() + end.getSeconds() + end.getMilliseconds() === 0 && end > p.from) end.setDate(end.getDate() - 1);
    const from = isoDate(p.from), to = isoDate(end);
    const y = fiscalYearOf(to, this.startMonth(), this.years());
    if (!this.years().some(x => x.year === y)) throw new VoiceError('nx.tgc.voice.noYear', { year: String(y) });
    this.kind.set(kind);
    this.year.set(y);
    this.asOf.set(kind === 'bilan' ? to : '');
    this.cpcFrom.set(kind === 'cpc' ? from : '');
    this.cpcTo.set(kind === 'cpc' ? to : '');
    this.load();
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledgerClose.statements.show': (kind, year) => this.show(kind === 'cpc' ? 'cpc' : 'bilan', year),
    'ledgerClose.statements.period': (kind, when) => this.showPeriod(kind === 'cpc' ? 'cpc' : 'bilan', when),
    'ledgerClose.statements.year': year => this.show(this.kind(), year),
    'ledgerClose.statements.compare': on => {
      const next = on !== false;
      if (next !== this.comparative()) { this.comparative.set(next); this.load(); }
    },
    'ledgerClose.statements.excel': async kind => {
      if (kind) await this.show(kind === 'cpc' ? 'cpc' : 'bilan');
      await this.settled();
      if (!this.hasData()) throw new VoiceError('nx.tgc.voice.noStatement');
      this.downloadExcel();
    },
    'ledgerClose.statements.print': async kind => {
      if (kind) await this.show(kind === 'cpc' ? 'cpc' : 'bilan');
      await this.settled();
      if (!this.hasData()) throw new VoiceError('nx.tgc.voice.noStatement');
      this.print();
    },
  }));
}
