import { Component, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Invoice } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { ExpenseAccountsApi } from '../../services/domains/expense-accounts.service';
import { ExpenseAccountFieldComponent } from '../../shared/expense-account-field.component';
import { errorMessage } from '../../shared/error-message.util';
import { DialogComponent } from '../../kit/dialog.component';

/**
 * Moves a supplier bill to another expense account: the server reverses its journal entry and posts
 * it again. Allowed on a paid bill too, as no amount changes. The host mounts it while it is open.
 */
@Component({
  selector: 'app-bill-account-dialog',
  imports: [TranslatePipe, DialogComponent, ExpenseAccountFieldComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.exa.title' | translate" [width]="460" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()"
      [subtitle]="bill().invoiceNumber || '#' + bill().id.slice(0, 8)">
      <div class="card grid gap-3 p-4">
        <p class="text-[13px]">{{ 'nx.exa.current' | translate }}
          <span class="font-medium">{{ bill().expenseAccountCode ? bill().expenseAccountCode + ' · ' + bill().expenseAccountName : ('nx.exa.none' | translate) }}</span></p>
        <app-expense-account-field [partnerId]="bill().partnerId" [text]="text()" [disabled]="busy()" [(value)]="account" [(remember)]="remember" />
        <p class="text-[12px] text-secondary">{{ 'nx.exa.repost' | translate }}</p>
      </div>
      <div class="mt-4 flex flex-wrap justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.common.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || !account()" (click)="save()">{{ 'nx.exa.save' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class BillAccountDialogComponent implements OnInit {
  private api = inject(ExpenseAccountsApi);
  private invoices = inject(InvoicesService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  bill = input.required<Invoice>();
  closed = output<void>();
  field = viewChild(ExpenseAccountFieldComponent);

  protected account = signal<string | null>(null);
  protected remember = signal(false);
  protected busy = signal(false);
  protected text = computed(() => (this.bill().lines ?? []).map(l => [l.item, l.description].filter(Boolean).join(' ')).join(' ; '));

  ngOnInit(): void {
    this.account.set(this.bill().expenseAccountId ?? null);
  }

  protected save(): void {
    const account = this.account();
    if (!account || this.busy()) return;
    this.busy.set(true);
    this.api.setForBill(this.bill().id, account, this.remember()).subscribe({
      next: saved => {
        this.invoices.invoices.update(list => list.map(i => i.id === saved.id ? saved : i));
        this.toast.show(this.i18n.t('nx.exa.saved', { account: saved.expenseAccountCode ?? '' }), { type: 'success' });
        this.closed.emit();
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorMessage(e, this.i18n.t('nx.exa.failed')), { type: 'error' });
      },
    });
  }
}
