import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  AssetCategory, AssetRegister, AssetStatus, AssetsApi, DepreciationResult, FALLBACK_ASSET_CATEGORIES, FixedAsset,
  RegisterRow, RegisterTotals, ScheduleRow,
} from '../../services/domains/assets.service';
import { isoDay, lastMonthEnd } from '../../services/domains/closing.service';
import { round2 } from '../../services/domains/vat';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { AssetDialogComponent } from './asset-dialog.component';
import { assetCategoryLabel } from './asset-labels';
import { PageComponent } from '../../kit/page.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { DialogComponent } from '../../kit/dialog.component';
import { DrawerComponent } from '../../kit/drawer.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { integer, moneyParts } from '../../kit/money';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

type View = 'list' | 'register';
type StatusFilter = 'ALL' | AssetStatus;

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/**
 * Fixed assets (immobilisations): the list with its totals, a drawer per asset with its
 * depreciation schedule, create / edit / dispose, the monthly depreciation run, and the fixed-asset
 * register of a year (the tax return table), which can be printed.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-assets',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, SegmentedComponent, KpiCardComponent, DialogComponent, DrawerComponent, IconComponent, EmptyStateComponent, AssetDialogComponent],
  template: `
    <app-page [label]="'assets.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing"
      [action]="canWrite() ? ('assets.new' | translate) : ''" (act)="creating.set(true)">
      <p class="mb-2 text-[13px] text-secondary">{{ 'assets.subtitle' | translate }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <app-segmented class="min-w-0 flex-1 min-[768px]:max-w-[420px]" [options]="viewOptions()" [value]="view()" (valueChange)="pickView($event)" />
        @if (canWrite()) {
          <button type="button" class="btn btn-white ms-auto" (click)="openDepreciate()"><app-icon name="trending_down" [size]="18" />{{ 'assets.depreciate' | translate }}</button>
        }
      </div>

      @if (view() === 'list') {
        <div class="mt-2 grid gap-2">
          <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
            <app-kpi-card [value]="count(filtered().length)" [label]="'assets.count' | translate" />
            <app-kpi-card [value]="money(totals().cost)" [label]="'assets.totalCost' | translate" />
            <app-kpi-card [value]="money(totals().accumulated)" [label]="'assets.totalDepreciation' | translate" />
            <app-kpi-card [value]="money(totals().nbv)" [label]="'assets.totalNbv' | translate" />
          </div>

          <section class="card px-3 py-4">
            <div class="hscroll px-2 pb-3" role="group" [attr.aria-label]="'assets.status' | translate">
              <app-segmented class="min-w-[520px] min-[768px]:max-w-[640px]" [onWhite]="false" [options]="statusOptions()" [value]="status()" (valueChange)="pickStatus($event)" />
            </div>
            <div class="hscroll">
              <table class="ptable min-w-[920px]">
                <thead><tr>
                  <th>{{ 'assets.code' | translate }}</th>
                  <th>{{ 'assets.name' | translate }}</th>
                  <th>{{ 'assets.acquisitionDate' | translate }}</th>
                  <th>{{ 'assets.method' | translate }}</th>
                  <th class="text-end">{{ 'assets.cost' | translate }}</th>
                  <th class="text-end">{{ 'assets.accumulated' | translate }}</th>
                  <th class="text-end">{{ 'assets.nbv' | translate }}</th>
                  <th>{{ 'assets.status' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (a of filtered(); track a.id) {
                    <tr class="is-link" tabindex="0" (click)="open(a)" (keydown.enter)="open(a)">
                      <td class="num whitespace-nowrap font-medium">{{ a.code }}</td>
                      <td class="max-w-72"><div class="truncate font-medium">{{ a.name }}</div><div class="truncate text-[12px] text-secondary">{{ cat(a.category) }}</div></td>
                      <td class="t-muted num whitespace-nowrap">{{ date(a.acquisitionDate) }}</td>
                      <td class="whitespace-nowrap">{{ ('assets.methodName.' + a.method) | translate }} · {{ years(a.usefulLifeMonths) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(a.acquisitionCost) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(a.accumulatedDepreciation) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(a.netBookValue) }}</td>
                      <td><span class="chip" [class]="statusClass(a.status)">{{ ('assets.statusName.' + a.status) | translate }}</span></td>
                    </tr>
                  } @empty {
                    <tr><td colspan="8">
                      <app-empty-state icon="inventory" [title]="'assets.emptyTitle' | translate" [text]="'assets.emptyText' | translate" />
                    </td></tr>
                  }
                  @if (filtered().length) {
                    <tr class="font-semibold">
                      <td colspan="4">{{ 'assets.total' | translate }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(totals().cost) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(totals().accumulated) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(totals().nbv) }}</td>
                      <td></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      } @else {
        <!-- Register -->
        <div class="mt-2 grid gap-2">
          <section class="card flex flex-wrap items-end gap-2 px-5 py-4">
            <label class="block w-[160px]"><span class="field-label">{{ 'assets.year' | translate }}</span>
              <select class="field num" [ngModel]="registerYear()" (ngModelChange)="registerYear.set(+$event); loadRegister()">
                @for (y of yearOptions; track y) { <option [ngValue]="y">{{ y }}</option> }
              </select></label>
            <button type="button" class="btn btn-white h-[42px]" [disabled]="!register()" (click)="printRegister()"><app-icon name="print" [size]="18" />{{ 'assets.print' | translate }}</button>
          </section>
          @if (register(); as r) {
            <section class="card px-3 py-4">
              <div class="hscroll">
                <table class="ptable min-w-[1180px]">
                  <thead><tr>
                    <th>{{ 'assets.code' | translate }}</th>
                    <th>{{ 'assets.name' | translate }}</th>
                    <th>{{ 'assets.acquisitionDate' | translate }}</th>
                    <th class="text-end">{{ 'assets.cost' | translate }}</th>
                    <th>{{ 'assets.method' | translate }}</th>
                    <th class="text-end">{{ 'assets.rate' | translate }}</th>
                    <th class="text-end">{{ 'assets.accumulatedStart' | translate }}</th>
                    <th class="text-end">{{ 'assets.depreciationYear' | translate }}</th>
                    <th class="text-end">{{ 'assets.accumulatedEnd' | translate }}</th>
                    <th class="text-end">{{ 'assets.nbv' | translate }}</th>
                    <th>{{ 'assets.disposal' | translate }}</th>
                  </tr></thead>
                  <tbody>
                    @for (g of registerGroups(); track g.category) {
                      <tr><td colspan="11" class="bg-tile text-[11px] font-semibold uppercase tracking-[.08em] text-secondary">{{ cat(g.category) }}</td></tr>
                      @for (row of g.rows; track row.code) {
                        <tr>
                          <td class="num whitespace-nowrap">{{ row.code }}</td>
                          <td class="max-w-64 truncate">{{ row.name }}</td>
                          <td class="t-muted num whitespace-nowrap">{{ date(row.acquisitionDate) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(row.cost) }}</td>
                          <td>{{ ('assets.methodName.' + row.method) | translate }}</td>
                          <td class="t-num whitespace-nowrap">{{ pct(row.rate) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(row.accumulatedStart) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(row.depreciationYear) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(row.accumulatedEnd) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(row.netBookValue) }}</td>
                          <td class="t-muted num whitespace-nowrap text-[12px]">
                            @if (row.disposal; as d) { {{ date(d.date) }} · {{ money(d.price) }} } @else { — }
                          </td>
                        </tr>
                      }
                      @if (g.totals; as t) {
                        <tr class="font-medium">
                          <td colspan="3">{{ 'assets.subtotal' | translate }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(t.cost) }}</td><td></td><td></td>
                          <td class="t-num whitespace-nowrap">{{ money(t.accumulatedStart) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(t.depreciationYear) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(t.accumulatedEnd) }}</td>
                          <td class="t-num whitespace-nowrap">{{ money(t.netBookValue) }}</td><td></td>
                        </tr>
                      }
                    } @empty {
                      <tr><td colspan="11" class="t-muted py-8 text-center">{{ 'assets.registerEmpty' | translate }}</td></tr>
                    }
                    @if (r.totals; as t) {
                      <tr class="font-semibold">
                        <td colspan="3">{{ 'assets.total' | translate }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(t.cost) }}</td><td></td><td></td>
                        <td class="t-num whitespace-nowrap">{{ money(t.accumulatedStart) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(t.depreciationYear) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(t.accumulatedEnd) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(t.netBookValue) }}</td><td></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          } @else {
            <section class="card px-5 py-4"><div class="skeleton h-24 w-full"></div></section>
          }
        </div>
      }
    </app-page>

    <!-- One asset -->
    @if (selected(); as a) {
      <app-drawer [open]="!editing() && !disposing()" [title]="a.name" [closeLabel]="'ledger.close' | translate" (closed)="selected.set(null)">
        <ng-container head>
          <h2 class="card-title truncate">{{ a.name }}</h2>
          <p class="card-desc"><span class="num">{{ a.code }}</span> · {{ cat(a.category) }}</p>
        </ng-container>

        <div class="grid gap-2">
          <section class="tile-white px-4 py-4">
            <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <dt class="text-secondary">{{ 'assets.status' | translate }}</dt>
              <dd class="m-0"><span class="chip" [class]="statusClass(a.status)">{{ ('assets.statusName.' + a.status) | translate }}</span></dd>
              <dt class="text-secondary">{{ 'assets.acquisitionDate' | translate }}</dt><dd class="num m-0">{{ date(a.acquisitionDate) }}</dd>
              <dt class="text-secondary">{{ 'assets.startDate' | translate }}</dt><dd class="num m-0">{{ date(a.startDate || a.acquisitionDate) }}</dd>
              <dt class="text-secondary">{{ 'assets.method' | translate }}</dt>
              <dd class="m-0">{{ ('assets.methodName.' + a.method) | translate }} · {{ years(a.usefulLifeMonths) }}@if (a.coefficient) { · ×{{ a.coefficient }} }</dd>
              <dt class="text-secondary">{{ 'assets.cost' | translate }}</dt><dd class="num m-0">{{ money(a.acquisitionCost) }}</dd>
              @if (a.residualValue) { <dt class="text-secondary">{{ 'assets.residual' | translate }}</dt><dd class="num m-0">{{ money(a.residualValue) }}</dd> }
              <dt class="text-secondary">{{ 'assets.accumulated' | translate }}</dt><dd class="num m-0">{{ money(a.accumulatedDepreciation) }}</dd>
              <dt class="text-secondary">{{ 'assets.nbv' | translate }}</dt><dd class="num m-0 font-semibold">{{ money(a.netBookValue) }}</dd>
              <dt class="text-secondary">{{ 'assets.accounts' | translate }}</dt>
              <dd class="num m-0">{{ a.assetAccountCode || '—' }} / {{ a.depreciationAccountCode || '—' }} / {{ a.expenseAccountCode || '—' }}</dd>
              @if (a.status === 'DISPOSED') {
                <dt class="text-secondary">{{ 'assets.disposedOn' | translate }}</dt><dd class="num m-0">{{ date(a.disposedAt) }} · {{ money(a.disposalPrice) }}</dd>
              }
              @if (a.supplierInvoiceId) {
                <dt class="text-secondary">{{ 'assets.supplierBill' | translate }}</dt>
                <dd class="m-0"><a class="font-medium underline" routerLink="/finance" [queryParams]="{ tab: 'Vendor' }">{{ 'assets.openBills' | translate }}</a></dd>
              }
            </dl>
          </section>

          @if (canWrite()) {
            <div class="flex flex-wrap gap-1.5">
              @if (a.status !== 'DISPOSED') {
                <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openDispose(a)"><app-icon name="sell" [size]="16" />{{ 'assets.dispose' | translate }}</button>
              }
              @if (editable()) {
                <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="editing.set(a)"><app-icon name="edit" [size]="16" />{{ 'assets.edit' | translate }}</button>
                <button type="button" class="btn btn-white btn-sm text-danger" [disabled]="busy()" (click)="remove(a)"><app-icon name="delete" [size]="16" />{{ 'assets.delete' | translate }}</button>
              }
            </div>
          }

          <section class="tile-white px-2 py-3">
            <h3 class="card-title px-2 pb-1">{{ 'assets.schedule' | translate }}</h3>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'assets.month' | translate }}</th>
                  <th class="text-end">{{ 'assets.amount' | translate }}</th>
                  <th class="text-end">{{ 'assets.cumulated' | translate }}</th>
                  <th class="text-end">{{ 'assets.nbv' | translate }}</th>
                  <th><span class="sr-only">{{ 'ledger.viewEntry' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (s of schedule(); track s.year * 100 + s.month) {
                    <tr>
                      <td class="num whitespace-nowrap">{{ pad(s.month) }}/{{ s.year }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(s.amount) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(s.cumulated) }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(s.netBookValue) }}</td>
                      <td class="text-end">
                        @if (s.entryId) {
                          <a class="btn btn-surface btn-icon btn-sm w-8 text-conf-high" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: s.entryId }"
                             [attr.title]="'ledger.viewEntry' | translate" [attr.aria-label]="'ledger.viewEntry' | translate"><app-icon name="check_circle" [size]="18" /></a>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="t-muted py-6 text-center">{{ 'assets.noSchedule' | translate }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </app-drawer>
    }

    @if (creating()) {
      <app-asset-dialog (saved)="onSaved($event)" (closed)="creating.set(false)" />
    }
    @if (editing(); as a) {
      <app-asset-dialog [asset]="a" (saved)="onSaved($event)" (closed)="editing.set(null)" />
    }

    @if (depreciateOpen()) {
      <app-dialog [open]="true" [title]="'assets.depreciateTitle' | translate" [closeLabel]="'assets.cancel' | translate" (closed)="depreciateOpen.set(false)">
        <div class="card grid gap-3 p-4">
          <p class="text-[13px] text-secondary">{{ 'assets.depreciateHint' | translate }}</p>
          <label class="block"><span class="field-label">{{ 'assets.upTo' | translate }}</span>
            <input type="date" class="field num" [ngModel]="upTo()" (ngModelChange)="upTo.set($event)" /></label>
          @if (depResult(); as r) {
            <p class="tile-white px-3 py-2 text-[13px] font-medium text-conf-high" role="status">{{ 'assets.depreciated' | translate: { months: r.months, entries: r.entries, total: money(r.total) } }}</p>
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="depreciateOpen.set(false)">{{ (depResult() ? 'ledger.close' : 'assets.cancel') | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !upTo()" (click)="depreciate()">{{ 'assets.depreciate' | translate }}</button>
        </div>
      </app-dialog>
    }

    @if (disposing(); as a) {
      <app-dialog [open]="true" [title]="'assets.disposeTitle' | translate" [subtitle]="a.code + ' · ' + a.name" [closeLabel]="'assets.cancel' | translate" (closed)="disposing.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <div class="grid grid-cols-2 gap-3">
            <label class="block"><span class="field-label">{{ 'assets.disposeDate' | translate }}</span>
              <input type="date" class="field num" [ngModel]="disposeDate()" (ngModelChange)="disposeDate.set($event)" /></label>
            <label class="block"><span class="field-label">{{ 'assets.price' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" [ngModel]="disposePrice()" (ngModelChange)="disposePrice.set(+$event || 0)" /></label>
          </div>
          <label class="block"><span class="field-label">{{ 'assets.paidTo' | translate }}</span>
            <select class="field" [ngModel]="disposePaidTo()" (ngModelChange)="disposePaidTo.set($event)">
              <option value="BANK">{{ 'assets.paidFromName.BANK' | translate }}</option>
              <option value="SUSPENSE">{{ 'assets.paidFromName.SUSPENSE' | translate }}</option>
            </select></label>
          <p class="text-[12px] text-secondary">{{ 'assets.disposeHint' | translate: { nbv: money(a.netBookValue) } }}</p>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="disposing.set(null)">{{ 'assets.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !disposeDate()" (click)="dispose(a)">{{ 'assets.dispose' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class AssetsComponent implements OnInit {
  private api = inject(AssetsApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly statuses: StatusFilter[] = ['ALL', 'ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED'];
  readonly yearOptions = Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - i);

  view = signal<View>('list');
  assets = signal<FixedAsset[]>([]);
  categories = signal<AssetCategory[]>(FALLBACK_ASSET_CATEGORIES);
  status = signal<StatusFilter>('ALL');
  selected = signal<FixedAsset | null>(null);
  schedule = signal<ScheduleRow[]>([]);
  creating = signal(false);
  editing = signal<FixedAsset | null>(null);
  busy = signal(false);

  depreciateOpen = signal(false);
  upTo = signal(lastMonthEnd());
  depResult = signal<DepreciationResult | null>(null);

  disposing = signal<FixedAsset | null>(null);
  disposeDate = signal(isoDay(new Date()));
  disposePrice = signal(0);
  disposePaidTo = signal<'BANK' | 'SUSPENSE'>('BANK');

  registerYear = signal(new Date().getFullYear() - 1);
  register = signal<AssetRegister | null>(null);

  filtered = computed(() => {
    const s = this.status();
    return s === 'ALL' ? this.assets() : this.assets().filter(a => a.status === s);
  });

  totals = computed(() => this.filtered().reduce((t, a) => ({
    cost: round2(t.cost + (Number(a.acquisitionCost) || 0)),
    accumulated: round2(t.accumulated + (Number(a.accumulatedDepreciation) || 0)),
    nbv: round2(t.nbv + (Number(a.netBookValue) || 0)),
  }), { cost: 0, accumulated: 0, nbv: 0 }));

  /** Edit and delete only while no depreciation is posted. */
  editable = computed(() => {
    const a = this.selected();
    return !!a && a.status !== 'DISPOSED' && !this.schedule().some(s => !!s.entryId) && !(Number(a.accumulatedDepreciation) > 0);
  });

  registerGroups = computed(() => {
    const r = this.register();
    if (!r) return [];
    const by = new Map<string, RegisterRow[]>();
    for (const row of r.assets ?? []) {
      const k = row.category || '';
      by.set(k, [...(by.get(k) ?? []), row]);
    }
    return [...by.entries()].map(([category, rows]) => ({
      category, rows, totals: (r.categories ?? []).find(c => (c.category || '') === category) ?? null as RegisterTotals | null,
    }));
  });

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('assets.title'));
    this.api.categories().subscribe({ next: c => { if (c?.length) this.categories.set(c); }, error: () => undefined });
    this.load();
  }

  load(): void {
    this.api.list().subscribe({
      next: list => {
        this.assets.set(list ?? []);
        this.listLoaded.set(true);
        const sel = this.selected();
        if (sel) {
          const fresh = (list ?? []).find(a => a.id === sel.id) ?? null;
          this.selected.set(fresh);
          if (fresh) this.loadSchedule(fresh.id);
        }
      },
      error: e => { this.listLoaded.set(true); this.fail(e); },
    });
  }

  open(a: FixedAsset): void {
    this.selected.set(a);
    this.loadSchedule(a.id);
  }

  private loadSchedule(id: string): void {
    this.schedule.set([]);
    this.scheduleFor = null;
    this.api.schedule(id).subscribe({ next: s => { this.schedule.set(s ?? []); this.scheduleFor = id; }, error: e => this.fail(e) });
  }

  onSaved(a: FixedAsset): void {
    this.creating.set(false);
    this.editing.set(null);
    this.load();
    if (a?.id) this.open(a);
  }

  async remove(a: FixedAsset): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('assets.deleteTitle', { code: a.code }), message: this.i18n.t('assets.deleteText'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.remove(a.id).subscribe({
      next: () => { this.busy.set(false); this.selected.set(null); this.load(); },
      error: e => this.fail(e),
    });
  }

  openDepreciate(): void {
    this.depResult.set(null);
    this.depreciateOpen.set(true);
  }

  depreciate(): void {
    this.busy.set(true);
    this.api.depreciate(this.upTo()).subscribe({
      next: r => {
        this.busy.set(false);
        this.depResult.set({ months: r?.months ?? 0, entries: r?.entries ?? 0, total: r?.total ?? 0 });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  openDispose(a: FixedAsset): void {
    this.disposeDate.set(isoDay(new Date()));
    this.disposePrice.set(0);
    this.disposePaidTo.set('BANK');
    this.disposing.set(a);
  }

  dispose(a: FixedAsset): void {
    this.busy.set(true);
    this.api.dispose(a.id, { date: this.disposeDate(), price: round2(this.disposePrice()), paidTo: this.disposePaidTo() }).subscribe({
      next: () => {
        this.busy.set(false);
        this.disposing.set(null);
        this.toast.show(this.i18n.t('assets.disposed', { code: a.code }), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  showRegister(): void {
    this.view.set('register');
    if (!this.register()) this.loadRegister();
  }

  loadRegister(): void {
    this.register.set(null);
    this.api.register(this.registerYear()).subscribe({ next: r => this.register.set(r ?? null), error: e => this.fail(e) });
  }

  /** Opens the register alone in a new window and prints it. */
  printRegister(): void {
    const r = this.register();
    if (!r) return;
    const t = (k: string, p?: Record<string, string | number>) => esc(this.i18n.t(k, p));
    const m = (v: number | null | undefined) => esc(this.money(v));
    const head = ['assets.code', 'assets.name', 'assets.acquisitionDate', 'assets.cost', 'assets.method', 'assets.rate',
      'assets.accumulatedStart', 'assets.depreciationYear', 'assets.accumulatedEnd', 'assets.nbv', 'assets.disposal']
      .map((k, i) => `<th${i >= 3 && i !== 4 && i !== 10 ? ' class="n"' : ''}>${t(k)}</th>`).join('');
    const totalRow = (label: string, x: RegisterTotals) =>
      `<tr class="tot"><td colspan="3">${label}</td><td class="n">${m(x.cost)}</td><td></td><td></td><td class="n">${m(x.accumulatedStart)}</td>`
      + `<td class="n">${m(x.depreciationYear)}</td><td class="n">${m(x.accumulatedEnd)}</td><td class="n">${m(x.netBookValue)}</td><td></td></tr>`;
    let body = '';
    for (const g of this.registerGroups()) {
      body += `<tr class="grp"><td colspan="11">${esc(this.cat(g.category))}</td></tr>`;
      for (const row of g.rows) {
        body += `<tr><td>${esc(row.code)}</td><td>${esc(row.name)}</td><td>${esc(this.date(row.acquisitionDate))}</td><td class="n">${m(row.cost)}</td>`
          + `<td>${t('assets.methodName.' + row.method)}</td><td class="n">${esc(this.pct(row.rate))}</td><td class="n">${m(row.accumulatedStart)}</td>`
          + `<td class="n">${m(row.depreciationYear)}</td><td class="n">${m(row.accumulatedEnd)}</td><td class="n">${m(row.netBookValue)}</td>`
          + `<td>${row.disposal ? esc(this.date(row.disposal.date)) + ' · ' + m(row.disposal.price) : ''}</td></tr>`;
      }
      if (g.totals) body += totalRow(t('assets.subtotal'), g.totals);
    }
    if (r.totals) body += totalRow(t('assets.total'), r.totals);
    const dir = document.documentElement.dir || 'ltr';
    // The printed sheet takes its ink, hairline and band colours from the design tokens.
    const token = (name: string) => esc(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
    const html = `<!doctype html><html dir="${esc(dir)}"><head><meta charset="utf-8"><title>${t('assets.registerTitle', { year: r.year })}</title>
<style>body{font:11px/1.4 system-ui,sans-serif;margin:16px;color:${token('--color-black')}}h1{font-size:16px;margin:0 0 12px}table{width:100%;border-collapse:collapse}
th,td{border:1px solid ${token('--color-bar')};padding:3px 5px;text-align:start}th{background:${token('--color-tile')}}.n{text-align:end;white-space:nowrap}
.grp td{background:${token('--color-surface')};font-weight:600}.tot td{font-weight:600}@page{size:landscape;margin:12mm}</style></head>
<body><h1>${t('assets.registerTitle', { year: r.year })}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }

  statusClass(s: AssetStatus): string {
    return s === 'ACTIVE' ? 'chip-pos' : s === 'FULLY_DEPRECIATED' ? 'chip-neutral' : 'chip-neutral text-conf-mid';
  }

  years(months: number): string {
    const y = (Number(months) || 0) / 12;
    return this.i18n.t('assets.lifeYears', { n: Number.isInteger(y) ? y : y.toFixed(1) });
  }

  cat(code: string | null | undefined): string { return assetCategoryLabel(this.i18n, code, this.categories()); }
  pct(v: number | null | undefined): string { return `${(Number(v) || 0).toLocaleString('fr-MA', { maximumFractionDigits: 2 })} %`; }
  pad(n: number): string { return String(n).padStart(2, '0'); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return iso ? shortDate(iso) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('assets.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private listLoaded = signal(false);
  /** The asset whose schedule is on screen (voice waits for it before judging "editable"). */
  private scheduleFor: string | null = null;

  /** Hero: the net book value of the assets listed. */
  hero = computed(() => {
    const p = moneyParts(this.totals().nbv);
    return { figure: p.figure, trailing: `${p.trailing} · ${this.i18n.t('assets.totalNbv')}` };
  });
  viewOptions = computed<SegOption[]>(() => [
    { value: 'list', label: this.i18n.t('assets.viewList') },
    { value: 'register', label: this.i18n.t('assets.viewRegister') },
  ]);
  statusOptions = computed<SegOption[]>(() => this.statuses.map(s => ({ value: s, label: this.i18n.t('assets.statusName.' + s) })));

  pickView(v: string): void {
    if (v === 'register') this.showRegister(); else this.view.set('list');
  }
  pickStatus(v: string): void {
    if (this.statuses.includes(v as StatusFilter)) this.status.set(v as StatusFilter);
  }
  count(n: number): string { return integer(n); }

  private async listReady(): Promise<void> {
    for (let waited = 0; !this.listLoaded() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private async scheduleReady(id: string): Promise<void> {
    for (let waited = 0; this.scheduleFor !== id && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** The asset spoken by name or code; without a name, the one open in the drawer. */
  private async spoken(name: unknown): Promise<FixedAsset> {
    await this.listReady();
    if (name === undefined || name === null || name === '') {
      const open = this.selected();
      if (!open) throw new VoiceError('nx.tat.voice.noAssetOpen');
      return open;
    }
    const wanted = normalize(String(name));
    const list = this.assets();
    const hit = list.find(a => normalize(a.name) === wanted || normalize(a.code ?? '') === wanted)
      ?? list.find(a => normalize(a.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
    return hit;
  }
  private needWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tat.voice.notAllowed');
  }

  // Voice commands of this page (voice/commands/assets.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'assets.new': () => { this.needWrite(); this.view.set('list'); this.creating.set(true); },
    'assets.open': async name => { const a = await this.spoken(name); this.view.set('list'); this.open(a); },
    'assets.close': () => this.selected.set(null),
    'assets.status': status => { this.view.set('list'); this.pickStatus(String(status)); },
    'assets.view': view => this.pickView(String(view)),
    /** The register of a year; only the years the select offers. */
    'assets.register.year': year => {
      const y = Number(year);
      if (!this.yearOptions.includes(y)) throw new VoiceError('nx.tat.voice.noYear', { year: String(year) });
      this.registerYear.set(y);
      this.view.set('register');
      this.loadRegister();
    },
    'assets.register.print': async () => {
      this.showRegister();
      for (let waited = 0; !this.register() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      this.printRegister();
    },
    /** Opens the depreciation run with its default date; the run itself is 'assets.depreciate.run'. */
    'assets.depreciate.open': () => { this.needWrite(); this.openDepreciate(); },
    'assets.depreciate.run': () => {
      this.needWrite();
      if (!this.depreciateOpen()) this.openDepreciate();
      if (!this.upTo()) throw new VoiceError('nx.tat.voice.noDate');
      this.depreciate();
    },
    /** Opens the disposal form of an asset; the user fills the price and confirms there. */
    'assets.dispose': async name => {
      this.needWrite();
      const a = await this.spoken(name);
      if (a.status === 'DISPOSED') throw new VoiceError('nx.tat.voice.alreadyDisposed', { name: a.name });
      this.open(a);
      this.openDispose(a);
    },
    'assets.edit': async name => {
      this.needWrite();
      const a = await this.spoken(name);
      this.open(a);
      await this.scheduleReady(a.id);
      if (!this.editable()) throw new VoiceError('nx.tat.voice.locked', { name: a.name });
      this.editing.set(a);
    },
    'assets.delete': async name => {
      this.needWrite();
      const a = await this.spoken(name);
      this.open(a);
      await this.scheduleReady(a.id);
      if (!this.editable()) throw new VoiceError('nx.tat.voice.locked', { name: a.name });
      await this.remove(a);
    },
  }));
}
