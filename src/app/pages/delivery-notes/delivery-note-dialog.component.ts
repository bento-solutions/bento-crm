import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { DeliveryNote, DeliveryNoteLine, DeliveryNotesApi } from '../../services/domains/delivery-notes.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { deliveryNoteBadge, saveBlob, todayIso } from './delivery-note-labels';
import { DrawerComponent } from '../../kit/drawer.component';
import { IconComponent } from '../../kit/icon.component';

interface LineRow extends DeliveryNoteLine { uid: number }
let nextUid = 0;

/**
 * A delivery slip (bon de livraison) in a side panel: its lines while DRAFT, "Mark delivered" (date,
 * signed by), "Download PDF" and "Create invoice". Without a note it creates one for a customer.
 * The host mounts it while it is open. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-delivery-note-dialog',
  imports: [FormsModule, RouterLink, TranslatePipe, DrawerComponent, IconComponent],
  template: `
    <app-drawer [open]="true" [title]="heading()" [closeLabel]="'bank.close' | translate" (closed)="closed.emit()">
      <ng-container head><div class="flex flex-wrap items-center gap-3">
        <span class="grid size-11 flex-none place-items-center rounded-[10px] bg-black text-white"><app-icon name="local_shipping" [size]="20" /></span>
        <div class="min-w-0 flex-1">
          <h2 class="card-title break-words">{{ heading() }}</h2>
          @if (partnerName()) { <p class="card-desc truncate">{{ partnerName() }}</p> }
        </div>
        @if (note(); as n) { <span class="chip flex-none" [class]="badge(n.status)">{{ ('deliveryNotes.status.' + n.status) | translate }}</span> }
      </div></ng-container>

      <div class="grid gap-2">
        <section class="card-white rounded-[14px] px-5 py-4">
          <fieldset class="m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-0 min-[560px]:grid-cols-2" [disabled]="busy() || !editable()">
            @if (!note()) {
              <label class="block min-[560px]:col-span-2"><span class="field-label">{{ 'deliveryNotes.customer' | translate }}</span>
                <select class="field bg-surface" [(ngModel)]="partnerId">
                  <option value="">{{ 'deliveryNotes.pickCustomer' | translate }}</option>
                  @for (c of customers(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
                </select></label>
            }
            <label class="block"><span class="field-label">{{ 'deliveryNotes.date' | translate }}</span>
              <input type="date" class="field num bg-surface" [(ngModel)]="date" /></label>
            @if (note()?.dealId; as dealId) {
              <div class="block"><span class="field-label">{{ 'deliveryNotes.deal' | translate }}</span>
                <a class="btn btn-surface btn-sm" [routerLink]="['/sales/deals', dealId]"><app-icon name="handshake" [size]="16" />{{ 'missions.openDeal' | translate }}</a></div>
            }
          </fieldset>
        </section>

        <section class="card-white rounded-[14px] px-5 py-4">
          <h3 class="text-[13px] font-semibold">{{ 'deliveryNotes.lines' | translate }}</h3>
          <div class="mt-2 grid gap-2">
            @for (l of lines(); track l.uid; let i = $index) {
              <div class="grid grid-cols-[minmax(0,1fr)_72px_72px_32px] items-end gap-2">
                <label class="block min-w-0"><span class="field-label" [class.sr-only]="i > 0">{{ 'deliveryNotes.description' | translate }}</span>
                  <input class="field bg-surface" maxlength="500" [disabled]="busy() || !editable()" [ngModel]="l.description" (ngModelChange)="patch(l, { description: $event })" /></label>
                <label class="block"><span class="field-label" [class.sr-only]="i > 0">{{ 'deliveryNotes.qty' | translate }}</span>
                  <input type="number" min="0" step="any" class="field num bg-surface px-2 text-end" [disabled]="busy() || !editable()" [ngModel]="l.qty" (ngModelChange)="patch(l, { qty: +$event || 0 })" /></label>
                <label class="block"><span class="field-label" [class.sr-only]="i > 0">{{ 'deliveryNotes.unit' | translate }}</span>
                  <input class="field bg-surface px-2" maxlength="20" [disabled]="busy() || !editable()" [ngModel]="l.unit ?? ''" (ngModelChange)="patch(l, { unit: $event || null })" /></label>
                @if (editable()) {
                  <button type="button" class="btn btn-surface btn-icon btn-sm mb-[5px] w-8" [disabled]="busy()" (click)="removeLine(l)" [attr.aria-label]="'deliveryNotes.removeLine' | translate" [title]="'deliveryNotes.removeLine' | translate"><app-icon name="delete" [size]="16" /></button>
                }
              </div>
            } @empty {
              <p class="text-[13px] text-secondary">{{ 'deliveryNotes.noLines' | translate }}</p>
            }
            @if (editable()) {
              <button type="button" class="btn btn-surface btn-sm justify-self-start" [disabled]="busy()" (click)="addLine()"><app-icon name="add" [size]="16" />{{ 'deliveryNotes.addLine' | translate }}</button>
            }
          </div>

          <label class="mt-3 block"><span class="field-label">{{ 'deliveryNotes.notes' | translate }}</span>
            <textarea class="field bg-surface" rows="2" maxlength="2000" [disabled]="busy() || !editable()" [(ngModel)]="notes"></textarea></label>

          @if (editable() && canWrite()) {
            <div class="mt-3 flex flex-wrap justify-end gap-1">
              @if (note()) {
                <button type="button" class="btn btn-surface btn-sm me-auto text-danger" [disabled]="busy()" (click)="remove()"><app-icon name="delete" [size]="16" />{{ 'bank.delete' | translate }}</button>
              }
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !canSave()" (click)="save()">{{ 'bank.save' | translate }}</button>
            </div>
          }
        </section>

        @if (note(); as n) {
          @if (n.status === 'DRAFT' && canWrite()) {
            <section class="card-white rounded-[14px] px-5 py-4">
              <h3 class="text-[13px] font-semibold">{{ 'deliveryNotes.markDelivered' | translate }}</h3>
              <fieldset class="m-0 mt-2 grid min-w-0 grid-cols-1 gap-3 border-0 p-0 min-[560px]:grid-cols-2" [disabled]="busy()">
                <label class="block"><span class="field-label">{{ 'deliveryNotes.deliveredOn' | translate }}</span>
                  <input type="date" class="field num bg-surface" [(ngModel)]="deliverDate" /></label>
                <label class="block"><span class="field-label">{{ 'deliveryNotes.signedBy' | translate }}</span>
                  <input class="field bg-surface" maxlength="160" [(ngModel)]="signedBy" /></label>
              </fieldset>
              <p class="mt-2 text-[12px] text-secondary">{{ 'deliveryNotes.deliverHint' | translate }}</p>
              <div class="mt-3 flex justify-end">
                <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !lines().length" (click)="deliver(n)"><app-icon name="local_shipping" [size]="16" />{{ 'deliveryNotes.markDelivered' | translate }}</button>
              </div>
            </section>
          }

          @if (n.status !== 'DRAFT') {
            <section class="card-white rounded-[14px] px-5 py-4">
              <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                <dt class="text-secondary">{{ 'deliveryNotes.deliveredOn' | translate }}</dt><dd class="num m-0">{{ fmt(n.deliveredAt || n.date) }}</dd>
                <dt class="text-secondary">{{ 'deliveryNotes.signedBy' | translate }}</dt><dd class="m-0">{{ n.signedBy || '—' }}</dd>
              </dl>
            </section>
          }

          <div class="flex flex-wrap gap-1">
            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="pdf(n)"><app-icon name="picture_as_pdf" [size]="16" />{{ 'deliveryNotes.pdf' | translate }}</button>
            @if (n.status === 'DELIVERED' && !n.invoiceId && canWrite()) {
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="invoice(n)"><app-icon name="receipt" [size]="16" />{{ 'deliveryNotes.createInvoice' | translate }}</button>
            }
            @if (n.invoiceId) {
              <a class="btn btn-ghost btn-sm" routerLink="/finance"><app-icon name="receipt" [size]="16" />{{ 'deliveryNotes.openInvoice' | translate }}</a>
            }
          </div>
        }
      </div>
    </app-drawer>
  `,
})
export class DeliveryNoteDialogComponent implements OnInit {
  private api = inject(DeliveryNotesApi);
  private invoices = inject(InvoicesService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);

  /** The note to show; null creates a new one. */
  initial = input<DeliveryNote | null>(null);
  changed = output<DeliveryNote | null>();
  closed = output<void>();

  note = signal<DeliveryNote | null>(null);
  lines = signal<LineRow[]>([]);
  busy = signal(false);
  customers = computed(() => this.state.partners().filter(p => p.type === 'Customer'));
  editable = computed(() => !this.note() || this.note()!.status === 'DRAFT');

  partnerId = '';
  date = todayIso();
  notes = '';
  deliverDate = todayIso();
  signedBy = '';

  ngOnInit(): void {
    this.show(this.initial());
    if (!this.state.partners().length) this.state.loadPartners();
  }

  canWrite(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }
  canSave(): boolean { return (!!this.note() || !!this.partnerId) && this.lines().some(l => l.description.trim()); }

  partnerName(): string {
    const n = this.note();
    if (n?.partnerName) return n.partnerName;
    const id = n?.partnerId || this.partnerId;
    return this.state.partners().find(p => p.id === id)?.name || '';
  }

  private show(n: DeliveryNote | null): void {
    this.note.set(n);
    this.partnerId = n?.partnerId ?? '';
    this.date = n?.date ?? todayIso();
    this.notes = n?.notes ?? '';
    this.lines.set((n?.lines ?? []).map(l => ({ ...l, uid: ++nextUid })));
    if (!n) this.addLine();
  }

  patch(l: LineRow, change: Partial<DeliveryNoteLine>): void {
    this.lines.update(list => list.map(x => (x.uid === l.uid ? { ...x, ...change } : x)));
  }

  addLine(): void {
    this.lines.update(list => [...list, { uid: ++nextUid, description: '', qty: 1, unit: null }]);
  }

  removeLine(l: LineRow): void {
    this.lines.update(list => list.filter(x => x.uid !== l.uid));
  }

  save(): void {
    const n = this.note();
    const lines: DeliveryNoteLine[] = this.lines().filter(l => l.description.trim()).map(l => {
      const out: DeliveryNoteLine = { description: l.description.trim(), qty: Number(l.qty) || 0 };
      if (l.unit) out.unit = l.unit;
      if (l.productId) out.productId = l.productId;
      return out;
    });
    const body = {
      partnerId: n?.partnerId ?? this.partnerId,
      dealId: n?.dealId ?? null,
      missionId: n?.missionId ?? null,
      date: this.date || null,
      lines,
      notes: this.notes.trim() || null,
    };
    this.busy.set(true);
    (n ? this.api.update(n.id, body) : this.api.create(body)).subscribe({
      next: saved => this.done(saved, 'deliveryNotes.saved'),
      error: e => this.fail(e),
    });
  }

  async remove(): Promise<void> {
    const n = this.note();
    if (!n) return;
    if (!(await this.confirm.ask({ title: this.i18n.t('deliveryNotes.confirmDelete'), danger: true }))) return;
    this.busy.set(true);
    this.api.remove(n.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('deliveryNotes.deleted'), { type: 'success' });
        this.changed.emit(null);
        this.closed.emit();
      },
      error: e => this.fail(e),
    });
  }

  deliver(n: DeliveryNote): void {
    this.busy.set(true);
    this.api.deliver(n.id, { date: this.deliverDate || null, signedBy: this.signedBy.trim() || null }).subscribe({
      next: saved => this.done(saved, 'deliveryNotes.delivered'),
      error: e => this.fail(e),
    });
  }

  invoice(n: DeliveryNote): void {
    this.busy.set(true);
    this.api.invoice(n.id).subscribe({
      next: inv => {
        this.invoices.load(undefined, true);
        this.toast.show(this.i18n.t('deliveryNotes.invoiced'), { type: 'success' });
        this.api.getOne(n.id).subscribe({
          next: saved => this.done(saved),
          error: () => this.done({ ...n, status: 'INVOICED', invoiceId: inv?.id ?? n.invoiceId }),
        });
      },
      error: e => this.fail(e),
    });
  }

  pdf(n: DeliveryNote): void {
    this.api.pdf(n.id).subscribe({
      next: blob => saveBlob(blob, `${n.number || 'delivery-slip'}.pdf`),
      error: e => this.fail(e),
    });
  }

  private done(saved: DeliveryNote, messageKey?: string): void {
    this.busy.set(false);
    if (messageKey) this.toast.show(this.i18n.t(messageKey), { type: 'success' });
    this.show(saved);
    this.changed.emit(saved);
  }

  badge(s: string): string { return deliveryNoteBadge(s); }
  fmt(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The slip's number, "Draft slip" before delivery, or "New delivery slip". */
  heading(): string {
    return this.note()?.number || this.i18n.t(this.note() ? 'deliveryNotes.draftNumber' : 'deliveryNotes.new');
  }
}
