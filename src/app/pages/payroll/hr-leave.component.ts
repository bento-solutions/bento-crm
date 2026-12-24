import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, forkJoin, of, switchMap } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { Employee, PayrollApi } from '../../services/domains/payroll.service';
import {
  AdjustmentKind, BalanceDetail, CalendarDay, CalendarRow, DOCUMENT_KINDS, DocumentKind, HrDocument, HrLeaveApi, LEAVE_KINDS,
  LEAVE_STATUSES, LeaveBalance, LeaveCalendar, LeaveKind, LeavePreview, LeaveRequest, LeaveSettings, LeaveStatus, LeaveSummary,
  LeaveType, PAID_BY, PaidBy, SickLeave, WEEK, WeekDay,
} from '../../services/domains/hr-leave.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { HrTimeMonthComponent } from './hr-time-month.component';
import { CellKind, calendarDays, cellKind, daysAway, fileSize, formatDays, matchByName, monthOf, shiftMonth, sortWeek } from './leave-core';
import { todayIso } from './time-core';

export type LeaveSection = 'requests' | 'calendar' | 'balances' | 'sick' | 'documents' | 'time' | 'accounts' | 'settings';
const SECTIONS: LeaveSection[] = ['requests', 'calendar', 'balances', 'sick', 'documents', 'time', 'accounts', 'settings'];

interface RequestForm { employeeId: string | null; typeId: string | null; startDate: string; endDate: string; reason: string; approve: boolean; overrideReason: string }
interface DecisionForm { req: LeaveRequest; action: 'approve' | 'refuse'; note: string; overrideReason: string; preview: LeavePreview | null }
interface AdjustForm { employeeId: string; name: string; kind: AdjustmentKind; onDate: string; days: number | null; reason: string }
interface SickForm { id?: string; employeeId: string | null; startDate: string; endDate: string; doctor: string; certificateReceivedOn: string; cnssFiledOn: string; documentId: string | null; note: string; file: File | null; locked: boolean }
interface DocForm { id?: string; employeeId: string | null; kind: DocumentKind; title: string; issuedOn: string; expiresOn: string; note: string; file: File | null }
interface TypeForm { id?: string; code: string; name: string; kind: LeaveKind; paidBy: PaidBy; usesBalance: boolean; maxDays: number | null; active: boolean; system: boolean }

const today = () => todayIso();
const orNull = (s: string | null | undefined) => (s ?? '').trim() || null;

/**
 * Payroll → HR management (HR plan step 3): leave requests and their approval (HR for now, managers in step 4), the team
 * calendar, paid-leave balances, sick leave (waiting days, CNSS days, certificate and filing deadline), each employee's
 * documents (kept in the drive, HR only) and the settings (working week, sick-pay policy, holidays, leave types).
 * HR_READ to see, HR_WRITE to change.
 */
@Component({
  selector: 'app-hr-leave',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent, HrTimeMonthComponent],
  styles: [`
    .cal { border-collapse: separate; border-spacing: 2px; }
    .cal th { font-weight: 500; font-size: 11px; color: var(--color-secondary); text-align: center; min-width: 24px; }
    .cal td.c { height: 24px; min-width: 24px; border-radius: 5px; }
    .c-rest { background: var(--color-tile); }
    .c-holiday { background: var(--color-axis); }
    .c-leave { background: var(--color-primary); }
    .c-pending { background: repeating-linear-gradient(135deg, var(--color-primary) 0 4px, transparent 4px 8px); outline: 1px solid var(--color-primary); outline-offset: -1px; }
    .c-sick { background: var(--color-neg-bg); outline: 1px solid var(--color-neg); outline-offset: -1px; }
    .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-inline-end: 4px; }
  `],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="'' + (summary()?.pending ?? 0)" [label]="'nx.lv.kpi.pending' | translate" [loading]="loading()" [selected]="section() === 'requests'" [clickable]="true" (pick)="setSection('requests')" />
      <app-kpi-card [value]="'' + (summary()?.absentToday ?? 0)" [label]="'nx.lv.kpi.absent' | translate" [loading]="loading()" [selected]="section() === 'calendar'" [clickable]="true" (pick)="setSection('calendar')" />
      <app-kpi-card [value]="'' + (summary()?.sickActive ?? 0)" [label]="'nx.lv.kpi.sick' | translate: { n: summary()?.cnssToFile ?? 0 }" [loading]="loading()" [selected]="section() === 'sick'" [clickable]="true" (pick)="setSection('sick')" />
      <app-kpi-card [value]="'' + (summary()?.documentsExpiring ?? 0)" [label]="'nx.lv.kpi.docs' | translate" [loading]="loading()" [selected]="section() === 'documents'" [clickable]="true" (pick)="openDocuments(null, true)" />
    </div>

    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-center gap-2 px-2">
        <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[940px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="setSection($any($event))" />
        @switch (section()) {
          @case ('requests') {
            <select class="field h-9 w-40" name="lv-status" [attr.aria-label]="'nx.lv.col.status' | translate" [ngModel]="status()" (ngModelChange)="status.set($event)">
              <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
              @for (s of statuses; track s) { <option [ngValue]="s">{{ ('nx.lv.status.' + s) | translate }}</option> }
            </select>
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" (click)="openRequest()"><app-icon name="add" [size]="18" />{{ 'nx.lv.req.new' | translate }}</button> }
          }
          @case ('calendar') {
            <div class="ms-auto flex items-center gap-1">
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(-1)" [attr.aria-label]="'nx.lv.cal.prev' | translate"><app-icon name="chevron_left" [size]="18" /></button>
              <input type="month" class="field num h-9 w-40" name="lv-month" [ngModel]="month()" (ngModelChange)="setMonth($event)" [attr.aria-label]="'nx.lv.cal.month' | translate" />
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(1)" [attr.aria-label]="'nx.lv.cal.next' | translate"><app-icon name="chevron_right" [size]="18" /></button>
            </div>
          }
          @case ('balances') {
            <label class="ms-auto flex items-center gap-2 text-[13px]">{{ 'nx.lv.bal.asOf' | translate }}
              <input type="date" class="field num h-9 w-40" name="lv-asof" [ngModel]="asOf()" (ngModelChange)="setAsOf($event)" /></label>
          }
          @case ('sick') {
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" (click)="openSick()"><app-icon name="add" [size]="18" />{{ 'nx.lv.sick.new' | translate }}</button> }
          }
          @case ('documents') {
            <select class="field h-9 w-48" name="doc-emp" [attr.aria-label]="'nx.pr.col.name' | translate" [ngModel]="docEmployee()" (ngModelChange)="docEmployee.set($event)">
              <option [ngValue]="null">{{ 'nx.lv.doc.allStaff' | translate }}</option>
              @for (e of activeEmployees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
            </select>
            <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="doc-exp" [ngModel]="onlyExpiring()" (ngModelChange)="onlyExpiring.set($event)" />{{ 'nx.lv.doc.onlyExpiring' | translate }}</label>
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" (click)="openDocument()"><app-icon name="upload" [size]="18" />{{ 'nx.lv.doc.new' | translate }}</button> }
          }
        }
      </div>

      <div class="mt-3">
        @switch (section()) {
          <!-- ── Leave requests ── -->
          @case ('requests') {
            @if (!shownRequests().length) {
              @if (!loading()) { <app-empty-state icon="beach_access" [title]="'nx.lv.req.emptyTitle' | translate" [text]="'nx.lv.req.emptyText' | translate" /> }
            } @else {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.col.type' | translate }}</th><th>{{ 'nx.lv.col.dates' | translate }}</th>
                    <th class="text-end">{{ 'nx.lv.col.days' | translate }}</th><th>{{ 'nx.lv.col.manager' | translate }}</th><th>{{ 'nx.lv.col.status' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (r of shownRequests(); track r.id) {
                      <tr>
                        <td><div class="font-medium">{{ r.employeeName }}</div>@if (r.unitName) { <div class="text-[12px] text-secondary">{{ r.unitName }}</div> }</td>
                        <td>{{ r.typeName }}@if (r.paidBy !== 'EMPLOYER') { <span class="chip chip-neutral ms-1">{{ ('nx.lv.paidBy.' + r.paidBy) | translate }}</span> }</td>
                        <td class="num whitespace-nowrap">{{ date(r.startDate) }} → {{ date(r.endDate) }}</td>
                        <td class="t-num">{{ days(r.days) }}</td>
                        <td>{{ r.managerName || '—' }}</td>
                        <td>
                          <span class="chip" [class.chip-pos]="r.status === 'APPROVED'" [class.chip-axis]="r.status === 'PENDING'" [class.chip-neg]="r.status === 'REFUSED'" [class.chip-neutral]="r.status === 'CANCELLED'">{{ ('nx.lv.status.' + r.status) | translate }}</span>
                          @if (r.overrideReason) { <div class="mt-0.5 max-w-[220px] truncate text-[12px] text-secondary" [title]="r.overrideReason">{{ r.overrideReason }}</div> }
                          @if (r.locked) { <div class="text-[12px] text-secondary">{{ 'nx.lv.locked' | translate }}</div> }
                        </td>
                        <td class="whitespace-nowrap text-end">
                          @if (canWrite() && !r.locked) {
                            @if (r.status === 'PENDING') {
                              <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openDecision(r, 'approve')">{{ 'nx.lv.req.approve' | translate }}</button>
                              <button type="button" class="btn btn-white btn-sm ms-1" [disabled]="busy()" (click)="openDecision(r, 'refuse')">{{ 'nx.lv.req.refuse' | translate }}</button>
                            }
                            @if (r.status === 'PENDING' || r.status === 'APPROVED') {
                              <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="cancelRequest(r)" [attr.aria-label]="'nx.lv.req.cancel' | translate" [title]="'nx.lv.req.cancel' | translate"><app-icon name="block" [size]="16" /></button>
                            }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.lv.req.hint' | translate }}</p>
          }

          <!-- ── Team calendar ── -->
          @case ('calendar') {
            @if (calendar(); as c) {
              @if (!c.rows.length) {
                <app-empty-state icon="calendar_month" [title]="'nx.lv.cal.emptyTitle' | translate" [text]="''" />
              } @else {
                <div class="hscroll px-2 pb-2">
                  <table class="cal">
                    <thead><tr>
                      <th class="!text-start">{{ 'nx.pr.col.name' | translate }}</th>
                      @for (d of c.days; track d.date) { <th [title]="d.holiday || ''">{{ dayNum(d) }}<div class="text-[10px] font-normal">{{ dayLetter(d) }}</div></th> }
                      <th>{{ 'nx.lv.cal.away' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (r of c.rows; track r.employeeId) {
                        <tr>
                          <td class="whitespace-nowrap pe-3 text-[13px]"><span class="font-medium">{{ r.name }}</span>@if (r.unitName) { <span class="text-[12px] text-secondary"> · {{ r.unitName }}</span> }</td>
                          @for (d of c.days; track d.date) {
                            <td class="c" [class]="'c ' + cellClass(r, d)" [title]="cellTitle(r, d)"></td>
                          }
                          <td class="num text-center text-[13px]">{{ away(r, c.days) }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <div class="mt-2 flex flex-wrap gap-4 px-2 text-[12px] text-secondary">
                  <span><i class="sw c-leave"></i>{{ 'nx.lv.cal.leave' | translate }}</span>
                  <span><i class="sw c-pending"></i>{{ 'nx.lv.cal.pending' | translate }}</span>
                  <span><i class="sw c-sick"></i>{{ 'nx.lv.cal.sick' | translate }}</span>
                  <span><i class="sw c-holiday"></i>{{ 'nx.lv.cal.holiday' | translate }}</span>
                  <span><i class="sw c-rest"></i>{{ 'nx.lv.cal.rest' | translate }}</span>
                </div>
              }
            }
          }

          <!-- ── Balances ── -->
          @case ('balances') {
            @if (!balances().length) {
              @if (!loading()) { <app-empty-state icon="event_available" [title]="'nx.lv.bal.emptyTitle' | translate" [text]="''" /> }
            } @else {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.bal.hired' | translate }}</th>
                    <th class="text-end">{{ 'nx.lv.bal.opening' | translate }}</th><th class="text-end">{{ 'nx.lv.bal.accrued' | translate }}</th>
                    <th class="text-end">{{ 'nx.lv.bal.adjustments' | translate }}</th><th class="text-end">{{ 'nx.lv.bal.taken' | translate }}</th>
                    <th class="text-end">{{ 'nx.lv.bal.planned' | translate }}</th><th class="text-end">{{ 'nx.lv.bal.balance' | translate }}</th>
                    <th class="text-end">{{ 'nx.lv.bal.right' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (b of balances(); track b.employeeId) {
                      <tr>
                        <td><div class="font-medium">{{ b.employeeName }}</div>
                          @if (!b.eligible) { <div class="text-[12px] text-secondary">{{ 'nx.lv.bal.notEligible' | translate }}</div> }
                          @if (b.pendingDays) { <div class="text-[12px] text-secondary">{{ 'nx.lv.bal.pending' | translate: { n: b.pendingDays } }}</div> }</td>
                        <td class="num t-muted">{{ date(b.hireDate) }}</td>
                        <td class="t-num">{{ days(b.opening) }}</td>
                        <td class="t-num">{{ days(b.accrued) }}</td>
                        <td class="t-num">{{ days(b.adjustments) }}</td>
                        <td class="t-num">{{ days(b.taken) }}</td>
                        <td class="t-num">{{ days(b.planned) }}</td>
                        <td class="t-num font-semibold" [class.text-neg]="b.balance < 0">{{ days(b.balance) }}</td>
                        <td class="t-num t-muted">{{ days(b.annualRight) }}</td>
                        <td class="whitespace-nowrap text-end">
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openBalance(b)" [attr.aria-label]="'nx.lv.bal.detail' | translate" [title]="'nx.lv.bal.detail' | translate"><app-icon name="list" [size]="16" /></button>
                          @if (canWrite()) { <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="openAdjust(b)" [attr.aria-label]="'nx.lv.adj.new' | translate" [title]="'nx.lv.adj.new' | translate"><app-icon name="tune" [size]="16" /></button> }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.lv.bal.hint' | translate: rulesParams() }}</p>
          }

          <!-- ── Sick leave ── -->
          @case ('sick') {
            @if (!sick().length) {
              @if (!loading()) { <app-empty-state icon="medical_services" [title]="'nx.lv.sick.emptyTitle' | translate" [text]="'nx.lv.sick.emptyText' | translate" /> }
            } @else {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.col.dates' | translate }}</th><th class="text-end">{{ 'nx.lv.col.days' | translate }}</th>
                    <th>{{ 'nx.lv.sick.split' | translate }}</th><th>{{ 'nx.lv.sick.certificate' | translate }}</th><th>{{ 'nx.lv.sick.cnss' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (s of sick(); track s.id) {
                      <tr [class.opacity-60]="s.status === 'CANCELLED'">
                        <td><div class="font-medium">{{ s.employeeName }}</div>
                          @if (s.extendsId) { <div class="text-[12px] text-secondary">{{ 'nx.lv.sick.extension' | translate: { date: date(s.sicknessStart) } }}</div> }
                          @if (s.status === 'CANCELLED') { <span class="chip chip-neutral">{{ 'nx.lv.status.CANCELLED' | translate }}</span> }</td>
                        <td class="num whitespace-nowrap">{{ date(s.startDate) }} → {{ date(s.endDate) }}</td>
                        <td class="t-num">{{ s.days }}</td>
                        <td class="text-[13px]">
                          @if (s.waitingDays) { <div>{{ (s.waitingDaysPaid ? 'nx.lv.sick.waitingPaid' : 'nx.lv.sick.waitingUnpaid') | translate: { n: s.waitingDays } }}</div> }
                          @if (s.cnssDays) { <div>{{ (s.salaryMaintained ? 'nx.lv.sick.cnssMaintained' : 'nx.lv.sick.cnssDays') | translate: { n: s.cnssDays } }}</div> }
                        </td>
                        <td class="text-[13px]">
                          @if (s.certificateReceivedOn) { <div>{{ 'nx.lv.sick.received' | translate: { date: date(s.certificateReceivedOn) } }}</div> }
                          @if (s.documentId) { <button type="button" class="link text-[12px]" (click)="viewDocument(s.documentId)">{{ s.documentTitle || ('nx.lv.doc.view' | translate) }}</button> }
                          @if (has(s, 'CERTIFICATE_MISSING')) { <div class="field-error">{{ 'nx.lv.sick.w.CERTIFICATE_MISSING' | translate: rulesParams() }}</div> }
                        </td>
                        <td class="text-[13px]">
                          @if (s.cnssFiledOn) { <div>{{ 'nx.lv.sick.filed' | translate: { date: date(s.cnssFiledOn) } }}</div> }
                          @else if (s.cnssDeadline && s.cnssDays && !s.extendsId) { <div class="num">{{ 'nx.lv.sick.deadline' | translate: { date: date(s.cnssDeadline) } }}</div> }
                          @if (has(s, 'CNSS_LATE')) { <div class="field-error">{{ 'nx.lv.sick.w.CNSS_LATE' | translate }}</div> }
                          @if (has(s, 'OVER_52_WEEKS')) { <div class="field-error">{{ 'nx.lv.sick.w.OVER_52_WEEKS' | translate }}</div> }
                        </td>
                        <td class="whitespace-nowrap text-end">
                          @if (canWrite() && s.status === 'ACTIVE') {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openSick(s)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                            @if (!s.locked) {
                              <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="extendSick(s)" [attr.aria-label]="'nx.lv.sick.extend' | translate" [title]="'nx.lv.sick.extend' | translate"><app-icon name="update" [size]="16" /></button>
                              <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="cancelSick(s)" [attr.aria-label]="'nx.lv.req.cancel' | translate" [title]="'nx.lv.req.cancel' | translate"><app-icon name="block" [size]="16" /></button>
                            }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.lv.sick.hint' | translate: rulesParams() }}</p>
          }

          <!-- ── Documents ── -->
          @case ('documents') {
            @if (!shownDocuments().length) {
              @if (!loading()) { <app-empty-state icon="folder_shared" [title]="'nx.lv.doc.emptyTitle' | translate" [text]="'nx.lv.doc.emptyText' | translate" /> }
            } @else {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.doc.kind' | translate }}</th><th>{{ 'nx.lv.doc.title' | translate }}</th>
                    <th>{{ 'nx.lv.doc.issued' | translate }}</th><th>{{ 'nx.lv.doc.expires' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (d of shownDocuments(); track d.id) {
                      <tr>
                        <td class="font-medium">{{ d.employeeName }}</td>
                        <td>{{ ('nx.lv.doc.k.' + d.kind) | translate }}</td>
                        <td><div>{{ d.title }}</div><div class="text-[12px] text-secondary">{{ d.fileName }} · {{ size(d.sizeBytes) }}</div></td>
                        <td class="num t-muted">{{ date(d.issuedOn) }}</td>
                        <td class="num">{{ date(d.expiresOn) }}
                          @if (d.expiry) { <span class="chip ms-1" [class.chip-neg]="d.expiry === 'EXPIRED'" [class.chip-axis]="d.expiry === 'SOON'">{{ ('nx.lv.doc.' + d.expiry) | translate }}</span> }</td>
                        <td class="whitespace-nowrap text-end">
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="viewDocument(d.id)" [attr.aria-label]="'nx.lv.doc.view' | translate" [title]="'nx.lv.doc.view' | translate"><app-icon name="visibility" [size]="16" /></button>
                          <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="downloadDocument(d)" [attr.aria-label]="'nx.lv.doc.download' | translate" [title]="'nx.lv.doc.download' | translate"><app-icon name="download" [size]="16" /></button>
                          @if (canWrite()) {
                            <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="openDocument(d)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                            <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="removeDocument(d)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.lv.doc.hint' | translate }}</p>
          }

          <!-- ── Settings ── -->
          <!-- ── Time (step 4): the month's validated weeks, confirmed by HR for payroll ── -->
          @case ('time') { <app-hr-time-month view="time" /> }
          <!-- ── Employee accounts (step 4) ── -->
          @case ('accounts') { <app-hr-time-month view="accounts" /> }
          @case ('settings') {
            @if (settings(); as s) {
              <div class="grid gap-3 px-2 min-[1000px]:grid-cols-2">
                <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy() || !canWrite()">
                  <h3 class="text-[14px] font-semibold">{{ 'nx.lv.set.week' | translate }}</h3>
                  <div class="flex flex-wrap gap-2">
                    @for (d of week; track d) {
                      <label class="flex items-center gap-1.5 text-[13px]"><input type="checkbox" [name]="'wd-' + d" [ngModel]="weekDraft().includes(d)" (ngModelChange)="toggleDay(d, $event)" />{{ ('nx.lv.day.' + d) | translate }}</label>
                    }
                  </div>
                  <h3 class="mt-2 text-[14px] font-semibold">{{ 'nx.lv.set.sickPolicy' | translate }}</h3>
                  <label class="flex items-start gap-2 text-[13px]"><input type="checkbox" class="mt-0.5" name="set-wait" [ngModel]="waitingDraft()" (ngModelChange)="waitingDraft.set($event)" />
                    <span>{{ 'nx.lv.set.waitingPaid' | translate }}<span class="block text-[12px] text-secondary">{{ 'nx.lv.set.waitingPaidHint' | translate }}</span></span></label>
                  <label class="flex items-start gap-2 text-[13px]"><input type="checkbox" class="mt-0.5" name="set-maint" [ngModel]="maintainedDraft()" (ngModelChange)="maintainedDraft.set($event)" />
                    <span>{{ 'nx.lv.set.maintained' | translate }}<span class="block text-[12px] text-secondary">{{ 'nx.lv.set.maintainedHint' | translate }}</span></span></label>
                  @if (canWrite()) {
                    <div class="flex justify-end"><button type="button" class="btn btn-black" [disabled]="!weekDraft().length" (click)="saveSettings()">{{ 'nx.lv.set.save' | translate }}</button></div>
                  }
                </fieldset>

                <div class="card grid min-w-0 content-start gap-2 p-4">
                  <h3 class="text-[14px] font-semibold">{{ 'nx.lv.set.rules' | translate }}</h3>
                  <ul class="grid gap-1 text-[13px]">
                    <li>{{ 'nx.lv.rule.accrual' | translate: rulesParams() }} <span class="text-[12px] text-secondary">— art. 231</span></li>
                    <li>{{ 'nx.lv.rule.seniority' | translate: rulesParams() }} <span class="text-[12px] text-secondary">— art. 232</span></li>
                    <li>{{ 'nx.lv.rule.eligibility' | translate: rulesParams() }} <span class="text-[12px] text-secondary">— art. 231</span></li>
                    <li>{{ 'nx.lv.rule.counted' | translate }} <span class="text-[12px] text-secondary">— art. 236, 235</span></li>
                    <li>{{ 'nx.lv.rule.waiting' | translate: rulesParams() }} <span class="text-[12px] text-secondary">— dahir 1-72-184 art. 34–35</span></li>
                    <li>{{ 'nx.lv.rule.certificate' | translate: rulesParams() }} <span class="text-[12px] text-secondary">— art. 271 ; dahir art. 33</span></li>
                  </ul>
                  <p class="text-[12px] text-secondary">{{ 'nx.lv.set.rulesHint' | translate }}</p>
                </div>

                <div class="card grid min-w-0 content-start gap-2 p-4">
                  <div class="flex items-center gap-2"><h3 class="me-auto text-[14px] font-semibold">{{ 'nx.lv.set.holidays' | translate }}</h3></div>
                  @if (canWrite()) {
                    <div class="flex flex-wrap items-end gap-2">
                      <input type="date" class="field num h-9 w-40" name="hol-day" [(ngModel)]="holidayDay" [attr.aria-label]="'nx.lv.hol.day' | translate" />
                      <input class="field h-9 min-w-0 flex-1" name="hol-name" maxlength="120" [(ngModel)]="holidayName" [placeholder]="'nx.lv.hol.name' | translate" />
                      <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !holidayDay || !holidayName.trim()" (click)="addHoliday()">{{ 'nx.lv.hol.add' | translate }}</button>
                    </div>
                  }
                  @if (!s.holidays.length) { <p class="text-[13px] text-secondary">{{ 'nx.lv.hol.empty' | translate }}</p> }
                  <ul class="grid gap-1">
                    @for (h of s.holidays; track h.id) {
                      <li class="flex items-center gap-2 text-[13px]"><span class="num w-24 t-muted">{{ date(h.day) }}</span><span class="me-auto">{{ h.name }}</span>
                        @if (canWrite()) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy()" (click)="removeHoliday(h.id)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }</li>
                    }
                  </ul>
                  <p class="text-[12px] text-secondary">{{ 'nx.lv.hol.hint' | translate }}</p>
                </div>

                <div class="card grid min-w-0 content-start gap-2 p-4">
                  <div class="flex items-center gap-2"><h3 class="me-auto text-[14px] font-semibold">{{ 'nx.lv.set.types' | translate }}</h3>
                    @if (canWrite()) { <button type="button" class="btn btn-white btn-sm" (click)="openType()"><app-icon name="add" [size]="16" />{{ 'nx.lv.type.new' | translate }}</button> }</div>
                  <table class="ptable">
                    <thead><tr><th>{{ 'nx.lv.type.name' | translate }}</th><th>{{ 'nx.lv.type.paidBy' | translate }}</th><th class="text-end">{{ 'nx.lv.type.max' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th></tr></thead>
                    <tbody>
                      @for (t of types(); track t.id) {
                        <tr [class.opacity-60]="!t.active">
                          <td><div>{{ t.name }} @if (!t.active) { <span class="chip chip-neutral ms-1">{{ 'nx.lv.type.inactive' | translate }}</span> }</div>
                            @if (t.sourceRef) { <div class="text-[11px] text-secondary">{{ t.sourceRef }}</div> }</td>
                          <td class="text-[13px]">{{ ('nx.lv.paidBy.' + t.paidBy) | translate }}@if (t.usesBalance) { · {{ 'nx.lv.type.balance' | translate }} }</td>
                          <td class="t-num">{{ t.maxDays != null ? days(t.maxDays) : '—' }}</td>
                          <td class="whitespace-nowrap text-end">@if (canWrite()) {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openType(t)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                            @if (t.active) { <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="removeType(t)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
                          }</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
          }
        }
      </div>
    </section>

    <!-- ── New leave request: preview (days, balance, what needs a reason), then save or approve at once ── -->
    @if (reqForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.lv.req.new' | translate" [width]="620" [closeLabel]="'nx.pr.cancel' | translate" (closed)="reqForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.pr.col.name' | translate }} *</span>
            <select class="field" name="r-emp" [(ngModel)]="f.employeeId" (ngModelChange)="refreshPreview(f)">
              <option [ngValue]="null">—</option>
              @for (e of activeEmployees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.col.type' | translate }} *</span>
            <select class="field" name="r-type" [(ngModel)]="f.typeId" (ngModelChange)="refreshPreview(f)">
              <option [ngValue]="null">—</option>
              @for (t of activeTypes(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.req.from' | translate }} *</span>
            <input type="date" class="field num" name="r-from" [(ngModel)]="f.startDate" (ngModelChange)="startChanged(f)" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.req.to' | translate }} *</span>
            <input type="date" class="field num" name="r-to" [min]="f.startDate" [(ngModel)]="f.endDate" (ngModelChange)="refreshPreview(f)" /></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.lv.req.reason' | translate }}</span>
            <input class="field" name="r-reason" maxlength="500" [(ngModel)]="f.reason" /></label>
          <label class="flex items-center gap-2 text-[13px] min-[640px]:col-span-2"><input type="checkbox" name="r-approve" [(ngModel)]="f.approve" />{{ 'nx.lv.req.approveNow' | translate }}</label>
        </fieldset>
        @if (preview(); as p) {
          <div class="card mt-2 grid gap-1.5 p-4 text-[13px]">
            <div class="flex flex-wrap items-baseline gap-2">
              <b>{{ 'nx.lv.req.previewDays' | translate: { n: p.days, cal: p.calendarDays } }}</b>
              @if (p.balanceBefore != null) { <span class="ms-auto num">{{ 'nx.lv.req.previewBalance' | translate: { before: days(p.balanceBefore), after: days(p.balanceAfter) } }}</span> }
            </div>
            @if (p.managerName) { <div class="text-secondary">{{ 'nx.lv.req.manager' | translate: { name: p.managerName } }}</div> }
            @for (w of p.warnings; track w) { <div class="field-error">{{ ('nx.lv.w.' + w) | translate: rulesParams() }}</div> }
            @if (f.approve && p.warnings.length) {
              <label class="block"><span class="field-label">{{ 'nx.lv.req.override' | translate }} *</span>
                <input class="field" name="r-override" maxlength="500" [(ngModel)]="f.overrideReason" /></label>
            }
          </div>
        }
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="reqForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !preview() || (f.approve && !!preview()?.warnings?.length && !f.overrideReason.trim())" (click)="saveRequest(f)">
            {{ (f.approve ? 'nx.lv.req.saveApproved' : 'nx.lv.req.save') | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Approve or refuse ── -->
    @if (decision(); as d) {
      <app-dialog [open]="true" [title]="(d.action === 'approve' ? 'nx.lv.req.approveTitle' : 'nx.lv.req.refuseTitle') | translate: { name: d.req.employeeName }" [width]="560" [closeLabel]="'nx.pr.cancel' | translate" (closed)="decision.set(null)">
        <div class="card grid gap-2 p-4 text-[13px]">
          <div><b>{{ d.req.typeName }}</b> · <span class="num">{{ date(d.req.startDate) }} → {{ date(d.req.endDate) }}</span> · {{ 'nx.lv.req.daysN' | translate: { n: days(d.req.days) } }}</div>
          @if (d.req.reason) { <div class="text-secondary">{{ d.req.reason }}</div> }
          @if (d.action === 'approve' && d.preview; as p) {
            @if (p.balanceBefore != null) { <div class="num">{{ 'nx.lv.req.previewBalance' | translate: { before: days(p.balanceBefore), after: days(p.balanceAfter) } }}</div> }
            @for (w of p.warnings; track w) { <div class="field-error">{{ ('nx.lv.w.' + w) | translate: rulesParams() }}</div> }
            @if (p.warnings.length) {
              <label class="block"><span class="field-label">{{ 'nx.lv.req.override' | translate }} *</span>
                <input class="field" name="d-override" maxlength="500" [(ngModel)]="d.overrideReason" /></label>
            }
          }
          <label class="block"><span class="field-label">{{ 'nx.lv.req.note' | translate }}</span>
            <input class="field" name="d-note" maxlength="500" [(ngModel)]="d.note" /></label>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="decision.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || (d.action === 'approve' && (!d.preview || (!!d.preview.warnings.length && !d.overrideReason.trim())))" (click)="decide(d)">
            {{ (d.action === 'approve' ? 'nx.lv.req.approve' : 'nx.lv.req.refuse') | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Balance detail ── -->
    @if (detail(); as b) {
      <app-dialog [open]="true" [title]="b.balance.employeeName" [width]="680" [closeLabel]="'nx.common.close' | translate" (closed)="detail.set(null)">
        <div class="card grid gap-1 p-4 text-[13px]">
          <div class="num">{{ 'nx.lv.bal.formula' | translate: { opening: days(b.balance.opening), accrued: days(b.balance.accrued), adj: days(b.balance.adjustments), taken: days(b.balance.taken), planned: days(b.balance.planned), balance: days(b.balance.balance) } }}</div>
          @if (b.balance.accrualFrom) { <div class="text-secondary">{{ 'nx.lv.bal.accrualFrom' | translate: { date: date(b.balance.accrualFrom) } }}</div> }
        </div>
        @if (b.adjustments.length) {
          <h4 class="mt-3 px-1 text-[13px] font-semibold">{{ 'nx.lv.adj.title' | translate }}</h4>
          <table class="ptable"><tbody>
            @for (a of b.adjustments; track a.id) {
              <tr><td class="num">{{ date(a.onDate) }}</td><td>{{ ('nx.lv.adj.' + a.kind) | translate }}</td><td class="t-num">{{ days(a.days) }}</td><td class="text-[13px]">{{ a.reason }}</td>
                <td class="text-end">@if (canWrite()) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy()" (click)="removeAdjustment(a.id)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }</td></tr>
            }
          </tbody></table>
        }
        @if (b.requests.length) {
          <h4 class="mt-3 px-1 text-[13px] font-semibold">{{ 'nx.lv.bal.leaves' | translate }}</h4>
          <table class="ptable"><tbody>
            @for (r of b.requests; track r.id) {
              <tr><td class="num whitespace-nowrap">{{ date(r.startDate) }} → {{ date(r.endDate) }}</td><td>{{ r.typeName }}</td><td class="t-num">{{ days(r.days) }}</td>
                <td><span class="chip" [class.chip-pos]="r.status === 'APPROVED'" [class.chip-axis]="r.status === 'PENDING'" [class.chip-neutral]="r.status !== 'APPROVED' && r.status !== 'PENDING'">{{ ('nx.lv.status.' + r.status) | translate }}</span></td></tr>
            }
          </tbody></table>
        }
      </app-dialog>
    }

    <!-- ── Opening balance or adjustment ── -->
    @if (adjForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.lv.adj.newFor' | translate: { name: f.name }" [width]="520" [closeLabel]="'nx.pr.cancel' | translate" (closed)="adjForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[520px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.lv.adj.kind' | translate }}</span>
            <select class="field" name="a-kind" [(ngModel)]="f.kind">
              <option value="OPENING">{{ 'nx.lv.adj.OPENING' | translate }}</option><option value="ADJUSTMENT">{{ 'nx.lv.adj.ADJUSTMENT' | translate }}</option>
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.adj.on' | translate }} *</span>
            <input type="date" class="field num" name="a-on" [(ngModel)]="f.onDate" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.adj.days' | translate }} *</span>
            <input type="number" step="0.5" class="field num" name="a-days" [(ngModel)]="f.days" /></label>
          <label class="block min-[520px]:col-span-2"><span class="field-label">{{ 'nx.lv.adj.reason' | translate }} *</span>
            <input class="field" name="a-reason" maxlength="500" [(ngModel)]="f.reason" /></label>
          <p class="text-[12px] text-secondary min-[520px]:col-span-2">{{ (f.kind === 'OPENING' ? 'nx.lv.adj.openingHint' : 'nx.lv.adj.adjustHint') | translate }}</p>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="adjForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || f.days === null || $any(f.days) === '' || !f.onDate || !f.reason.trim()" (click)="saveAdjust(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Sick leave: dates, certificate (file), CNSS filing ── -->
    @if (sickForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.lv.sick.edit' : 'nx.lv.sick.new') | translate" [width]="620" [closeLabel]="'nx.pr.cancel' | translate" (closed)="sickForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.pr.col.name' | translate }} *</span>
            <select class="field" name="s-emp" [(ngModel)]="f.employeeId" [disabled]="!!f.id">
              <option [ngValue]="null">—</option>
              @for (e of activeEmployees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.req.from' | translate }} *</span>
            <input type="date" class="field num" name="s-from" [disabled]="f.locked" [(ngModel)]="f.startDate" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.req.to' | translate }} *</span>
            <input type="date" class="field num" name="s-to" [disabled]="f.locked" [min]="f.startDate" [(ngModel)]="f.endDate" />
            <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.lv.sick.calDays' | translate: { n: calDays(f.startDate, f.endDate) } }}</span></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.sick.doctor' | translate }}</span>
            <input class="field" name="s-doc" maxlength="160" [(ngModel)]="f.doctor" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.sick.certReceived' | translate }}</span>
            <input type="date" class="field num" name="s-cert" [(ngModel)]="f.certificateReceivedOn" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.sick.cnssFiled' | translate }}</span>
            <input type="date" class="field num" name="s-cnss" [(ngModel)]="f.cnssFiledOn" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.sick.file' | translate }}</span>
            <input type="file" class="field" name="s-file" accept="application/pdf,image/*" (change)="pickFile(f, $event)" />
            @if (f.documentId && !f.file) { <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.lv.sick.fileKept' | translate }}</span> }</label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.lv.sick.note' | translate }}</span>
            <input class="field" name="s-note" maxlength="500" [(ngModel)]="f.note" /></label>
          @if (f.locked) { <p class="text-[12px] text-secondary min-[640px]:col-span-2">{{ 'nx.lv.sick.lockedHint' | translate }}</p> }
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="sickForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.employeeId || !f.startDate || !f.endDate || f.endDate < f.startDate" (click)="saveSick(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Employee document ── -->
    @if (docForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.lv.doc.edit' : 'nx.lv.doc.new') | translate" [width]="600" [closeLabel]="'nx.pr.cancel' | translate" (closed)="docForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[600px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.pr.col.name' | translate }} *</span>
            <select class="field" name="d-emp" [(ngModel)]="f.employeeId" [disabled]="!!f.id">
              <option [ngValue]="null">—</option>
              @for (e of activeEmployees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.doc.kind' | translate }} *</span>
            <select class="field" name="d-kind" [(ngModel)]="f.kind">
              @for (k of docKinds; track k) { <option [value]="k">{{ ('nx.lv.doc.k.' + k) | translate }}</option> }
            </select></label>
          @if (!f.id) {
            <label class="block min-[600px]:col-span-2"><span class="field-label">{{ 'nx.lv.doc.file' | translate }} *</span>
              <input type="file" class="field" name="d-file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.txt" (change)="pickFile(f, $event)" /></label>
          }
          <label class="block min-[600px]:col-span-2"><span class="field-label">{{ 'nx.lv.doc.title' | translate }}</span>
            <input class="field" name="d-title" maxlength="160" [(ngModel)]="f.title" [placeholder]="f.file?.name ?? ''" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.doc.issued' | translate }}</span>
            <input type="date" class="field num" name="d-issued" [(ngModel)]="f.issuedOn" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.doc.expires' | translate }}</span>
            <input type="date" class="field num" name="d-expires" [(ngModel)]="f.expiresOn" /></label>
          <label class="block min-[600px]:col-span-2"><span class="field-label">{{ 'nx.lv.sick.note' | translate }}</span>
            <input class="field" name="d-note" maxlength="500" [(ngModel)]="f.note" /></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="docForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.employeeId || (!f.id && !f.file) || (!f.id ? false : !f.title.trim())" (click)="saveDocument(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Leave type ── -->
    @if (typeForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.lv.type.edit' : 'nx.lv.type.new') | translate" [width]="560" [closeLabel]="'nx.pr.cancel' | translate" (closed)="typeForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[560px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.lv.type.code' | translate }} *</span>
            <input class="field num" name="t-code" maxlength="30" [disabled]="f.system || !!f.id" [(ngModel)]="f.code" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.type.name' | translate }} *</span>
            <input class="field" name="t-name" maxlength="120" [(ngModel)]="f.name" /></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.type.kind' | translate }}</span>
            <select class="field" name="t-kind" [disabled]="f.system" [(ngModel)]="f.kind" (ngModelChange)="f.kind === 'UNPAID' ? f.paidBy = 'NONE' : null">
              @for (k of typeKinds(f); track k) { <option [value]="k">{{ ('nx.lv.kind.' + k) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.type.paidBy' | translate }}</span>
            <select class="field" name="t-paid" [disabled]="f.system || f.kind === 'UNPAID'" [(ngModel)]="f.paidBy">
              @for (p of paidBy; track p) { <option [value]="p">{{ ('nx.lv.paidBy.' + p) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.lv.type.max' | translate }}</span>
            <input type="number" min="0" step="0.5" class="field num" name="t-max" [(ngModel)]="f.maxDays" /></label>
          <label class="flex items-center gap-2 self-end pb-2 text-[13px]"><input type="checkbox" name="t-active" [(ngModel)]="f.active" />{{ 'nx.lv.type.active' | translate }}</label>
          @if (f.system) { <p class="text-[12px] text-secondary min-[560px]:col-span-2">{{ 'nx.lv.type.systemHint' | translate }}</p> }
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="typeForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.code.trim() || !f.name.trim()" (click)="saveType(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class HrLeaveComponent implements OnInit {
  private api = inject(HrLeaveApi);
  private payroll = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);

  protected readonly statuses: LeaveStatus[] = LEAVE_STATUSES;
  protected readonly week: WeekDay[] = WEEK;
  protected readonly docKinds: DocumentKind[] = DOCUMENT_KINDS;
  protected readonly paidBy: PaidBy[] = PAID_BY;

  section = signal<LeaveSection>('requests');
  loading = signal(true);
  busy = signal(false);
  employees = signal<Employee[]>([]);
  requests = signal<LeaveRequest[]>([]);
  types = signal<LeaveType[]>([]);
  balances = signal<LeaveBalance[]>([]);
  sick = signal<SickLeave[]>([]);
  documents = signal<HrDocument[]>([]);
  settings = signal<LeaveSettings | null>(null);
  summary = signal<LeaveSummary | null>(null);
  calendar = signal<LeaveCalendar | null>(null);
  status = signal<LeaveStatus | null>(null);
  month = signal(monthOf(new Date()));
  asOf = signal(today());
  docEmployee = signal<string | null>(null);
  onlyExpiring = signal(false);
  weekDraft = signal<WeekDay[]>([]);
  waitingDraft = signal(false);
  maintainedDraft = signal(false);
  holidayDay = '';
  holidayName = '';

  reqForm = signal<RequestForm | null>(null);
  preview = signal<LeavePreview | null>(null);
  decision = signal<DecisionForm | null>(null);
  detail = signal<BalanceDetail | null>(null);
  adjForm = signal<AdjustForm | null>(null);
  sickForm = signal<SickForm | null>(null);
  docForm = signal<DocForm | null>(null);
  typeForm = signal<TypeForm | null>(null);

  activeEmployees = computed(() => this.employees().filter(e => e.active));
  activeTypes = computed(() => this.types().filter(t => t.active));
  shownRequests = computed(() => { const s = this.status(); return this.requests().filter(r => !s || r.status === s); });
  shownDocuments = computed(() => {
    const emp = this.docEmployee(), exp = this.onlyExpiring();
    return this.documents().filter(d => (!emp || d.employeeId === emp) && (!exp || !!d.expiry));
  });
  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.lv.section.' + s) })));
  /** The legal values for the texts (from the payroll parameters, so they follow a change of the law). */
  rulesParams = computed(() => {
    const r = this.settings()?.rules;
    const v = (n: number | null | undefined) => n == null ? '?' : formatDays(n, this.i18n.currentLang());
    return { perMonth: v(r?.daysPerMonth), months: v(r?.eligibilityMonths), senDays: v(r?.seniorityDays), senYears: v(r?.seniorityYears),
      max: v(r?.annualMax), waiting: v(r?.sickWaitingDays), notice: v(r?.cnssNoticeDays), cert: v(r?.certificateAfterDays) };
  });

  ngOnInit(): void { this.load(); }

  canWrite(): boolean { return this.state.hasAuthority('HR_WRITE'); }

  load(): void {
    this.loading.set(true);
    forkJoin({
      employees: this.payroll.employees(), requests: this.api.requests(), types: this.api.types(), balances: this.api.balances(this.asOf()),
      sick: this.api.sickLeaves(), documents: this.api.documents(), settings: this.api.settings(), summary: this.api.summary(),
      calendar: this.api.calendar(this.month()),
    }).subscribe({
      next: r => {
        this.employees.set(r.employees ?? []); this.requests.set(r.requests ?? []); this.types.set(r.types ?? []);
        this.balances.set(r.balances ?? []); this.sick.set(r.sick ?? []); this.documents.set(r.documents ?? []);
        this.setSettings(r.settings); this.summary.set(r.summary); this.calendar.set(r.calendar);
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  private setSettings(s: LeaveSettings): void {
    this.settings.set(s);
    this.weekDraft.set([...(s?.workingDays ?? [])]);
    this.waitingDraft.set(!!s?.waitingDaysPaid);
    this.maintainedDraft.set(!!s?.sickSalaryMaintained);
  }

  setSection(s: LeaveSection): void { if (SECTIONS.includes(s)) this.section.set(s); }

  date(d: string | null | undefined): string { return d ? shortDate(d) : '—'; }
  days(n: number | null | undefined): string { return formatDays(n, this.i18n.currentLang()); }
  size(b: number | null | undefined): string { return fileSize(b); }
  calDays(a: string, b: string): number { return calendarDays(a, b); }
  has(s: SickLeave, w: string): boolean { return s.warnings.some(x => x === w); }

  // ── Requests ──

  openRequest(employeeId: string | null = null): void {
    const cp = this.activeTypes().find(t => t.kind === 'ANNUAL');
    this.preview.set(null);
    this.reqForm.set({ employeeId, typeId: cp?.id ?? null, startDate: '', endDate: '', reason: '', approve: true, overrideReason: '' });
  }

  startChanged(f: RequestForm): void {
    if (f.startDate && (!f.endDate || f.endDate < f.startDate)) f.endDate = f.startDate;
    this.refreshPreview(f);
  }

  private body(f: RequestForm) {
    return { employeeId: f.employeeId!, typeId: f.typeId!, startDate: f.startDate, endDate: f.endDate, reason: orNull(f.reason),
      approve: f.approve, overrideReason: orNull(f.overrideReason) };
  }

  refreshPreview(f: RequestForm): void {
    this.preview.set(null);
    if (!f.employeeId || !f.typeId || !f.startDate || !f.endDate || f.endDate < f.startDate) return;
    this.api.preview(this.body(f)).subscribe({ next: p => this.preview.set(p), error: e => this.fail(e) });
  }

  saveRequest(f: RequestForm): void {
    this.run(this.api.create(this.body(f)), r => {
      this.reqForm.set(null);
      this.toast.show(this.i18n.t(r.status === 'APPROVED' ? 'nx.lv.req.savedApproved' : 'nx.lv.req.saved'), { type: 'success' });
    });
  }

  openDecision(r: LeaveRequest, action: 'approve' | 'refuse'): void {
    const d: DecisionForm = { req: r, action, note: '', overrideReason: '', preview: null };
    this.decision.set(d);
    if (action === 'approve') {
      this.api.preview({ employeeId: r.employeeId, typeId: r.typeId, startDate: r.startDate, endDate: r.endDate }).subscribe({
        next: p => this.decision.update(x => x && x.req.id === r.id ? { ...x, preview: p } : x), error: e => this.fail(e),
      });
    }
  }

  decide(d: DecisionForm): void {
    const call = d.action === 'approve'
      ? this.api.approve(d.req.id, { note: orNull(d.note), overrideReason: orNull(d.overrideReason) })
      : this.api.refuse(d.req.id, orNull(d.note));
    this.run(call, () => this.decision.set(null));
  }

  async cancelRequest(r: LeaveRequest): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.lv.req.confirmCancel', { name: r.employeeName }), message: '', danger: true });
    if (ok) this.run(this.api.cancel(r.id));
  }

  // ── Calendar ──

  setMonth(m: string): void {
    if (!/^\d{4}-\d{2}$/.test(m ?? '')) return;
    this.month.set(m);
    this.api.calendar(m).subscribe({ next: c => this.calendar.set(c), error: e => this.fail(e) });
  }

  moveMonth(n: number): void { this.setMonth(shiftMonth(this.month(), n)); }
  dayNum(d: CalendarDay): string { return String(Number(d.date.slice(8))); }
  dayLetter(d: CalendarDay): string {
    const i = (new Date(d.date + 'T12:00:00Z').getUTCDay() + 6) % 7;
    return this.i18n.t('nx.lv.day.' + WEEK[i]).slice(0, 1);
  }
  cellClass(r: CalendarRow, d: CalendarDay): string { const k: CellKind = cellKind(r, d); return k ? 'c-' + k : ''; }
  cellTitle(r: CalendarRow, d: CalendarDay): string {
    const k = cellKind(r, d);
    const e = r.entries.find(x => x.from <= d.date && x.to >= d.date && (k === 'sick' ? x.kind === 'SICK' : x.kind === 'LEAVE'));
    return [shortDate(d.date), d.holiday, e && (k === 'leave' || k === 'pending' || k === 'sick') ? e.label : null].filter(Boolean).join(' · ');
  }
  away(r: CalendarRow, days: CalendarDay[]): number { return daysAway(r, days); }

  // ── Balances ──

  setAsOf(d: string): void {
    if (!d) return;
    this.asOf.set(d);
    this.api.balances(d).subscribe({ next: b => this.balances.set(b), error: e => this.fail(e) });
  }

  openBalance(b: LeaveBalance): void {
    this.api.balance(b.employeeId, this.asOf()).subscribe({ next: d => this.detail.set(d), error: e => this.fail(e) });
  }

  openAdjust(b: LeaveBalance): void {
    const opening = !b.opening;
    this.adjForm.set({ employeeId: b.employeeId, name: b.employeeName, kind: opening ? 'OPENING' : 'ADJUSTMENT',
      onDate: opening ? `${new Date().getFullYear()}-01-01` : today(), days: null, reason: '' });
  }

  saveAdjust(f: AdjustForm): void {
    this.run(this.api.adjust({ employeeId: f.employeeId, kind: f.kind, onDate: f.onDate, days: Number(f.days), reason: f.reason.trim() }),
      () => { this.adjForm.set(null); this.toast.show(this.i18n.t('nx.lv.adj.saved'), { type: 'success' }); });
  }

  removeAdjustment(id: string): void {
    const emp = this.detail()?.balance.employeeId;
    this.run(this.api.removeAdjustment(id), () => { if (emp) this.api.balance(emp, this.asOf()).subscribe(d => this.detail.set(d)); });
  }

  // ── Sick leave ──

  openSick(s?: SickLeave, employeeId: string | null = null): void {
    this.sickForm.set({ id: s?.id, employeeId: s?.employeeId ?? employeeId, startDate: s?.startDate ?? today(), endDate: s?.endDate ?? today(),
      doctor: s?.doctor ?? '', certificateReceivedOn: s?.certificateReceivedOn ?? '', cnssFiledOn: s?.cnssFiledOn ?? '',
      documentId: s?.documentId ?? null, note: s?.note ?? '', file: null, locked: !!s?.locked });
  }

  /** An extension starts the day after: the backend ties it to this leave (no new waiting days). */
  extendSick(s: SickLeave): void {
    const next = new Date(Date.parse(s.endDate + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
    this.sickForm.set({ employeeId: s.employeeId, startDate: next, endDate: next, doctor: s.doctor ?? '', certificateReceivedOn: '', cnssFiledOn: '',
      documentId: null, note: '', file: null, locked: false });
  }

  pickFile(f: { file: File | null; title?: string }, ev: Event): void {
    f.file = (ev.target as HTMLInputElement).files?.[0] ?? null;
  }

  saveSick(f: SickForm): void {
    const upload: Observable<string | null> = f.file
      ? this.api.upload({ employeeId: f.employeeId!, file: f.file, kind: 'MEDICAL', title: this.i18n.t('nx.lv.sick.certTitle', { from: shortDate(f.startDate), to: shortDate(f.endDate) }),
        issuedOn: orNull(f.certificateReceivedOn), expiresOn: null, note: null }).pipe(switchMap(d => of(d.id)))
      : of(f.documentId);
    this.run(upload.pipe(switchMap(documentId => this.api.saveSick({
      employeeId: f.employeeId!, startDate: f.startDate, endDate: f.endDate, doctor: orNull(f.doctor),
      certificateReceivedOn: orNull(f.certificateReceivedOn), cnssFiledOn: orNull(f.cnssFiledOn), documentId, note: orNull(f.note),
    }, f.id))), () => { this.sickForm.set(null); this.toast.show(this.i18n.t('nx.lv.sick.saved'), { type: 'success' }); });
  }

  async cancelSick(s: SickLeave): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.lv.sick.confirmCancel', { name: s.employeeName }), message: '', danger: true });
    if (ok) this.run(this.api.cancelSick(s.id));
  }

  // ── Documents ──

  openDocuments(employeeId: string | null, expiring = false): void {
    this.section.set('documents');
    this.docEmployee.set(employeeId);
    this.onlyExpiring.set(expiring);
  }

  openDocument(d?: HrDocument): void {
    this.docForm.set({ id: d?.id, employeeId: d?.employeeId ?? this.docEmployee(), kind: d?.kind ?? 'CONTRACT', title: d?.title ?? '',
      issuedOn: d?.issuedOn ?? '', expiresOn: d?.expiresOn ?? '', note: d?.note ?? '', file: null });
  }

  saveDocument(f: DocForm): void {
    const meta = { kind: f.kind, title: f.title.trim(), issuedOn: orNull(f.issuedOn), expiresOn: orNull(f.expiresOn), note: orNull(f.note) };
    const call = f.id ? this.api.updateDocument(f.id, meta) : this.api.upload({ ...meta, employeeId: f.employeeId!, file: f.file! });
    this.run(call, () => { this.docForm.set(null); this.toast.show(this.i18n.t('nx.lv.doc.saved'), { type: 'success' }); });
  }

  viewDocument(id: string): void {
    this.api.content(id).subscribe({
      next: b => { const url = URL.createObjectURL(b); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); },
      error: e => this.fail(e),
    });
  }

  downloadDocument(d: HrDocument): void {
    this.api.content(d.id, true).subscribe({ next: b => saveBlob(b, d.fileName || `${d.title}.pdf`), error: e => this.fail(e) });
  }

  async removeDocument(d: HrDocument): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.lv.doc.confirmDelete', { title: d.title }), message: this.i18n.t('nx.lv.doc.confirmDeleteText'), danger: true });
    if (ok) this.run(this.api.removeDocument(d.id));
  }

  // ── Settings ──

  toggleDay(d: WeekDay, on: boolean): void {
    const set = on ? [...this.weekDraft(), d] : this.weekDraft().filter(x => x !== d);
    this.weekDraft.set(sortWeek(set, WEEK));
  }

  saveSettings(): void {
    this.run(this.api.saveSettings({ workingDays: this.weekDraft(), waitingDaysPaid: this.waitingDraft(), sickSalaryMaintained: this.maintainedDraft() }),
      () => this.toast.show(this.i18n.t('nx.lv.set.saved'), { type: 'success' }));
  }

  addHoliday(): void {
    this.run(this.api.addHoliday({ day: this.holidayDay, name: this.holidayName.trim() }), () => { this.holidayDay = ''; this.holidayName = ''; });
  }

  removeHoliday(id: string): void { this.run(this.api.removeHoliday(id)); }

  openType(t?: LeaveType): void {
    this.typeForm.set({ id: t?.id, code: t?.code ?? '', name: t?.name ?? '', kind: t?.kind ?? 'OTHER', paidBy: t?.paidBy ?? 'EMPLOYER',
      usesBalance: t?.usesBalance ?? false, maxDays: t?.maxDays ?? null, active: t?.active ?? true, system: !!t?.system });
  }

  /** Paid leave (art. 231) is the one type that uses the balance; a new type cannot be one. */
  typeKinds(f: TypeForm): LeaveKind[] { return f.system ? LEAVE_KINDS : LEAVE_KINDS.filter(k => k !== 'ANNUAL'); }

  saveType(f: TypeForm): void {
    const max = f.maxDays === null || `${f.maxDays}` === '' ? null : Number(f.maxDays);
    this.run(this.api.saveType({ code: f.code.trim(), name: f.name.trim(), kind: f.kind, paidBy: f.kind === 'UNPAID' ? 'NONE' : f.paidBy,
      usesBalance: f.usesBalance, maxDays: max, active: f.active }, f.id), () => this.typeForm.set(null));
  }

  async removeType(t: LeaveType): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.lv.type.confirmDelete', { name: t.name }), message: this.i18n.t('nx.lv.type.confirmDeleteText'), danger: true });
    if (ok) this.run(this.api.removeType(t.id));
  }

  // ── Plumbing ──

  private run<T>(obs: Observable<T>, after?: (v: T) => void): void {
    this.busy.set(true);
    obs.subscribe({ next: v => { this.busy.set(false); after?.(v); this.load(); }, error: e => this.fail(e) });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }

  private one(name: unknown): string | null {
    const found = matchByName(this.activeEmployees(), name, e => `${e.firstName} ${e.lastName}`);
    return found.length === 1 ? found[0].id : null;
  }

  // ── Voice ──

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'hr.leave.open': () => { this.section.set('requests'); this.status.set('PENDING'); },
    'hr.leave.new': (name: unknown) => { if (this.canWrite()) { this.section.set('requests'); this.openRequest(this.one(name)); } },
    'hr.leave.calendar': () => this.section.set('calendar'),
    'hr.balances.open': () => this.section.set('balances'),
    'hr.sick.new': (name: unknown) => { if (this.canWrite()) { this.section.set('sick'); this.openSick(undefined, this.one(name)); } },
    'hr.documents.open': (name: unknown) => this.openDocuments(name ? this.one(name) : null),
    'hr.time.open': () => this.section.set('time'),
    'hr.accounts.open': () => this.section.set('accounts'),
  }));
}
