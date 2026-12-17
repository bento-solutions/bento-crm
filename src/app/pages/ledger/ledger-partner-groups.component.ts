import { Component, OnInit, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { ExpenseAccountsApi } from '../../services/domains/expense-accounts.service';
import { LedgerPickerComponent } from './ledger-picker.component';

/**
 * The optional accounting fields of a partner form: its customer and/or supplier posting group and
 * its business group. Empty means the default group. Only for users who can read the ledger.
 */
@Component({
  selector: 'app-ledger-partner-groups',
  imports: [FormsModule, TranslatePipe, LedgerPickerComponent],
  template: `
    @if (store.enabled()) {
      <div class="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2">
        <p class="field-label col-span-full mb-0 font-semibold text-black">{{ 'ledger.groups.title' | translate }}</p>
        @if (side() !== 'SUPPLIER') {
          <label class="block"><span class="field-label">{{ 'ledger.groups.customer' | translate }}</span>
            <select class="field" [ngModelOptions]="{ standalone: true }" [disabled]="disabled()" [ngModel]="customerGroupId() ?? null" (ngModelChange)="customerGroupId.set($event)">
              <option [ngValue]="null">{{ store.defaultLabel(store.customerGroups()) }}</option>
              @for (g of store.customerGroups(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
            </select></label>
        }
        @if (side() !== 'CUSTOMER') {
          <label class="block"><span class="field-label">{{ 'ledger.groups.supplier' | translate }}</span>
            <select class="field" [ngModelOptions]="{ standalone: true }" [disabled]="disabled()" [ngModel]="supplierGroupId() ?? null" (ngModelChange)="supplierGroupId.set($event)">
              <option [ngValue]="null">{{ store.defaultLabel(store.supplierGroups()) }}</option>
              @for (g of store.supplierGroups(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
            </select></label>
        }
        @if (side() !== 'CUSTOMER' && accounts().length) {
          <div class="block"><span class="field-label">{{ 'nx.exa.usual' | translate }}</span>
            <app-ledger-picker [items]="accounts()" [value]="expenseAccountId() ?? null" (valueChange)="expenseAccountId.set($event)" [disabled]="disabled()" [allowClear]="true"
              [clearLabel]="'nx.exa.noUsual' | translate" [placeholder]="'nx.exa.noUsual' | translate" [ariaLabel]="'nx.exa.usual' | translate" [emptyLabel]="'ledger.noMatch' | translate" /></div>
        }
        <label class="block"><span class="field-label">{{ 'ledger.groups.business' | translate }}</span>
          <select class="field" [ngModelOptions]="{ standalone: true }" [disabled]="disabled()" [ngModel]="businessGroupId() ?? null" (ngModelChange)="businessGroupId.set($event)">
            <option [ngValue]="null">{{ store.defaultLabel(store.businessGroups()) }}</option>
            @for (g of store.businessGroups(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
          </select></label>
        <p class="col-span-full text-[12px] text-secondary">{{ 'ledger.groups.hint' | translate }}</p>
      </div>
    }
  `,
})
export class LedgerPartnerGroupsComponent implements OnInit {
  store = inject(LedgerGroupsStore);

  /** Which partner group(s) to offer: a customer, a supplier, or both. */
  side = input<'CUSTOMER' | 'SUPPLIER' | 'BOTH'>('BOTH');
  disabled = input(false);
  customerGroupId = model<string | null | undefined>(null);
  supplierGroupId = model<string | null | undefined>(null);
  businessGroupId = model<string | null | undefined>(null);
  /** Suppliers: the expense account their bills usually go to. */
  expenseAccountId = model<string | null | undefined>(null);

  private expenseAccounts = inject(ExpenseAccountsApi);
  protected accounts = computed(() => this.expenseAccounts.options().map(a => ({ id: a.id, code: a.code, label: a.name })));

  ngOnInit(): void {
    this.store.ensure();
    if (this.side() !== 'CUSTOMER') this.expenseAccounts.load();
  }
}
