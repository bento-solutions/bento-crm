import { Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { PageComponent } from '../kit/page.component';
import { SegOption } from '../kit/segmented.component';
import { moneyParts } from '../kit/money';
import { PayrollEmployeesComponent } from './payroll/payroll-employees.component';
import { LedgerPayrollComponent } from './ledger/ledger-payroll.component';
import { PayrollCalcComponent } from './payroll/payroll-calc.component';
import { HrHierarchiesComponent } from './payroll/hr-hierarchies.component';
import { HrLeaveComponent } from './payroll/hr-leave.component';
import { HrPointageComponent } from './payroll/hr-pointage.component';
import { HrValidationComponent } from './payroll/hr-validation.component';
import { PayrollDeclarationsComponent } from './payroll/payroll-declarations.component';
import { HrRecruitmentComponent } from './payroll/hr-recruitment.component';
import { HrComplianceComponent } from './payroll/hr-compliance.component';
import { PayrollApi, PayrollMode } from '../services/domains/payroll.service';
import { ToastService } from '../services/toast.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { errorDetail } from './ledger/ledger-labels';
import { modeNotice, periodFor } from './payroll/payroll-period';

type Tab = 'employees' | 'runs' | 'hierarchies' | 'hr' | 'pointage' | 'validation' | 'declarations' | 'recruitment' | 'compliance';
const TABS: Tab[] = ['employees', 'runs', 'hierarchies', 'hr', 'pointage', 'validation', 'declarations', 'recruitment', 'compliance'];
/** The rights that open each tab (step 4a): HR people see employees, hierarchies and HR; payroll people the runs. */
const TAB_RIGHTS: Record<Tab, string[]> = { employees: ['HR_READ', 'PAYROLL_READ'], runs: ['PAYROLL_READ'], hierarchies: ['HR_READ'], hr: ['HR_READ'],
  // Step 4: each employee's own Pointage; Validation for whoever Hierarchies makes a manager (the screen says so otherwise).
  pointage: ['SELF_SERVICE'], validation: ['TEAM_MANAGER'],
  // Step 5: the CNSS, IR and DTS declarations, for HR and accounting (payroll rights).
  declarations: ['PAYROLL_READ'],
  // Step 6: openings and candidates, for HR and for whoever follows an opening as hiring manager (their openings only).
  recruitment: ['HR_READ', 'HIRING_MANAGER'],
  // Step 7: the month checked against labour law (SMIG, overtime, leave, payslip mentions), for HR and payroll.
  compliance: ['HR_READ', 'PAYROLL_READ'] };

/**
 * Payroll (new front end): the employees, and the month's payroll totals that post the payroll
 * entry (the same runs as General Ledger → Payroll). Each tab needs its own right (TAB_RIGHTS); a tab the user can't
 * open falls back to the first one they can.
 */
@Component({
  selector: 'app-payroll',
  imports: [TranslatePipe, PageComponent, PayrollEmployeesComponent, LedgerPayrollComponent, PayrollCalcComponent, HrHierarchiesComponent, HrLeaveComponent, HrPointageComponent, HrValidationComponent, PayrollDeclarationsComponent, HrRecruitmentComponent, HrComplianceComponent],
  template: `
    <app-page [label]="heroLabel()" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="hero().loading">
      <p class="mb-2 text-[13px] text-secondary">{{ (tab() === 'pointage' ? 'nx.tm.subtitle' : tab() === 'validation' ? 'nx.va.subtitle' : tab() === 'declarations' ? 'nx.dc.subtitle' : tab() === 'recruitment' ? 'nx.rc.subtitle' : tab() === 'compliance' ? 'nx.cmp.subtitle' : 'nx.pr.subtitle') | translate }}</p>
      <!-- The top bar pills open each tab (?tab=), as bento-crm's module bar does; the page keeps no tab bar of its own. -->
      <div class="mt-2 grid gap-2">
        @switch (tab()) {
          @case ('employees') { <app-payroll-employees /> }
          @case ('hierarchies') { <app-hr-hierarchies /> }
          @case ('hr') { <app-hr-leave /> }
          @case ('pointage') { <app-hr-pointage /> }
          @case ('validation') { <app-hr-validation /> }
          @case ('declarations') { <app-payroll-declarations /> }
          @case ('recruitment') { <app-hr-recruitment /> }
          @case ('compliance') { <app-hr-compliance /> }
          @case ('runs') {
            <!-- Per organization: type the provider's totals (as before) or let Bento calculate the payroll. -->
            @if (mode(); as m) {
              <section class="card flex flex-wrap items-center gap-3 px-5 py-3">
                <div class="me-auto min-w-0">
                  <div class="text-[14px] font-semibold">{{ ('nx.pe.mode.' + m) | translate }}</div>
                  <div class="text-[12px] text-secondary">{{ ('nx.pe.mode.' + m + '.hint') | translate }}</div>
                </div>
                @if (canWrite()) {
                  <button type="button" class="btn btn-white btn-sm" [disabled]="modeBusy()" (click)="switchMode(m === 'MANUAL' ? 'CALCULATED' : 'MANUAL')">
                    {{ (m === 'MANUAL' ? 'nx.pe.mode.toCalculated' : 'nx.pe.mode.toManual') | translate }}</button>
                }
              </section>
              @if (m === 'CALCULATED') { <app-payroll-calc /> } @else { <app-ledger-payroll /> }
            }
          }
        }
      </div>
    </app-page>
  `,
})
export class PayrollComponent implements OnInit {
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  tab = signal<Tab>('employees');
  private employeesTab = viewChild(PayrollEmployeesComponent);
  private runsTab = viewChild(LedgerPayrollComponent);
  private calcTab = viewChild(PayrollCalcComponent);
  private hierarchiesTab = viewChild(HrHierarchiesComponent);
  private leaveTab = viewChild(HrLeaveComponent);
  private pointageTab = viewChild(HrPointageComponent);
  private validationTab = viewChild(HrValidationComponent);
  private declarationsTab = viewChild(PayrollDeclarationsComponent);
  private recruitmentTab = viewChild(HrRecruitmentComponent);
  private complianceTab = viewChild(HrComplianceComponent);
  private api = inject(PayrollApi);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  /** MANUAL (totals typed from a provider) or CALCULATED (Bento calculates); null while loading. */
  mode = signal<PayrollMode | null>(null);
  modeBusy = signal(false);

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(p => {
      const q = p.get('tab') as Tab | null;
      const open = this.openTabs();
      this.tab.set(q && open.includes(q) ? q : (open[0] ?? 'employees'));
      // From a payroll journal entry (?payrollRun=): open that month's breakdown.
      const run = p.get('payrollRun');
      if (run) this.openFromEntry(run);
    });
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('nx.pr.title'));
    if (!this.state.hasAuthority('PAYROLL_READ')) return;
    this.api.settings().subscribe({ next: s => this.mode.set(s?.mode ?? 'MANUAL'), error: () => this.mode.set('MANUAL') });
  }

  canWrite(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  /** The tabs this user's rights open, in order. */
  openTabs(): Tab[] { return TABS.filter(t => TAB_RIGHTS[t].some(a => this.state.hasAuthority(a))); }

  /** The calculated month posted as this payroll run, its breakdown open; a typed run just shows the runs. */
  private openFromEntry(payrollRunId: string): void {
    this.api.calcByPayrollRun(payrollRunId).subscribe({
      next: calc => {
        this.router.navigate([], { queryParams: { tab: 'runs', payrollRun: null }, queryParamsHandling: 'merge', replaceUrl: true });
        if (calc) this.whenCalc(t => t.openBreakdown(calc.id));
      },
      error: () => this.router.navigate([], { queryParams: { tab: 'runs', payrollRun: null }, queryParamsHandling: 'merge', replaceUrl: true }),
    });
  }

  /** Runs fn on the calculated-month tab once it is on screen (the mode loads first). */
  private whenCalc(fn: (t: PayrollCalcComponent) => void, tries = 20): void {
    const t = this.calcTab();
    if (t) { fn(t); return; }
    if (tries > 0) setTimeout(() => this.whenCalc(fn, tries - 1), 150);
  }

  async switchMode(mode: PayrollMode): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.pe.mode.confirm.' + mode), message: this.i18n.t('nx.pe.mode.confirmText') });
    if (!ok) return;
    this.modeBusy.set(true);
    this.api.saveSettings(mode).subscribe({
      next: s => { this.modeBusy.set(false); this.mode.set(s.mode); },
      error: e => { this.modeBusy.set(false); this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); },
    });
  }

  segments = computed<SegOption[]>(() => this.openTabs().map(t => ({ value: t, label: this.i18n.t('nx.pr.tab.' + t) })));

  heroLabel = computed(() => this.tab() === 'pointage' ? this.i18n.t('nx.tm.hero') : this.tab() === 'validation' ? this.i18n.t('nx.va.hero') : this.tab() === 'declarations' ? this.i18n.t('nx.dc.hero', { year: this.declarationsTab()?.year() ?? new Date().getFullYear() }) : this.tab() === 'recruitment' ? this.i18n.t('nx.rc.hero') : this.tab() === 'compliance' ? this.i18n.t('nx.cmp.hero') : this.i18n.t(this.tab() !== 'runs' ? 'nx.pr.hero.monthly' : 'nx.pr.hero.year',
    { year: (this.mode() === 'CALCULATED' ? this.calcTab()?.year() : this.runsTab()?.year()) ?? new Date().getFullYear() }));

  /** Employees: the monthly gross of those still employed. Runs: the gross salaries of the year shown. */
  hero = computed(() => {
    if (this.tab() === 'employees') {
      const t = this.employeesTab();
      return { ...moneyParts(t?.stats().gross ?? 0), loading: t?.loading() ?? true };
    }
    if (this.tab() === 'hr') {
      const t = this.leaveTab();
      const gross = (t?.employees() ?? []).filter(e => e.active).reduce((s, e) => s + (Number(e.monthlyGross) || 0), 0);
      return { ...moneyParts(gross), loading: t?.loading() ?? true };
    }
    if (this.tab() === 'hierarchies') {
      const t = this.hierarchiesTab();
      const gross = (t?.employees() ?? []).filter(e => e.active).reduce((s, e) => s + (Number(e.monthlyGross) || 0), 0);
      return { ...moneyParts(gross), loading: t?.loading() ?? true };
    }
    // Step 4: an employee's own week, or the weeks a manager has to validate; never the company's payroll.
    if (this.tab() === 'pointage') {
      const t = this.pointageTab();
      return { figure: t?.hours(t.week()?.hours) ?? '—', trailing: ' h', loading: t?.loading() ?? true };
    }
    if (this.tab() === 'validation') {
      const t = this.validationTab();
      return { figure: '' + (t?.toValidate() ?? 0), trailing: '', loading: t?.loading() ?? true };
    }
    // Step 5: what is withheld and contributed in the validated months of the year (CNSS contributions and IR).
    if (this.tab() === 'declarations') {
      const t = this.declarationsTab();
      const total = (t?.overview()?.months ?? []).reduce((s, m) => s + (Number(m.cnss.amount) || 0) + (Number(m.ir.amount) || 0), 0);
      return { ...moneyParts(total), loading: t?.loading() ?? true };
    }
    // Step 6: the candidates still in the pipeline (received to offer), on the openings the reader sees.
    if (this.tab() === 'recruitment') {
      const t = this.recruitmentTab();
      return { figure: '' + (t?.overview()?.activeCandidates ?? 0), trailing: '', loading: t?.loading() ?? true };
    }
    // Step 7: what is against the law in the month shown.
    if (this.tab() === 'compliance') {
      const t = this.complianceTab();
      return { figure: '' + (t?.report()?.errors ?? 0), trailing: '', loading: t?.loading() ?? true };
    }
    return { ...moneyParts((this.mode() === 'CALCULATED' ? this.calcTab()?.totals().gross : this.runsTab()?.totals().gross) ?? 0), loading: false };
  });

  pickTab(value: string): void {
    if (!this.openTabs().includes(value as Tab) || value === this.tab()) return;
    this.tab.set(value as Tab);
    this.router.navigate([], { queryParams: { tab: value === 'employees' ? null : value }, replaceUrl: true });
  }

  /**
   * The tab a voice command acts on, once the mode is known and the tab is on screen. A command of the other payroll
   * mode is answered with the reason (shown in the voice bar) instead of doing nothing.
   */
  private async voiceTab<T>(needs: PayrollMode, tab: () => T | undefined): Promise<T> {
    for (let waited = 0; waited < 4000; waited += 50) {
      const notice = modeNotice(needs, this.mode());
      if (notice) throw new VoiceError(notice);
      const t = this.mode() ? tab() : undefined;
      if (t) return t;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new VoiceError('nx.voice.failed');
  }
  private typedTab(): Promise<LedgerPayrollComponent> { return this.voiceTab('MANUAL', () => this.runsTab()); }
  private calculatedTab(): Promise<PayrollCalcComponent> { return this.voiceTab('CALCULATED', () => this.calcTab()); }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'payroll.run.new': async () => { const t = await this.typedTab(); if (t.canWrite()) t.openForm(); },
    /** month: 1–12, or none for this month. A month more than 6 months back means next year's. */
    'payroll.run.compute': async (month: unknown) => {
      const period = periodFor(Number(month) || 0, new Date());
      // Both modes compute a month: whichever tab the mode shows.
      for (let waited = 0; !this.mode() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      (this.mode() === 'CALCULATED' ? await this.calculatedTab() : await this.typedTab()).computeFor(period);
    },
    'payroll.settings.open': async () => (await this.calculatedTab()).openSettings('parameters'),
    'payroll.elements.open': async () => (await this.calculatedTab()).openSettings('elements'),
    'payroll.simulation.open': async () => (await this.calculatedTab()).openSimulation(),
    'payroll.breakdown.open': async () => (await this.calculatedTab()).openBreakdown(),
    'payroll.run.export': async () => (await this.calculatedTab()).exportXlsx(),
    'payroll.variables.new': async () => { const t = await this.calculatedTab(); if (t.canWrite()) t.openVariables(); },
  }));
}
