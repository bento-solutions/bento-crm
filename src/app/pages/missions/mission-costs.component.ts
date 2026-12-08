import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ContactOption, DriveApi } from '../../services/domains/drive.service';
import {
  DISBURSEMENT_VAT_RATES, Disbursement, DisbursementQuery, MissionApi, MissionSummary,
} from '../../services/domains/mission.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { isoDate, totalWithVat, vatPercent } from '../../shared/practice.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

interface CostForm {
  id?: string;
  partnerId: string | null;
  missionId: string | null;
  spentOn: string;
  description: string;
  amount: number | null;
  vatRate: number;
  rebillable: boolean;
}

interface BillForm {
  partnerId: string | null;
  costs: Disbursement[];
  picked: Set<string>;
  loading: boolean;
}

/**
 * Missions → Costs: money paid on a client's behalf (stamp duty, registry fees, travel), and
 * "Bill to client", which puts a client's unbilled rebillable costs on one draft invoice at cost.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-mission-costs',
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, DialogComponent, IconComponent, ToggleComponent],
  host: { class: 'block' },
  template: `
    <section class="card px-3 py-4">
      <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
        <label class="block min-w-0"><span class="field-label">{{ 'missions.client' | translate }}</span>
          <select class="field w-auto min-w-[200px]" [ngModel]="partnerId()" (ngModelChange)="setClient($event)">
            <option value="">{{ 'missions.allClients' | translate }}</option>
            @for (c of clients(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select></label>
        <label class="block min-w-0"><span class="field-label">{{ 'missions.mission' | translate }}</span>
          <select class="field w-auto min-w-[200px]" [ngModel]="missionId()" (ngModelChange)="missionId.set($event); load()">
            <option value="">{{ 'missions.allMissions' | translate }}</option>
            @for (m of filterMissions(); track m.id) { <option [value]="m.id">{{ m.name }}</option> }
          </select></label>
        <div class="flex h-10 items-center gap-2 text-[13px] text-secondary">
          <app-toggle [checked]="unbilled()" (checkedChange)="unbilled.set($event); load()" [label]="'missions.unbilledOnly' | translate" />
          <span aria-hidden="true">{{ 'missions.unbilledOnly' | translate }}</span>
        </div>
        @if (canBill()) {
          <button type="button" class="btn btn-white ms-auto" (click)="openBill()"><app-icon name="request_quote" [size]="16" />{{ 'missions.bill.action' | translate }}</button>
        }
      </div>

      <div class="hscroll">
        <table class="ptable min-w-[900px]">
          <thead><tr>
            <th>{{ 'missions.cost.date' | translate }}</th>
            <th>{{ 'missions.cost.description' | translate }}</th>
            <th>{{ 'missions.client' | translate }}</th>
            <th>{{ 'missions.mission' | translate }}</th>
            <th class="text-end">{{ 'missions.cost.amount' | translate }}</th>
            <th>{{ 'missions.cost.invoice' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (c of costs(); track c.id) {
              <tr>
                <td class="t-muted num whitespace-nowrap">{{ date(c.spentOn) }}</td>
                <td class="max-w-[260px]"><div class="break-words font-medium">{{ c.description }}</div></td>
                <td class="max-w-[200px] truncate">{{ c.partnerName || '—' }}</td>
                <td class="t-muted max-w-[200px] truncate">{{ c.missionName || '—' }}</td>
                <td class="whitespace-nowrap text-end">
                  <div class="num font-semibold">{{ money(c.amount) }}</div>
                  <div class="num text-[12px] text-secondary">{{ 'missions.vatN' | translate: { n: vat(c.vatRate) } }}</div>
                </td>
                <td class="whitespace-nowrap">
                  @if (c.invoiceNumber) { <span class="chip chip-pos">{{ c.invoiceNumber }}</span> }
                  @else if (c.rebillable) { <span class="chip chip-neutral text-conf-mid">{{ 'missions.toBill' | translate }}</span> }
                  @else { <span class="chip chip-neutral">{{ 'missions.notRebillable' | translate }}</span> }
                </td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy() || !!c.invoiceId" (click)="openForm(c)"
                            [attr.aria-label]="'bank.edit' | translate" [title]="c.invoiceId ? ('missions.cost.invoicedHint' | translate: { number: c.invoiceNumber || '' }) : ('bank.edit' | translate)"><app-icon name="edit" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy() || !!c.invoiceId" (click)="remove(c)"
                            [attr.aria-label]="'bank.delete' | translate" [title]="c.invoiceId ? ('missions.cost.invoicedHint' | translate: { number: c.invoiceNumber || '' }) : ('bank.delete' | translate)"><app-icon name="delete" [size]="16" /></button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7">
                <app-empty-state icon="receipt" [title]="'missions.cost.emptyTitle' | translate" [text]="'missions.cost.emptyText' | translate" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (costs().length) {
        <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t border-line px-3.5 pt-3 text-[13px]">
          <span class="text-secondary">{{ 'missions.cost.count' | translate: { n: costs().length } }}</span>
          <span>{{ 'missions.cost.unbilledTotal' | translate }} <span class="num font-semibold">{{ money(unbilledTotal()) }}</span></span>
        </div>
      }
    </section>

    <!-- Add / edit a cost -->
    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'missions.cost.editTitle' : 'missions.cost.add') | translate" [width]="640" [closeLabel]="'bank.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'missions.client' | translate }}</span>
            <select class="field" [ngModel]="f.partnerId" (ngModelChange)="formClient(f, $event)">
              <option [ngValue]="null">{{ 'missions.pickClient' | translate }}</option>
              @for (c of clients(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'missions.missionOptional' | translate }}</span>
            <select class="field" [(ngModel)]="f.missionId" [disabled]="!f.partnerId">
              <option [ngValue]="null">{{ 'missions.noMission' | translate }}</option>
              @for (m of formMissions(); track m.id) { <option [ngValue]="m.id">{{ m.name }}</option> }
            </select></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'missions.cost.description' | translate }}</span>
            <input class="field" maxlength="255" [(ngModel)]="f.description" [placeholder]="'missions.cost.descriptionPlaceholder' | translate" /></label>
          <label class="block"><span class="field-label">{{ 'missions.cost.date' | translate }}</span>
            <input type="date" class="field num" [(ngModel)]="f.spentOn" /></label>
          <label class="block"><span class="field-label">{{ 'missions.cost.amountHt' | translate }}</span>
            <input type="number" min="0.01" step="0.01" class="field num" [(ngModel)]="f.amount" /></label>
          <label class="block"><span class="field-label">{{ 'missions.cost.vat' | translate }}</span>
            <select class="field num" [(ngModel)]="f.vatRate">
              @for (r of vatRates; track r) { <option [ngValue]="r">{{ vat(r) }} %</option> }
            </select>
            <span class="mt-1 block text-[12px] text-secondary">{{ 'missions.cost.vatHint' | translate }}</span></label>
          <div class="tile-white flex items-center gap-3 self-start px-3 py-2.5 min-[640px]:mt-[22px]">
            <app-toggle class="flex-none" [checked]="f.rebillable" (checkedChange)="f.rebillable = $event" [label]="'missions.cost.rebillable' | translate" [disabled]="busy()" />
            <span class="text-[13px] font-medium" aria-hidden="true">{{ 'missions.cost.rebillable' | translate }}</span>
          </div>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.partnerId || !f.description.trim() || !(Number(f.amount) > 0)" (click)="save(f)">{{ 'bank.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- Bill to client -->
    @if (bill(); as b) {
      <app-dialog [open]="true" [title]="'missions.bill.title' | translate" [subtitle]="'missions.bill.subtitle' | translate" [width]="640" [closeLabel]="'bank.cancel' | translate" (closed)="bill.set(null)">
        <div class="card grid gap-3 p-4">
          <label class="block"><span class="field-label">{{ 'missions.client' | translate }}</span>
            <select class="field" [ngModel]="b.partnerId" (ngModelChange)="billClient($event)" [disabled]="busy()">
              <option [ngValue]="null">{{ 'missions.pickClient' | translate }}</option>
              @for (c of clients(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select></label>

          @if (b.partnerId) {
            @if (b.loading) {
              <p class="text-[13px] text-secondary" role="status">{{ 'bank.loading' | translate }}</p>
            } @else if (!b.costs.length) {
              <p class="text-[13px] text-secondary">{{ 'missions.bill.nothing' | translate }}</p>
            } @else {
              <div class="flex items-center justify-between gap-2">
                <label class="inline-flex cursor-pointer items-center gap-2">
                  <input type="checkbox" class="accent-black" [checked]="b.picked.size === b.costs.length" (change)="toggleAll(b)" />
                  <span class="text-[13px]">{{ 'missions.bill.all' | translate }}</span>
                </label>
                <span class="num text-[12px] text-secondary">{{ 'missions.bill.picked' | translate: { n: b.picked.size, total: b.costs.length } }}</span>
              </div>
              <ul class="tile-white m-0 max-h-72 list-none overflow-y-auto p-0">
                @for (c of b.costs; track c.id) {
                  <li class="border-b border-line last:border-b-0">
                    <label class="flex cursor-pointer items-start gap-3 px-3 py-2">
                      <input type="checkbox" class="mt-1 accent-black" [checked]="b.picked.has(c.id)" (change)="toggle(b, c.id)" />
                      <span class="min-w-0 flex-1">
                        <span class="block break-words text-[13px]">{{ c.description }}</span>
                        <span class="block truncate text-[12px] text-secondary">{{ date(c.spentOn) }}@if (c.missionName) { · {{ c.missionName }} } · {{ 'missions.vatN' | translate: { n: vat(c.vatRate) } }}</span>
                      </span>
                      <span class="num whitespace-nowrap text-[13px] font-semibold">{{ money(c.amount) }}</span>
                    </label>
                  </li>
                }
              </ul>
              <div class="flex items-center justify-between text-[13px]">
                <span class="text-secondary">{{ 'missions.bill.total' | translate }}</span>
                <span class="num font-semibold">{{ money(billTotal()) }}</span>
              </div>
              <p class="text-[12px] text-secondary">{{ 'missions.bill.hint' | translate }}</p>
            }
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="bill.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !b.partnerId || !b.picked.size" (click)="confirmBill(b)"><app-icon name="request_quote" [size]="16" />{{ 'missions.bill.confirm' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class MissionCostsComponent implements OnInit {
  private api = inject(MissionApi);
  private drive = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private router = inject(Router);

  /** Filter to open with (from a mission's panel). */
  initialFilter = input<DisbursementQuery | null>(null);

  readonly vatRates = DISBURSEMENT_VAT_RATES;
  readonly Number = Number;

  costs = signal<Disbursement[]>([]);
  clients = signal<ContactOption[]>([]);
  missions = signal<MissionSummary[]>([]);
  partnerId = signal('');
  missionId = signal('');
  unbilled = signal(false);
  busy = signal(false);
  form = signal<CostForm | null>(null);
  formMissions = signal<MissionSummary[]>([]);
  bill = signal<BillForm | null>(null);

  /** The mission filter only offers the chosen client's missions. */
  filterMissions = computed(() => {
    const p = this.partnerId();
    return p ? this.missions().filter(m => m.partnerId === p) : this.missions();
  });
  unbilledTotal = computed(() => this.costs().filter(c => c.rebillable && !c.invoiceId).reduce((s, c) => s + (Number(c.amount) || 0), 0));
  billTotal = computed(() => {
    const b = this.bill();
    return b ? totalWithVat(b.costs.filter(c => b.picked.has(c.id))) : 0;
  });

  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }
  canBill(): boolean { return this.canWrite() && this.state.hasAuthority('INVOICES_CREATE'); }

  ngOnInit(): void {
    const initial = this.initialFilter();
    if (initial) {
      this.partnerId.set(initial.partnerId ?? '');
      this.missionId.set(initial.missionId ?? '');
      this.unbilled.set(!!initial.unbilled);
    }
    this.drive.contacts('CUSTOMER').subscribe({ next: c => { this.clients.set(c); this.clientsLoaded = true; }, error: () => { this.clientsLoaded = true; /* the filter stays empty */ } });
    this.api.list().subscribe({ next: m => { this.missions.set(m ?? []); this.missionsLoaded = true; }, error: () => { this.missionsLoaded = true; /* mission filter stays empty */ } });
    this.load();
  }

  load(): void {
    this.api.disbursements({ partnerId: this.partnerId() || null, missionId: this.missionId() || null, unbilled: this.unbilled() }).subscribe({
      next: c => { this.costs.set(c ?? []); this.loaded.set(true); },
      error: e => { this.loaded.set(true); this.fail(e); },
    });
  }

  setClient(id: string): void {
    this.partnerId.set(id);
    if (this.missionId() && !this.filterMissions().some(m => m.id === this.missionId())) this.missionId.set('');
    this.load();
  }

  // Cost form
  openForm(c?: Disbursement): void {
    const f: CostForm = c ? {
      id: c.id, partnerId: c.partnerId, missionId: c.missionId ?? null, spentOn: c.spentOn, description: c.description,
      amount: c.amount, vatRate: this.closestRate(c.vatRate), rebillable: c.rebillable,
    } : {
      partnerId: this.partnerId() || null, missionId: this.missionId() || null, spentOn: isoDate(new Date()),
      description: '', amount: null, vatRate: 0, rebillable: true,
    };
    this.form.set(f);
    this.loadFormMissions(f.partnerId);
  }

  formClient(f: CostForm, partnerId: string | null): void {
    f.partnerId = partnerId;
    f.missionId = null;
    this.loadFormMissions(partnerId);
  }

  private loadFormMissions(partnerId: string | null): void {
    this.formMissions.set(partnerId ? this.missions().filter(m => m.partnerId === partnerId) : []);
    if (!partnerId) return;
    this.api.list(partnerId).subscribe({ next: m => this.formMissions.set(m ?? []), error: () => { /* keep the cached ones */ } });
  }

  save(f: CostForm): void {
    this.busy.set(true);
    this.api.saveDisbursement({
      partnerId: f.partnerId, missionId: f.missionId, spentOn: f.spentOn || null, description: f.description.trim(),
      amount: Number(f.amount), vatRate: f.vatRate, rebillable: f.rebillable,
    }, f.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('missions.cost.saved'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(c: Disbursement): Promise<void> {
    if (c.invoiceId) return;
    if (!(await this.confirm.ask({ title: this.i18n.t('missions.cost.confirmDelete', { description: c.description }), danger: true }))) return;
    this.busy.set(true);
    this.api.deleteDisbursement(c.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('missions.cost.deleted'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  // Billing
  openBill(): void {
    this.bill.set({ partnerId: null, costs: [], picked: new Set(), loading: false });
    if (this.partnerId()) this.billClient(this.partnerId());
  }

  billClient(partnerId: string | null): void {
    this.bill.set({ partnerId, costs: [], picked: new Set(), loading: !!partnerId });
    if (!partnerId) return;
    this.api.disbursements({ partnerId, unbilled: true }).subscribe({
      next: rows => {
        if (this.bill()?.partnerId !== partnerId) return;
        const costs = (rows ?? []).filter(c => c.rebillable && !c.invoiceId);
        this.bill.set({ partnerId, costs, picked: new Set(costs.map(c => c.id)), loading: false });
      },
      error: e => { this.bill.update(b => (b ? { ...b, loading: false } : b)); this.fail(e); },
    });
  }

  toggle(b: BillForm, id: string): void {
    const picked = new Set(b.picked);
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    this.bill.set({ ...b, picked });
  }

  toggleAll(b: BillForm): void {
    const all = b.picked.size === b.costs.length;
    this.bill.set({ ...b, picked: new Set(all ? [] : b.costs.map(c => c.id)) });
  }

  confirmBill(b: BillForm): void {
    if (!b.partnerId || !b.picked.size) return;
    this.busy.set(true);
    this.api.bill(b.partnerId, b.costs.filter(c => b.picked.has(c.id)).map(c => c.id)).subscribe({
      next: r => {
        this.busy.set(false);
        this.bill.set(null);
        this.toast.show(this.i18n.t('missions.bill.done', { number: r.invoiceNumber || '', n: r.lines, total: this.money(r.total) }), {
          type: 'success',
          duration: 10000,
          action: { label: this.i18n.t('missions.bill.openFinance'), onClick: () => this.openFinance() },
        });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  /** The draft invoice is under Finance → Customer invoices. */
  openFinance(): void {
    this.state.navigateTab.set('Customer');
    this.router.navigate(['/finance']);
  }

  // Display
  private closestRate(rate: number | null | undefined): number {
    const r = Number(rate) || 0;
    return this.vatRates.reduce((best, v) => (Math.abs(v - r) < Math.abs(best - r) ? v : best), 0);
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  vat(rate: number | null | undefined): number { return vatPercent(rate); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The costs have arrived at least once (the page's hero waits for them). */
  loaded = signal(false);
  private clientsLoaded = false;
  private missionsLoaded = false;

  private async ready(): Promise<void> {
    for (let waited = 0; !(this.loaded() && this.clientsLoaded && this.missionsLoaded) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private need(allowed = this.canWrite()): void {
    if (!allowed) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  private pick<T>(list: T[], nameOf: (x: T) => string | null | undefined, spoken: unknown): T {
    const wanted = normalize(String(spoken ?? ''));
    const hit = wanted ? list.find(x => normalize(nameOf(x) ?? '') === wanted) ?? list.find(x => normalize(nameOf(x) ?? '').includes(wanted)) : undefined;
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken ?? '') });
    return hit;
  }
  /** A cost of the list on screen, by its description; one already invoiced cannot be changed. */
  private async cost(description: unknown): Promise<Disbursement> {
    await this.ready();
    const c = this.pick(this.costs(), x => x.description, description);
    if (c.invoiceId) throw new VoiceError('nx.aum.voice.invoiced', { name: c.description, number: c.invoiceNumber || '' });
    return c;
  }

  // Voice commands of this tab (voice/commands/missions.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Add a cost": the form; with a description, an amount or a client said, those are filled in. */
    'missions.cost.new': async (description, amount, client) => {
      this.need();
      await this.ready();
      this.openForm();
      const f = this.form();
      if (!f) return;
      if (client) this.formClient(f, this.pick(this.clients(), x => x.name, client).id);
      if (description) f.description = String(description);
      if (amount !== undefined && amount !== null && Number(amount) > 0) f.amount = Number(amount);
      this.form.set({ ...f });
    },
    'missions.cost.edit': async description => { this.need(); this.openForm(await this.cost(description)); },
    'missions.cost.delete': async description => { this.need(); await this.remove(await this.cost(description)); },
    'missions.cost.filter.client': async name => { await this.ready(); this.setClient(this.pick(this.clients(), x => x.name, name).id); },
    'missions.cost.filter.mission': async name => {
      await this.ready();
      const m = this.pick(this.missions(), x => x.name, name);
      if (this.partnerId() && this.partnerId() !== m.partnerId) this.partnerId.set('');
      this.missionId.set(m.id);
      this.load();
    },
    'missions.cost.unbilled': on => { this.unbilled.set(on !== false); this.load(); },
    'missions.cost.filter.clear': () => { this.partnerId.set(''); this.missionId.set(''); this.unbilled.set(false); this.load(); },
    /** "Bill the costs to X": the billing dialog on that client (or on the filtered one), every cost ticked. */
    'missions.bill.open': async name => {
      this.need(this.canBill());
      await this.ready();
      this.openBill();
      if (name) this.billClient(this.pick(this.clients(), x => x.name, name).id);
    },
    /** "Create the invoice": the billing dialog's own button. */
    'missions.bill.confirm': async () => {
      this.need(this.canBill());
      for (let waited = 0; this.bill()?.loading && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      const b = this.bill();
      if (!b) throw new VoiceError('nx.aum.voice.noBill');
      if (!b.partnerId || !b.picked.size) throw new VoiceError('nx.aum.voice.nothingToBill');
      this.confirmBill(b);
    },
    'missions.bill.close': () => this.bill.set(null),
    'missions.cost.form.close': () => this.form.set(null),
  }));
}
