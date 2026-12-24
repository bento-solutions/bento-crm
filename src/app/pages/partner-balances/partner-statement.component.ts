import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ApiService } from '../../services/api.service';
import {
  AGING_KEYS, PartnerSide, PartnerStatement, StatementLine, StatementsApi, agingBucket,
} from '../../services/domains/statements.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { defaultPeriod } from '../../shared/ledger.util';
import { errorDetail, sideAmount, sourceLabel, sourceRoute } from '../ledger/ledger-labels';
import { IconComponent } from '../../kit/icon.component';

/**
 * A customer's or supplier's statement from the ledger: the period's opening balance, its lines
 * with a running balance (each linking to its document and journal entry), the closing balance,
 * the open documents with their aging, and the advances. "Download PDF" gives the "Relevé de
 * compte" to send to the partner. Used on the balances pages and on the partner page.
 * It has no surface of its own: the host puts it in a `card`. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-partner-statement',
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent],
  host: { class: 'block min-w-0' },
  template: `
    <div class="grid gap-3">
      <div class="flex flex-wrap items-end gap-3 print:hidden">
        @if (heading()) {
          <div class="me-auto min-w-0">
            <h3 class="card-title">{{ 'partnerStatement.title' | translate }}</h3>
            <p class="card-desc">{{ (type() === 'CUSTOMER' ? 'partnerStatement.hintCustomer' : 'partnerStatement.hintSupplier') | translate }}</p>
          </div>
        }
        <label class="block"><span class="field-label">{{ 'ledger.from' | translate }}</span>
          <input type="date" class="field num w-auto" [ngModel]="from()" (ngModelChange)="setPeriod($event, to())" /></label>
        <label class="block"><span class="field-label">{{ 'ledger.to' | translate }}</span>
          <input type="date" class="field num w-auto" [ngModel]="to()" (ngModelChange)="setPeriod(from(), $event)" /></label>
        <button type="button" class="btn btn-white h-[42px]" [class.ms-auto]="!heading()" [disabled]="busy() || !statement()" (click)="downloadPdf()">
          <app-icon name="picture_as_pdf" [size]="18" />{{ 'partnerStatement.downloadPdf' | translate }}</button>
      </div>

      @if (statement(); as s) {
        <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'partnerStatement.opening' | translate }}</span>
            <span class="num block text-[18px] font-semibold">{{ money(s.opening) }}</span>
            <span class="num block text-[12px] text-faint">{{ date(s.from) }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'partnerStatement.closing' | translate }}</span>
            <span class="num block text-[18px] font-semibold" [class.text-danger]="s.closing < 0">{{ money(s.closing) }}</span>
            <span class="block text-[12px] text-faint">{{ closingHint(s.closing) | translate }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'partnerStatement.openDocuments' | translate }}</span>
            <span class="num block text-[18px] font-semibold">{{ money(openDue()) }}</span>
            <span class="num block text-[12px] text-faint">{{ 'partnerStatement.documentsCount' | translate: { n: (s.openDocuments ?? []).length } }}</span>
          </div>
          <div class="tile-white px-4 py-3">
            <span class="block text-[12px] text-secondary">{{ 'partnerStatement.advances' | translate }}</span>
            <span class="num block text-[18px] font-semibold">{{ money(s.advances?.closing ?? 0) }}</span>
            <span class="block text-[12px] text-faint">{{ (type() === 'CUSTOMER' ? 'partnerStatement.advancesHintCustomer' : 'partnerStatement.advancesHintSupplier') | translate }}</span>
          </div>
        </div>

        <!-- Lines -->
        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'ledger.date' | translate }}</th>
              <th>{{ 'partnerStatement.document' | translate }}</th>
              <th>{{ 'ledger.label' | translate }}</th>
              <th>{{ 'partnerStatement.entry' | translate }}</th>
              <th class="text-end">{{ 'ledger.debit' | translate }}</th>
              <th class="text-end">{{ 'ledger.credit' | translate }}</th>
              <th class="text-end">{{ 'ledger.balance' | translate }}</th>
            </tr></thead>
            <tbody>
              <tr>
                <td class="t-muted whitespace-nowrap bg-tile">{{ date(s.from) }}</td>
                <td colspan="5" class="t-muted bg-tile">{{ 'partnerStatement.opening' | translate }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(s.opening) }}</td>
              </tr>
              @for (l of s.lines ?? []; track $index) {
                <tr>
                  <td class="t-muted whitespace-nowrap">{{ date(l.date) }}</td>
                  <td class="whitespace-nowrap">
                    @if (docRoute(l); as r) {
                      <a class="font-medium underline" [routerLink]="r.path" [queryParams]="r.query">{{ l.documentNumber || source(l.sourceType) }}</a>
                    } @else { <span>{{ l.documentNumber || source(l.sourceType) }}</span> }
                  </td>
                  <td class="min-w-48">{{ l.label || '—' }}</td>
                  <td class="whitespace-nowrap">
                    @if (l.entryId) {
                      <a class="num hover:underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: l.entryId }">{{ l.entryNumber || ('ledger.viewEntry' | translate) }}</a>
                      @if (l.journalCode) { <span class="chip chip-neutral ms-1">{{ l.journalCode }}</span> }
                    } @else { <span class="t-muted">—</span> }
                  </td>
                  <td class="t-num whitespace-nowrap">{{ side(l.debit) }}</td>
                  <td class="t-num whitespace-nowrap">{{ side(l.credit) }}</td>
                  <td class="t-num whitespace-nowrap">{{ money(l.balance) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="py-6 text-center text-[13px] text-secondary">{{ 'partnerStatement.noLines' | translate }}</td></tr>
              }
              <tr>
                <td class="whitespace-nowrap bg-tile font-medium">{{ date(s.to) }}</td>
                <td colspan="3" class="bg-tile font-medium">{{ 'partnerStatement.closing' | translate }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(totalDebit()) }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(totalCredit()) }}</td>
                <td class="t-num whitespace-nowrap bg-tile">{{ money(s.closing) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Open documents -->
        @if (s.openDocuments?.length) {
          <section class="mt-2">
            <div class="flex flex-wrap items-baseline gap-3">
              <h4 class="text-[14px] font-medium">{{ 'partnerStatement.openDocuments' | translate }}</h4>
              <div class="ms-auto flex flex-wrap gap-1.5">
                @for (k of agingKeys; track k) {
                  @if (agingTotals()[k]) {
                    <span class="chip" [class]="agingClass(k)">{{ ('partnerBalances.aging.' + k) | translate }} · <span class="num">{{ money(agingTotals()[k]) }}</span></span>
                  }
                }
              </div>
            </div>
            <div class="hscroll mt-1">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'partnerStatement.document' | translate }}</th>
                  <th>{{ 'ledger.date' | translate }}</th>
                  <th>{{ 'partnerStatement.dueDate' | translate }}</th>
                  <th class="text-end">{{ 'partnerStatement.total' | translate }}</th>
                  <th class="text-end">{{ 'partnerStatement.due' | translate }}</th>
                  <th>{{ 'partnerStatement.aging' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (d of s.openDocuments; track d.id) {
                    <tr>
                      <td class="whitespace-nowrap">
                        @if (docTypeRoute(d.type); as r) {
                          <a class="font-medium underline" [routerLink]="r.path" [queryParams]="r.query">{{ d.number || source(d.type) }}</a>
                        } @else { <span class="font-medium">{{ d.number || source(d.type) }}</span> }
                      </td>
                      <td class="t-muted whitespace-nowrap">{{ date(d.date) }}</td>
                      <td class="t-muted whitespace-nowrap">{{ date(d.dueDate) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(d.total) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(d.due) }}</td>
                      <td class="whitespace-nowrap">
                        <span class="chip" [class]="agingClass(bucket(d.daysOverdue))">
                          @if (d.daysOverdue > 0) { {{ 'partnerStatement.daysOverdue' | translate: { n: d.daysOverdue } }} }
                          @else { {{ 'partnerBalances.aging.current' | translate }} }
                        </span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        <!-- Advances -->
        @if (s.advances && (s.advances.lines?.length || s.advances.opening || s.advances.closing)) {
          <section class="mt-2">
            <h4 class="text-[14px] font-medium">{{ 'partnerStatement.advancesTitle' | translate }}</h4>
            <p class="text-[12px] text-secondary">{{ (type() === 'CUSTOMER' ? 'partnerStatement.advancesHintCustomer' : 'partnerStatement.advancesHintSupplier') | translate }}</p>
            <div class="hscroll mt-1">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'ledger.date' | translate }}</th>
                  <th>{{ 'partnerStatement.document' | translate }}</th>
                  <th>{{ 'ledger.label' | translate }}</th>
                  <th class="text-end">{{ 'ledger.debit' | translate }}</th>
                  <th class="text-end">{{ 'ledger.credit' | translate }}</th>
                  <th class="text-end">{{ 'ledger.balance' | translate }}</th>
                </tr></thead>
                <tbody>
                  <tr>
                    <td class="t-muted whitespace-nowrap bg-tile">{{ date(s.from) }}</td>
                    <td colspan="4" class="t-muted bg-tile">{{ 'partnerStatement.opening' | translate }}</td>
                    <td class="t-num whitespace-nowrap bg-tile">{{ money(s.advances.opening) }}</td>
                  </tr>
                  @for (l of s.advances.lines ?? []; track $index) {
                    <tr>
                      <td class="t-muted whitespace-nowrap">{{ date(l.date) }}</td>
                      <td class="whitespace-nowrap">
                        @if (l.entryId) {
                          <a class="font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: l.entryId }">{{ l.documentNumber || l.entryNumber || source(l.sourceType) }}</a>
                        } @else { {{ l.documentNumber || source(l.sourceType) }} }
                      </td>
                      <td class="min-w-48">{{ l.label || '—' }}</td>
                      <td class="t-num whitespace-nowrap">{{ side(l.debit) }}</td>
                      <td class="t-num whitespace-nowrap">{{ side(l.credit) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(l.balance) }}</td>
                    </tr>
                  }
                  <tr>
                    <td class="whitespace-nowrap bg-tile font-medium">{{ date(s.to) }}</td>
                    <td colspan="4" class="bg-tile font-medium">{{ 'partnerStatement.closing' | translate }}</td>
                    <td class="t-num whitespace-nowrap bg-tile">{{ money(s.advances.closing) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        }
      } @else {
        <p class="py-6 text-center text-[13px] text-secondary">{{ (loading() ? 'ledger.loading' : 'partnerStatement.unavailable') | translate }}</p>
      }
    </div>
  `,
})
export class PartnerStatementComponent {
  private api = inject(StatementsApi);
  private files = inject(ApiService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  partnerId = input.required<string>();
  type = input.required<PartnerSide>();
  /** The period to open with; the current year to date by default. */
  initialFrom = input<string | null>(null);
  initialTo = input<string | null>(null);
  /** Shows the "Statement" title and hint (on the partner page). */
  heading = input(false);
  /** The statement was loaded (the page uses the partner's name as its title). */
  loaded = output<PartnerStatement>();

  readonly agingKeys = AGING_KEYS;

  from = signal(defaultPeriod().from);
  to = signal(defaultPeriod().to);
  statement = signal<PartnerStatement | null>(null);
  loading = signal(true);
  busy = signal(false);

  totalDebit = computed(() => (this.statement()?.lines ?? []).reduce((a, l) => a + (Number(l.debit) || 0), 0));
  totalCredit = computed(() => (this.statement()?.lines ?? []).reduce((a, l) => a + (Number(l.credit) || 0), 0));
  openDue = computed(() => (this.statement()?.openDocuments ?? []).reduce((a, d) => a + (Number(d.due) || 0), 0));
  agingTotals = computed(() => {
    const t: Record<string, number> = { current: 0, d30: 0, d60: 0, d90: 0, over90: 0 };
    for (const d of this.statement()?.openDocuments ?? []) t[agingBucket(d.daysOverdue)] += Number(d.due) || 0;
    return t;
  });

  constructor() {
    effect(() => {
      const id = this.partnerId();
      const type = this.type();
      const f = this.initialFrom();
      const t = this.initialTo();
      untracked(() => {
        if (f) this.from.set(f);
        if (t) this.to.set(t);
        if (id && type) this.load();
      });
    });
  }

  setPeriod(from: string, to: string): void {
    if (!from || !to || from > to) {
      this.from.set(from || this.from());
      this.to.set(to || this.to());
      return;
    }
    this.from.set(from);
    this.to.set(to);
    this.load();
  }

  load(): void {
    const id = this.partnerId();
    this.loading.set(true);
    this.api.statement(id, this.type(), this.from(), this.to()).subscribe({
      next: s => {
        if (id !== this.partnerId()) return;
        this.statement.set(s);
        this.loading.set(false);
        if (s) this.loaded.emit(s);
      },
      error: e => {
        this.statement.set(null);
        this.loading.set(false);
        this.fail(e);
      },
    });
  }

  downloadPdf(): void {
    const s = this.statement();
    this.busy.set(true);
    this.api.statementPdf(this.partnerId(), this.type(), this.from(), this.to()).subscribe({
      next: blob => {
        this.busy.set(false);
        const name = (s?.partner?.name ?? 'partenaire').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
        this.files.downloadBlob(blob, `releve-${name || 'partenaire'}-${this.from()}-${this.to()}.pdf`);
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  /** The closing balance in words: who owes whom. */
  closingHint(v: number): string {
    const n = Math.round((Number(v) || 0) * 100);
    if (n === 0) return 'partnerStatement.settled';
    if (this.type() === 'CUSTOMER') return n > 0 ? 'partnerStatement.owesUs' : 'partnerStatement.weOweCustomer';
    return n > 0 ? 'partnerStatement.weOwe' : 'partnerStatement.owesUsSupplier';
  }

  docRoute(l: StatementLine): { path: string; query: Record<string, string> } | null {
    return sourceRoute(l.sourceType, null, this.state.hasAuthority('PAYROLL_READ'));
  }

  docTypeRoute(type: string): { path: string; query: Record<string, string> } | null {
    return sourceRoute((type ?? '').toUpperCase(), null, this.state.hasAuthority('PAYROLL_READ'));
  }

  bucket(days: number): string { return agingBucket(days); }

  /** The aging chip's tone (same cases as bento-crm's badge). */
  agingClass(k: string): string {
    switch (k) {
      case 'current': return 'chip-neutral';
      case 'd30': return 'chip-axis';
      case 'd60': return 'chip-neutral text-conf-mid';
      default: return 'chip-neg';
    }
  }

  source(s: string | null | undefined): string { return sourceLabel(this.i18n, s); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  side(v: number | null | undefined): string { return sideAmount(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }
}
