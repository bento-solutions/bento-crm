import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LeavePreview, LeaveRequest, WEEK } from '../../services/domains/hr-leave.service';
import { HrTimeApi, Me, MyLeave, MyPayslip, Timesheet } from '../../services/domains/hr-time.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { formatDays } from './leave-core';
import { DayDraft, addDays, draftOf, entriesOf, hoursText, mondayOf, notCountedOf, problemOf, todayIso, totalsOf } from './time-core';

export type PointageSection = 'week' | 'leave' | 'payslips' | 'profile';
const SECTIONS: PointageSection[] = ['week', 'leave', 'payslips', 'profile'];

interface LeaveForm { typeId: string | null; startDate: string; endDate: string; reason: string; preview: LeavePreview | null }

/**
 * Payroll → Pointage (HR plan step 4): what each employee sees of themselves, with their own Bento account. The week's
 * timesheet with overtime at +25, +50 or +100 % and its reason, sent to their manager; their leave balance and
 * requests; their payslips once the payroll is validated; their grade and its history. SELF_SERVICE.
 */
@Component({
  selector: 'app-hr-pointage',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent],
  template: `
    @if (missing()) {
      <section class="card px-5 py-6">
        <app-empty-state icon="badge" [title]="'nx.tm.noRecordTitle' | translate" [text]="'nx.tm.noRecordText' | translate" />
      </section>
    } @else {
      <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
        <app-kpi-card [value]="hours(week()?.hours)" [label]="'nx.tm.kpi.week' | translate: { expected: hours(week()?.expectedHours) }" [loading]="loading()" [selected]="section() === 'week'" [clickable]="true" (pick)="setSection('week')" />
        <app-kpi-card [value]="hours(totals().overtime)" [label]="'nx.tm.kpi.overtime' | translate" [loading]="loading()" [selected]="false" [clickable]="true" (pick)="setSection('week')" />
        <app-kpi-card [value]="days(leave()?.balance?.balance?.balance)" [label]="'nx.tm.kpi.balance' | translate" [loading]="loading()" [selected]="section() === 'leave'" [clickable]="true" (pick)="setSection('leave')" />
        <app-kpi-card [value]="me()?.gradeCode || '—'" [label]="'nx.tm.kpi.grade' | translate" [loading]="loading()" [selected]="section() === 'profile'" [clickable]="true" (pick)="setSection('profile')" />
      </div>

      <section class="card px-3 pb-4 pt-4">
        <div class="flex flex-wrap items-center gap-2 px-2">
          <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[560px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="setSection($any($event))" />
          @switch (section()) {
            @case ('week') {
              <div class="ms-auto flex items-center gap-1">
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveWeek(-1)" [attr.aria-label]="'nx.tm.prevWeek' | translate"><app-icon name="chevron_left" [size]="18" /></button>
                <input type="date" class="field num h-9 w-40" name="tm-week" [ngModel]="weekStart()" (ngModelChange)="openWeek($event)" [attr.aria-label]="'nx.tm.weekOf' | translate" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveWeek(1)" [attr.aria-label]="'nx.tm.nextWeek' | translate"><app-icon name="chevron_right" [size]="18" /></button>
              </div>
            }
            @case ('leave') {
              <button type="button" class="btn btn-black ms-auto" (click)="openLeave()"><app-icon name="add" [size]="18" />{{ 'nx.tm.leave.new' | translate }}</button>
            }
          }
        </div>

        <div class="mt-3">
          @switch (section()) {
            <!-- ── The week ── -->
            @case ('week') {
              @if (week(); as w) {
                <div class="flex flex-wrap items-center gap-2 px-2 pb-2 text-[13px]">
                  <b>{{ 'nx.tm.weekRange' | translate: { from: date(w.weekStart), to: date(plus(w.weekStart, 6)) } }}</b>
                  <span class="chip" [class.chip-pos]="w.status === 'VALIDATED'" [class.chip-axis]="w.status === 'SUBMITTED'" [class.chip-neg]="w.status === 'RETURNED'" [class.chip-neutral]="w.status === 'DRAFT'">{{ ('nx.tm.status.' + w.status) | translate }}</span>
                  @if (w.decidedByName) { <span class="text-secondary">{{ 'nx.tm.decidedBy' | translate: { name: w.decidedByName, date: date(w.decidedAt) } }}</span> }
                  @if (me()?.managerName; as m) { <span class="ms-auto text-secondary">{{ 'nx.tm.sentTo' | translate: { name: m } }}</span> }
                </div>
                @if (w.status === 'RETURNED' && w.decisionNote) {
                  <div class="mx-2 mb-2 rounded-lg bg-neg-bg px-3 py-2 text-[13px]"><b>{{ 'nx.tm.returnedNote' | translate }}</b> {{ w.decisionNote }}</div>
                }
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.tm.col.day' | translate }}</th>
                      <th class="text-end">{{ 'nx.tm.col.hours' | translate }}</th>
                      <th class="text-end">+25 %</th><th class="text-end">+50 %</th><th class="text-end">+100 %</th>
                      <th>{{ 'nx.tm.col.reason' | translate }}</th><th>{{ 'nx.tm.col.note' | translate }}</th>
                    </tr></thead>
                    <tbody>
                      @for (d of draft(); track d.date; let i = $index) {
                        <tr [class.opacity-60]="d.info && !d.info.working && !d.hours">
                          <td class="whitespace-nowrap">
                            <div class="font-medium">{{ dayName(i) }} <span class="num text-secondary">{{ date(d.date) }}</span></div>
                            @if (d.info?.holiday) { <span class="chip chip-neutral">{{ d.info?.holiday }}</span> }
                            @if (d.info?.leave) { <span class="chip chip-pos">{{ d.info?.leave }}</span> }
                            @if (d.info?.sick) { <span class="chip chip-neg">{{ 'nx.tm.sick' | translate }}</span> }
                            @if (d.info && !d.info.working && !d.info.holiday) { <span class="text-[12px] text-secondary">{{ 'nx.tm.rest' | translate }}</span> }
                            @if (d.info?.locked) { <app-icon name="lock" [size]="14" class="text-secondary" /> }
                            @if (notCounted(d)) { <div class="text-[12px] font-medium text-neg">{{ 'nx.tm.notCounted' | translate }}</div> }
                          </td>
                          @if (editable(d)) {
                            <td class="text-end"><input type="number" min="0" max="24" step="0.25" class="field num h-8 w-20 text-end" [name]="'h' + i" [(ngModel)]="d.hours" (ngModelChange)="touch()" [attr.aria-label]="'nx.tm.col.hours' | translate" /></td>
                            <td class="text-end"><input type="number" min="0" step="0.25" class="field num h-8 w-16 text-end" [name]="'a' + i" [(ngModel)]="d.ot25" (ngModelChange)="touch()" aria-label="+25 %" /></td>
                            <td class="text-end"><input type="number" min="0" step="0.25" class="field num h-8 w-16 text-end" [name]="'b' + i" [(ngModel)]="d.ot50" (ngModelChange)="touch()" aria-label="+50 %" /></td>
                            <td class="text-end"><input type="number" min="0" step="0.25" class="field num h-8 w-16 text-end" [name]="'c' + i" [(ngModel)]="d.ot100" (ngModelChange)="touch()" aria-label="+100 %" /></td>
                            <td><input class="field h-8 w-56" maxlength="300" [name]="'r' + i" [(ngModel)]="d.reason" (ngModelChange)="touch()" [class.border-neg]="problem(d) === 'reason'" [attr.aria-label]="'nx.tm.col.reason' | translate" [placeholder]="overtime(d) ? ('nx.tm.reasonNeeded' | translate) : ''" /></td>
                            <td><input class="field h-8 w-40" maxlength="300" [name]="'n' + i" [(ngModel)]="d.note" (ngModelChange)="touch()" [attr.aria-label]="'nx.tm.col.note' | translate" /></td>
                          } @else {
                            <td class="t-num">{{ hours(d.hours) }}</td><td class="t-num">{{ hours(d.ot25) }}</td><td class="t-num">{{ hours(d.ot50) }}</td><td class="t-num">{{ hours(d.ot100) }}</td>
                            <td class="text-[13px]">{{ d.reason || '' }}</td><td class="text-[13px] text-secondary">{{ d.note || '' }}</td>
                          }
                        </tr>
                        @if (problem(d); as p) { <tr><td colspan="7" class="!pt-0 text-[12px] text-neg">{{ ('nx.tm.problem.' + p) | translate }}</td></tr> }
                      }
                    </tbody>
                    <tfoot><tr class="font-semibold">
                      <td>{{ 'nx.tm.total' | translate }}@if (w.expectedHours) { <span class="ms-1 text-[12px] font-normal text-secondary">{{ 'nx.tm.expected' | translate: { h: hours(w.expectedHours) } }}</span> }</td>
                      <td class="t-num">{{ hours(totals().hours) }}</td><td class="t-num">{{ hours(totals().ot25) }}</td><td class="t-num">{{ hours(totals().ot50) }}</td><td class="t-num">{{ hours(totals().ot100) }}</td>
                      <td colspan="2"></td>
                    </tr></tfoot>
                  </table>
                </div>
                @if (totals().notCounted) {
                  <p class="mx-2 mt-2 rounded-lg bg-neg-bg px-3 py-2 text-[13px]">{{ 'nx.tm.notCountedNote' | translate: { h: hours(totals().notCounted) } }}</p>
                }
                <div class="mt-3 flex flex-wrap items-center gap-2 px-2">
                  <p class="me-auto text-[12px] text-secondary">{{ 'nx.tm.weekHint' | translate }}</p>
                  @if (w.editable) {
                    <button type="button" class="btn btn-white" [disabled]="busy() || !dirty() || hasProblem()" (click)="save()">{{ 'nx.tm.save' | translate }}</button>
                    <button type="button" class="btn btn-black" [disabled]="busy() || hasProblem() || !draftHasDays()" (click)="submit()"><app-icon name="send" [size]="16" />{{ 'nx.tm.submit' | translate }}</button>
                  }
                </div>
              }
            }

            <!-- ── Leave ── -->
            @case ('leave') {
              @if (leave(); as l) {
                <div class="grid grid-cols-2 gap-2 px-2 pb-3 text-[13px] min-[700px]:grid-cols-5">
                  <div><div class="text-secondary">{{ 'nx.tm.leave.accrued' | translate }}</div><div class="num font-semibold">{{ days(l.balance.balance.accrued + l.balance.balance.opening + l.balance.balance.adjustments) }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.leave.taken' | translate }}</div><div class="num font-semibold">{{ days(l.balance.balance.taken) }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.leave.planned' | translate }}</div><div class="num font-semibold">{{ days(l.balance.balance.planned) }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.leave.pending' | translate }}</div><div class="num font-semibold">{{ days(l.balance.balance.pendingDays) }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.leave.balance' | translate }}</div><div class="num text-[18px] font-semibold">{{ days(l.balance.balance.balance) }}</div></div>
                </div>
                @if (!l.balance.balance.eligible) { <p class="px-2 pb-2 text-[12px] text-secondary">{{ 'nx.tm.leave.notEligible' | translate }}</p> }
                @if (!l.balance.requests.length) {
                  <app-empty-state icon="beach_access" [title]="'nx.tm.leave.emptyTitle' | translate" [text]="'nx.tm.leave.emptyText' | translate" />
                } @else {
                  <div class="hscroll">
                    <table class="ptable">
                      <thead><tr>
                        <th>{{ 'nx.lv.col.type' | translate }}</th><th>{{ 'nx.lv.col.dates' | translate }}</th><th class="text-end">{{ 'nx.lv.col.days' | translate }}</th>
                        <th>{{ 'nx.lv.col.status' | translate }}</th><th>{{ 'nx.tm.leave.decision' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                      </tr></thead>
                      <tbody>
                        @for (r of l.balance.requests; track r.id) {
                          <tr>
                            <td>{{ r.typeName }}</td>
                            <td class="num whitespace-nowrap">{{ date(r.startDate) }} → {{ date(r.endDate) }}</td>
                            <td class="t-num">{{ days(r.days) }}</td>
                            <td><span class="chip" [class.chip-pos]="r.status === 'APPROVED'" [class.chip-axis]="r.status === 'PENDING'" [class.chip-neg]="r.status === 'REFUSED'" [class.chip-neutral]="r.status === 'CANCELLED'">{{ ('nx.lv.status.' + r.status) | translate }}</span></td>
                            <td class="text-[13px] text-secondary">{{ r.decidedByName || r.managerName || '—' }}@if (r.decisionNote) { · {{ r.decisionNote }} }</td>
                            <td class="text-end">@if (r.status === 'PENDING') { <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="cancelLeave(r)">{{ 'nx.lv.req.cancel' | translate }}</button> }</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
            }

            <!-- ── Payslips ── -->
            @case ('payslips') {
              @if (!payslips().length) {
                <app-empty-state icon="receipt_long" [title]="'nx.tm.pay.emptyTitle' | translate" [text]="'nx.tm.pay.emptyText' | translate" />
              } @else {
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr><th>{{ 'nx.tm.pay.period' | translate }}</th><th class="text-end">{{ 'nx.tm.pay.gross' | translate }}</th><th class="text-end">{{ 'nx.tm.pay.net' | translate }}</th><th><span class="sr-only">PDF</span></th></tr></thead>
                    <tbody>
                      @for (p of payslips(); track p.payslipId) {
                        <tr>
                          <td class="font-medium">{{ monthName(p.period) }}</td>
                          <td class="t-num">{{ money(p.gross) }}</td>
                          <td class="t-num font-semibold">{{ money(p.netPay) }}</td>
                          <td class="text-end"><button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="pdf(p)"><app-icon name="picture_as_pdf" [size]="16" />{{ 'nx.tm.pay.pdf' | translate }}</button></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }

            <!-- ── Profile: grade and its history ── -->
            @case ('profile') {
              @if (me(); as m) {
                <div class="grid grid-cols-2 gap-3 px-2 pb-3 text-[13px] min-[800px]:grid-cols-3">
                  <div><div class="text-secondary">{{ 'nx.tm.me.job' | translate }}</div><div class="font-medium">{{ m.jobTitle || '—' }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.me.unit' | translate }}</div><div class="font-medium">{{ m.unitName || '—' }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.me.manager' | translate }}</div><div class="font-medium">{{ m.managerName || '—' }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.me.grade' | translate }}</div><div class="font-medium">@if (m.gradeCode) { {{ m.gradeCode }} · {{ m.gradeName }} } @else { — }</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.me.hired' | translate }}</div><div class="num font-medium">{{ date(m.hireDate) }}</div></div>
                  <div><div class="text-secondary">{{ 'nx.tm.me.hours' | translate }}</div><div class="num font-medium">{{ hours(m.weeklyHours) }}</div></div>
                </div>
                <h3 class="px-2 pb-1 pt-2 text-[14px] font-semibold">{{ 'nx.tm.me.career' | translate }}</h3>
                @if (!m.career.length) {
                  <p class="px-2 text-[13px] text-secondary">{{ 'nx.tm.me.noCareer' | translate }}</p>
                } @else {
                  <div class="hscroll">
                    <table class="ptable">
                      <thead><tr><th>{{ 'nx.tm.me.date' | translate }}</th><th>{{ 'nx.tm.me.event' | translate }}</th><th>{{ 'nx.tm.me.grade' | translate }}</th></tr></thead>
                      <tbody>
                        @for (c of m.career; track c.id) {
                          <tr>
                            <td class="num">{{ date(c.effectiveDate) }}</td>
                            <td>{{ ('nx.hr.kind.' + c.kind) | translate }}@if (c.status !== 'APPLIED') { <span class="chip chip-axis ms-1">{{ ('nx.hr.status.' + c.status) | translate }}</span> }</td>
                            <td>{{ c.gradeAfterCode || '—' }}@if (c.gradeAfterName) { · {{ c.gradeAfterName }} }</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
            }
          }
        </div>
      </section>
    }

    @if (leaveForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.tm.leave.new' | translate" [width]="520" [closeLabel]="'nx.pr.cancel' | translate" (closed)="leaveForm.set(null)">
        <div class="grid gap-3">
          <label class="grid gap-1 text-[13px]">{{ 'nx.lv.col.type' | translate }}
            <select class="field h-9" name="tl-type" [(ngModel)]="f.typeId" (ngModelChange)="previewLeave()">
              <option [ngValue]="null" disabled>—</option>
              @for (t of leave()?.types ?? []; track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
            </select></label>
          <div class="grid grid-cols-2 gap-2">
            <label class="grid gap-1 text-[13px]">{{ 'nx.lv.req.from' | translate }}<input type="date" class="field num h-9" name="tl-from" [(ngModel)]="f.startDate" (ngModelChange)="previewLeave()" /></label>
            <label class="grid gap-1 text-[13px]">{{ 'nx.lv.req.to' | translate }}<input type="date" class="field num h-9" name="tl-to" [(ngModel)]="f.endDate" (ngModelChange)="previewLeave()" /></label>
          </div>
          <label class="grid gap-1 text-[13px]">{{ 'nx.lv.req.reason' | translate }}<input class="field h-9" maxlength="500" name="tl-reason" [(ngModel)]="f.reason" /></label>
          @if (f.preview; as p) {
            <div class="rounded-lg bg-tile px-3 py-2 text-[13px]">
              {{ 'nx.lv.req.daysN' | translate: { n: days(p.days) } }}
              @if (p.balanceAfter !== null) { · {{ 'nx.tm.leave.after' | translate: { n: days(p.balanceAfter) } }} }
              @if (p.managerName) { · {{ 'nx.tm.sentTo' | translate: { name: p.managerName } }} }
              @for (w of p.warnings; track w) { <div class="text-neg">{{ ('nx.lv.w.' + w) | translate: { months: 6 } }}</div> }
            </div>
          }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="leaveForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !f.typeId || !f.startDate || !f.endDate" (click)="sendLeave()">{{ 'nx.tm.leave.send' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }
  `,
})
export class HrPointageComponent implements OnInit {
  private api = inject(HrTimeApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  section = signal<PointageSection>('week');
  loading = signal(true);
  busy = signal(false);
  /** No employee record is linked to this account. */
  missing = signal(false);
  me = signal<Me | null>(null);
  weekStart = signal(mondayOf(todayIso()));
  week = signal<Timesheet | null>(null);
  draft = signal<DayDraft[]>([]);
  private version = signal(0);
  dirty = signal(false);
  leave = signal<MyLeave | null>(null);
  payslips = signal<MyPayslip[]>([]);
  leaveForm = signal<LeaveForm | null>(null);

  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.tm.section.' + s) })));
  totals = computed(() => { this.version(); return totalsOf(this.draft()); });
  hasProblem = computed(() => { this.version(); return this.draft().some(d => !!problemOf(d)); });
  draftHasDays = computed(() => { this.version(); return entriesOf(this.draft()).length > 0; });

  ngOnInit(): void {
    this.api.me().subscribe({
      next: m => { this.me.set(m); this.loadWeek(this.weekStart()); this.loadLeave(); this.api.myPayslips().subscribe({ next: p => this.payslips.set(p), error: () => {} }); },
      error: e => { this.loading.set(false); if (e?.status === 404 || e?.statusCode === 404) this.missing.set(true); else this.fail(e); },
    });
  }

  setSection(s: PointageSection): void { if (SECTIONS.includes(s)) this.section.set(s); }

  // ── The week ──

  private loadWeek(monday: string): void {
    this.loading.set(true);
    this.api.myWeek(monday).subscribe({ next: w => { this.loading.set(false); this.show(w); }, error: e => { this.loading.set(false); this.fail(e); } });
  }

  private show(w: Timesheet): void {
    this.week.set(w);
    this.weekStart.set(w.weekStart);
    this.draft.set(draftOf(w));
    this.dirty.set(false);
    this.version.update(v => v + 1);
  }

  openWeek(date: string): void { if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) this.loadWeek(mondayOf(date)); }
  moveWeek(n: number): void { this.loadWeek(addDays(this.weekStart(), 7 * n)); }
  touch(): void { this.dirty.set(true); this.version.update(v => v + 1); }
  editable(d: DayDraft): boolean { return !!this.week()?.editable && !d.info?.locked; }

  save(then?: () => void): void {
    const w = this.week();
    if (!w) return;
    this.busy.set(true);
    this.api.saveMyWeek(w.weekStart, entriesOf(this.draft())).subscribe({
      next: s => { this.busy.set(false); this.show(s); if (then) then(); else this.toast.show(this.i18n.t('nx.tm.saved'), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  async submit(): Promise<void> {
    const w = this.week();
    if (!w) return;
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.tm.submitTitle'), message: this.i18n.t('nx.tm.submitText', { name: this.me()?.managerName || this.i18n.t('nx.tm.hr') }) });
    if (!ok) return;
    const send = () => {
      this.busy.set(true);
      this.api.submitMyWeek(w.weekStart).subscribe({
        next: s => { this.busy.set(false); this.show(s); this.toast.show(this.i18n.t('nx.tm.submitted'), { type: 'success' }); },
        error: e => { this.busy.set(false); this.fail(e); },
      });
    };
    if (this.dirty() || !w.id) this.save(send); else send();
  }

  // ── Leave ──

  private loadLeave(): void { this.api.myLeave().subscribe({ next: l => this.leave.set(l), error: () => {} }); }

  openLeave(): void {
    const first = this.leave()?.types.find(t => t.code === 'CP') ?? this.leave()?.types[0];
    this.leaveForm.set({ typeId: first?.id ?? null, startDate: '', endDate: '', reason: '', preview: null });
  }

  previewLeave(): void {
    const f = this.leaveForm();
    if (!f?.typeId || !f.startDate || !f.endDate || f.endDate < f.startDate) return;
    this.api.previewMyLeave({ typeId: f.typeId, startDate: f.startDate, endDate: f.endDate }).subscribe({
      next: p => this.leaveForm.update(x => x && { ...x, preview: p }), error: () => {},
    });
  }

  sendLeave(): void {
    const f = this.leaveForm();
    if (!f?.typeId) return;
    this.busy.set(true);
    this.api.requestLeave({ typeId: f.typeId, startDate: f.startDate, endDate: f.endDate, reason: f.reason.trim() || null }).subscribe({
      next: () => { this.busy.set(false); this.leaveForm.set(null); this.loadLeave(); this.toast.show(this.i18n.t('nx.tm.leave.sent'), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  async cancelLeave(r: LeaveRequest): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('nx.lv.req.cancel'), message: this.i18n.t('nx.tm.leave.cancelText') }))) return;
    this.busy.set(true);
    this.api.cancelMyLeave(r.id).subscribe({ next: () => { this.busy.set(false); this.loadLeave(); }, error: e => { this.busy.set(false); this.fail(e); } });
  }

  // ── Payslips ──

  pdf(p: MyPayslip): void {
    this.busy.set(true);
    this.api.myPayslipPdf(p.payslipId).subscribe({
      next: b => { this.busy.set(false); saveBlob(b, `bulletin-${p.period}.pdf`); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Formatting ──

  date(d: string | null | undefined): string { return d ? shortDate(d) : '—'; }
  plus(d: string, n: number): string { return addDays(d, n); }
  days(n: number | null | undefined): string { return formatDays(n ?? 0, this.i18n.currentLang()); }
  hours(v: number | null | undefined): string { return hoursText(v, this.i18n.currentLang()); }
  overtime(d: DayDraft): boolean { return (Number(d.ot25) || 0) + (Number(d.ot50) || 0) + (Number(d.ot100) || 0) > 0; }
  problem(d: DayDraft): string | null { this.version(); return problemOf(d); }
  notCounted(d: DayDraft): number { this.version(); return notCountedOf(d); }
  dayName(i: number): string { return this.i18n.t('nx.lv.day.' + WEEK[i]); }
  money(v: number | null | undefined): string {
    return new Intl.NumberFormat(this.i18n.currentLang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0);
  }
  monthName(period: string): string {
    const lang = this.i18n.currentLang();
    const s = new Date(period + '-15T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'time.week.open': () => { this.setSection('week'); this.loadWeek(mondayOf(todayIso())); },
    'time.week.submit': () => { this.setSection('week'); if (this.week()?.editable && !this.hasProblem()) void this.submit(); },
    'time.leave.new': () => { this.setSection('leave'); this.openLeave(); },
    'time.payslips.open': () => this.setSection('payslips'),
  }));
}
