import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Invoice } from '../../services/crm-state.service';
import { AdvancesApi, CreditNoteRequest } from '../../services/domains/advances.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { round2, vatFraction } from '../../services/domains/vat';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * "Issue credit note" (avoir) on a sent invoice or bill: the full amount, or some of its lines,
 * with a reason. POST /invoices/{id}/credit-note answers the new CREDIT_NOTE invoice (status SENT).
 * The host mounts it while it is open. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-credit-note-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'creditNotes.title' | translate" [width]="640"
      [subtitle]="'creditNotes.for' | translate: { number: invoice().invoiceNumber || invoice().id.slice(0, 8), amount: money(invoice().amount) }"
      [closeLabel]="'advances.cancel' | translate" (closed)="closed.emit()">
      <fieldset class="card m-0 grid max-h-[70dvh] min-w-0 gap-3 overflow-y-auto border-0 p-4" [disabled]="busy()">
        <div role="group" class="flex gap-1 rounded-[12px] bg-tile p-1" [attr.aria-label]="'creditNotes.scope' | translate">
          <button type="button" class="h-9 min-w-0 flex-1 rounded-[9px] border-0 px-4 text-[13px]" [class]="segClass(mode() === 'full')" [attr.aria-pressed]="mode() === 'full'" (click)="mode.set('full')">{{ 'creditNotes.full' | translate }}</button>
          <button type="button" class="h-9 min-w-0 flex-1 rounded-[9px] border-0 px-4 text-[13px]" [class]="segClass(mode() === 'lines')" [attr.aria-pressed]="mode() === 'lines'"
                  [disabled]="!lines().length" (click)="mode.set('lines')">{{ 'creditNotes.selectedLines' | translate }}</button>
        </div>

        @if (mode() === 'lines') {
          <div class="grid gap-1">
            @for (l of lines(); track $index; let i = $index) {
              <label class="tile-white flex cursor-pointer items-center gap-2.5 px-3 py-2">
                <input type="checkbox" class="accent-black" [checked]="picked().has(i)" (change)="toggle(i)" />
                <span class="min-w-0 flex-1 truncate text-[13px]">{{ l.item || l.description || '—' }}</span>
                <span class="num whitespace-nowrap text-[12px] text-secondary">{{ l.qty }} × {{ money(l.unitPrice) }}</span>
                @if (l.vatCode) { <span class="chip chip-neutral">{{ groups.vatLabel(l.vatCode) }}</span> }
              </label>
            }
          </div>
        }

        <div class="grid gap-3 min-[560px]:grid-cols-3">
          <label class="block min-[560px]:col-span-2"><span class="field-label">{{ 'creditNotes.reason' | translate }} *</span>
            <input class="field" maxlength="255" required [ngModel]="reason()" (ngModelChange)="reason.set($event)" [placeholder]="'creditNotes.reasonHint' | translate" /></label>
          <label class="block"><span class="field-label">{{ 'advances.date' | translate }}</span>
            <input type="date" class="field num" [ngModel]="date()" (ngModelChange)="date.set($event)" /></label>
        </div>

        <div class="tile-white flex justify-between gap-3 px-4 py-3 text-[13px]" aria-live="polite">
          <span class="text-secondary">{{ 'creditNotes.amount' | translate }}</span>
          <span class="num font-semibold">{{ money(total()) }}</span>
        </div>
      </fieldset>

      <div class="mt-4 flex justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'advances.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || !valid()" (click)="save()"><app-icon name="undo" [size]="18" />{{ 'creditNotes.issue' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class CreditNoteDialogComponent implements OnInit {
  private api = inject(AdvancesApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  groups = inject(LedgerGroupsStore);

  invoice = input.required<Invoice>();
  created = output<Invoice>();
  closed = output<void>();

  mode = signal<'full' | 'lines'>('full');
  picked = signal<Set<number>>(new Set());
  reason = signal('');
  date = signal(isoDate(new Date()));
  busy = signal(false);

  lines = computed(() => this.invoice().lines ?? []);

  /** The amount credited, VAT included: the invoice total, or the picked lines at their VAT rate. */
  total = computed(() => {
    if (this.mode() === 'full') return this.invoice().amount || 0;
    const codes = this.groups.vatCodes();
    return round2(this.lines().reduce((s, l, i) => {
      if (!this.picked().has(i)) return s;
      const base = (Number(l.qty) || 0) * (Number(l.unitPrice) || 0);
      const r = l.vatRate !== null && l.vatRate !== undefined ? Number(l.vatRate) : vatFraction(codes, l.vatCode);
      return s + base * (1 + r);
    }, 0));
  });

  ngOnInit(): void {
    this.groups.ensure();
  }

  toggle(i: number): void {
    this.picked.update(set => {
      const next = new Set(set);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  }

  valid(): boolean {
    return !!this.reason().trim() && (this.mode() === 'full' || this.picked().size > 0);
  }

  save(): void {
    if (!this.valid()) return;
    const body: CreditNoteRequest = { reason: this.reason().trim() };
    if (this.date()) body.date = this.date();
    if (this.mode() === 'lines') body.lines = this.lines().filter((_, i) => this.picked().has(i));
    this.busy.set(true);
    this.api.creditNote(this.invoice().id, body).subscribe({
      next: cn => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('creditNotes.issued', { number: cn.invoiceNumber || '' }), { type: 'success' });
        this.created.emit(cn);
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('creditNotes.error'), { type: 'error' });
      },
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The kit's segmented control cannot disable one segment, so this one is written out in its style. */
  segClass(active: boolean): string { return active ? 'bg-white font-semibold text-black' : 'bg-transparent font-medium text-secondary'; }
}
