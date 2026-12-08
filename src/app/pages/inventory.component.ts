import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import {
  CatalogProduct, InventoryApi, MovementType, StockLevel, StockMovement, Valuation, Warehouse,
} from '../services/domains/inventory.service';
import { LedgerGroupsStore } from '../services/domains/ledger-groups.store';
import { determineVatCode, vatCodeForRate, vatFraction } from '../services/domains/vat';
import { PageComponent } from '../kit/page.component';
import { SegOption } from '../kit/segmented.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { DialogComponent } from '../kit/dialog.component';
import { ToggleComponent } from '../kit/toggle.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { integer, moneyParts } from '../kit/money';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

type Tab = 'stock' | 'products' | 'movements' | 'value';
type MoveKind = 'receive' | 'issue' | 'transfer';

interface ProductForm {
  id?: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number | null;
  costPrice: number | null;
  /** null = the product group's code. */
  vatCode: string | null;
  trackStock: boolean;
  reorderLevel: number | null;
  /** Posting group (general ledger); null = GOODS for stocked products, SERVICES otherwise. */
  productGroupId: string | null;
}

/**
 * Inventory: the product catalogue, on-hand stock per warehouse, the movement history and the
 * stock value. Receipts and issues also happen automatically (delivered purchase orders, sent
 * invoices or confirmed deals, per Settings → Stock); this page is for everything done by hand.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-inventory',
  imports: [TrashButtonComponent, FormsModule, RouterLink, TranslatePipe, PageComponent, KpiCardComponent, DialogComponent, ToggleComponent, IconComponent, EmptyStateComponent],
  template: `
    <app-page [label]="'inventory.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="!valuation()"
      [action]="canEditProducts() ? ('inventory.newProduct' | translate) : ''" (act)="openProduct()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'inventory.subtitle' | translate }}</p>

      @if (canMove()) {
        <div class="hscroll mb-2 flex gap-1.5">
          <button type="button" class="btn btn-white btn-sm" (click)="openMove('receive')"><app-icon name="add_box" [size]="16" />{{ 'inventory.receive' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" (click)="openMove('issue')"><app-icon name="outbox" [size]="16" />{{ 'inventory.issue' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" (click)="openMove('transfer')"><app-icon name="sync_alt" [size]="16" />{{ 'inventory.transfer' | translate }}</button>
          <button type="button" class="btn btn-white btn-sm" (click)="openCount()"><app-icon name="fact_check" [size]="16" />{{ 'inventory.count' | translate }}</button>
        </div>
      }

      @if (valuation(); as v) {
        <div class="mb-2 grid grid-cols-1 gap-2 min-[640px]:grid-cols-3">
          <app-kpi-card [value]="money0(v.totalValue)" [label]="('inventory.stockValue' | translate) + ' · ' + ('inventory.atCost' | translate)" />
          <app-kpi-card [value]="qty(v.totalUnits)" [label]="('inventory.units' | translate) + ' · ' + ('inventory.trackedProducts' | translate: { n: v.products })" />
          <app-kpi-card [value]="count(v.lowStock)" [label]="('inventory.lowStock' | translate) + ' · ' + ('inventory.lowStockHint' | translate)" />
        </div>
      }

      <div class="flex items-center gap-2">
        <!-- The top bar pills open each tab (?tab=); the page keeps no tab bar of its own. -->
        <div class="min-w-0 flex-1"></div>
        <app-trash-button type="products" (restored)="reload()" />
      </div>

      <div class="mt-2 grid gap-2">
        @if (tab() === 'stock') {
          <section class="card px-3 py-4">
            <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
              <select class="field w-auto min-w-[180px]" [ngModel]="warehouseFilter()" (ngModelChange)="warehouseFilter.set($event)" [attr.aria-label]="'inventory.warehouse' | translate">
                <option [ngValue]="null">{{ 'inventory.allWarehouses' | translate }}</option>
                @for (w of warehouses(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
              </select>
              <input class="field w-56" [placeholder]="'inventory.search' | translate" [attr.aria-label]="'inventory.search' | translate" [ngModel]="search()" (ngModelChange)="search.set($event)" />
              <div class="flex items-center gap-2 text-[13px] text-secondary">
                <app-toggle [checked]="lowOnly()" (checkedChange)="lowOnly.set($event)" [label]="'inventory.lowOnly' | translate" />
                <span aria-hidden="true">{{ 'inventory.lowOnly' | translate }}</span>
              </div>
            </div>
            <div class="hscroll">
              <table class="ptable min-w-[720px]">
                <thead><tr>
                  <th>{{ 'inventory.product' | translate }}</th>
                  <th>{{ 'inventory.warehouse' | translate }}</th>
                  <th class="text-end">{{ 'inventory.onHand' | translate }}</th>
                  <th class="text-end">{{ 'inventory.reorderAt' | translate }}</th>
                  <th class="text-end">{{ 'inventory.value' | translate }}</th>
                  <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (l of visibleLevels(); track l.productId + l.warehouseId) {
                    <tr>
                      <td><div class="font-medium">{{ l.name }}</div><div class="text-[12px] text-secondary">{{ l.sku }}{{ l.category ? ' · ' + l.category : '' }}</div></td>
                      <td class="t-muted">{{ l.warehouseName }}</td>
                      <td class="whitespace-nowrap text-end">
                        <span class="num font-semibold" [class.text-danger]="l.quantity < 0">{{ qty(l.quantity) }}</span>
                        @if (l.low) { <span class="chip chip-neg ms-2">{{ 'inventory.low' | translate }}</span> }
                      </td>
                      <td class="t-muted num text-end">{{ l.reorderLevel !== null && l.reorderLevel !== undefined ? qty(l.reorderLevel) : '—' }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(l.value) }}</td>
                      <td class="text-end">
                        <button type="button" class="btn btn-white btn-sm" (click)="showHistory(l.productId)">{{ 'inventory.history' | translate }}</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6">
                      <app-empty-state icon="inventory_2" [title]="'inventory.emptyTitle' | translate" [text]="'inventory.emptyText' | translate" />
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @if (tab() === 'products') {
          <section class="card px-3 py-4">
            <div class="hscroll">
              <table class="ptable min-w-[820px]">
                <thead><tr>
                  <th>{{ 'inventory.product' | translate }}</th>
                  <th>{{ 'inventory.category' | translate }}</th>
                  <th class="text-end">{{ 'inventory.price' | translate }}</th>
                  <th class="text-end">{{ 'inventory.cost' | translate }}</th>
                  <th class="text-end">{{ 'inventory.vat' | translate }}</th>
                  <th>{{ 'inventory.stock' | translate }}</th>
                  <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (p of products(); track p.id) {
                    <tr>
                      <td><div class="font-medium">{{ p.name }}</div><div class="text-[12px] text-secondary">{{ p.sku }}</div></td>
                      <td class="t-muted">{{ p.category || '—' }}</td>
                      <td class="t-num whitespace-nowrap">{{ money(p.unitPrice) }}</td>
                      <td class="t-muted num whitespace-nowrap text-end">{{ p.costPrice !== null && p.costPrice !== undefined ? money(p.costPrice) : '—' }}</td>
                      <td class="t-muted num whitespace-nowrap text-end">{{ p.vatCode ? groups.vatLabel(p.vatCode) : percent(p.taxRate) }}</td>
                      <td>
                        @if (p.trackStock) { <span class="chip chip-pos">{{ 'inventory.tracked' | translate }}</span> }
                        @else { <span class="chip chip-neutral">{{ 'inventory.notTracked' | translate }}</span> }
                      </td>
                      <td class="text-end">
                        @if (canEditProducts()) { <button type="button" class="btn btn-white btn-sm" (click)="openProduct(p)">{{ 'inventory.edit' | translate }}</button> }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7">
                      <app-empty-state icon="category" [title]="'inventory.noProducts' | translate" [text]="'inventory.noProductsText' | translate" />
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @if (tab() === 'movements') {
          <section class="card px-3 py-4">
            <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
              <select class="field w-auto min-w-[220px]" [ngModel]="historyProduct()" (ngModelChange)="showHistory($event)" [attr.aria-label]="'inventory.product' | translate">
                <option [ngValue]="null">{{ 'inventory.allProducts' | translate }}</option>
                @for (p of trackedProducts(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
              </select>
            </div>
            <div class="hscroll">
              <table class="ptable min-w-[860px]">
                <thead><tr>
                  <th>{{ 'inventory.date' | translate }}</th>
                  <th>{{ 'inventory.product' | translate }}</th>
                  <th>{{ 'inventory.movement' | translate }}</th>
                  <th>{{ 'inventory.warehouse' | translate }}</th>
                  <th class="text-end">{{ 'inventory.qty' | translate }}</th>
                  <th class="text-end">{{ 'inventory.balance' | translate }}</th>
                  <th>{{ 'inventory.reference' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (m of movements(); track m.id) {
                    <tr>
                      <td class="t-muted num whitespace-nowrap">{{ dateTime(m.createdAt) }}</td>
                      <td class="font-medium">{{ m.productName }}</td>
                      <td><span [class]="movementBadge(m.type)">{{ ('inventory.type.' + m.type) | translate }}</span></td>
                      <td class="t-muted">{{ m.warehouseName }}</td>
                      <td class="t-num" [class.text-danger]="m.quantity < 0">{{ signed(m.quantity) }}</td>
                      <td class="t-num">{{ qty(m.balanceAfter) }}</td>
                      <td class="t-muted">{{ m.referenceLabel || m.note || '—' }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7">
                      <app-empty-state icon="swap_vert" [title]="'inventory.noMovements' | translate" />
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        @if (tab() === 'value' && valuation(); as v) {
          <div class="grid gap-2 min-[768px]:grid-cols-2">
            @for (group of [{ title: 'inventory.byWarehouse', rows: v.byWarehouse }, { title: 'inventory.byCategory', rows: v.byCategory }]; track group.title) {
              <section class="card px-3 py-4">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ group.title | translate }}</th>
                    <th class="text-end">{{ 'inventory.units' | translate }}</th>
                    <th class="text-end">{{ 'inventory.value' | translate }}</th>
                  </tr></thead>
                  <tbody>
                    @for (g of group.rows; track g.key) {
                      <tr>
                        <td class="font-medium">{{ g.label || ('inventory.uncategorised' | translate) }}</td>
                        <td class="t-num">{{ qty(g.units) }}</td>
                        <td class="t-num whitespace-nowrap">{{ money(g.value) }}</td>
                      </tr>
                    } @empty {
                      <tr><td colspan="3" class="t-muted">{{ 'inventory.noMovements' | translate }}</td></tr>
                    }
                  </tbody>
                </table>
              </section>
            }
          </div>
          <p class="text-[12px] text-secondary">{{ 'inventory.valueNote' | translate }}</p>
        }
      </div>
    </app-page>

    <!-- Product -->
    @if (productForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'inventory.editProduct' : 'inventory.newProduct') | translate" [width]="640" [closeLabel]="'inventory.cancel' | translate" (closed)="productForm.set(null)">
        <div class="card grid max-h-[70dvh] grid-cols-2 gap-3 overflow-y-auto p-4">
          <label class="col-span-2 block"><span class="field-label">{{ 'inventory.name' | translate }}</span>
            <input class="field" [(ngModel)]="f.name" maxlength="255" /></label>
          <label class="block"><span class="field-label">{{ 'nx.tat.inv.sku' | translate }}</span>
            <input class="field num" [(ngModel)]="f.sku" maxlength="64" /></label>
          <label class="block"><span class="field-label">{{ 'inventory.category' | translate }}</span>
            <input class="field" [(ngModel)]="f.category" maxlength="100" /></label>
          <label class="block"><span class="field-label">{{ 'inventory.price' | translate }}</span>
            <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.unitPrice" /></label>
          <label class="block"><span class="field-label">{{ 'inventory.cost' | translate }}</span>
            <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.costPrice" /></label>
          <label class="block"><span class="field-label">{{ 'inventory.vatCode' | translate }}</span>
            <select class="field" [(ngModel)]="f.vatCode">
              <option [ngValue]="null">{{ 'inventory.vatFromGroup' | translate: { code: groups.vatLabel(groupVatCode(f)) } }}</option>
              @for (c of groups.vatCodes(); track c.code) { <option [ngValue]="c.code">{{ groups.vatLabel(c.code) }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'inventory.reorderAt' | translate }}</span>
            <input type="number" min="0" step="1" class="field num" [(ngModel)]="f.reorderLevel" [disabled]="!f.trackStock" /></label>
          @if (groups.enabled()) {
            <label class="col-span-2 block"><span class="field-label">{{ 'ledger.groups.product' | translate }}</span>
              <select class="field" [(ngModel)]="f.productGroupId">
                <option [ngValue]="null">{{ 'ledger.groups.productDefault' | translate }}</option>
                @for (g of groups.productGroups(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
              </select>
              <span class="mt-1 block text-[12px] text-secondary">{{ 'ledger.groups.productHint' | translate }}</span></label>
          }
          <div class="tile-white col-span-2 flex items-start gap-3 px-3 py-2.5">
            <app-toggle class="mt-0.5 flex-none" [checked]="f.trackStock" (checkedChange)="f.trackStock = $event" [label]="'inventory.trackStock' | translate" />
            <span><span class="block text-[13px] font-medium">{{ 'inventory.trackStock' | translate }}</span>
              <span class="text-[12px] text-secondary">{{ 'inventory.trackStockHint' | translate }}</span></span>
          </div>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="productForm.set(null)">{{ 'inventory.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim() || !f.sku.trim() || f.unitPrice === null" (click)="saveProduct(f)">{{ 'inventory.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- Receive / issue / transfer -->
    @if (move(); as kind) {
      <app-dialog [open]="true" [title]="('inventory.' + kind) | translate" [width]="560" [closeLabel]="'inventory.cancel' | translate" (closed)="move.set(null)">
        @if (trackedProducts().length === 0) {
          <p class="card px-4 py-3 text-[13px] text-secondary" role="status">{{ 'inventory.noTracked' | translate }}</p>
        } @else {
          <div class="card grid grid-cols-2 gap-3 p-4">
            <label class="col-span-2 block"><span class="field-label">{{ 'inventory.product' | translate }}</span>
              <select class="field" [(ngModel)]="moveProduct">
                @for (p of trackedProducts(); track p.id) { <option [ngValue]="p.id">{{ p.name }} · {{ p.sku }}</option> }
              </select></label>
            <label class="block" [class.col-span-2]="kind !== 'transfer'"><span class="field-label">{{ (kind === 'transfer' ? 'inventory.from' : 'inventory.warehouse') | translate }}</span>
              <select class="field" [(ngModel)]="moveFrom">
                @for (w of activeWarehouses(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
              </select></label>
            @if (kind === 'transfer') {
              <label class="block"><span class="field-label">{{ 'inventory.to' | translate }}</span>
                <select class="field" [(ngModel)]="moveTo">
                  @for (w of activeWarehouses(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
                </select></label>
            }
            <label class="block"><span class="field-label">{{ 'inventory.qty' | translate }}</span>
              <input type="number" min="0" step="1" class="field num" [(ngModel)]="moveQty" /></label>
            @if (kind === 'receive') {
              <label class="block"><span class="field-label">{{ 'inventory.unitCost' | translate }}</span>
                <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="moveCost" [placeholder]="'inventory.costDefault' | translate" /></label>
            }
            <label class="col-span-2 block"><span class="field-label">{{ 'inventory.note' | translate }}</span>
              <input class="field" [(ngModel)]="moveNote" maxlength="2000" /></label>
          </div>
          @if (kind === 'transfer' && workingWarehouses() < 2) {
            <p class="mt-2 text-[12px] text-secondary">{{ 'inventory.needTwoWarehouses' | translate }}
              <a routerLink="/settings/stock" class="font-medium text-black underline">{{ 'inventory.addWarehouse' | translate }}</a></p>
          }
        }
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="move.set(null)">{{ 'inventory.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !moveProduct || !(moveQty > 0) || (kind === 'transfer' && (!moveTo || moveTo === moveFrom))" (click)="saveMove(kind)">{{ 'inventory.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- Inventory count -->
    @if (counting()) {
      <app-dialog [open]="true" [title]="'inventory.count' | translate" [width]="720" [closeLabel]="'inventory.cancel' | translate" (closed)="counting.set(false)">
        <p class="text-[13px] text-secondary">{{ 'inventory.countHint' | translate }}</p>
        <div class="card mt-3 p-4">
          <label class="block"><span class="field-label">{{ 'inventory.warehouse' | translate }}</span>
            <select class="field" [ngModel]="countWarehouse()" (ngModelChange)="startCount($event)">
              @for (w of warehouses(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
            </select></label>
          <div class="mt-3 max-h-[50vh] overflow-y-auto">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'inventory.product' | translate }}</th>
                <th class="text-end">{{ 'inventory.onBooks' | translate }}</th>
                <th class="text-end">{{ 'inventory.counted' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (row of countRows(); track row.productId) {
                  <tr>
                    <td><div class="font-medium">{{ row.name }}</div><div class="text-[12px] text-secondary">{{ row.sku }}</div></td>
                    <td class="t-muted num text-end">{{ qty(row.quantity) }}</td>
                    <td class="text-end"><input type="number" min="0" step="1" class="field num ms-auto w-24 text-end"
                               [(ngModel)]="row.counted" [attr.aria-label]="'inventory.counted' | translate" /></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
        <div class="mt-4 flex items-center justify-end gap-1">
          <span class="me-auto text-[12px] text-secondary">{{ 'inventory.changes' | translate: { n: countChanges() } }}</span>
          <button type="button" class="btn btn-white" (click)="counting.set(false)">{{ 'inventory.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy()" (click)="saveCount()">{{ 'inventory.saveCount' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class InventoryComponent implements OnInit {
  private api = inject(InventoryApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  groups = inject(LedgerGroupsStore);

  readonly tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'stock', label: 'inventory.tabStock', icon: 'inventory_2' },
    { key: 'products', label: 'inventory.tabProducts', icon: 'category' },
    { key: 'movements', label: 'inventory.tabMovements', icon: 'swap_vert' },
    { key: 'value', label: 'inventory.tabValue', icon: 'payments' },
  ];

  tab = signal<Tab>('stock');
  products = signal<CatalogProduct[]>([]);
  warehouses = signal<Warehouse[]>([]);
  levels = signal<StockLevel[]>([]);
  movements = signal<StockMovement[]>([]);
  valuation = signal<Valuation | null>(null);
  busy = signal(false);

  warehouseFilter = signal<string | null>(null);
  search = signal('');
  lowOnly = signal(false);
  historyProduct = signal<string | null>(null);

  productForm = signal<ProductForm | null>(null);
  move = signal<MoveKind | null>(null);
  moveProduct: string | null = null;
  moveFrom: string | null = null;
  moveTo: string | null = null;
  moveQty = 1;
  moveCost: number | null = null;
  moveNote = '';

  counting = signal(false);
  countWarehouse = signal<string | null>(null);
  countRows = signal<(StockLevel & { counted: number })[]>([]);

  trackedProducts = computed(() => this.products().filter(p => p.trackStock));
  activeWarehouses = computed(() => this.warehouses().filter(w => w.isActive));
  workingWarehouses = computed(() => this.activeWarehouses().length);
  visibleLevels = computed(() => {
    const q = this.search().trim().toLowerCase();
    const w = this.warehouseFilter();
    return this.levels().filter(l =>
      (!w || l.warehouseId === w) && (!this.lowOnly() || l.low)
      && (!q || l.name.toLowerCase().includes(q) || l.sku.toLowerCase().includes(q)));
  });

  canMove(): boolean {
    // Matches the API: only admins and managers move stock by hand.
    return this.state.hasAuthority('PURCHASE_ORDERS_WRITE');
  }

  canEditProducts(): boolean {
    return this.state.hasAuthority('PARTNERS_WRITE') || this.state.hasAuthority('DEALS_WRITE');
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('inventory.title'));
    this.groups.ensure();
    this.reload();
  }

  private route = inject(ActivatedRoute);
  private router = inject(Router);

  constructor() {
    // The sidebar opens each tab through ?tab=, also while the page is open.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const q = params.get('tab') as Tab | null;
      const t = q && this.tabs.some(x => x.key === q) ? q : 'stock';
      if (t !== this.tab()) this.show(t);
    });
  }

  setTab(t: Tab): void {
    this.show(t);
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'stock' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private show(t: Tab): void {
    this.tab.set(t);
    if (t === 'movements') this.loadMovements();
  }

  protected reload(): void {
    this.api.products().subscribe({ next: p => { this.products.set(p); this.productsLoaded = true; }, error: e => this.fail(e) });
    this.api.warehouses().subscribe({ next: w => { this.warehouses.set(w); this.warehousesLoaded = true; }, error: e => this.fail(e) });
    this.api.levels().subscribe({ next: l => this.levels.set(l), error: e => this.fail(e) });
    this.api.valuation().subscribe({ next: v => this.valuation.set(v), error: e => this.fail(e) });
    if (this.tab() === 'movements') this.loadMovements();
  }

  private loadMovements(): void {
    this.api.movements(this.historyProduct()).subscribe({ next: p => this.movements.set(p.content ?? []), error: e => this.fail(e) });
  }

  showHistory(productId: string | null): void {
    this.historyProduct.set(productId);
    this.tab.set('movements');
    this.loadMovements();
  }

  // Products
  openProduct(p?: CatalogProduct): void {
    this.productForm.set(p ? {
      id: p.id, sku: p.sku, name: p.name, category: p.category ?? '', unitPrice: p.unitPrice, costPrice: p.costPrice ?? null,
      vatCode: p.vatCode ?? this.legacyVatCode(p),
      trackStock: !!p.trackStock, reorderLevel: p.reorderLevel ?? null, productGroupId: p.productGroupId ?? null,
    } : { sku: '', name: '', category: '', unitPrice: null, costPrice: null, vatCode: null, trackStock: true, reorderLevel: null, productGroupId: null });
    this.groups.ensure();
  }

  saveProduct(f: ProductForm): void {
    this.busy.set(true);
    this.api.saveProduct({
      sku: f.sku.trim(), name: f.name.trim(), category: f.category.trim() || null, unitPrice: Number(f.unitPrice),
      costPrice: f.costPrice !== null && f.costPrice !== undefined ? Number(f.costPrice) : null,
      vatCode: f.vatCode,
      // The server keeps taxRate in sync with the code; sent too for the lines that still read it.
      taxRate: vatFraction(this.groups.vatCodes(), f.vatCode ?? this.groupVatCode(f)),
      trackStock: f.trackStock, reorderLevel: f.trackStock && f.reorderLevel !== null ? Number(f.reorderLevel) : null,
      isActive: true,
      // The form starts from the product's own group, so users who do not see the field keep it.
      productGroupId: f.productGroupId,
    }, f.id).subscribe({
      next: () => this.done('inventory.productSaved', () => this.productForm.set(null)),
      error: e => this.fail(e),
    });
  }

  // Movements
  openMove(kind: MoveKind): void {
    const def = this.warehouses().find(w => w.isDefault) ?? this.warehouses()[0];
    this.moveProduct = this.trackedProducts()[0]?.id ?? null;
    this.moveFrom = def?.id ?? null;
    this.moveTo = this.activeWarehouses().find(w => w.id !== def?.id)?.id ?? null;
    this.moveQty = 1;
    this.moveCost = null;
    this.moveNote = '';
    this.move.set(kind);
  }

  saveMove(kind: MoveKind): void {
    if (!this.moveProduct) return;
    this.busy.set(true);
    const note = this.moveNote.trim() || undefined;
    const after = { next: () => this.done('inventory.saved', () => this.move.set(null)), error: (e: unknown) => this.fail(e) };
    if (kind === 'transfer') {
      this.api.transfer({ productId: this.moveProduct, fromWarehouseId: this.moveFrom!, toWarehouseId: this.moveTo!, quantity: Number(this.moveQty), note }).subscribe(after);
    } else if (kind === 'receive') {
      this.api.receive({ productId: this.moveProduct, warehouseId: this.moveFrom, quantity: Number(this.moveQty),
        unitCost: this.moveCost !== null && this.moveCost !== undefined && `${this.moveCost}` !== '' ? Number(this.moveCost) : null, note }).subscribe(after);
    } else {
      this.api.issue({ productId: this.moveProduct, warehouseId: this.moveFrom, quantity: Number(this.moveQty), note }).subscribe(after);
    }
  }

  // Counts
  openCount(): void {
    const def = this.warehouses().find(w => w.isDefault) ?? this.warehouses()[0];
    this.counting.set(true);
    if (def) this.startCount(def.id);
  }

  startCount(warehouseId: string): void {
    this.countWarehouse.set(warehouseId);
    this.countLoadedFor = null;
    this.api.levels(warehouseId).subscribe({
      next: rows => { this.countRows.set(rows.map(r => ({ ...r, counted: r.quantity }))); this.countLoadedFor = warehouseId; },
      error: e => this.fail(e),
    });
  }

  countChanges(): number {
    return this.countRows().filter(r => Number(r.counted) !== r.quantity).length;
  }

  saveCount(): void {
    const warehouseId = this.countWarehouse();
    const lines = this.countRows().filter(r => `${r.counted}` !== '' && Number(r.counted) !== r.quantity)
      .map(r => ({ productId: r.productId, countedQuantity: Number(r.counted) }));
    if (!warehouseId || lines.length === 0) {
      this.counting.set(false);
      return;
    }
    this.busy.set(true);
    this.api.count({ warehouseId, lines }).subscribe({
      next: r => {
        this.toast.show(this.i18n.t('inventory.countSaved', { n: r.adjusted }), { type: 'success' });
        this.busy.set(false);
        this.counting.set(false);
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  private done(key: string, close: () => void): void {
    this.busy.set(false);
    close();
    this.toast.show(this.i18n.t(key), { type: 'success' });
    this.reload();
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    this.toast.show(err?.error?.detail || this.i18n.t('inventory.error'), { type: 'error' });
  }

  movementBadge(type: MovementType): string {
    switch (type) {
      case 'RECEIPT': case 'TRANSFER_IN': return 'chip chip-pos';
      case 'ISSUE': case 'TRANSFER_OUT': return 'chip chip-axis';
      default: return 'chip chip-neutral text-conf-mid';
    }
  }

  money(v: number | null | undefined): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(Number(v) || 0);
  }

  money0(v: number | null | undefined): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(Number(v) || 0);
  }

  qty(v: number | null | undefined): string {
    return new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 3 }).format(Number(v) || 0);
  }

  signed(v: number): string {
    return (v > 0 ? '+' : '') + this.qty(v);
  }

  /** The code a product without its own gets: its product group's. */
  groupVatCode(f: { productGroupId: string | null }): string {
    return determineVatCode(this.groups.vatContext(), { productGroupId: f.productGroupId });
  }

  /** A product saved before VAT codes: keep its rate when it differs from its group's code. */
  private legacyVatCode(p: CatalogProduct): string | null {
    if (p.taxRate === null || p.taxRate === undefined) return null;
    const codes = this.groups.vatCodes();
    if (Math.abs(vatFraction(codes, this.groupVatCode({ productGroupId: p.productGroupId ?? null })) - Number(p.taxRate)) < 0.0001) return null;
    return vatCodeForRate(codes, p.taxRate);
  }

  percent(rate: number | null | undefined): string {
    return rate === null || rate === undefined ? '—' : `${Math.round(rate * 1000) / 10} %`;
  }

  dateTime(iso: string): string {
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private productsLoaded = false;
  private warehousesLoaded = false;
  /** The warehouse whose count rows are on screen. */
  private countLoadedFor: string | null = null;

  segments = computed<SegOption[]>(() => this.tabs.map(t => ({ value: t.key, label: this.i18n.t(t.label) })));
  /** Hero: the stock value at purchase cost. */
  hero = computed(() => {
    const p = moneyParts(this.valuation()?.totalValue);
    return { figure: p.figure, trailing: `${p.trailing} · ${this.i18n.t('inventory.atCost')}` };
  });

  pickTab(value: string): void {
    if (this.tabs.some(t => t.key === value) && value !== this.tab()) this.setTab(value as Tab);
  }
  count(n: number | null | undefined): string { return integer(n); }

  private async ready(): Promise<void> {
    for (let waited = 0; !(this.productsLoaded && this.warehousesLoaded) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private named<T>(list: T[], names: (x: T) => (string | null | undefined)[], spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => names(x).some(n => normalize(n ?? '') === wanted)) ?? list.find(x => normalize(names(x)[0] ?? '').includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private needMove(): void {
    if (!this.canMove()) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  private needEdit(): void {
    if (!this.canEditProducts()) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  /** The move form of a kind, filled with a tracked product and a quantity when they were said. */
  private async prepareMove(kind: MoveKind, quantity: unknown, name: unknown): Promise<void> {
    this.needMove();
    await this.ready();
    this.openMove(kind);
    if (name) this.moveProduct = this.named(this.trackedProducts(), p => [p.name, p.sku], name).id;
    if (quantity !== undefined && quantity !== null) {
      const n = Number(quantity);
      if (!(n > 0)) throw new VoiceError('nx.tat.voice.badQuantity');
      this.moveQty = n;
    }
  }

  // Voice commands of this page (voice/commands/assets.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Add a product called X": the product form with the name filled in; the user completes SKU and price and saves. */
    'inventory.product.new': name => {
      this.needEdit();
      this.openProduct();
      if (name) this.productForm.update(f => (f ? { ...f, name: String(name) } : f));
    },
    'inventory.product.edit': async name => {
      this.needEdit();
      await this.ready();
      const p = this.named(this.products(), x => [x.name, x.sku], name);
      if (this.tab() !== 'products') this.setTab('products');
      this.openProduct(p);
    },
    /** "Open the product X": its form for who may edit products; otherwise its stock lines. */
    'inventory.product.open': async name => {
      await this.ready();
      const p = this.named(this.products(), x => [x.name, x.sku], name);
      if (this.canEditProducts()) { if (this.tab() !== 'products') this.setTab('products'); this.openProduct(p); return; }
      if (this.tab() !== 'stock') this.setTab('stock');
      this.search.set(p.name);
    },
    'inventory.history': async name => {
      await this.ready();
      this.showHistory(this.named(this.trackedProducts(), x => [x.name, x.sku], name).id);
    },
    'inventory.history.all': () => this.showHistory(null),
    /** Opens the receive / issue / transfer form, optionally with a quantity and a product. */
    'inventory.move.open': (kind, quantity, name) => this.prepareMove(kind as MoveKind, quantity, name),
    /** "Receive 10 units of X" / "issue 5 of X": saved on the default warehouse, as the form's own button does. */
    'inventory.move.save': async (kind, quantity, name) => {
      if (kind !== 'receive' && kind !== 'issue') throw new VoiceError('nx.tat.voice.badQuantity');
      await this.prepareMove(kind, quantity, name);
      if (!this.moveProduct || !this.moveFrom) { this.move.set(null); throw new VoiceError('nx.tat.voice.noWarehouse'); }
      this.saveMove(kind);
    },
    'inventory.count.open': async () => { this.needMove(); await this.ready(); this.openCount(); },
    /**
     * "Adjust the stock of X to 12" (mode 'to'), "increase it by 3" ('add'), "reduce it by 3" ('subtract'):
     * an inventory count of that one product in the default warehouse, saved as the count dialog does.
     */
    'inventory.adjust': async (name, quantity, mode) => {
      this.needMove();
      const n = Number(quantity);
      if (!(n >= 0)) throw new VoiceError('nx.tat.voice.badQuantity');
      await this.ready();
      const p = this.named(this.trackedProducts(), x => [x.name, x.sku], name);
      const def = this.warehouses().find(w => w.isDefault) ?? this.warehouses()[0];
      if (!def) throw new VoiceError('nx.tat.voice.noWarehouse');
      this.openCount();
      for (let waited = 0; this.countLoadedFor !== def.id && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      const row = this.countRows().find(r => r.productId === p.id);
      if (!row) { this.counting.set(false); throw new VoiceError('nx.tat.voice.notInWarehouse', { name: p.name, warehouse: def.name }); }
      const counted = mode === 'add' ? row.quantity + n : mode === 'subtract' ? row.quantity - n : n;
      if (counted < 0) { this.counting.set(false); throw new VoiceError('nx.tat.voice.badQuantity'); }
      this.countRows.update(rows => rows.map(r => (r.productId === p.id ? { ...r, counted } : r)));
      this.saveCount();
    },
    'inventory.low': on => { if (this.tab() !== 'stock') this.setTab('stock'); this.lowOnly.set(on !== false); },
    'inventory.search': query => { if (this.tab() !== 'stock') this.setTab('stock'); this.search.set(String(query ?? '')); },
    'inventory.warehouse': async name => {
      await this.ready();
      const w = this.named(this.warehouses(), x => [x.name, x.code], name);
      if (this.tab() !== 'stock') this.setTab('stock');
      this.warehouseFilter.set(w.id);
    },
    'inventory.filter.clear': () => { this.warehouseFilter.set(null); this.search.set(''); this.lowOnly.set(false); },
  }));
}
