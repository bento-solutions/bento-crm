import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

export type PaymentMethodCode = 'BANK_TRANSFER' | 'CHECK' | 'CASH' | 'CARD' | 'DIRECT_DEBIT' | 'OTHER';
export const PAYMENT_METHODS: PaymentMethodCode[] = ['BANK_TRANSFER', 'CHECK', 'CASH', 'CARD', 'DIRECT_DEBIT', 'OTHER'];

/** A payment as bento-api sends it (PaymentResponse). */
export interface PaymentRow {
  id: string;
  partnerId: string;
  invoiceId?: string | null;
  paymentDate: string;
  amount: number;
  method?: PaymentMethodCode | 'EMPLOYEE' | null;
  reference?: string | null;
  notes?: string | null;
  advance?: boolean;
  createdBy?: string | null;
  createdAt?: string | null;
}

/** The body of POST and PATCH /payments (CreatePaymentRequest). */
export interface PaymentInput {
  partnerId: string;
  invoiceId?: string | null;
  paymentDate: string;
  amount: number;
  method: PaymentMethodCode;
  reference?: string | null;
  notes?: string | null;
}

/**
 * The payments module of bento-api that bento-crm never listed (PLAN.md section 9, row X-02):
 * list, record with a reference, edit, delete. Recording the open balance of an invoice in one click
 * stays on PaymentsApi.record, as in bento-crm.
 */
@Injectable({ providedIn: 'root' })
export class PaymentsListApi extends BaseApiService {
  list(): Observable<PaymentRow[]> {
    return this.get<{ content?: PaymentRow[] }>('/payments', { size: 500, sort: 'paymentDate,desc' }).pipe(map(page => page?.content ?? []));
  }

  create(body: PaymentInput): Observable<PaymentRow> {
    return this.post('/payments', body);
  }

  update(id: string, body: PaymentInput): Observable<PaymentRow> {
    return this.patch(`/payments/${id}`, body);
  }

  remove(id: string): Observable<void> {
    return this.delete(`/payments/${id}`);
  }
}
