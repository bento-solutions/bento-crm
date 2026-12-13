import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { PartnersService } from '../services/domains/partners.service';
import { LedgerGroupsStore } from '../services/domains/ledger-groups.store';
import { DEFAULT_VAT_CODE, vatCodeForRate, vatFraction } from '../services/domains/vat';
import {
  GeneratedInvoice,
  RecurringFrequency,
  RecurringInvoice,
  RecurringInvoiceInput,
  RecurringInvoicesApi,
  RecurringLine,
  RecurringType,
} from '../services/domains/recurring-invoices.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { ToggleComponent } from '../kit/toggle.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { voiceLoaded, voicePick } from '../voice/commands/documents.pick';

const FREQUENCIES: RecurringFrequency[] = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function emptyForm(type: RecurringType): RecurringInvoiceInput {
  return {
    type,
    partnerId: '',
    name: '',
    frequency: 'MONTHLY',
    intervalCount: 1,
    startDate: today(),
    endDate: null,
    paymentTermsDays: 30,
    autoSend: type === 'CUSTOMER',
    lines: [{ description: '', qty: 1, unitPrice: 0, vatRate: 0.2, vatCode: DEFAULT_VAT_CODE }],
  };
}

/**
 * Finance → Recurring invoices: templates that bill a customer every week, month, quarter or
 * year. The backend generates each invoice on its date and, when the customer has an email,
 * sends it with the PDF attached. The Supplier side (?tab=VENDOR, "Recurring bills" under
 * Accounts Payable) holds VENDOR templates, which generate supplier bills posted in AC.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-recurring-invoices',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, IconComponent, ToggleComponent, EmptyStateComponent],
  template: `
    <app-page [label]="(vendor() ? 'recurring.titleVendor' : 'recurring.title') | translate" [figure]="'' + shown().length" [trailing]="heroTrailing()"
      [action]="!editing() && canCreate() ? ((vendor() ? 'recurring.newVendor' : 'recurring.new') | translate) : ''" (act)="startCreate()">
      <a routerLink="/finance" [queryParams]="vendor() ? { tab: 'Vendor' } : null" class="btn btn-white btn-sm mb-2 self-start">
        <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'recurring.back' | translate }}</a>
      <p class="mb-2 text-[13px] text-secondary">{{ (vendor() ? 'recurring.subtitleVendor' : 'recurring.subtitle') | translate }}</p>

      @if (editing()) {
        <section class="card mb-2 px-5 py-4">
          <h2 class="card-title mb-4">{{ (editingId() ? (vendor() ? 'recurring.editTitleVendor' : 'recurring.editTitle') : (vendor() ? 'recurring.newVendor' : 'recurring.newTitle')) | translate }}</h2>
          <div class="grid gap-5">
            <div class="grid gap-3 min-[640px]:grid-cols-2">
              <label class="block min-w-0">
                <span class="field-label">{{ (vendor() ? 'recurring.supplier' : 'recurring.customer') | translate }}</span>
                <select class="field" [ngModel]="form().partnerId" (ngModelChange)="patch({ partnerId: $event })">
                  <option value="" disabled>{{ (vendor() ? 'recurring.pickSupplier' : 'recurring.pickCustomer') | translate }}</option>
                  @for (c of customers(); track c.id) {
                    <option [value]="c.id">{{ c.name }}{{ c.email || vendor() ? '' : ' (' + ('recurring.noEmail' | translate) + ')' }}</option>
                  }
                </select>
              </label>
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.name' | translate }}</span>
                <input class="field" maxlength="255" [placeholder]="'recurring.namePlaceholder' | translate"
                       [ngModel]="form().name" (ngModelChange)="patch({ name: $event })" />
              </label>
            </div>

            <div class="grid grid-cols-2 gap-3 min-[768px]:grid-cols-4">
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.every' | translate }}</span>
                <input type="number" min="1" max="24" class="field num" [disabled]="scheduleLocked()"
                       [ngModel]="form().intervalCount" (ngModelChange)="patch({ intervalCount: +$event || 1 })" />
              </label>
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.frequency' | translate }}</span>
                <select class="field" [disabled]="scheduleLocked()"
                        [ngModel]="form().frequency" (ngModelChange)="patch({ frequency: $event })">
                  @for (f of frequencies; track f) {
                    <option [value]="f">{{ ('recurring.freq.' + f) | translate }}</option>
                  }
                </select>
              </label>
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.startDate' | translate }}</span>
                <input type="date" class="field num" [disabled]="scheduleLocked()"
                       [ngModel]="form().startDate" (ngModelChange)="patch({ startDate: $event })" />
              </label>
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.endDate' | translate }}</span>
                <input type="date" class="field num"
                       [ngModel]="form().endDate ?? ''" (ngModelChange)="patch({ endDate: $event || null })" />
              </label>
            </div>
            @if (scheduleLocked()) {
              <p class="-mt-3 text-[12px] text-secondary">{{ 'recurring.scheduleLocked' | translate }}</p>
            }

            <div class="grid items-end gap-3 min-[640px]:grid-cols-2">
              <label class="block min-w-0">
                <span class="field-label">{{ 'recurring.terms' | translate }}</span>
                <input type="number" min="0" max="365" class="field num"
                       [ngModel]="form().paymentTermsDays" (ngModelChange)="patch({ paymentTermsDays: +$event || 0 })" />
              </label>
              @if (!vendor()) {
                <div class="flex items-start gap-3 pb-1">
                  <app-toggle class="mt-0.5 flex-none" [checked]="form().autoSend" (checkedChange)="patch({ autoSend: $event })" [label]="'recurring.autoSend' | translate" />
                  <span class="min-w-0">
                    <span class="block text-[13px] font-medium">{{ 'recurring.autoSend' | translate }}</span>
                    <span class="block text-[12px] text-secondary">{{ 'recurring.autoSendHint' | translate }}</span>
                  </span>
                </div>
              } @else {
                <p class="pb-1 text-[12px] text-secondary">{{ 'recurring.vendorHint' | translate }}</p>
              }
            </div>

            <div>
              <p class="field-label">{{ 'recurring.lines' | translate }}</p>
              <div class="grid gap-2">
                @for (line of form().lines; track $index; let i = $index) {
                  <div class="grid grid-cols-12 items-center gap-2">
                    <input class="field col-span-12 min-[640px]:col-span-5" [placeholder]="'recurring.lineDescription' | translate" [attr.aria-label]="'recurring.lineDescription' | translate"
                           [ngModel]="line.description" (ngModelChange)="setLine(i, { description: $event })" />
                    <input type="number" min="0" step="any" class="field num col-span-3 min-[640px]:col-span-2" [attr.aria-label]="'recurring.qty' | translate"
                           [ngModel]="line.qty" (ngModelChange)="setLine(i, { qty: +$event })" />
                    <input type="number" min="0" step="any" class="field num col-span-4 min-[640px]:col-span-2" [attr.aria-label]="'recurring.unitPrice' | translate"
                           [ngModel]="line.unitPrice" (ngModelChange)="setLine(i, { unitPrice: +$event })" />
                    <select class="field col-span-3 min-[640px]:col-span-2" [attr.aria-label]="'recurring.vat' | translate"
                            [ngModel]="line.vatCode" (ngModelChange)="setVatCode(i, $event)">
                      @for (c of groups.vatCodes(); track c.code) {
                        <option [value]="c.code">{{ groups.vatLabel(c.code) }}</option>
                      }
                    </select>
                    <button type="button" class="btn btn-white btn-icon col-span-2 justify-self-center min-[640px]:col-span-1" [disabled]="form().lines.length === 1"
                            (click)="removeLine(i)" [attr.aria-label]="'recurring.removeLine' | translate" [title]="'recurring.removeLine' | translate">
                      <app-icon name="delete" [size]="18" />
                    </button>
                  </div>
                }
              </div>
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button type="button" class="btn btn-white btn-sm" (click)="addLine()">
                  <app-icon name="add" [size]="16" /> {{ 'recurring.addLine' | translate }}
                </button>
                <p class="text-[13px]">
                  <span class="text-secondary">{{ 'recurring.perInvoice' | translate }}</span>
                  <span class="num ms-1 font-semibold">{{ money(formTotal()) }}</span>
                  <span class="num ms-1 text-[12px] text-faint">({{ 'recurring.ht' | translate }} {{ money(formSubtotal()) }})</span>
                </p>
              </div>
            </div>
          </div>
          <div class="mt-4 flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="cancel()">{{ 'inbox.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !canSave()" (click)="save()">
              {{ 'recurring.save' | translate }}
            </button>
          </div>
        </section>
      }

      <section class="card px-3 pb-4 pt-4">
        @if (shown().length) {
          <div class="hscroll">
            <table class="ptable">
              <thead>
                <tr>
                  <th>{{ 'recurring.name' | translate }}</th>
                  <th class="hidden min-[768px]:table-cell">{{ (vendor() ? 'recurring.supplier' : 'recurring.customer') | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'recurring.frequency' | translate }}</th>
                  <th class="text-end">{{ 'recurring.amountPerInvoice' | translate }}</th>
                  <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (t of shown(); track t.id) {
                  <tr>
                    <td class="min-w-48">
                      <div class="flex flex-wrap items-center gap-2 font-medium">
                        {{ t.name }}
                        <span class="chip" [class]="statusTone(t.status)">{{ ('recurring.status.' + t.status) | translate }}</span>
                      </div>
                      <div class="text-[12px] text-secondary">
                        @if (t.status === 'ACTIVE' && t.nextRunDate) {
                          {{ 'recurring.nextOn' | translate: { date: date(t.nextRunDate) } }} ·
                        }
                        {{ 'recurring.generated' | translate: { n: t.generatedCount } }}
                        @if (!t.autoSend) { · {{ 'recurring.draftOnly' | translate }} }
                      </div>
                      <div class="text-[12px] text-secondary min-[768px]:hidden">{{ customerName(t.partnerId) }}</div>
                      <div class="text-[12px] text-faint min-[1024px]:hidden">{{ schedule(t) }}</div>
                    </td>
                    <td class="hidden max-w-48 truncate min-[768px]:table-cell">{{ customerName(t.partnerId) }}</td>
                    <td class="t-muted hidden whitespace-nowrap min-[1024px]:table-cell">{{ schedule(t) }}</td>
                    <td class="t-num whitespace-nowrap">{{ money(t.total) }}</td>
                    <td>
                      <div class="flex flex-wrap items-center justify-end gap-1 min-[1024px]:flex-nowrap">
                        @if (t.status !== 'ENDED' && canCreate()) {
                          <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="generateNow(t)">{{ 'recurring.generateNow' | translate }}</button>
                        }
                        @if (canWrite()) {
                          @if (t.status === 'ACTIVE') {
                            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="pause(t)">{{ 'recurring.pause' | translate }}</button>
                          } @else if (t.status === 'PAUSED') {
                            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="resume(t)">{{ 'recurring.resume' | translate }}</button>
                          }
                          <button type="button" class="btn btn-ghost btn-sm" (click)="startEdit(t)">{{ 'recurring.edit' | translate }}</button>
                        }
                        <button type="button" class="btn btn-ghost btn-sm" [attr.aria-expanded]="openId() === t.id" (click)="toggleHistory(t)">
                          {{ (openId() === t.id ? 'recurring.hideInvoices' : 'recurring.showInvoices') | translate }}
                        </button>
                        @if (canDelete()) {
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" [attr.aria-label]="'recurring.delete' | translate" [title]="'recurring.delete' | translate" (click)="remove(t)">
                            <app-icon name="delete" [size]="16" />
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                  @if (openId() === t.id) {
                    <tr>
                      <td colspan="5">
                        <div class="tile-white px-4 py-2">
                          @for (inv of history(); track inv.id) {
                            <div class="flex flex-wrap items-center justify-between gap-2 py-1 text-[12px]">
                              <span class="num font-medium">{{ inv.invoiceNumber }}</span>
                              <span class="num text-secondary">{{ date(inv.invoiceDate) }} → {{ date(inv.dueDate) }}</span>
                              <span class="chip chip-neutral">{{ ('recurring.invoiceStatus.' + inv.status) | translate }}</span>
                              <span class="num font-medium">{{ money(inv.total) }}</span>
                            </div>
                          } @empty {
                            <p class="py-1 text-[12px] text-secondary">{{ 'recurring.noInvoicesYet' | translate }}</p>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state icon="autorenew" [title]="(vendor() ? 'recurring.emptyTitleVendor' : 'recurring.emptyTitle') | translate"
                           [text]="(vendor() ? 'recurring.emptyBodyVendor' : 'recurring.emptyBody') | translate" />
        }
      </section>
    </app-page>
  `
})
export class RecurringInvoicesComponent implements OnInit {
  private api = inject(RecurringInvoicesApi);
  private partners = inject(PartnersService);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  protected groups = inject(LedgerGroupsStore);

  protected readonly frequencies = FREQUENCIES;
  /**
   * Customer templates (invoices) or supplier templates (bills), from ?tab= only: Account Receivables
   * opens the customer side, Account Payables (?tab=VENDOR) the supplier side, with no switch between them.
   */
  protected type = signal<RecurringType>('CUSTOMER');
  protected vendor = computed(() => this.type() === 'VENDOR');

  protected templates = signal<RecurringInvoice[]>([]);
  protected editing = signal(false);
  protected editingId = signal<string | null>(null);
  protected scheduleLocked = signal(false);
  protected form = signal<RecurringInvoiceInput>(emptyForm('CUSTOMER'));
  protected busy = signal(false);
  protected openId = signal<string | null>(null);
  protected history = signal<GeneratedInvoice[]>([]);

  protected customers = computed(() => {
    const all = this.partners.allPartners();
    const side = this.vendor() ? 'Vendor' : 'Customer';
    // Only customers are invoiced: leads and prospects are converted first (the server refuses them too).
    return all.filter(p => p.type === side);
  });

  /** The templates of the chosen side; templates saved before phase 3 have no type and are customer ones. */
  protected shown = computed(() => this.templates().filter(t => (t.type ?? 'CUSTOMER') === this.type()));

  protected formSubtotal = computed(() =>
    this.form().lines.reduce((sum, l) => sum + (l.qty || 0) * (l.unitPrice || 0), 0));
  protected formTotal = computed(() =>
    this.form().lines.reduce((sum, l) => sum + (l.qty || 0) * (l.unitPrice || 0) * (1 + this.rateOf(l)), 0));
  protected canSave = computed(() => {
    const f = this.form();
    return !!f.partnerId && !!f.name.trim() && !!f.startDate && this.formSubtotal() > 0;
  });

  constructor() {
    // The sidebar opens either side through ?tab=, also while this page is already open.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const t: RecurringType = params.get('tab') === 'VENDOR' ? 'VENDOR' : 'CUSTOMER';
      if (t !== this.type()) {
        this.type.set(t);
        this.editing.set(false);
        this.openId.set(null);
      }
      this.state.breadcrumbLabel.set(this.i18n.t(t === 'VENDOR' ? 'recurring.titleVendor' : 'recurring.title'));
    });
  }

  ngOnInit(): void {
    this.groups.ensure();
    this.partners.load();
    this.reload();
  }

  /** A line's VAT as a fraction: its code's rate, else the stored rate. */
  private rateOf(l: RecurringLine): number {
    return l.vatCode ? vatFraction(this.groups.vatCodes(), l.vatCode) : (Number(l.vatRate) || 0);
  }

  setVatCode(index: number, code: string): void {
    this.setLine(index, { vatCode: code, vatRate: vatFraction(this.groups.vatCodes(), code) });
  }

  protected canCreate(): boolean {
    return this.state.hasAuthority('INVOICES_CREATE');
  }

  protected canWrite(): boolean {
    return this.state.hasAuthority('INVOICES_WRITE');
  }

  protected canDelete(): boolean {
    return this.state.hasAuthority('INVOICES_DELETE');
  }

  private reload(): void {
    this.api.list().subscribe({ next: list => this.templates.set(list), error: e => this.fail(e) });
  }

  startCreate(): void {
    this.form.set(emptyForm(this.type()));
    this.editingId.set(null);
    this.scheduleLocked.set(false);
    this.editing.set(true);
  }

  startEdit(t: RecurringInvoice): void {
    const codes = this.groups.vatCodes();
    this.form.set({
      type: t.type ?? 'CUSTOMER',
      partnerId: t.partnerId,
      name: t.name,
      frequency: t.frequency,
      intervalCount: t.intervalCount,
      startDate: t.startDate,
      endDate: t.endDate ?? null,
      paymentTermsDays: t.paymentTermsDays,
      autoSend: t.autoSend,
      lines: t.lines.map(l => ({
        description: l.description ?? '',
        qty: Number(l.qty) || 0,
        unitPrice: Number(l.unitPrice) || 0,
        vatRate: l.vatRate != null ? Number(l.vatRate) : 0.2,
        vatCode: l.vatCode || vatCodeForRate(codes, l.vatRate != null ? Number(l.vatRate) : 0.2) || DEFAULT_VAT_CODE,
      })),
    });
    this.editingId.set(t.id);
    this.scheduleLocked.set(t.scheduleLocked);
    this.editing.set(true);
  }

  cancel(): void {
    this.editing.set(false);
  }

  patch(change: Partial<RecurringInvoiceInput>): void {
    this.form.update(f => ({ ...f, ...change }));
  }

  setLine(index: number, change: Partial<RecurringLine>): void {
    this.form.update(f => ({ ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, ...change } : l)) }));
  }

  addLine(): void {
    this.form.update(f => ({ ...f, lines: [...f.lines, { description: '', qty: 1, unitPrice: 0, vatRate: 0.2, vatCode: DEFAULT_VAT_CODE }] }));
  }

  removeLine(index: number): void {
    this.form.update(f => ({ ...f, lines: f.lines.filter((_, i) => i !== index) }));
  }

  async save(): Promise<void> {
    this.busy.set(true);
    const f = this.form();
    const input: RecurringInvoiceInput = {
      // The side always comes from the URL the page was opened with.
      ...f, type: this.type(), name: f.name.trim(), autoSend: this.vendor() ? false : f.autoSend,
      lines: f.lines.filter(l => l.qty > 0 && l.unitPrice >= 0).map(l => ({ ...l, vatRate: this.rateOf(l) })),
    };
    try {
      const id = this.editingId();
      await firstValueFrom(id ? this.api.update(id, input) : this.api.create(input));
      this.toast.show(this.i18n.t('recurring.saved'), { type: 'success' });
      this.editing.set(false);
      this.reload();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async generateNow(t: RecurringInvoice): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('recurring.generateConfirm', { name: t.name }) }))) return;
    this.busy.set(true);
    try {
      const invoice = await firstValueFrom(this.api.generateNow(t.id));
      this.toast.show(this.i18n.t(invoice.status === 'SENT' ? 'recurring.generatedSent' : 'recurring.generatedDraft',
        { number: invoice.invoiceNumber ?? '' }), { type: 'success' });
      this.reload();
      if (this.openId() === t.id) this.loadHistory(t.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async pause(t: RecurringInvoice): Promise<void> {
    await this.act(() => firstValueFrom(this.api.pause(t.id)));
  }

  async resume(t: RecurringInvoice): Promise<void> {
    await this.act(() => firstValueFrom(this.api.resume(t.id)));
  }

  async remove(t: RecurringInvoice): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('recurring.deleteConfirm', { name: t.name }), danger: true }))) return;
    await this.act(() => firstValueFrom(this.api.remove(t.id)));
  }

  toggleHistory(t: RecurringInvoice): void {
    if (this.openId() === t.id) {
      this.openId.set(null);
      return;
    }
    this.openId.set(t.id);
    this.loadHistory(t.id);
  }

  private loadHistory(id: string): void {
    this.history.set([]);
    this.api.invoices(id).subscribe({ next: list => this.history.set(list), error: e => this.fail(e) });
  }

  private async act(call: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await call();
      this.reload();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  private fail(e: unknown): void {
    this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.i18n.t('recurring.error'), { type: 'error' });
  }

  customerName(partnerId: string): string {
    return this.partners.allPartners().find(p => p.id === partnerId)?.name ?? '—';
  }

  schedule(t: RecurringInvoice): string {
    const key = t.intervalCount > 1 ? `recurring.everyN.${t.frequency}` : `recurring.every1.${t.frequency}`;
    return this.i18n.t(key, { n: t.intervalCount });
  }

  money(amount?: number | null): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(Number(amount) || 0);
  }

  date(iso?: string | null): string {
    return iso ? new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected statusTone(s: string): string {
    return s === 'ACTIVE' ? 'chip-pos' : s === 'PAUSED' ? 'chip-neutral text-conf-mid' : 'chip-neutral';
  }

  /** Grey part of the hero figure: how many of the templates shown are running. */
  protected heroTrailing = computed(() => {
    const active = this.shown().filter(t => t.status === 'ACTIVE').length;
    return this.shown().length ? ' ' + this.i18n.t('nx.tdoc.rec.activeN', { n: active }) : '';
  });

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  private async named(spoken: unknown): Promise<RecurringInvoice> {
    await voiceLoaded(this.shown);
    return voicePick(this.shown(), t => t.name, spoken);
  }
  /** A template in a state the spoken action applies to. */
  private async namedIn(spoken: unknown, ...allowed: RecurringInvoice['status'][]): Promise<RecurringInvoice> {
    const t = await this.named(spoken);
    if (!allowed.includes(t.status)) throw new VoiceError('nx.tdoc.voice.notInThisState');
    return t;
  }
  private openForm(): void {
    if (!this.editing()) throw new VoiceError('nx.tdoc.voice.noForm');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'recurring.form': () => this.startCreate(),
    'recurring.new': async (name, partner) => {
      this.startCreate();
      this.patch({ name: String(name ?? '') });
      if (partner) {
        await voiceLoaded(this.customers);
        this.patch({ partnerId: voicePick(this.customers(), p => p.name, partner).id });
      }
    },
    'recurring.line.add': () => { this.openForm(); this.addLine(); },
    'recurring.save': async () => {
      this.openForm();
      if (!this.canSave()) throw new VoiceError('nx.tdoc.voice.formIncomplete');
      await this.save();
    },
    'recurring.cancel': () => this.cancel(),
    'recurring.edit': async name => this.startEdit(await this.named(name)),
    'recurring.pause': async name => this.pause(await this.namedIn(name, 'ACTIVE')),
    'recurring.resume': async name => this.resume(await this.namedIn(name, 'PAUSED')),
    'recurring.run': async name => { void this.generateNow(await this.namedIn(name, 'ACTIVE', 'PAUSED')); },
    'recurring.delete': async name => { void this.remove(await this.named(name)); },
    'recurring.history': async name => {
      const t = await this.named(name);
      if (this.openId() !== t.id) this.toggleHistory(t);
    },
  }));
}
