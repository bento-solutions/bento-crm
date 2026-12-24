import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CalendarDay, CalendarRow, LeaveRequest, LeaveType, WEEK } from '../../services/domains/hr-leave.service';
import { HrTimeApi, Me, TeamLeave, TeamMember, TeamRow, TeamWeek, Timesheet } from '../../services/domains/hr-time.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { CellKind, cellKind, formatDays, matchByName, monthOf, shiftMonth } from './leave-core';
import { DayDraft, addDays, draftOf, hoursText, mondayOf, notCountedOf, todayIso } from './time-core';

export type ValidationSection = 'timesheets' | 'leave' | 'calendar';
const SECTIONS: ValidationSection[] = ['timesheets', 'leave', 'calendar'];

interface SendBackForm { sheet: Timesheet; note: string }
interface LeaveDecision { req: LeaveRequest; approve: boolean; note: string; overrideReason: string }
interface AbsenceForm { employeeId: string | null; typeId: string | null; startDate: string; endDate: string; reason: string }

/**
 * Payroll → Validation (HR plan step 4): for whoever Hierarchies makes a manager. Their team's weekly timesheets to
 * validate or send back with a note, their leave requests to approve or refuse, absences to record, and the team
 * calendar. No one decides on their own week or leave. SELF_SERVICE; the server checks the team.
 */
@Component({
  selector: 'app-hr-validation',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent],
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
    @if (me() && !me()!.manager) {
      <section class="card px-5 py-6">
        <app-empty-state icon="groups" [title]="'nx.va.noTeamTitle' | translate" [text]="'nx.va.noTeamText' | translate" />
      </section>
    } @else {
      <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
        <app-kpi-card [value]="'' + toValidate()" [label]="'nx.va.kpi.toValidate' | translate" [loading]="loading()" [selected]="section() === 'timesheets'" [clickable]="true" (pick)="setSection('timesheets')" />
        <app-kpi-card [value]="'' + missingCount()" [label]="'nx.va.kpi.missing' | translate" [loading]="loading()" [selected]="false" [clickable]="true" (pick)="setSection('timesheets')" />
        <app-kpi-card [value]="'' + (teamLeave()?.pending?.length ?? 0)" [label]="'nx.va.kpi.leave' | translate" [loading]="loading()" [selected]="section() === 'leave'" [clickable]="true" (pick)="setSection('leave')" />
        <app-kpi-card [value]="'' + team().length" [label]="'nx.va.kpi.team' | translate" [loading]="loading()" [selected]="section() === 'calendar'" [clickable]="true" (pick)="setSection('calendar')" />
      </div>

      <section class="card px-3 pb-4 pt-4">
        <div class="flex flex-wrap items-center gap-2 px-2">
          <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[480px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="setSection($any($event))" />
          @switch (section()) {
            @case ('timesheets') {
              <div class="ms-auto flex items-center gap-1">
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveWeek(-1)" [attr.aria-label]="'nx.tm.prevWeek' | translate"><app-icon name="chevron_left" [size]="18" /></button>
                <input type="date" class="field num h-9 w-40" name="va-week" [ngModel]="weekStart()" (ngModelChange)="openWeek($event)" [attr.aria-label]="'nx.tm.weekOf' | translate" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveWeek(1)" [attr.aria-label]="'nx.tm.nextWeek' | translate"><app-icon name="chevron_right" [size]="18" /></button>
              </div>
            }
            @case ('leave') {
              <button type="button" class="btn btn-black ms-auto" (click)="openAbsence()"><app-icon name="event_busy" [size]="18" />{{ 'nx.va.absence.new' | translate }}</button>
            }
            @case ('calendar') {
              <div class="ms-auto flex items-center gap-1">
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(-1)" [attr.aria-label]="'nx.lv.cal.prev' | translate"><app-icon name="chevron_left" [size]="18" /></button>
                <input type="month" class="field num h-9 w-40" name="va-month" [ngModel]="month()" (ngModelChange)="setMonth($event)" [attr.aria-label]="'nx.lv.cal.month' | translate" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(1)" [attr.aria-label]="'nx.lv.cal.next' | translate"><app-icon name="chevron_right" [size]="18" /></button>
              </div>
            }
          }
        </div>

        <div class="mt-3">
          @switch (section()) {
            <!-- ── The team's week ── -->
            @case ('timesheets') {
              @if (teamWeek(); as tw) {
                <div class="px-2 pb-2 text-[13px] font-semibold">{{ 'nx.tm.weekRange' | translate: { from: date(tw.weekStart), to: date(plus(tw.weekStart, 6)) } }}</div>
                @if (!tw.rows.length) {
                  <app-empty-state icon="groups" [title]="'nx.va.noTeamTitle' | translate" [text]="''" />
                } @else {
                  <div class="hscroll">
                    <table class="ptable">
                      <thead><tr>
                        <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.col.status' | translate }}</th>
                        <th class="text-end">{{ 'nx.tm.col.hours' | translate }}</th><th class="text-end">+25 %</th><th class="text-end">+50 %</th><th class="text-end">+100 %</th>
                        <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                      </tr></thead>
                      <tbody>
                        @for (r of tw.rows; track r.employeeId) {
                          <tr>
                            <td class="font-medium">{{ r.name }}</td>
                            <td><span class="chip" [class.chip-pos]="r.status === 'VALIDATED'" [class.chip-axis]="r.status === 'SUBMITTED'" [class.chip-neg]="r.status === 'RETURNED'" [class.chip-neutral]="r.status === 'DRAFT' || r.status === 'MISSING'">{{ ('nx.tm.status.' + r.status) | translate }}</span></td>
                            <td class="t-num">{{ hours(r.hours) }}@if (r.expectedHours) { <span class="text-[12px] text-secondary"> / {{ hours(r.expectedHours) }}</span> }@if (r.notCountedHours) { <div class="text-[12px] text-neg">{{ 'nx.va.notCountedRow' | translate: { h: hours(r.notCountedHours) } }}</div> }</td>
                            <td class="t-num">{{ hours(r.overtime25) }}</td><td class="t-num">{{ hours(r.overtime50) }}</td><td class="t-num">{{ hours(r.overtime100) }}</td>
                            <td class="whitespace-nowrap text-end">
                              @if (r.timesheetId) { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openSheet(r)">{{ (r.status === 'SUBMITTED' ? 'nx.va.review' : 'nx.va.open') | translate }}</button> }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
                <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.va.hint' | translate }}</p>
              }
            }

            <!-- ── Leave requests to decide ── -->
            @case ('leave') {
              @if (!(teamLeave()?.pending?.length)) {
                <app-empty-state icon="beach_access" [title]="'nx.va.leave.emptyTitle' | translate" [text]="'nx.va.leave.emptyText' | translate" />
              } @else {
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.col.type' | translate }}</th><th>{{ 'nx.lv.col.dates' | translate }}</th>
                      <th class="text-end">{{ 'nx.lv.col.days' | translate }}</th><th>{{ 'nx.lv.req.reason' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                    </tr></thead>
                    <tbody>
                      @for (r of teamLeave()!.pending; track r.id) {
                        <tr>
                          <td class="font-medium">{{ r.employeeName }}</td>
                          <td>{{ r.typeName }}</td>
                          <td class="num whitespace-nowrap">{{ date(r.startDate) }} → {{ date(r.endDate) }}</td>
                          <td class="t-num">{{ days(r.days) }}</td>
                          <td class="text-[13px] text-secondary">{{ r.reason || '' }}</td>
                          <td class="whitespace-nowrap text-end">
                            <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="decide(r, true)">{{ 'nx.lv.req.approve' | translate }}</button>
                            <button type="button" class="btn btn-white btn-sm ms-1" [disabled]="busy()" (click)="decide(r, false)">{{ 'nx.lv.req.refuse' | translate }}</button>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }

            <!-- ── Team calendar ── -->
            @case ('calendar') {
              @if (teamLeave()?.calendar; as c) {
                @if (!c.rows.length) {
                  <app-empty-state icon="calendar_month" [title]="'nx.lv.cal.emptyTitle' | translate" [text]="''" />
                } @else {
                  <div class="hscroll px-2 pb-2">
                    <table class="cal">
                      <thead><tr>
                        <th class="!text-start">{{ 'nx.pr.col.name' | translate }}</th>
                        @for (d of c.days; track d.date) { <th [title]="d.holiday || ''">{{ dayNum(d) }}<div class="text-[10px] font-normal">{{ dayLetter(d) }}</div></th> }
                      </tr></thead>
                      <tbody>
                        @for (r of c.rows; track r.employeeId) {
                          <tr>
                            <td class="whitespace-nowrap pe-3 text-[13px] font-medium">{{ r.name }}</td>
                            @for (d of c.days; track d.date) { <td class="c" [class]="'c ' + cellClass(r, d)" [title]="date(d.date)"></td> }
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
          }
        </div>
      </section>
    }

    <!-- One employee's week, to validate or send back. -->
    @if (sheet(); as s) {
      <app-dialog [open]="true" [title]="s.employeeName" [width]="820" [closeLabel]="'nx.pr.cancel' | translate" (closed)="sheet.set(null)">
        <div class="flex flex-wrap items-center gap-2 pb-2 text-[13px]">
          <b>{{ 'nx.tm.weekRange' | translate: { from: date(s.weekStart), to: date(plus(s.weekStart, 6)) } }}</b>
          <span class="chip" [class.chip-pos]="s.status === 'VALIDATED'" [class.chip-axis]="s.status === 'SUBMITTED'" [class.chip-neg]="s.status === 'RETURNED'" [class.chip-neutral]="s.status === 'DRAFT'">{{ ('nx.tm.status.' + s.status) | translate }}</span>
          @if (s.submittedAt) { <span class="text-secondary">{{ 'nx.va.submittedOn' | translate: { date: date(s.submittedAt) } }}</span> }
        </div>
        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'nx.tm.col.day' | translate }}</th><th class="text-end">{{ 'nx.tm.col.hours' | translate }}</th>
              <th class="text-end">+25 %</th><th class="text-end">+50 %</th><th class="text-end">+100 %</th><th>{{ 'nx.tm.col.reason' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (d of sheetDays(); track d.date; let i = $index) {
                <tr>
                  <td class="whitespace-nowrap">{{ dayName(i) }} <span class="num text-secondary">{{ date(d.date) }}</span>
                    @if (d.info?.holiday) { <span class="chip chip-neutral ms-1">{{ d.info?.holiday }}</span> }
                    @if (d.info?.leave) { <span class="chip chip-pos ms-1">{{ d.info?.leave }}</span> }
                    @if (d.info?.sick) { <span class="chip chip-neg ms-1">{{ 'nx.tm.sick' | translate }}</span> }
                    @if (notCounted(d)) { <div class="text-[12px] font-medium text-neg">{{ 'nx.tm.notCounted' | translate }}</div> }</td>
                  <td class="t-num">{{ hours(d.hours) }}</td><td class="t-num">{{ hours(d.ot25) }}</td><td class="t-num">{{ hours(d.ot50) }}</td><td class="t-num">{{ hours(d.ot100) }}</td>
                  <td class="text-[13px]">{{ d.reason }}@if (d.note) { <div class="text-[12px] text-secondary">{{ d.note }}</div> }</td>
                </tr>
              }
            </tbody>
            <tfoot><tr class="font-semibold">
              <td>{{ 'nx.tm.total' | translate }}</td><td class="t-num">{{ hours(s.hours) }}</td><td class="t-num">{{ hours(s.overtime25) }}</td>
              <td class="t-num">{{ hours(s.overtime50) }}</td><td class="t-num">{{ hours(s.overtime100) }}</td><td></td>
            </tr></tfoot>
          </table>
        </div>
        @if (s.notCountedHours) {
          <p class="mt-2 rounded-lg bg-neg-bg px-3 py-2 text-[13px]">{{ 'nx.va.notCountedNote' | translate: { h: hours(s.notCountedHours) } }}</p>
        }
        @if (sendBack(); as b) {
          <label class="mt-3 grid gap-1 text-[13px]">{{ 'nx.va.sendBackNote' | translate }}
            <textarea class="field min-h-[70px] py-2" name="va-note" maxlength="500" [(ngModel)]="b.note"></textarea></label>
          <div class="mt-3 flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="sendBack.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !b.note.trim()" (click)="confirmSendBack()">{{ 'nx.va.sendBack' | translate }}</button>
          </div>
        } @else {
          <div class="mt-3 flex justify-end gap-2">
            @if (s.status === 'SUBMITTED' || s.status === 'VALIDATED') {
              <button type="button" class="btn btn-white" [disabled]="busy() || s.employeeId === me()?.employeeId" (click)="sendBack.set({ sheet: s, note: '' })"><app-icon name="undo" [size]="16" />{{ 'nx.va.sendBack' | translate }}</button>
            }
            @if (s.status === 'SUBMITTED') {
              <button type="button" class="btn btn-black" [disabled]="busy() || s.employeeId === me()?.employeeId" (click)="validate(s)"><app-icon name="check" [size]="16" />{{ 'nx.va.validate' | translate }}</button>
            }
          </div>
        }
      </app-dialog>
    }

    @if (decision(); as d) {
      <app-dialog [open]="true" [title]="(d.approve ? 'nx.lv.req.approve' : 'nx.lv.req.refuse') | translate" [width]="480" [closeLabel]="'nx.pr.cancel' | translate" (closed)="decision.set(null)">
        <div class="grid gap-3 text-[13px]">
          <div><b>{{ d.req.employeeName }}</b> · {{ d.req.typeName }} · <span class="num">{{ date(d.req.startDate) }} → {{ date(d.req.endDate) }}</span> · {{ 'nx.lv.req.daysN' | translate: { n: days(d.req.days) } }}</div>
          <label class="grid gap-1">{{ 'nx.lv.req.note' | translate }}<input class="field h-9" name="va-dnote" maxlength="500" [(ngModel)]="d.note" /></label>
          @if (d.approve) {
            <label class="grid gap-1">{{ 'nx.lv.req.override' | translate }}<input class="field h-9" name="va-over" maxlength="500" [(ngModel)]="d.overrideReason" /></label>
            <p class="text-[12px] text-secondary">{{ 'nx.va.overrideHint' | translate }}</p>
          }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="decision.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy()" (click)="confirmDecision()">{{ (d.approve ? 'nx.lv.req.approve' : 'nx.lv.req.refuse') | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }

    @if (absence(); as a) {
      <app-dialog [open]="true" [title]="'nx.va.absence.new' | translate" [width]="520" [closeLabel]="'nx.pr.cancel' | translate" (closed)="absence.set(null)">
        <div class="grid gap-3 text-[13px]">
          <label class="grid gap-1">{{ 'nx.pr.col.name' | translate }}
            <select class="field h-9" name="va-emp" [(ngModel)]="a.employeeId">
              <option [ngValue]="null" disabled>—</option>
              @for (m of team(); track m.employeeId) { <option [ngValue]="m.employeeId">{{ m.name }}</option> }
            </select></label>
          <label class="grid gap-1">{{ 'nx.lv.col.type' | translate }}
            <select class="field h-9" name="va-type" [(ngModel)]="a.typeId">
              <option [ngValue]="null" disabled>—</option>
              @for (t of types(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
            </select></label>
          <div class="grid grid-cols-2 gap-2">
            <label class="grid gap-1">{{ 'nx.lv.req.from' | translate }}<input type="date" class="field num h-9" name="va-from" [(ngModel)]="a.startDate" /></label>
            <label class="grid gap-1">{{ 'nx.lv.req.to' | translate }}<input type="date" class="field num h-9" name="va-to" [(ngModel)]="a.endDate" /></label>
          </div>
          <label class="grid gap-1">{{ 'nx.lv.req.reason' | translate }}<input class="field h-9" name="va-reason" maxlength="500" [(ngModel)]="a.reason" /></label>
          <p class="text-[12px] text-secondary">{{ 'nx.va.absence.hint' | translate }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="absence.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !a.employeeId || !a.typeId || !a.startDate || !a.endDate" (click)="saveAbsence()">{{ 'nx.va.absence.save' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }
  `,
})
export class HrValidationComponent implements OnInit {
  private api = inject(HrTimeApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  section = signal<ValidationSection>('timesheets');
  loading = signal(true);
  busy = signal(false);
  me = signal<Me | null>(null);
  team = signal<TeamMember[]>([]);
  weekStart = signal(mondayOf(todayIso()));
  teamWeek = signal<TeamWeek | null>(null);
  month = signal(monthOf(new Date()));
  teamLeave = signal<TeamLeave | null>(null);
  sheet = signal<Timesheet | null>(null);
  sendBack = signal<SendBackForm | null>(null);
  decision = signal<LeaveDecision | null>(null);
  absence = signal<AbsenceForm | null>(null);
  types = signal<LeaveType[]>([]);

  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.va.section.' + s) })));
  toValidate = computed(() => (this.teamWeek()?.rows ?? []).filter(r => r.status === 'SUBMITTED').length);
  missingCount = computed(() => (this.teamWeek()?.rows ?? []).filter(r => r.status === 'MISSING' || r.status === 'DRAFT').length);
  sheetDays = computed(() => { const s = this.sheet(); return s ? draftOf(s) : []; });

  ngOnInit(): void {
    this.api.me().subscribe({
      next: m => {
        this.me.set(m);
        if (!m.manager) { this.loading.set(false); return; }
        this.api.team().subscribe({ next: t => this.team.set(t), error: () => {} });
        this.api.myLeave().subscribe({ next: l => this.types.set(l.types), error: () => {} });
        this.loadWeek(this.weekStart());
        this.loadLeave();
      },
      error: e => { this.loading.set(false); this.me.set(null); this.fail(e); },
    });
  }

  setSection(s: ValidationSection): void { if (SECTIONS.includes(s)) this.section.set(s); }

  // ── Timesheets ──

  private loadWeek(monday: string): void {
    this.loading.set(true);
    this.api.teamWeek(monday).subscribe({
      next: w => { this.loading.set(false); this.teamWeek.set(w); this.weekStart.set(w.weekStart); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  openWeek(date: string): void { if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) this.loadWeek(mondayOf(date)); }
  moveWeek(n: number): void { this.loadWeek(addDays(this.weekStart(), 7 * n)); }

  openSheet(r: TeamRow): void {
    if (!r.timesheetId) return;
    this.sendBack.set(null);
    this.api.timesheet(r.timesheetId).subscribe({ next: s => this.sheet.set(s), error: e => this.fail(e) });
  }

  validate(s: Timesheet): void {
    if (!s.id) return;
    this.busy.set(true);
    this.api.validate(s.id).subscribe({
      next: () => { this.busy.set(false); this.sheet.set(null); this.loadWeek(this.weekStart()); this.toast.show(this.i18n.t('nx.va.validated', { name: s.employeeName }), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  confirmSendBack(): void {
    const b = this.sendBack();
    if (!b?.sheet.id || !b.note.trim()) return;
    this.busy.set(true);
    this.api.sendBack(b.sheet.id, b.note.trim()).subscribe({
      next: () => { this.busy.set(false); this.sendBack.set(null); this.sheet.set(null); this.loadWeek(this.weekStart()); this.toast.show(this.i18n.t('nx.va.sentBack', { name: b.sheet.employeeName }), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Leave ──

  private loadLeave(): void {
    this.api.teamLeave(this.month()).subscribe({ next: l => this.teamLeave.set(l), error: e => this.fail(e) });
  }

  setMonth(m: string): void { if (/^\d{4}-\d{2}$/.test(m ?? '')) { this.month.set(m); this.loadLeave(); } }
  moveMonth(n: number): void { this.setMonth(shiftMonth(this.month(), n)); }

  decide(r: LeaveRequest, approve: boolean): void { this.decision.set({ req: r, approve, note: '', overrideReason: '' }); }

  confirmDecision(): void {
    const d = this.decision();
    if (!d) return;
    this.busy.set(true);
    const call = d.approve
      ? this.api.approveLeave(d.req.id, { note: d.note.trim() || null, overrideReason: d.overrideReason.trim() || null })
      : this.api.refuseLeave(d.req.id, d.note.trim() || null);
    call.subscribe({
      next: () => { this.busy.set(false); this.decision.set(null); this.loadLeave(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  openAbsence(employeeId: string | null = null): void {
    this.absence.set({ employeeId, typeId: this.types().find(t => t.code === 'CP')?.id ?? null, startDate: '', endDate: '', reason: '' });
  }

  saveAbsence(): void {
    const a = this.absence();
    if (!a?.employeeId || !a.typeId) return;
    this.busy.set(true);
    this.api.recordAbsence({ employeeId: a.employeeId, typeId: a.typeId, startDate: a.startDate, endDate: a.endDate, reason: a.reason.trim() || null }).subscribe({
      next: () => { this.busy.set(false); this.absence.set(null); this.loadLeave(); this.toast.show(this.i18n.t('nx.va.absence.saved'), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Formatting ──

  date(d: string | null | undefined): string { return d ? shortDate(d) : '—'; }
  plus(d: string, n: number): string { return addDays(d, n); }
  days(n: number | null | undefined): string { return formatDays(n ?? 0, this.i18n.currentLang()); }
  hours(v: number | null | undefined): string { return hoursText(v, this.i18n.currentLang()); }
  notCounted(d: DayDraft): number { return notCountedOf(d); }
  dayName(i: number): string { return this.i18n.t('nx.lv.day.' + WEEK[i]); }
  dayNum(d: CalendarDay): string { return String(Number(d.date.slice(8))); }
  dayLetter(d: CalendarDay): string { return this.i18n.t('nx.lv.day.' + WEEK[(new Date(d.date + 'T12:00:00Z').getUTCDay() + 6) % 7]).slice(0, 1); }
  cellClass(r: CalendarRow, d: CalendarDay): string { const k: CellKind = cellKind(r, d); return k ? 'c-' + k : ''; }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'validation.timesheets.open': () => this.setSection('timesheets'),
    'validation.leave.open': () => this.setSection('leave'),
    /** name: the team member whose week to open. */
    'validation.timesheet.open': (name: unknown) => {
      this.setSection('timesheets');
      const rows = (this.teamWeek()?.rows ?? []).filter(r => r.timesheetId);
      const found = matchByName(rows, name, r => r.name);
      if (found.length === 1) this.openSheet(found[0]);
    },
    'validation.absence.new': (name: unknown) => {
      this.setSection('leave');
      const found = matchByName(this.team(), name, m => m.name);
      this.openAbsence(found.length === 1 ? found[0].employeeId : null);
    },
  }));
}
