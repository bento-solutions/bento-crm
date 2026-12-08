import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { KpiCardComponent, KpiDelta } from '../kit/kpi-card.component';
import { DistBand, DistChartComponent, DistItem } from '../kit/dist-chart.component';
import { Step, StepChartComponent } from '../kit/step-chart.component';
import { GaugeComponent } from '../kit/gauge.component';
import { RibbonComponent } from '../kit/ribbon.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyComponent } from '../kit/pending.component';
import { AlertRowsComponent } from '../kit/alert-rows.component';
import { compact, integer, moneyParts, percent, ratio } from '../kit/money';
import { OverviewStore } from './overview/overview.store';
import { OverviewBoardComponent, TileKind } from './overview/board.component';
import { AssistantPanelComponent } from '../shell/assistant-panel.component';
import { TASK_ASSIGNEE_FILTER_KEY, TICKET_ASSIGNEE_FILTER_KEY } from '../shared/assignee-filter-keys';
import { VoiceRegistry } from '../voice/voice-registry.service';

interface Kpi { key: string; value: string; label: string; delta: KpiDelta | null }

/** Overview: the reference dashboard (screenshot 1), filled with real figures. */
@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageComponent, KpiCardComponent, DistChartComponent, StepChartComponent, GaugeComponent, RibbonComponent, IconComponent, EmptyComponent, AlertRowsComponent, RouterLink, TranslatePipe, OverviewBoardComponent, AssistantPanelComponent],
  template: `
    <app-page [label]="hero().label" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="busy()"
      [action]="finance() ? ('nx.overview.addScenario' | translate) : ''" (act)="addScenario()" [split]="view() === 'dashboard'">

      @switch (view()) {
        @case ('dashboard') {
          @if (store.failed()) {
            <div class="card mb-2 flex items-center justify-between gap-3 px-5 py-3 text-[13px]" role="alert">
              <span>{{ 'nx.overview.loadFailed' | translate }}</span>
              <button type="button" class="btn btn-white btn-sm" (click)="store.load(true)">{{ 'nx.common.retry' | translate }}</button>
            </div>
          }
          <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
            @for (k of kpis(); track k.key) {
              <app-kpi-card [value]="k.value" [label]="k.label" [delta]="k.delta" [loading]="busy()" />
            }
          </div>
          <section class="card mt-2 flex flex-1 flex-col px-6 pb-5 pt-5">
            <h2 class="card-title">{{ dist().title }}</h2>
            <p class="card-desc mt-1 max-w-[320px]">{{ dist().desc }}</p>
            <app-dist-chart class="mt-auto pt-2" [items]="dist().items" [bands]="bands()" [ariaLabel]="dist().title" />
          </section>
        }
        @case ('alerts') {
          <section class="card p-3">
            <div class="flex items-center justify-between gap-3 px-3 pb-2 pt-2">
              <h2 class="card-title">{{ 'nx.alerts.title' | translate }}</h2>
              <button type="button" class="btn btn-white btn-sm" (click)="state.markAllNotificationsRead()" [disabled]="!state.unreadNotificationsCount()">{{ 'nx.alerts.markAllRead' | translate }}</button>
            </div>
            <app-alert-rows [rows]="state.notifications()" />
          </section>
        }
        @case ('day') {
          <!-- bento-crm's Home header line and its work tiles (focus list, task and ticket queues, schedule). -->
          <p class="mb-3 text-[13px] text-secondary">
            @if (mine().tickets || mine().tasks) {
              @if (mine().tickets) {
                <a routerLink="/tickets" (click)="showMine(ticketsKey)" class="font-semibold text-black underline underline-offset-2" [attr.title]="'nx.msc.day.openTickets' | translate">{{ (mine().tickets === 1 ? 'nx.msc.day.ticket' : 'nx.msc.day.tickets') | translate: { n: mine().tickets } }}</a>
              }
              @if (mine().tickets && mine().tasks) { {{ 'nx.msc.day.and' | translate }} }
              @if (mine().tasks) {
                <a routerLink="/tasks" (click)="showMine(tasksKey)" class="font-semibold text-black underline underline-offset-2" [attr.title]="'nx.msc.day.openTasks' | translate">{{ (mine().tasks === 1 ? 'nx.msc.day.task' : 'nx.msc.day.tasks') | translate: { n: mine().tasks } }}</a>
              }
              {{ (mine().tickets + mine().tasks === 1 ? 'nx.msc.day.needs' : 'nx.msc.day.need') | translate }}
            } @else {
              {{ 'nx.msc.day.nothing' | translate }}
            }
          </p>
          <app-overview-board [kinds]="dayKinds" [heading]="'nx.msc.day.board' | translate" />
        }
        @case ('assistant') {
          <app-assistant-panel [open]="true" [inline]="true" />
        }
        @default {
          <app-empty />
        }
      }

      @if (view() === 'dashboard') {
        <ng-container aside>
          <div class="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
            <section class="card flex min-h-[236px] flex-col px-5 pb-4 pt-5">
              <p class="text-[12px] leading-snug text-black">{{ survey().question }}</p>
              <p class="num mt-2 text-[34px] font-medium leading-none">{{ survey().headline }}</p>
              <p class="mt-1.5 text-[13px] text-secondary">{{ survey().label }}</p>
              <app-step-chart class="mt-auto" [steps]="survey().steps" [ariaLabel]="survey().question" />
            </section>
            <section class="card-dark flex min-h-[236px] flex-col px-5 pb-4 pt-5">
              <p class="text-[12px] leading-snug text-white">{{ 'nx.overview.gauge.question' | translate }}</p>
              <p class="num mt-2 text-[34px] font-medium leading-none">{{ gauge().headline }}</p>
              <p class="mt-1.5 text-[13px] text-faint">{{ 'nx.overview.gauge.label' | translate }}</p>
              <app-gauge class="mt-auto px-1" [value]="store.winRate()" [ariaLabel]="'nx.overview.gauge.label' | translate" />
              <ul class="m-0 mt-2 flex list-none flex-wrap justify-between gap-x-2 gap-y-1 p-0 text-[11px] text-white">
                @for (l of gauge().legend; track l.label) {
                  <li class="flex items-center gap-1.5"><span class="size-[7px] rounded-full" [class]="l.dot"></span>{{ l.label }}</li>
                }
              </ul>
            </section>
          </div>
          <section class="card flex min-h-[300px] flex-1 flex-col px-6 pb-5 pt-5">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="card-title">{{ trend().title }}</h2>
                <p class="num mt-1 text-[34px] font-medium leading-tight">{{ trend().value }}@if (trend().unit) {<span class="text-muted"> {{ trend().unit }}</span>}</p>
                <p class="card-desc mt-1">{{ trend().desc }}</p>
              </div>
              <a class="grid size-9 flex-none place-items-center rounded-full border border-secondary text-black" [routerLink]="trend().link" [attr.aria-label]="trend().title">
                <app-icon name="north_east" [size]="18" class="rtl:-scale-x-100" />
              </a>
            </div>
            <app-ribbon class="mt-auto" [series]="trend().series" [tag]="trend().tag" [ariaLabel]="trend().title" />
          </section>
        </ng-container>
      }
      @if (view() === 'dashboard') {
        <!-- bento-crm's Home tiles that the reference layout has no place for: KPI tiles, pipeline, late payers, donuts. -->
        <app-overview-board below class="mt-6" [kinds]="figureKinds" [heading]="'nx.msc.board.title' | translate" />
      }
    </app-page>
  `,
})
export class DashboardComponent {
  protected store = inject(OverviewStore);
  protected state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  protected view = toSignal(this.route.queryParamMap.pipe(map(q => {
    const t = q.get('tab');
    return t === 'day' || t === 'assistant' || t === 'alerts' ? t : 'dashboard';
  })), { initialValue: 'dashboard' });

  protected finance = this.store.financeFeed;
  protected busy = computed(() => !this.store.loaded());

  constructor() {
    // The feed depends on the user's authorities, which arrive with /auth/me.
    effect(() => {
      if (this.state.currentUserStatus() !== 'pending') {
        this.store.load();
        if (!this.finance()) this.state.loadDeals();
        this.state.loadNotifications();
      }
    });
  }

  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  private currency = computed(() => this.state.globalCurrency());

  private openDeals = computed(() => this.state.deals().filter(d => d.stage !== 'Closed Won' && d.stage !== 'Closed Lost'));

  protected hero = computed(() => {
    if (this.view() === 'day') {
      const n = this.mine().tickets + this.mine().tasks;
      return { label: this.today(), figure: integer(n), trailing: ' ' + this.t(n === 1 ? 'nx.msc.day.heroOne' : 'nx.msc.day.heroMany') };
    }
    if (this.view() === 'assistant') return { label: this.t('nx.pill.assistant'), figure: this.t('assistant.title'), trailing: '' };
    if (this.finance()) return { label: this.t('nx.overview.projectedCash'), ...moneyParts(this.store.projectedCash(), this.currency()) };
    const total = this.openDeals().reduce((s, d) => s + (d.amount || 0), 0);
    return { label: this.t('nx.overview.pipeline'), ...moneyParts(total, this.currency()) };
  });

  protected kpis = computed<Kpi[]>(() => {
    const s = this.store;
    if (this.finance()) {
      const run = s.runwayDays();
      const cr = s.cashRatio();
      return [
        { key: 'runway', value: run === null ? '—' : Number.isFinite(run) ? integer(run) : '∞', label: this.t('nx.kpi.runway'), delta: s.runwayDelta() },
        { key: 'receivables', value: compact(s.receivables()), label: this.t('nx.kpi.receivables'), delta: null },
        { key: 'overdue', value: integer(s.overdueInvoices()), label: this.t('nx.kpi.overdue'), delta: s.overdueDelta() },
        { key: 'ratio', value: cr === null ? '—' : ratio(cr) + 'x', label: this.t('nx.kpi.cashRatio'), delta: null },
      ];
    }
    const leads = s.leads();
    const series = leads?.monthly_series ?? [];
    const d = series.length > 1 ? series[series.length - 1] - series[series.length - 2] : 0;
    return [
      { key: 'openDeals', value: integer(s.deals()?.open ?? 0), label: this.t('nx.kpi.openDeals'), delta: null },
      { key: 'newLeads', value: integer(leads?.new_this_month ?? 0), label: this.t('nx.kpi.newLeads'), delta: leads ? { text: String(Math.abs(d)), direction: d > 0 ? 'up' : d < 0 ? 'down' : 'flat', good: d === 0 ? null : d > 0 } : null },
      { key: 'tickets', value: integer(s.openTickets() ?? 0), label: this.t('nx.kpi.openTickets'), delta: null },
      { key: 'win', value: percent(s.winRate()), label: this.t('nx.kpi.winRate'), delta: null },
    ];
  });

  protected bands = computed<DistBand[]>(() => [
    { key: 'critical', label: this.t('nx.band.critical'), from: 0, to: 25 },
    { key: 'fragile', label: this.t('nx.band.fragile'), from: 25, to: 45 },
    { key: 'stable', label: this.t('nx.band.stable'), from: 45, to: 75 },
    { key: 'strong', label: this.t('nx.band.strong'), from: 75, to: 95 },
    { key: 'excellent', label: this.t('nx.band.excellent'), from: 95, to: 101 },
  ]);

  protected dist = computed<{ title: string; desc: string; items: DistItem[] }>(() => {
    if (this.finance()) return { title: this.t('nx.overview.health.title'), desc: this.t('nx.overview.health.desc'), items: this.store.health() };
    const now = Date.now();
    const items = this.openDeals().map(d => {
      const age = d.createdAt ? Math.max(0, (now - new Date(d.createdAt).getTime()) / 86400000) : 0;
      return { score: Math.max(0, 100 - age), weight: d.amount || 0 };
    });
    return { title: this.t('nx.overview.fresh.title'), desc: this.t('nx.overview.fresh.desc'), items };
  });

  protected survey = computed<{ question: string; headline: string; label: string; steps: Step[] }>(() => {
    if (this.finance()) {
      const c = this.store.collected();
      return {
        question: this.t('nx.overview.survey.question'), headline: percent(c.rate), label: this.t('nx.overview.survey.collected'),
        steps: [
          { label: this.t('nx.overview.survey.pending'), value: c.pending, tone: 'white' },
          { label: this.t('nx.overview.survey.collected'), value: c.paid, tone: 'mint', tag: compact(c.paid) },
          { label: this.t('nx.overview.survey.late'), value: c.late, tone: 'grey' },
        ],
      };
    }
    const d = this.store.deals() ?? { won: 0, open: 0, lost: 0 };
    const all = d.won + d.open + d.lost;
    return {
      question: this.t('nx.overview.dealSurvey.question'), headline: percent(all ? d.won / all : 0), label: this.t('nx.overview.deals.won'),
      steps: [
        { label: this.t('nx.overview.deals.open'), value: d.open, tone: 'white' },
        { label: this.t('nx.overview.deals.won'), value: d.won, tone: 'mint', tag: integer(d.won) },
        { label: this.t('nx.overview.deals.lost'), value: d.lost, tone: 'grey' },
      ],
    };
  });

  protected gauge = computed(() => {
    const d = this.store.deals() ?? { won: 0, open: 0, lost: 0 };
    return {
      headline: percent(this.store.winRate()),
      legend: [
        { label: `${this.t('nx.overview.deals.won')} ${integer(d.won)}`, dot: 'bg-primary' },
        { label: `${this.t('nx.overview.deals.open')} ${integer(d.open)}`, dot: 'bg-white' },
        { label: `${this.t('nx.overview.deals.lost')} ${integer(d.lost)}`, dot: 'bg-toggle-off' },
      ],
    };
  });

  protected trend = computed(() => {
    if (this.finance()) {
      const m = moneyParts(this.store.bankBalance(), this.currency());
      const ch = this.store.trendChange();
      return {
        title: this.t('nx.overview.trend.title'), value: m.figure + m.trailing.replace(` ${this.currency()}`, ''), unit: this.currency(),
        desc: this.t(this.store.balanceSeries().length > 1 ? 'nx.overview.trend.desc' : 'nx.overview.trend.descMonthly'),
        series: this.store.trend(), tag: ch === null ? '' : percent(ch, 2), link: '/bank',
      };
    }
    const l = this.store.leads();
    const s = l?.monthly_series ?? [];
    const prev = s.length > 1 ? s[s.length - 2] : 0;
    return {
      title: this.t('nx.overview.leads.title'), value: integer(l?.new_this_month ?? 0), unit: '',
      desc: this.t('nx.overview.leads.desc'), series: s, tag: prev ? percent((s[s.length - 1] - prev) / prev, 0) : '', link: '/partners',
    };
  });

  protected addScenario(): void {
    void this.router.navigate(['/analytics'], { queryParams: { new: 1 } });
  }

  // ── Carried over from bento-crm's Home page (the tiles themselves are in overview/board.component.ts) ──

  protected today = computed(() => { const lang = this.i18n.currentLang(); return new Date().toLocaleDateString(lang === 'en' ? 'en-US' : lang, { weekday: 'long', month: 'long', day: 'numeric' }); });

  /** The signed-in user's own open tickets and tasks — what "for your attention" counts. */
  protected mine = computed(() => {
    const me = this.state.currentUserId();
    if (!me) return { tickets: 0, tasks: 0 };
    return {
      tickets: this.state.tickets().filter(t => t.assignedToUserId === me && (t.status === 'OPEN' || t.status === 'IN_PROGRESS')).length,
      tasks: this.state.tasks().filter(t => t.assignedToUserId === me && t.status !== 'Completed').length
    };
  });

  protected readonly ticketsKey = TICKET_ASSIGNEE_FILTER_KEY;
  protected readonly tasksKey = TASK_ASSIGNEE_FILTER_KEY;

  /** Opens Tickets / Tasks already narrowed to the user, so the list matches the number they clicked. */
  protected showMine(filterKey: string) {
    try { localStorage.setItem(filterKey, this.state.currentUserId()); } catch { /* storage unavailable */ }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The old board is split over two tabs: figures under the Dashboard, work lists under My day. */
  protected readonly figureKinds: TileKind[] = ['kpi', 'late', 'pipeline', 'donut'];
  protected readonly dayKinds: TileKind[] = ['today', 'queue', 'schedule'];

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'overview.mine': which => {
      const tickets = which === 'tickets';
      this.showMine(tickets ? this.ticketsKey : this.tasksKey);
      void this.router.navigate([tickets ? '/tickets' : '/tasks']);
    },
  }));
}
