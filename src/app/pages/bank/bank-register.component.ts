import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { PartnersService } from '../../services/domains/partners.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { CashApi, CashKind, CashMovement, CashMovementRequest, CashRegister } from '../../services/domains/cash.service';
import { isoDay } from '../../services/domains/closing.service';
import { round2 } from '../../services/domains/vat';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';
import { DialogComponent } from '../../kit/dialog.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoicePeriod } from '../../voice/voice-parser';
import { LedgerPickerComponent, PickerOption } from '../ledger/ledger-picker.component';
import { categoryLabel, errorDetail } from './bank-labels';

const PAGE_SIZE = 50;
/** The bank categories a cash movement can use; TRANSFER is a deposit to the bank, CASH (in) a withdrawal from it. */
const CATEGORIES = ['SALES', 'SUPPLIERS', 'SALARIES', 'SOCIAL_CHARGES', 'TAXES', 'RENT', 'UTILITIES', 'TELECOM', 'FUEL', 'TRAVEL',
  'MEALS', 'OFFICE', 'SOFTWARE', 'MARKETING', 'FEES', 'BANK_FEES', 'LOAN', 'TRANSFER', 'CASH', 'OTHER'];

interface Form {
  date: string;
  kind: CashKind;
  amount: number;
  label: string;
  category: string;
  partnerId: string | null;
  costCenterId: string;
}

/**
 * Cash & Bank → Cash register (caisse, 5161): its balance, the movements read from the ledger
 * lines on the cash account, and "New movement", which posts in the CA journal.
 * Logic carried over from bento-crm. The balance is the page's headline figure and "New movement" its action.
 */
@Component({
  selector: 'app-bank-register',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent, DialogComponent, SegmentedComponent, PaginatorComponent, EmptyStateComponent, LedgerPickerComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
        <div class="tile-white me-auto min-w-56 px-4 py-2.5">
          <div class="num text-[20px] font-medium">{{ money(register()?.balance) }}</div>
          <div class="text-[12px] text-secondary">{{ 'cash.balance' | translate }}@if (register()?.accountCode) { · <span class="num">{{ 'cash.account' | translate: { code: register()?.accountCode ?? '' } }}</span> }</div>
        </div>
        <label><span class="field-label">{{ 'bank.tx.from' | translate }}</span>
          <input type="date" class="field num" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
        <label><span class="field-label">{{ 'bank.tx.to' | translate }}</span>
          <input type="date" class="field num" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
      </div>

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'bank.tx.date' | translate }}</th>
            <th>{{ 'bank.tx.label' | translate }}</th>
            <th>{{ 'bank.journal.partner' | translate }}</th>
            <th>{{ 'cash.source' | translate }}</th>
            <th class="text-end">{{ 'cash.in' | translate }}</th>
            <th class="text-end">{{ 'cash.out' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (m of movements(); track m.id) {
              <tr>
                <td class="t-muted num whitespace-nowrap">{{ date(m.date) }}</td>
                <td class="max-w-48 min-[640px]:max-w-80"><div class="truncate font-medium">{{ m.label || '—' }}</div>
                  @if (m.category) { <div class="truncate text-[12px] text-secondary">{{ category(m.category) }}</div> }</td>
                <td class="hidden max-w-40 truncate min-[768px]:table-cell">{{ m.partnerName || '—' }}</td>
                <td class="t-muted">{{ source(m.sourceType) }}</td>
                <td class="t-num whitespace-nowrap text-conf-high">{{ m.kind === 'IN' ? money(m.amount) : '' }}</td>
                <td class="t-num whitespace-nowrap text-danger">{{ m.kind === 'OUT' ? money(m.amount) : '' }}</td>
                <td class="text-end">
                  <div class="inline-flex items-center gap-1">
                    @if (m.entryId) {
                      <a class="btn btn-white btn-icon btn-sm w-8" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: m.entryId }"
                         [attr.title]="'ledger.viewEntry' | translate" [attr.aria-label]="'ledger.viewEntry' | translate"><app-icon name="menu_book" [size]="16" /></a>
                    }
                    @if (canWrite() && m.sourceType === 'CASH') {
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" [disabled]="busy()" (click)="remove(m)" [attr.title]="'cash.delete' | translate" [attr.aria-label]="'cash.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7"><app-empty-state icon="point_of_sale" [title]="'cash.emptyTitle' | translate" [text]="'cash.emptyText' | translate" /></td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (totalPages() > 1) {
        <app-paginator [total]="total()" [size]="pageSize" [page]="page()" (pageChange)="goPage($event)" />
      }
    </section>

    <app-dialog [open]="!!form()" [title]="'cash.newTitle' | translate" [width]="560" [closeLabel]="'assets.cancel' | translate" (closed)="form.set(null)">
      @if (form(); as f) {
        <div class="card p-4">
          <fieldset class="m-0 grid min-w-0 gap-3 border-0 p-0" [disabled]="busy()">
            <app-segmented [options]="kindOptions()" [value]="f.kind" (valueChange)="pickKind($event)" [attr.aria-label]="'cash.kind' | translate" />
            <div class="grid grid-cols-2 gap-3">
              <label class="min-w-0"><span class="field-label">{{ 'bank.tx.date' | translate }} *</span>
                <input type="date" class="field num" [ngModel]="f.date" (ngModelChange)="patch({ date: $event })" /></label>
              <label class="min-w-0"><span class="field-label">{{ 'bank.tx.amount' | translate }} *</span>
                <input type="number" min="0" step="0.01" class="field num" [ngModel]="f.amount" (ngModelChange)="patch({ amount: +$event || 0 })" /></label>
            </div>
            <label><span class="field-label">{{ 'bank.tx.label' | translate }} *</span>
              <input class="field" maxlength="255" [ngModel]="f.label" (ngModelChange)="patch({ label: $event })" /></label>
            <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
              <label class="min-w-0"><span class="field-label">{{ 'cash.category' | translate }}</span>
                <select class="field" [ngModel]="f.category" (ngModelChange)="patch({ category: $event })">
                  <option value="">—</option>
                  @for (c of categories; track c) { <option [value]="c">{{ category(c) }}</option> }
                </select></label>
              <div class="min-w-0"><span class="field-label">{{ 'bank.journal.partner' | translate }}</span>
                <app-ledger-picker [items]="partnerOptions()" [value]="f.partnerId" (valueChange)="patch({ partnerId: $event })"
                                   [allowClear]="true" [placeholder]="'bank.tx.pickPartner' | translate" [ariaLabel]="'bank.journal.partner' | translate" /></div>
            </div>
            @if (f.category === 'TRANSFER' || f.category === 'CASH') {
              <p class="text-[12px] text-secondary">{{ ('cash.categoryHint.' + f.category) | translate }}</p>
            }
            @if (groups.costCenters().length) {
              <label><span class="field-label">{{ 'assets.costCenter' | translate }}</span>
                <select class="field" [ngModel]="f.costCenterId" (ngModelChange)="patch({ costCenterId: $event })">
                  <option value="">—</option>
                  @for (c of groups.costCenters(); track c.id) { <option [value]="c.id">{{ c.code }} · {{ c.name }}</option> }
                </select></label>
            }
          </fieldset>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'assets.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !valid()" (click)="save()">{{ 'cash.save' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class BankRegisterComponent implements OnInit {
  private api = inject(CashApi);
  private partners = inject(PartnersService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  groups = inject(LedgerGroupsStore);

  readonly kinds: CashKind[] = ['IN', 'OUT'];
  readonly categories = CATEGORIES;

  register = signal<CashRegister | null>(null);
  movements = signal<CashMovement[]>([]);
  from = signal('');
  to = signal('');
  page = signal(0);
  total = signal(0);
  totalPages = signal(1);
  busy = signal(false);
  form = signal<Form | null>(null);

  partnerOptions = computed<PickerOption[]>(() => this.partners.allPartners().map(p => ({ id: p.id, label: p.name, hint: p.type })));

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.groups.ensure(true);
    this.partners.load();
    this.load();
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
    this.api.register().subscribe({ next: r => this.register.set(r ?? null), error: e => this.fail(e) });
    this.api.movements({ from: this.from() || null, to: this.to() || null }, this.page(), PAGE_SIZE).subscribe({
      next: p => {
        this.movements.set(p?.content ?? []);
        this.total.set(p?.total_elements ?? (p?.content ?? []).length);
        this.totalPages.set(Math.max(1, p?.total_pages ?? 1));
      },
      error: e => this.fail(e),
    });
  }

  openNew(): void {
    this.form.set({ date: isoDay(new Date()), kind: 'OUT', amount: 0, label: '', category: '', partnerId: null, costCenterId: '' });
  }

  patch(change: Partial<Form>): void {
    this.form.update(f => (f ? { ...f, ...change } : f));
  }

  valid(): boolean {
    const f = this.form();
    return !!f && !!f.date && f.amount > 0 && !!f.label.trim();
  }

  save(): void {
    const f = this.form();
    if (!f || !this.valid()) return;
    const body: CashMovementRequest = { date: f.date, kind: f.kind, amount: round2(f.amount), label: f.label.trim() };
    if (f.category) body.category = f.category;
    if (f.partnerId) body.partnerId = f.partnerId;
    if (f.costCenterId) body.costCenterId = f.costCenterId;
    this.busy.set(true);
    this.api.create(body).subscribe({
      next: () => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('cash.saved'), { type: 'success' });
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  async remove(m: CashMovement): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('cash.deleteTitle'), message: this.i18n.t('ledger.closing.reverseText'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.remove(m.id).subscribe({
      next: () => { this.busy.set(false); this.load(); },
      error: e => this.fail(e),
    });
  }

  source(s: string | null | undefined): string {
    if (!s) return '—';
    const key = `ledger.source.${s}`;
    const label = this.i18n.t(key);
    return label === key ? s : label;
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  category(c: string | null | undefined): string { return categoryLabel(this.i18n, c); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('cash.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly pageSize = PAGE_SIZE;
  kindOptions = computed<SegOption[]>(() => this.kinds.map(k => ({ value: k, label: this.i18n.t('cash.kindName.' + k) })));
  pickKind(value: string): void { this.patch({ kind: value === 'IN' ? 'IN' : 'OUT' }); }

  // Voice commands of this tab (voice/commands/bank.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'bank.register.new': (kind, amount, label) => {
      this.openNew();
      this.patch({
        ...(kind === 'IN' || kind === 'OUT' ? { kind } : {}),
        ...(typeof amount === 'number' && amount > 0 ? { amount } : {}),
        ...(label ? { label: String(label) } : {}),
      });
    },
    'bank.register.period': when => { const p = when as VoicePeriod; this.from.set(isoDay(p.from)); this.to.set(isoDay(p.to)); this.reload(); },
  }));
}
