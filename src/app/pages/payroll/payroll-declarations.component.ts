import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import {
  CimrDeclaration, CNSS_SITUATIONS, CnssDeclaration, CnssLine, Commune, DeclarationOverview, DeclarationState, DtsDeclaration, EXEMPT_NATURES, ExemptNature,
  IrDeclaration, PaymentMethod, PayrollDeclarationsApi, StatusRequest,
} from '../../services/domains/payroll-declarations.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { ContributionsAsk, readContributions } from './contributions-core';
import { ContributionsExportComponent } from './contributions-export.component';
import { daysForSituation, lateCount, natureLabel, nextDue, openCount as countOpen, problemLines, stateKey, stateTone, suggestNature } from './declarations-core';

export type DeclarationSection = 'calendar' | 'cnss' | 'ir' | 'cimr' | 'dts';
const SECTIONS: DeclarationSection[] = ['calendar', 'cnss', 'ir', 'cimr', 'dts'];
type Kind = 'cnss' | 'ir' | 'cimr' | 'dts';

interface StatusForm {
  kind: Kind;
  period: string;
  status: 'FILED' | 'PAID';
  filedOn: string;
  paidOn: string;
  paymentMethod: PaymentMethod | '';
  paymentReference: string;
  receiptNumber: string;
  principal: number | null;
  penalty: number | null;
  surcharge: number | null;
}

/** The month before today's, the one usually declared. */
function lastMonth(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Payroll → Declarations (HR plan step 5), for HR and accounting: the year's calendar, the monthly CNSS file (BDS for
 * DAMANCOM, from the préétabli), the monthly IR summary and its payment, the CIMR payment, and the annual DTS (ex 9421) for Simpl-IR.
 * Everything comes from validated payroll months. PAYROLL_READ to read, PAYROLL_WRITE to prepare, download and file.
 */
@Component({
  selector: 'app-payroll-declarations',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent, ContributionsExportComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="'' + openCount()" [label]="'nx.dc.kpi.open' | translate" [loading]="loading()" [clickable]="true" (pick)="setSection('calendar')" />
      <app-kpi-card [value]="'' + late()" [label]="'nx.dc.kpi.late' | translate" [loading]="loading()" [clickable]="true" (pick)="setSection('calendar')" />
      <app-kpi-card [value]="next() ? date(next()!.dueDate) : '—'" [label]="next() ? (('nx.dc.kind.' + next()!.kind) | translate) + ' · ' + monthName(next()!.period) : ('nx.dc.kpi.next' | translate)" [loading]="loading()" />
      <app-kpi-card [value]="overview() ? (('nx.dc.state.' + key(overview()!.dts)) | translate) : '—'" [label]="'nx.dc.kpi.dts' | translate: { year: year() }" [loading]="loading()" [clickable]="true" [selected]="section() === 'dts'" (pick)="setSection('dts')" />
    </div>

    <!-- The company as the declarations print it: read from the invoice template, one source. -->
    @if (overview()?.employer; as e) {
      <section class="card flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3 text-[13px]">
        <div class="me-auto min-w-0">
          <div class="text-[14px] font-semibold">{{ e.name || '—' }}</div>
          <div class="text-secondary">{{ 'nx.dc.emp.source' | translate }}
            <a class="font-medium underline" routerLink="/settings/invoice-template">{{ 'nx.dc.emp.edit' | translate }}</a></div>
        </div>
        <span>{{ 'nx.dc.emp.if' | translate }} <b class="num">{{ e.fiscalId || '—' }}</b></span>
        <span>ICE <b class="num">{{ e.ice || '—' }}</b></span>
        <span>CNSS <b class="num">{{ e.cnss || '—' }}</b>@if (e.cnss && !e.cnssValid) { <span class="chip chip-neg ms-1">{{ 'nx.dc.emp.cnssInvalid' | translate }}</span> }</span>
        <span>{{ 'nx.dc.emp.commune' | translate }} <b>{{ e.communeName || '—' }}</b>
          @if (canWrite()) { <button type="button" class="btn btn-white btn-sm ms-1" (click)="openCommune()">{{ 'nx.dc.emp.change' | translate }}</button> }</span>
        @if (e.missing.length) {
          <p class="basis-full rounded-lg bg-neg-bg px-3 py-2">{{ 'nx.dc.emp.missing' | translate: { list: missingList(e.missing) } }}</p>
        }
      </section>
    }

    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-center gap-2 px-2">
        <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[600px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="setSection($any($event))" />
        <div class="ms-auto flex flex-wrap items-center gap-1">
          <button type="button" class="btn btn-white btn-sm me-1" (click)="openContributions()"><app-icon name="download" [size]="16" />{{ 'nx.ct.action' | translate }}</button>
          @if (section() === 'calendar' || section() === 'dts') {
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveYear(-1)" [attr.aria-label]="'nx.dc.prevYear' | translate"><app-icon name="chevron_left" [size]="18" /></button>
            <span class="num w-14 text-center text-[14px] font-semibold">{{ year() }}</span>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveYear(1)" [attr.aria-label]="'nx.dc.nextYear' | translate"><app-icon name="chevron_right" [size]="18" /></button>
          } @else {
            <input type="month" class="field num h-9 w-40" name="dc-month" [ngModel]="period()" (ngModelChange)="setPeriod($event)" [attr.aria-label]="'nx.dc.month' | translate" />
          }
        </div>
      </div>

      <div class="mt-3">
        @switch (section()) {
          <!-- ── The year: each month's CNSS, IR and CIMR ── -->
          @case ('calendar') {
            @if (overview(); as o) {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.dc.col.month' | translate }}</th>
                    <th>CNSS</th><th class="text-end">{{ 'nx.dc.col.amount' | translate }}</th><th>{{ 'nx.dc.col.due' | translate }}</th>
                    <th>IR</th><th class="text-end">{{ 'nx.dc.col.amount' | translate }}</th><th>{{ 'nx.dc.col.due' | translate }}</th>
                    <th>CIMR</th><th class="text-end">{{ 'nx.dc.col.amount' | translate }}</th>
                  </tr></thead>
                  <tbody>
                    @for (m of o.months; track m.period) {
                      <tr>
                        <td class="font-medium">{{ monthName(m.period) }}</td>
                        <td><button type="button" class="chip" [class]="'chip chip-' + tone(m.cnss)" (click)="open('cnss', m.period)">{{ ('nx.dc.state.' + key(m.cnss)) | translate }}</button></td>
                        <td class="t-num">{{ m.cnss.amount == null ? '—' : money(m.cnss.amount) }}</td>
                        <td class="num whitespace-nowrap text-[13px] text-secondary">{{ date(m.cnss.dueDate) }}</td>
                        <td><button type="button" class="chip" [class]="'chip chip-' + tone(m.ir)" (click)="open('ir', m.period)">{{ ('nx.dc.state.' + key(m.ir)) | translate }}</button></td>
                        <td class="t-num">{{ m.ir.amount == null ? '—' : money(m.ir.amount) }}</td>
                        <td class="num whitespace-nowrap text-[13px] text-secondary">{{ date(m.ir.dueDate) }}</td>
                        <td><button type="button" [class]="'chip chip-' + tone(m.cimr)" (click)="open('cimr', m.period)">{{ ('nx.dc.state.' + key(m.cimr)) | translate }}</button></td>
                        <td class="t-num">{{ m.cimr.amount ? money(m.cimr.amount) : '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.dc.calendar.hint' | translate }}</p>
            }
          }

          <!-- ── CNSS: the month's BDS ── -->
          @case ('cnss') {
            @if (cnss(); as c) {
              <div class="flex flex-wrap items-center gap-2 px-2 pb-2">
                <span class="text-[14px] font-semibold">{{ 'nx.dc.cnss.title' | translate: { month: monthName(c.state.period) } }}</span>
                <span [class]="'chip chip-' + tone(c.state)">{{ ('nx.dc.state.' + key(c.state)) | translate }}</span>
                <span class="text-[13px] text-secondary">{{ 'nx.dc.dueOn' | translate: { date: date(c.state.dueDate) } }}</span>
                <div class="ms-auto flex flex-wrap gap-2">
                  @if (canWrite() && c.editable && c.state.payrollValidated) {
                    <label class="btn btn-white btn-sm cursor-pointer"><app-icon name="upload_file" [size]="16" />{{ (c.preetabli ? 'nx.dc.cnss.reimport' : 'nx.dc.cnss.import') | translate }}
                      <input type="file" class="sr-only" accept=".txt,text/plain" (change)="importPreetabli($event)" /></label>
                    @if (c.prepared) { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="prepare()">{{ 'nx.dc.cnss.prepare' | translate }}</button> }
                  }
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !c.fileReady" (click)="downloadCnss()"><app-icon name="download" [size]="16" />{{ 'nx.dc.cnss.download' | translate }}</button>
                    @if (c.state.status === 'TO_PREPARE') { <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !c.fileReady" (click)="openStatus('cnss', c.state, 'FILED')">{{ 'nx.dc.markFiled' | translate }}</button> }
                    @if (c.state.status === 'FILED') { <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openStatus('cnss', c.state, 'PAID')">{{ 'nx.dc.markPaid' | translate }}</button> }
                    @if (c.state.status !== 'TO_PREPARE') { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reopen('cnss', c.state)">{{ 'nx.dc.reopen' | translate }}</button> }
                  }
                </div>
              </div>
              @if (!c.state.payrollValidated) {
                <app-empty-state icon="pending_actions" [title]="'nx.dc.noPayrollTitle' | translate" [text]="'nx.dc.noPayrollText' | translate" />
              } @else {
                <div class="grid gap-1 px-2 pb-2 text-[13px]">
                  @if (c.preetabli; as p) {
                    <div class="text-secondary">{{ 'nx.dc.cnss.preetabli' | translate: { name: p.fileName || '—', n: p.insured, date: date(p.importedAt) } }}</div>
                  }
                  @for (w of c.warnings; track w) {
                    <div [class]="w === 'DAYS_CONVENTION' || w === 'PADDING_TO_CHECK' ? 'text-secondary' : 'rounded-lg bg-neg-bg px-3 py-2'">{{ ('nx.dc.cnss.warn.' + w) | translate }}</div>
                  }
                  @if (problems().length) { <div class="rounded-lg bg-neg-bg px-3 py-2">{{ 'nx.dc.cnss.problems' | translate: { n: problems().length } }}</div> }
                </div>
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.dc.col.insured' | translate }}</th><th>{{ 'nx.pr.col.name' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.col.days' | translate }}</th><th class="text-end">{{ 'nx.dc.col.real' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.col.capped' | translate }}</th><th class="text-end">{{ 'nx.dc.col.af' | translate }}</th><th>{{ 'nx.dc.col.situation' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (l of c.lines; track l.id ?? l.name) {
                        <tr>
                          <td class="num whitespace-nowrap">{{ l.insuredNumber || '—' }}
                            @if (l.entrant) { <span class="chip chip-axis ms-1">{{ 'nx.dc.cnss.entrant' | translate }}</span> }
                            @if (l.entrant && l.cin) { <div class="text-[12px] text-secondary">CIN {{ l.cin }}</div> }</td>
                          <td class="font-medium">{{ l.name }}
                            @if (l.problem) { <div class="text-[12px] font-medium text-neg">{{ ('nx.dc.cnss.problem.' + l.problem) | translate }}</div> }</td>
                          <td class="t-num">
                            @if (lineEditable(c, l)) {
                              <input type="number" min="0" max="26" class="field num h-8 w-20 text-end" [name]="'d-' + l.id" [ngModel]="l.days" (change)="saveLine(l, $any($event.target).valueAsNumber, l.situation)" [attr.aria-label]="'nx.dc.col.days' | translate" />
                            } @else { {{ l.days }} }
                          </td>
                          <td class="t-num">{{ money(l.salaryReal) }}</td>
                          <td class="t-num">{{ money(l.salaryCapped) }}</td>
                          <td class="t-num">{{ money(l.afNet) }}</td>
                          <td>
                            @if (lineEditable(c, l)) {
                              <select class="field h-8" [name]="'s-' + l.id" [ngModel]="l.situation ?? ''" (ngModelChange)="saveLine(l, l.days, $event || null)" [attr.aria-label]="'nx.dc.col.situation' | translate">
                                <option value="">{{ 'nx.dc.sit.none' | translate }}</option>
                                @for (s of situations; track s) { <option [value]="s">{{ s }} · {{ ('nx.dc.sit.' + s) | translate }}</option> }
                              </select>
                            } @else { {{ l.situation ? l.situation + ' · ' + (('nx.dc.sit.' + l.situation) | translate) : '' }} }
                          </td>
                        </tr>
                      }
                    </tbody>
                    @if (c.lines.length) {
                      <tfoot><tr class="font-semibold">
                        <td colspan="2">{{ 'nx.dc.cnss.totals' | translate: { n: c.totals.insured, e: c.totals.entrants } }}</td>
                        <td class="t-num">{{ c.totals.days }}</td><td class="t-num">{{ money(c.totals.salaryReal) }}</td>
                        <td class="t-num">{{ money(c.totals.salaryCapped) }}</td><td class="t-num">{{ money(c.totals.afNet) }}</td><td></td>
                      </tr></tfoot>
                    }
                  </table>
                </div>
                @if (!c.preetabli) {
                  <p class="mt-3 px-2 text-[13px]">{{ 'nx.dc.cnss.importHint' | translate }}</p>
                }
                <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.dc.cnss.hint' | translate: { contributions: money(c.totals.contributions) } }}</p>
              }
            }
          }

          <!-- ── IR: the month's summary and its payment ── -->
          @case ('ir') {
            @if (ir(); as r) {
              <div class="flex flex-wrap items-center gap-2 px-2 pb-2">
                <span class="text-[14px] font-semibold">{{ 'nx.dc.ir.title' | translate: { month: monthName(r.state.period) } }}</span>
                <span [class]="'chip chip-' + tone(r.state)">{{ ('nx.dc.state.' + key(r.state)) | translate }}</span>
                <span class="text-[13px] text-secondary">{{ 'nx.dc.dueOn' | translate: { date: date(r.state.dueDate) } }}</span>
                <div class="ms-auto flex flex-wrap gap-2">
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !r.state.payrollValidated" (click)="downloadIr()"><app-icon name="picture_as_pdf" [size]="16" />{{ 'nx.dc.ir.pdf' | translate }}</button>
                  @if (canWrite() && r.state.payrollValidated) {
                    @if (r.state.status !== 'PAID') { <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openStatus('ir', r.state, 'PAID')">{{ 'nx.dc.ir.recordPayment' | translate }}</button> }
                    @else { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reopen('ir', r.state)">{{ 'nx.dc.reopen' | translate }}</button> }
                  }
                </div>
              </div>
              @if (!r.state.payrollValidated) {
                <app-empty-state icon="pending_actions" [title]="'nx.dc.noPayrollTitle' | translate" [text]="'nx.dc.noPayrollText' | translate" />
              } @else {
                <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[900px]:grid-cols-4">
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.ir.employees' | translate }}</div><div class="num text-[16px] font-semibold">{{ r.employees }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.ir.paid' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.paid) }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.ir.netTaxable' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.netTaxable) }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.ir.withheld' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.ir) }}</div></div>
                </div>
                @if (r.state.paidOn) {
                  <p class="px-2 pb-2 text-[13px]">{{ 'nx.dc.ir.paidLine' | translate: { date: date(r.state.paidOn), method: ('nx.dc.method.' + r.state.paymentMethod) | translate, receipt: r.state.receiptNumber || '—', amount: money(sum(r.state)) } }}</p>
                }
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.pr.col.name' | translate }}</th><th class="text-end">{{ 'nx.dc.ir.paid' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.ir.grossTaxable' | translate }}</th><th class="text-end">{{ 'nx.dc.ir.netTaxable' | translate }}</th><th class="text-end">IR</th>
                    </tr></thead>
                    <tbody>
                      @for (x of r.rows; track x.employeeId) {
                        <tr><td class="font-medium">{{ x.name }}</td><td class="t-num">{{ money(x.paid) }}</td><td class="t-num">{{ money(x.grossTaxable) }}</td>
                          <td class="t-num">{{ money(x.netTaxable) }}</td><td class="t-num">{{ money(x.ir) }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.dc.ir.hint' | translate }}</p>
              }
            }
          }

          <!-- ── CIMR: what the month owes and its payment ── -->
          @case ('cimr') {
            @if (cimr(); as r) {
              <div class="flex flex-wrap items-center gap-2 px-2 pb-2">
                <span class="text-[14px] font-semibold">{{ 'nx.dc.cimr.title' | translate: { month: monthName(r.state.period) } }}</span>
                <span [class]="'chip chip-' + tone(r.state)">{{ ('nx.dc.state.' + key(r.state)) | translate }}</span>
                @if (canWrite() && r.state.payrollValidated) {
                  <div class="ms-auto flex flex-wrap gap-2">
                    @if (r.state.status === 'PAID') { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reopen('cimr', r.state)">{{ 'nx.dc.cimr.undo' | translate }}</button> }
                    @else if (r.rows.length) { <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openStatus('cimr', r.state, 'PAID')">{{ 'nx.dc.markPaid' | translate }}</button> }
                  </div>
                }
              </div>
              @if (!r.state.payrollValidated) {
                <app-empty-state icon="pending_actions" [title]="'nx.dc.noPayrollTitle' | translate" [text]="'nx.dc.noPayrollText' | translate" />
              } @else if (!r.rows.length) {
                <app-empty-state icon="group_off" [title]="'nx.dc.cimr.emptyTitle' | translate" [text]="'nx.dc.cimr.emptyText' | translate" />
              } @else {
                <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[900px]:grid-cols-4">
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.cimr.affiliated' | translate }}</div><div class="num text-[16px] font-semibold">{{ r.rows.length }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.cimr.employee' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.employee) }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.cimr.employer' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.employer) }}</div></div>
                  <div class="rounded-lg bg-tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.dc.cimr.total' | translate }}</div><div class="num text-[16px] font-semibold">{{ money(r.total) }}</div></div>
                </div>
                @if (r.state.paidOn) {
                  <p class="px-2 pb-2 text-[13px]">{{ 'nx.dc.cimr.paidLine' | translate: { date: date(r.state.paidOn), reference: r.state.paymentReference || '—', amount: money(sum(r.state)) } }}</p>
                }
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.dc.cimr.number' | translate }}</th><th class="text-end">{{ 'nx.dc.cimr.base' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.cimr.employee' | translate }}</th><th class="text-end">{{ 'nx.dc.cimr.employer' | translate }}</th><th class="text-end">{{ 'nx.dc.cimr.total' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (x of r.rows; track x.employeeId) {
                        <tr><td class="font-medium">{{ x.name }}</td><td class="num">{{ x.cimrNumber || '—' }}</td><td class="t-num">{{ money(x.base) }}</td>
                          <td class="t-num">{{ money(x.employee) }}</td><td class="t-num">{{ money(x.employer) }}</td><td class="t-num">{{ money(x.total) }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.dc.cimr.hint' | translate }}</p>
              }
            }
          }

          <!-- ── DTS (ex 9421): the year ── -->
          @case ('dts') {
            @if (dts(); as d) {
              <div class="flex flex-wrap items-center gap-2 px-2 pb-2">
                <span class="text-[14px] font-semibold">{{ 'nx.dc.dts.title' | translate: { year: year() } }}</span>
                <span [class]="'chip chip-' + tone(d.state)">{{ ('nx.dc.state.' + key(d.state)) | translate }}</span>
                <span class="text-[13px] text-secondary">{{ 'nx.dc.dueOn' | translate: { date: date(d.state.dueDate) } }}</span>
                <div class="ms-auto flex flex-wrap gap-2">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-sm" [disabled]="busy() || !d.fileReady" (click)="downloadDts()"><app-icon name="download" [size]="16" />{{ 'nx.dc.dts.download' | translate }}</button>
                    @if (d.state.status === 'TO_PREPARE') { <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !d.fileReady" (click)="openStatus('dts', d.state, 'FILED')">{{ 'nx.dc.markFiled' | translate }}</button> }
                    @else { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="reopen('dts', d.state)">{{ 'nx.dc.reopen' | translate }}</button> }
                  }
                </div>
              </div>
              @if (!d.rows.length) {
                <app-empty-state icon="pending_actions" [title]="'nx.dc.dts.emptyTitle' | translate" [text]="'nx.dc.dts.emptyText' | translate" />
              } @else {
                <div class="grid gap-1 px-2 pb-2 text-[13px]">
                  @for (w of d.warnings; track w) {
                    <div [class]="w === 'MONTHS_NOT_VALIDATED' || w === 'YEAR_NOT_OVER' ? 'rounded-lg bg-neg-bg px-3 py-2' : 'text-secondary'">{{ ('nx.dc.dts.warn.' + w) | translate: { n: d.monthsNotValidated.length } }}</div>
                  }
                </div>

                @if (d.exempts.length) {
                  <div class="px-2 pb-1 pt-2 text-[13px] font-semibold">{{ 'nx.dc.dts.natures' | translate }}</div>
                  <div class="hscroll">
                    <table class="ptable">
                      <thead><tr><th>{{ 'nx.dc.dts.element' | translate }}</th><th class="text-end">{{ 'nx.dc.col.amount' | translate }}</th><th>{{ 'nx.dc.dts.nature' | translate }}</th></tr></thead>
                      <tbody>
                        @for (x of d.exempts; track x.lineCode) {
                          <tr>
                            <td class="font-medium">{{ x.label }} <span class="num text-[12px] text-secondary">{{ x.lineCode }}</span></td>
                            <td class="t-num">{{ money(x.amount) }}</td>
                            <td>
                              @if (canWrite()) {
                                <select class="field h-8 max-w-[360px]" [name]="'n-' + x.lineCode" [ngModel]="x.natureCode ?? ''" (ngModelChange)="setNature(x, $event)" [attr.aria-label]="'nx.dc.dts.nature' | translate">
                                  <option value="" disabled>{{ (suggest(x) ? 'nx.dc.dts.suggested' : 'nx.dc.dts.choose') | translate: { code: suggest(x) ? nature(suggest(x)!) : '' } }}</option>
                                  @for (n of natures; track n) { <option [value]="n">{{ nature(n) }}</option> }
                                </select>
                              } @else { {{ x.natureCode ? nature(x.natureCode) : '—' }} }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                  <p class="mt-1 px-2 text-[12px] text-secondary">{{ 'nx.dc.dts.natureHint' | translate }}</p>
                }

                <div class="px-2 pb-1 pt-3 text-[13px] font-semibold">{{ 'nx.dc.dts.staff' | translate: { n: d.rows.length } }}</div>
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.dc.dts.listCol' | translate }}</th><th class="text-end">{{ 'nx.dc.col.days' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.dts.gross' | translate }}</th><th class="text-end">{{ 'nx.dc.dts.exempt' | translate }}</th>
                      <th class="text-end">{{ 'nx.dc.ir.netTaxable' | translate }}</th><th class="text-end">IR</th><th>{{ 'nx.dc.dts.codes' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (x of d.rows; track x.employeeId) {
                        <tr>
                          <td class="font-medium">{{ x.name }}
                            @for (p of x.problems; track p) { <div class="text-[12px] font-medium" [class.text-neg]="p !== 'NET_MISMATCH' && p !== 'RATE_CHANGED'" [class.text-secondary]="p === 'NET_MISMATCH' || p === 'RATE_CHANGED'">{{ ('nx.dc.dts.problem.' + p) | translate }}</div> }</td>
                          <td>{{ ('nx.dc.dts.list.' + x.list) | translate }}</td>
                          <td class="t-num">{{ x.days }}</td>
                          <td class="t-num">{{ money(x.gross) }}</td><td class="t-num">{{ money(x.exempt) }}</td>
                          <td class="t-num">{{ money(x.netTaxable) }}</td><td class="t-num">{{ money(x.ir) }}</td>
                          <td class="num whitespace-nowrap text-[12px] text-secondary">{{ x.maritalCode || '—' }} · {{ x.rateCode || '—' }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                <div class="px-2 pb-1 pt-3 text-[13px] font-semibold">{{ 'nx.dc.dts.payments' | translate }}</div>
                @if (!d.payments.length) {
                  <p class="px-2 text-[13px] text-secondary">{{ 'nx.dc.dts.noPayments' | translate }}</p>
                } @else {
                  <div class="flex flex-wrap gap-2 px-2">
                    @for (p of d.payments; track p.month) {
                      <span class="chip chip-neutral num">{{ monthName(year() + '-' + pad(p.month)) }} · {{ money(p.amount) }} · {{ p.receiptNumber || '—' }}</span>
                    }
                  </div>
                }
                <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.dc.dts.hint' | translate }}</p>
              }
            }
          }
        }
      </div>
    </section>

    <!-- Filed or paid: the date, and for a payment how and its references. -->
    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.status === 'PAID' ? 'nx.dc.markPaid' : 'nx.dc.markFiled') | translate" [subtitle]="formSubtitle(f)" [width]="520" [closeLabel]="'nx.pr.cancel' | translate" (closed)="form.set(null)">
        <div class="grid gap-3 text-[13px]">
          @if (f.status === 'FILED') {
            <label class="grid gap-1">{{ 'nx.dc.form.filedOn' | translate }}<input type="date" class="field num h-9" name="f-filed" [max]="todayIso" [(ngModel)]="f.filedOn" /></label>
          } @else {
            <label class="grid gap-1">{{ 'nx.dc.form.paidOn' | translate }}<input type="date" class="field num h-9" [class.bg-surface]="f.kind === 'cimr'" name="f-paid" [max]="todayIso" [(ngModel)]="f.paidOn" /></label>
            @if (f.kind === 'cimr') {
              <label class="grid gap-1">{{ 'nx.dc.cimr.amount' | translate }}<input type="number" min="0" step="0.01" class="field num h-9 bg-surface" name="f-am" [(ngModel)]="f.principal" /></label>
              <label class="grid gap-1">{{ 'nx.dc.form.reference' | translate }}<input class="field h-9 bg-surface" name="f-cref" maxlength="60" [(ngModel)]="f.paymentReference" /></label>
            } @else {
            <label class="grid gap-1">{{ 'nx.dc.form.method' | translate }}
              <select class="field h-9" name="f-method" [(ngModel)]="f.paymentMethod">
                <option value="">—</option>
                @for (m of methods; track m) { <option [value]="m">{{ ('nx.dc.method.' + m) | translate }}</option> }
              </select></label>
            <div class="grid grid-cols-2 gap-3">
              <label class="grid gap-1">{{ 'nx.dc.form.reference' | translate }}<input class="field h-9" name="f-ref" maxlength="60" [(ngModel)]="f.paymentReference" /></label>
              <label class="grid gap-1">{{ 'nx.dc.form.receipt' | translate }}<input class="field h-9" name="f-rec" maxlength="60" [(ngModel)]="f.receiptNumber" /></label>
            </div>
            <div class="grid grid-cols-3 gap-3">
              <label class="grid gap-1">{{ 'nx.dc.form.principal' | translate }}<input type="number" min="0" step="0.01" class="field num h-9" name="f-pr" [(ngModel)]="f.principal" /></label>
              <label class="grid gap-1">{{ 'nx.dc.form.penalty' | translate }}<input type="number" min="0" step="0.01" class="field num h-9" name="f-pe" [(ngModel)]="f.penalty" /></label>
              <label class="grid gap-1">{{ 'nx.dc.form.surcharge' | translate }}<input type="number" min="0" step="0.01" class="field num h-9" name="f-su" [(ngModel)]="f.surcharge" /></label>
            </div>
            }
          }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !formValid(f)" (click)="saveStatus(f)">{{ 'nx.dc.form.save' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }

    @if (contributions(); as c) { <app-contributions-export [ask]="c" (closed)="contributions.set(null)" /> }

    <!-- The DGI commune of the head office (Annexe 2 of the Simpl-IR cahier). -->
    @if (communeOpen()) {
      <app-dialog [open]="true" [title]="'nx.dc.emp.commune' | translate" [width]="480" [closeLabel]="'nx.pr.cancel' | translate" (closed)="communeOpen.set(false)">
        <div class="grid gap-3 text-[13px]">
          <input class="field h-9" name="c-q" [placeholder]="'nx.dc.emp.communeSearch' | translate" [ngModel]="communeQuery()" (ngModelChange)="searchCommunes($event)" />
          <div class="grid max-h-[320px] gap-1 overflow-y-auto">
            @for (c of communes(); track c.code) {
              <button type="button" class="flex items-center justify-between rounded-lg px-3 py-2 text-start hover:bg-tile" (click)="pickCommune(c)">
                <span>{{ c.name }}</span><span class="num text-secondary">{{ c.code }}</span></button>
            }
          </div>
        </div>
      </app-dialog>
    }
  `,
})
export class PayrollDeclarationsComponent implements OnInit {
  private api = inject(PayrollDeclarationsApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private state = inject(CrmStateService);

  section = signal<DeclarationSection>('calendar');
  year = signal(new Date().getFullYear());
  period = signal(lastMonth());
  loading = signal(true);
  busy = signal(false);
  overview = signal<DeclarationOverview | null>(null);
  cnss = signal<CnssDeclaration | null>(null);
  ir = signal<IrDeclaration | null>(null);
  cimr = signal<CimrDeclaration | null>(null);
  dts = signal<DtsDeclaration | null>(null);
  form = signal<StatusForm | null>(null);
  communeOpen = signal(false);
  /** The contributions export being asked for. */
  contributions = signal<(ContributionsAsk & { go?: boolean }) | null>(null);
  communeQuery = signal('');
  communes = signal<Commune[]>([]);

  readonly situations = CNSS_SITUATIONS;
  readonly natures = EXEMPT_NATURES;
  readonly methods: PaymentMethod[] = ['SIR', 'CH', 'ES'];
  readonly todayIso = today();

  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.dc.section.' + s) })));
  private states = computed<DeclarationState[]>(() => (this.overview()?.months ?? []).flatMap(m => [m.cnss, m.ir, m.cimr]));
  openCount = computed(() => countOpen(this.states()));
  late = computed(() => lateCount(this.states()));
  next = computed(() => nextDue(this.states()));
  problems = computed(() => problemLines(this.cnss()?.lines ?? []));

  ngOnInit(): void { this.loadYear(); }

  canWrite(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  setSection(s: DeclarationSection): void {
    if (!SECTIONS.includes(s)) return;
    this.section.set(s);
    if (s === 'cnss') this.loadCnss();
    if (s === 'ir') this.loadIr();
    if (s === 'cimr') this.loadCimr();
    if (s === 'dts') this.loadDts();
  }

  /** Opens a month's CNSS, IR or CIMR (from the calendar or by voice). */
  open(kind: 'cnss' | 'ir' | 'cimr', period: string): void {
    if (/^\d{4}-\d{2}$/.test(period)) this.period.set(period);
    this.setSection(kind);
  }

  setPeriod(p: string): void {
    if (!/^\d{4}-\d{2}$/.test(p ?? '')) return;
    this.period.set(p);
    if (this.section() === 'cnss') this.loadCnss();
    if (this.section() === 'ir') this.loadIr();
    if (this.section() === 'cimr') this.loadCimr();
  }

  moveYear(n: number): void {
    this.year.update(y => y + n);
    this.loadYear();
    if (this.section() === 'dts') this.loadDts();
  }

  private loadYear(): void {
    this.loading.set(true);
    this.api.overview(this.year()).subscribe({
      next: o => { this.loading.set(false); this.overview.set(o); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  private loadCnss(): void {
    this.cnss.set(null);
    this.api.cnss(this.period()).subscribe({ next: c => this.cnss.set(c), error: e => this.fail(e) });
  }

  private loadIr(): void {
    this.ir.set(null);
    this.api.ir(this.period()).subscribe({ next: r => this.ir.set(r), error: e => this.fail(e) });
  }

  /** pay: open the payment form once loaded, when there is something to pay. */
  private loadCimr(pay = false): void {
    this.cimr.set(null);
    this.api.cimr(this.period()).subscribe({
      next: r => {
        this.cimr.set(r);
        if (!pay) return;
        if (this.canWrite() && stateKey(r.state) === 'toPay') this.openStatus('cimr', r.state, 'PAID');
        else this.toast.show(this.i18n.t('nx.dc.cimr.nothingToPay', { month: this.monthName(r.state.period) }), { type: 'error' });
      },
      error: e => this.fail(e),
    });
  }

  private loadDts(): void {
    this.dts.set(null);
    this.api.dts(this.year()).subscribe({ next: d => this.dts.set(d), error: e => this.fail(e) });
  }

  /** The year in the calendar and the DTS, the month elsewhere. */
  openContributions(): void {
    const section = this.section();
    this.contributions.set({
      period: section === 'cnss' || section === 'ir' || section === 'cimr' ? this.period() : String(this.year()),
      contributions: section === 'cnss' ? ['CNSS', 'AMO', 'FAMILY_ALLOWANCE', 'TRAINING_TAX'] : section === 'ir' ? ['IR'] : section === 'cimr' ? ['CIMR'] : [], family: false,
    });
  }

  // ── CNSS ──

  importPreetabli(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    this.api.importPreetabli(this.period(), file).subscribe({
      next: c => { this.busy.set(false); this.cnss.set(c); this.loadYear(); this.toast.show(this.i18n.t('nx.dc.cnss.imported', { n: c.preetabli?.insured ?? 0 }), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  prepare(): void {
    this.busy.set(true);
    this.api.prepareCnss(this.period()).subscribe({
      next: c => { this.busy.set(false); this.cnss.set(c); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  lineEditable(c: CnssDeclaration, l: CnssLine): boolean { return this.canWrite() && c.editable && c.prepared && l.id != null; }

  saveLine(l: CnssLine, days: number, situation: string | null): void {
    if (!l.id) return;
    const d = Math.max(0, Math.min(26, Math.round(Number.isFinite(days) ? days : l.days)));
    this.busy.set(true);
    this.api.updateLine(l.id, daysForSituation(situation, d), situation).subscribe({
      next: c => { this.busy.set(false); this.cnss.set(c); },
      error: e => { this.busy.set(false); this.fail(e); this.loadCnss(); },
    });
  }

  downloadCnss(): void {
    const c = this.cnss();
    if (!c?.fileReady) return;
    this.busy.set(true);
    this.api.cnssFile(c.state.period).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, c.fileName || `DS_${c.state.period}.txt`); this.loadCnss(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── IR ──

  downloadIr(): void {
    const r = this.ir();
    if (!r) return;
    this.busy.set(true);
    this.api.irPdf(r.state.period).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, `ir-${r.state.period}.pdf`); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  sum(s: DeclarationState): number { return (Number(s.principal) || 0) + (Number(s.penalty) || 0) + (Number(s.surcharge) || 0); }

  // ── DTS ──

  suggest(x: ExemptNature): string | null { return suggestNature(x.lineCode, x.label); }
  nature(code: string): string { return natureLabel(code); }

  setNature(x: ExemptNature, code: string): void {
    if (!code) return;
    this.busy.set(true);
    this.api.setNature(x.lineCode, code).subscribe({
      next: () => { this.busy.set(false); this.loadDts(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  downloadDts(): void {
    const d = this.dts();
    if (!d?.fileReady) return;
    this.busy.set(true);
    this.api.dtsFile(this.year()).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, d.fileName || `DTS_${this.year()}.xml`); this.loadDts(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Statuses ──

  openStatus(kind: Kind, s: DeclarationState, status: 'FILED' | 'PAID'): void {
    this.form.set({
      kind, period: s.period, status, filedOn: s.filedOn ?? this.todayIso, paidOn: s.paidOn ?? this.todayIso,
      paymentMethod: s.paymentMethod ?? (kind === 'ir' ? 'SIR' : ''), paymentReference: s.paymentReference ?? '', receiptNumber: s.receiptNumber ?? '',
      principal: s.principal ?? s.amount ?? null, penalty: s.penalty, surcharge: s.surcharge,
    });
  }

  formSubtitle(f: StatusForm): string {
    const what = this.i18n.t('nx.dc.kind.' + (f.kind === 'cnss' ? 'CNSS_BDS' : f.kind === 'ir' ? 'IR_MONTHLY' : f.kind === 'cimr' ? 'CIMR' : 'DTS_ANNUAL'));
    return `${what} · ${f.kind === 'dts' ? f.period : this.monthName(f.period)}`;
  }

  formValid(f: StatusForm): boolean {
    if (f.status === 'FILED') return !!f.filedOn && f.filedOn <= this.todayIso;
    if (f.kind === 'cimr' && !(Number(f.principal) > 0)) return false;
    return !!f.paidOn && f.paidOn <= this.todayIso && (f.kind !== 'ir' || !!f.paymentMethod);
  }

  saveStatus(f: StatusForm): void {
    const body: StatusRequest = f.status === 'FILED' ? { status: 'FILED', filedOn: f.filedOn } : {
      status: 'PAID', paidOn: f.paidOn, paymentMethod: f.paymentMethod || null, paymentReference: f.paymentReference.trim() || null,
      receiptNumber: f.receiptNumber.trim() || null, principal: f.principal, penalty: f.penalty, surcharge: f.surcharge,
    };
    this.busy.set(true);
    this.api.setStatus(f.kind, f.period, body).subscribe({
      next: () => { this.busy.set(false); this.form.set(null); this.afterStatus(f.kind); this.toast.show(this.i18n.t('nx.dc.saved'), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  reopen(kind: Kind, s: DeclarationState): void {
    this.busy.set(true);
    this.api.setStatus(kind, s.period, { status: 'TO_PREPARE' }).subscribe({
      next: () => { this.busy.set(false); this.afterStatus(kind); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  private afterStatus(kind: Kind): void {
    this.loadYear();
    if (kind === 'cnss') this.loadCnss();
    if (kind === 'ir') this.loadIr();
    if (kind === 'cimr') this.loadCimr();
    if (kind === 'dts') this.loadDts();
  }

  // ── Commune ──

  openCommune(): void {
    this.communeOpen.set(true);
    this.searchCommunes(this.overview()?.employer.communeName ?? '');
  }

  searchCommunes(q: string): void {
    this.communeQuery.set(q);
    this.api.communes(q).subscribe({ next: c => this.communes.set(c), error: e => this.fail(e) });
  }

  pickCommune(c: Commune): void {
    this.api.saveCommune(c.code).subscribe({
      next: e => { this.communeOpen.set(false); this.overview.update(o => o ? { ...o, employer: e } : o); if (this.section() === 'dts') this.loadDts(); },
      error: e => this.fail(e),
    });
  }

  // ── Display ──

  key(s: DeclarationState): string { return stateKey(s); }
  tone(s: DeclarationState): string { return stateTone(s); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }
  pad(n: number): string { return String(n).padStart(2, '0'); }

  missingList(keys: string[]): string { return keys.map(k => this.i18n.t('nx.dc.emp.field.' + k)).join(', '); }

  monthName(period: string): string {
    const lang = this.i18n.currentLang();
    const s = new Date(period + '-15T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }

  /** month: 1–12 (a month after this one means last year's), or none for last month. */
  private periodOf(month: unknown): string {
    const m = Number(month);
    if (!m || m < 1 || m > 12) return lastMonth();
    const now = new Date();
    const y = m > now.getMonth() + 1 ? now.getFullYear() - 1 : now.getFullYear();
    return `${y}-${String(m).padStart(2, '0')}`;
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'declarations.calendar.open': () => this.setSection('calendar'),
    'declarations.cnss.open': (month: unknown) => this.open('cnss', this.periodOf(month)),
    'declarations.ir.open': (month: unknown) => this.open('ir', this.periodOf(month)),
    'declarations.cimr.open': (month: unknown) => this.open('cimr', this.periodOf(month)),
    'declarations.cimr.pay': (month: unknown) => {
      this.period.set(this.periodOf(month));
      this.section.set('cimr');
      this.loadCimr(true);
    },
    'declarations.dts.open': () => this.setSection('dts'),
    'declarations.contributions.export': (said: unknown) => {
      const ask = readContributions(String(said ?? ''));
      this.contributions.set({ ...ask, go: !!ask.period });
    },
    'declarations.cnss.download': (month: unknown) => {
      this.period.set(this.periodOf(month));
      this.section.set('cnss');
      this.api.cnss(this.period()).subscribe({ next: c => { this.cnss.set(c); if (c.fileReady && this.canWrite()) this.downloadCnss(); else this.toast.show(this.i18n.t('nx.dc.cnss.notReady'), { type: 'error' }); }, error: e => this.fail(e) });
    },
    'declarations.ir.pdf': (month: unknown) => {
      this.period.set(this.periodOf(month));
      this.section.set('ir');
      this.api.ir(this.period()).subscribe({ next: r => { this.ir.set(r); if (r.state.payrollValidated) this.downloadIr(); }, error: e => this.fail(e) });
    },
  }));
}
