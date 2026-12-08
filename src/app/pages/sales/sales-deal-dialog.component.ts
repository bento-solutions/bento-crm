import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import type { SalesComponent } from '../sales.component';

/** "Create deal" dialog of /sales: the extended deal form and its line items. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-deal-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="s.dealModalOpen()" [title]="'sales.createDeal' | translate" [subtitle]="'nx.tsl.dl.extended' | translate" [width]="1040" [closeLabel]="'nx.common.close' | translate" (closed)="s.dealModalOpen.set(false)">
      @if (s.dealModalOpen()) {
        <form class="card grid max-h-[72dvh] gap-4 overflow-y-auto p-4" (ngSubmit)="s.saveDeal()">
          <div class="grid gap-4 min-[1024px]:grid-cols-2">
            <div class="grid content-start gap-4">
              <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.dl.identification' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.client' | translate }}</span>
                  <select class="field" name="dpartner" [(ngModel)]="s.newDeal.partnerId" (change)="s.onPartnerChange()">@for (c of s.customers(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.proposal' | translate }}</span>
                  <select class="field" name="dproposal" [(ngModel)]="s.newDeal.proposalId" (change)="s.onProposalChange()"><option value="">{{ 'nx.tsl.none' | translate }}</option>@for (p of s.proposalsService.allProposals(); track p.id) { <option [value]="p.id">#{{ p.id.slice(0, 8) }} - {{ p.title }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.tsl.col.title' | translate }}</span><input class="field" name="dtitle" [(ngModel)]="s.newDeal.title" [placeholder]="'nx.tsl.dl.titlePh' | translate" /></label>
                <label><span class="field-label">{{ 'nx.tsl.col.orderStatus' | translate }}</span>
                  <select class="field" name="dostatus" [(ngModel)]="s.newDeal.orderStatus">@for (o of orderStatuses; track o) { <option [value]="o">{{ s.en('orderStatus', o) }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.orderNumber' | translate }}</span><input class="field num" name="dordernum" [(ngModel)]="s.newDeal.orderNumber" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.dealNumber' | translate }}</span><input class="field num" name="ddealnum" [(ngModel)]="s.newDeal.dealNumber" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.orderDate' | translate }}</span><input class="field" type="date" name="dorderdate" [(ngModel)]="s.newDeal.orderDate" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.requestedDelivery' | translate }}</span><input class="field" type="date" name="dreqdate" [(ngModel)]="s.newDeal.requestedDeliveryDate" /></label>
              </fieldset>

              <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.dl.customer' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.account' | translate }}</span><input class="field" name="dacc" [(ngModel)]="s.newDeal.customerAccount" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.contact' | translate }}</span><input class="field" name="dcontact" [(ngModel)]="s.newDeal.contactPerson" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.contactEmail' | translate }}</span><input class="field" type="email" name="dcemail" [(ngModel)]="s.newDeal.contactEmail" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.contactPhone' | translate }}</span><input class="field" name="dcphone" [(ngModel)]="s.newDeal.contactPhone" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.billing' | translate }}</span><textarea class="field h-auto py-2.5" rows="2" name="dbilling" [(ngModel)]="s.newDeal.billingAddress"></textarea></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.delivery' | translate }}</span><textarea class="field h-auto py-2.5" rows="2" name="ddelivery" [(ngModel)]="s.newDeal.deliveryAddress"></textarea></label>
              </fieldset>

              <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.dl.ownership' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.salesPerson' | translate }}</span>
                  <select class="field" name="dsales" [(ngModel)]="s.newDeal.salesPersonUserId"><option value="">{{ 'nx.p.unassigned' | translate }}</option>@for (u of s.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.region' | translate }}</span><input class="field" name="dregion" [(ngModel)]="s.newDeal.salesRegion" /></label>
              </fieldset>

              <fieldset class="grid grid-cols-2 gap-3 min-[560px]:grid-cols-4"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.dl.commercial' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.currency' | translate }}</span>
                  <select class="field" name="dcurrency" [(ngModel)]="s.newDeal.currency"><option value="MAD">MAD</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.amount' | translate }}</span><input class="field num" type="number" name="damount" [(ngModel)]="s.newDeal.amount" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.discount' | translate }}</span><input class="field num" type="number" name="ddiscount" [(ngModel)]="s.newDeal.discount" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.terms' | translate }}</span><input class="field" name="dterms" [(ngModel)]="s.newDeal.paymentTerms" [placeholder]="'nx.tsl.dl.termsPh' | translate" /></label>
              </fieldset>
            </div>

            <div class="grid content-start gap-4">
              <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.dl.vendor' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.vendorAccount' | translate }}</span><input class="field" name="dvacc" [(ngModel)]="s.newDeal.vendorAccount" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.poRef' | translate }}</span><input class="field num" name="dporef" [(ngModel)]="s.newDeal.purchaseOrderRef" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.warehouse' | translate }}</span><input class="field" name="dwarehouse" [(ngModel)]="s.newDeal.warehouseAddress" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.transport' | translate }}</span><input class="field" name="dtransport" [(ngModel)]="s.newDeal.transportationService" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.vendorDate' | translate }}</span><input class="field" type="date" name="dvdate" [(ngModel)]="s.newDeal.expectedDeliveryDateVendor" /></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.customerDate' | translate }}</span><input class="field" type="date" name="dcdate" [(ngModel)]="s.newDeal.deliveryDate" /></label>
              </fieldset>

              <fieldset class="grid gap-3"><legend class="field-label font-semibold text-black">{{ 'nx.tsl.dl.logs' | translate }}</legend>
                <label><span class="field-label">{{ 'nx.tsl.dl.emailLogs' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="demails" [(ngModel)]="s.newDeal.emailExchange" [placeholder]="'sales.pasteSignedEmail' | translate"></textarea></label>
                <label><span class="field-label">{{ 'nx.tsl.dl.comments' | translate }}</span><textarea class="field h-auto py-2.5" rows="2" name="dcomments" [(ngModel)]="s.newDeal.comments" [placeholder]="'nx.tsl.dl.commentsPh' | translate"></textarea></label>
              </fieldset>
            </div>
          </div>

          <fieldset class="grid gap-2 border-t border-line pt-3"><legend class="field-label font-semibold text-black">{{ 'nx.tsl.lineItems' | translate }}</legend>
            <div class="hscroll">
              <table class="ptable min-w-[760px]">
                <thead><tr><th class="w-10">#</th><th>{{ 'nx.tsl.dl.itemDescription' | translate }}</th><th class="t-num w-28">{{ 'nx.tsl.qty' | translate }}</th><th class="t-num w-36">{{ 'nx.tsl.unitPrice' | translate }}</th><th class="w-52">{{ 'nx.tsl.po.col.vendor' | translate }}</th><th class="w-10"></th></tr></thead>
                <tbody>
                  @for (line of s.newDeal.lines; track $index) {
                    <tr>
                      <td class="t-muted num">{{ $index + 1 }}</td>
                      <td><input class="field" [name]="'dld' + $index" [(ngModel)]="line.description" [placeholder]="'nx.tsl.dl.itemDescription' | translate" [attr.aria-label]="'nx.tsl.dl.itemDescription' | translate" /></td>
                      <td><input class="field num text-end" type="number" [name]="'dlq' + $index" [(ngModel)]="line.qty" (change)="s.recalcDealLine(line)" [attr.aria-label]="'nx.tsl.qty' | translate" /></td>
                      <td><input class="field num text-end" type="number" [name]="'dlp' + $index" [(ngModel)]="line.unitPrice" (change)="s.recalcDealLine(line)" [attr.aria-label]="'nx.tsl.unitPrice' | translate" /></td>
                      <td><select class="field" [name]="'dlv' + $index" [(ngModel)]="line.vendor" [attr.aria-label]="'nx.tsl.po.col.vendor' | translate"><option value="">{{ 'nx.tsl.dl.selectVendor' | translate }}</option>@for (v of s.vendors(); track v.id) { <option [value]="v.name">{{ v.name }}</option> }</select></td>
                      <td><button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.removeDealLine($index)" [attr.aria-label]="'nx.tsl.removeLine' | translate" [title]="'nx.tsl.removeLine' | translate"><app-icon name="delete" [size]="16" /></button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div><button type="button" class="btn btn-white btn-sm" (click)="s.addDealLineItem()"><app-icon name="add_circle" [size]="16" /> {{ 'nx.tsl.addLine' | translate }}</button></div>
          </fieldset>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p class="text-[13px] text-secondary">{{ 'nx.tsl.dl.calculated' | translate }}: <strong class="num text-black">{{ s.formatCurrency(s.newDeal.amount - (s.newDeal.amount * (s.newDeal.discount / 100))) }}</strong></p>
            <div class="flex flex-wrap gap-1">
              <button type="button" class="btn btn-white" (click)="s.dealModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
              <button type="button" class="btn btn-white" (click)="s.saveDeal(true)"><app-icon name="assignment" [size]="18" /> {{ 'nx.tsl.saveAssign' | translate }}</button>
              <button type="submit" class="btn btn-black">{{ 'sales.saveDeal' | translate }}</button>
            </div>
          </div>
        </form>
      }
    </app-dialog>
  `,
})
export class SalesDealDialogComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
  readonly orderStatuses = ['Draft', 'Confirmed', 'Processing', 'Delivered'];
}
