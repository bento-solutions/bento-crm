import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { EmployeeAccount, HrTimeApi, MonthRow, TimeMonth } from '../../services/domains/hr-time.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { monthOf, shiftMonth } from './leave-core';
import { hoursText } from './time-core';

interface LinkForm { account: EmployeeAccount; userId: string | null }
interface InviteForm { account: EmployeeAccount; email: string; language: string }

/**
 * HR management, HR step 4. Time: the month's validated weeks and overtime per employee; confirming locks the month and
 * gives payroll the validated overtime (payroll can't be validated before). Accounts: who signs in to Bento as which
 * employee; HR invites them by email (they get the Employee job role: Pointage only) or links an existing user.
 */
@Component({
  selector: 'app-hr-time-month',
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent],
  template: `
    @if (view() === 'time') {
      <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
        <div class="flex items-center gap-1">
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(-1)" [attr.aria-label]="'nx.lv.cal.prev' | translate"><app-icon name="chevron_left" [size]="18" /></button>
          <input type="month" class="field num h-9 w-40" name="tmm-month" [ngModel]="period()" (ngModelChange)="setPeriod($event)" [attr.aria-label]="'nx.lv.cal.month' | translate" />
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(1)" [attr.aria-label]="'nx.lv.cal.next' | translate"><app-icon name="chevron_right" [size]="18" /></button>
        </div>
        @if (month(); as m) {
          @if (m.confirmed) {
            <span class="chip chip-pos"><app-icon name="lock" [size]="14" />{{ 'nx.ht.confirmedBy' | translate: { name: m.confirmedByName || '—', date: date(m.confirmedAt) } }}</span>
            @if (canWrite() && !m.payrollValidated) { <button type="button" class="btn btn-white ms-auto" [disabled]="busy()" (click)="reopen()">{{ 'nx.ht.reopen' | translate }}</button> }
            @if (m.payrollValidated) { <span class="ms-auto text-[12px] text-secondary">{{ 'nx.ht.payrollValidated' | translate }}</span> }
          } @else {
            <span class="chip chip-axis">{{ 'nx.ht.open' | translate }}</span>
            @if (canWrite()) { <button type="button" class="btn btn-black ms-auto" [disabled]="busy() || submitted() > 0" (click)="confirmMonth()"><app-icon name="task_alt" [size]="18" />{{ 'nx.ht.confirm' | translate }}</button> }
          }
        }
      </div>
      @if (month(); as m) {
        @if (submitted() > 0 && !m.confirmed) { <p class="px-2 pb-2 text-[13px] text-neg">{{ 'nx.ht.waiting' | translate: { n: submitted() } }}</p> }
        @if (!m.rows.length) {
          <app-empty-state icon="schedule" [title]="'nx.ht.emptyTitle' | translate" [text]="'nx.ht.emptyText' | translate" />
        } @else {
          <div class="hscroll">
            <table class="ptable">
              <thead><tr>
                <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.lv.col.manager' | translate }}</th>
                <th class="text-end">{{ 'nx.ht.col.validated' | translate }}</th><th class="text-end">{{ 'nx.ht.col.submitted' | translate }}</th>
                <th class="text-end">{{ 'nx.ht.col.open' | translate }}</th>
                <th class="text-end">+25 %</th><th class="text-end">+50 %</th><th class="text-end">+100 %</th>
                <th class="text-end">{{ 'nx.ht.col.pending' | translate }}</th><th class="text-end">{{ 'nx.ht.col.year' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (r of m.rows; track r.employeeId) {
                  <tr>
                    <td class="font-medium">{{ r.name }}</td>
                    <td class="text-[13px]">{{ r.managerName || '—' }}</td>
                    <td class="t-num">{{ r.weeksValidated }}</td>
                    <td class="t-num" [class.text-neg]="r.weeksSubmitted > 0">{{ r.weeksSubmitted }}</td>
                    <td class="t-num t-muted">{{ r.weeksOpen + r.weeksMissing }}</td>
                    <td class="t-num">{{ hours(r.overtime25) }}</td><td class="t-num">{{ hours(r.overtime50) }}</td><td class="t-num">{{ hours(r.overtime100) }}</td>
                    <td class="t-num t-muted">{{ hours(r.pendingOvertime) }}</td>
                    <td class="t-num" [class.text-neg]="r.overLimit">{{ hours(r.yearOvertime) }}@if (r.overLimit) { <app-icon name="warning" [size]="14" /> }</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.ht.hint' | translate }}
          @if (m.annualLimit === null || m.annualLimit === undefined) { {{ 'nx.ht.noLimit' | translate }} } @else { {{ 'nx.ht.limit' | translate: { h: hours(m.annualLimit) } }} }</p>
      }
    } @else {
      @if (!accounts().length) {
        @if (!loading()) { <app-empty-state icon="person_add" [title]="'nx.ha.emptyTitle' | translate" [text]="''" /> }
      } @else {
        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'nx.pr.col.name' | translate }}</th><th>{{ 'nx.ha.col.status' | translate }}</th><th>{{ 'nx.ha.col.user' | translate }}</th>
              <th>{{ 'nx.ha.col.jobRole' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (a of accounts(); track a.employeeId) {
                <tr>
                  <td class="font-medium">{{ a.name }}@if (a.email) { <div class="text-[12px] font-normal text-secondary">{{ a.email }}</div> }</td>
                  <td><span class="chip" [class.chip-pos]="a.status === 'ACTIVE'" [class.chip-axis]="a.status === 'INVITED'" [class.chip-neutral]="a.status === 'NONE'">{{ ('nx.ha.status.' + a.status) | translate }}</span></td>
                  <td class="text-[13px]">
                    @if (a.status === 'ACTIVE') { {{ a.userName }} <span class="text-secondary">{{ a.userEmail }}</span> }
                    @if (a.status === 'INVITED') { <span class="text-secondary">{{ a.invitationEmail }}</span> }
                  </td>
                  <td class="text-[13px]">{{ jobLabel(a.jobRole) }}</td>
                  <td class="whitespace-nowrap text-end">
                    @if (canWrite()) {
                      @if (a.status !== 'ACTIVE') {
                        <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="openInvite(a)"><app-icon name="mail" [size]="16" />{{ (a.status === 'INVITED' ? 'nx.ha.reinvite' : 'nx.ha.invite') | translate }}</button>
                        <button type="button" class="btn btn-white btn-sm ms-1" [disabled]="busy()" (click)="openLink(a)">{{ 'nx.ha.link' | translate }}</button>
                      } @else {
                        <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="unlink(a)">{{ 'nx.ha.unlink' | translate }}</button>
                      }
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.ha.hint' | translate }}</p>
      }
    }

    @if (inviteForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.ha.inviteTitle' | translate: { name: f.account.name }" [width]="480" [closeLabel]="'nx.pr.cancel' | translate" (closed)="inviteForm.set(null)">
        <div class="grid gap-3 text-[13px]">
          <label class="grid gap-1">{{ 'nx.ha.email' | translate }}<input type="email" class="field h-9" name="ha-email" [(ngModel)]="f.email" /></label>
          <label class="grid gap-1">{{ 'nx.ha.language' | translate }}
            <select class="field h-9" name="ha-lang" [(ngModel)]="f.language"><option value="fr">Français</option><option value="en">English</option><option value="ar">العربية</option></select></label>
          <p class="text-[12px] text-secondary">{{ 'nx.ha.inviteHint' | translate }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="inviteForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !f.email.includes('@')" (click)="invite()">{{ 'nx.ha.send' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }

    @if (linkForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.ha.linkTitle' | translate: { name: f.account.name }" [width]="480" [closeLabel]="'nx.pr.cancel' | translate" (closed)="linkForm.set(null)">
        <div class="grid gap-3 text-[13px]">
          <label class="grid gap-1">{{ 'nx.ha.col.user' | translate }}
            <select class="field h-9" name="ha-user" [(ngModel)]="f.userId">
              <option [ngValue]="null" disabled>—</option>
              @for (u of freeUsers(); track u.id) { <option [ngValue]="u.id">{{ u.displayName }}@if (u.email) { · {{ u.email }} }</option> }
            </select></label>
          <p class="text-[12px] text-secondary">{{ 'nx.ha.linkHint' | translate }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="linkForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !f.userId" (click)="link()">{{ 'nx.ha.link' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }
  `,
})
export class HrTimeMonthComponent implements OnInit {
  view = input<'time' | 'accounts'>('time');

  private api = inject(HrTimeApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  loading = signal(true);
  busy = signal(false);
  period = signal(monthOf(new Date()));
  month = signal<TimeMonth | null>(null);
  accounts = signal<EmployeeAccount[]>([]);
  inviteForm = signal<InviteForm | null>(null);
  linkForm = signal<LinkForm | null>(null);

  submitted = computed(() => (this.month()?.rows ?? []).reduce((s, r: MonthRow) => s + r.weeksSubmitted, 0));
  /** Users not yet linked to an employee. */
  freeUsers = computed(() => {
    const taken = new Set(this.accounts().map(a => a.userId).filter(Boolean));
    return this.state.activeUsers().filter(u => !taken.has(u.id));
  });

  ngOnInit(): void {
    if (this.view() === 'time') this.load(); else this.loadAccounts();
  }

  canWrite(): boolean { return this.state.hasAuthority('HR_WRITE'); }

  // ── Time ──

  load(): void {
    this.loading.set(true);
    this.api.month(this.period()).subscribe({
      next: m => { this.loading.set(false); this.month.set(m); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setPeriod(p: string): void { if (/^\d{4}-\d{2}$/.test(p ?? '')) { this.period.set(p); this.load(); } }
  moveMonth(n: number): void { this.setPeriod(shiftMonth(this.period(), n)); }

  async confirmMonth(): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.ht.confirmTitle', { month: this.monthName(this.period()) }), message: this.i18n.t('nx.ht.confirmText') });
    if (!ok) return;
    this.busy.set(true);
    this.api.confirm(this.period()).subscribe({
      next: m => { this.busy.set(false); this.month.set(m); this.toast.show(this.i18n.t('nx.ht.confirmed'), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  async reopen(): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('nx.ht.reopen'), message: this.i18n.t('nx.ht.reopenText') }))) return;
    this.busy.set(true);
    this.api.reopen(this.period()).subscribe({
      next: m => { this.busy.set(false); this.month.set(m); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  // ── Accounts ──

  loadAccounts(): void {
    this.loading.set(true);
    this.api.accounts().subscribe({
      next: a => { this.loading.set(false); this.accounts.set(a); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  openInvite(a: EmployeeAccount): void {
    this.inviteForm.set({ account: a, email: a.invitationEmail || a.email || '', language: this.i18n.currentLang() || 'fr' });
  }

  invite(): void {
    const f = this.inviteForm();
    if (!f) return;
    this.busy.set(true);
    this.api.invite(f.account.employeeId, { email: f.email.trim(), language: f.language }).subscribe({
      next: () => { this.busy.set(false); this.inviteForm.set(null); this.loadAccounts(); this.toast.show(this.i18n.t('nx.ha.invited', { email: f.email.trim() }), { type: 'success' }); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  openLink(a: EmployeeAccount): void { this.linkForm.set({ account: a, userId: null }); }

  link(): void {
    const f = this.linkForm();
    if (!f?.userId) return;
    this.busy.set(true);
    this.api.link(f.account.employeeId, f.userId).subscribe({
      next: () => { this.busy.set(false); this.linkForm.set(null); this.loadAccounts(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  async unlink(a: EmployeeAccount): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('nx.ha.unlink'), message: this.i18n.t('nx.ha.unlinkText', { name: a.name }) }))) return;
    this.busy.set(true);
    this.api.link(a.employeeId, null).subscribe({
      next: () => { this.busy.set(false); this.loadAccounts(); },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  date(d: string | null | undefined): string { return d ? shortDate(d) : '—'; }
  monthName(period: string): string {
    const lang = this.i18n.currentLang();
    return new Date(period + '-15T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' });
  }
  /** A built-in job role comes as its code (translated), one an admin made as its name. */
  jobLabel(j: string | null): string { return !j ? '—' : /^[A-Z_]+$/.test(j) ? this.i18n.t('nx.acc.job.' + j) : j; }
  hours(v: number | null | undefined): string { return hoursText(v, this.i18n.currentLang()); }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }
}
