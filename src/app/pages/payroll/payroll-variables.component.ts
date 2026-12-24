import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, forkJoin, of } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CalcRun, CommissionRate, ImportResult, PayElement, PayrollApi, PayrollVariable } from '../../services/domains/payroll.service';
import { errorDetail } from '../ledger/ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { VariableRow, toPercent, toVariable } from './payroll-core';



let nextUid = 0;

/**
 * The month's variables of a draft month: amounts (cash allowance, bonuses), quantities × rate (meal allowance),
 * product commissions (quantity sold, unit price, days for a daily threshold), and HR's own elements. Typed here or
 * imported from a spreadsheet; saving recalculates the month. Locked once the month is validated.
 */
@Component({
  selector: 'app-payroll-variables',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.pc.variables' | translate" [width]="1000" [closeLabel]="'bank.cancel' | translate" (closed)="closed.emit()">
      <div class="card grid gap-2 p-4">
        <p class="text-[13px] text-secondary">{{ 'nx.pc.variablesHint' | translate }}</p>
        @for (r of rows(); track r.uid) {
          <div class="grid grid-cols-2 items-center gap-2 min-[900px]:grid-cols-[1.3fr_1.5fr_1.2fr_6rem_6rem_6rem_auto]">
            <select class="field" [name]="'v-emp-' + r.uid" [attr.aria-label]="'nx.pr.col.name' | translate" [(ngModel)]="r.employeeId">
              <option [ngValue]="null">—</option>
              @for (p of run().payslips; track p.employeeId) { <option [ngValue]="p.employeeId">{{ p.employeeName }}</option> }
            </select>
            <select class="field" [name]="'v-what-' + r.uid" [attr.aria-label]="'nx.pc.element' | translate" [(ngModel)]="r.what">
              <option [ngValue]="null">—</option>
              <optgroup [label]="'nx.pc.elementsGroup' | translate">
                @for (e of elements(); track e.id) { <option [ngValue]="'e:' + e.id">{{ e.label }}</option> }
              </optgroup>
              @if (products().length) {
                <optgroup [label]="'nx.pc.commissionsGroup' | translate">
                  @for (c of products(); track c.productId) { <option [ngValue]="'p:' + c.productId">{{ c.sku }} — {{ c.name }}</option> }
                </optgroup>
              }
            </select>
            <input class="field" [name]="'v-label-' + r.uid" maxlength="120" [placeholder]="'nx.pe.itemLabel' | translate" [attr.aria-label]="'nx.pe.itemLabel' | translate" [(ngModel)]="r.label" />
            @switch (modeOf(r)) {
              @case ('AMOUNT') {
                <input type="number" min="0" step="0.01" class="field num" [name]="'v-am-' + r.uid" [placeholder]="'nx.pe.amount' | translate" [attr.aria-label]="'nx.pe.amount' | translate" [(ngModel)]="r.amount" />
                <span></span><span></span>
              }
              @case ('PERCENT_OF_BASE') {
                <input type="number" min="0" step="any" class="field num" [name]="'v-pc-' + r.uid" [placeholder]="'nx.pc.valuePct' | translate" [attr.aria-label]="'nx.pc.valuePct' | translate" [(ngModel)]="r.rate" />
                <span></span><span></span>
              }
              @case ('QTY_X_RATE') {
                <input type="number" min="0" step="any" class="field num" [name]="'v-q-' + r.uid" [placeholder]="'nx.pe.quantity' | translate" [attr.aria-label]="'nx.pe.quantity' | translate" [(ngModel)]="r.quantity" />
                <input type="number" min="0" step="any" class="field num" [name]="'v-r-' + r.uid" [placeholder]="'nx.pc.ratePerUnit' | translate" [attr.aria-label]="'nx.pc.ratePerUnit' | translate" [(ngModel)]="r.rate" />
                <span></span>
              }
              @case ('PRODUCT') {
                <input type="number" min="0" step="any" class="field num" [name]="'v-pq-' + r.uid" [placeholder]="'nx.pc.qtySold' | translate" [attr.aria-label]="'nx.pc.qtySold' | translate" [(ngModel)]="r.quantity" />
                <input type="number" min="0" step="0.01" class="field num" [name]="'v-pp-' + r.uid" [placeholder]="'nx.pc.unitPrice' | translate" [attr.aria-label]="'nx.pc.unitPrice' | translate" [(ngModel)]="r.unitPrice" />
                <input type="number" min="0" step="any" class="field num" [name]="'v-pd-' + r.uid" [placeholder]="'nx.pe.days' | translate" [attr.aria-label]="'nx.pe.days' | translate" [(ngModel)]="r.days" />
              }
              @default { <span></span><span></span><span></span> }
            }
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="remove(r)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
          </div>
        }
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn btn-white btn-sm" (click)="add()"><app-icon name="add" [size]="16" />{{ 'nx.pe.addItem' | translate }}</button>
          <label class="btn btn-white btn-sm cursor-pointer"><app-icon name="upload_file" [size]="16" />{{ 'nx.pc.import' | translate }}
            <input type="file" class="sr-only" accept=".xlsx,.xls,.csv" (change)="importFile($event)" [disabled]="busy()" /></label>
          <span class="text-[12px] text-secondary">{{ 'nx.pc.importHint' | translate }}</span>
        </div>
        @if (importErrors().length) {
          <div class="tile grid gap-1 px-3 py-2 text-[12px]" role="alert">
            <div class="font-medium">{{ 'nx.pc.importRefused' | translate }}</div>
            @for (e of importErrors(); track e.row) { <div>{{ 'nx.pc.importRow' | translate: { row: e.row } }} : {{ e.message }}</div> }
          </div>
        }
      </div>
      <div class="mt-4 flex justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'bank.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || !valid()" (click)="save()">{{ 'nx.pe.saveItems' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class PayrollVariablesComponent implements OnInit {
  private api = inject(PayrollApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  readonly run = input.required<CalcRun>();
  readonly closed = output<void>();
  readonly saved = output<CalcRun>();
  /** Recalculated by an import: the dialog stays open. */
  readonly updated = output<CalcRun>();

  rows = signal<VariableRow[]>([]);
  elements = signal<PayElement[]>([]);
  products = signal<CommissionRate[]>([]);
  busy = signal(false);
  importErrors = signal<ImportResult['errors']>([]);

  ngOnInit(): void {
    // The elements first: a percentage is shown in % only once its element is known.
    forkJoin({ els: this.api.elements(), rates: this.api.commissionRates().pipe(catchError(() => of([] as CommissionRate[]))) }).subscribe({
      next: ({ els, rates }) => {
        this.elements.set((els ?? []).filter(e => e.active && e.code !== 'COMMISSION'));
        this.products.set((rates ?? []).filter(c => c.active));
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  private reload(): void {
    this.api.variables(this.run().id).subscribe({
      next: l => {
        this.rows.set((l ?? []).map(v => ({
          uid: nextUid++, employeeId: v.employeeId, what: v.productId ? 'p:' + v.productId : 'e:' + v.elementId, label: v.label ?? '',
          quantity: v.quantity ?? null, amount: v.amount ?? null, days: v.days ?? null, unitPrice: v.unitPrice ?? null,
          rate: v.rate == null ? null : this.elements().find(e => e.id === v.elementId)?.inputMode === 'PERCENT_OF_BASE' ? toPercent(v.rate) : v.rate,
        })));
        if (!this.rows().length) this.add();
      },
      error: e => this.fail(e),
    });
  }

  modeOf(r: VariableRow): string | null {
    if (!r.what) return null;
    if (r.what.startsWith('p:')) return 'PRODUCT';
    return this.elements().find(e => e.id === r.what!.slice(2))?.inputMode ?? null;
  }

  add(): void { this.rows.update(l => [...l, { uid: nextUid++, employeeId: null, what: null, label: '', quantity: null, rate: null, amount: null, days: null, unitPrice: null }]); }
  remove(r: VariableRow): void { this.rows.update(l => l.filter(x => x.uid !== r.uid)); }

  valid(): boolean {
    return this.rows().every(r => (!r.employeeId && !r.what) || toVariable(r, this.elements()) !== null);
  }

  save(): void {
    const body = this.rows().map(r => toVariable(r, this.elements())).filter((v): v is PayrollVariable => v !== null);
    this.busy.set(true);
    this.api.saveVariables(this.run().id, body).subscribe({
      next: r => { this.busy.set(false); this.saved.emit(r); this.toast.show(this.i18n.t('nx.pe.recalculated'), { type: 'success' }); },
      error: e => this.fail(e),
    });
  }

  importFile(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.busy.set(true);
    this.importErrors.set([]);
    this.api.importVariables(this.run().id, file).subscribe({
      next: res => {
        this.busy.set(false);
        if (res.errors.length) { this.importErrors.set(res.errors); return; }
        this.toast.show(this.i18n.t('nx.pc.imported', { n: res.added }), { type: 'success' });
        this.reload();
        this.api.calc(this.run().id).subscribe({ next: r => this.updated.emit(r), error: () => undefined });
      },
      error: e => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}
