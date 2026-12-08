import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { InventoryApi, IssueTrigger, Warehouse } from '../services/domains/inventory.service';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { ToggleComponent } from '../kit/toggle.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

interface WarehouseForm { id?: string; name: string; code: string; address: string }

/**
 * Settings → Stock: when sold goods leave the stock (deal won, invoice sent, or only by hand),
 * whether delivered purchase orders add to it, and the list of warehouses.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-stock',
  imports: [FormsModule, TranslatePipe, PageComponent, DialogComponent, ToggleComponent, EmptyStateComponent],
  template: `
    <app-page [label]="'stockSettings.title' | translate" [figure]="'' + warehouses().length" [trailing]="heroTrailing()"
      [action]="canWrite() ? ('stockSettings.addWarehouse' | translate) : ''" (act)="edit({ name: '', code: '', address: '' })">
      <p class="mb-2 text-[13px] text-secondary">{{ 'stockSettings.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        <section class="card grid gap-5 px-5 py-4">
          <div>
            <h2 class="card-title mb-3">{{ 'stockSettings.trigger' | translate }}</h2>
            <div role="radiogroup" [attr.aria-label]="'stockSettings.trigger' | translate" class="grid gap-1">
              @for (t of triggers; track t) {
                <label class="tile-white flex cursor-pointer items-start gap-3 px-4 py-3">
                  <input type="radio" name="trigger" class="mt-1 accent-black" [value]="t" [checked]="trigger() === t"
                    [disabled]="!canWrite()" (change)="trigger.set(t)" />
                  <span>
                    <span class="block text-[13px] font-medium">{{ 'stockSettings.trigger.' + t | translate }}</span>
                    <span class="text-[12px] text-secondary">{{ 'stockSettings.triggerHint.' + t | translate }}</span>
                  </span>
                </label>
              }
            </div>
          </div>

          <div class="flex items-start gap-3">
            <app-toggle class="mt-0.5" [checked]="receiveOnDelivery()" (checkedChange)="receiveOnDelivery.set($event)"
              [disabled]="!canWrite()" [label]="'stockSettings.receiveOnDelivery' | translate" />
            <span>
              <span class="block text-[13px] font-medium">{{ 'stockSettings.receiveOnDelivery' | translate }}</span>
              <span class="text-[12px] text-secondary">{{ 'stockSettings.receiveOnDeliveryHint' | translate }}</span>
            </span>
          </div>

          <p class="tile-white px-4 py-3 text-[12px] text-secondary">{{ 'stockSettings.matching' | translate }}</p>

          @if (canWrite()) {
            <div class="flex justify-end">
              <button type="button" class="btn btn-black" [disabled]="busy()" (click)="saveSettings()">{{ 'stockSettings.save' | translate }}</button>
            </div>
          }
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'stockSettings.warehouses' | translate }}</h2>
          @if (warehouses().length) {
            <div class="hscroll mt-1">
              <table class="ptable">
                <thead>
                  <tr>
                    <th scope="col">{{ 'stockSettings.name' | translate }}</th>
                    <th scope="col">{{ 'stockSettings.code' | translate }}</th>
                    <th scope="col">{{ 'nx.col.status' | translate }}</th>
                    <th scope="col" class="text-end">{{ 'nx.p.col.actions' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (w of warehouses(); track w.id) {
                    <tr>
                      <td [class.opacity-50]="!w.isActive"><div class="font-medium">{{ w.name }}</div>
                        @if (w.address) { <div class="text-[12px] text-secondary">{{ w.address }}</div> }</td>
                      <td class="t-muted" [class.opacity-50]="!w.isActive">{{ w.code || '—' }}</td>
                      <td>
                        <span class="flex flex-wrap gap-1">
                          @if (w.isDefault) { <span class="chip chip-axis">{{ 'stockSettings.default' | translate }}</span> }
                          @if (!w.isActive) { <span class="chip chip-neutral">{{ 'stockSettings.archived' | translate }}</span> }
                        </span>
                      </td>
                      <td class="whitespace-nowrap text-end">
                        @if (canWrite()) {
                          <span class="inline-flex gap-1">
                            @if (!w.isDefault && w.isActive) {
                              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="update(w, { isDefault: true })">{{ 'stockSettings.makeDefault' | translate }}</button>
                            }
                            <button type="button" class="btn btn-white btn-sm" (click)="edit({ id: w.id, name: w.name, code: w.code || '', address: w.address || '' })">{{ 'stockSettings.edit' | translate }}</button>
                            @if (!w.isDefault) {
                              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="update(w, { isActive: !w.isActive })">
                                {{ (w.isActive ? 'stockSettings.archive' : 'stockSettings.restore') | translate }}
                              </button>
                            }
                          </span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <app-empty-state icon="warehouse" [compact]="true" [title]="'nx.stb.stock.none' | translate" />
          }
        </section>
      </div>
    </app-page>

    <app-dialog [open]="!!form()" [title]="(form()?.id ? 'stockSettings.editWarehouse' : 'stockSettings.addWarehouse') | translate" [width]="460"
      [closeLabel]="'stockSettings.cancel' | translate" (closed)="form.set(null)">
      @if (form(); as f) {
        <div class="card grid gap-3 px-4 py-4">
          <label class="block"><span class="field-label">{{ 'stockSettings.name' | translate }}</span>
            <input class="field" maxlength="120" [(ngModel)]="f.name" /></label>
          <label class="block"><span class="field-label">{{ 'stockSettings.code' | translate }}</span>
            <input class="field" maxlength="30" [(ngModel)]="f.code" /></label>
          <label class="block"><span class="field-label">{{ 'stockSettings.address' | translate }}</span>
            <input class="field" [(ngModel)]="f.address" /></label>
        </div>
        <div class="mt-6 flex justify-end gap-1">
          <button type="button" class="btn btn-ghost" (click)="form.set(null)">{{ 'stockSettings.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim()" (click)="saveWarehouse(f)">{{ 'stockSettings.save' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class SettingsStockComponent implements OnInit {
  private api = inject(InventoryApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  readonly triggers: IssueTrigger[] = ['INVOICE_SENT', 'DEAL_WON', 'MANUAL'];
  trigger = signal<IssueTrigger>('INVOICE_SENT');
  receiveOnDelivery = signal(true);
  warehouses = signal<Warehouse[]>([]);
  form = signal<WarehouseForm | null>(null);
  busy = signal(false);

  canWrite(): boolean {
    return this.state.hasAuthority('ADMIN_ACCESS');
  }

  ngOnInit(): void {
    this.api.settings().subscribe({
      next: s => {
        this.trigger.set(s.issueTrigger);
        this.receiveOnDelivery.set(s.receiveOnDelivery);
        this.loaded.set(true);
      },
      error: e => { this.loaded.set(true); this.fail(e); },
    });
    this.loadWarehouses();
  }

  saveSettings(): void {
    this.busy.set(true);
    this.api.saveSettings({ issueTrigger: this.trigger(), receiveOnDelivery: this.receiveOnDelivery() }).subscribe({
      next: () => this.done(),
      error: e => this.fail(e),
    });
  }

  edit(f: WarehouseForm): void {
    this.form.set({ ...f });
  }

  saveWarehouse(f: WarehouseForm): void {
    const existing = f.id ? this.warehouses().find(w => w.id === f.id) : undefined;
    this.busy.set(true);
    this.api.saveWarehouse({
      name: f.name.trim(), code: f.code, address: f.address,
      isDefault: existing?.isDefault, isActive: existing?.isActive ?? true,
    }, f.id).subscribe({
      next: () => this.done(() => this.form.set(null)),
      error: e => this.fail(e),
    });
  }

  update(w: Warehouse, change: Partial<Warehouse>): void {
    this.busy.set(true);
    this.api.saveWarehouse({
      name: w.name, code: w.code, address: w.address, isDefault: w.isDefault, isActive: w.isActive, ...change,
    }, w.id).subscribe({
      next: () => this.done(),
      error: e => this.fail(e),
    });
  }

  private loadWarehouses(): void {
    this.api.warehouses().subscribe({ next: list => { this.warehouses.set(list); this.listed.set(true); }, error: e => { this.listed.set(true); this.fail(e); } });
  }

  private done(then?: () => void): void {
    this.busy.set(false);
    then?.();
    this.loadWarehouses();
    this.toast.show(this.i18n.t('stockSettings.saved'), { type: 'success' });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    this.toast.show(err?.error?.detail || this.i18n.t('stockSettings.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The saved settings and the warehouse list have arrived (or failed to): voice commands wait for them. */
  private loaded = signal(false);
  private listed = signal(false);

  /** Grey part of the hero figure: what the number counts. */
  protected heroTrailing(): string {
    return ' ' + this.i18n.t('nx.stb.activeN', { n: this.warehouses().filter(w => w.isActive).length });
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  private async ready(): Promise<void> {
    for (let waited = 0; !(this.loaded() && this.listed()) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private async warehouseNamed(spoken: unknown): Promise<Warehouse> {
    await this.ready();
    const wanted = normalize(String(spoken));
    const list = this.warehouses();
    const hit = list.find(w => normalize(w.name) === wanted) ?? list.find(w => normalize(w.code ?? '') === wanted) ?? list.find(w => normalize(w.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.stock.trigger': async t => { await this.ready(); this.trigger.set(t as IssueTrigger); this.saveSettings(); },
    'settings.stock.receive': async on => { await this.ready(); this.receiveOnDelivery.set(on === true); this.saveSettings(); },
    'settings.stock.save': async () => { await this.ready(); this.saveSettings(); },
    'settings.stock.warehouse.form': () => this.edit({ name: '', code: '', address: '' }),
    'settings.stock.warehouse.create': async name => { await this.ready(); this.saveWarehouse({ name: String(name), code: '', address: '' }); },
    'settings.stock.warehouse.edit': async name => { const w = await this.warehouseNamed(name); this.edit({ id: w.id, name: w.name, code: w.code || '', address: w.address || '' }); },
    'settings.stock.warehouse.rename': async (name, to) => { const w = await this.warehouseNamed(name); this.update(w, { name: String(to).trim() }); },
    'settings.stock.warehouse.default': async name => {
      const w = await this.warehouseNamed(name);
      if (!w.isActive) throw new VoiceError('nx.stb.voice.stockArchived', { name: w.name });
      if (!w.isDefault) this.update(w, { isDefault: true });
    },
    'settings.stock.warehouse.active': async (name, active) => {
      const w = await this.warehouseNamed(name);
      if (w.isDefault) throw new VoiceError('nx.stb.voice.stockDefault', { name: w.name });
      if (w.isActive !== (active === true)) this.update(w, { isActive: active === true });
    },
  }));
}
