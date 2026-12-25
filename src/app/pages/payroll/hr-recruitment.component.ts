import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { filter, firstValueFrom, take } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  CONTRACT_TYPES, Candidate, CandidateDocument, HireRequest, OPENING_STATUSES, Opening, OpeningRequest, OpeningStatus, RecruitmentApi,
  RecruitmentOverview, Retention, SCHEDULES, Stage,
} from '../../services/domains/recruitment.service';
import { Grade, HrApi, OrgUnit } from '../../services/domains/hr.service';
import { Employee, PayrollApi, Simulation } from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { formatBytes } from '../../shared/documents.util';
import { ApplicationFormComponent } from './application-form.component';
import { CandidateFormComponent } from './candidate-form.component';
import { PayrollSimulationComponent } from './payroll-simulation.component';
import {
  BOARD_STAGES, MOVABLE_STAGES, bracketStatus, byStage, canHire, cleanOpening, fullName, hireSalary, isActive, nextStage, openingForm,
  openingProblems, openingTone, stageTone,
} from './recruitment-core';

type View = 'board' | 'list';

/** The candidate form on screen: a new one, or an existing one, perhaps with its CV read at once. */
interface CandidateEdit { openingId: string; candidate: Candidate | null; readNow: boolean }

interface HireForm { candidate: Candidate; hireDate: string; cin: string; salary: number | null; bracketReason: string; invite: boolean }

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * HR → Recruitment (HR plan step 6). The openings, each with its candidates as a pipeline board or a list; HR writes
 * openings, publishes their application form (V75), adds candidates and their CV, checks their documents, and hires, which creates the employee with what the opening knows. A hiring
 * manager signed in with their own account sees only the openings they follow: they read the CVs, add notes and move
 * candidates along.
 */
@Component({
  selector: 'app-hr-recruitment',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent, PayrollSimulationComponent, ApplicationFormComponent, CandidateFormComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="'' + (overview()?.openOpenings ?? 0)" [label]="'nx.rc.kpi.open' | translate" [loading]="loading()" [clickable]="true" (pick)="filterStatus('OPEN')" />
      <app-kpi-card [value]="'' + (overview()?.activeCandidates ?? 0)" [label]="'nx.rc.kpi.active' | translate" [loading]="loading()" />
      <app-kpi-card [value]="'' + (overview()?.interviews ?? 0)" [label]="'nx.rc.kpi.interviews' | translate" [loading]="loading()" />
      <app-kpi-card [value]="'' + (overview()?.hiredThisYear ?? 0)" [label]="'nx.rc.kpi.hired' | translate: { year: year }" [loading]="loading()" />
    </div>

    @if (overview() && !overview()!.hr) {
      <p class="card px-5 py-3 text-[13px] text-secondary">{{ 'nx.rc.managerHint' | translate }}</p>
    }

    <div class="grid items-start gap-2 min-[1100px]:grid-cols-[22rem_minmax(0,1fr)]">
      <!-- ── The openings ── -->
      <section class="card grid min-w-0 gap-2 p-3">
        <div class="flex items-center gap-2 px-1">
          <select class="field h-9 min-w-0 flex-1" name="rc-status" [ngModel]="status()" (ngModelChange)="filterStatus($event)" [attr.aria-label]="'nx.rc.filter' | translate">
            <option [ngValue]="null">{{ 'nx.rc.allOpenings' | translate }}</option>
            @for (s of statuses; track s) { <option [ngValue]="s">{{ ('nx.rc.status.' + s) | translate }}</option> }
          </select>
          @if (canSeeRetention()) {
            <button type="button" class="btn btn-white btn-icon btn-sm w-9 shrink-0" (click)="openRetention()" [attr.aria-label]="'nx.rc.ret.title' | translate" [title]="'nx.rc.ret.title' | translate"><app-icon name="shield" [size]="16" /></button>
          }
          @if (canWrite()) {
            <button type="button" class="btn btn-black btn-sm shrink-0" (click)="newOpening()"><app-icon name="add" [size]="16" />{{ 'nx.rc.newOpening' | translate }}</button>
          }
        </div>
        @for (o of openings(); track o.id) {
          <button type="button" class="grid w-full min-w-0 gap-1 rounded-xl px-3 py-2.5 text-start hover:bg-tile" [class.bg-tile]="o.id === selectedId()" (click)="select(o.id)">
            <span class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate text-[14px] font-semibold">{{ o.title }}</span>
              <span [class]="'chip shrink-0 chip-' + oTone(o.status)">{{ ('nx.rc.status.' + o.status) | translate }}</span>
            </span>
            <span class="truncate text-[12px] text-secondary">{{ o.orgUnitName || ('nx.rc.noUnit' | translate) }}@if (o.hiringManagerName) { · {{ o.hiringManagerName }} }</span>
            <span class="flex flex-wrap gap-x-3 text-[12px] text-secondary">
              @if (o.toReview) { <span class="font-semibold text-black">{{ 'nx.rc.app.toReviewN' | translate: { n: o.toReview } }}</span> }
              <span>{{ 'nx.rc.inPipeline' | translate: { n: active(o) } }}</span>
              <span>{{ 'nx.rc.hiredOf' | translate: { n: o.hired, of: o.positions } }}</span>
              @if (o.targetStart) { <span class="num">{{ date(o.targetStart) }}</span> }
            </span>
          </button>
        } @empty {
          <app-empty-state icon="work" [compact]="true" [title]="'nx.rc.noOpenings' | translate" [text]="(canWrite() ? 'nx.rc.noOpeningsHint' : '') | translate" />
        }
      </section>

      <!-- ── One opening ── -->
      @if (opening(); as o) {
        <section class="card grid min-w-0 gap-3 p-4">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-[17px] font-semibold">{{ o.title }}</h3>
            <span [class]="'chip chip-' + oTone(o.status)">{{ ('nx.rc.status.' + o.status) | translate }}</span>
            <span class="text-[13px] text-secondary">{{ ('nx.pr.contract.' + o.contractType) | translate }} · {{ 'nx.rc.hiredOf' | translate: { n: o.hired, of: o.positions } }}</span>
            @if (o.canEdit) {
              <div class="ms-auto flex flex-wrap gap-2">
                @if (o.status === 'DRAFT' || o.status === 'ON_HOLD' || o.status === 'CLOSED') {
                  <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="setStatus(o, 'OPEN')">{{ (o.status === 'DRAFT' ? 'nx.rc.act.open' : 'nx.rc.act.reopen') | translate }}</button>
                }
                @if (o.status === 'OPEN') {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="setStatus(o, 'ON_HOLD')">{{ 'nx.rc.act.hold' | translate }}</button>
                }
                @if (o.status !== 'CLOSED' && o.status !== 'DRAFT') {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="setStatus(o, 'CLOSED')">{{ 'nx.rc.act.close' | translate }}</button>
                }
                @if (o.status !== 'CLOSED') {
                  <button type="button" class="btn btn-white btn-sm" (click)="editOpening(o)"><app-icon name="edit" [size]="16" />{{ 'nx.rc.act.edit' | translate }}</button>
                }
                @if (o.status === 'DRAFT') {
                  <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="deleteOpening(o)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                }
              </div>
            }
          </div>

          <!-- What the post is -->
          <div class="grid gap-x-6 gap-y-3 text-[13px] min-[900px]:grid-cols-3">
            <div><div class="field-label">{{ 'nx.rc.f.unit' | translate }}</div>
              <div class="font-medium">{{ o.orgUnitPath.length ? path(o.orgUnitPath) : '—' }}</div>
              @if (o.unitManagerName) { <div class="text-[12px] text-secondary">{{ 'nx.rc.unitManager' | translate: { name: o.unitManagerName } }}</div> }</div>
            <div><div class="field-label">{{ 'nx.rc.f.hiringManager' | translate }}</div><div class="font-medium">{{ o.hiringManagerName || '—' }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.f.grade' | translate }}</div>
              <div class="font-medium">{{ o.gradeCode ? o.gradeCode + ' · ' + o.gradeName : '—' }}</div>
              @if (o.bracket; as b) { <div class="num text-[12px] text-secondary">{{ 'nx.rc.bracket' | translate: { min: money(b.min), max: money(b.max) } }}</div> }</div>
            <div><div class="field-label">{{ 'nx.rc.f.hours' | translate }}</div>
              <div class="font-medium">{{ o.weeklyHours != null ? o.weeklyHours + ' h' : '—' }} · {{ ('nx.rc.basis.' + o.timeBasis) | translate }} · {{ ('nx.rc.schedule.' + o.schedule) | translate }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.f.workMode' | translate }}</div>
              <div class="font-medium">{{ o.workMode ? (('nx.hr.mode.' + o.workMode) | translate) : '—' }}@if (o.workMode === 'HYBRID') { · {{ 'nx.rc.remoteDays' | translate: { n: o.remoteDays ?? 0 } }} }</div></div>
            <div><div class="field-label">{{ 'nx.rc.f.dates' | translate }}</div>
              <div class="font-medium">{{ 'nx.rc.openedOn' | translate: { date: date(o.openedOn) } }} · {{ 'nx.rc.startOn' | translate: { date: date(o.targetStart) } }}</div></div>
          </div>

          <!-- The budget -->
          <div class="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-tile px-4 py-3 text-[13px]">
            <div><div class="field-label">{{ 'nx.rc.f.planned' | translate }}</div>
              <div class="num text-[15px] font-semibold">{{ o.plannedSalary != null ? money(o.plannedSalary) : '—' }}
                @if (o.bracketStatus === 'BELOW' || o.bracketStatus === 'ABOVE') { <span class="chip chip-neg ms-1">{{ ('nx.rc.bracketStatus.' + o.bracketStatus) | translate }}</span> }</div></div>
            @if (o.cost; as c) {
              <div><div class="field-label">{{ 'nx.pc.f.netPay' | translate }}</div><div class="num font-medium">{{ money(c.netPay) }}</div></div>
              <div><div class="field-label">{{ 'nx.pc.f.employerContributions' | translate }}</div><div class="num font-medium">{{ money(c.employerContributions) }}</div></div>
              <div><div class="field-label">{{ 'nx.pc.f.monthlyCost' | translate }}</div><div class="num font-medium">{{ money(c.monthlyCost) }}</div></div>
              <div><div class="field-label">{{ 'nx.rc.annualCost' | translate: { n: o.positions } }}</div><div class="num font-semibold">{{ money(c.annualCost * o.positions) }}</div></div>
            }
            @if (canSimulate()) {
              <button type="button" class="btn btn-white btn-sm ms-auto" (click)="simulate.set(true)"><app-icon name="calculate" [size]="16" />{{ 'nx.rc.simulate' | translate }}</button>
            }
            <p class="basis-full text-[12px] text-secondary">{{ (o.cost?.missing?.length ? 'nx.rc.costToVerify' : 'nx.rc.costHint') | translate }}@if (o.simulationName) { {{ 'nx.rc.fromSimulation' | translate: { name: o.simulationName } }} }</p>
          </div>

          <!-- The profile sought and the description -->
          @if (o.education || o.experience || o.skills || o.languages) {
            <div class="grid gap-x-6 gap-y-2 text-[13px] min-[900px]:grid-cols-2">
              @if (o.education) { <div><span class="field-label">{{ 'nx.rc.f.education' | translate }}</span> {{ o.education }}</div> }
              @if (o.experience) { <div><span class="field-label">{{ 'nx.rc.f.experience' | translate }}</span> {{ o.experience }}</div> }
              @if (o.skills) { <div><span class="field-label">{{ 'nx.rc.f.skills' | translate }}</span> {{ o.skills }}</div> }
              @if (o.languages) { <div><span class="field-label">{{ 'nx.rc.f.languages' | translate }}</span> {{ o.languages }}</div> }
            </div>
          }
          @if (o.description) { <p class="whitespace-pre-line text-[13px]">{{ o.description }}</p> }
          <div class="flex flex-wrap items-center gap-2 text-[13px]">
            @if (o.descriptionFileName) {
              <button type="button" class="btn btn-white btn-sm" (click)="downloadDescription(o)"><app-icon name="description" [size]="16" />{{ o.descriptionFileName }}</button>
              @if (o.canEdit && o.status !== 'CLOSED') {
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="deleteDescription(o)" [attr.aria-label]="'nx.rc.removeFile' | translate"><app-icon name="close" [size]="16" /></button>
              }
            } @else if (o.canEdit && o.status !== 'CLOSED') {
              <label class="btn btn-white btn-sm cursor-pointer"><app-icon name="upload_file" [size]="16" />{{ 'nx.rc.addDescriptionFile' | translate }}
                <input type="file" class="hidden" accept=".pdf,.doc,.docx,.odt,.png,.jpg,.jpeg" (change)="uploadDescription(o, $event)" /></label>
            }
          </div>

          <!-- The public application form (V75) -->
          @if (canWrite() && o.canEdit && o.status !== 'FILLED' && o.status !== 'CLOSED') {
            <div class="flex flex-wrap items-center gap-2 rounded-xl bg-tile px-4 py-3 text-[13px]">
              <div class="me-auto min-w-0"><div class="font-semibold">{{ 'nx.rc.app.title' | translate }}</div>
                <div class="text-[12px] text-secondary">{{ (o.applicationUrl ? 'nx.rc.app.live' : o.status === 'OPEN' ? 'nx.rc.app.off' : 'nx.rc.app.notOpen') | translate }}</div></div>
              @if (o.applicationUrl; as url) { <button type="button" class="btn btn-white btn-sm" (click)="copyLink(url)"><app-icon name="content_copy" [size]="16" />{{ 'nx.rc.app.copy' | translate }}</button> }
              <button type="button" class="btn btn-white btn-sm" (click)="applicationForm.set(o)"><app-icon name="tune" [size]="16" />{{ 'nx.rc.app.setUp' | translate }}</button>
            </div>
          }

          <!-- ── The candidates ── -->
          <div class="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <h4 class="me-auto text-[15px] font-semibold">{{ 'nx.rc.candidates' | translate: { n: candidates().length } }}</h4>
            @if (toReview(); as n) {
              <button type="button" [class]="'btn btn-sm ' + (reviewOnly() ? 'btn-black' : 'btn-white')" [attr.aria-pressed]="reviewOnly()" (click)="reviewOnly.set(!reviewOnly())">{{ 'nx.rc.app.toReviewN' | translate: { n } }}</button>
            }
            <app-segmented class="w-56" [onWhite]="true" [options]="viewOptions()" [value]="view()" (valueChange)="view.set($any($event))" />
            @if (o.canEdit && (o.status === 'OPEN' || o.status === 'ON_HOLD')) {
              <button type="button" class="btn btn-black btn-sm" (click)="newCandidate()"><app-icon name="person_add" [size]="16" />{{ 'nx.rc.addCandidate' | translate }}</button>
            }
          </div>

          @if (view() === 'board') {
            <div class="hscroll">
              <div class="grid min-w-[860px] grid-cols-6 gap-1.5">
                @for (s of boardStages; track s) {
                  <div class="grid content-start gap-2 rounded-xl bg-tile p-2">
                    <div class="flex items-center gap-1 px-1 text-[12px] font-semibold uppercase tracking-wide text-secondary">
                      {{ ('nx.rc.stage.' + s) | translate }} <span class="ms-auto num">{{ board()[s].length }}</span></div>
                    @for (c of board()[s]; track c.id) {
                      <div class="grid gap-1 rounded-lg bg-white p-2.5 text-[13px] shadow-sm">
                        <button type="button" class="truncate text-start font-semibold hover:underline" (click)="openCandidate(c)">{{ name(c) }}</button>
                        @if (c.toReview || c.duplicate) { <div class="flex flex-wrap gap-1">
                          @if (c.toReview) { <span class="chip chip-pos">{{ 'nx.rc.app.toReview' | translate }}</span> }
                          @if (c.duplicate) { <span class="chip chip-neg">{{ 'nx.rc.app.duplicate' | translate }}</span> } </div> }
                        <div class="flex items-center gap-2 text-[12px] text-secondary">
                          @if (c.source) { <span class="truncate">{{ c.source }}</span> }
                          @if (c.cvFileId) { <app-icon name="attach_file" [size]="14" [attr.aria-label]="'nx.rc.cv' | translate" /> }
                          @if (c.documentCount) { <span class="num flex items-center gap-0.5" [title]="'nx.rc.app.documentsChecked' | translate: { n: c.documentsChecked ?? 0, of: c.documentCount }"><app-icon name="fact_check" [size]="13" />{{ c.documentsChecked ?? 0 }}/{{ c.documentCount }}</span> }
                          @if (c.notes) { <span class="flex items-center gap-0.5"><app-icon name="chat_bubble" [size]="13" />{{ c.notes }}</span> }
                        </div>
                        @if (c.interviewAt && s === 'INTERVIEW') { <div class="num text-[12px]">{{ dateTime(c.interviewAt) }}</div> }
                        @if (next(c.stage); as n) {
                          <button type="button" class="btn btn-white btn-sm justify-start" [disabled]="busy()" (click)="move(c, n)">
                            <app-icon name="arrow_forward" [size]="14" />{{ ('nx.rc.stage.' + n) | translate }}</button>
                        } @else if (hireable(c)) {
                          <button type="button" class="btn btn-black btn-sm justify-start" (click)="openHire(c)"><app-icon name="how_to_reg" [size]="14" />{{ 'nx.rc.hire' | translate }}</button>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            </div>
          } @else {
            <div class="hscroll">
              <table class="ptable">
                <thead><tr>
                  <th>{{ 'nx.rc.col.name' | translate }}</th><th>{{ 'nx.rc.col.stage' | translate }}</th><th>{{ 'nx.rc.col.contact' | translate }}</th>
                  <th>{{ 'nx.rc.col.source' | translate }}</th><th class="text-end">{{ 'nx.rc.col.expected' | translate }}</th><th>{{ 'nx.rc.col.since' | translate }}</th><th></th>
                </tr></thead>
                <tbody>
                  @for (c of shown(); track c.id) {
                    <tr>
                      <td><button type="button" class="font-medium hover:underline" (click)="openCandidate(c)">{{ name(c) }}</button></td>
                      <td><div class="flex flex-wrap gap-1"><span [class]="'chip chip-' + sTone(c.stage)">{{ ('nx.rc.stage.' + c.stage) | translate }}</span>
                        @if (c.toReview) { <span class="chip chip-pos">{{ 'nx.rc.app.toReview' | translate }}</span> }
                        @if (c.duplicate) { <span class="chip chip-neg">{{ 'nx.rc.app.duplicate' | translate }}</span> }</div></td>
                      <td class="text-[12px]">{{ c.email || '' }}@if (c.email && c.phone) { <br /> }{{ c.phone || '' }}</td>
                      <td class="text-[13px]">{{ c.source || '—' }}</td>
                      <td class="t-num">{{ c.expectedSalary != null ? money(c.expectedSalary) : '—' }}</td>
                      <td class="num text-[13px] text-secondary">{{ date(c.stageChangedAt) }}</td>
                      <td class="text-end">@if (c.cvFileId) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="downloadCv(c)" [attr.aria-label]="'nx.rc.cv' | translate"><app-icon name="attach_file" [size]="16" /></button> }</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7" class="text-[13px] text-secondary">{{ 'nx.rc.noCandidates' | translate }}</td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      } @else if (!loading() && openings().length) {
        <section class="card p-6"><app-empty-state icon="work" [title]="'nx.rc.pickOpening' | translate" /></section>
      }
    </div>

    <!-- ── The opening form ── -->
    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(editingId() ? 'nx.rc.editOpening' : 'nx.rc.newOpening') | translate" [width]="820" [closeLabel]="'nx.pr.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="m-0 grid gap-3 border-0 p-0 text-[13px]" [disabled]="busy()">
          <div class="grid gap-2 min-[700px]:grid-cols-[1fr_9rem_6rem]">
            <label><span class="field-label">{{ 'nx.rc.f.title' | translate }} *</span><input class="field" name="o-title" [(ngModel)]="f.title" maxlength="160" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.contract' | translate }}</span>
              <select class="field" name="o-contract" [(ngModel)]="f.contractType">@for (c of contracts; track c) { <option [ngValue]="c">{{ ('nx.pr.contract.' + c) | translate }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.rc.f.positions' | translate }}</span><input type="number" min="1" max="500" class="field num" name="o-pos" [(ngModel)]="f.positions" /></label>
          </div>
          <div class="grid gap-2 min-[700px]:grid-cols-3">
            <label><span class="field-label">{{ 'nx.rc.f.unit' | translate }}</span>
              <select class="field" name="o-unit" [(ngModel)]="f.orgUnitId"><option [ngValue]="null">—</option>
                @for (u of units(); track u.id) { <option [ngValue]="u.id">{{ indent(u) }}{{ u.name }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.rc.f.hiringManager' | translate }}</span>
              <select class="field" name="o-mgr" [(ngModel)]="f.hiringManagerId"><option [ngValue]="null">—</option>
                @for (e of staff(); track e.id) { <option [ngValue]="e.id">{{ e.firstName }} {{ e.lastName }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.rc.f.grade' | translate }}</span>
              <select class="field" name="o-grade" [(ngModel)]="f.gradeId"><option [ngValue]="null">—</option>
                @for (g of grades(); track g.id) { <option [ngValue]="g.id">{{ g.code }} · {{ g.name }}</option> }</select></label>
          </div>
          @if (formGrade(); as g) {
            <p class="-mt-1 text-[12px] text-secondary">@if (g.bracket; as b) { {{ 'nx.rc.bracket' | translate: { min: money(b.min), max: money(b.max) } }} · {{ 'nx.rc.bracketMid' | translate: { mid: money(b.mid) } }} } @else { {{ 'nx.rc.noBracket' | translate }} }</p>
          }
          <div class="grid gap-2 min-[700px]:grid-cols-4">
            <label><span class="field-label">{{ 'nx.rc.f.weeklyHours' | translate }}</span><input type="number" min="1" max="80" step="0.5" class="field num" name="o-hours" [(ngModel)]="f.weeklyHours" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.basis' | translate }}</span>
              <select class="field" name="o-basis" [(ngModel)]="f.timeBasis"><option ngValue="FULL_TIME">{{ 'nx.rc.basis.FULL_TIME' | translate }}</option><option ngValue="PART_TIME">{{ 'nx.rc.basis.PART_TIME' | translate }}</option></select></label>
            <label><span class="field-label">{{ 'nx.rc.f.schedule' | translate }}</span>
              <select class="field" name="o-sched" [(ngModel)]="f.schedule">@for (s of schedules; track s) { <option [ngValue]="s">{{ ('nx.rc.schedule.' + s) | translate }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.rc.f.workMode' | translate }}</span>
              <select class="field" name="o-mode" [(ngModel)]="f.workMode">
                @for (m of modes; track m) { <option [ngValue]="m">{{ ('nx.hr.mode.' + m) | translate }}</option> }</select></label>
          </div>
          <div class="grid gap-2 min-[700px]:grid-cols-4">
            @if (f.workMode === 'HYBRID') {
              <label><span class="field-label">{{ 'nx.rc.f.remoteDays' | translate }}</span><input type="number" min="1" max="6" class="field num" name="o-remote" [(ngModel)]="f.remoteDays" /></label>
            }
            <label><span class="field-label">{{ 'nx.rc.f.openedOn' | translate }}</span><input type="date" class="field num" name="o-opened" [(ngModel)]="f.openedOn" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.targetStart' | translate }}</span><input type="date" class="field num" name="o-start" [(ngModel)]="f.targetStart" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.planned' | translate }}</span><input type="number" min="0" step="0.01" class="field num" name="o-salary" [(ngModel)]="f.plannedSalary" /></label>
          </div>
          @if (formBracketStatus() === 'BELOW' || formBracketStatus() === 'ABOVE') {
            <p class="rounded-lg bg-neg-bg px-3 py-2">{{ ('nx.rc.bracketWarn.' + formBracketStatus()) | translate }}</p>
          }
          @if (sims().length) {
            <label><span class="field-label">{{ 'nx.rc.f.simulation' | translate }}</span>
              <select class="field" name="o-sim" [ngModel]="f.simulationId" (ngModelChange)="pickSimulation(f, $event)"><option [ngValue]="null">—</option>
                @for (s of sims(); track s.id) { <option [ngValue]="s.id">{{ s.name }} · {{ money(s.result.baseSalary) }}</option> }</select></label>
          }
          <h4 class="mt-1 text-[14px] font-semibold">{{ 'nx.rc.profile' | translate }}</h4>
          <div class="grid gap-2 min-[700px]:grid-cols-2">
            <label><span class="field-label">{{ 'nx.rc.f.education' | translate }}</span><input class="field" name="o-edu" [(ngModel)]="f.education" maxlength="300" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.experience' | translate }}</span><input class="field" name="o-exp" [(ngModel)]="f.experience" maxlength="300" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.skills' | translate }}</span><input class="field" name="o-skills" [(ngModel)]="f.skills" maxlength="1000" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.languages' | translate }}</span><input class="field" name="o-lang" [(ngModel)]="f.languages" maxlength="300" /></label>
          </div>
          <label><span class="field-label">{{ 'nx.rc.f.description' | translate }}</span>
            <textarea class="field h-32 py-2" name="o-desc" [(ngModel)]="f.description"></textarea></label>
          @if (problems(f).length) { <p class="text-[12px] text-neg">{{ problemText(f) }}</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || problems(f).length > 0" (click)="saveOpening(f)">{{ 'nx.pr.save' | translate }}</button>
          </div>
        </fieldset>
      </app-dialog>
    }

    <!-- ── A candidate ── -->
    @if (candidate(); as c) {
      <app-dialog [open]="true" [title]="name(c)" [subtitle]="c.openingTitle" [width]="760" [closeLabel]="'nx.common.close' | translate" (closed)="candidate.set(null)">
        <div class="grid gap-3 text-[13px]">
          <div class="flex flex-wrap items-center gap-2">
            <span [class]="'chip chip-' + sTone(c.stage)">{{ ('nx.rc.stage.' + c.stage) | translate }}</span>
            <span class="text-secondary">{{ 'nx.rc.since' | translate: { date: date(c.stageChangedAt) } }}</span>
            @if (c.rejectionReason) { <span class="text-secondary">· {{ c.rejectionReason }}</span> }
            @if (c.toReview) { <span class="chip chip-pos">{{ 'nx.rc.app.toReview' | translate }}</span> }
            @if (c.duplicate) { <span class="chip chip-neg">{{ 'nx.rc.app.duplicate' | translate }}</span> }
            <div class="ms-auto flex flex-wrap gap-2">
              @if (c.cvFileId) { <button type="button" class="btn btn-white btn-sm" (click)="downloadCv(c)"><app-icon name="attach_file" [size]="16" />{{ c.cvFileName }}</button> }
              @if (canWrite() && c.stage !== 'HIRED') {
                @if (isPdfCv(c)) { <button type="button" class="btn btn-white btn-sm" (click)="editCandidate(c, true)"><app-icon name="document_scanner" [size]="16" />{{ 'nx.rc.cvr.readAttached' | translate }}</button> }
                @else if (!c.cvFileId) { <button type="button" class="btn btn-white btn-sm" (click)="editCandidate(c)"><app-icon name="upload_file" [size]="16" />{{ 'nx.rc.addCv' | translate }}</button> }
                <button type="button" class="btn btn-white btn-sm" (click)="editCandidate(c)"><app-icon name="edit" [size]="16" />{{ 'nx.rc.act.edit' | translate }}</button>
              }
              @if (hireable(c)) { <button type="button" class="btn btn-black btn-sm" (click)="openHire(c)"><app-icon name="how_to_reg" [size]="16" />{{ 'nx.rc.hire' | translate }}</button> }
              @if (c.employeeId && canSeeRetention()) { <button type="button" class="btn btn-black btn-sm" (click)="openEmployee(c.employeeId)"><app-icon name="badge" [size]="16" />{{ 'nx.rc.openEmployee' | translate }}</button> }
            </div>
          </div>
          <div class="grid gap-x-6 gap-y-2 min-[700px]:grid-cols-3">
            <div><div class="field-label">{{ 'nx.rc.col.contact' | translate }}</div><div>{{ c.email || '—' }}</div><div>{{ c.phone || '' }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.col.source' | translate }}</div><div>{{ c.source || '—' }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.f.interviewAt' | translate }}</div><div class="num">{{ c.interviewAt ? dateTime(c.interviewAt) : '—' }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.col.expected' | translate }}</div><div class="num">{{ c.expectedSalary != null ? money(c.expectedSalary) : '—' }}</div></div>
            <div><div class="field-label">{{ 'nx.rc.f.offered' | translate }}</div><div class="num">{{ c.offeredSalary != null ? money(c.offeredSalary) : '—' }}</div></div>
            @if (c.employeeId) { <div><div class="field-label">{{ 'nx.rc.hiredOn' | translate }}</div><div class="num">{{ date(c.hiredAt) }}</div></div> }
            @if (c.profile?.city; as v) { <div><div class="field-label">{{ 'nx.rc.f.city' | translate }}</div><div>{{ v }}</div></div> }
            @if (c.profile?.currentTitle; as v) { <div><div class="field-label">{{ 'nx.rc.f.currentTitle' | translate }}</div><div>{{ v }}</div></div> }
            @if (c.appliedAt) { <div><div class="field-label">{{ 'nx.rc.app.appliedOn' | translate }}</div><div class="num">{{ dateTime(c.appliedAt) }}</div></div> }
            @if (c.consentAt) { <div><div class="field-label">{{ 'nx.rc.app.consentAt' | translate }}</div><div class="num">{{ dateTime(c.consentAt) }}</div></div> }
          </div>

          @if (c.profile; as p) {
            @if (p.experience.length) {
              <section class="grid gap-1.5"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.p.experience' | translate }}</h4>
                @for (x of p.experience; track $index) {
                  <div class="border-s-2 border-line ps-3"><span class="font-medium">{{ join(' · ', x.title, x.company) }}</span> <span class="text-[12px] text-secondary">{{ join(' – ', x.start, x.end) }}</span>
                    @if (x.description) { <p class="whitespace-pre-line text-secondary">{{ x.description }}</p> }</div>
                }</section>
            }
            @if (p.education.length) {
              <section class="grid gap-1.5"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.p.education' | translate }}</h4>
                @for (x of p.education; track $index) { <div class="border-s-2 border-line ps-3">{{ join(' · ', x.degree, x.school) }} <span class="text-[12px] text-secondary">{{ x.year }}</span></div> }</section>
            }
            @if (p.languages.length || p.skills.length) {
              <div class="grid gap-3 min-[700px]:grid-cols-2">
                @if (p.languages.length) { <div><div class="field-label">{{ 'nx.rc.f.languages' | translate }}</div>{{ p.languages.join(', ') }}</div> }
                @if (p.skills.length) { <div><div class="field-label">{{ 'nx.rc.f.skills' | translate }}</div>{{ p.skills.join(', ') }}</div> }
              </div>
            }
          }

          @if (c.answers?.length) {
            <section class="grid gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.app.answers' | translate }}</h4>
              <dl class="grid gap-2">@for (a of c.answers; track $index) { <div><dt class="text-[12px] text-secondary">{{ a.label }}</dt><dd class="whitespace-pre-line break-words">{{ answer(a.kind, a.answer) }}</dd></div> }</dl></section>
          }

          @if (c.documents?.length) {
            <section class="grid gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.app.documents' | translate }}</h4>
              @for (d of c.documents; track d.id) {
                <div class="flex flex-wrap items-center gap-2 rounded-xl bg-tile px-3 py-2">
                  <div class="me-auto min-w-0"><div class="font-medium">{{ d.label }}</div>
                    <div class="truncate text-[12px] text-secondary">{{ d.fileName }} · <span class="num">{{ size(d.size) }}</span></div></div>
                  <button type="button" class="btn btn-white btn-sm" (click)="downloadDocument(c, d)"><app-icon name="download" [size]="16" />{{ 'nx.rc.app.download' | translate }}</button>
                  <label class="flex items-center gap-1.5"><input type="checkbox" [checked]="!!d.checkedAt" [disabled]="busy() || !canWrite() || c.stage === 'HIRED'" (change)="checkDocument(c, d, $event)" />
                    {{ d.checkedAt ? ('nx.rc.app.checkedBy' | translate: { date: date(d.checkedAt), name: d.checkedBy || '—' }) : ('nx.rc.app.check' | translate) }}</label>
                </div>
              }</section>
          }

          @if (c.stage !== 'HIRED') {
            <div class="flex flex-wrap items-end gap-2 rounded-xl bg-tile p-3">
              <label class="w-48"><span class="field-label">{{ 'nx.rc.moveTo' | translate }}</span>
                <select class="field h-9" name="c-stage" [(ngModel)]="stageTo">@for (s of movable; track s) { <option [ngValue]="s">{{ ('nx.rc.stage.' + s) | translate }}</option> }</select></label>
              @if (stageTo === 'REJECTED') {
                <label class="min-w-0 flex-1"><span class="field-label">{{ 'nx.rc.f.reason' | translate }}</span><input class="field h-9" name="c-reason" [(ngModel)]="reason" maxlength="500" /></label>
              }
              <button type="button" class="btn btn-black btn-sm h-9" [disabled]="busy() || stageTo === c.stage" (click)="move(c, stageTo, reason)">{{ 'nx.rc.move' | translate }}</button>
            </div>
          }

          <div class="grid gap-2">
            <h4 class="text-[14px] font-semibold">{{ 'nx.rc.notes' | translate }}</h4>
            <div class="flex gap-2">
              <textarea class="field h-16 flex-1 py-2" name="c-note" [(ngModel)]="note" maxlength="2000" [placeholder]="'nx.rc.notePlaceholder' | translate"></textarea>
              <button type="button" class="btn btn-white btn-sm self-end" [disabled]="busy() || !note.trim()" (click)="addNote(c)">{{ 'nx.rc.addNote' | translate }}</button>
            </div>
            <ol class="grid gap-2">
              @for (e of c.events; track e.id) {
                <li class="grid gap-0.5 border-s-2 border-line ps-3">
                  <span class="text-[12px] text-secondary">{{ dateTime(e.at) }}@if (e.byName) { · {{ e.byName }} }</span>
                  @if (e.kind === 'NOTE') { <span class="whitespace-pre-line">{{ e.note }}</span> }
                  @else { <span>{{ e.fromStage ? (('nx.rc.stage.' + e.fromStage) | translate) + ' → ' : '' }}{{ ('nx.rc.stage.' + e.toStage) | translate }}@if (e.note) { · {{ e.note }} }</span> }
                </li>
              }
            </ol>
          </div>
          @if (canWrite() && c.stage !== 'HIRED') {
            <div class="flex justify-end"><button type="button" class="btn btn-white btn-sm text-neg" (click)="deleteCandidate(c)"><app-icon name="delete" [size]="16" />{{ 'nx.rc.deleteCandidate' | translate }}</button></div>
          }
        </div>
      </app-dialog>
    }

    @if (editing(); as e) {
      <app-candidate-form [openingId]="e.openingId" [candidate]="e.candidate" [readNow]="e.readNow" (saved)="candidateSaved($event)" (closed)="editing.set(null)" />
    }
    @if (applicationForm(); as o) {
      <app-application-form [opening]="o" (copyLink)="copyLink($event)" (changed)="refresh()" (closed)="applicationForm.set(null)" />
    }

    <!-- ── Data retention (step 7, loi 09-08) ── -->
    @if (retention(); as r) {
      <app-dialog [open]="true" [title]="'nx.rc.ret.title' | translate" [subtitle]="'nx.rc.ret.subtitle' | translate" [width]="680" [closeLabel]="'nx.common.close' | translate" (closed)="retention.set(null)">
        <div class="grid gap-3">
          @if (r.months != null) {
            <p class="text-[14px]">{{ 'nx.rc.ret.period' | translate: { months: r.months, date: date(r.cutoff) } }}</p>
          } @else {
            <p class="rounded-lg bg-neg-bg px-3 py-2 text-[13px] text-neg">{{ 'nx.rc.ret.notSet' | translate }}</p>
          }
          <p class="text-[12px] text-secondary">{{ r.sourceRef || '—' }}
            @if (r.sourceUrl) { <a class="ms-1 underline" [href]="r.sourceUrl" target="_blank" rel="noopener">{{ 'nx.cmp.openSource' | translate }}</a> }</p>
          @if (r.months != null) {
            @if (r.due.length) {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr><th>{{ 'nx.rc.ret.col.candidate' | translate }}</th><th>{{ 'nx.rc.ret.col.opening' | translate }}</th>
                    <th>{{ 'nx.rc.ret.col.stage' | translate }}</th><th class="text-end">{{ 'nx.rc.ret.col.last' | translate }}</th></tr></thead>
                  <tbody>
                    @for (c of r.due; track c.id) {
                      <tr><td class="font-medium">{{ c.name }}@if (c.hasCv) { <span class="ms-1 text-[12px] text-secondary">· CV</span> }</td>
                        <td>{{ c.openingTitle }}</td>
                        <td>{{ c.deleted ? ('nx.rc.ret.deleted' | translate) : (('nx.rc.stage.' + c.stage) | translate) }}</td>
                        <td class="t-num">{{ date(c.lastActivity) }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else {
              <p class="text-[13px] text-secondary">{{ 'nx.rc.ret.none' | translate }}</p>
            }
          }
          <p class="text-[12px] text-secondary">{{ 'nx.rc.ret.explain' | translate: { n: r.purged } }}</p>
          @if (canWrite() && r.months != null && r.due.length) {
            <div class="flex justify-end">
              <button type="button" class="btn btn-black" [disabled]="busy()" (click)="purge(r)">{{ 'nx.rc.ret.purge' | translate: { n: r.due.length } }}</button>
            </div>
          }
        </div>
      </app-dialog>
    }

    <!-- ── Hire ── -->
    @if (hireForm(); as h) {
      <app-dialog [open]="true" [title]="'nx.rc.hireTitle' | translate: { name: name(h.candidate) }" [subtitle]="opening()?.title ?? ''" [width]="600" [closeLabel]="'nx.pr.cancel' | translate" (closed)="hireForm.set(null)">
        <fieldset class="m-0 grid gap-3 border-0 p-0 text-[13px]" [disabled]="busy()">
          <p class="text-secondary">{{ 'nx.rc.hireHint' | translate }}</p>
          @if (h.candidate.documentCount) {
            <p [class]="'rounded-lg px-3 py-2 ' + (unchecked(h.candidate) ? 'bg-neg-bg' : 'bg-tile')">{{ (unchecked(h.candidate) ? 'nx.rc.app.uncheckedHire' : 'nx.rc.app.checkedHire') | translate: { n: unchecked(h.candidate), of: h.candidate.documentCount } }}</p>
          }
          @if (opening(); as o) {
            <ul class="grid gap-1 rounded-xl bg-tile px-4 py-3">
              <li>{{ 'nx.rc.f.unit' | translate }} : <b>{{ o.orgUnitName || '—' }}</b>@if (o.unitManagerName) { · {{ 'nx.rc.unitManager' | translate: { name: o.unitManagerName } }} }</li>
              <li>{{ 'nx.rc.f.grade' | translate }} : <b>{{ o.gradeCode || '—' }}</b> · {{ ('nx.pr.contract.' + o.contractType) | translate }} · {{ o.weeklyHours != null ? o.weeklyHours + ' h' : '—' }} · {{ o.workMode ? (('nx.hr.mode.' + o.workMode) | translate) : '—' }}</li>
            </ul>
          }
          <div class="grid grid-cols-3 gap-2">
            <label><span class="field-label">{{ 'nx.rc.f.hireDate' | translate }} *</span><input type="date" class="field num" name="h-date" [(ngModel)]="h.hireDate" /></label>
            <label><span class="field-label">CIN</span><input class="field" name="h-cin" [(ngModel)]="h.cin" maxlength="20" /></label>
            <label><span class="field-label">{{ 'nx.rc.f.salary' | translate }} *</span><input type="number" min="0" step="0.01" class="field num" name="h-salary" [(ngModel)]="h.salary" /></label>
          </div>
          @if (hireBracket(h) === 'BELOW' || hireBracket(h) === 'ABOVE') {
            <p class="rounded-lg bg-neg-bg px-3 py-2">{{ ('nx.rc.bracketWarn.' + hireBracket(h)) | translate }}</p>
            <label><span class="field-label">{{ 'nx.rc.f.bracketReason' | translate }} *</span><input class="field" name="h-reason" [(ngModel)]="h.bracketReason" maxlength="500" /></label>
          }
          <label class="flex items-center gap-2" [class.opacity-50]="!h.candidate.email">
            <input type="checkbox" name="h-invite" [(ngModel)]="h.invite" [disabled]="!h.candidate.email" />
            {{ (h.candidate.email ? 'nx.rc.invite' : 'nx.rc.inviteNoEmail') | translate: { email: h.candidate.email ?? '' } }}</label>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="hireForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !hireValid(h)" (click)="hire(h)">{{ 'nx.rc.hireConfirm' | translate }}</button>
          </div>
        </fieldset>
      </app-dialog>
    }

    @if (simulate()) { <app-payroll-simulation [start]="opening()?.plannedSalary ?? null" (closed)="simulate.set(false)" /> }
  `,
})
export class HrRecruitmentComponent implements OnInit {
  private api = inject(RecruitmentApi);
  private hrApi = inject(HrApi);
  private payrollApi = inject(PayrollApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private router = inject(Router);

  readonly year = new Date().getFullYear();
  readonly statuses = OPENING_STATUSES;
  readonly contracts = CONTRACT_TYPES;
  readonly schedules = SCHEDULES;
  readonly modes = ['ONSITE', 'HYBRID', 'REMOTE'] as const;
  readonly boardStages = BOARD_STAGES;
  readonly movable = MOVABLE_STAGES;

  loading = signal(true);
  busy = signal(false);
  overview = signal<RecruitmentOverview | null>(null);
  openings = signal<Opening[]>([]);
  status = signal<OpeningStatus | null>(null);
  selectedId = signal<string | null>(null);
  opening = signal<Opening | null>(null);
  candidates = signal<Candidate[]>([]);
  view = signal<View>('board');
  candidate = signal<Candidate | null>(null);
  form = signal<OpeningRequest | null>(null);
  editingId = signal<string | null>(null);
  editing = signal<CandidateEdit | null>(null);
  /** The opening whose public form is being set up. */
  applicationForm = signal<Opening | null>(null);
  /** Shows only the applications nobody has looked at yet. */
  reviewOnly = signal(false);
  hireForm = signal<HireForm | null>(null);
  retention = signal<Retention | null>(null);
  simulate = signal(false);
  units = signal<OrgUnit[]>([]);
  grades = signal<Grade[]>([]);
  staff = signal<Employee[]>([]);
  sims = signal<Simulation[]>([]);
  stageTo: Stage = 'SCREENING';
  reason = '';
  note = '';

  toReview = computed(() => this.candidates().filter(c => c.toReview).length);
  shown = computed(() => (this.reviewOnly() && this.toReview() ? this.candidates().filter(c => c.toReview) : this.candidates()));
  board = computed(() => byStage(this.shown()));
  viewOptions = computed<SegOption[]>(() => [{ value: 'board', label: this.i18n.t('nx.rc.view.board') }, { value: 'list', label: this.i18n.t('nx.rc.view.list') }]);
  formGrade = computed(() => this.grades().find(g => g.id === this.form()?.gradeId) ?? null);

  ngOnInit(): void { this.load(); }

  canWrite(): boolean { return this.state.hasAuthority('HR_WRITE'); }
  canSeeRetention(): boolean { return this.state.hasAuthority('HR_READ'); }

  /** Step 7, loi 09-08: who is kept past the organization's retention period. */
  openRetention(): void {
    if (!this.canSeeRetention()) return;
    this.api.retention().subscribe({ next: r => this.retention.set(r), error: e => this.fail(e) });
  }

  async purge(r: Retention): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.rc.ret.purge', { n: r.due.length }), message: this.i18n.t('nx.rc.ret.confirm'), danger: true });
    if (!ok) return;
    this.busy.set(true);
    this.api.purge().subscribe({
      next: p => {
        this.busy.set(false);
        this.retention.set(p.retention);
        this.toast.show(this.i18n.t('nx.rc.ret.done', { n: p.purged, files: p.files }), { type: 'success' });
        this.refresh();
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }
  canSimulate(): boolean { return this.state.hasAuthority('PAYROLL_READ'); }

  load(selectId?: string | null): void {
    this.loading.set(true);
    this.api.overview().subscribe({ next: o => this.overview.set(o), error: e => this.fail(e) });
    this.api.openings(this.status()).subscribe({
      next: list => {
        this.loading.set(false);
        this.openings.set(list ?? []);
        const keep = selectId ?? this.selectedId();
        const pick = list.find(o => o.id === keep) ?? list[0] ?? null;
        if (pick) this.select(pick.id); else { this.selectedId.set(null); this.opening.set(null); this.candidates.set([]); }
      },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  filterStatus(s: OpeningStatus | null): void {
    this.status.set(s);
    this.load();
  }

  select(id: string): void {
    if (id !== this.selectedId()) this.reviewOnly.set(false);
    this.selectedId.set(id);
    this.api.opening(id).subscribe({ next: o => this.opening.set(o), error: e => this.fail(e) });
    this.api.candidates(id).subscribe({ next: c => this.candidates.set(c ?? []), error: e => this.fail(e) });
  }

  protected refresh(): void {
    this.load(this.selectedId());
  }

  // ── Openings ──

  private loadChoices(): void {
    if (!this.units().length) this.hrApi.units().subscribe({ next: u => this.units.set(u ?? []), error: () => this.units.set([]) });
    if (!this.grades().length) this.hrApi.grades().subscribe({ next: g => this.grades.set((g ?? []).filter(x => x.active)), error: () => this.grades.set([]) });
    if (!this.staff().length) this.payrollApi.employees().subscribe({ next: e => this.staff.set((e ?? []).filter(x => x.active)), error: () => this.staff.set([]) });
    if (this.canSimulate() && !this.sims().length) this.payrollApi.simulations().subscribe({ next: s => this.sims.set(s ?? []), error: () => this.sims.set([]) });
  }

  newOpening(): void {
    if (!this.canWrite()) return;
    this.loadChoices();
    this.editingId.set(null);
    this.form.set(openingForm());
  }

  editOpening(o: Opening): void {
    this.loadChoices();
    this.editingId.set(o.id);
    this.form.set(openingForm(o));
  }

  problems(f: OpeningRequest): string[] { return openingProblems(f); }
  problemText(f: OpeningRequest): string { return this.problems(f).map(k => this.i18n.t(k)).join(' · '); }

  formBracketStatus(): string {
    const f = this.form();
    const g = this.formGrade();
    return f && g ? bracketStatus(f.plannedSalary, { bracket: g.bracket }) : 'NO_BRACKET';
  }

  /** A saved simulation gives the budget its salary. */
  pickSimulation(f: OpeningRequest, id: string | null): void {
    f.simulationId = id;
    const s = this.sims().find(x => x.id === id);
    if (s) f.plannedSalary = Number(s.result.baseSalary);
  }

  saveOpening(f: OpeningRequest): void {
    const body = cleanOpening(f);
    const id = this.editingId();
    this.busy.set(true);
    (id ? this.api.updateOpening(id, body) : this.api.createOpening(body)).subscribe({
      next: o => { this.busy.set(false); this.form.set(null); this.toast.show(this.i18n.t('nx.rc.saved'), { type: 'success' }); this.load(o.id); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  setStatus(o: Opening, s: OpeningStatus): void {
    this.busy.set(true);
    this.api.setStatus(o.id, s).subscribe({
      next: () => { this.busy.set(false); this.refresh(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  async deleteOpening(o: Opening): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.rc.deleteOpening'), message: o.title });
    if (!ok) return;
    this.api.deleteOpening(o.id).subscribe({ next: () => { this.selectedId.set(null); this.load(); }, error: e => this.fail(e) });
  }

  uploadDescription(o: Opening, ev: Event): void {
    const file = this.fileOf(ev);
    if (!file) return;
    this.busy.set(true);
    this.api.uploadDescription(o.id, file).subscribe({
      next: x => { this.busy.set(false); this.opening.set(x); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  deleteDescription(o: Opening): void {
    this.api.deleteDescription(o.id).subscribe({ next: x => this.opening.set(x), error: e => this.fail(e) });
  }

  downloadDescription(o: Opening): void {
    this.api.descriptionFile(o.id).subscribe({ next: b => saveBlob(b, o.descriptionFileName || 'fiche-de-poste.pdf'), error: e => this.fail(e) });
  }

  // ── Candidates ──

  newCandidate(): void {
    const o = this.opening();
    if (!o || !this.canWrite()) return;
    this.editing.set({ openingId: o.id, candidate: null, readNow: false });
  }

  editCandidate(c: Candidate, readNow = false): void {
    this.editing.set({ openingId: c.openingId, candidate: c, readNow });
  }

  candidateSaved(c: Candidate): void {
    this.editing.set(null);
    if (this.candidate()?.id === c.id) this.candidate.set(c);
    this.refresh();
  }

  isPdfCv(c: Candidate): boolean { return !!c.cvFileId && (c.cvFileName ?? '').toLowerCase().endsWith('.pdf'); }

  // ── Applications (V75) ──

  async copyLink(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.toast.show(this.i18n.t('nx.rc.app.copied'), { type: 'success' });
    } catch {
      // The browser refused (no click, or an old one): the address is shown to be copied by hand.
      this.toast.show(url, { type: 'info' });
    }
  }

  downloadDocument(c: Candidate, d: CandidateDocument): void {
    this.api.document(c.id, d.id).subscribe({ next: b => saveBlob(b, d.fileName || d.label), error: e => this.fail(e) });
  }

  checkDocument(c: Candidate, d: CandidateDocument, ev: Event): void {
    const box = ev.target as HTMLInputElement;
    this.busy.set(true);
    this.api.checkDocument(c.id, d.id, box.checked).subscribe({
      next: x => { this.busy.set(false); this.candidate.set(x); this.candidates.update(l => l.map(y => (y.id === x.id ? { ...x, events: [] } : y))); },
      error: e => { this.busy.set(false); box.checked = !!d.checkedAt; this.fail(e); },
    });
  }

  unchecked(c: Candidate): number { return Math.max(0, (c.documentCount ?? 0) - (c.documentsChecked ?? 0)); }

  openEmployee(id: string): void { this.router.navigate(['/payroll'], { queryParams: { tab: 'employees', employee: id } }); }

  openCandidate(c: Candidate): void {
    this.note = '';
    this.reason = '';
    this.stageTo = nextStage(c.stage) ?? c.stage;
    this.api.candidate(c.id).subscribe({ next: x => { this.candidate.set(x); this.stageTo = nextStage(x.stage) ?? x.stage; }, error: e => this.fail(e) });
  }

  move(c: Candidate, to: Stage, reason?: string): void {
    this.busy.set(true);
    this.api.setStage(c.id, to, reason ?? null).subscribe({
      next: x => {
        this.busy.set(false);
        this.reason = '';
        if (this.candidate()?.id === x.id) { this.candidate.set(x); this.stageTo = nextStage(x.stage) ?? x.stage; }
        this.candidates.update(l => l.map(y => (y.id === x.id ? { ...x, events: [] } : y)));
        this.api.overview().subscribe({ next: o => this.overview.set(o) });
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  addNote(c: Candidate): void {
    const text = this.note.trim();
    if (!text) return;
    this.busy.set(true);
    this.api.addNote(c.id, text).subscribe({
      next: x => { this.busy.set(false); this.note = ''; this.candidate.set(x); this.candidates.update(l => l.map(y => (y.id === x.id ? { ...x, events: [] } : y))); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  downloadCv(c: Candidate): void {
    this.api.cv(c.id).subscribe({ next: b => saveBlob(b, c.cvFileName || `cv-${c.lastName}.pdf`), error: e => this.fail(e) });
  }

  async deleteCandidate(c: Candidate): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.rc.deleteCandidate'), message: this.i18n.t('nx.rc.deleteCandidateText', { name: this.name(c) }) });
    if (!ok) return;
    this.api.deleteCandidate(c.id).subscribe({ next: () => { this.candidate.set(null); this.refresh(); }, error: e => this.fail(e) });
  }

  // ── Hire ──

  hireable(c: Candidate): boolean {
    const o = this.opening();
    return !!o && canHire(c, o) && c.stage === 'OFFER';
  }

  openHire(c: Candidate): void {
    const o = this.opening();
    if (!o) return;
    this.candidate.set(null);
    this.hireForm.set({ candidate: c, hireDate: o.targetStart ?? today(), cin: '', salary: hireSalary(c, o), bracketReason: '', invite: !!c.email });
  }

  hireBracket(h: HireForm): string { return this.opening() ? bracketStatus(h.salary, this.opening()!) : 'NO_BRACKET'; }

  hireValid(h: HireForm): boolean {
    const outside = ['BELOW', 'ABOVE'].includes(this.hireBracket(h));
    return !!h.hireDate && h.salary != null && Number(h.salary) > 0 && (!outside || !!h.bracketReason.trim());
  }

  hire(h: HireForm): void {
    const body: HireRequest = { hireDate: h.hireDate, cin: h.cin.trim() || null, salary: h.salary, bracketReason: h.bracketReason.trim() || null,
      invite: h.invite && !!h.candidate.email, language: this.i18n.currentLang() };
    this.busy.set(true);
    this.api.hire(h.candidate.id, body).subscribe({
      next: r => {
        this.busy.set(false);
        this.hireForm.set(null);
        this.toast.show(this.i18n.t('nx.rc.hired', { name: r.employeeName }), { type: 'success' });
        if (r.inviteError) this.toast.show(this.i18n.t('nx.rc.inviteFailed', { error: r.inviteError }), { type: 'error' });
        else if (r.invited) this.toast.show(this.i18n.t('nx.rc.invited'), { type: 'success' });
        // HR completes what the payroll needs (CNSS, RIB, allowances) on the employee itself.
        this.openEmployee(r.employeeId);
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Display ──

  name(c: Candidate): string { return fullName(c); }
  join(sep: string, ...parts: (string | null | undefined)[]): string { return parts.filter(Boolean).join(sep); }
  size(n: number | null | undefined): string { return formatBytes(n); }
  answer(kind: string, a: string): string { return kind === 'YES_NO' && (a === 'YES' || a === 'NO') ? this.i18n.t('nx.rc.answer.' + a) : a; }
  active(o: Opening): number { return (['RECEIVED', 'SCREENING', 'INTERVIEW', 'OFFER'] as Stage[]).reduce((s, k) => s + (o.counts?.[k] ?? 0), 0); }
  next(s: Stage): Stage | null { return nextStage(s); }
  isActive(s: Stage): boolean { return isActive(s); }
  sTone(s: Stage): string { return stageTone(s); }
  oTone(s: OpeningStatus): string { return openingTone(s); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }
  path(p: string[]): string { return [...p].reverse().join(' › '); }
  indent(u: OrgUnit): string { return '  '.repeat(Math.max(0, u.level - 1)); }

  dateTime(v: string): string {
    const lang = this.i18n.currentLang();
    return new Date(v).toLocaleString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }

  private fileOf(ev: Event): File | null {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    return file;
  }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }

  /** The opening whose title contains the words said (or the first one). */
  private findOpening(words: unknown): Opening | null {
    const q = String(words ?? '').trim().toLowerCase();
    const list = this.openings();
    return (q ? list.find(o => o.title.toLowerCase().includes(q)) : null) ?? list[0] ?? null;
  }

  /** A command that has just opened this page waits for the openings. */
  private loaded$ = toObservable(this.loading);
  private async spokenOpening(words: unknown): Promise<Opening> {
    await firstValueFrom(this.loaded$.pipe(filter(l => !l), take(1)));
    const q = String(words ?? '').trim().toLowerCase();
    const o = q ? this.openings().find(x => x.title.toLowerCase().includes(q)) : this.opening() ?? this.openings()[0];
    if (!o) throw new VoiceError('nx.rc.v.noOpening');
    if (o.id !== this.selectedId()) this.select(o.id);
    return o;
  }

  /** The candidate named, among those of the opening on screen; without a name, the one whose file is open. */
  private spokenCandidate(words: unknown): Candidate {
    const q = String(words ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = q.length ? this.candidates().filter(c => q.every(w => fullName(c).toLowerCase().includes(w))) : [this.candidate()].filter(c => c != null);
    if (found.length !== 1) throw new VoiceError('nx.rc.v.noCandidate');
    return found[0];
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'recruitment.opening.new': () => this.newOpening(),
    'recruitment.openings.open': () => this.filterStatus('OPEN'),
    'recruitment.openings.all': () => this.filterStatus(null),
    'recruitment.opening.show': (words: unknown) => { const o = this.findOpening(words); if (o) this.select(o.id); },
    'recruitment.candidate.new': () => this.newCandidate(),
    'recruitment.view.board': () => this.view.set('board'),
    'recruitment.view.list': () => this.view.set('list'),
    'recruitment.simulate': () => { if (this.canSimulate() && this.opening()) this.simulate.set(true); },
    'recruitment.retention': () => this.openRetention(),
    'recruitment.applications.show': async (words: unknown) => {
      const o = await this.spokenOpening(words);
      if (!o.toReview) throw new VoiceError('nx.rc.v.noneToReview');
      this.reviewOnly.set(true);
    },
    'recruitment.application.link': async (words: unknown) => {
      const o = await this.spokenOpening(words);
      if (!o.applicationUrl) throw new VoiceError('nx.rc.v.noLink');
      await this.copyLink(o.applicationUrl);
    },
    'recruitment.application.form': async (words: unknown) => {
      const o = await this.spokenOpening(words);
      if (!this.canWrite() || !o.canEdit || o.status === 'FILLED' || o.status === 'CLOSED') throw new VoiceError('nx.rc.v.noForm');
      this.applicationForm.set(o);
    },
    'recruitment.cv.read': (words: unknown) => {
      const c = this.spokenCandidate(words);
      if (!this.canWrite() || c.stage === 'HIRED' || !this.isPdfCv(c)) throw new VoiceError('nx.rc.v.noPdf');
      this.editCandidate(c, true);
    },
    // Opens the Hire form; the employee is created by its button only.
    'recruitment.candidate.hire': (words: unknown) => {
      const c = this.spokenCandidate(words);
      if (!this.hireable(c)) throw new VoiceError('nx.rc.v.notHireable');
      this.openHire(c);
    },
  }));
}
