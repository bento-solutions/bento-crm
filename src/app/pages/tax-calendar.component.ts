import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { TaxDeadlinesComponent } from './tax/tax-deadlines.component';
import { TaxProfilesComponent } from './tax/tax-profiles.component';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { IconComponent } from '../kit/icon.component';
import { integer } from '../kit/money';

type Tab = 'deadlines' | 'profiles';
const TABS: Tab[] = ['deadlines', 'profiles'];

/**
 * Tax calendar: the Moroccan filing deadlines (TVA, IS, IR, CNSS) of the company and of each
 * client, generated from their tax profiles, with what was filed and paid.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-tax-calendar',
  imports: [TranslatePipe, PageComponent, SegmentedComponent, IconComponent, TaxDeadlinesComponent, TaxProfilesComponent],
  template: `
    <app-page [label]="'tax.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="hero().loading"
      [action]="heroAction()" (act)="heroAct()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'tax.subtitle' | translate }}</p>
      <app-segmented class="min-[768px]:max-w-[420px]" [options]="segments()" [value]="tab()" (valueChange)="pickTab($event)" />

      <p class="mt-2 flex items-start gap-1.5 text-[12px] text-secondary"><app-icon class="flex-none" name="info" [size]="16" /><span>{{ 'tax.disclaimer' | translate }}</span></p>

      <div class="mt-2 grid gap-2">
        @switch (tab()) {
          @case ('deadlines') { <app-tax-deadlines (setup)="setTab('profiles')" /> }
          @case ('profiles') { <app-tax-profiles /> }
        }
      </div>
    </app-page>
  `,
})
export class TaxCalendarComponent implements OnInit {
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'deadlines', label: 'tax.tab.deadlines', icon: 'event' },
    { key: 'profiles', label: 'tax.tab.profiles', icon: 'tune' },
  ];

  tab = signal<Tab>('deadlines');

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('tax.title'));
  }

  constructor() {
    // bento-crm read ?tab= once on init; here it is followed while the page is open, so voice commands can switch tabs.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const q = params.get('tab') as Tab | null;
      const t = q && TABS.includes(q) ? q : 'deadlines';
      if (t !== this.tab()) this.tab.set(t);
    });
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    this.router.navigate([], { queryParams: { tab: t === 'deadlines' ? null : t }, replaceUrl: true });
  }

  // ── New front end: presentation helpers (not in bento-crm); each tab provides its own voice actions ──
  private deadlinesTab = viewChild(TaxDeadlinesComponent);
  private profilesTab = viewChild(TaxProfilesComponent);

  segments = computed<SegOption[]>(() => this.tabs.map(t => ({ value: t.key, label: this.i18n.t(t.label) })));

  /** Deadlines: how many are listed (and how many are late); Profiles: how many profiles exist. */
  hero = computed<{ figure: string; trailing: string; loading: boolean }>(() => {
    if (this.tab() === 'profiles') {
      const tab = this.profilesTab();
      return { figure: integer(tab?.profiles().length ?? 0), trailing: ' ' + this.i18n.t('nx.tat.tax.hero.profiles'), loading: !(tab?.loaded() ?? false) };
    }
    const tab = this.deadlinesTab();
    const late = tab?.overdueCount() ?? 0;
    const count = tab?.deadlines().length ?? 0;
    return {
      figure: integer(count),
      trailing: ' ' + this.i18n.t('nx.tat.tax.hero.deadlines') + (late > 0 ? ' · ' + this.i18n.t('tax.overdueCount', { n: late }) : ''),
      loading: !!tab?.loading() && !count,
    };
  });

  /** The Profiles tab's own "add client" button, when the user may use it. */
  heroAction = computed(() => (this.tab() === 'profiles' && this.profilesTab()?.canWrite() ? this.i18n.t('tax.profile.addClient') : ''));

  heroAct(): void {
    if (this.tab() === 'profiles') this.profilesTab()?.openForm(null, false);
  }

  pickTab(value: string): void {
    if (TABS.includes(value as Tab) && value !== this.tab()) this.setTab(value as Tab);
  }
}
