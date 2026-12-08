import { Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { DisbursementQuery } from '../services/domains/mission.service';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { integer, moneyParts } from '../kit/money';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { MissionListComponent } from './missions/mission-list.component';
import { MissionCostsComponent } from './missions/mission-costs.component';

type Tab = 'missions' | 'costs';
const TABS: Tab[] = ['missions', 'costs'];

/**
 * Missions: the work done for each client (with its deliverables), and the costs paid on the
 * client's behalf (débours) that are billed back at cost. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-missions',
  imports: [TranslatePipe, PageComponent, SegmentedComponent, MissionListComponent, MissionCostsComponent],
  template: `
    <app-page [label]="'missions.title' | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="hero().loading"
      [action]="heroAction() ? (heroAction() | translate) : ''" (act)="act()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'missions.subtitle' | translate }}</p>

      <div class="hscroll">
        <app-segmented class="min-w-[300px] min-[768px]:max-w-[420px]" [options]="segments()" [value]="tab()" (valueChange)="pickTab($event)" />
      </div>

      <div class="mt-2">
        @switch (tab()) {
          @case ('missions') { <app-mission-list [openMissionId]="missionId()" (openCosts)="openCosts($event)" /> }
          @case ('costs') { <app-mission-costs [initialFilter]="costFilter()" /> }
        }
      </div>
    </app-page>
  `,
})
export class MissionsComponent implements OnInit {
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'missions', label: 'missions.tab.missions', icon: 'work' },
    { key: 'costs', label: 'missions.tab.costs', icon: 'receipt' },
  ];

  tab = signal<Tab>('missions');
  costFilter = signal<DisbursementQuery | null>(null);
  /** ?mission=<id>: the mission to open (the deal page links here). */
  missionId = signal<string | null>(null);

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('missions.title'));
    const t = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    if (t && TABS.includes(t)) this.tab.set(t);
    this.missionId.set(this.route.snapshot.queryParamMap.get('mission'));
  }

  setTab(t: Tab): void {
    this.costFilter.set(null);
    this.tab.set(t);
    this.router.navigate([], { queryParams: { tab: t === 'missions' ? null : t }, replaceUrl: true });
  }

  /** From a mission's panel: the Costs tab, filtered to that mission. */
  openCosts(filter: DisbursementQuery): void {
    this.setTab('costs');
    this.costFilter.set(filter);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private list = viewChild(MissionListComponent);
  private costs = viewChild(MissionCostsComponent);

  segments = computed<SegOption[]>(() => this.tabs.map(t => ({ value: t.key, label: this.i18n.t(t.label) })));
  /** Hero: the missions on screen (and how many are overdue), or what is still to bill on the Costs tab. */
  hero = computed(() => {
    if (this.tab() === 'costs') {
      const costs = this.costs();
      const p = moneyParts(costs?.unbilledTotal());
      return { figure: p.figure, trailing: `${p.trailing} · ${this.i18n.t('missions.toBill')}`, loading: !costs?.loaded() };
    }
    const list = this.list();
    const missions = list?.missions() ?? [];
    const overdue = missions.filter(m => m.overdue).length;
    return { figure: integer(missions.length), trailing: overdue ? ' · ' + this.i18n.t('nx.aum.m.overdueN', { n: overdue }) : '', loading: !list?.loaded() };
  });
  /** The primary action of the tab on screen, for who may write: "New mission" or "Add a cost". */
  heroAction = computed(() => (this.state.hasAuthority('PARTNERS_WRITE') ? (this.tab() === 'costs' ? 'missions.cost.add' : 'missions.new') : ''));

  act(): void {
    if (this.tab() === 'costs') this.costs()?.openForm(); else this.list()?.openForm();
  }
  pickTab(value: string): void {
    if (TABS.includes(value as Tab) && value !== this.tab()) this.setTab(value as Tab);
  }

  // Voice commands of this page (voice/commands/missions.commands.ts) switch tabs through this; each tab provides its own actions.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'missions.tab': tab => this.pickTab(String(tab)),
  }));
}
