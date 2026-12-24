import { Component, DestroyRef, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import {
  CostCenter, Entry, EntryFilter, Journal, LedgerAccount, LedgerApi,
} from '../../services/domains/ledger.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { canPostEntry, defaultPeriod, entryTotals, isoDate, lineError, toAmount } from '../../shared/ledger.util';
import { LedgerPickerComponent, PickerOption } from './ledger-picker.component';
import { errorDetail, sideAmount, sourceLabel, sourceRoute } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { DrawerComponent } from '../../kit/drawer.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

/** Journals a manual entry may be posted in. */
const MANUAL_KINDS = ['MISC', 'OPENING'];

interface DraftLine {
  key: number;
  accountId: string | null;
  partnerId: string | null;
  costCenterId: string | null;
  label: string;
  debit: number | null;
  credit: number | null;
}

interface EntryForm {
  journalId: string | null;
  entryDate: string;
  description: string;
}

interface ReverseForm {
  entry: Entry;
  entryDate: string;
  description: string;
}

/**
 * General Ledger → Journal entries: the posted entries, filtered and paged; one opens in a side
 * panel with its lines and can be reversed. Manual entries (OD, AN) are typed in a modal that only
 * saves once debit equals credit. Entries are never edited or deleted.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-entries',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, DialogComponent, DrawerComponent, EmptyStateComponent, IconComponent, PaginatorComponent, LedgerPickerComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:grid-cols-3 min-[1280px]:grid-cols-5">
        <label class="col-span-2 min-w-0 min-[768px]:col-span-1"><span class="field-label">{{ 'ledger.journal' | translate }}</span>
          <select class="field" [ngModel]="filter().journalId ?? ''" (ngModelChange)="setFilter({ journalId: $event || null })">
            <option value="">{{ 'ledger.allJournals' | translate }}</option>
            @for (j of journals(); track j.id) { <option [value]="j.id">{{ j.code }} · {{ j.name }}</option> }
          </select></label>
        <label class="min-w-0"><span class="field-label">{{ 'ledger.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().from ?? ''" (ngModelChange)="setFilter({ from: $event || null })" /></label>
        <label class="min-w-0"><span class="field-label">{{ 'ledger.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="filter().to ?? ''" (ngModelChange)="setFilter({ to: $event || null })" /></label>
        <div class="col-span-2 min-w-0 min-[768px]:col-span-1"><span class="field-label">{{ 'ledger.account' | translate }}</span>
          <app-ledger-picker [items]="accountOptions()" [value]="filter().accountId ?? null" (valueChange)="setFilter({ accountId: $event })"
                             [allowClear]="true" [clearLabel]="'ledger.allAccounts' | translate" [placeholder]="'ledger.allAccounts' | translate"
                             [emptyLabel]="'ledger.noMatch' | translate" [ariaLabel]="'ledger.account' | translate" /></div>
        <label class="col-span-2 min-w-0 min-[1280px]:col-span-1"><span class="field-label">{{ 'ledger.search' | translate }}</span>
          <input class="field" type="search" [placeholder]="'ledger.entries.searchHint' | translate" [ngModel]="q()"
                 (ngModelChange)="q.set($event)" (keyup.enter)="applySearch()" (blur)="applySearch()" /></label>
      </div>
      <div class="flex flex-wrap justify-end gap-1 px-2 pb-3">
        <button type="button" class="btn btn-ghost btn-sm" (click)="resetFilter()">{{ 'ledger.reset' | translate }}</button>
        @if (canWrite()) {
          <button type="button" class="btn btn-black btn-sm" (click)="openNew()"><app-icon name="add" [size]="16" />{{ 'ledger.entries.new' | translate }}</button>
        }
      </div>

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.entries.number' | translate }}</th>
            <th>{{ 'ledger.date' | translate }}</th>
            <th>{{ 'ledger.journal' | translate }}</th>
            <th>{{ 'ledger.description' | translate }}</th>
            <th class="text-end">{{ 'ledger.amount' | translate }}</th>
            <th class="hidden min-[1024px]:table-cell">{{ 'ledger.entries.source' | translate }}</th>
          </tr></thead>
          <tbody>
            @for (e of entries(); track e.id) {
              <tr [class]="selected()?.id === e.id ? 'bg-white' : ''">
                <td class="whitespace-nowrap">
                  <button type="button" class="num border-0 bg-transparent p-0 font-medium hover:underline" (click)="select(e)">{{ e.number }}</button>
                </td>
                <td class="t-muted num whitespace-nowrap">{{ date(e.entryDate) }}</td>
                <td class="whitespace-nowrap"><span class="chip chip-white">{{ e.journalCode }}</span></td>
                <td class="max-w-48 min-[640px]:max-w-80">
                  <div class="truncate">{{ e.description || '—' }}</div>
                  @if (e.reversedById) { <span class="chip chip-neutral mt-1 text-conf-mid">{{ 'ledger.entries.reversed' | translate }}</span> }
                  @if (e.reversalOfId) { <span class="chip chip-neutral mt-1">{{ 'ledger.entries.reversal' | translate }}</span> }
                </td>
                <td class="t-num whitespace-nowrap">{{ money(e.totalDebit) }}</td>
                <td class="t-muted hidden whitespace-nowrap min-[1024px]:table-cell">
                  {{ source(e.sourceType) }}
                  @if (e.sourceLabel) {
                    @if (link(e.sourceType, e.sourceId); as r) {
                      <div class="max-w-48 truncate text-[12px]"><a class="text-black underline" [routerLink]="r.path" [queryParams]="r.query">{{ e.sourceLabel }}</a></div>
                    } @else {
                      <div class="max-w-48 truncate text-[12px]">{{ e.sourceLabel }}</div>
                    }
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6">
                <app-empty-state icon="receipt_long" [title]="(loading() ? 'ledger.loading' : 'ledger.entries.emptyTitle') | translate"
                                 [text]="loading() ? '' : ('ledger.entries.emptyText' | translate)" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (total() > 0) {
        <app-paginator [total]="total()" [size]="size()" [sizes]="pageSizes" [page]="page()" (sizeChange)="pickSize($event)" (pageChange)="pickPage($event)" />
      }
    </section>

    <!-- One entry -->
    @if (selected(); as e) {
      <app-drawer [open]="true" [title]="e.number" [closeLabel]="'ledger.close' | translate" (closed)="drawerClosed()">
        <ng-container head>
          <h2 class="card-title num">{{ e.number }}</h2>
          <p class="card-desc"><span class="num">{{ date(e.entryDate) }}</span> · {{ journalName(e) }}</p>
        </ng-container>

        <div class="grid gap-2">
          <section class="tile-white grid gap-3 px-4 py-4">
            <p class="break-words text-[14px] font-medium">{{ e.description || '—' }}</p>
            <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
              <dt class="text-secondary">{{ 'ledger.entries.source' | translate }}</dt>
              <dd class="m-0 break-words">{{ source(e.sourceType) }}@if (e.sourceLabel) { ·
                @if (link(e.sourceType, e.sourceId); as r) { <a class="text-black underline" [routerLink]="r.path" [queryParams]="r.query">{{ e.sourceLabel }}</a> }
                @else { {{ e.sourceLabel }} } }</dd>
              <dt class="text-secondary">{{ 'ledger.entries.postedBy' | translate }}</dt><dd class="m-0">{{ e.postedBy || '—' }}</dd>
              <dt class="text-secondary">{{ 'ledger.entries.postedOn' | translate }}</dt><dd class="num m-0">{{ date(e.createdAt) }}</dd>
            </dl>
          </section>
          @if (e.reversedById) {
            <div class="tile-white flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]" role="status">
              <app-icon name="undo" [size]="18" class="text-conf-mid" />
              <span class="min-w-0 flex-1">{{ 'ledger.entries.reversedText' | translate }}</span>
              <button type="button" class="btn btn-surface btn-sm" (click)="openById(e.reversedById)">{{ 'ledger.entries.openReversal' | translate }}</button>
            </div>
          }
          @if (e.reversalOfId) {
            <div class="tile-white flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]" role="status">
              <app-icon name="info" [size]="18" class="text-secondary" />
              <span class="min-w-0 flex-1">{{ 'ledger.entries.reversalText' | translate }}</span>
              <button type="button" class="btn btn-surface btn-sm" (click)="openById(e.reversalOfId)">{{ 'ledger.entries.openOriginal' | translate }}</button>
            </div>
          }

          <section class="tile-white px-1 py-1">
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'ledger.account' | translate }}</th>
                  <th>{{ 'ledger.label' | translate }}</th>
                  <th class="text-end">{{ 'ledger.debit' | translate }}</th>
                  <th class="text-end">{{ 'ledger.credit' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (l of e.lines ?? []; track l.id) {
                    <tr>
                      <td class="min-w-40">
                        <div><span class="num font-medium">{{ l.accountCode }}</span> · {{ l.accountName }}</div>
                        @if (l.partnerName || l.costCenterCode) {
                          <div class="text-[12px] text-secondary">{{ l.partnerName }}@if (l.partnerName && l.costCenterCode) { · }@if (l.costCenterCode) { {{ 'ledger.costCenterShort' | translate }} {{ l.costCenterCode }} }</div>
                        }
                      </td>
                      <td class="t-muted">{{ l.label || '—' }}</td>
                      <td class="t-num whitespace-nowrap">{{ side(l.debit) }}</td>
                      <td class="t-num whitespace-nowrap">{{ side(l.credit) }}</td>
                    </tr>
                  }
                  <tr>
                    <td colspan="2" class="bg-surface font-medium">{{ 'ledger.total' | translate }}</td>
                    <td class="t-num whitespace-nowrap bg-surface">{{ money(e.totalDebit) }}</td>
                    <td class="t-num whitespace-nowrap bg-surface">{{ money(e.totalCredit) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          @if (canWrite() && !e.reversedById && !e.reversalOfId) {
            <div class="flex justify-end">
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openReverse(e)"><app-icon name="undo" [size]="16" />{{ 'ledger.entries.reverse' | translate }}</button>
            </div>
          }
        </div>
      </app-drawer>
    }

    <!-- New manual entry -->
    @if (form(); as f) {
      <app-dialog [open]="true" [title]="'ledger.entries.new' | translate" [subtitle]="'ledger.entries.newHint' | translate" [width]="1040"
        [closeLabel]="'ledger.cancel' | translate" (closed)="form.set(null)">
        <div class="card grid gap-4 p-4">
          <fieldset class="m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-0 min-[640px]:grid-cols-4" [disabled]="busy()">
            <label class="block min-w-0"><span class="field-label">{{ 'ledger.journal' | translate }}</span>
              <select class="field" name="ledger-entry-journal" [(ngModel)]="f.journalId">
                @for (j of manualJournals(); track j.id) { <option [ngValue]="j.id">{{ j.code }} · {{ j.name }}</option> }
              </select></label>
            <label class="block min-w-0"><span class="field-label">{{ 'ledger.date' | translate }}</span>
              <input type="date" class="field num" name="ledger-entry-date" [(ngModel)]="f.entryDate" /></label>
            <label class="block min-w-0 min-[640px]:col-span-2"><span class="field-label">{{ 'ledger.description' | translate }}</span>
              <input class="field" name="ledger-entry-description" maxlength="255" [(ngModel)]="f.description" /></label>
          </fieldset>

          <div class="grid gap-2">
            <div class="hidden grid-cols-12 gap-2 pe-10 text-[12px] font-medium text-secondary min-[1024px]:grid">
              <span class="col-span-3">{{ 'ledger.account' | translate }}</span>
              <span class="col-span-2">{{ 'ledger.partner' | translate }}</span>
              <span class="col-span-1">{{ 'ledger.costCenterShort' | translate }}</span>
              <span class="col-span-2">{{ 'ledger.label' | translate }}</span>
              <span class="col-span-2 text-end">{{ 'ledger.debit' | translate }}</span>
              <span class="col-span-2 text-end">{{ 'ledger.credit' | translate }}</span>
            </div>
            @for (l of lines(); track l.key; let i = $index) {
              <div class="flex items-start gap-2 border-b border-line pb-2 min-[1024px]:border-0 min-[1024px]:pb-0">
                <div class="grid min-w-0 flex-1 grid-cols-2 gap-2 min-[1024px]:grid-cols-12">
                  <div class="col-span-2 min-w-0 min-[1024px]:col-span-3"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.account' | translate }}</span>
                    <app-ledger-picker [items]="accountOptions()" [value]="l.accountId" (valueChange)="patch(i, { accountId: $event })"
                                       [placeholder]="'ledger.entries.pickAccount' | translate" [emptyLabel]="'ledger.noMatch' | translate"
                                       [ariaLabel]="'ledger.account' | translate" [disabled]="busy()" /></div>
                  <div class="col-span-2 min-w-0 min-[640px]:col-span-1 min-[1024px]:col-span-2"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.partner' | translate }}</span>
                    <app-ledger-picker [items]="partnerOptions()" [value]="l.partnerId" (valueChange)="patch(i, { partnerId: $event })"
                                       [allowClear]="true" [placeholder]="'ledger.optional' | translate" [emptyLabel]="'ledger.noMatch' | translate"
                                       [ariaLabel]="'ledger.partner' | translate" [disabled]="busy()" /></div>
                  <label class="col-span-2 block min-w-0 min-[640px]:col-span-1 min-[1024px]:col-span-1"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.costCenter' | translate }}</span>
                    <select class="field" [disabled]="busy()" [ngModel]="l.costCenterId" (ngModelChange)="patch(i, { costCenterId: $event })">
                      <option [ngValue]="null">—</option>
                      @for (c of costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                    </select></label>
                  <label class="col-span-2 block min-w-0 min-[1024px]:col-span-2"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.label' | translate }}</span>
                    <input class="field" maxlength="255" [disabled]="busy()" [ngModel]="l.label" (ngModelChange)="patch(i, { label: $event })"
                           [placeholder]="f.description" /></label>
                  <label class="block min-w-0 min-[1024px]:col-span-2"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.debit' | translate }}</span>
                    <input type="number" min="0" step="0.01" inputmode="decimal" class="field num text-end" [disabled]="busy()"
                           [ngModel]="l.debit" (ngModelChange)="patch(i, { debit: $event })" /></label>
                  <label class="block min-w-0 min-[1024px]:col-span-2"><span class="field-label min-[1024px]:sr-only">{{ 'ledger.credit' | translate }}</span>
                    <input type="number" min="0" step="0.01" inputmode="decimal" class="field num text-end" [disabled]="busy()"
                           [ngModel]="l.credit" (ngModelChange)="patch(i, { credit: $event })" /></label>
                  @if (lineIssue(l); as issue) {
                    <p class="field-error col-span-2 min-[1024px]:col-span-12" role="alert">{{ ('ledger.entries.lineError.' + issue) | translate }}</p>
                  }
                </div>
                <button type="button" class="btn btn-white btn-icon btn-sm mt-6 w-8 flex-none min-[1024px]:mt-1.5" [disabled]="busy() || lines().length <= 2" (click)="removeLine(i)"
                        [attr.aria-label]="'ledger.entries.removeLine' | translate"><app-icon name="delete" [size]="16" /></button>
              </div>
            }
            <div><button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="addLine()"><app-icon name="add" [size]="16" />{{ 'ledger.entries.addLine' | translate }}</button></div>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-line pt-3 text-[13px]">
            <span class="text-secondary">{{ 'ledger.debit' | translate }} <span class="num font-medium text-black">{{ money(totals().debit) }}</span></span>
            <span class="text-secondary">{{ 'ledger.credit' | translate }} <span class="num font-medium text-black">{{ money(totals().credit) }}</span></span>
            <span class="text-secondary">{{ 'ledger.entries.difference' | translate }}
              <span class="num font-medium" [class]="totals().difference !== 0 ? 'text-danger' : 'text-conf-high'">{{ money(totals().difference) }}</span></span>
          </div>
        </div>

        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'ledger.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !canSave()" (click)="save(f)">{{ 'ledger.entries.post' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- Reverse -->
    @if (reverseForm(); as r) {
      <app-dialog [open]="true" [title]="'ledger.entries.reverseTitle' | translate: { number: r.entry.number }" [subtitle]="'ledger.entries.reverseHint' | translate"
        [closeLabel]="'ledger.cancel' | translate" (closed)="reverseForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'ledger.date' | translate }}</span>
            <input type="date" class="field num" name="ledger-reverse-date" [(ngModel)]="r.entryDate" /></label>
          <label class="block"><span class="field-label">{{ 'ledger.description' | translate }}</span>
            <input class="field" name="ledger-reverse-description" maxlength="255" [(ngModel)]="r.description" [placeholder]="'ledger.entries.reverseDefault' | translate: { number: r.entry.number }" /></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="reverseForm.set(null)">{{ 'ledger.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !r.entryDate" (click)="reverse(r)">{{ 'ledger.entries.reverse' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class LedgerEntriesComponent implements OnInit {
  private api = inject(LedgerApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  /** An entry to open (from the general ledger, or ?entry= from a document's "View journal entry"). */
  openEntryId = input<string | null>(null);
  /** The side panel was closed. */
  closed = output<void>();

  filter = signal<EntryFilter>({ ...defaultPeriod() });
  q = signal('');
  journals = signal<Journal[]>([]);
  accounts = signal<LedgerAccount[]>([]);
  costCenters = signal<CostCenter[]>([]);
  entries = signal<Entry[]>([]);
  loading = signal(true);
  total = signal(0);
  totalPages = signal(1);
  page = signal(0);
  size = signal(20);
  busy = signal(false);
  selected = signal<Entry | null>(null);

  form = signal<EntryForm | null>(null);
  lines = signal<DraftLine[]>([]);
  reverseForm = signal<ReverseForm | null>(null);
  private nextKey = 1;

  manualJournals = computed(() => this.journals().filter(j => MANUAL_KINDS.includes(j.kind)));
  accountOptions = computed<PickerOption[]>(() => this.accounts().map(a => ({ id: a.id, code: a.code, label: a.name })));
  partnerOptions = computed<PickerOption[]>(() =>
    this.state.partners().map(p => ({ id: p.id, label: p.name, hint: p.type })).sort((a, b) => a.label.localeCompare(b.label)));
  totals = computed(() => entryTotals(this.lines()));
  /** A method, not a computed: the form's fields are edited in place through ngModel, which a computed would not see. */
  canSave(): boolean {
    const f = this.form();
    return !!f && !!f.entryDate && !!f.description.trim() && canPostEntry(this.lines());
  }

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }

  ngOnInit(): void {
    this.api.journals().subscribe({ next: j => this.journals.set(j ?? []), error: e => this.fail(e) });
    this.api.accounts().subscribe({ next: a => this.accounts.set(a ?? []), error: e => this.fail(e) });
    this.api.costCenters().subscribe({ next: c => this.costCenters.set(c ?? []), error: () => { /* the picker stays empty */ } });
    this.ready = true;
    this.load();
  }

  constructor() {
    // Opens the entry asked for on arrival, and again when the link changes while the tab is open.
    effect(() => {
      const id = this.openEntryId();
      if (id) untracked(() => this.openById(id));
    });
  }

  load(): void {
    this.loading.set(true);
    this.api.entries(this.filter(), this.page(), this.size()).subscribe({
      next: p => {
        this.entries.set(p.content ?? []);
        this.total.set(p.total_elements ?? (p.content ?? []).length);
        this.totalPages.set(Math.max(1, p.total_pages ?? 1));
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setFilter(patch: Partial<EntryFilter>): void {
    this.filter.update(f => ({ ...f, ...patch }));
    this.page.set(0);
    this.load();
  }

  applySearch(): void {
    const q = this.q().trim();
    if (q !== (this.filter().q ?? '')) this.setFilter({ q: q || null });
  }

  resetFilter(): void {
    this.filter.set({ ...defaultPeriod() });
    this.q.set('');
    this.page.set(0);
    this.load();
  }

  goPage(p: number): void {
    this.page.set(Math.max(0, p));
    this.load();
  }

  setSize(n: number): void {
    this.size.set(Number(n) || 20);
    this.page.set(0);
    this.load();
  }

  // Detail
  select(e: Entry): void {
    this.selected.set(e);
    this.openById(e.id);
  }

  /** Loads an entry in full (with its lines) into the side panel. */
  openById(id: string): void {
    this.api.entry(id).subscribe({
      next: full => this.selected.set(full),
      error: e => this.fail(e),
    });
  }

  close(): void {
    this.selected.set(null);
    this.closed.emit();
  }

  journalName(e: Entry): string {
    const j = this.journals().find(x => x.id === e.journalId);
    return j ? `${j.code} · ${j.name}` : e.journalCode;
  }

  // New entry
  openNew(): void {
    this.state.loadPartners();
    const od = this.manualJournals().find(j => j.kind === 'MISC') ?? this.manualJournals()[0];
    this.form.set({ journalId: od?.id ?? null, entryDate: isoDate(new Date()), description: '' });
    this.lines.set([this.blankLine(), this.blankLine()]);
  }

  private blankLine(): DraftLine {
    return { key: this.nextKey++, accountId: null, partnerId: null, costCenterId: null, label: '', debit: null, credit: null };
  }

  /** A new line starts with what is still missing on the other side, so two clicks balance an entry. */
  addLine(): void {
    const diff = this.totals().difference;
    const line = this.blankLine();
    if (diff > 0) line.credit = diff;
    else if (diff < 0) line.debit = -diff;
    this.lines.update(ls => [...ls, line]);
  }

  removeLine(i: number): void {
    this.lines.update(ls => ls.filter((_, j) => j !== i));
  }

  patch(i: number, p: Partial<DraftLine>): void {
    this.lines.update(ls => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  }

  /** Only once something was typed on the line, so a fresh line is not shown as an error. */
  lineIssue(l: DraftLine): string | null {
    if (l.debit === null && l.credit === null) return null;
    const err = lineError(l);
    return err === 'none' && (l.debit === null || l.credit === null) ? null : err;
  }

  save(f: EntryForm): void {
    if (!this.canSave()) return;
    this.busy.set(true);
    this.api.createEntry({
      journalId: f.journalId,
      entryDate: f.entryDate,
      description: f.description.trim(),
      lines: this.lines().map(l => ({
        accountId: l.accountId as string,
        partnerId: l.partnerId,
        costCenterId: l.costCenterId,
        label: l.label.trim() || null,
        debit: toAmount(l.debit),
        credit: toAmount(l.credit),
      })),
    }).subscribe({
      next: created => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('ledger.entries.posted', { number: created.number }), { type: 'success' });
        this.selected.set(created);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  // Reverse
  openReverse(e: Entry): void {
    this.reverseForm.set({ entry: e, entryDate: isoDate(new Date()), description: '' });
  }

  reverse(r: ReverseForm): void {
    this.busy.set(true);
    this.api.reverseEntry(r.entry.id, { entryDate: r.entryDate, description: r.description.trim() || null }).subscribe({
      next: created => {
        this.busy.set(false);
        this.reverseForm.set(null);
        this.toast.show(this.i18n.t('ledger.entries.reversedToast', { number: created.number }), { type: 'success' });
        this.selected.set(created);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  side(v: number | null | undefined): string { return sideAmount(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  source(s: string | null | undefined): string { return sourceLabel(this.i18n, s); }
  link(s: string | null | undefined, id?: string | null) { return sourceRoute(s, id, this.state.hasAuthority('PAYROLL_READ')); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly pageSizes = [10, 20, 50, 100];
  private ready = false;

  /** The kit paginator reports the size, then page 0: each loads once. */
  pickSize(n: number): void { if (Number(n) !== this.size()) this.setSize(n); }
  pickPage(p: number): void { if (p !== this.page()) this.goPage(p); }

  /** Escape also reaches the panel while a dialog is open over it: the dialog closes, the panel stays. */
  drawerClosed(): void {
    if (this.form() || this.reverseForm()) return;
    this.close();
  }

  /** "Show the journal entries for last month" (voice navigation) opens the tab with ?from= and ?to=. */
  private urlPeriod = '';
  private periodFromUrl = inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
    const day = (v: string | null): string => {
      if (!v) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? '' : isoDate(d);
    };
    const from = day(params.get('from')), to = day(params.get('to'));
    const key = `${from}|${to}`;
    if ((!from && !to) || key === this.urlPeriod) return;
    this.urlPeriod = key;
    this.filter.update(f => ({ ...f, ...(from ? { from } : {}), ...(to ? { to } : {}) }));
    if (this.ready) { this.page.set(0); this.load(); }
  });

  // Voice commands of this tab (voice/commands/ledger.commands.ts) act through these.
  private async waitFor(done: () => boolean): Promise<void> {
    for (let waited = 0; !done() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private mayWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tgl.voice.readOnly');
  }
  /** An entry by its spoken number: "OD 2026 12" reads OD-2026-0012; looked up in the list, then on the server. */
  private async findEntry(spoken: unknown): Promise<Entry> {
    const said = normalize(String(spoken));
    const key = (s: string): string => normalize(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(p => p.replace(/^0+(?=\d)/, '')).join(' ');
    const wanted = key(said);
    const match = (list: Entry[]): Entry | undefined =>
      list.find(e => key(e.number) === wanted) ?? list.find(e => key(e.number).endsWith(' ' + wanted)) ?? (list.length === 1 ? list[0] : undefined);
    await this.waitFor(() => !this.loading());
    let hit = match(this.entries().filter(e => key(e.number).includes(wanted)));
    for (const q of [String(spoken).trim(), said.replace(/\s+/g, '-'), said.split(' ').pop() ?? '']) {
      if (hit || !q) break;
      const p = await firstValueFrom(this.api.entries({ q }, 0, 50));
      hit = match((p.content ?? []).filter(e => key(e.number).includes(wanted)));
    }
    if (!hit) throw new VoiceError('nx.tgl.voice.noEntry', { number: String(spoken) });
    return hit;
  }
  /** The entry open in the side panel, or the one named. */
  private async target(spoken?: unknown): Promise<Entry> {
    if (spoken) return this.findEntry(spoken);
    const e = this.selected();
    if (!e) throw new VoiceError('nx.tgl.voice.noEntryOpen');
    return e;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledger.entries.open': async number => this.select(await this.findEntry(number)),
    'ledger.entries.close': () => { if (this.selected()) this.close(); },
    'ledger.entries.openLinked': () => {
      const e = this.selected();
      const id = e?.reversedById || e?.reversalOfId;
      if (!id) throw new VoiceError('nx.tgl.voice.noLinkedEntry');
      this.openById(id);
    },
    'ledger.entries.journal': async name => {
      await this.waitFor(() => this.journals().length > 0);
      const wanted = normalize(String(name));
      const hit = this.journals().find(j => normalize(j.code) === wanted || normalize(j.name) === wanted) ?? this.journals().find(j => normalize(j.name).includes(wanted));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
      this.setFilter({ journalId: hit.id });
    },
    'ledger.entries.account': async name => {
      await this.waitFor(() => this.accounts().length > 0);
      const wanted = normalize(String(name));
      const code = wanted.replace(/\s/g, '');
      const hit = this.accounts().find(a => a.code === code) ?? this.accounts().find(a => normalize(a.name) === wanted) ?? this.accounts().find(a => normalize(a.name).includes(wanted));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
      this.setFilter({ accountId: hit.id });
    },
    'ledger.entries.search': q => { this.q.set(String(q)); this.applySearch(); },
    'ledger.entries.reset': () => this.resetFilter(),
    'ledger.entries.new': async description => {
      this.mayWrite();
      await this.waitFor(() => this.journals().length > 0);
      this.openNew();
      if (description) this.form.update(f => (f ? { ...f, description: String(description).slice(0, 255) } : f));
    },
    'ledger.entries.addLine': () => {
      if (!this.form()) throw new VoiceError('nx.tgl.voice.noEntryForm');
      this.addLine();
    },
    'ledger.entries.post': () => {
      const f = this.form();
      if (!f) throw new VoiceError('nx.tgl.voice.noEntryForm');
      if (!this.canSave()) throw new VoiceError('nx.tgl.voice.unbalanced');
      this.save(f);
    },
    'ledger.entries.cancel': () => { this.form.set(null); this.reverseForm.set(null); },
    /** Opens the reversal dialog of the open entry, or of the one named; "confirm the reversal" then posts it. */
    'ledger.entries.reverse': async number => {
      this.mayWrite();
      let e = await this.target(number);
      if (number) { this.select(e); e = await firstValueFrom(this.api.entry(e.id)); }
      if (e.reversedById || e.reversalOfId) throw new VoiceError('nx.tgl.voice.notReversible', { number: e.number });
      this.openReverse(e);
    },
    'ledger.entries.reverse.confirm': () => {
      const r = this.reverseForm();
      if (!r) throw new VoiceError('nx.tgl.voice.noReversal');
      this.reverse(r);
    },
  }));
}
