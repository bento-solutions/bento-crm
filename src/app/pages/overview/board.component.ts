import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CrmStateService, Task, Ticket, TaskStatus } from '../../services/crm-state.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { BentoGrid, BentoTile } from '../../shared/bento-grid';
import { CountUpDirective } from '../../shared/count-up.directive';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { PartnerScheduleCalendarComponent } from './partner-schedule-calendar.component';
import { CashForecast, CashForecastApi, FORECAST_GROUPS } from '../../services/domains/cash-plan.service';
import { CashForecastChartComponent, GROUP_BG } from '../cash-plan/cash-forecast-chart.component';
import { ForecastBasisSwitchComponent } from '../cash-plan/forecast-basis-switch.component';

type Tone = 'slate' | 'blue' | 'sky' | 'violet' | 'emerald' | 'amber' | 'rose';
export type TileKind = 'today' | 'pipeline' | 'late' | 'donut' | 'schedule' | 'queue' | 'kpi';

interface TileDef {
  id: string;
  kind: TileKind;
  /** Translation key of the tile title. */
  title: string;
  icon: string;
  /** Column span (of 12) and row span. `hSm` overrides the row span on narrow screens. */
  w: number;
  h: number;
  hSm?: number;
}

interface Delta {
  /** Text shown in the chip: "25%" or "New" when the previous period was empty. */
  label: string;
  direction: 'up' | 'down' | 'flat';
  /** True when "up" is bad news (overdue invoices, lost deals). */
  inverted?: boolean;
  /** Comparison window, spelled out in the chip's tooltip. */
  period: 'day' | 'week' | 'month';
}

interface Spark {
  line: string;
  area: string;
}

interface KpiData {
  label: string;
  icon: string;
  raw: number;
  format: (v: number) => string;
  hint: string;
  delta: Delta | null;
  spark: Spark;
  /** Where the tile drills down to. */
  route: string;
  /** Partners-page tab to land on, when the route is shared by several partner types. */
  tab?: string;
}

interface TodayItem {
  kind: 'task' | 'deal' | 'ticket';
  id: string;
  icon: string;
  tone: Tone;
  title: string;
  meta: string;
  actionLabel: string;
  action: () => void;
}

interface QueueRow {
  id: string;
  title: string;
  sub: string;
  deadline: string;
  overdue: boolean;
}

interface QueueSection {
  key: string;
  label: string;
  tone: Tone;
  rows: QueueRow[];
}

interface Slice {
  label: string;
  count: number;
  pct: number;
  dasharray: string;
  dashoffset: number;
  opacity: number;
}

/**
 * Every tile the board can show, in a stable order. The rendered order lives in
 * `state.dashboardLayout()` and is applied by the bento grid via CSS `order`, so this
 * array — and therefore the DOM — never changes when tiles are rearranged.
 *
 * Row spans are always 2 or 4 so the tiles tile: a 4-row panel is exactly two stacked 2-row
 * tiles, which lets `dense` auto-flow backfill every hole.
 */
const CATALOG: TileDef[] = [
  { id: 'today', kind: 'today', title: 'dashboard.focusToday', icon: 'bolt', w: 4, h: 4 },
  // Kept as "pipeline" so saved boards keep their layout: the tile now shows the working capital.
  { id: 'pipeline', kind: 'pipeline', title: 'nx.fc.title', icon: 'account_balance_wallet', w: 8, h: 5, hSm: 10 },
  { id: 'tasks-queue', kind: 'queue', title: 'dashboard.pendingTasks', icon: 'checklist', w: 4, h: 4, hSm: 5 },
  { id: 'schedule', kind: 'schedule', title: 'dashboard.partnerSchedule', icon: 'calendar_month', w: 12, h: 4, hSm: 6 },
  { id: 'tickets-queue', kind: 'queue', title: 'dashboard.pendingTickets', icon: 'support_agent', w: 4, h: 4, hSm: 5 },
  { id: 'partner-mix', kind: 'donut', title: 'dashboard.partnerMix', icon: 'groups', w: 2, h: 5 },
  { id: 'task-status', kind: 'donut', title: 'dashboard.taskStatus', icon: 'donut_small', w: 2, h: 5 },
  { id: 'late-payers', kind: 'late', title: 'dashboard.latePayersTitle', icon: 'running_with_errors', w: 2, h: 2 },
  { id: 'kpi:totalDeals', kind: 'kpi', title: 'dashboard.dealValue', icon: 'payments', w: 2, h: 2 },
  { id: 'kpi:newDeals', kind: 'kpi', title: 'dashboard.newDeals', icon: 'handshake', w: 2, h: 2 },
  { id: 'kpi:totalProspects', kind: 'kpi', title: 'dashboard.prospects', icon: 'person_search', w: 2, h: 2 },
  { id: 'kpi:openTickets', kind: 'kpi', title: 'dashboard.openTicketsTitle', icon: 'confirmation_number', w: 2, h: 2 },
  { id: 'kpi:activeCampaigns', kind: 'kpi', title: 'dashboard.campaigns', icon: 'campaign', w: 2, h: 2 },
  { id: 'kpi:marketingSpend', kind: 'kpi', title: 'dashboard.reach', icon: 'send', w: 2, h: 2 },
  { id: 'kpi:newTasksWeek', kind: 'kpi', title: 'dashboard.newTasksWeek', icon: 'assignment_add', w: 2, h: 2 },
  { id: 'kpi:newLeads', kind: 'kpi', title: 'nx.msc.board.newLeads', icon: 'person_add', w: 2, h: 2 },
  { id: 'kpi:newProspects', kind: 'kpi', title: 'dashboard.newProspects', icon: 'group_add', w: 2, h: 2 },
  { id: 'kpi:lostProspects', kind: 'kpi', title: 'dashboard.lostDeals', icon: 'trending_down', w: 2, h: 2 },
  { id: 'kpi:todaysDeal', kind: 'kpi', title: 'dashboard.bestToday', icon: 'star', w: 2, h: 2 }
];

/**
 * The customisable tile board of bento-crm's Home page (focus list, pipeline, queues, schedule,
 * donuts, late payers and the KPI tiles), shown under the new Overview. `kinds` limits an
 * instance to some tile kinds: the Dashboard tab shows the figures, My day the work lists.
 * Tile order and visibility stay in `state.dashboardLayout()`, one list for both.
 * Logic carried over from bento-crm's dashboard.component.ts.
 */
@Component({
  selector: 'app-overview-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, BentoGrid, BentoTile, CountUpDirective, PartnerScheduleCalendarComponent, CashForecastChartComponent, ForecastBasisSwitchComponent],
  host: { class: 'block' },
  template: `
    <div class="mb-2 flex flex-wrap items-center justify-between gap-3">
      <h2 class="card-title">{{ heading() }}</h2>
      <button type="button" class="btn btn-white btn-sm" (click)="state.isCustomizing.set(!state.isCustomizing())" [attr.aria-pressed]="state.isCustomizing()">
        <app-icon [name]="state.isCustomizing() ? 'check' : 'dashboard_customize'" [size]="16" />
        {{ (state.isCustomizing() ? 'nx.msc.board.done' : 'nx.msc.board.customize') | translate }}
      </button>
    </div>

    <!-- Customise tray -->
    @if (state.isCustomizing()) {
      <div class="card mb-2 flex flex-wrap items-center gap-3 px-4 py-3">
        <p class="flex items-center gap-1.5 text-[12px] font-medium text-secondary"><app-icon name="drag_indicator" [size]="16" />{{ 'dashboard.dragHint' | translate }}</p>
        <div class="flex min-w-0 flex-1 flex-wrap gap-1.5">
          @for (tile of hiddenTiles(); track tile.id) {
            <button type="button" class="btn btn-white btn-sm h-7 gap-1 px-3" (click)="toggle(tile.id)"><app-icon name="add" [size]="14" />{{ tile.title | translate }}</button>
          } @empty {
            <span class="text-[12px] text-secondary">{{ 'dashboard.everyTileBoard' | translate }}</span>
          }
        </div>
        <button type="button" class="btn btn-ghost btn-sm h-7" (click)="reset()"><app-icon name="restart_alt" [size]="14" />{{ 'dashboard.resetLayout' | translate }}</button>
      </div>
    }

    @if (!tiles().length && !state.isCustomizing()) {
      <p class="card px-5 py-6 text-center text-[13px] text-secondary">{{ 'nx.msc.board.empty' | translate }}</p>
    }

    <div appBentoGrid [bentoGrid]="gridOrder()" [bentoEditing]="state.isCustomizing()" (bentoReorder)="onReorder($event)" [class.is-editing]="state.isCustomizing()">
      @for (tile of tiles(); track tile.id) {
        <section appBentoTile [bentoTile]="tile.id" [attr.data-kind]="tile.kind" [style]="varsFor(tile)" [attr.aria-label]="tile.title | translate">
          @if (state.isCustomizing()) {
            <button type="button" class="tile-corner bg-white text-secondary" (click)="toggle(tile.id)" [attr.aria-label]="'dashboard.remove' | translate: { title: tile.title | translate }">
              <app-icon name="close" [size]="14" />
            </button>
          }

          <!-- ── Shared tile header ── -->
          <header class="flex flex-none items-center gap-2 overflow-hidden px-5 pt-4">
            <h3 class="truncate text-[13px] font-medium text-secondary" [attr.title]="tile.kind === 'kpi' ? kpi(tile.id).hint : null">{{ tile.title | translate }}</h3>
            @switch (tile.kind) {
              @case ('today') {
                @if (todayItems().length) { <span class="num text-[12px] text-faint">{{ todayItems().length }}</span> }
              }
              @case ('queue') {
                <span class="num text-[12px] text-faint">{{ queue(tile.id).total }}</span>
              }
            }
            <button type="button" class="tile-corner tile-grip bg-transparent text-secondary" data-bento-handle [attr.aria-label]="'dashboard.reorder' | translate: { title: tile.title | translate }">
              <app-icon name="drag_indicator" [size]="14" />
            </button>
          </header>

          <div class="flex min-h-0 flex-1 flex-col px-5 pb-4 pt-2.5">
            @switch (tile.kind) {

              <!-- ── Focus Today ── -->
              @case ('today') {
                <div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain">
                  @for (item of todayItems(); track item.kind + item.id) {
                    <div class="tile-white flex items-center gap-2.5 px-3 py-2">
                      <span class="grid size-7 flex-none place-items-center rounded-[10px] bg-surface" [class]="toneText(item.tone)"><app-icon [name]="item.icon" [size]="16" /></span>
                      <div class="min-w-0 flex-1">
                        <div class="truncate text-[13px] font-medium">{{ item.title }}</div>
                        <div class="num truncate text-[12px] text-secondary">{{ item.meta }}</div>
                      </div>
                      <button type="button" class="btn btn-surface btn-sm h-7 flex-none px-2.5" data-no-drag (click)="item.action()">{{ item.actionLabel }}</button>
                    </div>
                  } @empty {
                    <div class="m-auto grid place-items-center gap-1 px-2 py-3 text-center">
                      <app-icon name="verified" [size]="24" class="text-faint" />
                      <p class="text-[14px] font-medium">{{ 'nx.msc.board.focus.empty' | translate }}</p>
                      <p class="max-w-[26ch] text-[12px] text-secondary">{{ 'nx.msc.board.focus.emptySub' | translate }}</p>
                    </div>
                  }
                </div>
              }

              <!-- ── Cash forecast: realistic and estimated income and expenses, next months ── -->
              @case ('pipeline') {
                @if (!canSeeCash()) {
                  <p class="text-[13px] text-secondary">{{ 'nx.board.capital.noAccess' | translate }}</p>
                } @else if (forecast(); as f) {
                  <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 min-[960px]:grid-cols-[minmax(0,1fr)_minmax(220px,280px)] min-[960px]:gap-6">
                    <div class="flex min-h-0 min-w-0 flex-col">
                      <!-- The figure on the left, the Cash switch on the right of it -->
                      <div class="flex items-start justify-between gap-4">
                        <div class="min-w-0">
                          <span class="num block text-[40px] font-medium leading-[1.1] tracking-[-0.03em]" [class.text-danger]="f.netWorkingCapital < 0"
                            [appCountUp]="f.netWorkingCapital" [appCountUpFormat]="moneyFormat">0</span>
                          <p class="mt-0.5 text-[12px] text-secondary">{{ 'nx.fc.sub' | translate: { months: f.months } }}</p>
                        </div>
                        <app-forecast-basis-switch data-no-drag />
                      </div>
                      <!-- The chart takes all the height left -->
                      <app-cash-forecast-chart class="mt-2 min-h-0 flex-1" [months]="f.monthly" [cash]="f.cash" [fill]="true" [showSwitch]="false" data-no-drag />
                    </div>
                    <div class="flex min-w-0 flex-col gap-1 min-[960px]:border-s min-[960px]:border-line min-[960px]:ps-6">
                      @for (g of forecastGroups; track g) {
                        <div class="tile-white flex items-center justify-between gap-2 px-3 py-2">
                          <span class="flex min-w-0 items-center gap-2 text-[12px] text-secondary">
                            <span class="size-2.5 flex-none rounded-[3px]" [class]="groupBg[g]"></span><span class="truncate">{{ ('nx.fc.group.' + g) | translate }}</span>
                          </span>
                          <span class="num text-[13px] font-medium">{{ moneyFormat(f.groups[g].total) }}</span>
                        </div>
                      }
                      <div class="tile-white flex items-center justify-between gap-2 px-3 py-2">
                        <span class="text-[12px] text-secondary">{{ 'nx.board.capital.lowest' | translate }}</span>
                        <span class="num text-[13px] font-medium" [class.text-danger]="f.lowestBalance < 0">{{ moneyFormat(f.lowestBalance) }}</span>
                      </div>
                      <button type="button" class="btn btn-surface mt-1 w-full" data-no-drag (click)="openCashPlan()">{{ 'nx.board.capital.open' | translate }}</button>
                    </div>
                  </div>
                } @else if (capitalFailed()) {
                  <p class="text-[13px] text-secondary">{{ 'nx.board.capital.failed' | translate }}</p>
                } @else {
                  <p class="text-[13px] text-secondary">{{ 'nx.board.capital.loading' | translate }}</p>
                }
              }

              <!-- ── Late payers ── -->
              @case ('late') {
                <div class="flex flex-wrap items-baseline gap-2">
                  <span class="num text-[22px] font-medium leading-[1.1]" [appCountUp]="latePayers().count" [appCountUpFormat]="intFormat">0</span>
                  @if (latePayers().delta; as d) {
                    <span class="num truncate text-[11px]" [class]="deltaText(d)" [attr.title]="deltaTitle(d)">{{ pctLabel(d) }}</span>
                  }
                </div>
                <dl class="m-0 mt-auto flex gap-4 text-[12px]">
                  <div><dt class="text-secondary">{{ 'nx.msc.board.late.atRisk' | translate }}</dt><dd class="num m-0 font-medium">{{ latePayers().atRisk }}</dd></div>
                  <div><dt class="text-secondary">{{ 'nx.msc.board.late.oldest' | translate }}</dt><dd class="num m-0 font-medium">{{ latePayers().oldest }}</dd></div>
                </dl>
              }

              <!-- ── Donuts ── -->
              @case ('donut') {
                @let d = donut(tile.id);
                <!-- As tall as the cash forecast beside it: the donut grows into the space, the list sits below -->
                <div class="flex min-h-0 flex-1 flex-col gap-3">
                <!-- The donut takes the space above the list, as large as it fits -->
                <div class="grid min-h-0 flex-1 place-items-center">
                <div class="relative aspect-square h-full max-h-[160px] max-w-full">
                  <svg viewBox="0 0 36 36" class="block size-full -rotate-90" aria-hidden="true">
                    <circle cx="18" cy="18" r="15.9155" stroke="var(--color-tile)" stroke-width="4.2" fill="none" />
                    @for (s of d.slices; track s.label) {
                      <circle cx="18" cy="18" r="15.9155" fill="none" [attr.stroke]="$first ? 'var(--color-primary)' : 'var(--color-black)'" stroke-width="4.2"
                        [attr.stroke-opacity]="$first ? 1 : s.opacity" [attr.stroke-dasharray]="s.dasharray" [attr.stroke-dashoffset]="s.dashoffset" />
                    }
                  </svg>
                  <div class="absolute inset-0 grid place-content-center text-center">
                    <span class="num text-[24px] font-medium leading-none" [appCountUp]="d.total" [appCountUpFormat]="intFormat">0</span>
                    <span class="text-[11px] text-secondary">{{ d.unit }}</span>
                  </div>
                </div>
                </div>
                <ul class="m-0 grid flex-none list-none gap-2 p-0 text-[13px]">
                  @for (s of d.slices; track s.label) {
                    <li class="flex items-center gap-1.5">
                      <span class="size-2 flex-none rounded-full" [class]="$first ? 'bg-primary' : 'bg-black'" [style.opacity]="$first ? 1 : s.opacity"></span>
                      <span class="min-w-0 flex-1 truncate">{{ s.label }}</span>
                      <span class="num text-secondary">{{ s.pct }}%</span>
                      <span class="num font-medium">{{ s.count }}</span>
                    </li>
                  } @empty {
                    <li class="text-secondary">{{ 'nx.msc.board.donut.empty' | translate }}</li>
                  }
                </ul>
                </div>
              }

              <!-- ── Schedule ── -->
              @case ('schedule') {
                <app-partner-schedule-calendar [bare]="true" />
              }

              <!-- ── Task / ticket queues ── -->
              @case ('queue') {
                @let q = queue(tile.id);
                <div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain">
                  @for (section of q.sections; track section.key) {
                    <button type="button" class="flex w-full items-center gap-2 border-0 bg-transparent px-1 pb-0.5 pt-1.5 text-start text-[12px] font-medium" data-no-drag (click)="q.filter(section.key)"
                      [attr.aria-label]="'nx.msc.board.queue.filter' | translate: { priority: section.label }">
                      <span class="size-2 flex-none rounded-full" [class]="toneDot(section.tone)"></span>
                      <span>{{ section.label }}</span>
                      <span class="num text-faint">{{ section.rows.length }}</span>
                    </button>
                    @for (row of section.rows; track row.id) {
                      <button type="button" class="tile-white grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-0 px-3 py-2 text-start" data-no-drag (click)="q.open()">
                        <span class="truncate text-[13px] font-medium">{{ row.title }}</span>
                        @if (row.deadline) {
                          <span class="num row-span-2 text-[12px]" [class]="row.overdue ? 'text-danger' : 'text-secondary'">{{ row.deadline }}</span>
                        }
                        <span class="num col-start-1 truncate text-[12px] text-secondary">{{ row.sub }}</span>
                      </button>
                    }
                  } @empty {
                    <div class="m-auto grid place-items-center gap-1 px-2 py-3 text-center">
                      <app-icon name="inbox" [size]="24" class="text-faint" />
                      <p class="text-[14px] font-medium">{{ q.emptyText }}</p>
                    </div>
                  }
                </div>
              }

              <!-- ── KPI ── -->
              @case ('kpi') {
                @let k = kpi(tile.id);
                <button type="button" class="block w-full border-0 bg-transparent p-0 text-start" data-no-drag (click)="openKpi(k.route, k.tab)"
                  [attr.aria-label]="'nx.msc.board.kpi.open' | translate: { title: tile.title | translate }">
                  <span class="num block truncate text-[22px] font-medium leading-[1.1]" [appCountUp]="k.raw" [appCountUpFormat]="k.format">0</span>
                </button>
                <div class="mt-auto min-w-0">
                  @if (k.delta; as delta) {
                    <span class="num block truncate text-[11px]" [class]="deltaText(delta)" [attr.title]="deltaTitle(delta)">{{ pctLabel(delta) }}</span>
                  } @else {
                    <span class="num block truncate text-[11px] text-secondary">{{ k.hint }}</span>
                  }
                </div>
              }
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: [`
    /* Bento grid of the old Home page: tiles span --w columns and --h rows, dense flow backfills holes. */
    .bento-grid {
      --bento-row: 68px; --bento-cols: 12;
      display: grid; grid-template-columns: repeat(var(--bento-cols), minmax(0, 1fr));
      grid-auto-rows: var(--bento-row); grid-auto-flow: row dense; gap: 8px; align-items: stretch;
    }
    .bento-tile {
      --w: 2; --h: 2;
      grid-column: span var(--w); grid-row: span var(--h);
      position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden;
      background: var(--color-surface); border-radius: var(--radius-card);
      transition: box-shadow .15s ease;
    }
    @media (max-width: 1279px) {
      .bento-grid { --bento-cols: 8; }
      .bento-tile { grid-column: span min(var(--w), 8); }
    }
    @media (max-width: 959px) {
      .bento-grid { --bento-cols: 4; }
      .bento-tile { grid-column: span min(var(--w), 4); }
    }
    @media (max-width: 639px) {
      .bento-grid { --bento-cols: 2; }
      .bento-tile { grid-column: span 2; grid-row: span var(--h-sm, var(--h)); }
      /* Stats pair up on phones instead of each taking a full row. */
      .bento-tile:is([data-kind='kpi'], [data-kind='late']) { grid-column: span 1; }
    }

    /* Corner controls: the drag grip (hidden until the tile is hovered or focused) and, while editing, the remove button. */
    .tile-corner {
      position: absolute; top: 10px; inset-inline-end: 10px; z-index: 6;
      width: 24px; height: 24px; padding: 0; border: 0; border-radius: 999px;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .tile-grip { cursor: grab; opacity: 0; touch-action: none; transition: opacity .12s ease; }
    .bento-tile:hover .tile-grip, .bento-tile:focus-within .tile-grip { opacity: 1; }
    .tile-grip:active { cursor: grabbing; }
    /* In edit mode the whole tile drags and the remove button owns the corner. */
    .bento-grid.is-editing .tile-grip { display: none; }
    .bento-grid.is-editing .bento-tile { cursor: grab; outline: 1px dashed var(--color-bar-dark); outline-offset: -1px; }

    .bento-tile.is-dragging { z-index: 40; cursor: grabbing; pointer-events: none; box-shadow: var(--shadow-pop); will-change: transform; }
    .bento-tile.is-landing { z-index: 39; box-shadow: var(--shadow-soft); }
    .bento-tile.is-kb-grabbed { z-index: 40; outline: 2px solid var(--color-black); outline-offset: 2px; box-shadow: var(--shadow-pop); }
    /* While a tile is in the air, the rest of the board recedes so the drop target reads clearly. */
    .bento-grid.is-dragging-active .bento-tile:not(.is-dragging) { opacity: 0.72; }
    @media (prefers-reduced-motion: reduce) { .bento-tile { transition: none !important; } }
  `],
})
export class OverviewBoardComponent {
  state = inject(CrmStateService);
  private router = inject(Router);

  /** Tile kinds this instance shows; null shows every tile, as the old Home page did. */
  readonly kinds = input<TileKind[] | null>(null);
  readonly heading = input('');

  constructor() {
    this.loadCapital();
    // Every tile below reads directly off CrmStateService signals; without these
    // lazy-loads the dashboard shows stale/seed data whenever it's the first
    // page visited in a session (loadX() is idempotent, so this is safe to
    // call even if another page already triggered it).
    this.state.loadDeals();
    this.state.loadPartners();
    this.state.loadTasks();
    this.state.loadTickets();
    this.state.loadInvoices();
    this.state.loadCampaigns();
    this.state.loadLeadKpi();
  }

  // ────────────────────────────────────────────────────────
  // Layout
  // ────────────────────────────────────────────────────────

  /** Only ids the catalog actually knows about, so a stale saved layout can't blank the page. */
  layout = computed(() => {
    const known = new Set(CATALOG.map(t => t.id));
    return this.state.dashboardLayout().filter(id => known.has(id));
  });

  /** Catalog order, filtered to what's on the board — the DOM order, which never changes. */
  tiles = computed(() => {
    const visible = new Set(this.layout());
    return this.scoped().filter(t => visible.has(t.id));
  });

  hiddenTiles = computed(() => {
    const visible = new Set(this.layout());
    return this.scoped().filter(t => !visible.has(t.id));
  });

  varsFor(tile: TileDef): string {
    return `--w:${tile.w};--h:${tile.h};--h-sm:${tile.hSm ?? tile.h}`;
  }

  /** The grid reports the order of the tiles it shows; the tiles of the other tab keep their places in the shared list. */
  onReorder(order: string[]) {
    const moved = new Set(order);
    let i = 0;
    this.state.setDashboardLayout(this.layout().map(id => (moved.has(id) ? order[i++] ?? id : id)));
  }

  toggle(id: string) {
    this.state.toggleDashboardTile(id);
  }

  reset() {
    this.state.resetDashboardLayout();
  }

  // ────────────────────────────────────────────────────────
  // Focus Today — overdue tasks, stale deals, unassigned tickets
  // ────────────────────────────────────────────────────────

  /** Everything that needs a human, by reason — the Focus tile shows a sample, the header counts all. */
  private focusLists = computed(() => {
    const todayStr = this.isoToday();
    const staleCutoff = new Date();
    staleCutoff.setDate(staleCutoff.getDate() - 14);

    const overdueTasks: TodayItem[] = this.state.tasks()
      .filter(t => t.status !== 'Completed' && t.dueDate && t.dueDate < todayStr)
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
      .map(t => ({
        kind: 'task' as const,
        id: t.id,
        icon: 'assignment_late',
        tone: 'rose' as Tone,
        title: t.title,
        meta: this.t('nx.msc.board.focus.overdueSince', { date: this.formatDate(t.dueDate) }),
        actionLabel: this.t('nx.msc.board.focus.done'),
        action: () => this.state.updateTaskStatus(t.id, 'Completed' as TaskStatus)
      }));

    const staleDeals: TodayItem[] = this.state.deals()
      .filter(d => !this.isClosed(d.stage) && new Date(d.createdAt) < staleCutoff)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(d => ({
        kind: 'deal' as const,
        id: d.id,
        icon: 'hourglass_bottom',
        tone: 'amber' as Tone,
        title: d.title,
        meta: this.t('nx.msc.board.focus.idleSince', { date: this.formatDate(d.createdAt) }),
        actionLabel: this.t('nx.msc.board.focus.review'),
        action: () => this.openDeal(d.id)
      }));

    const unassignedTickets: TodayItem[] = this.state.tickets()
      .filter(t => t.status === 'OPEN' && !t.assignedToUserId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(t => ({
        kind: 'ticket' as const,
        id: t.id,
        icon: 'support_agent',
        tone: 'sky' as Tone,
        title: t.title,
        meta: this.t('nx.msc.board.focus.unassigned', { date: this.formatDate(t.createdAt) }),
        actionLabel: this.t('nx.msc.board.focus.take'),
        action: () =>
          this.state.updateTicket(t.id, {
            status: 'IN_PROGRESS',
            assignedToUserId: this.state.currentUserId()
          })
      }));

    return [overdueTasks, staleDeals, unassignedTickets];
  });

  todayItems = computed((): TodayItem[] => {
    const [overdueTasks, staleDeals, unassignedTickets] = this.focusLists();

    // One of each kind first, then backfill by urgency so the tile is always full.
    const picks: TodayItem[] = [];
    for (const list of [overdueTasks, staleDeals, unassignedTickets]) {
      if (list[0]) picks.push(list[0]);
    }
    const rest = [...overdueTasks.slice(1), ...staleDeals.slice(1), ...unassignedTickets.slice(1)];
    while (picks.length < 4 && rest.length) picks.push(rest.shift()!);
    return picks.slice(0, 4);
  });

  // ────────────────────────────────────────────────────────
  // Working capital: what is expected in and out over the next months (the cash plan)
  // ────────────────────────────────────────────────────────

  private forecastApi = inject(CashForecastApi);
  readonly forecastMonths = 6;
  protected readonly forecastGroups = FORECAST_GROUPS;
  protected readonly groupBg = GROUP_BG;
  forecast = signal<CashForecast | null>(null);
  capitalFailed = signal(false);
  canSeeCash = computed(() => this.state.hasAuthority('PAYMENTS_READ'));

  /** Stable references so the count-up directive doesn't see a "new" formatter every tick. */
  moneyFormat = (v: number) => this.money(v);
  intFormat = (v: number) => `${Math.round(v)}`;

  private loadCapital(): void {
    if (!this.canSeeCash()) return;
    this.forecastApi.forecast(this.forecastMonths).subscribe({
      next: f => this.forecast.set(f),
      error: () => this.capitalFailed.set(true),
    });
  }

  openCashPlan(): void { void this.router.navigateByUrl('/cash-plan'); }

  // Open deals stay counted for the voice commands and other tiles that use them.
  private openDeals = computed(() => this.state.deals().filter(d => !this.isClosed(d.stage)));
  openDealCount = computed(() => this.openDeals().length);
  /** The largest open deals ("open my largest deal" by voice). */
  topDeals = computed(() =>
    this.openDeals()
      .slice()
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map(d => ({ id: d.id, partner: this.partnerName(d.partnerId), amount: this.moneyCompact(d.amount) }))
  );

  // ────────────────────────────────────────────────────────
  // Late payers
  // ────────────────────────────────────────────────────────

  latePayers = computed(() => {
    const invoices = this.state.overdueInvoices();
    const series = this.monthlySeries(invoices.map(i => ({ date: i.dueDate, value: 1 })));
    const oldest = invoices
      .map(i => i.dueDate)
      .filter(Boolean)
      .sort()[0];

    return {
      count: invoices.length,
      atRisk: this.compact(invoices.reduce((sum, i) => sum + i.amount, 0)),
      oldest: oldest ? this.t('nx.msc.board.late.days', { n: this.daysSince(oldest) }) : '—',
      delta: this.delta(series, true),
      spark: this.spark(series, 160, 34)
    };
  });

  // ────────────────────────────────────────────────────────
  // Donuts
  // ────────────────────────────────────────────────────────

  private partnerDonut = computed(() =>
    this.buildDonut(this.t('nx.msc.board.donut.partners'), [
      { label: this.t('dashboard.chart.customers'), count: this.state.customers().length },
      { label: this.t('dashboard.chart.prospects'), count: this.state.prospects().length },
      { label: this.t('nx.e.type.Vendor.many'), count: this.state.vendors().length }
    ])
  );

  private taskDonut = computed(() => {
    const tasks = this.state.tasks();
    return this.buildDonut(this.t('nx.msc.board.donut.tasks'), [
      { label: this.t('dashboard.chart.completed'), count: tasks.filter(t => t.status === 'Completed').length },
      { label: this.t('dashboard.chart.inProgress'), count: tasks.filter(t => t.status === 'In Progress').length },
      { label: this.t('dashboard.chart.pending'), count: tasks.filter(t => t.status === 'Pending').length }
    ]);
  });

  donut(id: string) {
    return id === 'partner-mix' ? this.partnerDonut() : this.taskDonut();
  }

  private buildDonut(unit: string, input: { label: string; count: number }[]) {
    const present = input.filter(s => s.count > 0);
    const total = present.reduce((sum, s) => sum + s.count, 0);
    // One hue per tile, stepped down in opacity — distinguishable without a rainbow.
    const opacities = [1, 0.62, 0.34, 0.2];

    let cumulative = 0;
    const slices: Slice[] = present.map((s, i) => {
      const pct = (s.count / (total || 1)) * 100;
      const slice: Slice = {
        label: s.label,
        count: s.count,
        pct: Math.round(pct),
        dasharray: `${pct.toFixed(2)} ${(100 - pct).toFixed(2)}`,
        dashoffset: -cumulative,
        opacity: opacities[i] ?? 0.2
      };
      cumulative += pct;
      return slice;
    });

    return { slices, total, unit };
  }

  // ────────────────────────────────────────────────────────
  // Queues
  // ────────────────────────────────────────────────────────

  private taskQueue = computed(() => {
    const pending = this.state.tasks().filter(t => t.status === 'Pending');
    const byDeadline = (a: Task, b: Task) =>
      !a.dueDate ? 1 : !b.dueDate ? -1 : a.dueDate.localeCompare(b.dueDate);

    const sections: QueueSection[] = ([
      ['Urgent', 'assistant.priorityValue.URGENT', 'rose'],
      ['Medium', 'nx.e.priority.Medium', 'amber'],
      ['Low', 'nx.e.priority.Low', 'slate']
    ] as const)
      .map(([key, label, tone]) => ({
        key,
        label: this.t(label),
        tone: tone as Tone,
        rows: pending
          .filter(t => (t.priority ?? 'Medium') === key)
          .sort(byDeadline)
          .map(t => this.queueRow(t.id, t.title, this.assigneeName(t.assignedToUserId), t.dueDate))
      }))
      .filter(s => s.rows.length > 0);

    return {
      total: pending.length,
      sections,
      emptyText: this.t('nx.msc.board.queue.noTasks'),
      open: () => this.router.navigate(['/tasks']),
      filter: (priority: string) => {
        this.state.taskFilter.set({ priority });
        this.router.navigate(['/tasks']);
      }
    };
  });

  private ticketQueue = computed(() => {
    const pending = this.state.tickets().filter(t => t.status === 'OPEN' || t.status === 'IN_PROGRESS');
    const byDeadline = (a: Ticket, b: Ticket) =>
      !a.deadline ? 1 : !b.deadline ? -1 : a.deadline.localeCompare(b.deadline);

    const sections: QueueSection[] = ([
      ['URGENT', 'nx.e.priority.High', 'rose'],
      ['MEDIUM', 'nx.e.priority.Medium', 'amber'],
      ['LOW', 'nx.e.priority.Low', 'slate']
    ] as const)
      .map(([key, label, tone]) => ({
        key,
        label: this.t(label),
        tone: tone as Tone,
        rows: pending
          .filter(t => t.priority === key)
          .sort(byDeadline)
          .map(t => this.queueRow(t.id, t.title, `#${t.id.slice(0, 8)}`, t.deadline))
      }))
      .filter(s => s.rows.length > 0);

    return {
      total: pending.length,
      sections,
      emptyText: this.t('nx.msc.board.queue.noTickets'),
      open: () => this.router.navigate(['/tickets']),
      filter: (key: string) => {
        // The tickets page filters on the backend enum, not the display label.
        this.state.ticketFilter.set({ priority: key });
        this.router.navigate(['/tickets']);
      }
    };
  });

  queue(id: string) {
    return id === 'tasks-queue' ? this.taskQueue() : this.ticketQueue();
  }

  private queueRow(id: string, title: string, sub: string, deadline?: string): QueueRow {
    return {
      id,
      title,
      sub,
      deadline: this.formatDate(deadline),
      overdue: !!deadline && deadline < this.isoToday()
    };
  }

  // ────────────────────────────────────────────────────────
  // KPIs
  // ────────────────────────────────────────────────────────

  private kpiData = computed((): Record<string, KpiData> => {
    const deals = this.state.deals();
    const campaigns = this.state.campaigns();
    const tickets = this.state.tickets();
    const prospects = this.state.partners().filter(p => p.type === 'Prospect');

    const dealValue = this.cumulative(
      this.monthlySeries(deals.map(d => ({ date: d.orderDate || d.createdAt, value: d.amount })))
    );
    const newDeals = this.monthlySeries(deals.map(d => ({ date: d.orderDate || d.createdAt, value: 1 })));
    const prospectSeries = this.monthlySeries(prospects.map(p => ({ date: p.createdAt, value: 1 })));
    const ticketSeries = this.monthlySeries(tickets.map(t => ({ date: t.createdAt, value: 1 })));
    const campaignSeries = this.monthlySeries(
      campaigns.filter(c => c.status === 'Active').map(c => ({ date: c.createdAt, value: 1 }))
    );
    const reachSeries = this.monthlySeries(campaigns.map(c => ({ date: c.createdAt, value: c.sentCount })));
    const taskSeries = this.weeklySeries(this.state.tasks().map(t => ({ date: t.createdAt, value: 1 })));
    const lostSeries = this.monthlySeries(
      deals.filter(d => d.stage === 'Closed Lost').map(d => ({ date: d.orderDate || d.createdAt, value: d.amount }))
    );
    const todaysDeals = deals
      .filter(d => d.orderDate === this.isoToday())
      .sort((a, b) => b.amount - a.amount);
    const dailyDeals = this.dailySeries(deals.map(d => ({ date: d.orderDate, value: 1 })), 14);

    // Leads come from the server's own aggregate: state.partners() is one page of the list, so
    // counting leads out of it would undercount. Zeros until the first response lands.
    const leadKpi = this.state.leadKpi();
    const leadSeries = leadKpi?.monthly_series ?? new Array(12).fill(0);

    const openTickets = tickets.filter(t => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length;
    const activeCampaigns = campaigns.filter(c => c.status === 'Active').length;

    const make = (
      label: string,
      icon: string,
      raw: number,
      format: (v: number) => string,
      hint: string,
      series: number[],
      route: string,
      opts: { inverted?: boolean; period?: Delta['period']; tab?: string } = {}
    ): KpiData => ({
      label,
      icon,
      raw,
      format,
      hint,
      delta: this.delta(series, opts.inverted, opts.period),
      spark: this.spark(series, 90, 26),
      route,
      tab: opts.tab
    });
    const h = (key: string, params?: Record<string, string | number>) => this.t('nx.msc.board.hint.' + key, params);

    return {
      totalDeals: make(this.t('dashboard.kpi.totalDeals'), 'payments', this.last(dealValue), v => this.moneyCompact(v), h('cumulative'), dealValue, '/sales'),
      newDeals: make(this.t('dashboard.newDeals'), 'handshake', this.last(newDeals), this.intFormat, h('closedMonth'), newDeals, '/sales'),
      totalProspects: make(this.t('dashboard.prospects'), 'person_search', prospects.length, this.intFormat, h('addedMonthN', { n: this.last(prospectSeries) }), prospectSeries, '/partners'),
      openTickets: make(this.t('dashboard.kpi.openTickets'), 'confirmation_number', openTickets, this.intFormat, h('openOrProgress'), ticketSeries, '/tickets', { inverted: true }),
      activeCampaigns: make(this.t('dashboard.kpi.activeCampaigns'), 'campaign', activeCampaigns, this.intFormat, h('running'), campaignSeries, '/marketing'),
      marketingSpend: make(this.t('dashboard.reach'), 'send', this.last(reachSeries), v => this.compact(v), h('sentMonth'), reachSeries, '/marketing'),
      newTasksWeek: make(this.t('dashboard.newTasksWeek'), 'assignment_add', this.last(taskSeries), this.intFormat, h('createdWeek'), taskSeries, '/tasks', { period: 'week' }),
      newLeads: make(this.t('nx.msc.board.newLeads'), 'person_add', leadKpi?.new_this_month ?? 0, this.intFormat, h('leadsTotal', { n: leadKpi?.total ?? 0 }), leadSeries, '/partners', { tab: 'Lead' }),
      newProspects: make(this.t('dashboard.newProspects'), 'group_add', this.last(prospectSeries), this.intFormat, h('addedMonth'), prospectSeries, '/partners'),
      lostProspects: make(this.t('dashboard.lostDeals'), 'trending_down', this.last(lostSeries), v => this.moneyCompact(v), h('lostMonth'), lostSeries, '/sales', { inverted: true }),
      todaysDeal: make(
        this.t('dashboard.bestToday'),
        'star',
        todaysDeals[0]?.amount ?? 0,
        v => (todaysDeals[0] ? this.moneyCompact(v) : '—'),
        todaysDeals.length ? h('closedToday', { n: todaysDeals.length }) : h('nothingClosed'),
        dailyDeals,
        '/sales',
        { period: 'day' }
      )
    };
  });

  kpi(tileId: string): KpiData {
    const key = tileId.slice(4); // strip "kpi:"
    return (
      this.kpiData()[key] ?? {
        label: key,
        icon: 'help',
        raw: 0,
        format: () => '—',
        hint: '',
        delta: null,
        spark: { line: '', area: '' },
        route: '/'
      }
    );
  }

  // ────────────────────────────────────────────────────────
  // Presentation helpers
  // ────────────────────────────────────────────────────────

  /** Maps a delta onto good/bad rather than up/down — fewer overdue invoices is good news. */
  dirOf(d: Delta): 'good' | 'bad' | 'flat' {
    if (d.direction === 'flat') return 'flat';
    const good = d.direction === 'up' ? !d.inverted : !!d.inverted;
    return good ? 'good' : 'bad';
  }

  /** "+25% vs last week", or "New this week" when the previous period was empty. */
  pctLabel(d: Delta): string {
    if (d.label === 'New') return this.t('nx.msc.board.delta.new.' + d.period);
    if (d.direction === 'flat') return this.t('nx.msc.board.delta.flat.' + d.period);
    return this.t('nx.msc.board.delta.vs.' + d.period, { pct: (d.direction === 'up' ? '+' : '−') + d.label });
  }

  /** Tooltip / screen-reader text for a delta chip. */
  deltaTitle(d: Delta): string {
    if (d.label === 'New' || d.direction === 'flat') return this.pctLabel(d);
    return this.t(d.direction === 'up' ? 'nx.msc.board.delta.up' : 'nx.msc.board.delta.down', { text: this.t('nx.msc.board.delta.vs.' + d.period, { pct: d.label }) });
  }

  openKpi(route: string, tab?: string) {
    if (tab) this.state.navigateTab.set(tab);
    this.router.navigate([route]);
  }

  openDeal(id: string) {
    this.router.navigate(['/sales/deals', id]);
  }

  private partnerName(id: string): string {
    return this.state.partners().find(p => p.id === id)?.name || this.t('nx.msc.board.unknownPartner');
  }

  private isClosed(stage: string): boolean {
    return stage === 'Closed Won' || stage === 'Closed Lost';
  }

  private isoToday(): string {
    return new Date().toISOString().split('T')[0];
  }

  private daysSince(date: string): number {
    const d = this.parseDate(date);
    if (!d) return 0;
    return Math.max(0, Math.round((Date.now() - d.getTime()) / 86400000));
  }

  formatDate(date: string | undefined): string {
    if (!date) return '';
    const d = this.parseDate(date);
    const lang = this.i18n.currentLang();
    return d ? d.toLocaleDateString(lang === 'en' ? 'en-US' : lang, { month: 'short', day: 'numeric' }) : '';
  }

  private assigneeName(userId?: string): string {
    if (!userId) return this.t('nx.p.unassigned');
    return this.state.users().find(u => u.id === userId)?.displayName || this.t('nx.p.unassigned');
  }

  private money(value: number): string {
    return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value)} MAD`;
  }

  /** Compact form so a seven-figure number still fits a 190px tile instead of truncating. */
  private moneyCompact(value: number): string {
    if (!value) return '0 MAD';
    return `${this.compact(value)} MAD`;
  }

  private compact(value: number): string {
    return new Intl.NumberFormat('fr-FR', {
      notation: 'compact',
      compactDisplay: 'short',
      maximumFractionDigits: 1
    }).format(value);
  }

  private last(series: number[]): number {
    return series[series.length - 1] || 0;
  }

  // ────────────────────────────────────────────────────────
  // Time series
  // ────────────────────────────────────────────────────────

  private parseDate(date: string | undefined): Date | null {
    if (!date) return null;
    const d = new Date(date.length <= 10 ? `${date}T00:00:00` : date);
    return isNaN(d.getTime()) ? null : d;
  }

  /** 12 monthly buckets, oldest first, current month last. */
  private monthlySeries(items: { date: string | undefined; value: number }[], months = 12): number[] {
    const now = new Date();
    const buckets = new Array(months).fill(0);
    for (const item of items) {
      const d = this.parseDate(item.date);
      if (!d) continue;
      const diff = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
      const idx = months - 1 - diff;
      if (idx >= 0 && idx < months) buckets[idx] += item.value;
    }
    return buckets;
  }

  /** 12 weekly buckets (Mon-start), oldest first, current week last. */
  private weeklySeries(items: { date: string | undefined; value: number }[], weeks = 12): number[] {
    const startOfWeek = (d: Date) => {
      const x = new Date(d);
      const day = x.getDay();
      x.setDate(x.getDate() - (day === 0 ? 6 : day - 1));
      x.setHours(0, 0, 0, 0);
      return x;
    };
    const thisWeek = startOfWeek(new Date());
    const buckets = new Array(weeks).fill(0);
    for (const item of items) {
      const d = this.parseDate(item.date);
      if (!d) continue;
      const diff = Math.round((thisWeek.getTime() - startOfWeek(d).getTime()) / (7 * 86400000));
      const idx = weeks - 1 - diff;
      if (idx >= 0 && idx < weeks) buckets[idx] += item.value;
    }
    return buckets;
  }

  /** N daily buckets, oldest first, today last. */
  private dailySeries(items: { date: string | undefined; value: number }[], days = 12): number[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = new Array(days).fill(0);
    for (const item of items) {
      const d = this.parseDate(item.date);
      if (!d) continue;
      d.setHours(0, 0, 0, 0);
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
      const idx = days - 1 - diff;
      if (idx >= 0 && idx < days) buckets[idx] += item.value;
    }
    return buckets;
  }

  private cumulative(series: number[]): number[] {
    let sum = 0;
    return series.map(v => (sum += v));
  }

  /**
   * Change across the last two buckets. Null when there is nothing real to compare; "New" when the
   * previous bucket was empty (a "+100%" off a zero base says nothing).
   */
  private delta(series: number[], inverted = false, period: Delta['period'] = 'month'): Delta | null {
    if (series.length < 2) return null;
    const curr = series[series.length - 1];
    const prev = series[series.length - 2];
    if (prev === 0) {
      return curr === 0 ? null : { label: 'New', direction: 'up', inverted, period };
    }
    const pct = Math.round(((curr - prev) / Math.abs(prev)) * 100);
    return {
      label: `${Math.min(Math.abs(pct), 999)}%`,
      direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
      inverted,
      period
    };
  }

  /**
   * Line + closed area path for a series. Both are precomputed here rather than called from
   * the template, so change detection never re-walks the data to redraw an unchanged chart.
   */
  private spark(values: number[], w: number, h: number): Spark {
    const trimmed = this.trimLeadingZeros(values);
    if (trimmed.length < 2) return { line: '', area: '' };
    const pad = 2;
    const max = Math.max(...trimmed, 0);
    const min = Math.min(...trimmed, 0);
    // A flat series (all zeros, or one constant) is not a trend — draw nothing rather than a dead line.
    if (max === min) return { line: '', area: '' };
    const range = max - min;
    const step = w / (trimmed.length - 1);
    const y = (v: number) => pad + (h - pad * 2) - ((v - min) / range) * (h - pad * 2);

    const line = trimmed
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${y(v).toFixed(1)}`)
      .join(' ');
    return { line, area: `${line} L${w},${h} L0,${h} Z` };
  }

  /**
   * Drops leading zero-only buckets (bar one, kept as a baseline anchor) so a series that's
   * mostly empty because activity only started recently doesn't plot as a flat plateau
   * punctured by a single distorted spike.
   */
  private trimLeadingZeros(values: number[]): number[] {
    const firstNonZero = values.findIndex(v => v !== 0);
    if (firstNonZero <= 0) return values;
    return values.slice(firstNonZero - 1);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };

  /** The catalog tiles this instance is in charge of. */
  private scoped = computed(() => { const k = this.kinds(); return k ? CATALOG.filter(t => k.includes(t.kind)) : CATALOG; });
  /** Display order of this instance's tiles, as the grid wants it. */
  protected gridOrder = computed(() => { const mine = new Set(this.scoped().map(t => t.id)); return this.layout().filter(id => mine.has(id)); });

  protected deltaText(d: Delta): string { const dir = this.dirOf(d); return dir === 'good' ? 'text-conf-high' : dir === 'bad' ? 'text-danger' : 'text-secondary'; }
  protected toneText(tone: Tone): string { return tone === 'rose' ? 'text-danger' : tone === 'amber' ? 'text-conf-mid' : 'text-secondary'; }
  protected toneDot(tone: Tone): string { return tone === 'rose' ? 'bg-danger' : tone === 'amber' ? 'bg-conf-mid' : 'bg-bar-dark'; }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'overview.customize': on => this.state.isCustomizing.set(!!on),
    'overview.layout.reset': () => this.reset(),
    'overview.tile': (name, show) => {
      const wanted = normalize(String(name ?? ''));
      const names = (t: TileDef) => [normalize(this.t(t.title)), normalize(this.i18n.t(t.title)), normalize(t.id.replace(/^kpi:/, '').replace(/-/g, ' '))];
      const tile = CATALOG.find(t => names(t).includes(wanted)) ?? CATALOG.find(t => names(t).some(n => n.includes(wanted)));
      if (!wanted || !tile) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      if (this.layout().includes(tile.id) !== !!show) this.toggle(tile.id);
    },
    'overview.focus.run': title => {
      const wanted = normalize(String(title ?? ''));
      const all = this.focusLists().flat();
      const item = wanted ? all.find(i => normalize(i.title) === wanted) ?? all.find(i => normalize(i.title).includes(wanted)) : this.todayItems()[0];
      if (!item) throw new VoiceError('nx.voice.notFound', { name: String(title ?? '') });
      item.action();
    },
    'overview.queue': (which, priority) => {
      const q = which === 'tickets' ? this.ticketQueue() : this.taskQueue();
      if (priority) q.filter(String(priority)); else void q.open();
    },
    'overview.deal.top': () => {
      const top = this.topDeals()[0];
      if (!top) throw new VoiceError('nx.msc.board.pipeline.none');
      this.openDeal(top.id);
    },
  }));
}
