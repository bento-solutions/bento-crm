import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, forkJoin } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { Employee, PayrollApi } from '../../services/domains/payroll.service';
import {
  BracketRow, CareerEvent, CareerStatus, Grade, HrApi, MAX_LEVEL, OrgUnit, PromotionRule, RaiseType,
} from '../../services/domains/hr.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { EmployeeRecordApi, Qualification } from '../../services/domains/employee-record.service';
import { TreeUnit, barPercent, flatTree, orgTree, possibleParents, promotionDate } from './hr-core';
import { toFraction, toPercent } from './payroll-core';
import { todayIso } from './time-core';

export type HrSection = 'org' | 'grades' | 'grid' | 'promotions' | 'brackets';
const SECTIONS: HrSection[] = ['org', 'grades', 'grid', 'promotions', 'brackets'];

interface UnitForm { id?: string; parentId: string | null; name: string; costCenterId: string | null; managerEmployeeId: string | null; position: number }
interface GradeForm { id?: string; code: string; name: string; rank: number; active: boolean; bracket: { effectiveFrom: string; min: number | null; mid: number | null; max: number | null } }
interface RuleForm { id?: string; fromGradeId: string | null; toGradeId: string | null; raiseType: RaiseType; raiseValue: number | null; minMonthsInGrade: number; active: boolean }
interface PromoForm { employeeId: string | null; toGradeId: string | null; decidedOn: string; overrideReason: string; note: string }

const today = () => todayIso();

/**
 * HR → Hierarchies (HR plan step 2): the org chart (4 levels, each unit tied to a cost centre, as a diagram or a list),
 * grades and their dated salary brackets, the promotion grid, promotions (the 1st of the following month, cancellable
 * until that month's payroll is validated) and the pay-bracket report. HR_READ to see, HR_WRITE to change.
 */
@Component({
  selector: 'app-hr-hierarchies',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, NgTemplateOutlet, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent],
  styles: [`
    .org, .org ul { display: flex; justify-content: center; margin: 0; padding: 0; list-style: none; position: relative; }
    .org ul { padding-top: 18px; }
    .org li { position: relative; padding: 18px 6px 0; display: flex; flex-direction: column; align-items: center; }
    .org li::before, .org li::after { content: ''; position: absolute; top: 0; inset-inline-end: 50%; width: 50%; height: 18px; border-top: 1px solid var(--color-line); }
    .org li::after { inset-inline-end: auto; inset-inline-start: 50%; border-inline-start: 1px solid var(--color-line); }
    .org li:only-child::before, .org li:only-child::after { display: none; }
    .org li:only-child { padding-top: 0; }
    .org li:first-child::before, .org li:last-child::after { border: 0 none; }
    .org li:last-child::before { border-inline-end: 1px solid var(--color-line); border-start-end-radius: 6px; }
    .org li:first-child::after { border-start-start-radius: 6px; }
    .org ul::before { content: ''; position: absolute; top: 0; inset-inline-start: 50%; height: 18px; border-inline-start: 1px solid var(--color-line); }
    .org > li { padding-top: 0; }
    .org > li::before, .org > li::after { display: none; }
    .bar { position: relative; height: 8px; border-radius: 4px; background: var(--color-tile); }
    .bar > i { position: absolute; top: -3px; width: 3px; height: 14px; border-radius: 2px; background: var(--color-black); margin-inline-start: -1.5px; }
    .bar > b { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--color-faint); inset-inline-start: 50%; }
  `],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="'' + units().length" [label]="'nx.hr.kpi.units' | translate" [loading]="loading()" [selected]="section() === 'org'" />
      <app-kpi-card [value]="'' + activeGrades().length" [label]="'nx.hr.kpi.grades' | translate" [loading]="loading()" [selected]="section() === 'grades'" />
      <app-kpi-card [value]="'' + planned().length" [label]="'nx.hr.kpi.planned' | translate" [loading]="loading()" [selected]="section() === 'promotions'" />
      <app-kpi-card [value]="'' + outside().length" [label]="'nx.hr.kpi.outside' | translate" [loading]="loading()" [selected]="section() === 'brackets'" />
    </div>

    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-center gap-2 px-2">
        <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[640px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="setSection($any($event))" />
        @switch (section()) {
          @case ('org') {
            <app-segmented class="w-44" [onWhite]="true" [options]="viewOptions()" [value]="orgView()" (valueChange)="orgView.set($any($event))" />
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" (click)="openUnit()"><app-icon name="add" [size]="18" />{{ 'nx.hr.unit.new' | translate }}</button> }
          }
          @case ('grades') { @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" (click)="openGrade()"><app-icon name="add" [size]="18" />{{ 'nx.hr.grade.new' | translate }}</button> } }
          @case ('grid') { @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" [disabled]="grades().length < 2" (click)="openRule()"><app-icon name="add" [size]="18" />{{ 'nx.hr.rule.new' | translate }}</button> } }
          @case ('promotions') {
            <select class="field h-9 w-44" name="promo-status" [attr.aria-label]="'nx.hr.promo.status' | translate" [ngModel]="promoStatus()" (ngModelChange)="promoStatus.set($event)">
              <option [ngValue]="null">{{ 'nx.pc.all' | translate }}</option>
              @for (s of statuses; track s) { <option [ngValue]="s">{{ ('nx.hr.status.' + s) | translate }}</option> }
            </select>
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" [disabled]="!rules().length" (click)="openPromotion()"><app-icon name="trending_up" [size]="18" />{{ 'nx.hr.promo.new' | translate }}</button> }
          }
          @case ('brackets') {
            <label class="ms-auto flex items-center gap-2 text-[13px]"><input type="checkbox" name="br-outside" [ngModel]="onlyOutside()" (ngModelChange)="onlyOutside.set($event)" />{{ 'nx.hr.br.onlyOutside' | translate }}</label>
          }
        }
      </div>

      <div class="mt-3">
        @switch (section()) {
          <!-- ── Org chart ── -->
          @case ('org') {
            @if (!units().length) {
              @if (!loading()) { <app-empty-state icon="account_tree" [title]="'nx.hr.unit.emptyTitle' | translate" [text]="'nx.hr.unit.emptyText' | translate" /> }
            } @else if (orgView() === 'chart') {
              <div class="hscroll px-2 pb-2">
                <ul class="org min-w-max">
                  @for (u of tree(); track u.id) { <ng-container [ngTemplateOutlet]="node" [ngTemplateOutletContext]="{ $implicit: u }" /> }
                </ul>
              </div>
            } @else {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.hr.unit.name' | translate }}</th><th>{{ 'nx.hr.unit.level' | translate }}</th>
                    <th>{{ 'nx.hr.unit.manager' | translate }}</th><th>{{ 'nx.hr.unit.code' | translate }}</th>
                    <th class="text-end">{{ 'nx.hr.unit.headcount' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (u of flat(); track u.id) {
                      <tr>
                        <td><span [style.padding-inline-start.px]="u.depth * 20" class="font-medium">{{ u.name }}</span></td>
                        <td class="t-muted">{{ ('nx.hr.level.' + u.level) | translate }}</td>
                        <td>{{ u.managerName || '—' }}</td>
                        <td class="t-muted num">{{ u.costCenterCode ? u.costCenterCode : (u.postsToCode ? ('nx.hr.unit.inherits' | translate: { code: u.postsToCode }) : '—') }}</td>
                        <td class="t-num">{{ u.headcount }}</td>
                        <td class="whitespace-nowrap text-end">
                          @if (canWrite()) {
                            @if (u.level < maxLevel) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openUnit(undefined, u)" [attr.aria-label]="'nx.hr.unit.addUnder' | translate"><app-icon name="add" [size]="16" /></button> }
                            <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" (click)="openUnit(u)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                            <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="removeUnit(u)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.hr.unit.hint' | translate }}</p>
          }

          <!-- ── Grades ── -->
          @case ('grades') {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'nx.hr.grade.code' | translate }}</th><th>{{ 'nx.hr.grade.name' | translate }}</th><th class="text-end">{{ 'nx.hr.grade.rank' | translate }}</th>
                  <th class="text-end">{{ 'nx.hr.br.min' | translate }}</th><th class="text-end">{{ 'nx.hr.br.mid' | translate }}</th><th class="text-end">{{ 'nx.hr.br.max' | translate }}</th>
                  <th>{{ 'nx.hr.br.from' | translate }}</th><th class="text-end">{{ 'nx.hr.unit.headcount' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (g of grades(); track g.id) {
                    <tr [class.opacity-60]="!g.active">
                      <td class="num font-medium">{{ g.code }}</td>
                      <td>{{ g.name }} @if (!g.active) { <span class="chip chip-neutral ms-1">{{ 'nx.hr.grade.inactive' | translate }}</span> }</td>
                      <td class="t-num">{{ g.rank }}</td>
                      <td class="t-num">{{ g.bracket ? money(g.bracket.min) : '—' }}</td>
                      <td class="t-num">{{ g.bracket ? money(g.bracket.mid) : '—' }}</td>
                      <td class="t-num">{{ g.bracket ? money(g.bracket.max) : '—' }}</td>
                      <td class="t-muted num">{{ g.bracket ? date(g.bracket.effectiveFrom) : ('nx.hr.br.none' | translate) }}</td>
                      <td class="t-num">{{ g.headcount }}</td>
                      <td class="whitespace-nowrap text-end">
                        @if (canWrite()) {
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openGrade(g)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                          <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy() || !g.active" (click)="removeGrade(g)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="9">@if (!loading()) { <app-empty-state icon="military_tech" [title]="'nx.hr.grade.emptyTitle' | translate" [text]="'nx.hr.grade.emptyText' | translate" /> }</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }

          <!-- ── Promotion grid ── -->
          @case ('grid') {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'nx.hr.rule.from' | translate }}</th><th>{{ 'nx.hr.rule.to' | translate }}</th><th class="text-end">{{ 'nx.hr.rule.raise' | translate }}</th>
                  <th class="text-end">{{ 'nx.hr.rule.minMonths' | translate }}</th><th>{{ 'nx.hr.rule.state' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (r of rules(); track r.id) {
                    <tr>
                      <td><span class="num font-medium">{{ r.fromGradeCode }}</span> · {{ r.fromGradeName }}</td>
                      <td><span class="num font-medium">{{ r.toGradeCode }}</span> · {{ r.toGradeName }}</td>
                      <td class="t-num">{{ raiseLabel(r) }}</td>
                      <td class="t-num">{{ r.minMonthsInGrade }}</td>
                      <td><span class="chip" [class.chip-pos]="r.active" [class.chip-neutral]="!r.active">{{ (r.active ? 'nx.hr.rule.active' : 'nx.hr.rule.off') | translate }}</span></td>
                      <td class="whitespace-nowrap text-end">
                        @if (canWrite()) {
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openRule(r)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                          <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="removeRule(r)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="6">@if (!loading()) { <app-empty-state icon="stairs" [title]="'nx.hr.rule.emptyTitle' | translate" [text]="'nx.hr.rule.emptyText' | translate" /> }</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.hr.rule.hint' | translate }}</p>
          }

          <!-- ── Promotions ── -->
          @case ('promotions') {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.hr.promo.step' | translate }}</th>
                  <th class="text-end">{{ 'nx.hr.promo.before' | translate }}</th><th class="text-end">{{ 'nx.hr.promo.after' | translate }}</th>
                  <th>{{ 'nx.hr.promo.decided' | translate }}</th><th>{{ 'nx.hr.promo.effective' | translate }}</th><th>{{ 'nx.hr.promo.status' | translate }}</th>
                  <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                </tr></thead>
                <tbody>
                  @for (p of shownPromotions(); track p.id) {
                    <tr>
                      <td><div class="font-medium">{{ p.employeeName }}</div>
                        @if (p.overrideReason || p.note) { <div class="text-[12px] text-secondary">{{ p.overrideReason || p.note }}</div> }</td>
                      <td class="num whitespace-nowrap">{{ p.gradeBeforeCode }} → {{ p.gradeAfterCode }}</td>
                      <td class="t-num">{{ money(p.salaryBefore) }}</td>
                      <td class="t-num">{{ money(p.salaryAfter) }}
                        @if (p.raisedToMinimum) { <div class="text-[11px] text-secondary">{{ 'nx.hr.promo.toMin' | translate }}</div> }</td>
                      <td class="t-muted num">{{ date(p.decidedOn) }}</td>
                      <td class="num">{{ date(p.effectiveDate) }}</td>
                      <td><span class="chip" [class.chip-pos]="p.status === 'APPLIED'" [class.chip-neutral]="p.status === 'PLANNED'" [class.chip-neg]="p.status === 'CANCELLED'">{{ ('nx.hr.status.' + p.status) | translate }}</span></td>
                      <td class="text-end">
                        @if (canWrite() && p.cancellable) {
                          <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="cancelPromotion(p)">{{ 'nx.hr.promo.cancel' | translate }}</button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="8">@if (!loading()) { <app-empty-state icon="trending_up" [title]="'nx.hr.promo.emptyTitle' | translate" [text]="'nx.hr.promo.emptyText' | translate" /> }</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }

          <!-- ── Pay-bracket report ── -->
          @case ('brackets') {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'nx.hr.grade.code' | translate }}</th><th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.hr.unit.name' | translate }}</th>
                  <th class="text-end">{{ 'nx.pr.col.gross' | translate }}</th><th class="text-end">{{ 'nx.hr.br.min' | translate }}</th><th class="text-end">{{ 'nx.hr.br.max' | translate }}</th>
                  <th class="w-48">{{ 'nx.hr.br.position' | translate }}</th><th class="text-end">{{ 'nx.hr.br.compa' | translate }}</th><th>{{ 'nx.hr.promo.status' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (r of shownReport(); track r.employeeId) {
                    <tr>
                      <td class="num font-medium">{{ r.gradeCode }}</td>
                      <td><div class="font-medium">{{ r.name }}</div><div class="text-[12px] text-secondary">{{ r.jobTitle || '—' }}</div></td>
                      <td class="t-muted">{{ r.orgUnitName || '—' }}</td>
                      <td class="t-num">{{ money(r.salary) }}</td>
                      <td class="t-num">{{ r.min !== null ? money(r.min) : '—' }}</td>
                      <td class="t-num">{{ r.max !== null ? money(r.max) : '—' }}</td>
                      <td>
                        @if (r.position !== null) {
                          <div class="bar" [attr.aria-label]="'nx.hr.br.positionOf' | translate: { pct: r.position }"><b></b><i [style.inset-inline-start.%]="bar(r.position)"></i></div>
                          <div class="mt-1 text-[11px] text-secondary num">{{ r.position }} %</div>
                        } @else { <span class="t-muted">—</span> }
                      </td>
                      <td class="t-num">{{ r.compaRatio ?? '—' }}</td>
                      <td><span class="chip" [class.chip-pos]="r.status === 'INSIDE'" [class.chip-neg]="r.status === 'BELOW' || r.status === 'ABOVE'" [class.chip-neutral]="r.status === 'NO_BRACKET'">{{ ('nx.hr.br.' + r.status) | translate }}</span></td>
                    </tr>
                  } @empty {
                    <tr><td colspan="9">@if (!loading()) { <app-empty-state icon="leaderboard" [title]="'nx.hr.br.emptyTitle' | translate" [text]="'nx.hr.br.emptyText' | translate" /> }</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }
      </div>
    </section>

    <!-- One unit of the diagram, its units under it. -->
    <ng-template #node let-u>
      <li>
        <button type="button" class="card w-48 border border-line px-3 py-2 text-start shadow-none" [class.cursor-default]="!canWrite()" (click)="canWrite() && openUnit(u)">
          <div class="text-[11px] uppercase tracking-wide text-faint">{{ ('nx.hr.level.' + u.level) | translate }}</div>
          <div class="truncate text-[13px] font-semibold">{{ u.name }}</div>
          <div class="truncate text-[12px] text-secondary">{{ u.managerName || ('nx.hr.unit.noManager' | translate) }}</div>
          <div class="mt-1 flex items-center gap-1 text-[11px]">
            <span class="chip chip-neutral num">{{ u.costCenterCode || u.postsToCode || '—' }}</span>
            <span class="ms-auto text-secondary">{{ 'nx.hr.unit.people' | translate: { n: u.headcount } }}</span>
          </div>
        </button>
        @if (u.children.length) {
          <ul>@for (c of u.children; track c.id) { <ng-container [ngTemplateOutlet]="node" [ngTemplateOutletContext]="{ $implicit: c }" /> }</ul>
        }
      </li>
    </ng-template>

    <!-- ── Unit dialog ── -->
    @if (unitForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.hr.unit.edit' : 'nx.hr.unit.new') | translate" [width]="560" [closeLabel]="'nx.pr.cancel' | translate" (closed)="unitForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.hr.unit.name' | translate }} *</span>
            <input class="field" name="u-name" maxlength="120" [(ngModel)]="f.name" /></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.unit.parent' | translate }}</span>
            <select class="field" name="u-parent" [(ngModel)]="f.parentId">
              <option [ngValue]="null">{{ 'nx.hr.unit.top' | translate }}</option>
              @for (p of parentsFor(f); track p.id) { <option [ngValue]="p.id">{{ indent(p) }}{{ p.name }}</option> }
            </select>
            <span class="mt-1.5 block text-[12px] text-secondary">{{ ('nx.hr.level.' + levelOf(f)) | translate }}</span></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.unit.code' | translate }}</span>
            <select class="field" name="u-cc" [(ngModel)]="f.costCenterId">
              <option [ngValue]="null">{{ 'nx.hr.unit.inheritParent' | translate }}</option>
              @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
            </select>
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.hr.unit.codeHint' | translate }}</span></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.unit.manager' | translate }}</span>
            <select class="field" name="u-manager" [(ngModel)]="f.managerEmployeeId">
              <option [ngValue]="null">—</option>
              @for (e of activeEmployees(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.unit.position' | translate }}</span>
            <input type="number" step="1" class="field num" name="u-pos" [(ngModel)]="f.position" /></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="unitForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim()" (click)="saveUnit(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Grade dialog ── -->
    @if (gradeForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.hr.grade.edit' : 'nx.hr.grade.new') | translate" [width]="640" [closeLabel]="'nx.pr.cancel' | translate" (closed)="gradeForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-[8rem_1fr_6rem]" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.hr.grade.code' | translate }} *</span>
            <input class="field num uppercase" name="g-code" maxlength="20" [(ngModel)]="f.code" /></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.grade.name' | translate }} *</span>
            <input class="field" name="g-name" maxlength="120" [(ngModel)]="f.name" /></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.grade.rank' | translate }}</span>
            <input type="number" step="1" class="field num" name="g-rank" [(ngModel)]="f.rank" /></label>
          @if (f.id) {
            <label class="flex items-center gap-2 text-[13px] min-[640px]:col-span-3"><input type="checkbox" name="g-active" [(ngModel)]="f.active" />{{ 'nx.hr.grade.activeLabel' | translate }}</label>
          }
        </fieldset>
        <div class="card mt-2 grid gap-3 p-4">
          <div class="text-[13px] font-semibold">{{ 'nx.hr.br.title' | translate }}</div>
          @if (gradeById(f.id); as g) {
            @for (b of g.brackets; track b.id) {
              <div class="flex flex-wrap items-center gap-3 text-[13px]">
                <span class="num w-24 text-secondary">{{ date(b.effectiveFrom) }}</span>
                <span class="num">{{ money(b.min) }} · {{ money(b.mid) }} · {{ money(b.max) }}</span>
                @if (canWrite()) { <button type="button" class="btn btn-white btn-icon btn-sm ms-auto w-8" [disabled]="busy()" (click)="removeBracket(g, b.id!)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
              </div>
            }
          }
          <div class="grid grid-cols-2 gap-2 min-[640px]:grid-cols-4">
            <label class="block"><span class="field-label">{{ 'nx.hr.br.from' | translate }}</span>
              <input type="date" class="field num" name="b-from" [(ngModel)]="f.bracket.effectiveFrom" /></label>
            <label class="block"><span class="field-label">{{ 'nx.hr.br.min' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="b-min" [(ngModel)]="f.bracket.min" /></label>
            <label class="block"><span class="field-label">{{ 'nx.hr.br.mid' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="b-mid" [placeholder]="midHint(f)" [(ngModel)]="f.bracket.mid" /></label>
            <label class="block"><span class="field-label">{{ 'nx.hr.br.max' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="b-max" [(ngModel)]="f.bracket.max" /></label>
          </div>
          <span class="text-[12px] text-secondary">{{ 'nx.hr.br.hint' | translate }}</span>
          @if (bracketInvalid(f)) { <span class="field-error">{{ 'nx.hr.br.order' | translate }}</span> }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="gradeForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.code.trim() || !f.name.trim() || bracketInvalid(f)" (click)="saveGrade(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Grid step dialog ── -->
    @if (ruleForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.hr.rule.edit' : 'nx.hr.rule.new') | translate" [width]="560" [closeLabel]="'nx.pr.cancel' | translate" (closed)="ruleForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.hr.rule.from' | translate }} *</span>
            <select class="field" name="r-from" [(ngModel)]="f.fromGradeId">
              <option [ngValue]="null">—</option>
              @for (g of activeGrades(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.rule.to' | translate }} *</span>
            <select class="field" name="r-to" [(ngModel)]="f.toGradeId">
              <option [ngValue]="null">—</option>
              @for (g of activeGrades(); track g.id) { @if (g.id !== f.fromGradeId) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> } }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.rule.raiseType' | translate }}</span>
            <select class="field" name="r-type" [(ngModel)]="f.raiseType">
              <option ngValue="PERCENT">{{ 'nx.hr.rule.PERCENT' | translate }}</option>
              <option ngValue="AMOUNT">{{ 'nx.hr.rule.AMOUNT' | translate }}</option>
            </select></label>
          <label class="block"><span class="field-label">{{ (f.raiseType === 'PERCENT' ? 'nx.hr.rule.valuePct' : 'nx.hr.rule.valueAmount') | translate }} *</span>
            <input type="number" min="0" step="any" class="field num" name="r-value" [(ngModel)]="f.raiseValue" /></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.rule.minMonths' | translate }}</span>
            <input type="number" min="0" step="1" class="field num" name="r-months" [(ngModel)]="f.minMonthsInGrade" /></label>
          <label class="flex items-center gap-2 self-end pb-2 text-[13px]"><input type="checkbox" name="r-active" [(ngModel)]="f.active" />{{ 'nx.hr.rule.active' | translate }}</label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="ruleForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !ruleValid(f)" (click)="saveRule(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── Promotion dialog: preview first, then confirm ── -->
    @if (promoForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.hr.promo.new' | translate" [width]="620" [closeLabel]="'nx.pr.cancel' | translate" (closed)="promoForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.pr.col.name' | translate }} *</span>
            <select class="field" name="p-emp" [(ngModel)]="f.employeeId" (ngModelChange)="f.toGradeId = null; preview.set(null); loadQualifications($event)">
              <option [ngValue]="null">—</option>
              @for (e of promotable(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }} · {{ e.profile?.gradeCode }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.promo.toGrade' | translate }} *</span>
            <select class="field" name="p-grade" [(ngModel)]="f.toGradeId" (ngModelChange)="refreshPreview(f)">
              <option [ngValue]="null">—</option>
              @for (r of stepsFor(f.employeeId); track r.id) { <option [ngValue]="r.toGradeId">{{ r.toGradeCode }} · {{ r.toGradeName }} ({{ raiseLabel(r) }})</option> }
            </select>
            @if (f.employeeId && !stepsFor(f.employeeId).length) { <span class="field-error mt-1 block">{{ 'nx.hr.promo.noStep' | translate }}</span> }</label>
          <label class="block"><span class="field-label">{{ 'nx.hr.promo.decided' | translate }}</span>
            <input type="date" class="field num" name="p-decided" [(ngModel)]="f.decidedOn" (ngModelChange)="refreshPreview(f)" />
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.hr.promo.appliesOn' | translate: { date: date(effective(f)) } }}</span></label>
          <label class="block"><span class="field-label">{{ 'nx.hr.promo.note' | translate }}</span>
            <input class="field" name="p-note" maxlength="500" [(ngModel)]="f.note" /></label>
        </fieldset>
        <!-- For information: the grid decides, not the diplomas. -->
        @if (f.employeeId && qualifications(); as list) {
          <div class="card mt-2 p-4 text-[13px]">
            <div class="font-semibold">{{ 'nx.hr.tab.qualifications' | translate }}</div>
            @for (q of list; track q.id) {
              <div class="mt-1"><span class="font-medium">{{ q.title }}</span><span class="ms-1.5 text-secondary">{{ qualificationLine(q) }}</span></div>
            } @empty { <p class="mt-1 text-secondary">{{ 'nx.ql.emptyTitle' | translate }}</p> }
          </div>
        }
        @if (preview(); as p) {
          <div class="card mt-2 grid gap-2 p-4 text-[13px]">
            <div class="flex flex-wrap items-baseline gap-2">
              <span class="num">{{ p.gradeBeforeCode }} → <b>{{ p.gradeAfterCode }}</b></span>
              <span class="ms-auto num">{{ money(p.salaryBefore) }} → <b>{{ money(p.salaryAfter) }}</b></span>
            </div>
            <div class="text-secondary">{{ 'nx.hr.promo.previewDate' | translate: { date: date(p.effectiveDate), months: p.monthsInGrade ?? 0 } }}</div>
            @if (p.raisedToMinimum) { <div class="text-secondary">{{ 'nx.hr.promo.raisedToMin' | translate }}</div> }
            @for (w of p.warnings ?? []; track w) { <div class="field-error">{{ ('nx.hr.promo.w.' + w) | translate }}</div> }
            @if (p.warnings?.length) {
              <label class="block"><span class="field-label">{{ 'nx.hr.promo.reason' | translate }} *</span>
                <input class="field" name="p-reason" maxlength="500" [(ngModel)]="f.overrideReason" /></label>
            }
          </div>
        }
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="promoForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !preview() || (!!preview()?.warnings?.length && !f.overrideReason.trim())" (click)="promote(f)">{{ 'nx.hr.promo.confirm' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class HrHierarchiesComponent implements OnInit {
  private hr = inject(HrApi);
  private payroll = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  readonly groups = inject(LedgerGroupsStore);

  protected readonly maxLevel = MAX_LEVEL;
  protected readonly statuses: CareerStatus[] = ['PLANNED', 'APPLIED', 'CANCELLED'];
  section = signal<HrSection>('org');
  orgView = signal<'chart' | 'list'>('chart');
  loading = signal(true);
  busy = signal(false);
  units = signal<OrgUnit[]>([]);
  grades = signal<Grade[]>([]);
  rules = signal<PromotionRule[]>([]);
  promotions = signal<CareerEvent[]>([]);
  report = signal<BracketRow[]>([]);
  employees = signal<Employee[]>([]);
  promoStatus = signal<CareerStatus | null>(null);
  onlyOutside = signal(false);

  unitForm = signal<UnitForm | null>(null);
  gradeForm = signal<GradeForm | null>(null);
  ruleForm = signal<RuleForm | null>(null);
  promoForm = signal<PromoForm | null>(null);
  /** The qualifications of the employee being promoted, read-only; null until they are known. */
  private records = inject(EmployeeRecordApi);
  qualifications = signal<Qualification[] | null>(null);
  loadQualifications(employeeId: string | null): void {
    this.qualifications.set(null);
    if (!employeeId) return;
    this.records.qualifications(employeeId).subscribe({
      next: list => { if (this.promoForm()?.employeeId === employeeId) this.qualifications.set(list ?? []); },
      error: () => undefined,
    });
  }
  qualificationLine(q: Qualification): string { return [q.level, q.school, q.specialty, q.obtainedYear, q.mention].filter(x => !!x).join(' · '); }
  preview = signal<CareerEvent | null>(null);

  tree = computed(() => orgTree(this.units()));
  flat = computed(() => flatTree(this.tree()));
  activeGrades = computed(() => this.grades().filter(g => g.active));
  activeEmployees = computed(() => this.employees().filter(e => e.active));
  planned = computed(() => this.promotions().filter(p => p.status === 'PLANNED'));
  outside = computed(() => this.report().filter(r => r.status === 'BELOW' || r.status === 'ABOVE'));
  shownPromotions = computed(() => { const s = this.promoStatus(); return this.promotions().filter(p => !s || p.status === s); });
  shownReport = computed(() => this.onlyOutside() ? this.outside() : this.report());
  /** Employees with a grade and no promotion planned. */
  promotable = computed(() => this.activeEmployees().filter(e => e.profile?.gradeId && !e.profile?.plannedPromotion));

  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.hr.section.' + s) })));
  viewOptions = computed<SegOption[]>(() => [
    { value: 'chart', label: this.i18n.t('nx.hr.view.chart') }, { value: 'list', label: this.i18n.t('nx.hr.view.list') },
  ]);

  ngOnInit(): void {
    this.groups.ensure(true);
    this.load();
  }

  canWrite(): boolean { return this.state.hasAuthority('HR_WRITE'); }

  load(): void {
    this.loading.set(true);
    forkJoin({
      units: this.hr.units(), grades: this.hr.grades(), rules: this.hr.rules(), promotions: this.hr.promotions(),
      report: this.hr.bracketReport(), employees: this.payroll.employees(),
    }).subscribe({
      next: r => {
        this.units.set(r.units ?? []); this.grades.set(r.grades ?? []); this.rules.set(r.rules ?? []);
        this.promotions.set(r.promotions ?? []); this.report.set(r.report ?? []); this.employees.set(r.employees ?? []);
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setSection(s: HrSection): void { if (SECTIONS.includes(s)) this.section.set(s); }

  // ── Units ──

  openUnit(u?: OrgUnit, parent?: OrgUnit): void {
    this.unitForm.set({ id: u?.id, parentId: u ? u.parentId : parent?.id ?? null, name: u?.name ?? '', costCenterId: u?.costCenterId ?? null,
      managerEmployeeId: u?.managerEmployeeId ?? null, position: u?.position ?? 0 });
  }

  parentsFor(f: UnitForm): TreeUnit[] {
    const ok = new Set(possibleParents(this.units(), f.id ?? null).map(u => u.id));
    return this.flat().filter(u => ok.has(u.id));
  }

  levelOf(f: UnitForm): number { return f.parentId ? (this.units().find(u => u.id === f.parentId)?.level ?? 0) + 1 : 1; }
  indent(u: TreeUnit): string { return ' '.repeat(u.depth); }

  saveUnit(f: UnitForm): void {
    this.run(this.hr.saveUnit({ parentId: f.parentId, name: f.name.trim(), costCenterId: f.costCenterId, managerEmployeeId: f.managerEmployeeId,
      position: Number(f.position) || 0 }, f.id), () => { this.unitForm.set(null); this.toast.show(this.i18n.t('nx.hr.unit.saved'), { type: 'success' }); });
  }

  async removeUnit(u: OrgUnit): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.hr.unit.confirmDelete', { name: u.name }), message: '', danger: true });
    if (ok) this.run(this.hr.removeUnit(u.id));
  }

  // ── Grades ──

  gradeById(id?: string): Grade | null { return id ? this.grades().find(g => g.id === id) ?? null : null; }

  openGrade(g?: Grade): void {
    this.gradeForm.set({ id: g?.id, code: g?.code ?? '', name: g?.name ?? '', rank: g?.rank ?? (this.grades().length + 1), active: g?.active ?? true,
      bracket: { effectiveFrom: today().slice(0, 4) + '-01-01', min: null, mid: null, max: null } });
  }

  private hasBracket(f: GradeForm): boolean { return f.bracket.min !== null && `${f.bracket.min}` !== '' && f.bracket.max !== null && `${f.bracket.max}` !== ''; }

  bracketInvalid(f: GradeForm): boolean {
    if (!this.hasBracket(f)) return false;
    const min = Number(f.bracket.min), max = Number(f.bracket.max);
    const mid = f.bracket.mid === null || `${f.bracket.mid}` === '' ? (min + max) / 2 : Number(f.bracket.mid);
    return !f.bracket.effectiveFrom || min < 0 || min > mid || mid > max;
  }

  midHint(f: GradeForm): string {
    return this.hasBracket(f) ? formatMoney((Number(f.bracket.min) + Number(f.bracket.max)) / 2) : '';
  }

  saveGrade(f: GradeForm): void {
    this.busy.set(true);
    this.hr.saveGrade({ code: f.code.trim().toUpperCase(), name: f.name.trim(), rank: Number(f.rank) || 0, active: f.active }, f.id).subscribe({
      next: g => {
        if (!this.hasBracket(f)) { this.done(); this.gradeForm.set(null); return; }
        const b = f.bracket;
        this.hr.saveBracket(g.id, { effectiveFrom: b.effectiveFrom, min: Number(b.min), mid: b.mid === null || `${b.mid}` === '' ? null : Number(b.mid), max: Number(b.max) })
          .subscribe({ next: () => { this.done(); this.gradeForm.set(null); }, error: e => this.fail(e) });
      },
      error: e => this.fail(e),
    });
  }

  removeBracket(g: Grade, bracketId: string): void { this.run(this.hr.removeBracket(g.id, bracketId)); }

  async removeGrade(g: Grade): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.hr.grade.confirmDelete', { code: g.code }), message: this.i18n.t('nx.hr.grade.confirmDeleteText'), danger: true });
    if (ok) this.run(this.hr.removeGrade(g.id));
  }

  // ── Grid ──

  raiseLabel(r: Pick<PromotionRule, 'raiseType' | 'raiseValue'>): string {
    return r.raiseType === 'PERCENT' ? `+${toPercent(r.raiseValue)} %` : `+${formatMoney(r.raiseValue)}`;
  }

  openRule(r?: PromotionRule): void {
    this.ruleForm.set({ id: r?.id, fromGradeId: r?.fromGradeId ?? null, toGradeId: r?.toGradeId ?? null, raiseType: r?.raiseType ?? 'PERCENT',
      raiseValue: r ? (r.raiseType === 'PERCENT' ? toPercent(r.raiseValue) : r.raiseValue) : null, minMonthsInGrade: r?.minMonthsInGrade ?? 12,
      active: r?.active ?? true });
  }

  ruleValid(f: RuleForm): boolean {
    const v = Number(f.raiseValue);
    return !!f.fromGradeId && !!f.toGradeId && f.fromGradeId !== f.toGradeId && f.raiseValue !== null && `${f.raiseValue}` !== '' && v >= 0
      && (f.raiseType === 'AMOUNT' || v < 100) && Number(f.minMonthsInGrade) >= 0;
  }

  saveRule(f: RuleForm): void {
    const value = f.raiseType === 'PERCENT' ? toFraction(f.raiseValue) ?? 0 : Number(f.raiseValue);
    this.run(this.hr.saveRule({ fromGradeId: f.fromGradeId!, toGradeId: f.toGradeId!, raiseType: f.raiseType, raiseValue: value,
      minMonthsInGrade: Number(f.minMonthsInGrade) || 0, active: f.active }, f.id), () => this.ruleForm.set(null));
  }

  async removeRule(r: PromotionRule): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.hr.rule.confirmDelete', { from: r.fromGradeCode, to: r.toGradeCode }), message: '', danger: true });
    if (ok) this.run(this.hr.removeRule(r.id));
  }

  // ── Promotions ──

  openPromotion(employeeId: string | null = null): void {
    this.preview.set(null);
    this.promoForm.set({ employeeId, toGradeId: null, decidedOn: today(), overrideReason: '', note: '' });
    this.loadQualifications(employeeId);
    this.section.set('promotions');
  }

  stepsFor(employeeId: string | null): PromotionRule[] {
    const grade = this.employees().find(e => e.id === employeeId)?.profile?.gradeId;
    return grade ? this.rules().filter(r => r.active && r.fromGradeId === grade) : [];
  }

  effective(f: PromoForm): string { return promotionDate(f.decidedOn || today()); }

  refreshPreview(f: PromoForm): void {
    this.preview.set(null);
    if (!f.employeeId || !f.toGradeId) return;
    this.hr.previewPromotion({ employeeId: f.employeeId, toGradeId: f.toGradeId, decidedOn: f.decidedOn || null }).subscribe({
      next: p => this.preview.set(p), error: e => this.fail(e),
    });
  }

  promote(f: PromoForm): void {
    this.run(this.hr.promote({ employeeId: f.employeeId!, toGradeId: f.toGradeId!, decidedOn: f.decidedOn || null,
      overrideReason: f.overrideReason.trim() || null, note: f.note.trim() || null }), p => {
      this.promoForm.set(null);
      const ev = p as CareerEvent;
      this.toast.show(this.i18n.t('nx.hr.promo.saved', { name: ev.employeeName, date: this.date(ev.effectiveDate) }), { type: 'success' });
    });
  }

  async cancelPromotion(p: CareerEvent): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.hr.promo.confirmCancel', { name: p.employeeName }),
      message: this.i18n.t(p.status === 'APPLIED' ? 'nx.hr.promo.confirmCancelApplied' : 'nx.hr.promo.confirmCancelText'), danger: true });
    if (ok) this.run(this.hr.cancelPromotion(p.id!));
  }

  bar(position: number | null): number { return barPercent(position); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }

  /** Runs a change, then reloads everything (units, grades, careers and the report move together). */
  private run<T>(obs: Observable<T>, after?: (v: T) => void): void {
    this.busy.set(true);
    obs.subscribe({ next: v => { this.done(); after?.(v); }, error: e => this.fail(e) });
  }

  private done(): void { this.busy.set(false); this.load(); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }

  // ── Voice ──

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'hr.orgchart.open': () => { this.section.set('org'); this.orgView.set('chart'); },
    'hr.grades.open': () => this.section.set('grades'),
    'hr.grid.open': () => this.section.set('grid'),
    'hr.brackets.open': () => { this.section.set('brackets'); this.onlyOutside.set(false); },
    'hr.promotion.new': (name: unknown) => {
      if (!this.canWrite()) return;
      const words = String(name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const found = words.length ? this.promotable().filter(e => words.every(w => `${e.firstName} ${e.lastName}`.toLowerCase().includes(w))) : [];
      this.openPromotion(found.length === 1 ? found[0].id : null);
    },
  }));
}
