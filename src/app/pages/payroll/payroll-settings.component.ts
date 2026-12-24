import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  AccountMapping, CommissionRate, ELEMENT_GROUPS, ElementAssignment, Employee, INPUT_MODES, InputMode, OverrideAudit, PayElement,
  PayElementRequest, PayGroup, PayrollApi, PayrollParameter, PayrollParameterSheet, ScaleStep,
} from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { toFraction, toPercent } from './payroll-core';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { todayIso } from './time-core';

export type SettingsTab = 'parameters' | 'elements' | 'commissions' | 'accounts' | 'history';
const TABS: SettingsTab[] = ['parameters', 'elements', 'commissions', 'accounts', 'history'];

interface ParamEdit { code: string; unit: string; value: number | null; effectiveFrom: string; reason: string }
interface ScaleEdit { scale: string; rows: ScaleStep[]; effectiveFrom: string; reason: string }
interface ElementEdit extends PayElementRequest { id?: string; system?: boolean; capParameter?: string | null }

/**
 * Payroll → Settings (bento-api V63). Bento's legal parameters stay the default; a user with PAYROLL_SETTINGS_WRITE
 * can set the organization's own value from a date (each change kept: who, when, old and new value), the commission
 * rate of each product and the account of each element. Everyone else reads. Pay elements and who receives them
 * need the payroll write right (PAYROLL_WRITE).
 */
@Component({
  selector: 'app-payroll-settings',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.pc.settings' | translate" [width]="1040" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div class="grid gap-3">
        <div class="flex flex-wrap gap-1" role="tablist">
          @for (t of tabs; track t) {
            <button type="button" role="tab" class="btn btn-sm" [class.btn-black]="tab() === t" [class.btn-white]="tab() !== t"
              [attr.aria-selected]="tab() === t" (click)="pick(t)">{{ ('nx.pc.tab.' + t) | translate }}</button>
          }
        </div>
        @if (!canSettings() && tab() !== 'elements') {
          <p class="tile flex items-center gap-2 px-4 py-2 text-[13px]" role="status"><app-icon name="lock" [size]="16" />{{ 'nx.pc.readOnly' | translate }}</p>
        }

        @switch (tab()) {
          @case ('parameters') {
            @if (sheet(); as s) {
              <div class="card grid gap-3 p-4">
                <div class="flex flex-wrap items-end gap-2">
                  <p class="me-auto text-[13px] text-secondary">{{ 'nx.pc.paramsHint' | translate }}</p>
                  <label class="w-40"><span class="field-label">{{ 'nx.pc.inForceOn' | translate }}</span>
                    <input type="date" class="field num" name="ps-date" [ngModel]="date()" (ngModelChange)="date.set($event); loadSheet()" /></label>
                </div>
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr><th>{{ 'nx.pe.code' | translate }}</th><th class="text-end">{{ 'nx.pe.value' | translate }}</th>
                      <th>{{ 'nx.pe.source' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th></tr></thead>
                    <tbody>
                      @for (x of s.parameters; track x.code) {
                        <tr>
                          <td class="whitespace-nowrap"><div class="num text-[12px]">{{ x.code }}</div>
                            <span class="chip" [class.chip-pos]="x.status === 'CONFIRMED'" [class.chip-neg]="x.status === 'A_VERIFIER'" [class.chip-neutral]="x.status === 'CONVENTION' || x.status === 'ORGANIZATION'">{{ ('nx.pe.ps.' + x.status) | translate }}</span></td>
                          <td class="t-num whitespace-nowrap">{{ paramValue(x.value, x.unit) }}
                            @if (x.status === 'ORGANIZATION') { <div class="text-[11px] text-secondary">{{ 'nx.pc.legal' | translate }} : {{ paramValue(x.legalValue ?? null, x.unit) }}</div> }</td>
                          <td class="text-[12px]">@if (x.sourceUrl) { <a class="underline" [href]="x.sourceUrl" target="_blank" rel="noopener">{{ x.sourceRef }}</a> } @else { {{ x.sourceRef }} }
                            @if (x.override; as o) { <div class="text-secondary">{{ 'nx.pc.changedBy' | translate: { name: o.byName || '—', date: d(o.at), from: d(o.effectiveFrom) } }}@if (o.reason) { — {{ o.reason }} }</div> }
                            @else if (x.notes) { <div class="text-secondary">{{ x.notes }}</div> }</td>
                          <td class="whitespace-nowrap text-end">
                            @if (canSettings()) { <button type="button" class="btn btn-white btn-sm" (click)="editParam(x)">{{ 'nx.pc.change' | translate }}</button> }
                          </td>
                        </tr>
                        @if (paramEdit()?.code === x.code) {
                          <tr><td colspan="4">
                            @if (paramEdit(); as e) {
                              <div class="tile grid gap-2 p-3 min-[768px]:grid-cols-[10rem_10rem_1fr_auto]">
                                <label><span class="field-label">{{ (e.unit === 'RATE' ? 'nx.pc.valuePct' : 'nx.pe.value') | translate }}</span>
                                  <input type="number" step="any" min="0" class="field num" name="pe-val" [(ngModel)]="e.value" /></label>
                                <label><span class="field-label">{{ 'nx.pc.from' | translate }} *</span>
                                  <input type="date" class="field num" name="pe-from" [(ngModel)]="e.effectiveFrom" /></label>
                                <label><span class="field-label">{{ 'nx.pc.reason' | translate }}</span>
                                  <input class="field" name="pe-reason" maxlength="500" [(ngModel)]="e.reason" /></label>
                                <div class="flex items-end gap-1">
                                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !e.effectiveFrom" (click)="saveParam(e, true)">{{ 'nx.pc.backToLegal' | translate }}</button>
                                  <button type="button" class="btn btn-white btn-sm" (click)="paramEdit.set(null)">{{ 'bank.cancel' | translate }}</button>
                                  <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !e.effectiveFrom || e.value === null" (click)="saveParam(e, false)">{{ 'nx.pc.save' | translate }}</button>
                                </div>
                              </div>
                            }
                          </td></tr>
                        }
                      }
                    </tbody>
                  </table>
                </div>
                <h4 class="text-[14px] font-semibold">{{ 'nx.pc.scales' | translate }}</h4>
                @for (g of scaleGroups(); track g.scale) {
                  <div class="tile grid gap-2 px-3 py-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="num me-auto text-[12px] font-medium">{{ g.scale }}
                        <span class="chip ms-1" [class.chip-pos]="g.status === 'CONFIRMED'" [class.chip-neg]="g.status === 'A_VERIFIER'" [class.chip-neutral]="g.status === 'CONVENTION' || g.status === 'ORGANIZATION'">{{ ('nx.pe.ps.' + g.status) | translate }}</span></span>
                      @if (canSettings()) { <button type="button" class="btn btn-white btn-sm" (click)="editScale(g.scale)">{{ 'nx.pc.change' | translate }}</button> }
                    </div>
                    <div class="num text-[12px] text-secondary">@for (r of g.rows; track $index) { <span class="me-3">{{ scaleValue(r.lowerBound, r.upperBound, r.rate) }}</span> }</div>
                    @if (scaleEdit()?.scale === g.scale) {
                      @if (scaleEdit(); as e) {
                        <div class="grid gap-2">
                          @for (r of e.rows; track $index) {
                            <div class="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                              <input type="number" step="any" class="field num" [name]="'sc-lo-' + $index" [attr.aria-label]="'nx.pc.lower' | translate" [placeholder]="'nx.pc.lower' | translate" [(ngModel)]="r.lowerBound" />
                              <input type="number" step="any" class="field num" [name]="'sc-hi-' + $index" [attr.aria-label]="'nx.pc.upper' | translate" [placeholder]="'nx.pc.upper' | translate" [(ngModel)]="r.upperBound" />
                              <input type="number" step="any" class="field num" [name]="'sc-rt-' + $index" [attr.aria-label]="'nx.pc.valuePct' | translate" [placeholder]="'nx.pc.valuePct' | translate" [(ngModel)]="r.rate" />
                              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="e.rows.splice($index, 1)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                            </div>
                          }
                          <div class="grid gap-2 min-[768px]:grid-cols-[auto_10rem_1fr_auto]">
                            <button type="button" class="btn btn-white btn-sm self-end" (click)="e.rows.push({ lowerBound: null, upperBound: null, rate: null })"><app-icon name="add" [size]="16" />{{ 'nx.pc.addRow' | translate }}</button>
                            <label><span class="field-label">{{ 'nx.pc.from' | translate }} *</span><input type="date" class="field num" name="sc-from" [(ngModel)]="e.effectiveFrom" /></label>
                            <label><span class="field-label">{{ 'nx.pc.reason' | translate }}</span><input class="field" name="sc-reason" maxlength="500" [(ngModel)]="e.reason" /></label>
                            <div class="flex items-end gap-1">
                              <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !e.effectiveFrom" (click)="saveScale(e, true)">{{ 'nx.pc.backToLegal' | translate }}</button>
                              <button type="button" class="btn btn-white btn-sm" (click)="scaleEdit.set(null)">{{ 'bank.cancel' | translate }}</button>
                              <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !e.effectiveFrom || !e.rows.length" (click)="saveScale(e, false)">{{ 'nx.pc.save' | translate }}</button>
                            </div>
                          </div>
                        </div>
                      }
                    }
                  </div>
                }
              </div>
            }
          }

          @case ('elements') {
            <div class="card grid gap-3 p-4">
              <div class="flex flex-wrap items-center gap-2">
                <p class="me-auto text-[13px] text-secondary">{{ 'nx.pc.elementsHint' | translate }}</p>
                @if (canWrite()) { <button type="button" class="btn btn-black btn-sm" (click)="newElement()"><app-icon name="add" [size]="16" />{{ 'nx.pc.newElement' | translate }}</button> }
              </div>
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.pc.element' | translate }}</th><th>{{ 'nx.pc.group' | translate }}</th>
                    <th class="hidden min-[768px]:table-cell">{{ 'nx.pc.input' | translate }}</th>
                    <th class="hidden min-[768px]:table-cell">{{ 'nx.pc.subject' | translate }}</th>
                    <th class="hidden text-end min-[640px]:table-cell">{{ 'nx.pc.cap' | translate }}</th>
                    <th class="hidden min-[640px]:table-cell">{{ 'nx.pc.account' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (e of elements(); track e.id) {
                      <tr [class.opacity-60]="!e.active">
                        <td><div class="font-medium">{{ e.label }}</div>
                          <div class="num text-[12px] text-secondary">{{ e.code }}@if (e.recurring) { · {{ 'nx.pc.recurring' | translate }} ({{ e.assignments.length }}) }@if (!e.active) { · {{ 'nx.pc.inactive' | translate }} }</div></td>
                        <td><span class="chip chip-neutral">{{ ('nx.pc.g.' + e.group) | translate }}</span></td>
                        <td class="hidden text-[12px] min-[768px]:table-cell">{{ ('nx.pc.m.' + e.inputMode) | translate }}</td>
                        <td class="hidden text-[12px] min-[768px]:table-cell">{{ subjects(e) }}</td>
                        <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ capOf(e) }}</td>
                        <td class="num hidden text-[12px] min-[640px]:table-cell">{{ e.accountCode || '—' }}</td>
                        <td class="whitespace-nowrap text-end">
                          @if (canWrite()) {
                            <button type="button" class="btn btn-white btn-sm" (click)="editElement(e)">{{ 'nx.pc.change' | translate }}</button>
                            @if (e.recurring && e.active) { <button type="button" class="btn btn-white btn-sm ms-1" (click)="editAssignments(e)">{{ 'nx.pc.assign' | translate }}</button> }
                            @if (!e.system && e.active) { <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="removeElement(e)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (elementEdit(); as e) {
                <div class="tile grid gap-3 p-3" role="group" [attr.aria-label]="'nx.pc.element' | translate">
                  <div class="grid gap-2 min-[768px]:grid-cols-3">
                    <label><span class="field-label">{{ 'nx.pc.code' | translate }} *</span>
                      <input class="field num uppercase" name="el-code" maxlength="40" [disabled]="!!e.id" [(ngModel)]="e.code" /></label>
                    <label class="min-[768px]:col-span-2"><span class="field-label">{{ 'nx.pc.label' | translate }} *</span>
                      <input class="field" name="el-label" maxlength="120" [(ngModel)]="e.label" /></label>
                    <label><span class="field-label">{{ 'nx.pc.group' | translate }}</span>
                      <select class="field" name="el-group" [disabled]="!!e.system" [(ngModel)]="e.group">
                        @for (g of groups; track g) { <option [ngValue]="g">{{ ('nx.pc.g.' + g) | translate }}</option> }</select></label>
                    <label><span class="field-label">{{ 'nx.pc.input' | translate }}</span>
                      <select class="field" name="el-mode" [disabled]="!!e.system" [(ngModel)]="e.inputMode">
                        @for (m of modes; track m) { <option [ngValue]="m">{{ ('nx.pc.m.' + m) | translate }}</option> }</select></label>
                    <label><span class="field-label">{{ (e.inputMode === 'PERCENT_OF_BASE' ? 'nx.pc.defaultPct' : e.inputMode === 'QTY_X_RATE' ? 'nx.pc.defaultRate' : 'nx.pc.defaultAmount') | translate }}</span>
                      <input type="number" step="any" min="0" class="field num" name="el-def" [(ngModel)]="e.defaultValue" /></label>
                    @if (e.group === 'GROSS') {
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-cnss" [disabled]="!!e.system" [(ngModel)]="e.cnssSubject" />{{ 'nx.pc.cnssSubject' | translate }}</label>
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-ir" [disabled]="!!e.system" [(ngModel)]="e.irSubject" />{{ 'nx.pc.irSubject' | translate }}</label>
                    }
                    @if (e.group === 'ADD_TO_NET') {
                      <label><span class="field-label">{{ 'nx.pc.cap' | translate }}</span>
                        @if (e.capParameter) { <span class="block py-2 text-[12px] text-secondary">{{ 'nx.pc.capFromParam' | translate: { code: e.capParameter } }}</span> }
                        @else { <input type="number" step="0.01" min="0" class="field num" name="el-cap" [(ngModel)]="e.exemptCap" /> }</label>
                    }
                    <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-rec" [disabled]="!!e.system" [(ngModel)]="e.recurring" />{{ 'nx.pc.recurringHint' | translate }}</label>
                    @if (e.group !== 'DEDUCT_FROM_NET') {
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-sen" [(ngModel)]="e.inSeniorityBase" />{{ 'nx.pc.inSeniorityBase' | translate }}</label>
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-ot" [(ngModel)]="e.inOvertimeBase" />{{ 'nx.pc.inOvertimeBase' | translate }}</label>
                    }
                    @if (e.group === 'GROSS') {
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-var" [disabled]="!!e.system" [(ngModel)]="e.variablePay" />{{ 'nx.pc.variablePay' | translate }}</label>
                    }
                    @if (e.group === 'DEDUCT_FROM_NET') {
                      <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-loan" [disabled]="!!e.system" [(ngModel)]="e.loanRepayment" />{{ 'nx.pc.loanRepayment' | translate }}</label>
                    }
                    <p class="text-[12px] text-secondary min-[768px]:col-span-3">{{ 'nx.pc.basesHint' | translate }}</p>
                    <label><span class="field-label">{{ 'nx.pc.account' | translate }}</span>
                      <input class="field num" name="el-acc" maxlength="10" inputmode="numeric" [(ngModel)]="e.accountCode" /></label>
                    <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="el-act" [(ngModel)]="e.active" />{{ 'nx.pc.active' | translate }}</label>
                  </div>
                  <div class="flex justify-end gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="elementEdit.set(null)">{{ 'bank.cancel' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !e.label.trim() || (!e.id && !e.code?.trim())" (click)="saveElement(e)">{{ 'nx.pc.save' | translate }}</button>
                  </div>
                </div>
              }
              @if (assignEdit(); as a) {
                <div class="tile grid gap-2 p-3" role="group" [attr.aria-label]="'nx.pc.assign' | translate">
                  <p class="text-[13px] font-medium">{{ 'nx.pc.assignTitle' | translate: { name: a.element.label } }}</p>
                  @for (r of a.rows; track $index) {
                    <div class="grid grid-cols-2 gap-2 min-[768px]:grid-cols-[9rem_1.5fr_8rem_8rem_auto]">
                      <select class="field" [name]="'as-t-' + $index" [attr.aria-label]="'nx.pc.target' | translate" [(ngModel)]="r.targetType">
                        <option value="EMPLOYEE">{{ 'nx.pc.t.EMPLOYEE' | translate }}</option><option value="DEPARTMENT">{{ 'nx.pc.t.DEPARTMENT' | translate }}</option></select>
                      @if (r.targetType === 'EMPLOYEE') {
                        <select class="field" [name]="'as-e-' + $index" [attr.aria-label]="'nx.pr.col.name' | translate" [(ngModel)]="r.employeeId">
                          <option [ngValue]="null">—</option>
                          @for (p of staff(); track p.id) { <option [ngValue]="p.id">{{ p.firstName }} {{ p.lastName }}</option> }</select>
                      } @else {
                        <select class="field" [name]="'as-d-' + $index" [attr.aria-label]="'nx.pc.t.DEPARTMENT' | translate" [(ngModel)]="r.department">
                          <option [ngValue]="null">—</option>
                          @for (dp of departments(); track dp) { <option [ngValue]="dp">{{ dp }}</option> }</select>
                      }
                      <input type="number" step="any" min="0" class="field num" [name]="'as-v-' + $index" [attr.aria-label]="'nx.pe.value' | translate"
                        [placeholder]="(a.element.inputMode === 'PERCENT_OF_BASE' ? 'nx.pc.valuePct' : 'nx.pe.value') | translate" [(ngModel)]="r.value" />
                      @if (a.element.inputMode === 'QTY_X_RATE') {
                        <input type="number" step="any" min="0" class="field num" [name]="'as-q-' + $index" [attr.aria-label]="'nx.pe.quantity' | translate" [placeholder]="'nx.pe.quantity' | translate" [(ngModel)]="r.quantity" />
                      } @else { <span></span> }
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="a.rows.splice($index, 1)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                    </div>
                  }
                  <div class="flex flex-wrap gap-1">
                    <button type="button" class="btn btn-white btn-sm me-auto" (click)="a.rows.push({ targetType: 'EMPLOYEE', employeeId: null, department: null, value: null, quantity: null })"><app-icon name="add" [size]="16" />{{ 'nx.pc.addRow' | translate }}</button>
                    <button type="button" class="btn btn-white btn-sm" (click)="assignEdit.set(null)">{{ 'bank.cancel' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="saveAssignments(a.element, a.rows)">{{ 'nx.pc.save' | translate }}</button>
                  </div>
                </div>
              }
            </div>
          }

          @case ('commissions') {
            <div class="card grid gap-3 p-4">
              <p class="text-[13px] text-secondary">{{ 'nx.pc.commissionsHint' | translate }}</p>
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr><th>{{ 'nx.pc.product' | translate }}</th><th class="text-end">{{ 'nx.pc.unitPrice' | translate }}</th>
                    <th class="text-end">{{ 'nx.pc.ratePct' | translate }}</th><th class="text-end">{{ 'nx.pc.threshold' | translate }}</th></tr></thead>
                  <tbody>
                    @for (c of commissions(); track c.productId) {
                      <tr>
                        <td><div class="font-medium">{{ c.name }}</div><div class="num text-[12px] text-secondary">{{ c.sku }}</div></td>
                        <td class="t-num">{{ money(c.unitPrice) }}</td>
                        <td class="text-end"><input type="number" step="any" min="0" max="100" class="field num ms-auto w-28" [name]="'cr-' + c.productId"
                          [attr.aria-label]="'nx.pc.ratePct' | translate" [disabled]="!canSettings()" [(ngModel)]="pctEdits[c.productId]" /></td>
                        <td class="text-end"><input type="number" step="any" min="0" class="field num ms-auto w-28" [name]="'ct-' + c.productId"
                          [attr.aria-label]="'nx.pc.threshold' | translate" [disabled]="!canSettings()" [(ngModel)]="thresholdEdits[c.productId]" /></td>
                      </tr>
                    } @empty { <tr><td colspan="4" class="py-4 text-[13px] text-secondary">{{ 'nx.pc.noProduct' | translate }}</td></tr> }
                  </tbody>
                </table>
              </div>
              @if (canSettings() && commissions().length) {
                <div class="flex justify-end"><button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="saveCommissions()">{{ 'nx.pc.save' | translate }}</button></div>
              }
            </div>
          }

          @case ('accounts') {
            <div class="card grid gap-3 p-4">
              <p class="text-[13px] text-secondary">{{ 'nx.pc.accountsHint' | translate }}</p>
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr><th>{{ 'nx.pc.element' | translate }}</th><th>{{ 'nx.pc.debit' | translate }}</th><th>{{ 'nx.pc.credit' | translate }}</th></tr></thead>
                  <tbody>
                    @for (m of mapping(); track m.elementCode) {
                      <tr>
                        <td><div class="font-medium">{{ m.label }}</div><div class="num text-[12px] text-secondary">{{ m.elementCode }}@if (!m.isDefault) { · {{ 'nx.pe.ps.ORGANIZATION' | translate }} }</div></td>
                        <td><input class="field num w-28" inputmode="numeric" maxlength="10" [name]="'ad-' + m.elementCode" [attr.aria-label]="'nx.pc.debit' | translate"
                          [disabled]="!canSettings() || m.debitAccount === null || m.debitAccount === undefined" [(ngModel)]="m.debitAccount" /></td>
                        <td><input class="field num w-28" inputmode="numeric" maxlength="10" [name]="'ac-' + m.elementCode" [attr.aria-label]="'nx.pc.credit' | translate"
                          [disabled]="!canSettings() || m.creditAccount === null || m.creditAccount === undefined" [(ngModel)]="m.creditAccount" /></td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (canSettings()) {
                <div class="flex justify-end"><button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="saveAccounts()">{{ 'nx.pc.save' | translate }}</button></div>
              }
            </div>
          }

          @case ('history') {
            <div class="card grid gap-2 p-4">
              <p class="text-[13px] text-secondary">{{ 'nx.pc.historyHint' | translate }}</p>
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr><th>{{ 'nx.pc.when' | translate }}</th><th>{{ 'nx.pe.code' | translate }}</th><th class="text-end">{{ 'nx.pc.old' | translate }}</th>
                    <th class="text-end">{{ 'nx.pc.new' | translate }}</th><th>{{ 'nx.pc.from' | translate }}</th><th>{{ 'nx.pc.by' | translate }}</th></tr></thead>
                  <tbody>
                    @for (a of audit(); track a.id) {
                      <tr>
                        <td class="num whitespace-nowrap text-[12px]">{{ dt(a.at) }}</td>
                        <td><div class="num text-[12px]">{{ a.code }}</div>@if (a.reason) { <div class="text-[12px] text-secondary">{{ a.reason }}</div> }</td>
                        <td class="t-num text-[12px]">{{ a.kind === 'SCALE' ? rowsText(a.oldRows) : auditValue(a.code, a.oldValue) }}</td>
                        <td class="t-num text-[12px]">{{ a.kind === 'SCALE' ? rowsText(a.newRows) : auditValue(a.code, a.newValue) }}</td>
                        <td class="num whitespace-nowrap text-[12px]">{{ d(a.effectiveFrom) }}</td>
                        <td class="text-[12px]">{{ a.byName || '—' }}</td>
                      </tr>
                    } @empty { <tr><td colspan="6" class="py-4 text-[13px] text-secondary">{{ 'nx.pc.noHistory' | translate }}</td></tr> }
                  </tbody>
                </table>
              </div>
            </div>
          }
        }
      </div>
    </app-dialog>
  `,
})
export class PayrollSettingsComponent implements OnInit {
  private api = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);

  readonly initialTab = input<SettingsTab>('parameters');
  readonly closed = output<void>();
  /** Elements or rates changed: the month should be recalculated. */
  readonly changed = output<void>();

  protected readonly tabs = TABS;
  protected readonly groups = ELEMENT_GROUPS;
  protected readonly modes = INPUT_MODES;
  tab = signal<SettingsTab>('parameters');
  date = signal(todayIso());
  busy = signal(false);
  canSettings = signal(false);
  sheet = signal<PayrollParameterSheet | null>(null);
  elements = signal<PayElement[]>([]);
  commissions = signal<CommissionRate[]>([]);
  mapping = signal<AccountMapping[]>([]);
  audit = signal<OverrideAudit[]>([]);
  staff = signal<Employee[]>([]);
  paramEdit = signal<ParamEdit | null>(null);
  scaleEdit = signal<ScaleEdit | null>(null);
  elementEdit = signal<ElementEdit | null>(null);
  assignEdit = signal<{ element: PayElement; rows: ElementAssignment[] } | null>(null);
  pctEdits: Record<string, number | null> = {};
  thresholdEdits: Record<string, number | null> = {};
  private units = new Map<string, string>();

  departments = computed(() => [...new Set(this.staff().map(e => e.department).filter((x): x is string => !!x))].sort());

  scaleGroups = computed(() => {
    const out: { scale: string; status: string; rows: ScaleStep[] }[] = [];
    for (const r of this.sheet()?.scales ?? []) {
      let g = out.find(x => x.scale === r.scale);
      if (!g) out.push(g = { scale: r.scale, status: r.status, rows: [] });
      g.rows.push({ lowerBound: r.lowerBound, upperBound: r.upperBound, rate: r.rate });
    }
    return out;
  });

  ngOnInit(): void {
    this.tab.set(this.initialTab());
    this.api.settingsAccess().subscribe({ next: a => this.canSettings.set(!!a?.canWrite), error: () => this.canSettings.set(false) });
    this.load(this.tab());
  }

  canWrite(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  pick(t: SettingsTab): void {
    this.tab.set(t);
    this.load(t);
  }

  private load(t: SettingsTab): void {
    switch (t) {
      case 'parameters': this.loadSheet(); break;
      case 'elements':
        this.api.elements().subscribe({ next: l => this.elements.set(l ?? []), error: e => this.fail(e) });
        if (!this.staff().length) this.api.employees().subscribe({ next: l => this.staff.set((l ?? []).filter(x => x.active)), error: () => undefined });
        break;
      case 'commissions':
        this.api.commissionRates().subscribe({ next: l => this.setCommissions(l ?? []), error: e => this.fail(e) });
        break;
      case 'accounts': this.api.accounts().subscribe({ next: l => this.mapping.set(l ?? []), error: e => this.fail(e) }); break;
      case 'history': this.api.audit().subscribe({ next: l => this.audit.set(l ?? []), error: e => this.fail(e) }); break;
    }
  }

  loadSheet(): void {
    this.api.parameters(this.date()).subscribe({
      next: s => { this.sheet.set(s); s.parameters.forEach(p => this.units.set(p.code, p.unit)); },
      error: e => this.fail(e),
    });
  }

  // ── Parameters ──

  editParam(p: PayrollParameter): void {
    this.scaleEdit.set(null);
    this.paramEdit.set({ code: p.code, unit: p.unit, value: p.unit === 'RATE' ? toPercent(p.value) : p.value, effectiveFrom: this.date(), reason: '' });
  }

  async saveParam(e: ParamEdit, legal: boolean): Promise<void> {
    const value = legal ? null : e.unit === 'RATE' ? toFraction(e.value) : Number(e.value);
    const ok = await this.confirm.ask({
      title: this.i18n.t(legal ? 'nx.pc.confirmLegal' : 'nx.pc.confirmChange', { code: e.code }),
      message: this.i18n.t('nx.pc.confirmText', { date: this.d(e.effectiveFrom) }),
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.overrideParameter(e.code, value, e.effectiveFrom, e.reason).subscribe({
      next: () => { this.busy.set(false); this.paramEdit.set(null); this.loadSheet(); this.changed.emit(); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  editScale(scale: string): void {
    this.paramEdit.set(null);
    const g = this.scaleGroups().find(x => x.scale === scale);
    this.scaleEdit.set({ scale, rows: (g?.rows ?? []).map(r => ({ lowerBound: r.lowerBound, upperBound: r.upperBound, rate: toPercent(r.rate) })),
      effectiveFrom: this.date(), reason: '' });
  }

  async saveScale(e: ScaleEdit, legal: boolean): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t(legal ? 'nx.pc.confirmLegal' : 'nx.pc.confirmChange', { code: e.scale }),
      message: this.i18n.t('nx.pc.confirmText', { date: this.d(e.effectiveFrom) }),
    });
    if (!ok) return;
    const rows = legal ? null : e.rows.map(r => ({ lowerBound: r.lowerBound === null ? null : Number(r.lowerBound),
      upperBound: r.upperBound === null || `${r.upperBound}` === '' ? null : Number(r.upperBound), rate: toFraction(r.rate) }));
    this.busy.set(true);
    this.api.overrideScale(e.scale, rows, e.effectiveFrom, e.reason).subscribe({
      next: () => { this.busy.set(false); this.scaleEdit.set(null); this.loadSheet(); this.changed.emit(); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  // ── Elements ──

  newElement(): void {
    this.assignEdit.set(null);
    this.elementEdit.set({ code: '', label: '', group: 'GROSS', inputMode: 'AMOUNT', defaultValue: null, cnssSubject: true, irSubject: true,
      exemptCap: null, recurring: false, accountCode: null, active: true, inSeniorityBase: true, inOvertimeBase: true, variablePay: false,
      loanRepayment: false });
  }

  editElement(e: PayElement): void {
    this.assignEdit.set(null);
    this.elementEdit.set({ id: e.id, system: e.system, capParameter: e.capParameter, code: e.code, label: e.label, group: e.group,
      inputMode: e.inputMode, defaultValue: e.inputMode === 'PERCENT_OF_BASE' ? toPercent(e.defaultValue) : e.defaultValue ?? null,
      cnssSubject: e.cnssSubject, irSubject: e.irSubject, exemptCap: e.exemptCap ?? null, recurring: e.recurring,
      accountCode: e.accountCode ?? null, active: e.active, inSeniorityBase: !!e.inSeniorityBase, inOvertimeBase: !!e.inOvertimeBase,
      variablePay: !!e.variablePay, loanRepayment: !!e.loanRepayment });
  }

  saveElement(e: ElementEdit): void {
    const body: PayElementRequest = {
      code: e.code?.trim().toUpperCase(), label: e.label.trim(), group: e.group as PayGroup, inputMode: e.inputMode as InputMode,
      defaultValue: e.defaultValue === null || `${e.defaultValue}` === '' ? null
        : e.inputMode === 'PERCENT_OF_BASE' ? toFraction(e.defaultValue) : Number(e.defaultValue),
      cnssSubject: !!e.cnssSubject, irSubject: !!e.irSubject, exemptCap: e.exemptCap === null || `${e.exemptCap}` === '' ? null : Number(e.exemptCap),
      recurring: !!e.recurring, accountCode: e.accountCode?.trim() || null, active: e.active !== false,
      inSeniorityBase: !!e.inSeniorityBase, inOvertimeBase: !!e.inOvertimeBase, variablePay: !!e.variablePay, loanRepayment: !!e.loanRepayment,
    };
    this.busy.set(true);
    this.api.saveElement(body, e.id).subscribe({
      next: () => { this.busy.set(false); this.elementEdit.set(null); this.load('elements'); this.changed.emit(); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  async removeElement(e: PayElement): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.pc.confirmRemove', { name: e.label }), message: this.i18n.t('nx.pc.confirmRemoveText'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.removeElement(e.id).subscribe({
      next: r => { this.busy.set(false); this.load('elements'); this.toast.show(this.i18n.t(r ? 'nx.pc.deactivated' : 'nx.pc.removed'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  editAssignments(e: PayElement): void {
    this.elementEdit.set(null);
    const pct = e.inputMode === 'PERCENT_OF_BASE';
    this.assignEdit.set({ element: e, rows: e.assignments.map(a => ({ ...a, value: pct ? toPercent(a.value) : a.value ?? null })) });
    if (!e.assignments.length) this.assignEdit()!.rows.push({ targetType: 'EMPLOYEE', employeeId: null, department: null, value: null, quantity: null });
  }

  saveAssignments(e: PayElement, rows: ElementAssignment[]): void {
    const pct = e.inputMode === 'PERCENT_OF_BASE';
    const body = rows.filter(r => r.targetType === 'EMPLOYEE' ? !!r.employeeId : !!r.department).map(r => ({
      targetType: r.targetType, employeeId: r.targetType === 'EMPLOYEE' ? r.employeeId : null,
      department: r.targetType === 'DEPARTMENT' ? r.department : null,
      value: r.value === null || `${r.value}` === '' ? null : pct ? toFraction(r.value) : Number(r.value),
      quantity: r.quantity === null || `${r.quantity}` === '' ? null : Number(r.quantity),
    }));
    this.busy.set(true);
    this.api.saveAssignments(e.id, body).subscribe({
      next: () => { this.busy.set(false); this.assignEdit.set(null); this.load('elements'); this.changed.emit(); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  subjects(e: PayElement): string {
    if (e.group === 'ADD_TO_NET') return this.i18n.t('nx.pc.exemptUpToCap');
    if (e.group === 'DEDUCT_FROM_NET') return e.loanRepayment ? this.i18n.t('nx.pc.loanShort') : '—';
    const subject = [e.cnssSubject ? 'CNSS' : '', e.irSubject ? 'IR' : ''].filter(Boolean).join(' + ') || this.i18n.t('nx.pc.none');
    return subject + ' · ' + this.bases(e);
  }

  /** Which bases the element counts in (art. 353 seniority, art. 202 overtime), shown so the defaults can be checked. */
  bases(e: PayElement): string {
    const b = [e.inSeniorityBase ? this.i18n.t('nx.pc.basesSeniority') : '', e.inOvertimeBase ? this.i18n.t('nx.pc.basesOvertime') : '']
      .filter(Boolean).join(' + ');
    return b || this.i18n.t('nx.pc.basesNone');
  }

  capOf(e: PayElement): string {
    if (e.group !== 'ADD_TO_NET') return '';
    if (e.exemptCap != null) return this.money(e.exemptCap);
    if (!e.capParameter) return this.i18n.t('nx.pc.noCap');
    const p = this.sheet()?.parameters.find(x => x.code === e.capParameter);
    return p ? this.paramValue(p.value, p.unit) : e.capParameter;
  }

  // ── Commissions and accounts ──

  private setCommissions(l: CommissionRate[]): void {
    this.commissions.set(l);
    this.pctEdits = {};
    this.thresholdEdits = {};
    for (const c of l) {
      this.pctEdits[c.productId] = c.active ? toPercent(c.rate) : null;
      this.thresholdEdits[c.productId] = c.active ? c.dailyThreshold ?? null : null;
    }
  }

  saveCommissions(): void {
    const body = this.commissions().map(c => {
      const pct = this.pctEdits[c.productId];
      const has = pct !== null && pct !== undefined && `${pct}` !== '';
      const t = this.thresholdEdits[c.productId];
      return { ...c, rate: has ? toFraction(pct) : null, dailyThreshold: has && t !== null && t !== undefined && `${t}` !== '' ? Number(t) : null, active: has };
    });
    this.busy.set(true);
    this.api.saveCommissionRates(body).subscribe({
      next: l => { this.busy.set(false); this.setCommissions(l ?? []); this.changed.emit(); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  saveAccounts(): void {
    const body = this.mapping().map(m => ({ elementCode: m.elementCode, debitAccount: m.debitAccount?.trim() || null, creditAccount: m.creditAccount?.trim() || null }));
    this.busy.set(true);
    this.api.saveAccounts(body).subscribe({
      next: l => { this.busy.set(false); this.mapping.set(l ?? []); this.toast.show(this.i18n.t('nx.pc.saved'), { type: 'success' }); },
      error: err => this.fail(err),
    });
  }

  // ── Display ──

  paramValue(v: number | null, unit: string): string {
    if (v == null) return this.i18n.t('nx.pe.ps.A_VERIFIER');
    return unit === 'RATE' ? this.pct(v) : unit === 'MAD' ? this.money(v) : String(v);
  }

  auditValue(code: string, v: number | null | undefined): string {
    if (v === null || v === undefined) return this.i18n.t('nx.pc.legalDefault');
    return this.paramValue(v, this.units.get(code) ?? 'RATE');
  }

  scaleValue(lo: number | null, hi: number | null, rate: number | null): string {
    if (rate == null) return this.i18n.t('nx.pe.ps.A_VERIFIER');
    return `${lo ?? '…'}${hi != null ? ' – ' + hi : '+'} : ${this.pct(rate)}`;
  }

  rowsText(rows: ScaleStep[] | null | undefined): string {
    if (!rows) return this.i18n.t('nx.pc.legalDefault');
    return rows.map(r => this.scaleValue(r.lowerBound, r.upperBound, r.rate)).join(' ; ');
  }

  pct(r: number): string { return `${(Math.round(Number(r) * 1000000) / 10000).toLocaleString(this.i18n.currentLang())} %`; }
  money(v: number | null | undefined): string { return formatMoney(v); }
  d(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }
  dt(v: string): string {
    try { return new Date(v).toLocaleString(this.i18n.currentLang(), { dateStyle: 'short', timeStyle: 'short' }); } catch { return v; }
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}
