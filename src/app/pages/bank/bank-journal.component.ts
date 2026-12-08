import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  BankAccount, BankApi, BankJournalLine, BankJournalSummary, JournalStatus, ValidateResult,
} from '../../services/domains/bank.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { formatMoney, maskAccountNumber, shortDate } from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { integer } from '../../kit/money';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { CHIP_TONE, amountTone, categoryLabel, errorDetail } from './bank-labels';

const PAGE_SIZE = 100;
const SUSPENSE = '4497';

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Bank → Bank journal: the statement lines waiting for validation, with the account each one will
 * hit (red when it is 4497 suspense), its match and partner. Validating posts them; a validated line
 * can be unvalidated (its postings are reversed). Also the statement balance against the ledger.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-bank-journal',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, IconComponent, SegmentedComponent, PaginatorComponent, EmptyStateComponent],
  template: `
    @if (onImport()) {
      <p class="tile flex items-start gap-2 px-4 py-3 text-[13px]" role="status"><app-icon name="info" [size]="18" /><span>{{ 'bank.journal.onImportMode' | translate }}</span></p>
    }

    @if (summary(); as s) {
      <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
        <div class="card px-5 py-3.5"><div class="num text-kpi font-medium">{{ count(s.toValidate) }}</div><div class="text-[12px] text-secondary">{{ 'bank.journal.toValidate' | translate }}</div></div>
        <div class="card px-5 py-3.5"><div class="num truncate text-kpi font-medium">{{ money(s.statementBalance) }}</div><div class="text-[12px] text-secondary">{{ 'bank.journal.statementBalance' | translate }}</div></div>
        <div class="card px-5 py-3.5"><div class="num truncate text-kpi font-medium">{{ money(s.ledgerBalance) }}</div><div class="text-[12px] text-secondary">{{ 'bank.journal.ledgerBalance' | translate }}</div></div>
        <div class="card px-5 py-3.5"><div class="num truncate text-kpi font-medium" [class]="isZero(s.difference) ? '' : 'text-danger'">{{ money(s.difference) }}</div><div class="text-[12px] text-secondary">{{ 'bank.journal.difference' | translate }}</div></div>
      </div>
    }

    <section class="card px-3 pb-4 pt-4">
      <div class="grid grid-cols-2 items-end gap-2 px-2 pb-3 min-[1024px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label class="col-span-2 min-w-0 min-[1024px]:col-span-1"><span class="field-label">{{ 'bank.tx.account' | translate }}</span>
          <select class="field" [ngModel]="accountId()" (ngModelChange)="setAccount($event)">
            @for (a of accounts(); track a.id) { <option [value]="a.id">{{ a.name }} · {{ mask(a.accountNumber) }}</option> }
          </select></label>
        <div class="col-span-2 min-w-0 min-[1024px]:col-span-1">
          <span class="field-label">{{ 'bank.tx.status' | translate }}</span>
          <app-segmented [options]="statusOptions()" [value]="status()" (valueChange)="pickStatus($event)" />
        </div>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
      </div>

      @if (status() === 'TO_VALIDATE' && canWrite()) {
        <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
          <button type="button" class="btn btn-black" [disabled]="busy() || !selected().size" (click)="validateSelected()">
            <app-icon name="task_alt" [size]="18" />{{ 'bank.journal.validateSelected' | translate: { n: selected().size } }}</button>
          <label class="ms-auto"><span class="field-label">{{ 'bank.journal.upTo' | translate }}</span>
            <input type="date" class="field num" [ngModel]="upTo()" (ngModelChange)="upTo.set($event)" /></label>
          <button type="button" class="btn btn-white" [disabled]="busy() || !upTo() || !accountId()" (click)="validateUpTo()">
            <app-icon name="done_all" [size]="18" />{{ 'bank.journal.validateUpTo' | translate }}</button>
        </div>
      }

      @if (result(); as r) {
        <div class="mx-2 mb-3 rounded-[12px] px-4 py-3 text-[13px]" [class]="r.warnings?.length ? 'bg-tile text-conf-mid' : 'bg-primary-wash'" role="status">
          <div class="text-black">{{ 'bank.journal.validatedN' | translate: { validated: r.validated, posted: r.posted } }}</div>
          @for (w of r.warnings ?? []; track w.transactionId) {
            <div class="mt-1 text-[12px]">{{ lineLabel(w.transactionId) }} — {{ w.message }}</div>
          }
        </div>
      }

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            @if (status() === 'TO_VALIDATE' && canWrite()) {
              <th class="w-8"><input type="checkbox" class="accent-black" [checked]="allSelected()" (change)="toggleAll()" [attr.aria-label]="'bank.journal.selectAll' | translate" /></th>
            }
            <th>{{ 'bank.tx.date' | translate }}</th>
            <th>{{ 'bank.tx.label' | translate }}</th>
            <th class="text-end">{{ 'bank.tx.amount' | translate }}</th>
            <th>{{ 'bank.journal.account' | translate }}</th>
            <th>{{ 'bank.tx.matchedTo' | translate }}</th>
            <th>{{ 'bank.journal.partner' | translate }}</th>
            @if (status() === 'VALIDATED') { <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th> }
          </tr></thead>
          <tbody>
            @for (l of lines(); track l.id) {
              <tr>
                @if (status() === 'TO_VALIDATE' && canWrite()) {
                  <td><input type="checkbox" class="accent-black" [checked]="selected().has(l.id)" (change)="toggle(l.id)" [attr.aria-label]="l.description || l.id" /></td>
                }
                <td class="t-muted num whitespace-nowrap">
                  @if (l.validatedAt) { <app-icon name="check_circle" [size]="16" class="align-middle text-conf-high" [title]="'bank.journal.validatedOn' | translate: { date: date(l.validatedAt) }" [label]="'bank.journal.validatedOn' | translate: { date: date(l.validatedAt) }" /> }
                  {{ date(l.date) }}</td>
                <td class="max-w-48 min-[640px]:max-w-80"><div class="truncate font-medium">{{ l.description || '—' }}</div>
                  @if (l.category) { <div class="truncate text-[12px] text-secondary">{{ category(l.category) }}</div> }</td>
                <td class="t-num whitespace-nowrap" [class]="tone(l.amount)">{{ money(l.amount) }}</td>
                <td class="whitespace-nowrap">
                  @if (l.proposedAccountCode) {
                    <span class="num" [class]="isSuspense(l) ? 'text-danger' : ''">{{ l.proposedAccountCode }}</span>
                    <div class="max-w-48 truncate text-[12px]" [class]="isSuspense(l) ? 'text-danger' : 'text-secondary'">{{ l.proposedAccountName || '' }}</div>
                  } @else { <span class="t-muted">—</span> }
                </td>
                <td class="hidden max-w-56 min-[768px]:table-cell">
                  @if (l.advance) { <span class="chip chip-axis">{{ 'bank.journal.advance' | translate }}</span> }
                  @if (l.invoiceNumber) { <div class="truncate">{{ l.invoiceNumber }}</div> }
                  @else if (l.expenseId) { <div>{{ 'bank.candidate.EXPENSE' | translate }}</div> }
                  @else if (l.paymentId) { <div>{{ 'bank.candidate.PAYMENT' | translate }}</div> }
                  @else if (!l.advance) { <span class="chip" [class]="matchBadge(l)">{{ ('bank.tx.statusName.' + l.status) | translate }}</span> }
                </td>
                <td class="hidden max-w-40 truncate min-[1024px]:table-cell">{{ l.partnerName || '—' }}</td>
                @if (status() === 'VALIDATED') {
                  <td class="text-end">
                    @if (canWrite()) {
                      <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="unvalidate(l)"><app-icon name="undo" [size]="16" />{{ 'bank.journal.unvalidate' | translate }}</button>
                    }
                  </td>
                }
              </tr>
            } @empty {
              <tr><td colspan="8">
                <app-empty-state icon="fact_check" [title]="(status() === 'TO_VALIDATE' ? 'bank.journal.emptyTitle' : 'bank.journal.emptyValidated') | translate"
                                 [text]="status() === 'TO_VALIDATE' ? ('bank.journal.emptyText' | translate) : ''" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (totalPages() > 1) {
        <app-paginator [total]="total()" [size]="pageSize" [page]="page()" (pageChange)="goPage($event)" />
      }
    </section>
  `,
})
export class BankJournalComponent implements OnInit {
  private api = inject(BankApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private groups = inject(LedgerGroupsStore);

  readonly statuses: JournalStatus[] = ['TO_VALIDATE', 'VALIDATED'];

  accounts = signal<BankAccount[]>([]);
  accountId = signal('');
  status = signal<JournalStatus>('TO_VALIDATE');
  from = signal('');
  to = signal('');
  upTo = signal(isoDate(new Date()));
  lines = signal<BankJournalLine[]>([]);
  summary = signal<BankJournalSummary | null>(null);
  selected = signal<Set<string>>(new Set());
  result = signal<ValidateResult | null>(null);
  total = signal(0);
  totalPages = signal(1);
  page = signal(0);
  busy = signal(false);

  allSelected = computed(() => this.lines().length > 0 && this.lines().every(l => this.selected().has(l.id)));
  /** The organization posts bank lines on import: nothing waits here (known only to ledger readers). */
  onImport = computed(() => this.groups.setup()?.bankPostingMode === 'ON_IMPORT');

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.groups.ensure();
    this.api.accounts().subscribe({
      next: a => {
        const list = (a ?? []).filter(x => x.active !== false);
        this.accounts.set(list);
        if (list.length && !this.accountId()) {
          this.accountId.set(list[0].id);
          this.load();
        }
      },
      error: e => this.fail(e),
    });
  }

  setAccount(id: string): void {
    this.accountId.set(id);
    this.reload();
  }

  setStatus(s: JournalStatus): void {
    this.status.set(s);
    this.reload();
  }

  reload(): void {
    this.page.set(0);
    this.load();
  }

  goPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  load(): void {
    const bankAccountId = this.accountId();
    if (!bankAccountId) return;
    this.selected.set(new Set());
    this.api.journal({ bankAccountId, status: this.status(), from: this.from() || null, to: this.to() || null }, this.page(), PAGE_SIZE).subscribe({
      next: p => {
        this.lines.set(p?.content ?? []);
        this.summary.set(p?.summary ?? null);
        this.total.set(p?.total_elements ?? (p?.content ?? []).length);
        this.totalPages.set(Math.max(1, p?.total_pages ?? 1));
      },
      error: e => this.fail(e),
    });
  }

  toggle(id: string): void {
    this.selected.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  toggleAll(): void {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.lines().map(l => l.id)));
  }

  validateSelected(): void {
    const ids = [...this.selected()];
    if (ids.length) this.validate({ bankAccountId: this.accountId(), transactionIds: ids });
  }

  async validateUpTo(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('bank.journal.validateUpToTitle'),
      message: this.i18n.t('bank.journal.validateUpToText', { date: shortDate(this.upTo()) }),
      confirmLabel: this.i18n.t('bank.journal.validate'),
    });
    if (ok) this.validate({ bankAccountId: this.accountId(), upTo: this.upTo() });
  }

  private validate(body: { bankAccountId: string; transactionIds?: string[]; upTo?: string }): void {
    this.busy.set(true);
    this.result.set(null);
    const known = new Map(this.lines().map(l => [l.id, l]));
    this.api.validate(body).subscribe({
      next: r => {
        this.busy.set(false);
        this.lastLines = known;
        this.result.set({ validated: r?.validated ?? 0, posted: r?.posted ?? 0, warnings: r?.warnings ?? [] });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async unvalidate(l: BankJournalLine): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('bank.journal.unvalidateTitle'),
      message: this.i18n.t('bank.journal.unvalidateText'),
      confirmLabel: this.i18n.t('bank.journal.unvalidate'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.unvalidate(l.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('bank.journal.unvalidated'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  /** The lines listed when the warnings came, so a warning names its line after the reload. */
  private lastLines = new Map<string, BankJournalLine>();

  lineLabel(id: string): string {
    const l = this.lastLines.get(id);
    return l ? `${shortDate(l.date)} · ${l.description || '—'} · ${formatMoney(l.amount)}` : id.slice(0, 8);
  }

  isSuspense(l: BankJournalLine): boolean { return (l.proposedAccountCode ?? '').startsWith(SUSPENSE); }
  isZero(v: number | null | undefined): boolean { return Math.abs(Number(v) || 0) < 0.005; }
  money(v: number | null | undefined): string { return formatMoney(v); }
  mask(n: string | null | undefined): string { return maskAccountNumber(n); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  category(c: string | null | undefined): string { return categoryLabel(this.i18n, c); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly pageSize = PAGE_SIZE;
  statusOptions = computed<SegOption[]>(() => this.statuses.map(s => ({ value: s, label: this.i18n.t('bank.journal.status.' + s) })));
  pickStatus(value: string): void { if (value !== this.status()) this.setStatus(value as JournalStatus); }
  matchBadge(l: BankJournalLine): string { return l.status === 'MATCHED' ? CHIP_TONE.success : CHIP_TONE.warning; }
  tone(v: number | null | undefined): string { return amountTone(v); }
  count(n: number): string { return integer(n); }

  /** "Show the bank journal for last month" (voice navigation) opens the tab with ?from= and ?to=. */
  private periodFromUrl = inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
    const day = (v: string | null): string => {
      if (!v) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? '' : isoDate(d);
    };
    const from = day(params.get('from')), to = day(params.get('to'));
    if (!from && !to) return;
    this.from.set(from);
    this.to.set(to);
    if (this.accountId()) this.reload();
  });

  // Voice commands of this tab (voice/commands/bank.commands.ts) act through these.
  private async loaded(list: () => unknown[]): Promise<void> {
    for (let waited = 0; !list().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'bank.journal.status': s => this.pickStatus(String(s)),
    'bank.journal.account': async name => {
      await this.loaded(this.accounts);
      const wanted = normalize(String(name));
      const hit = this.accounts().find(a => normalize(a.name) === wanted) ?? this.accounts().find(a => normalize(a.name).includes(wanted));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
      this.setAccount(hit.id);
    },
    'bank.journal.selectAll': async () => {
      await this.loaded(this.lines);
      if (this.status() !== 'TO_VALIDATE' || !this.lines().length) throw new VoiceError('nx.tbk.voice.nothingToValidate');
      if (!this.allSelected()) this.toggleAll();
    },
    'bank.journal.validateSelected': () => {
      if (this.status() !== 'TO_VALIDATE' || !this.selected().size) throw new VoiceError('nx.tbk.voice.nothingSelected');
      this.validateSelected();
    },
    'bank.journal.validateUpTo': async () => {
      await this.loaded(this.accounts);
      if (!this.accountId()) throw new VoiceError('nx.tbk.voice.noAccount');
      if (this.status() !== 'TO_VALIDATE') this.setStatus('TO_VALIDATE');
      await this.validateUpTo();
    },
  }));
}
