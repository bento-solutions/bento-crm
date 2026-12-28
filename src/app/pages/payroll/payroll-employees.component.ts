import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { CONTRACT_TYPES, ContractType, Employee, EmployeeAllowance, EmployeeRequest, MARITAL_STATUSES, MaritalStatus, PayrollApi } from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { toFraction, toPercent } from './payroll-core';
import { CareerEvent, Grade, HOUSING, HrApi, Housing, OrgUnit, PayrollHistory, WORK_MODES, WorkMode } from '../../services/domains/hr.service';
import { SCHEDULES, Schedule, TimeBasis } from '../../services/domains/recruitment.service';
import { barPercent, bracketOn, bracketPosition, bracketStatus, flatTree, orgTree, ribValid } from './hr-core';
import { forkJoin } from 'rxjs';
import { BalanceDetail, HrDocument, HrLeaveApi } from '../../services/domains/hr-leave.service';
import { fileSize as sizeOf, formatDays } from './leave-core';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { EmployeeFamilyComponent } from './employee-family.component';
import { EmployeeQualificationsComponent } from './employee-qualifications.component';
import { Family } from '../../services/domains/employee-record.service';
import { PaginatorComponent } from '../../kit/paginator.component';
import { integer } from '../../kit/money';
import { excelName } from './payroll-period';
import { todayIso } from './time-core';

export type EmployeeFilter = 'active' | 'left' | 'all';

interface EmployeeForm {
  id?: string;
  firstName: string; lastName: string; cin: string; cnssNumber: string; jobTitle: string; department: string;
  contractType: ContractType; hireDate: string; exitDate: string; monthlyGross: number | null;
  costCenterId: string | null; email: string; phone: string; notes: string; dependents: number | null;
  /** Worked out from the family records (Family tab), not typed. */
  dependentsFromFamily: boolean; maritalFromFamily: boolean;
  maritalStatus: MaritalStatus | null; seniorityDate: string; allowances: EmployeeAllowance[];
  /** CIMR rates in % on screen; IR deductions are monthly amounts. */
  cimrNumber: string; cimrEmployeeRate: number | null; cimrEmployerRate: number | null;
  irHomeLoanInterest: number | null; irVoluntaryPension: number | null;
  // HR step 2: the profile.
  address: string; rib: string; bankName: string; weeklyHours: number | null; insuranceProvider: string; insuranceNumber: string;
  gradeId: string | null; orgUnitId: string | null; workMode: WorkMode | null; remoteDays: number | null; housing: Housing | null;
  housingAmount: number | null; timeBasis: TimeBasis | null; schedule: Schedule | null; bracketOverrideReason: string; changeNote: string;
  /** As loaded, to know whether the grade or salary changed. */
  initialGradeId: string | null; initialGross: number | null;
}

export type ProfileTab = 'identity' | 'family' | 'qualifications' | 'contract' | 'organisation' | 'pay' | 'history' | 'leave';
const PROFILE_TABS: ProfileTab[] = ['identity', 'family', 'qualifications', 'contract', 'organisation', 'pay', 'history', 'leave'];
/** The tabs that need the employee to exist first. */
const SAVED_ONLY: ProfileTab[] = ['family', 'qualifications', 'history', 'leave'];

const today = () => todayIso();

/**
 * Payroll → Employees (new front end, bento-api V51): who works here, their contract, their cost
 * center and monthly gross salary. HR_READ to see, HR_WRITE to change.
 */
@Component({
  selector: 'app-payroll-employees',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent, PaginatorComponent, EmployeeFamilyComponent, EmployeeQualificationsComponent],
  styles: [`.bar { position: relative; height: 8px; border-radius: 4px; background: var(--color-tile); }
    .bar > i { position: absolute; top: -3px; width: 3px; height: 14px; border-radius: 2px; background: var(--color-black); margin-inline-start: -1.5px; }
    .bar > b { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--color-faint); inset-inline-start: 50%; }`],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="count(stats().active)" [label]="'nx.pr.kpi.active' | translate" [loading]="loading()" />
      <app-kpi-card [value]="money(stats().gross)" [label]="'nx.pr.kpi.gross' | translate" [loading]="loading()" [selected]="true" />
      <app-kpi-card [value]="money(stats().average)" [label]="'nx.pr.kpi.average' | translate" [loading]="loading()" />
      <app-kpi-card [value]="count(stats().leftThisYear)" [label]="'nx.pr.kpi.left' | translate" [loading]="loading()" />
    </div>

    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-center gap-2 px-2">
        <input type="search" class="field h-9 min-w-0 flex-1 min-[640px]:max-w-72" [placeholder]="'nx.pr.search' | translate"
          [attr.aria-label]="'nx.pr.search' | translate" [ngModel]="query()" (ngModelChange)="query.set($event); page.set(0)" />
        <app-segmented class="min-w-[260px]" [onWhite]="true" [options]="filterOptions()" [value]="filter()" (valueChange)="setFilter($any($event))" />
        <button type="button" class="btn btn-white ms-auto" [disabled]="exporting() || !shown().length" (click)="exportXlsx()"><app-icon name="download" [size]="18" />{{ 'partnerBalances.exportExcel' | translate }}</button>
        @if (canWrite()) {
          <button type="button" class="btn btn-black" (click)="openForm()"><app-icon name="person_add" [size]="18" />{{ 'nx.pr.new' | translate }}</button>
        }
      </div>
      <div class="hscroll mt-2">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'nx.pr.col.name' | translate }}</th>
            <th>{{ 'nx.pr.col.contract' | translate }}</th>
            <th class="hidden min-[640px]:table-cell">{{ 'nx.pr.col.hired' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'nx.pr.col.costCenter' | translate }}</th>
            <th class="text-end">{{ 'nx.pr.col.gross' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (e of pageRows(); track e.id) {
              <tr>
                <td>
                  <div class="font-medium">{{ e.firstName }} {{ e.lastName }}</div>
                  <div class="text-[12px] text-secondary">{{ e.jobTitle || '—' }}@if (e.profile?.orgUnitName || e.department) { · {{ e.profile?.orgUnitName || e.department }} }</div>
                </td>
                <td class="whitespace-nowrap">
                  <span class="chip chip-neutral">{{ ('nx.pr.contract.' + e.contractType) | translate }}</span>
                  @if (e.profile?.gradeCode) { <span class="chip chip-white ms-1 num" [class.text-neg]="e.profile?.bracketStatus === 'BELOW' || e.profile?.bracketStatus === 'ABOVE'">{{ e.profile?.gradeCode }}</span> }
                  @if (e.profile?.plannedPromotion; as pp) { <span class="chip chip-pos ms-1">{{ 'nx.hr.promo.chip' | translate: { grade: pp.gradeAfterCode ?? '', date: date(pp.effectiveDate) } }}</span> }
                  @if (!e.active) { <span class="chip chip-neg ms-1">{{ 'nx.pr.left' | translate: { date: date(e.exitDate) } }}</span> }
                  @else if (e.exitDate) { <span class="chip chip-neutral ms-1 text-conf-mid">{{ 'nx.pr.leaves' | translate: { date: date(e.exitDate) } }}</span> }
                </td>
                <td class="t-muted num hidden whitespace-nowrap min-[640px]:table-cell">{{ date(e.hireDate) }}</td>
                <td class="t-muted hidden min-[768px]:table-cell">{{ e.costCenterCode ? e.costCenterCode + ' · ' + e.costCenterName : '—' }}</td>
                <td class="t-num whitespace-nowrap">{{ money(e.monthlyGross) }}</td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openForm(e)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="remove(e)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6">
                @if (!loading()) {
                  <app-empty-state icon="badge" [title]="(employees().length ? 'nx.pr.noMatch' : 'nx.pr.emptyTitle') | translate" [text]="employees().length ? '' : ('nx.pr.emptyText' | translate)" />
                }
              </td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (shown().length > size()) {
        <app-paginator [total]="shown().length" [(page)]="page" [(size)]="size" [sizes]="[10, 25, 50]" />
      }
    </section>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.pr.editTitle' : 'nx.pr.new') | translate" [width]="860" [closeLabel]="'nx.pr.cancel' | translate" (closed)="form.set(null)">
        <app-segmented class="mb-2 block [contain:inline-size]" [onWhite]="false" [options]="profileTabs(f)" [value]="profileTab()" (valueChange)="openTab($any($event))" />
        @if (f.id && profileTab() === 'family') {
          <app-employee-family [employeeId]="f.id" [name]="f.firstName + ' ' + f.lastName" [canWrite]="canWrite()" [startNew]="startNew()" (changed)="familyChanged(f, $event)" (editing)="subForm.set($event)" />
        } @else if (f.id && profileTab() === 'qualifications') {
          <app-employee-qualifications [employeeId]="f.id" [canWrite]="canWrite()" [documents]="documents()" [startNew]="startNew()" (download)="downloadDocument($event)" (editing)="subForm.set($event)" />
        } @else {
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          @switch (profileTab()) {
            @case ('identity') {
              <label class="block"><span class="field-label">{{ 'nx.pr.f.firstName' | translate }} *</span>
                <input class="field" name="emp-first" maxlength="80" [(ngModel)]="f.firstName" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.lastName' | translate }} *</span>
                <input class="field" name="emp-last" maxlength="80" [(ngModel)]="f.lastName" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.cin' | translate }}</span>
                <input class="field num uppercase" name="emp-cin" maxlength="20" [(ngModel)]="f.cin" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pe.f.marital' | translate }}</span>
                <select class="field" name="emp-marital" [disabled]="f.maritalFromFamily" [(ngModel)]="f.maritalStatus">
                  <option [ngValue]="null">—</option>
                  @for (m of maritals; track m) { <option [ngValue]="m">{{ ('nx.pe.marital.' + m) | translate }}</option> }
                </select>
                @if (f.maritalFromFamily) { <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.fm.fromFamily' | translate }}</span> }</label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.dependents' | translate }}</span>
                <input type="number" min="0" max="6" step="1" class="field num" name="emp-dependents" [disabled]="f.dependentsFromFamily" [(ngModel)]="f.dependents" />
                <span class="mt-1.5 block text-[12px] text-secondary">{{ (f.dependentsFromFamily ? 'nx.fm.fromFamily' : 'nx.pr.f.dependentsHint') | translate }}</span></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.email' | translate }}</span>
                <input type="email" class="field" name="emp-email" maxlength="255" [(ngModel)]="f.email" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.phone' | translate }}</span>
                <input type="tel" class="field num" name="emp-phone" maxlength="40" [(ngModel)]="f.phone" /></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.address' | translate }}</span>
                <input class="field" name="emp-address" maxlength="300" [(ngModel)]="f.address" /></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.rib' | translate }}</span>
                <input class="field num" name="emp-rib" maxlength="32" inputmode="numeric" [(ngModel)]="f.rib" />
                @if (!rib(f)) { <span class="field-error mt-1 block">{{ 'nx.hr.f.ribInvalid' | translate }}</span> }</label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.bank' | translate }}</span>
                <input class="field" name="emp-bank" maxlength="80" [(ngModel)]="f.bankName" /></label>
              <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.pr.f.notes' | translate }}</span>
                <textarea class="field h-auto py-2.5" name="emp-notes" rows="2" maxlength="2000" [(ngModel)]="f.notes"></textarea></label>
            }
            @case ('contract') {
              <label class="block"><span class="field-label">{{ 'nx.pr.f.jobTitle' | translate }}</span>
                <input class="field" name="emp-job" maxlength="120" [(ngModel)]="f.jobTitle" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.contract' | translate }}</span>
                <select class="field" name="emp-contract" [(ngModel)]="f.contractType">
                  @for (c of contracts; track c) { <option [ngValue]="c">{{ ('nx.pr.contract.' + c) | translate }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.hireDate' | translate }} *</span>
                <input type="date" class="field num" name="emp-hire" [(ngModel)]="f.hireDate" /></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.exitDate' | translate }}</span>
                <input type="date" class="field num" name="emp-exit" [min]="f.hireDate" [(ngModel)]="f.exitDate" />
                @if (exitTooEarly(f)) { <span class="field-error mt-1 block">{{ 'nx.pr.f.exitTooEarly' | translate }}</span> }</label>
              <label class="block"><span class="field-label">{{ 'nx.pe.f.seniorityDate' | translate }}</span>
                <input type="date" class="field num" name="emp-seniority" [max]="f.hireDate" [(ngModel)]="f.seniorityDate" />
                <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.pe.f.seniorityHint' | translate }}</span></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.weeklyHours' | translate }}</span>
                <input type="number" min="1" max="80" step="0.5" class="field num" name="emp-hours" [(ngModel)]="f.weeklyHours" /></label>
              <label class="block"><span class="field-label">{{ 'nx.rc.f.basis' | translate }}</span>
                <select class="field" name="emp-basis" [(ngModel)]="f.timeBasis">
                  <option [ngValue]="null">—</option>
                  @for (b of timeBases; track b) { <option [ngValue]="b">{{ ('nx.rc.basis.' + b) | translate }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.rc.f.schedule' | translate }}</span>
                <select class="field" name="emp-schedule" [(ngModel)]="f.schedule">
                  <option [ngValue]="null">—</option>
                  @for (s of schedules; track s) { <option [ngValue]="s">{{ ('nx.rc.schedule.' + s) | translate }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.workMode' | translate }}</span>
                <select class="field" name="emp-mode" [(ngModel)]="f.workMode">
                  <option [ngValue]="null">—</option>
                  @for (m of workModes; track m) { <option [ngValue]="m">{{ ('nx.hr.mode.' + m) | translate }}</option> }
                </select></label>
              @if (f.workMode === 'HYBRID') {
                <label class="block"><span class="field-label">{{ 'nx.hr.f.remoteDays' | translate }} *</span>
                  <input type="number" min="1" max="6" step="1" class="field num" name="emp-remote" [(ngModel)]="f.remoteDays" /></label>
              }
              <label class="block"><span class="field-label">{{ 'nx.pr.f.cnss' | translate }}</span>
                <input class="field num" name="emp-cnss" maxlength="20" inputmode="numeric" [(ngModel)]="f.cnssNumber" /></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.insurer' | translate }}</span>
                <input class="field" name="emp-insurer" maxlength="120" [(ngModel)]="f.insuranceProvider" /></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.insuranceNumber' | translate }}</span>
                <input class="field num" name="emp-insurance" maxlength="60" [(ngModel)]="f.insuranceNumber" /></label>
            }
            @case ('organisation') {
              <label class="block"><span class="field-label">{{ 'nx.hr.f.unit' | translate }}</span>
                <select class="field" name="emp-unit" [(ngModel)]="f.orgUnitId">
                  <option [ngValue]="null">—</option>
                  @for (u of unitOptions(); track u.id) { <option [ngValue]="u.id">{{ indent(u.depth) }}{{ u.name }}</option> }
                </select>
                @if (managerOf(f); as m) { <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.hr.f.managerIs' | translate: { name: m } }}</span> }</label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.costCenter' | translate }}</span>
                @if (unitCostCenter(f); as cc) {
                  <input class="field num" name="emp-cc-unit" [value]="cc" disabled />
                  <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.hr.f.ccFromUnit' | translate }}</span>
                } @else {
                  <select class="field" name="emp-cc" [(ngModel)]="f.costCenterId">
                    <option [ngValue]="null">—</option>
                    @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
                  </select>
                }</label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.department' | translate }}</span>
                <input class="field" name="emp-dept" maxlength="80" [(ngModel)]="f.department" /></label>
              <label class="block"><span class="field-label">{{ 'nx.hr.f.grade' | translate }}</span>
                <select class="field" name="emp-grade" [(ngModel)]="f.gradeId">
                  <option [ngValue]="null">—</option>
                  @for (g of gradeOptions(f); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
                </select></label>
              <label class="block"><span class="field-label">{{ 'nx.pr.f.gross' | translate }}</span>
                <input type="number" min="0" step="0.01" class="field num" name="emp-gross" [(ngModel)]="f.monthlyGross" /></label>
              <div class="block">
                @if (bracketOf(f); as b) {
                  <span class="field-label">{{ 'nx.hr.br.title' | translate }}</span>
                  <div class="bar mt-3"><b></b><i [style.inset-inline-start.%]="bar(f, b)"></i></div>
                  <div class="mt-1.5 flex justify-between text-[11px] text-secondary num"><span>{{ money(b.min) }}</span><span>{{ money(b.mid) }}</span><span>{{ money(b.max) }}</span></div>
                }
              </div>
              @if (outsideBracket(f)) {
                <div class="field-error min-[640px]:col-span-2">{{ ('nx.hr.f.' + outsideBracket(f)) | translate }}</div>
                <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.hr.f.bracketReason' | translate }} *</span>
                  <input class="field" name="emp-reason" maxlength="500" [(ngModel)]="f.bracketOverrideReason" /></label>
              }
              @if (changed(f) && f.id) {
                <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.hr.f.changeNote' | translate }}</span>
                  <input class="field" name="emp-change" maxlength="500" [(ngModel)]="f.changeNote" />
                  <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.hr.f.changeNoteHint' | translate }}</span></label>
              }
            }
            @case ('pay') {
              <label class="block"><span class="field-label">{{ 'nx.hr.f.housing' | translate }}</span>
                <select class="field" name="emp-housing" [(ngModel)]="f.housing">
                  <option [ngValue]="null">—</option>
                  @for (h of housings; track h) { <option [ngValue]="h">{{ ('nx.hr.housing.' + h) | translate }}</option> }
                </select>
                @if (f.housing) { <span class="mt-1.5 block text-[12px] text-secondary">{{ ('nx.hr.housing.' + f.housing + '.hint') | translate }}</span> }</label>
              @if (f.housing === 'BENEFIT' || f.housing === 'ALLOWANCE') {
                <label class="block"><span class="field-label">{{ (f.housing === 'BENEFIT' ? 'nx.hr.f.benefitValue' : 'nx.hr.f.allowanceAmount') | translate }} *</span>
                  <input type="number" min="0" step="0.01" class="field num" name="emp-housing-amount" [(ngModel)]="f.housingAmount" /></label>
              } @else { <div></div> }
              <div class="min-[640px]:col-span-2">
                <div class="flex items-center gap-2">
                  <span class="field-label m-0 me-auto">{{ 'nx.pe.allowances' | translate }}</span>
                  <button type="button" class="btn btn-white btn-sm" (click)="f.allowances.push({ label: '', amount: 0, taxable: false, cnssSubject: false, inSeniorityBase: false, inOvertimeBase: false })">
                    <app-icon name="add" [size]="16" />{{ 'nx.pe.addAllowance' | translate }}</button>
                </div>
                <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.pe.allowancesHint' | translate }}</span>
                @for (a of f.allowances; track $index) {
                  <div class="mt-2 grid grid-cols-[1fr_7rem_auto] items-center gap-2 min-[640px]:grid-cols-[1fr_8rem_auto]">
                    <input class="field" [name]="'al-label-' + $index" maxlength="120" [placeholder]="'nx.pe.allowanceLabel' | translate"
                      [attr.aria-label]="'nx.pe.allowanceLabel' | translate" [(ngModel)]="a.label" />
                    <input type="number" min="0" step="0.01" class="field num" [name]="'al-amount-' + $index"
                      [attr.aria-label]="'nx.pe.allowanceAmount' | translate" [(ngModel)]="a.amount" />
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="f.allowances.splice($index, 1)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                    <div class="col-span-3 flex flex-wrap gap-x-4 gap-y-1">
                      <label class="flex items-center gap-1.5 text-[13px]"><input type="checkbox" [name]="'al-tax-' + $index" [(ngModel)]="a.taxable"
                        (ngModelChange)="a.inSeniorityBase = $event; a.inOvertimeBase = $event" />{{ 'nx.pe.taxable' | translate }}</label>
                      <label class="flex items-center gap-1.5 text-[13px]"><input type="checkbox" [name]="'al-cnss-' + $index" [(ngModel)]="a.cnssSubject" />{{ 'nx.pe.cnssSubject' | translate }}</label>
                      <label class="flex items-center gap-1.5 text-[13px]"><input type="checkbox" [name]="'al-sen-' + $index" [(ngModel)]="a.inSeniorityBase" />{{ 'nx.pc.inSeniorityBase' | translate }}</label>
                      <label class="flex items-center gap-1.5 text-[13px]"><input type="checkbox" [name]="'al-ot-' + $index" [(ngModel)]="a.inOvertimeBase" />{{ 'nx.pc.inOvertimeBase' | translate }}</label>
                    </div>
                  </div>
                }
              </div>
              <label class="block"><span class="field-label">{{ 'nx.pc.cimrNumber' | translate }}</span>
                <input class="field num" name="emp-cimr" maxlength="30" [(ngModel)]="f.cimrNumber" /></label>
              <div class="grid grid-cols-2 gap-2">
                <label class="block"><span class="field-label">{{ 'nx.pc.cimrEmployee' | translate }}</span>
                  <input type="number" min="0" max="99" step="any" class="field num" name="emp-cimr-e" [(ngModel)]="f.cimrEmployeeRate" /></label>
                <label class="block"><span class="field-label">{{ 'nx.pc.cimrEmployer' | translate }}</span>
                  <input type="number" min="0" max="99" step="any" class="field num" name="emp-cimr-r" [(ngModel)]="f.cimrEmployerRate" /></label>
              </div>
              <label class="block"><span class="field-label">{{ 'nx.pc.homeLoan' | translate }}</span>
                <input type="number" min="0" step="0.01" class="field num" name="emp-loan" [(ngModel)]="f.irHomeLoanInterest" />
                <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.pc.homeLoanHint' | translate }}</span></label>
              <label class="block"><span class="field-label">{{ 'nx.pc.pension' | translate }}</span>
                <input type="number" min="0" step="0.01" class="field num" name="emp-pension" [(ngModel)]="f.irVoluntaryPension" />
                <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.pc.pensionHint' | translate }}</span></label>
            }
            @case ('history') {
              <div class="min-[640px]:col-span-2">
                <div class="text-[13px] font-semibold">{{ 'nx.hr.hist.career' | translate }}</div>
                <ol class="mt-2 grid gap-2">
                  @for (c of career(); track c.id) {
                    <li class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line pb-2 text-[13px]" [class.opacity-60]="c.status === 'CANCELLED'">
                      <span class="num w-24 text-secondary">{{ date(c.effectiveDate) }}</span>
                      <span class="font-medium">{{ ('nx.hr.kind.' + c.kind) | translate }}</span>
                      @if (c.gradeBeforeCode || c.gradeAfterCode) { <span class="num">{{ c.gradeBeforeCode || '—' }} → {{ c.gradeAfterCode || '—' }}</span> }
                      <span class="num ms-auto">{{ c.salaryBefore !== null ? money(c.salaryBefore) + ' → ' : '' }}{{ money(c.salaryAfter) }}</span>
                      @if (c.status !== 'APPLIED') { <span class="chip" [class.chip-neutral]="c.status === 'PLANNED'" [class.chip-neg]="c.status === 'CANCELLED'">{{ ('nx.hr.status.' + c.status) | translate }}</span> }
                      @if (c.overrideReason || c.note || c.decidedByName) {
                        <span class="w-full ps-[6.75rem] text-[12px] text-secondary">{{ careerNote(c) }}</span>
                      }
                    </li>
                  } @empty { <li class="text-[13px] text-secondary">{{ 'nx.hr.hist.noCareer' | translate }}</li> }
                </ol>
              </div>
              <div class="min-[640px]:col-span-2">
                <div class="flex items-center gap-2">
                  <span class="me-auto text-[13px] font-semibold">{{ 'nx.hr.hist.payroll' | translate }} <span class="font-normal text-secondary">· MAD</span></span>
                  <select class="field h-9 w-28" name="hist-year" [attr.aria-label]="'nx.hr.hist.year' | translate" [ngModel]="historyYear()" (ngModelChange)="loadHistory(f.id!, $event)">
                    @for (y of years; track y) { <option [ngValue]="y">{{ y }}</option> }
                  </select>
                </div>
                @if (history(); as h) {
                  <div class="hscroll mt-2">
                    <table class="ptable text-[13px]">
                      <thead><tr><th class="whitespace-nowrap">{{ 'nx.hr.hist.month' | translate }}</th><th class="text-end">{{ 'nx.hr.hist.gross' | translate }}</th>
                        <th class="text-end">{{ 'nx.hr.hist.contrib' | translate }}</th><th class="text-end">{{ 'nx.hr.hist.ir' | translate }}</th>
                        <th class="text-end">{{ 'nx.hr.hist.net' | translate }}</th><th class="text-end">{{ 'nx.hr.hist.employer' | translate }}</th></tr></thead>
                      <tbody>
                        @for (m of h.months; track m.period) {
                          <tr><td class="num whitespace-nowrap">{{ m.period }} @if (m.status === 'DRAFT') { <span class="chip chip-neutral ms-1">{{ 'nx.hr.hist.draft' | translate }}</span> }</td>
                            <td class="t-num">{{ amt(m.gross) }}</td><td class="t-num">{{ amt(m.employeeContributions) }}</td>
                            <td class="t-num">{{ amt(m.incomeTax) }}</td><td class="t-num">{{ amt(m.netPay) }}</td><td class="t-num">{{ amt(m.employerTotal) }}</td></tr>
                        } @empty { <tr><td colspan="6" class="text-secondary">{{ 'nx.hr.hist.noPayroll' | translate }}</td></tr> }
                        @if (h.months.length) {
                          <tr class="font-semibold"><td class="whitespace-nowrap">{{ 'nx.hr.hist.ytd' | translate }}</td><td class="t-num">{{ amt(h.ytd.gross) }}</td>
                            <td class="t-num">{{ amt(h.ytd.employeeContributions) }}</td><td class="t-num">{{ amt(h.ytd.incomeTax) }}</td>
                            <td class="t-num">{{ amt(h.ytd.netPay) }}</td><td class="t-num">{{ amt(h.ytd.employerTotal) }}</td></tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  @if (h.ytdLines.length) {
                    <div class="mt-3 text-[12px] font-semibold text-secondary">{{ 'nx.hr.hist.byElement' | translate }}</div>
                    <div class="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] min-[640px]:grid-cols-2">
                      @for (l of h.ytdLines; track l.code) {
                        <div class="flex gap-2"><span class="me-auto truncate">{{ l.label }}</span><span class="num">{{ money(l.amount) }}</span></div>
                      }
                    </div>
                  }
                }
              </div>
            }
            <!-- HR step 3: the paid-leave balance, the year's leave and the employee's documents. -->
            @case ('leave') {
              <div class="min-[640px]:col-span-2 grid gap-3">
                @if (leave(); as b) {
                  <div class="grid grid-cols-2 gap-2 min-[640px]:grid-cols-4">
                    <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.lv.bal.balance' | translate }}</div><div class="num text-[18px] font-semibold">{{ days(b.balance.balance) }}</div></div>
                    <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.lv.bal.accrued' | translate }}</div><div class="num text-[18px]">{{ days(b.balance.accrued) }}</div></div>
                    <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.lv.bal.taken' | translate }}</div><div class="num text-[18px]">{{ days(b.balance.taken) }}</div></div>
                    <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.lv.bal.right' | translate }}</div><div class="num text-[18px]">{{ days(b.balance.annualRight) }}</div></div>
                  </div>
                  @if (b.requests.length) {
                    <table class="ptable text-[13px]"><tbody>
                      @for (r of b.requests; track r.id) {
                        <tr><td class="num whitespace-nowrap">{{ date(r.startDate) }} → {{ date(r.endDate) }}</td><td>{{ r.typeName }}</td><td class="t-num">{{ days(r.days) }}</td>
                          <td><span class="chip" [class.chip-pos]="r.status === 'APPROVED'" [class.chip-axis]="r.status === 'PENDING'" [class.chip-neutral]="r.status !== 'APPROVED' && r.status !== 'PENDING'">{{ ('nx.lv.status.' + r.status) | translate }}</span></td></tr>
                      }
                    </tbody></table>
                  }
                }
                <div class="text-[13px] font-semibold">{{ 'nx.lv.section.documents' | translate }}</div>
                @for (d of documents(); track d.id) {
                  <div class="flex items-center gap-2 text-[13px]">
                    <span class="chip chip-neutral">{{ ('nx.lv.doc.k.' + d.kind) | translate }}</span>
                    <span class="me-auto min-w-0 truncate">{{ d.title }} <span class="text-[12px] text-secondary">· {{ fileSize(d.sizeBytes) }}</span></span>
                    @if (d.expiry) { <span class="chip" [class.chip-neg]="d.expiry === 'EXPIRED'" [class.chip-axis]="d.expiry === 'SOON'">{{ ('nx.lv.doc.' + d.expiry) | translate }}</span> }
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="downloadDocument(d)" [attr.aria-label]="'nx.lv.doc.download' | translate"><app-icon name="download" [size]="16" /></button>
                  </div>
                } @empty { <p class="text-[13px] text-secondary">{{ 'nx.lv.doc.emptyTitle' | translate }}</p> }
              </div>
            }
          }
        </fieldset>
        }
        <!-- A relative or qualification being typed has its own Save. -->
        @if (!subForm()) {
          <div class="mt-4 flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !valid(f)" (click)="save(f)">{{ 'nx.pr.save' | translate }}</button>
          </div>
        }
      </app-dialog>
    }
  `,
})
export class PayrollEmployeesComponent implements OnInit {
  private api = inject(PayrollApi);
  private hr = inject(HrApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly groups = inject(LedgerGroupsStore);

  protected readonly contracts = CONTRACT_TYPES;
  protected readonly maritals = MARITAL_STATUSES;
  protected readonly workModes = WORK_MODES;
  protected readonly timeBases: TimeBasis[] = ['FULL_TIME', 'PART_TIME'];
  protected readonly schedules = SCHEDULES;
  protected readonly housings = HOUSING;
  protected readonly years = Array.from({ length: 4 }, (_, i) => new Date().getFullYear() - i);
  /** HR step 2: the org chart and grades the profile picks from. */
  units = signal<OrgUnit[]>([]);
  grades = signal<Grade[]>([]);
  profileTab = signal<ProfileTab>('identity');
  /** The Family or Qualifications tab opens on a new entry (voice), and whether one is being typed there. */
  startNew = signal(false);
  subForm = signal(false);
  career = signal<CareerEvent[]>([]);
  history = signal<PayrollHistory | null>(null);
  /** HR step 3: the paid-leave balance with the leave, and the documents, of the employee open. */
  private leaveApi = inject(HrLeaveApi);
  leave = signal<BalanceDetail | null>(null);
  documents = signal<HrDocument[]>([]);
  days(n: number | null | undefined): string { return formatDays(n, this.i18n.currentLang()); }
  fileSize(b: number | null | undefined): string { return sizeOf(b); }
  downloadDocument(d: HrDocument): void {
    this.leaveApi.content(d.id, true).subscribe({ next: b => saveBlob(b, d.fileName || `${d.title}.pdf`), error: e => this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }) });
  }
  historyYear = signal(new Date().getFullYear());
  unitOptions = computed(() => flatTree(orgTree(this.units())));
  employees = signal<Employee[]>([]);
  loading = signal(true);
  busy = signal(false);
  form = signal<EmployeeForm | null>(null);
  filter = signal<EmployeeFilter>('active');
  exporting = signal(false);
  query = signal('');
  protected page = signal(0);
  protected size = signal(10);

  stats = computed(() => {
    const active = this.employees().filter(e => e.active);
    const gross = active.reduce((s, e) => s + (Number(e.monthlyGross) || 0), 0);
    const year = String(new Date().getFullYear());
    return {
      active: active.length, gross, average: active.length ? gross / active.length : 0,
      leftThisYear: this.employees().filter(e => !e.active && e.exitDate?.startsWith(year)).length,
    };
  });

  filterOptions = computed<SegOption[]>(() => {
    const all = this.employees();
    return [
      { value: 'active', label: this.i18n.t('nx.pr.filter.active'), count: all.filter(e => e.active).length },
      { value: 'left', label: this.i18n.t('nx.pr.filter.left'), count: all.filter(e => !e.active).length },
      { value: 'all', label: this.i18n.t('nx.pr.filter.all'), count: all.length },
    ];
  });

  shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.employees().filter(e => (f === 'all' || (f === 'active') === e.active) && (!q || [e.firstName, e.lastName,
      e.jobTitle, e.department, e.cin, e.costCenterCode].some(v => v?.toLowerCase().includes(q))));
  });
  pageRows = computed(() => this.shown().slice(this.page() * this.size(), (this.page() + 1) * this.size()));

  ngOnInit(): void {
    this.groups.ensure(true);
    this.load();
    // From Recruitment (?employee=): the person just hired, to complete what the payroll needs.
    const id = this.route.snapshot.queryParamMap.get('employee');
    if (id && this.canWrite()) this.openForm({ id } as Employee);
    if (id) this.router.navigate([], { queryParams: { employee: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  canWrite(): boolean { return this.state.hasAuthority('HR_WRITE'); }

  load(): void {
    this.loading.set(true);
    this.api.employees().subscribe({
      next: list => { this.employees.set(list ?? []); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
    // The org chart and grades (HR step 2); the profile still opens without them.
    forkJoin({ units: this.hr.units(), grades: this.hr.grades() }).subscribe({
      next: r => { this.units.set(r.units ?? []); this.grades.set(r.grades ?? []); },
      error: () => undefined,
    });
  }

  /** The employees shown (filter and search, every page), in the order of the list. */
  exportXlsx(): void {
    if (!this.shown().length) { this.toast.show(this.i18n.t('nx.pr.noMatch'), { type: 'info' }); return; }
    this.exporting.set(true);
    this.api.employeesXlsx(this.shown().map(e => e.id), this.i18n.currentLang()).subscribe({
      next: b => {
        this.exporting.set(false);
        saveBlob(b, excelName(this.state.organization().name ?? '', this.i18n.t('nx.xl.file.employees'), todayIso()));
      },
      error: e => { this.exporting.set(false); this.fail(e); },
    });
  }

  setFilter(f: EmployeeFilter): void { this.filter.set(f); this.page.set(0); }

  /**
   * A new employee, or an existing one read again first: the list leaves out the bank details, address and insurance
   * number, and saving a form filled from it would erase them.
   */
  openForm(e?: Employee, tab?: ProfileTab, startNew = false): void {
    this.opening = e?.id ?? null;
    if (!e) { this.fillForm(undefined, tab); return; }
    this.api.employee(e.id).subscribe({
      next: full => { if (this.opening === e.id) this.fillForm(full, tab, startNew); },
      error: err => this.fail(err),
    });
  }
  /** The employee asked for last: a slower answer for another one is ignored. */
  private opening: string | null = null;

  private fillForm(e?: Employee, tab?: ProfileTab, startNew = false): void {
    const p = e?.profile;
    this.form.set({
      id: e?.id, firstName: e?.firstName ?? '', lastName: e?.lastName ?? '', cin: e?.cin ?? '', cnssNumber: e?.cnssNumber ?? '',
      jobTitle: e?.jobTitle ?? '', department: e?.department ?? '', contractType: e?.contractType ?? 'CDI',
      hireDate: e?.hireDate ?? today(), exitDate: e?.exitDate ?? '', monthlyGross: e?.monthlyGross ?? null,
      costCenterId: e?.costCenterId ?? null, email: e?.email ?? '', phone: e?.phone ?? '', notes: e?.notes ?? '',
      dependents: e?.dependents ?? 0, dependentsFromFamily: !!e?.dependentsFromFamily, maritalFromFamily: !!e?.maritalFromFamily, maritalStatus: e?.maritalStatus ?? null, seniorityDate: e?.seniorityDate ?? '',
      allowances: (e?.allowances ?? []).map(a => ({ ...a })),
      cimrNumber: e?.cimrNumber ?? '', cimrEmployeeRate: toPercent(e?.cimrEmployeeRate), cimrEmployerRate: toPercent(e?.cimrEmployerRate),
      irHomeLoanInterest: e?.irHomeLoanInterest ?? null, irVoluntaryPension: e?.irVoluntaryPension ?? null,
      address: p?.address ?? '', rib: p?.rib ?? '', bankName: p?.bankName ?? '', weeklyHours: p?.weeklyHours ?? null,
      insuranceProvider: p?.insuranceProvider ?? '', insuranceNumber: p?.insuranceNumber ?? '', gradeId: p?.gradeId ?? null,
      orgUnitId: p?.orgUnitId ?? null, workMode: p?.workMode ?? null, remoteDays: p?.remoteDays ?? null, housing: p?.housing ?? null,
      housingAmount: p?.housingAmount ?? null, timeBasis: p?.timeBasis ?? null, schedule: p?.schedule ?? null,
      bracketOverrideReason: '', changeNote: '',
      initialGradeId: p?.gradeId ?? null, initialGross: e?.monthlyGross ?? null,
    });
    this.openTab(tab && (!SAVED_ONLY.includes(tab) || e) ? tab : 'identity');
    this.startNew.set(startNew);
    this.career.set([]);
    this.history.set(null);
    this.leave.set(null);
    this.documents.set([]);
    if (e) {
      this.hr.career(e.id).subscribe({ next: c => this.career.set(c ?? []), error: () => undefined });
      this.leaveApi.balance(e.id).subscribe({ next: b => this.leave.set(b), error: () => undefined });
      this.leaveApi.documents({ employeeId: e.id }).subscribe({ next: d => this.documents.set(d ?? []), error: () => undefined });
      this.loadHistory(e.id, this.historyYear());
    }
  }

  loadHistory(id: string, year: number): void {
    this.historyYear.set(Number(year));
    this.hr.payrollHistory(id, Number(year)).subscribe({ next: h => this.history.set(h), error: () => this.history.set(null) });
  }

  profileTabs(f: EmployeeForm): SegOption[] {
    return PROFILE_TABS.filter(t => !SAVED_ONLY.includes(t) || !!f.id).map(t => ({ value: t, label: this.i18n.t('nx.hr.tab.' + t) }));
  }

  openTab(t: ProfileTab): void {
    this.startNew.set(false);
    this.subForm.set(false);
    this.profileTab.set(t);
  }

  /** The Family tab saved something: the marital status and dependants worked out from it replace the typed ones. */
  familyChanged(f: EmployeeForm, fam: Family): void {
    if (fam.dependentsFromFamily || f.dependentsFromFamily) f.dependents = fam.dependents;
    if (fam.maritalFromFamily || f.maritalFromFamily) f.maritalStatus = fam.maritalStatus ?? null;
    f.dependentsFromFamily = fam.dependentsFromFamily;
    f.maritalFromFamily = fam.maritalFromFamily;
    this.employees.update(list => list.map(e => e.id === f.id ? { ...e, dependents: fam.dependents, maritalStatus: fam.maritalStatus ?? null,
      dependentsFromFamily: fam.dependentsFromFamily, maritalFromFamily: fam.maritalFromFamily } : e));
  }

  indent(depth: number): string { return '\u2003'.repeat(depth); }
  rib(f: EmployeeForm): boolean { return ribValid(f.rib); }

  /** The manager of the employee's unit, or of the nearest parent unit with one (not themselves). */
  managerOf(f: EmployeeForm): string | null {
    for (let u = this.units().find(x => x.id === f.orgUnitId); u; u = this.units().find(x => x.id === u!.parentId)) {
      if (u.managerEmployeeId && u.managerEmployeeId !== f.id) return u.managerName;
    }
    return null;
  }

  /** The cost centre the employee's unit posts to: chosen by the unit, not on the profile. */
  unitCostCenter(f: EmployeeForm): string | null {
    const u = this.units().find(x => x.id === f.orgUnitId);
    return u?.postsToCode ? `${u.postsToCode} · ${u.postsToName ?? ''}` : null;
  }

  /** Active grades, plus the employee's own if it was deactivated. */
  gradeOptions(f: EmployeeForm): Grade[] { return this.grades().filter(g => g.active || g.id === f.gradeId); }

  bracketOf(f: EmployeeForm) {
    const day = f.id ? today() : f.hireDate || today();
    return bracketOn(this.grades().find(g => g.id === f.gradeId), day);
  }

  bar(f: EmployeeForm, b: NonNullable<ReturnType<PayrollEmployeesComponent['bracketOf']>>): number {
    return barPercent(bracketPosition(f.monthlyGross, b));
  }

  /** The grade or salary changed (or set on a new employee). */
  changed(f: EmployeeForm): boolean {
    return !f.id || f.gradeId !== f.initialGradeId || Number(f.monthlyGross ?? 0) !== Number(f.initialGross ?? 0);
  }

  /** 'below' or 'above' when a changed salary sits outside the grade's bracket: a reason is then needed. */
  outsideBracket(f: EmployeeForm): 'below' | 'above' | null {
    if (!f.gradeId || !this.changed(f)) return null;
    const s = bracketStatus(f.monthlyGross, this.bracketOf(f));
    return s === 'BELOW' ? 'below' : s === 'ABOVE' ? 'above' : null;
  }

  careerNote(c: CareerEvent): string { return [c.note, c.overrideReason, c.decidedByName].filter(x => !!x).join(' · '); }

  exitTooEarly(f: EmployeeForm): boolean { return !!f.exitDate && !!f.hireDate && f.exitDate < f.hireDate; }

  valid(f: EmployeeForm): boolean {
    return !!f.firstName.trim() && !!f.lastName.trim() && !!f.hireDate && !this.exitTooEarly(f) && (f.monthlyGross === null || Number(f.monthlyGross) >= 0)
      && (f.dependents === null || (Number.isInteger(Number(f.dependents)) && Number(f.dependents) >= 0 && Number(f.dependents) <= 6))
      && (!f.seniorityDate || !f.hireDate || f.seniorityDate <= f.hireDate)
      && f.allowances.every(a => !!a.label.trim() && Number(a.amount) > 0)
      && [f.cimrEmployeeRate, f.cimrEmployerRate].every(r => r === null || `${r}` === '' || (Number(r) >= 0 && Number(r) < 100))
      && [f.irHomeLoanInterest, f.irVoluntaryPension].every(v => v === null || `${v}` === '' || Number(v) >= 0)
      && ribValid(f.rib) && (f.weeklyHours === null || `${f.weeklyHours}` === '' || (Number(f.weeklyHours) > 0 && Number(f.weeklyHours) <= 80))
      && (f.workMode !== 'HYBRID' || (Number(f.remoteDays) >= 1 && Number(f.remoteDays) <= 6))
      && (f.housing !== 'BENEFIT' && f.housing !== 'ALLOWANCE' || Number(f.housingAmount) > 0)
      && (!this.outsideBracket(f) || !!f.bracketOverrideReason.trim());
  }

  save(f: EmployeeForm): void {
    const t = (s: string) => s.trim() || null;
    const body: EmployeeRequest = {
      firstName: f.firstName.trim(), lastName: f.lastName.trim(), cin: t(f.cin), cnssNumber: t(f.cnssNumber), jobTitle: t(f.jobTitle),
      department: t(f.department), contractType: f.contractType, hireDate: f.hireDate, exitDate: f.exitDate || null,
      monthlyGross: Math.round((Number(f.monthlyGross) || 0) * 100) / 100, costCenterId: f.costCenterId, email: t(f.email),
      phone: t(f.phone), notes: t(f.notes), dependents: Number(f.dependents) || 0, maritalStatus: f.maritalStatus,
      seniorityDate: f.seniorityDate || null,
      allowances: f.allowances.map(a => ({ label: a.label.trim(), amount: Math.round(Number(a.amount) * 100) / 100, taxable: a.taxable, cnssSubject: a.cnssSubject,
        inSeniorityBase: a.inSeniorityBase ?? a.taxable, inOvertimeBase: a.inOvertimeBase ?? a.taxable })),
      // Sent every time (0 clears): the API keeps them only when a request leaves all five out.
      cimrNumber: f.cimrNumber.trim(), cimrEmployeeRate: toFraction(f.cimrEmployeeRate) ?? 0, cimrEmployerRate: toFraction(f.cimrEmployerRate) ?? 0,
      irHomeLoanInterest: Number(f.irHomeLoanInterest) || 0, irVoluntaryPension: Number(f.irVoluntaryPension) || 0,
      profile: {
        address: t(f.address), rib: f.rib.replace(/\s/g, '') || null, bankName: t(f.bankName),
        weeklyHours: f.weeklyHours === null || `${f.weeklyHours}` === '' ? null : Number(f.weeklyHours),
        insuranceProvider: t(f.insuranceProvider), insuranceNumber: t(f.insuranceNumber), gradeId: f.gradeId, orgUnitId: f.orgUnitId,
        workMode: f.workMode, remoteDays: f.workMode === 'HYBRID' ? Number(f.remoteDays) : null, housing: f.housing,
        housingAmount: f.housing === 'BENEFIT' || f.housing === 'ALLOWANCE' ? Math.round(Number(f.housingAmount) * 100) / 100 : null,
        bracketOverrideReason: this.outsideBracket(f) ? f.bracketOverrideReason.trim() : null, changeNote: t(f.changeNote),
        timeBasis: f.timeBasis, schedule: f.schedule,
      },
    };
    this.busy.set(true);
    this.api.saveEmployee(body, f.id).subscribe({
      next: saved => {
        this.busy.set(false);
        this.form.set(null);
        this.employees.update(list => f.id ? list.map(e => e.id === saved.id ? saved : e) : [...list, saved]
          .sort((a, b) => (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName)));
        this.toast.show(this.i18n.t('nx.pr.saved', { name: `${saved.firstName} ${saved.lastName}` }), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  async remove(e: Employee): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.pr.confirmDelete', { name: `${e.firstName} ${e.lastName}` }),
      message: this.i18n.t('nx.pr.confirmDeleteText'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.removeEmployee(e.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.employees.update(list => list.filter(x => x.id !== e.id));
        this.toast.show(this.i18n.t('nx.pr.deleted'), { type: 'success' });
      },
      error: err => this.fail(err),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  /** Amount without the currency, for dense tables whose title names it. */
  amt(v: number | null | undefined): string { return new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0); }
  count(n: number): string { return integer(n); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }

  // ── Voice (new front end): the payroll.* commands act through these ──

  private findByName(name: string): Employee[] {
    const words = String(name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return this.employees().filter(e => words.every(w => `${e.firstName} ${e.lastName}`.toLowerCase().includes(w)));
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'payroll.employee.new': () => { if (this.canWrite()) this.openForm(); },
    'payroll.employee.find': (name: unknown) => {
      this.filter.set('all');
      this.query.set(String(name ?? ''));
      this.page.set(0);
      const found = this.findByName(String(name ?? ''));
      if (found.length === 1 && this.canWrite()) this.openForm(found[0]);
    },
    /** Opens the employee's profile on a tab (see PROFILE_TABS); 'new' starts a relative or qualification there. */
    'hr.profile.open': (name: unknown, tab: unknown, start: unknown) => {
      const found = this.findByName(String(name ?? ''));
      const t = (PROFILE_TABS.includes(String(tab) as ProfileTab) ? tab : 'identity') as ProfileTab;
      if (found.length === 1) this.openForm(found[0], t, start === 'new');
      else { this.filter.set('all'); this.query.set(String(name ?? '')); this.page.set(0); }
    },
    'payroll.employees.filter': (f: unknown) => this.setFilter((['active', 'left', 'all'].includes(String(f)) ? f : 'active') as EmployeeFilter),
    'payroll.employees.export': async () => {
      for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      this.exportXlsx();
    },
    'payroll.total': () => this.toast.show(this.i18n.t('nx.pr.v.total', { n: this.stats().active, amount: this.money(this.stats().gross) }), { type: 'info' }),
  }));
}
