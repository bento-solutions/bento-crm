import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Invoice } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { PayablesApi } from '../../services/domains/payables.service';
import { DialogComponent } from '../../kit/dialog.component';

/**
 * "Schedule" on a supplier bill: the day the organization plans to pay it, or no day at all.
 * The host mounts it while it is open. Logic carried over from bento-crm (finance.component.ts).
 */
@Component({
  selector: 'app-schedule-payment-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent],
  template: `
    <app-dialog [open]="true" [title]="'bills.scheduleTitle' | translate" [width]="420" [closeLabel]="'inbox.cancel' | translate" (closed)="closed.emit()"
      [subtitle]="'bills.scheduleHint' | translate: { number: bill().invoiceNumber || bill().id.slice(0, 8), due: bill().dueDate || '—' }">
      <div class="card p-4">
        <label class="block"><span class="field-label">{{ 'bills.payOnLabel' | translate }}</span>
          <input type="date" class="field num" [ngModel]="scheduleDate()" (ngModelChange)="scheduleDate.set($event)" /></label>
      </div>
      <div class="mt-4 flex flex-wrap justify-end gap-1">
        @if (bill().scheduledPaymentDate) {
          <button type="button" class="btn btn-ghost me-auto" (click)="saveSchedule(bill(), null)">{{ 'bills.clear' | translate }}</button>
        }
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'inbox.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="!scheduleDate()" (click)="saveSchedule(bill(), scheduleDate())">{{ 'bills.save' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class SchedulePaymentDialogComponent implements OnInit {
  private payables = inject(PayablesApi);
  private invoicesService = inject(InvoicesService);
  private toast = inject(ToastService);
  private translation = inject(TranslationService);

  bill = input.required<Invoice>();
  closed = output<void>();

  scheduleDate = signal('');

  ngOnInit(): void {
    const bill = this.bill();
    this.scheduleDate.set(bill.scheduledPaymentDate || bill.dueDate || '');
  }

  saveSchedule(bill: Invoice, date: string | null): void {
    this.payables.schedulePayment(bill.id, date).subscribe({
      next: () => {
        this.invoicesService.invoices.update(list => list.map(i => i.id === bill.id ? { ...i, scheduledPaymentDate: date ?? undefined } : i));
        this.closed.emit();
        this.toast.show(this.translation.t(date ? 'bills.scheduled' : 'bills.unscheduled'), { type: 'success' });
      },
      error: e => this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.translation.t('bills.error'), { type: 'error' }),
    });
  }
}
