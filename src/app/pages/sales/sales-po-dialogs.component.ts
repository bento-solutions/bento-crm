import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DrawerComponent } from '../../kit/drawer.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import type { SalesComponent } from '../sales.component';

/** Purchase-order drawer and dialogs of /sales: create (from a deal), book the supplier's bill, log the delivery date. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-po-dialogs',
  imports: [FormsModule, TranslatePipe, DrawerComponent, DialogComponent, IconComponent],
  template: `
    <!-- Purchase order details -->
    <app-drawer [open]="!!s.selectedPO()" [title]="s.poTitle(s.selectedPO() || { id: '' })" [closeLabel]="'nx.common.close' | translate" (closed)="s.closePODrawer()">
      @if (s.selectedPO(); as po) {
        <ng-container head><div class="flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-1"><h2 class="card-title truncate">{{ s.poTitle(po) }}</h2><p class="card-desc truncate">{{ 'nx.tsl.po.col.vendor' | translate }}: {{ s.getPartnerName(po.vendorId) }} · {{ 'nx.col.deal' | translate }}: {{ s.getDealTitle(po.dealId) }}</p></div>
          <span class="chip" [class]="s.poTone(po.status)">{{ s.en('poStatus', po.status) }}</span>
        </div></ng-container>
      }
      @if (s.selectedPO(); as po) {
        <div class="grid gap-3">
          <dl class="card-white grid gap-4 p-4 text-[12px] min-[640px]:grid-cols-2">
            <div><dt class="field-label">{{ 'nx.tsl.po.reference' | translate }}</dt><dd class="num text-[14px] font-semibold">{{ s.poRef(po) }}</dd></div>
            <div><dt class="field-label">{{ 'nx.tsl.po.col.delivery' | translate }}</dt><dd class="num">{{ po.deliveryDate || ('nx.tsl.po.pending' | translate) }}</dd></div>
            <div><dt class="field-label">{{ 'nx.tsl.po.sentViaLabel' | translate }}</dt><dd>{{ po.sentVia || ('nx.p.na' | translate) }}</dd></div>
            <div><dt class="field-label">{{ 'nx.tsl.totalAmount' | translate }}</dt><dd class="num font-semibold">{{ s.formatCurrency(po.amount) }}</dd></div>
          </dl>

          <section class="card-white p-4">
            <h3 class="field-label">{{ 'nx.tsl.po.lines' | translate }}</h3>
            <div class="hscroll">
              <table class="ptable">
                <thead><tr><th>{{ 'nx.tsl.po.item' | translate }}</th><th class="t-num">{{ 'nx.tsl.qty' | translate }}</th><th class="t-num">{{ 'nx.tsl.po.unitCost' | translate }}</th><th class="t-num">{{ 'nx.tsl.po.lineTotal' | translate }}</th></tr></thead>
                <tbody>
                  @for (line of po.lines; track $index) {
                    <tr><td>{{ line.product }}{{ line.description ? ' - ' + line.description : '' }}</td><td class="t-num num">{{ line.qty }}</td><td class="t-num num">{{ s.formatCurrency(line.cost) }}</td><td class="t-num num">{{ s.formatCurrency(line.qty * line.cost) }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
          <p class="text-[12px] text-secondary">{{ s.created(po) }}</p>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="num text-[12px] text-secondary">{{ 'nx.tsl.po.itemCount' | translate: { n: po.lines.length } }}</span>
            <div class="flex flex-wrap gap-1">
              @if (s.canCreateTask()) {
                <button type="button" class="btn btn-white btn-sm" (click)="s.openAssignTaskModal('po', po.id, s.poTitle(po)); s.closePODrawer()"><app-icon name="assignment" [size]="16" /> {{ 'nx.tsl.task.title' | translate }}</button>
              }
              @if (s.canBill(po)) {
                <button type="button" class="btn btn-black btn-sm" (click)="s.openBill(po); s.closePODrawer()">{{ 'bills.createBill' | translate }}</button>
              }
              @if (po.status === 'Sent' && s.canWritePO()) {
                <button type="button" class="btn btn-white btn-sm" (click)="s.openSetDeliveryDatePOModal(po); s.closePODrawer()">{{ 'nx.tsl.po.setDate' | translate }}</button>
                <button type="button" class="btn btn-black btn-sm" (click)="s.purchaseOrdersService.updateStatus(po.id, 'Delivered'); s.closePODrawer()">{{ 'sales.receivedGoods' | translate }}</button>
              }
              @if (s.currentUserPermissions().canDeleteRecords) {
                <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="s.deletePurchaseOrder(po)" [attr.aria-label]="'nx.tsl.po.delete' | translate" [title]="'nx.tsl.po.delete' | translate"><app-icon name="delete" [size]="16" /></button>
              }
              <button type="button" class="btn btn-white btn-sm" (click)="s.closePODrawer()">{{ 'nx.common.close' | translate }}</button>
            </div>
          </div>
        </div>
      }
    </app-drawer>

    <!-- Create purchase order (from a deal) -->
    <app-dialog [open]="s.poModalOpen()" [title]="'nx.tsl.pn.title' | translate" [subtitle]="'nx.tsl.pn.linked' | translate: { deal: s.selectedDealForPO()?.title || '' }" [width]="760" [closeLabel]="'nx.common.close' | translate" (closed)="s.poModalOpen.set(false)">
      @if (s.poModalOpen()) {
        <div class="card grid max-h-[72dvh] gap-3 overflow-y-auto p-4">
          <div>
            <div class="mb-1 flex items-center justify-between gap-2">
              <span class="field-label mb-0" id="po-vendor-label">{{ 'nx.tsl.po.col.vendor' | translate }}</span>
              <button type="button" class="btn btn-white btn-sm" (click)="s.showNewVendorForm.set(!s.showNewVendorForm())">{{ (s.showNewVendorForm() ? 'nx.tsl.pn.selectExisting' : 'nx.tsl.pn.newVendor') | translate }}</button>
            </div>
            @if (s.showNewVendorForm()) {
              <div class="tile grid gap-2 p-3">
                <input class="field" name="vname" [(ngModel)]="s.newVendorData.name" [placeholder]="'nx.tsl.pn.vendorName' | translate" [attr.aria-label]="'nx.tsl.pn.vendorName' | translate" />
                <input class="field" name="vemail" [(ngModel)]="s.newVendorData.email" [placeholder]="'nx.tsl.pn.vendorEmail' | translate" [attr.aria-label]="'nx.tsl.pn.vendorEmail' | translate" />
                <input class="field" name="vphone" [(ngModel)]="s.newVendorData.phone" [placeholder]="'nx.tsl.pn.vendorPhone' | translate" [attr.aria-label]="'nx.tsl.pn.vendorPhone' | translate" />
                <select class="field" name="vcity" [(ngModel)]="s.newVendorData.city" [attr.aria-label]="'nx.col.city' | translate">@for (c of cities; track c) { <option [value]="c">{{ c }}</option> }</select>
              </div>
            } @else {
              <select class="field" name="vendor" aria-labelledby="po-vendor-label" [ngModel]="s.selectedVendorId()" (ngModelChange)="s.selectedVendorId.set($event)">@for (vendor of s.vendors(); track vendor.id) { <option [value]="vendor.id">{{ vendor.name }}</option> }</select>
            }
          </div>

          <fieldset class="grid gap-2 border-t border-line pt-3"><legend class="field-label font-semibold text-black">{{ 'nx.tsl.pn.lines' | translate }}</legend>
            @for (line of s.poLines(); track $index; let i = $index) {
              <div class="tile grid gap-2.5 p-3.5">
                <div class="flex items-center justify-between"><span class="num text-[12px] font-semibold text-secondary">{{ 'nx.tsl.pn.line' | translate: { n: i + 1 } }}</span>
                  @if (s.poLines().length > 1) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.removePoLine(i)" [attr.aria-label]="'nx.tsl.removeLine' | translate" [title]="'nx.tsl.removeLine' | translate"><app-icon name="delete" [size]="16" /></button> }</div>
                <div class="grid gap-3 min-[768px]:grid-cols-12">
                  <label class="min-[768px]:col-span-4"><span class="field-label">{{ 'nx.tsl.pn.item' | translate }}</span><input class="field" [name]="'pli' + i" [(ngModel)]="line.item" [placeholder]="'nx.tsl.pn.itemPh' | translate" /></label>
                  <label class="min-[768px]:col-span-8"><span class="field-label">{{ 'nx.tsl.pn.description' | translate }}</span><input class="field" [name]="'pld' + i" [(ngModel)]="line.description" [placeholder]="'nx.tsl.pn.descriptionPh' | translate" /></label>
                  <label class="min-[768px]:col-span-3"><span class="field-label">{{ 'nx.tsl.qty' | translate }}</span><input class="field num text-center font-semibold" type="number" min="1" [name]="'plq' + i" [(ngModel)]="line.qty" /></label>
                  <label class="min-[768px]:col-span-5"><span class="field-label">{{ 'nx.tsl.unitPrice' | translate }} (MAD)</span><input class="field num text-end" type="number" [name]="'plu' + i" [(ngModel)]="line.unitPrice" /></label>
                  <label class="min-[768px]:col-span-4"><span class="field-label">{{ 'nx.tsl.pn.type' | translate }}</span>
                    <select class="field" [name]="'plt' + i" [(ngModel)]="line.type">@for (t of itemTypes; track t) { <option [value]="t">{{ s.en('itemType', t) }}</option> }</select></label>
                </div>
              </div>
            }
            <button type="button" class="btn btn-white btn-sm w-full" (click)="s.addPoLineItem()"><app-icon name="add_circle" [size]="16" /> {{ 'nx.tsl.pn.addLine' | translate }}</button>
          </fieldset>

          <label><span class="field-label">{{ 'nx.tsl.pn.deliveryDate' | translate }}</span><input class="field" type="date" name="podate" [(ngModel)]="s.newPoDeliveryDate" /></label>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p class="text-[13px] font-semibold text-secondary">{{ 'nx.tsl.pn.total' | translate }}: <span class="num text-black">{{ s.formatCurrency(s.getPoTotal()) }}</span></p>
            <div class="flex flex-wrap gap-1">
              <button type="button" class="btn btn-white" (click)="s.poModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
              <button type="button" class="btn btn-white" (click)="s.saveDraftPO()">{{ 'sales.createDraft' | translate }}</button>
              <button type="button" class="btn btn-black" (click)="s.savePurchaseOrder()">{{ 'nx.tsl.pn.send' | translate }}</button>
            </div>
          </div>
        </div>
      }
    </app-dialog>

    <!-- Supplier bill from a purchase order -->
    <app-dialog [open]="!!s.billingPO()" [title]="'bills.createTitle' | translate" [width]="460" [closeLabel]="'inbox.cancel' | translate" (closed)="s.billingPO.set(null)">
      @if (s.billingPO(); as po) {
        <div class="card grid gap-3 p-4">
          <p class="text-[13px] text-secondary">{{ 'bills.createHint' | translate: { po: s.poRef(po), amount: s.formatCurrency(po.amount) } }}</p>
          <label><span class="field-label">{{ 'bills.supplierNumber' | translate }}</span>
            <input class="field" maxlength="100" [placeholder]="'bills.supplierNumberPlaceholder' | translate" [value]="s.billForm().supplierInvoiceNumber" (input)="s.patchBill({ supplierInvoiceNumber: $any($event.target).value })" /></label>
          <div class="grid grid-cols-2 gap-3">
            <label><span class="field-label">{{ 'bills.invoiceDate' | translate }}</span><input class="field" type="date" [value]="s.billForm().invoiceDate" (input)="s.patchBill({ invoiceDate: $any($event.target).value })" /></label>
            <label><span class="field-label">{{ 'bills.terms' | translate }}</span><input class="field num" type="number" min="0" max="365" [value]="s.billForm().paymentTermsDays" (input)="s.patchBill({ paymentTermsDays: +$any($event.target).value || 0 })" /></label>
          </div>
          <div class="flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="s.billingPO.set(null)">{{ 'inbox.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="s.billBusy()" (click)="s.createBill(po)">{{ 'bills.createBill' | translate }}</button>
          </div>
        </div>
      }
    </app-dialog>

    <!-- Vendor's expected delivery date -->
    <app-dialog [open]="s.setDeliveryDateModalOpen()" [title]="'nx.tsl.pd.title' | translate" [width]="420" [closeLabel]="'nx.common.close' | translate" (closed)="s.setDeliveryDateModalOpen.set(false)">
      @if (s.setDeliveryDateModalOpen()) {
        <form class="card grid gap-3 p-4" (ngSubmit)="s.saveDeliveryDate()">
          <label><span class="field-label">{{ 'nx.tsl.pd.date' | translate }}</span><input class="field" type="date" name="logged" [(ngModel)]="s.loggedDeliveryDate" /></label>
          <div class="flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="s.setDeliveryDateModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="submit" class="btn btn-black">{{ 'nx.common.save' | translate }}</button>
          </div>
        </form>
      }
    </app-dialog>
  `,
})
export class SalesPoDialogsComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
  readonly cities = ['Casablanca', 'Rabat', 'Marrakech'];
  readonly itemTypes = ['software', 'hardware', 'service'];
}
