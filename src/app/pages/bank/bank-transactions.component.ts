import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  BankAccount, BankApi, BankTransaction, BankTxStatus, MatchCandidate, TransactionFilter,
} from '../../services/domains/bank.service';
import { isoDay } from '../../services/domains/closing.service';
import { formatMoney, maskAccountNumber, shortDate } from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';
import { DrawerComponent } from '../../kit/drawer.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { VoicePeriod, normalize } from '../../voice/voice-parser';
import { CHIP_TONE, amountTone, categoryLabel, errorDetail } from './bank-labels';
import { LedgerEntryLinkComponent } from '../ledger/ledger-entry-link.component';

const PAGE_SIZE = 50;

interface CategoryForm {
  category: string;
  remember: boolean;
  containsText: string;
}

/**
 * Bank → Transactions: the statement lines, filtered, and their reconciliation. A selected line
 * opens a side panel to match it to an invoice, payment or expense, ignore it, or set its category.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-bank-transactions',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, IconComponent, DrawerComponent, PaginatorComponent, EmptyStateComponent, LedgerEntryLinkComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:grid-cols-4 min-[1280px]:grid-cols-7">
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.account' | translate }}</span>
          <select class="field" [ngModel]="filter().accountId ?? ''" (ngModelChange)="setFilter({ accountId: $event || null })">
            <option value="">{{ 'bank.tx.allAccounts' | translate }}</option>
            @for (a of accounts(); track a.id) { <option [value]="a.id">{{ a.name }} · {{ mask(a.accountNumber) }}</option> }
          </select></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.status' | translate }}</span>
          <select class="field" [ngModel]="filter().status ?? ''" (ngModelChange)="setFilter({ status: $event || null })">
            <option value="">{{ 'bank.tx.allStatuses' | translate }}</option>
            @for (s of statuses; track s) { <option [value]="s">{{ ('bank.tx.statusName.' + s) | translate }}</option> }
          </select></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.category' | translate }}</span>
          <select class="field" [ngModel]="filter().category ?? ''" (ngModelChange)="setFilter({ category: $event || null })">
            <option value="">{{ 'bank.tx.allCategories' | translate }}</option>
            <option value="NONE">{{ category('NONE') }}</option>
            @for (c of categories(); track c) { <option [value]="c">{{ category(c) }}</option> }
          </select></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.direction' | translate }}</span>
          <select class="field" [ngModel]="filter().direction ?? ''" (ngModelChange)="setFilter({ direction: $event || null })">
            <option value="">{{ 'bank.tx.bothDirections' | translate }}</option>
            <option value="IN">{{ 'bank.dir.IN' | translate }}</option>
            <option value="OUT">{{ 'bank.dir.OUT' | translate }}</option>
          </select></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().from ?? ''" (ngModelChange)="setFilter({ from: $event || null })" /></label>
        <label class="min-w-0"><span class="field-label">{{ 'bank.tx.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().to ?? ''" (ngModelChange)="setFilter({ to: $event || null })" /></label>
        <label class="col-span-2 min-w-0 min-[768px]:col-span-1"><span class="field-label">{{ 'bank.tx.search' | translate }}</span>
          <input class="field" [placeholder]="'bank.tx.searchHint' | translate" [ngModel]="q()" (ngModelChange)="q.set($event)"
                 (keyup.enter)="applySearch()" (blur)="applySearch()" /></label>
      </div>
      @if (hasFilter() || canWrite()) {
        <div class="flex flex-wrap justify-end gap-1 px-2 pb-3">
          @if (hasFilter()) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilter()">{{ 'bank.tx.clear' | translate }}</button>
          }
          @if (canWrite()) {
            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="categorizeAll()"><app-icon name="category" [size]="16" />{{ 'bank.tx.categorizeAll' | translate }}</button>
          }
        </div>
      }

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'bank.tx.date' | translate }}</th>
            <th>{{ 'bank.tx.label' | translate }}</th>
            <th class="hidden min-[1024px]:table-cell">{{ 'bank.tx.reference' | translate }}</th>
            <th class="text-end">{{ 'bank.tx.amount' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'bank.tx.category' | translate }}</th>
            <th>{{ 'bank.tx.status' | translate }}</th>
            <th class="hidden min-[1024px]:table-cell">{{ 'bank.tx.matchedTo' | translate }}</th>
          </tr></thead>
          <tbody>
            @for (t of lines(); track t.id) {
              <tr [class]="selected()?.id === t.id ? 'bg-white' : ''">
                <td class="t-muted num whitespace-nowrap">{{ date(t.bookingDate) }}</td>
                <td class="max-w-48 min-[640px]:max-w-80">
                  <button type="button" class="block w-full min-w-0 truncate border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="select(t)">{{ t.description || '—' }}</button>
                  <div class="truncate text-[12px] text-secondary">{{ accountName(t.bankAccountId) }}</div>
                </td>
                <td class="t-muted hidden max-w-40 truncate min-[1024px]:table-cell">{{ t.reference || '—' }}</td>
                <td class="t-num whitespace-nowrap" [class]="tone(t.amount)">{{ money(t.amount) }}</td>
                <td class="hidden whitespace-nowrap min-[768px]:table-cell">
                  <span class="chip chip-white">{{ category(t.category) }}</span>
                  @if (t.category && t.categorySource) { <div class="mt-1 text-[11px] text-faint">{{ ('bank.source.' + t.categorySource) | translate }}</div> }
                </td>
                <td class="whitespace-nowrap"><span class="chip" [class]="statusBadge(t.status)">{{ ('bank.tx.statusName.' + t.status) | translate }}</span>
                  @if (t.validatedAt) { <app-icon name="check_circle" [size]="16" class="ms-1 align-middle text-conf-high" [title]="'bank.journal.validatedOn' | translate: { date: date(t.validatedAt) }" [label]="'bank.journal.validatedOn' | translate: { date: date(t.validatedAt) }" /> }</td>
                <td class="hidden max-w-56 min-[1024px]:table-cell">
                  @if (t.status === 'MATCHED') {
                    <div class="truncate">{{ t.invoiceNumber || t.matchLabel || '—' }}</div>
                    @if (t.invoiceNumber && t.matchLabel) { <div class="truncate text-[12px] text-secondary">{{ t.matchLabel }}</div> }
                  } @else { <span class="t-muted">—</span> }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7"><app-empty-state icon="receipt_long" [title]="'bank.tx.emptyTitle' | translate" [text]="'bank.tx.emptyText' | translate" /></td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (totalPages() > 1) {
        <app-paginator [total]="total()" [size]="pageSize" [page]="page()" (pageChange)="goPage($event)" />
      }
    </section>

    @if (selected(); as t) {
      <app-drawer [open]="true" [title]="t.description || ('bank.tx.label' | translate)" [closeLabel]="'bank.close' | translate" (closed)="close()">
        <ng-container head>
          <h2 class="card-title break-words">{{ t.description || '—' }}</h2>
          <p class="card-desc"><span class="num">{{ date(t.bookingDate) }}</span> · {{ accountName(t.bankAccountId) }}</p>
        </ng-container>

        <div class="grid gap-2">
          <section class="tile-white grid gap-3 px-4 py-4">
            <div class="flex items-center justify-between gap-2">
              <span class="num text-[26px] font-medium" [class]="tone(t.amount)">{{ money(t.amount) }}</span>
              <span class="chip" [class]="statusBadge(t.status)">{{ ('bank.tx.statusName.' + t.status) | translate }}</span>
            </div>
            <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
              <dt class="text-secondary">{{ 'bank.tx.reference' | translate }}</dt><dd class="m-0 break-words">{{ t.reference || '—' }}</dd>
              <dt class="text-secondary">{{ 'bank.tx.valueDate' | translate }}</dt><dd class="num m-0">{{ date(t.valueDate) }}</dd>
              @if (t.balanceAfter !== null && t.balanceAfter !== undefined) {
                <dt class="text-secondary">{{ 'bank.tx.balanceAfter' | translate }}</dt><dd class="num m-0">{{ money(t.balanceAfter) }}</dd>
              }
            </dl>
            <!-- Journal entries the line (categorized) or its payment (matched) posted -->
            <div class="flex flex-wrap gap-2 empty:hidden">
              <app-ledger-entry-link sourceType="BANK_LINE" [sourceId]="t.id" />
              @if (t.paymentId) { <app-ledger-entry-link sourceType="PAYMENT" [sourceId]="t.paymentId" /> }
            </div>
          </section>

          <!-- Reconciliation -->
          @if (t.status === 'UNMATCHED') {
            <section class="tile-white grid gap-2 px-4 py-4">
              <h3 class="text-[14px] font-medium">{{ 'bank.tx.candidates' | translate }}</h3>
              @if (candidatesLoading()) {
                <p class="text-[13px] text-secondary">{{ 'bank.loading' | translate }}</p>
              } @else {
                @for (c of candidates(); track c.kind + c.id) {
                  <div class="tile grid gap-1 p-3">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <span class="chip chip-white">{{ ('bank.candidate.' + c.kind) | translate }}</span>
                        <div class="mt-1 break-words text-[13px] font-medium">{{ c.label || '—' }}</div>
                        <div class="text-[12px] text-secondary">{{ c.partnerName || '—' }} · <span class="num">{{ date(c.date) }}</span></div>
                      </div>
                      <div class="flex-none text-end">
                        <div class="num text-[13px]">{{ money(c.amount) }}</div>
                        @if (c.outstanding !== null && c.outstanding !== undefined && c.outstanding !== c.amount) {
                          <div class="num text-[11px] text-secondary">{{ 'bank.tx.outstanding' | translate: { amount: money(c.outstanding) } }}</div>
                        }
                      </div>
                    </div>
                    @if (c.reason) { <p class="text-[12px] text-secondary">{{ c.reason }}</p> }
                    @if (canWrite()) {
                      <div class="flex justify-end"><button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="match(t, c)">{{ 'bank.tx.match' | translate }}</button></div>
                    }
                  </div>
                } @empty {
                  <p class="text-[13px] text-secondary">{{ 'bank.tx.noCandidates' | translate }}</p>
                }
              }
              @if (canWrite()) {
                <!-- Match by hand when the right invoice is not suggested. -->
                <form class="flex gap-2 pt-1" (submit)="$event.preventDefault(); searchInvoices(t)">
                  <input class="field min-w-0 flex-1 bg-surface" type="search" name="invoiceQuery" [ngModel]="invoiceQuery()"
                         (ngModelChange)="invoiceQuery.set($event)" [placeholder]="'bank.tx.findInvoice' | translate"
                         [attr.aria-label]="'bank.tx.findInvoice' | translate" />
                  <button class="btn btn-surface flex-none" type="submit" [disabled]="searching() || invoiceQuery().trim().length < 2">
                    <app-icon name="search" [size]="16" />{{ 'bank.tx.search' | translate }}</button>
                </form>
                @if (searched()) {
                  @for (c of searchResults(); track c.id) {
                    <div class="tile flex items-start justify-between gap-2 p-3">
                      <div class="min-w-0">
                        <div class="break-words text-[13px] font-medium">{{ c.label || '—' }}</div>
                        <div class="text-[12px] text-secondary">{{ c.partnerName || '—' }} · <span class="num">{{ date(c.date) }}</span></div>
                        @if (c.outstanding !== null && c.outstanding !== undefined) {
                          <div class="num text-[11px] text-secondary">{{ 'bank.tx.outstanding' | translate: { amount: money(c.outstanding) } }}</div>
                        }
                      </div>
                      <button type="button" class="btn btn-black btn-sm flex-none" [disabled]="busy()" (click)="match(t, c)">{{ 'bank.tx.match' | translate }}</button>
                    </div>
                  } @empty {
                    <p class="text-[13px] text-secondary">{{ 'bank.tx.noInvoiceFound' | translate }}</p>
                  }
                }
                <!-- No invoice yet: an advance from the customer (money in) or to the supplier (money out). -->
                <div class="tile grid gap-2 p-3">
                  <div class="text-[13px] font-medium">{{ (t.amount >= 0 ? 'bank.tx.advanceFromCustomer' : 'bank.tx.advanceToSupplier') | translate }}</div>
                  <p class="text-[12px] text-secondary">{{ 'bank.tx.advanceHint' | translate }}</p>
                  <div class="flex gap-2">
                    <select class="field min-w-0 flex-1" [attr.aria-label]="'bank.journal.partner' | translate" [ngModel]="advancePartnerId()" (ngModelChange)="advancePartnerId.set($event)">
                      <option value="">{{ 'bank.tx.pickPartner' | translate }}</option>
                      @for (p of advancePartners(t); track p.id) { <option [value]="p.id">{{ p.name }}</option> }
                    </select>
                    <button type="button" class="btn btn-black flex-none" [disabled]="busy() || !advancePartnerId()" (click)="matchAdvance(t)">{{ 'bank.tx.matchAdvance' | translate }}</button>
                  </div>
                </div>
                <button type="button" class="btn btn-ghost btn-sm justify-self-start" [disabled]="busy()" (click)="ignore(t)"><app-icon name="visibility_off" [size]="16" />{{ 'bank.tx.ignore' | translate }}</button>
              }
            </section>
          } @else if (t.status === 'MATCHED') {
            <section class="tile-white grid gap-2 px-4 py-4">
              <h3 class="text-[14px] font-medium">{{ 'bank.tx.matchedTo' | translate }}</h3>
              <div class="rounded-[12px] bg-primary-wash px-3 py-2.5 text-[13px]" role="status">
                @if (t.invoiceNumber) { <div class="font-medium">{{ 'bank.tx.invoice' | translate: { number: t.invoiceNumber } }}</div> }
                @else if (t.expenseId) { <div class="font-medium">{{ 'bank.candidate.EXPENSE' | translate }}</div> }
                @else if (t.paymentId) { <div class="font-medium">{{ 'bank.candidate.PAYMENT' | translate }}</div> }
                @if (t.matchLabel) { <div>{{ t.matchLabel }}</div> }
                @if (t.paymentCreated) { <div class="mt-1 text-[12px] text-secondary">{{ 'bank.tx.paymentCreated' | translate }}</div> }
              </div>
              @if (canWrite()) {
                <button type="button" class="btn btn-ghost btn-sm justify-self-start text-danger" [disabled]="busy()" (click)="unmatch(t)"><app-icon name="link_off" [size]="16" />{{ 'bank.tx.unmatch' | translate }}</button>
              }
            </section>
          } @else {
            <section class="tile-white grid gap-2 px-4 py-4">
              <p class="text-[13px] text-secondary">{{ 'bank.tx.ignoredText' | translate }}</p>
              @if (canWrite()) {
                <button type="button" class="btn btn-surface btn-sm justify-self-start" [disabled]="busy()" (click)="restore(t)"><app-icon name="undo" [size]="16" />{{ 'bank.tx.restore' | translate }}</button>
              }
            </section>
          }

          <!-- Category -->
          <section class="tile-white grid gap-2 px-4 py-4">
            <h3 class="text-[14px] font-medium">{{ 'bank.tx.category' | translate }}</h3>
            @if (t.category && t.categorySource) {
              <p class="text-[12px] text-secondary">{{ 'bank.tx.setBy' | translate: { source: (('bank.source.' + t.categorySource) | translate) } }}</p>
            }
            @if (catForm(); as f) {
              <fieldset class="m-0 grid min-w-0 gap-2 border-0 p-0" [disabled]="busy() || !canWrite()">
                <label><span class="field-label">{{ 'bank.tx.category' | translate }}</span>
                  <select class="field bg-surface" [(ngModel)]="f.category">
                    <option value="">{{ category('NONE') }}</option>
                    @for (c of categories(); track c) { <option [value]="c">{{ category(c) }}</option> }
                  </select></label>
                @if (f.category) {
                  <label class="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" class="accent-black" [(ngModel)]="f.remember" />
                    <span>{{ 'bank.tx.remember' | translate }}</span>
                  </label>
                  @if (f.remember) {
                    <label><span class="field-label">{{ 'bank.tx.containsText' | translate }}</span>
                      <input class="field bg-surface" maxlength="120" [(ngModel)]="f.containsText" /></label>
                  }
                }
              </fieldset>
              @if (canWrite()) {
                <div class="flex justify-end">
                  <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || (f.remember && f.category && f.containsText.trim().length < 2)" (click)="saveCategory(t, f)">{{ 'bank.save' | translate }}</button>
                </div>
              }
            }
          </section>
        </div>
      </app-drawer>
    }
  `,
})
export class BankTransactionsComponent implements OnInit {
  private api = inject(BankApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  /** Filter to open with (from the Cash tab's counters). */
  initialFilter = input<TransactionFilter | null>(null);

  readonly statuses: BankTxStatus[] = ['UNMATCHED', 'MATCHED', 'IGNORED'];

  filter = signal<TransactionFilter>({});
  q = signal('');
  accounts = signal<BankAccount[]>([]);
  categories = signal<string[]>([]);
  lines = signal<BankTransaction[]>([]);
  total = signal(0);
  totalPages = signal(1);
  page = signal(0);
  busy = signal(false);

  selected = signal<BankTransaction | null>(null);
  candidates = signal<MatchCandidate[]>([]);
  candidatesLoading = signal(false);
  invoiceQuery = signal('');
  searchResults = signal<MatchCandidate[]>([]);
  searching = signal(false);
  searched = signal(false);
  catForm = signal<CategoryForm | null>(null);
  advancePartnerId = signal('');

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    const initial = this.initialFilter();
    if (initial) {
      this.filter.set({ ...initial });
      this.q.set(initial.q ?? '');
    }
    this.api.accounts().subscribe({ next: a => this.accounts.set(a ?? []), error: () => { /* names fall back to "—" */ } });
    this.api.categories().subscribe({ next: c => this.categories.set(c ?? []), error: e => this.fail(e) });
    this.state.loadPartners();
    this.load();
  }

  load(): void {
    this.api.transactions(this.filter(), this.page(), PAGE_SIZE).subscribe({
      next: p => {
        this.lines.set(p.content ?? []);
        this.total.set(p.total_elements ?? (p.content ?? []).length);
        this.totalPages.set(Math.max(1, p.total_pages ?? 1));
      },
      error: e => this.fail(e),
    });
  }

  setFilter(patch: Partial<TransactionFilter>): void {
    this.filter.update(f => ({ ...f, ...patch }));
    this.page.set(0);
    this.load();
  }

  applySearch(): void {
    const q = this.q().trim();
    if (q !== (this.filter().q ?? '')) this.setFilter({ q: q || null });
  }

  hasFilter(): boolean {
    return Object.values(this.filter()).some(v => v !== null && v !== undefined && v !== '');
  }

  clearFilter(): void {
    this.filter.set({});
    this.q.set('');
    this.page.set(0);
    this.load();
  }

  goPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  // Panel
  select(t: BankTransaction): void {
    this.selected.set(t);
    this.catForm.set({ category: t.category ?? '', remember: false, containsText: t.description ?? '' });
    this.candidates.set([]);
    this.resetSearch();
    if (t.status === 'UNMATCHED') this.loadCandidates(t);
  }

  /** Customers for money in, suppliers for money out. */
  advancePartners(t: BankTransaction) {
    const type = t.amount >= 0 ? 'Customer' : 'Vendor';
    return this.state.partners().filter(p => p.type === type).sort((a, b) => a.name.localeCompare(b.name));
  }

  matchAdvance(t: BankTransaction): void {
    const partnerId = this.advancePartnerId();
    if (!partnerId) return;
    this.busy.set(true);
    this.api.matchAdvance(t.id, partnerId).subscribe({
      next: updated => this.done(updated, 'bank.tx.matchedAdvance'),
      error: e => this.fail(e),
    });
  }

  private resetSearch(): void {
    this.invoiceQuery.set('');
    this.advancePartnerId.set('');
    this.searchResults.set([]);
    this.searched.set(false);
  }

  searchInvoices(t: BankTransaction): void {
    const q = this.invoiceQuery().trim();
    if (q.length < 2) return;
    this.searching.set(true);
    this.api.candidates(t.id, q).subscribe({
      next: c => { this.searchResults.set(c ?? []); this.searching.set(false); this.searched.set(true); },
      error: e => { this.searching.set(false); this.fail(e); },
    });
  }

  close(): void {
    this.selected.set(null);
    this.catForm.set(null);
    this.candidates.set([]);
    this.resetSearch();
  }

  private loadCandidates(t: BankTransaction): void {
    this.candidatesLoading.set(true);
    this.api.candidates(t.id).subscribe({
      next: c => { this.candidates.set(c ?? []); this.candidatesLoading.set(false); },
      error: e => { this.candidatesLoading.set(false); this.fail(e); },
    });
  }

  match(t: BankTransaction, c: MatchCandidate): void {
    this.busy.set(true);
    this.api.match(t.id, c.kind, c.id).subscribe({
      next: updated => this.done(updated, 'bank.tx.matched'),
      error: e => this.fail(e),
    });
  }

  async unmatch(t: BankTransaction): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('bank.tx.unmatchTitle'),
      message: this.i18n.t(t.paymentCreated ? 'bank.tx.unmatchPaymentText' : 'bank.tx.unmatchText'),
      confirmLabel: this.i18n.t('bank.tx.unmatch'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.unmatch(t.id).subscribe({
      next: updated => this.done(updated, 'bank.tx.unmatched'),
      error: e => this.fail(e),
    });
  }

  ignore(t: BankTransaction): void {
    this.busy.set(true);
    this.api.ignore(t.id).subscribe({
      next: updated => this.done(updated, 'bank.tx.ignored'),
      error: e => this.fail(e),
    });
  }

  restore(t: BankTransaction): void {
    this.busy.set(true);
    this.api.restore(t.id).subscribe({
      next: updated => this.done(updated, 'bank.tx.restored'),
      error: e => this.fail(e),
    });
  }

  saveCategory(t: BankTransaction, f: CategoryForm): void {
    this.busy.set(true);
    const remember = !!f.category && f.remember;
    this.api.setCategory(t.id, f.category || null, remember, remember ? f.containsText.trim() : null).subscribe({
      next: updated => this.done(updated, remember ? 'bank.tx.categorySavedRule' : 'bank.tx.categorySaved'),
      error: e => this.fail(e),
    });
  }

  categorizeAll(): void {
    this.busy.set(true);
    this.api.categorize().subscribe({
      next: r => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('bank.tx.categorizedN', { n: r?.categorized ?? 0 }), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  /** After an action: show the line as it is now, and refresh the list (it may leave the filter). */
  private done(updated: BankTransaction, messageKey: string): void {
    this.busy.set(false);
    this.toast.show(this.i18n.t(messageKey), { type: 'success' });
    this.lines.update(rows => rows.map(r => (r.id === updated.id ? updated : r)));
    this.select(updated);
    this.load();
  }

  // Display
  accountName(id: string): string {
    return this.accounts().find(a => a.id === id)?.name ?? '—';
  }

  statusBadge(s: BankTxStatus): string {
    return s === 'MATCHED' ? CHIP_TONE.success : s === 'UNMATCHED' ? CHIP_TONE.warning : CHIP_TONE.neutral;
  }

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
  tone(v: number | null | undefined): string { return amountTone(v); }

  // Voice commands of this tab (voice/commands/bank.commands.ts) act through these.
  /** The tab may have just been opened by the command: its lists get a moment to arrive. */
  private async loaded(list: () => unknown[]): Promise<void> {
    for (let waited = 0; !list().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** The line open in the side panel, when the spoken action applies to a line in that state. */
  private openLine(status?: BankTxStatus): BankTransaction {
    const t = this.selected();
    if (!t) throw new VoiceError('nx.tbk.voice.noLineOpen');
    if (status && t.status !== status) throw new VoiceError('nx.tbk.voice.lineNotInState', { status: this.i18n.t('bank.tx.statusName.' + t.status) });
    return t;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'bank.tx.status': s => this.setFilter({ status: String(s) as BankTxStatus }),
    'bank.tx.uncategorized': () => this.setFilter({ category: 'NONE' }),
    'bank.tx.category': async name => {
      await this.loaded(this.categories);
      this.setFilter({ category: this.pick(this.categories(), c => this.category(c), name) });
    },
    'bank.tx.direction': d => this.setFilter({ direction: d === 'IN' ? 'IN' : 'OUT' }),
    'bank.tx.account': async name => {
      await this.loaded(this.accounts);
      this.setFilter({ accountId: this.pick(this.accounts(), a => a.name, name).id });
    },
    'bank.tx.period': when => { const p = when as VoicePeriod; this.setFilter({ from: isoDay(p.from), to: isoDay(p.to) }); },
    'bank.tx.search': q => { this.q.set(String(q)); this.applySearch(); },
    'bank.tx.clear': () => this.clearFilter(),
    'bank.tx.categorizeAll': () => this.categorizeAll(),
    'bank.tx.open': async label => {
      await this.loaded(this.lines);
      this.select(this.pick(this.lines(), l => `${l.description ?? ''} ${l.reference ?? ''}`, label));
    },
    'bank.tx.close': () => { if (this.selected()) this.close(); },
    'bank.tx.match': async () => {
      const t = this.openLine('UNMATCHED');
      for (let waited = 0; this.candidatesLoading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      const first = this.candidates()[0];
      if (!first) throw new VoiceError('nx.tbk.voice.noCandidate');
      this.match(t, first);
    },
    'bank.tx.matchAdvance': partner => {
      const t = this.openLine('UNMATCHED');
      this.advancePartnerId.set(this.pick(this.advancePartners(t), p => p.name, partner).id);
      this.matchAdvance(t);
    },
    'bank.tx.unmatch': () => this.unmatch(this.openLine('MATCHED')),
    'bank.tx.ignore': () => this.ignore(this.openLine('UNMATCHED')),
    'bank.tx.restore': () => this.restore(this.openLine('IGNORED')),
    'bank.tx.setCategory': name => {
      const t = this.openLine();
      this.saveCategory(t, { category: this.pick(this.categories(), c => this.category(c), name), remember: false, containsText: '' });
    },
  }));
}
