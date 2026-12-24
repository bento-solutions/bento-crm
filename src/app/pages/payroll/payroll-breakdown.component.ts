import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Breakdown, BreakdownFilter, PayGroup, PayrollApi, filterBreakdown } from '../../services/domains/payroll.service';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';

/**
 * The month's breakdown: one row per employee × element (× their cost center) with the base, the rates, the employee
 * and employer shares and the accounts the entry uses. Filter by employee, element, cost center or group; the
 * entry opens from here, and this opens from the entry.
 */
@Component({
  selector: 'app-payroll-breakdown',
  imports: [FormsModule, RouterLink, TranslatePipe, DialogComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.pc.breakdownTitle' | translate: { period: period() }" [width]="1180" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      @if (data(); as b) {
        <div class="card grid gap-3 p-4">
          <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-[1fr_1fr_1fr_1fr_auto]">
            <label><span class="field-label">{{ 'nx.pr.col.name' | translate }}</span>
              <select class="field" name="bf-emp" [(ngModel)]="filter.employeeId" (ngModelChange)="refilter()">
                <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
                @for (o of employees(); track o.id) { <option [ngValue]="o.id">{{ o.name }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.pc.element' | translate }}</span>
              <select class="field" name="bf-el" [(ngModel)]="filter.elementCode" (ngModelChange)="refilter()">
                <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
                @for (o of elementOptions(); track o.code) { <option [ngValue]="o.code">{{ o.label }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.pc.costCenter' | translate }}</span>
              <select class="field" name="bf-cc" [(ngModel)]="filter.costCenterId" (ngModelChange)="refilter()">
                <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
                @for (o of centers(); track o.id) { <option [ngValue]="o.id">{{ o.code }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.pc.group' | translate }}</span>
              <select class="field" name="bf-g" [(ngModel)]="filter.group" (ngModelChange)="refilter()">
                <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
                @for (g of allGroups; track g) { <option [ngValue]="g">{{ ('nx.pc.g.' + g) | translate }}</option> }</select></label>
            @if (b.entryId) {
              <a class="self-end text-[13px] font-medium underline" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: b.entryId }" (click)="closed.emit()">{{ 'ledger.payroll.viewEntry' | translate }}</a>
            }
          </div>
          <div class="grid grid-cols-3 gap-2">
            <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.pc.totPay' | translate }}</div><div class="num font-semibold">{{ money(view().pay) }}</div></div>
            <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.pc.totDeducted' | translate }}</div><div class="num font-semibold">{{ money(view().deducted) }}</div></div>
            <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.pc.totEmployer' | translate }}</div><div class="num font-semibold">{{ money(view().employer) }}</div></div>
          </div>
          <div class="hscroll max-h-[60vh] overflow-y-auto">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.pc.element' | translate }}</th>
                <th class="hidden min-[900px]:table-cell">{{ 'nx.pc.costCenter' | translate }}</th>
                <th class="text-end">{{ 'nx.pe.base' | translate }}</th><th class="text-end">{{ 'nx.pc.empRate' | translate }}</th>
                <th class="text-end">{{ 'nx.pc.empShare' | translate }}</th><th class="text-end">{{ 'nx.pc.erRate' | translate }}</th>
                <th class="text-end">{{ 'nx.pc.erShare' | translate }}</th><th class="hidden min-[900px]:table-cell">{{ 'nx.pc.accounts' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (r of view().rows; track $index) {
                  <tr>
                    <td class="whitespace-nowrap text-[13px]">{{ r.employeeName }}</td>
                    <td><div class="text-[13px]">{{ r.label }}</div><div class="text-[11px] text-secondary">{{ ('nx.pc.g.' + r.group) | translate }}</div></td>
                    <td class="num hidden text-[12px] min-[900px]:table-cell">{{ r.costCenterCode || '—' }}</td>
                    <td class="t-num whitespace-nowrap">{{ r.base != null ? money(r.base) : '' }}</td>
                    <td class="t-num whitespace-nowrap">{{ r.employeeRate != null ? pct(r.employeeRate) : (r.quantity != null ? r.quantity : '') }}</td>
                    <td class="t-num whitespace-nowrap">@if (r.employeeAmount || r.group !== 'CONTRIBUTION') { {{ (r.group === 'CONTRIBUTION' || r.group === 'DEDUCT_FROM_NET') && r.employeeAmount ? '− ' : '' }}{{ money(r.employeeAmount) }} }</td>
                    <td class="t-num whitespace-nowrap">{{ r.employerRate != null ? pct(r.employerRate) : '' }}</td>
                    <td class="t-num whitespace-nowrap">{{ r.employerAmount ? money(r.employerAmount) : '' }}</td>
                    <td class="num hidden whitespace-nowrap text-[12px] text-secondary min-[900px]:table-cell">{{ accounts(r) }}</td>
                  </tr>
                } @empty { <tr><td colspan="9" class="py-4 text-[13px] text-secondary">{{ 'nx.pc.noRows' | translate }}</td></tr> }
              </tbody>
            </table>
          </div>
        </div>
      } @else {
        <p class="p-4 text-[13px] text-secondary">{{ 'nx.common.loading' | translate }}</p>
      }
    </app-dialog>
  `,
})
export class PayrollBreakdownComponent implements OnInit {
  private api = inject(PayrollApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  readonly runId = input.required<string>();
  readonly period = input<string>('');
  readonly closed = output<void>();

  protected readonly allGroups: PayGroup[] = ['GROSS', 'ADD_TO_NET', 'CONTRIBUTION', 'DEDUCT_FROM_NET'];
  data = signal<Breakdown | null>(null);
  filter: BreakdownFilter = { employeeId: null, elementCode: null, costCenterId: null, group: null };
  private tick = signal(0);

  view = computed(() => { this.tick(); return filterBreakdown(this.data()?.rows ?? [], this.filter); });
  employees = computed(() => unique((this.data()?.rows ?? []).map(r => ({ id: r.employeeId, name: r.employeeName })), x => x.id));
  elementOptions = computed(() => unique((this.data()?.rows ?? []).map(r => ({ code: r.elementCode, label: r.label })), x => x.code));
  centers = computed(() => unique((this.data()?.rows ?? []).filter(r => r.costCenterId).map(r => ({ id: r.costCenterId!, code: r.costCenterCode || '—' })), x => x.id));

  ngOnInit(): void {
    this.api.breakdown(this.runId()).subscribe({
      next: b => this.data.set(b),
      error: e => this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }),
    });
  }

  refilter(): void { this.tick.update(n => n + 1); }

  accounts(r: { debitAccount?: string | null; creditAccount?: string | null; employerCreditAccount?: string | null; group: PayGroup }): string {
    if (r.group === 'GROSS' || r.group === 'ADD_TO_NET') return r.debitAccount ?? '';
    return [r.debitAccount && r.group === 'CONTRIBUTION' ? r.debitAccount : null, r.creditAccount].filter(Boolean).join(' / ');
  }

  pct(r: number): string { return `${(Math.round(Number(r) * 1000000) / 10000).toLocaleString(this.i18n.currentLang())} %`; }
  money(v: number | null | undefined): string { return formatMoney(v); }
}

function unique<T>(list: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter(x => (seen.has(key(x)) ? false : (seen.add(key(x)), true)));
}
