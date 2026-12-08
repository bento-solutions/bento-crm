import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CrmStateService } from '../../services/crm-state.service';
import { OverviewStore } from '../overview/overview.store';

export interface Assumption {
  id: string;
  label: string;
  /** Signed: negative is money out. */
  amount: number;
  kind: 'MONTHLY' | 'ONE_OFF';
  /** First day it applies (ISO date). */
  start: string;
  note: string;
  enabled: boolean;
}
export interface Scenario { id: string; name: string; floor: number; assumptions: Assumption[] }
export interface DayPoint { date: string; base: number; scenario: number; estimated: boolean }

interface Saved { scenarios: Scenario[]; applied: string | null }

const num = (v: number | null | undefined): number => Number(v) || 0;
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const uid = (): string => Math.random().toString(36).slice(2, 10);
export const RANGE_DAYS: Record<string, number> = { '1m': 30, '3m': 90, '6m': 182, '1y': 365, 'All': 366 };

/**
 * Scenario planner state. The base case is the server's 90-day cash forecast (GET /bank/dashboard);
 * scenarios and their assumptions are kept in this browser, per organisation and user, because the
 * API has nowhere to store them yet (PLAN.md 1.3, item 7).
 */
@Injectable({ providedIn: 'root' })
export class ScenarioStore {
  private state = inject(CrmStateService);
  private overview = inject(OverviewStore);

  readonly scenarios = signal<Scenario[]>([]);
  readonly applied = signal<string | null>(null);
  readonly selectedId = signal<string>('');
  /** True when the in-memory scenarios differ from what is stored. */
  readonly dirty = signal(false);
  private loadedKey = '';

  private key = computed(() => `bento_next_scenarios:${this.state.organization().id || 'org'}:${this.state.currentUserId() || 'user'}`);

  constructor() {
    effect(() => {
      const key = this.key();
      if (key === this.loadedKey) return;
      this.loadedKey = key;
      let saved: Saved = { scenarios: [], applied: null };
      try { saved = { ...saved, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { /* unreadable storage: start empty */ }
      const list = Array.isArray(saved.scenarios) ? saved.scenarios : [];
      this.scenarios.set(list);
      this.applied.set(saved.applied && list.some(s => s.id === saved.applied) ? saved.applied : null);
      this.selectedId.set(list[0]?.id ?? '');
      this.dirty.set(false);
    });
  }

  readonly selected = computed(() => this.scenarios().find(s => s.id === this.selectedId()) ?? null);
  readonly appliedScenario = computed(() => this.scenarios().find(s => s.id === this.applied()) ?? null);

  save(): void {
    try { localStorage.setItem(this.key(), JSON.stringify({ scenarios: this.scenarios(), applied: this.applied() } satisfies Saved)); } catch { /* private mode */ }
    this.dirty.set(false);
  }

  addScenario(name: string, floor: number): void {
    const s: Scenario = { id: uid(), name, floor, assumptions: [] };
    this.scenarios.update(l => [...l, s]);
    this.selectedId.set(s.id);
    this.dirty.set(true);
  }
  updateScenario(id: string, patch: Partial<Pick<Scenario, 'name' | 'floor'>>): void {
    this.scenarios.update(l => l.map(s => s.id === id ? { ...s, ...patch } : s));
    this.dirty.set(true);
  }
  removeScenario(id: string): void {
    this.scenarios.update(l => l.filter(s => s.id !== id));
    if (this.applied() === id) this.applied.set(null);
    if (this.selectedId() === id) this.selectedId.set(this.scenarios()[0]?.id ?? '');
    this.dirty.set(true);
  }
  upsertAssumption(a: Omit<Assumption, 'id'> & { id?: string }): void {
    const sid = this.selectedId();
    this.scenarios.update(l => l.map(s => s.id !== sid ? s : {
      ...s, assumptions: a.id ? s.assumptions.map(x => x.id === a.id ? { ...x, ...a, id: x.id } : x) : [...s.assumptions, { ...a, id: uid() }],
    }));
    this.dirty.set(true);
  }
  removeAssumption(id: string): void {
    const sid = this.selectedId();
    this.scenarios.update(l => l.map(s => s.id !== sid ? s : { ...s, assumptions: s.assumptions.filter(x => x.id !== id) }));
    this.dirty.set(true);
  }
  toggleAssumption(id: string, enabled: boolean): void {
    const sid = this.selectedId();
    this.scenarios.update(l => l.map(s => s.id !== sid ? s : { ...s, assumptions: s.assumptions.map(x => x.id === id ? { ...x, enabled } : x) }));
    this.dirty.set(true);
  }
  apply(id: string | null): void {
    this.applied.set(id);
    this.save();
  }

  /** Net effect of a scenario's enabled assumptions on one day. */
  private effectOn(s: Scenario | null, day: Date, dayIso: string): number {
    if (!s) return 0;
    let sum = 0;
    for (const a of s.assumptions) {
      if (!a.enabled || !a.start || dayIso < a.start) continue;
      if (a.kind === 'ONE_OFF') { if (dayIso === a.start) sum += a.amount; continue; }
      // Monthly: on the start date's day of month, or the last day of a shorter month.
      const dom = Number(a.start.slice(8, 10));
      const last = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
      if (day.getDate() === Math.min(dom, last)) sum += a.amount;
    }
    return sum;
  }

  /**
   * Daily closing cash for `days` days: the forecast's dated items for the first 90 days, then an
   * estimate from the recurring monthly costs and recurring invoices the forecast already knows.
   */
  series(days: number, scenario: Scenario | null): DayPoint[] {
    const fc = this.overview.dash()?.forecast;
    if (!fc) return [];
    const start = fc.from ? new Date(fc.from + 'T00:00:00') : new Date();
    const perDay = new Map<string, number>();
    let lastItem = '';
    let recurringIn = 0;
    for (const it of fc.items ?? []) {
      const d = it.date.slice(0, 10);
      perDay.set(d, (perDay.get(d) ?? 0) + num(it.amount));
      if (d > lastItem) lastItem = d;
      if (it.kind === 'RECURRING_INVOICE') recurringIn += num(it.amount);
    }
    const horizonEnd = new Date(start); horizonEnd.setDate(start.getDate() + 90);
    const monthlyCost = (fc.recurringMonthly ?? []).reduce((s, c) => s + Math.abs(num(c.amount)), 0);
    const monthlyIn = recurringIn / 3; // recurring invoices seen in the 90-day window, per month

    const out: DayPoint[] = [];
    let base = num(fc.startBalance) + this.overview.cashOnHand();
    let scen = base;
    for (let i = 0; i < days; i++) {
      const day = new Date(start); day.setDate(start.getDate() + i);
      const key = iso(day);
      const estimated = day > horizonEnd;
      let delta = 0;
      if (!estimated) delta = perDay.get(key) ?? 0;
      else if (day.getDate() === 1) delta = monthlyIn - monthlyCost;
      base += delta;
      scen += delta + this.effectOn(scenario, day, key);
      out.push({ date: key, base, scenario: scen, estimated });
    }
    return out;
  }

  /** What the applied scenario adds to cash 30 days out (for the Overview hero). */
  readonly appliedDelta30 = computed(() => {
    const s = this.appliedScenario();
    if (!s) return 0;
    const pts = this.series(31, s);
    const last = pts[pts.length - 1];
    return last ? last.scenario - last.base : 0;
  });
}
