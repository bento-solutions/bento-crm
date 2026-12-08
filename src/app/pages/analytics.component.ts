import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { KpiCardComponent, KpiDelta } from '../kit/kpi-card.component';
import { RangeTabsComponent } from '../kit/range-tabs.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { ToggleComponent } from '../kit/toggle.component';
import { ScenarioChartComponent } from '../kit/scenario-chart.component';
import { DialogComponent } from '../kit/dialog.component';
import { EmptyComponent } from '../kit/pending.component';
import { IconComponent } from '../kit/icon.component';
import { compact, integer, moneyParts, ratio } from '../kit/money';
import { KpiKey, OverviewStore } from './overview/overview.store';
import { Assumption, RANGE_DAYS, ScenarioStore } from './analytics/scenario.store';
import { SalesPerformanceComponent } from './analytics/sales-performance.component';
import { Customers360Component } from './analytics/customers-360.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const BASE = '__base';
interface Kpi { key: KpiKey; value: string; label: string; delta: KpiDelta | null }
interface AssumptionForm { id: string; label: string; out: string; amount: number | null; kind: string; start: string; note: string }
const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Analytics: the scenario planner of screenshot 5, on the real 90-day cash forecast. */
@Component({
  selector: 'app-analytics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PageComponent, KpiCardComponent, RangeTabsComponent, SegmentedComponent, ToggleComponent, ScenarioChartComponent, DialogComponent, EmptyComponent, IconComponent, TranslatePipe, SalesPerformanceComponent, Customers360Component],
  template: `
    <app-page [label]="heroLabel() | translate" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="busy() && planner()" [split]="planner()">
      @if (tab() === 'sales') {
        <app-sales-performance />
      } @else if (tab() === 'customers360') {
        <app-customers-360 />
      } @else if (!finance()) {
        <app-empty icon="lock" [title]="'nx.planner.noAccess.title' | translate" [text]="'nx.planner.noAccess.text' | translate" />
      } @else {
        <section class="card-white flex flex-1 flex-col px-5 pb-4 pt-5">
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <h2 class="card-title">{{ chartTitle() }}</h2>
              <p class="card-desc mt-1">{{ chartDesc() }}</p>
            </div>
            <app-range-tabs [options]="ranges" [(value)]="range" />
          </div>
          @if (days().length > 1) {
            <app-scenario-chart class="mt-auto pt-6" [days]="days()" [markIndex]="mark().index" [darkFrom]="mark().from" [darkTo]="mark().to"
              [markTitle]="mark().title" [markChip]="mark().chip" [xLabels]="xLabels()" [tickFormat]="tick" [ariaLabel]="chartTitle()" />
          } @else if (!busy()) {
            <p class="card-desc m-auto py-16">{{ 'nx.planner.noForecast' | translate }}</p>
          }
        </section>
      }

      @if (planner() && finance()) {
        <ng-container aside>
          <section class="card flex flex-1 flex-col px-5 pb-5 pt-6">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="card-title">{{ 'nx.planner.assumptions' | translate }}</h2>
                <p class="mt-1 text-[11px] text-secondary">{{ 'nx.planner.assumptionsHint' | translate }}</p>
              </div>
              @if (scn.selected()) {
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openScenario(true)" [attr.aria-label]="'nx.planner.editScenario' | translate"><app-icon name="tune" [size]="16" /></button>
              }
            </div>
            <app-segmented class="mt-4" [options]="segments()" [value]="segment()" (valueChange)="pickSegment($event)" />
            <div class="mt-2 grid grid-cols-1 gap-1 min-[560px]:grid-cols-2">
              @for (a of assumptions(); track a.id) {
                <div class="tile flex min-h-[88px] items-start justify-between gap-3 px-5 py-4">
                  <button type="button" class="min-w-0 border-0 bg-transparent p-0 text-start" (click)="openAssumption(a)">
                    <span class="block truncate text-[13px] font-semibold">{{ a.label }}</span>
                    <span class="num mt-2 block text-[13px]" [class]="a.amount < 0 ? 'text-danger' : 'text-black'">{{ amountText(a) }}</span>
                    <span class="mt-0.5 block truncate text-[10px] text-secondary">{{ a.note || startText(a) }}</span>
                  </button>
                  <app-toggle class="mt-3" [checked]="a.enabled" (checkedChange)="scn.toggleAssumption(a.id, $event)" [label]="a.label" />
                </div>
              }
            </div>
            <button type="button" (click)="scn.selected() ? openAssumption(null) : openScenario(false)"
              class="mt-1 grid min-h-[64px] flex-1 place-items-center rounded-[14px] border border-dashed border-bar bg-transparent text-[12px] text-secondary">
              + {{ (scn.selected() ? 'nx.planner.addAssumption' : 'nx.planner.addScenario') | translate }}
            </button>
            <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p class="flex items-center gap-2.5 text-[11px] text-secondary">
                <span class="chip chip-neutral num bg-bar-pale font-semibold text-black">{{ 'nx.planner.count' | translate: { n: active(), total: assumptions().length } }}</span>
                {{ 'nx.planner.activeHint' | translate: { n: active() } }}
              </p>
              <div class="flex gap-1">
                <button type="button" class="btn btn-white" [disabled]="!scn.dirty()" (click)="save()">{{ 'nx.planner.save' | translate }}</button>
                <button type="button" class="btn btn-black" [disabled]="scn.applied() === (scn.selected()?.id ?? null) && !scn.dirty()" (click)="apply()">{{ 'nx.planner.apply' | translate }}</button>
              </div>
            </div>
          </section>
        </ng-container>
      }
      @if (planner() && finance()) {
        <div below class="mt-2 grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          @for (k of kpis(); track k.key) {
            <app-kpi-card [value]="k.value" [label]="k.label" [delta]="k.delta" [tall]="true" [selectable]="true" [selected]="picked() === k.key" [loading]="busy()" (pick)="picked.set(k.key)" />
          }
        </div>
      }
    </app-page>

    <app-dialog [open]="scenarioOpen()" [title]="(scenarioEdit() ? 'nx.planner.editScenario' : 'nx.planner.addScenario') | translate" [closeLabel]="'nx.common.close' | translate" (closed)="scenarioOpen.set(false)">
      <form class="card grid gap-3 p-4" (ngSubmit)="submitScenario()">
        <label><span class="field-label">{{ 'nx.planner.scenarioName' | translate }}</span>
          <input class="field" name="name" [(ngModel)]="sName" required maxlength="40" /></label>
        <label><span class="field-label">{{ 'nx.planner.floor' | translate: { currency: currency() } }}</span>
          <input class="field num" name="floor" type="number" [(ngModel)]="sFloor" /></label>
        <div class="mt-1 flex justify-between gap-2">
          @if (scenarioEdit()) { <button type="button" class="btn btn-white text-danger" (click)="removeScenario()">{{ 'nx.common.delete' | translate }}</button> } @else { <span></span> }
          <button type="submit" class="btn btn-black" [disabled]="!sName.trim()">{{ 'nx.common.save' | translate }}</button>
        </div>
      </form>
    </app-dialog>

    <app-dialog [open]="!!form()" [title]="(form()?.id ? 'nx.planner.editAssumption' : 'nx.planner.addAssumption') | translate" [closeLabel]="'nx.common.close' | translate" (closed)="form.set(null)">
      @if (form(); as f) {
        <form class="card grid gap-3 p-4" (ngSubmit)="submitAssumption()">
          <label><span class="field-label">{{ 'nx.planner.a.label' | translate }}</span>
            <input class="field" name="label" [(ngModel)]="f.label" required maxlength="40" /></label>
          <app-segmented [onWhite]="false" [options]="directions()" [(value)]="f.out" />
          <div class="grid grid-cols-2 gap-3">
            <label><span class="field-label">{{ 'nx.planner.a.amount' | translate: { currency: currency() } }}</span>
              <input class="field num" name="amount" type="number" min="0" step="any" [(ngModel)]="f.amount" required /></label>
            <label><span class="field-label">{{ 'nx.planner.a.start' | translate }}</span>
              <input class="field num" name="start" type="date" [(ngModel)]="f.start" required /></label>
          </div>
          <app-segmented [options]="kinds()" [(value)]="f.kind" />
          <label><span class="field-label">{{ 'nx.planner.a.note' | translate }}</span>
            <input class="field" name="note" [(ngModel)]="f.note" maxlength="60" /></label>
          <div class="mt-1 flex justify-between gap-2">
            @if (f.id) { <button type="button" class="btn btn-white text-danger" (click)="removeAssumption(f.id)">{{ 'nx.common.delete' | translate }}</button> } @else { <span></span> }
            <button type="submit" class="btn btn-black" [disabled]="!f.label.trim() || !f.amount || !f.start">{{ 'nx.common.save' | translate }}</button>
          </div>
        </form>
      }
    </app-dialog>
  `,
})
export class AnalyticsComponent {
  protected store = inject(OverviewStore);
  protected scn = inject(ScenarioStore);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  private params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected planner = toSignal(this.route.queryParamMap.pipe(map(q => { const t = q.get('tab'); return t !== 'sales' && t !== 'customers360'; })), { initialValue: true });
  /** The sub-tab of the page: the planner, or one of the two tabs carried over from bento-crm's Analytics. */
  protected tab = computed<'planner' | 'sales' | 'customers360'>(() => { const t = this.params().get('tab'); return t === 'sales' || t === 'customers360' ? t : 'planner'; });
  protected finance = this.store.financeFeed;
  protected busy = computed(() => !this.store.loaded());
  protected currency = computed(() => this.state.globalCurrency());

  protected readonly ranges = ['1m', '3m', '6m', '1y', 'All'];
  protected range = signal('3m');
  protected picked = signal<KpiKey>('ratio');
  protected segment = computed(() => this.scn.selected()?.id ?? BASE);

  protected scenarioOpen = signal(false);
  protected scenarioEdit = signal(false);
  protected sName = '';
  protected sFloor: number | null = 0;
  protected form = signal<AssumptionForm | null>(null);

  constructor() {
    // Voice commands of the planner (voice/commands/analytics.commands.ts) act through these.
    inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
      'analytics.range': v => this.range.set(String(v)),
      'analytics.kpi': k => this.picked.set(k as KpiKey),
      'analytics.scenario.create': (name, floor) => this.scn.addScenario(String(name), Number(floor) || 0),
      'analytics.scenario.select': name => {
        const wanted = normalize(String(name));
        const s = wanted ? this.scn.scenarios().find(x => normalize(x.name) === wanted) ?? this.scn.scenarios().find(x => normalize(x.name).includes(wanted)) : null;
        if (wanted && !s) throw new VoiceError('nx.voice.notFound', { name: String(name) });
        this.scn.selectedId.set(s?.id ?? '');
      },
      'analytics.assumption.open': () => (this.scn.selected() ? this.openAssumption(null) : this.openScenario(false)),
      'analytics.assumption.toggle': (label, on) => {
        const wanted = normalize(String(label));
        const a = this.assumptions().find(x => normalize(x.label) === wanted) ?? this.assumptions().find(x => normalize(x.label).includes(wanted));
        if (!a) throw new VoiceError('nx.voice.notFound', { name: String(label) });
        this.scn.toggleAssumption(a.id, !!on);
      },
      'analytics.scenario.save': () => this.save(),
      'analytics.scenario.apply': () => this.apply(),
    }));
    effect(() => { if (this.state.currentUserStatus() !== 'pending') this.store.load(); });
    // Sales performance and Customer 360 read the shared state; its loaders are idempotent.
    effect(() => {
      if (this.planner() || this.state.currentUserStatus() === 'pending') return;
      this.state.loadDeals(); this.state.loadPartners(); this.state.loadProposals(); this.state.loadTasks(); this.state.loadTickets(); this.state.loadInvoices();
    });
    // "Add scenario" on the Overview lands here with ?new=1.
    effect(() => {
      if (this.params().get('new') && this.finance()) {
        this.openScenario(false);
        void this.router.navigate([], { relativeTo: this.route, queryParams: { new: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
    });
  }

  private t = (key: string, params?: Record<string, string | number>) => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  private date = (iso: string, withYear = false) => new Date(iso + 'T00:00:00').toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  protected tick = (v: number) => compact(v);

  protected segments = computed<SegOption[]>(() => [...this.scn.scenarios().map(s => ({ value: s.id, label: s.name })), { value: BASE, label: this.t('nx.planner.baseCase') }]);
  protected assumptions = computed(() => this.scn.selected()?.assumptions ?? []);
  protected active = computed(() => this.assumptions().filter(a => a.enabled).length);
  protected directions = computed<SegOption[]>(() => [{ value: 'out', label: this.t('nx.planner.a.out') }, { value: 'in', label: this.t('nx.planner.a.in') }]);
  protected kinds = computed<SegOption[]>(() => [{ value: 'MONTHLY', label: this.t('nx.planner.a.monthly') }, { value: 'ONE_OFF', label: this.t('nx.planner.a.once') }]);

  protected days = computed(() => this.scn.series(RANGE_DAYS[this.range()] ?? 90, this.scn.selected()));

  protected chartTitle = computed(() => this.scn.selected() ? this.t('nx.planner.chartTitle', { name: this.scn.selected()!.name }) : this.t('nx.planner.chartTitleBase'));
  protected chartDesc = computed(() => {
    const d = this.days();
    const estimated = d.some(p => p.estimated);
    return d.length ? this.t(estimated ? 'nx.planner.chartDescEstimated' : 'nx.planner.chartDesc', { from: this.date(d[0].date), to: this.date(d[d.length - 1].date, true) }) : '';
  });
  protected xLabels = computed(() => {
    const d = this.days();
    if (d.length < 2) return [];
    return Array.from({ length: 7 }, (_, i) => this.date(d[Math.round((i * (d.length - 1)) / 6)].date));
  });

  /** The tag: the first day the scenario falls under its floor, otherwise the lowest day. */
  protected mark = computed(() => {
    const d = this.days(), s = this.scn.selected();
    if (d.length < 2) return { index: -1, from: -1, to: -1, title: '', chip: '' };
    if (s) {
      const from = d.findIndex(p => p.scenario < s.floor);
      if (from >= 0) {
        let to = from;
        while (to + 1 < d.length && d[to + 1].scenario < s.floor) to++;
        return { index: from, from, to, title: this.t('nx.planner.floorBreached'), chip: this.date(d[from].date) };
      }
    }
    let low = 0;
    d.forEach((p, i) => { if (p.scenario < d[low].scenario) low = i; });
    return { index: low, from: -1, to: -1, title: this.t('nx.planner.lowest'), chip: this.date(d[low].date) };
  });

  /** Days until the selected scenario runs out of cash within a year, else the burn-based runway. */
  private scenarioRunway = computed<number | null>(() => {
    const s = this.scn.selected();
    if (!s) return null;
    const i = this.scn.series(366, s).findIndex(p => p.scenario <= 0);
    return i >= 0 ? i : null;
  });

  protected kpis = computed<Kpi[]>(() => {
    const s = this.store;
    const run = this.scenarioRunway() ?? s.runwayDays();
    const cr = s.cashRatio();
    return [
      { key: 'runway', value: run === null ? '—' : Number.isFinite(run) ? integer(run) : '∞', label: this.t('nx.kpi.runway'), delta: s.runwayDelta() },
      { key: 'receivables', value: compact(s.receivables()), label: this.t('nx.kpi.receivables'), delta: null },
      { key: 'overdue', value: integer(s.overdueInvoices()), label: this.t('nx.kpi.overdue'), delta: s.overdueDelta() },
      { key: 'ratio', value: cr === null ? '—' : ratio(cr) + 'x', label: this.t('nx.kpi.cashRatio'), delta: null },
    ];
  });

  protected hero = computed(() => {
    if (this.tab() === 'sales') return moneyParts(this.state.salesThisMonth(), this.currency());
    if (this.tab() === 'customers360') { const n = this.state.customers().length; return { figure: integer(n), trailing: ' ' + this.t(n === 1 ? 'nx.msc.c360.customer' : 'nx.msc.c360.customers') }; }
    if (!this.finance()) return { figure: this.t('nx.pill.planner'), trailing: '' };
    const k = this.kpis().find(x => x.key === this.picked()) ?? this.kpis()[3];
    return { figure: k.label, trailing: ' ' + k.value };
  });

  protected heroLabel = computed(() => this.tab() === 'sales' ? 'nx.msc.sales.salesThisMonth' : this.tab() === 'customers360' ? 'nx.pill.customers360' : 'nx.planner.label');

  protected amountText(a: Assumption): string {
    const sign = a.amount < 0 ? '−' : '+';
    return `${sign}${integer(Math.abs(a.amount))} ${this.currency()} ${this.t(a.kind === 'MONTHLY' ? 'nx.planner.perMonth' : 'nx.planner.once')}`;
  }
  protected startText(a: Assumption): string { return this.t('nx.planner.from', { date: this.date(a.start, true) }); }

  protected pickSegment(v: string): void { this.scn.selectedId.set(v === BASE ? '' : v); }

  protected openScenario(edit: boolean): void {
    const s = edit ? this.scn.selected() : null;
    this.scenarioEdit.set(!!s);
    this.sName = s?.name ?? '';
    this.sFloor = s?.floor ?? 0;
    this.scenarioOpen.set(true);
  }
  protected submitScenario(): void {
    const name = this.sName.trim();
    if (!name) return;
    const floor = Number(this.sFloor) || 0;
    const s = this.scn.selected();
    if (this.scenarioEdit() && s) this.scn.updateScenario(s.id, { name, floor }); else this.scn.addScenario(name, floor);
    this.scenarioOpen.set(false);
  }
  protected async removeScenario(): Promise<void> {
    const s = this.scn.selected();
    if (!s) return;
    this.scenarioOpen.set(false);
    if (await this.confirm.ask({ title: this.t('nx.planner.deleteScenario'), message: s.name, confirmLabel: this.t('nx.common.delete'), danger: true })) {
      this.scn.removeScenario(s.id);
      this.scn.save();
    }
  }

  protected openAssumption(a: Assumption | null): void {
    this.form.set(a
      ? { id: a.id, label: a.label, out: a.amount < 0 ? 'out' : 'in', amount: Math.abs(a.amount), kind: a.kind, start: a.start, note: a.note }
      : { id: '', label: '', out: 'out', amount: null, kind: 'MONTHLY', start: today(), note: '' });
  }
  protected submitAssumption(): void {
    const f = this.form();
    if (!f || !f.label.trim() || !f.amount || !f.start) return;
    const amount = Math.abs(Number(f.amount)) * (f.out === 'out' ? -1 : 1);
    const prev = this.assumptions().find(a => a.id === f.id);
    this.scn.upsertAssumption({ id: f.id || undefined, label: f.label.trim(), amount, kind: f.kind === 'ONE_OFF' ? 'ONE_OFF' : 'MONTHLY', start: f.start, note: f.note.trim(), enabled: prev?.enabled ?? true });
    this.form.set(null);
  }
  protected removeAssumption(id: string): void { this.scn.removeAssumption(id); this.form.set(null); }

  protected save(): void { this.scn.save(); }
  protected apply(): void { this.scn.save(); this.scn.apply(this.scn.selected()?.id ?? null); }
}
