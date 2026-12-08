import { TrashButtonComponent } from '../../shared/trash/trash-button.component';
import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PaginatorComponent } from '../../kit/paginator.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import type { SalesComponent } from '../sales.component';

/** Purchase orders tab of /sales: the order table and its row actions. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-pos',
  imports: [TrashButtonComponent, TranslatePipe, PaginatorComponent, IconComponent, EmptyStateComponent],
  template: `
    <div class="mb-2 flex justify-end"><app-trash-button type="purchaseOrders" (restored)="s.trashRestored('purchaseOrders')" /></div>
    <section class="card px-3 pb-4 pt-4">
      <div class="hscroll">
        <table class="ptable min-w-[1080px]">
          <thead><tr>
            <th>{{ 'nx.tsl.po.col.ref' | translate }}</th><th>{{ 'nx.tsl.po.col.vendor' | translate }}</th><th>{{ 'nx.col.deal' | translate }}</th><th class="t-num">{{ 'nx.col.amount' | translate }}</th>
            <th>{{ 'nx.tsl.po.col.delivery' | translate }}</th><th>{{ 'nx.col.status' | translate }}</th><th>{{ 'nx.tsl.col.createdBy' | translate }}</th><th class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
          </tr></thead>
          <tbody>
            @for (po of s.paginatedPOs(); track po.id) {
              <tr>
                <td>
                  <button type="button" class="num block border-0 bg-transparent p-0 text-start font-medium" (click)="s.openPODrawer(po)" [title]="'nx.tsl.po.view' | translate: { ref: s.poRef(po) }">{{ s.poRef(po) }}</button>
                  @if (po.sentVia) { <span class="text-[11px] text-secondary">{{ 'nx.tsl.po.sentVia' | translate: { via: po.sentVia } }}</span> }
                </td>
                <td>{{ s.getPartnerName(po.vendorId) }}</td>
                <td class="t-muted">{{ s.getDealTitle(po.dealId) }}</td>
                <td class="t-num num font-medium">{{ s.formatCurrency(po.amount) }}</td>
                <td class="t-muted num">{{ po.deliveryDate || ('nx.tsl.po.pending' | translate) }}</td>
                <td><span class="chip" [class]="s.poTone(po.status)">{{ s.en('poStatus', po.status) }}</span></td>
                <td class="t-muted text-[12px]">{{ s.created(po) }}</td>
                <td class="t-num">
                  <div class="inline-flex flex-wrap items-center justify-end gap-1">
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.openPODrawer(po)" [attr.aria-label]="'nx.tsl.viewDetails' | translate" [title]="'nx.tsl.viewDetails' | translate"><app-icon name="visibility" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.downloadPOPdf(po)" [attr.aria-label]="'nx.tsl.po.pdf' | translate" [title]="'nx.tsl.po.pdf' | translate"><app-icon name="picture_as_pdf" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAssignTaskModal('po', po.id, s.poTitle(po))" [title]="'nx.tsl.task.title' | translate"><app-icon name="assignment" [size]="16" /> {{ 'nx.tsl.po.assign' | translate }}</button>
                    @if (s.canBill(po)) {
                      <button type="button" class="btn btn-black btn-sm" (click)="s.openBill(po)">{{ 'bills.createBill' | translate }}</button>
                    }
                    @if (po.status === 'Sent' && s.canWritePO()) {
                      <button type="button" class="btn btn-white btn-sm" (click)="s.openSetDeliveryDatePOModal(po)">{{ 'nx.tsl.po.setDate' | translate }}</button>
                      <button type="button" class="btn btn-black btn-sm" (click)="s.purchaseOrdersService.updateStatus(po.id, 'Delivered')">{{ 'sales.receivedGoods' | translate }}</button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="8"><app-empty-state icon="shopping_cart" [title]="'nx.tsl.po.none' | translate" [text]="'nx.tsl.po.noneHint' | translate" /></td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (s.purchaseOrdersService.allPurchaseOrders().length > 0) {
        <app-paginator [total]="s.purchaseOrdersService.allPurchaseOrders().length" [size]="s.posPageSize()" (sizeChange)="s.posPageSize.set($event); s.posPage.set(1)" [sizes]="[10, 20, 50]" [page]="s.posPage() - 1" (pageChange)="s.posPage.set($event + 1)" />
      }
    </section>
  `,
})
export class SalesPosComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
}
