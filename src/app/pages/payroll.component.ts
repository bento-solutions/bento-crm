import { Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { PageComponent } from '../kit/page.component';
import { SegOption } from '../kit/segmented.component';
import { moneyParts } from '../kit/money';
import { PayrollEmployeesComponent } from './payroll/payroll-employees.component';
import { LedgerPayrollComponent } from './ledger/ledger-payroll.component';
import { periodFor } from './payroll/payroll-period';

type Tab = 'employees' | 'runs';
const TABS: Tab[] = ['employees', 'runs'];

/**
 * Payroll (new front end): the employees, and the month's payroll totals that post the payroll
 * entry (the same runs as General Ledger → Payroll). LEDGER_READ to see, LEDGER_WRITE to change.
 */
@Component({
  selector: 'app-payroll',
  imports: [TranslatePipe, PageComponent, PayrollEmployeesComponent, LedgerPayrollComponent],
  template: `
    <app-page [label]="heroLabel()" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="hero().loading">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.pr.subtitle' | translate }}</p>
      <!-- The top bar pills open each tab (?tab=), as bento-crm's module bar does; the page keeps no tab bar of its own. -->
      <div class="mt-2 grid gap-2">
        @switch (tab()) {
          @case ('employees') { <app-payroll-employees /> }
          @case ('runs') { <app-ledger-payroll /> }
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

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(p => {
      const q = p.get('tab') as Tab | null;
      this.tab.set(q && TABS.includes(q) ? q : 'employees');
    });
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('nx.pr.title'));
  }

  segments = computed<SegOption[]>(() => [
    { value: 'employees', label: this.i18n.t('nx.pr.tab.employees') },
    { value: 'runs', label: this.i18n.t('nx.pr.tab.runs') },
  ]);

  heroLabel = computed(() => this.i18n.t(this.tab() === 'employees' ? 'nx.pr.hero.monthly' : 'nx.pr.hero.year', { year: this.runsTab()?.year() ?? new Date().getFullYear() }));

  /** Employees: the monthly gross of those still employed. Runs: the gross salaries of the year shown. */
  hero = computed(() => {
    if (this.tab() === 'employees') {
      const t = this.employeesTab();
      return { ...moneyParts(t?.stats().gross ?? 0), loading: t?.loading() ?? true };
    }
    return { ...moneyParts(this.runsTab()?.totals().gross ?? 0), loading: false };
  });

  pickTab(value: string): void {
    if (!TABS.includes(value as Tab) || value === this.tab()) return;
    this.tab.set(value as Tab);
    this.router.navigate([], { queryParams: { tab: value === 'employees' ? null : value }, replaceUrl: true });
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'payroll.run.new': () => { const t = this.runsTab(); if (t?.canWrite()) t.openForm(); },
    /** month: 1–12, or none for this month. A month more than 6 months back means next year's. */
    'payroll.run.compute': (month: unknown) => this.runsTab()?.computeFor(periodFor(Number(month) || 0, new Date())),
  }));
}
