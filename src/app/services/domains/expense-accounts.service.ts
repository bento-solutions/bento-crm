import { Injectable, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';
import { Invoice } from '../crm-state.service';
import { InvoiceResponse, invoiceFromApi } from './invoice.mapper';

/** An active expense account (class 6) a supplier bill can go to. */
export interface ExpenseAccount {
  id: string;
  code: string;
  name: string;
}

/** SUPPLIER: the supplier's usual account. TEXT: what the bill's words point to. */
export interface ExpenseAccountSuggestion extends ExpenseAccount {
  source: 'SUPPLIER' | 'TEXT';
}

/** The expense account of supplier bills (backend: InvoiceController). */
@Injectable({ providedIn: 'root' })
export class ExpenseAccountsApi extends BaseApiService {
  readonly options = signal<ExpenseAccount[]>([]);

  load(): void {
    this.get<ExpenseAccount[]>('/invoices/expense-accounts').subscribe({
      next: list => this.options.set(list ?? []),
      error: () => { /* the picker stays empty; the server still checks the account */ },
    });
  }

  /** Null when neither the supplier nor the text settles it. */
  suggest(partnerId: string | null, text: string): Observable<ExpenseAccountSuggestion | null> {
    return this.post<ExpenseAccountSuggestion | null>('/invoices/expense-accounts/suggest', { partnerId, text }).pipe(map(s => s ?? null));
  }

  setForBill(billId: string, accountId: string, remember: boolean): Observable<Invoice> {
    return this.patch<InvoiceResponse>(`/invoices/${billId}/expense-account`, { accountId, remember }).pipe(map(invoiceFromApi));
  }
}
