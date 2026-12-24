import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CheckKind, ComplianceApi, ComplianceCheck, ComplianceReference, ComplianceReport } from '../../services/domains/compliance.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { monthOf, shiftMonth } from './leave-core';
import { SeverityFilter, confirmedCount, gap, groupByKind, referenceTone, severityTone } from './compliance-core';

/** Checks whose figures are amounts (the others are hours or days). */
const MONEY: CheckKind[] = ['SMIG'];

/**
 * HR → Compliance (HR plan step 7): the month checked against Moroccan labour law. The SMIG prorated for part time,
 * the annual overtime quota (80 h, 100 h after consulting the staff representatives) and the 10-hour day, negative
 * leave balances, and the data the payslip must show. Each finding gives its legal reference; the references
 * themselves are listed with their source and whether an official text confirmed them.
 */
@Component({
  selector: 'app-hr-compliance',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="'' + (report()?.errors ?? 0)" [label]="'nx.cmp.kpi.errors' | translate" [loading]="loading()" [clickable]="true"
                    [selected]="filter() === 'ERROR'" (pick)="toggle('ERROR')" />
      <app-kpi-card [value]="'' + (report()?.warnings ?? 0)" [label]="'nx.cmp.kpi.warnings' | translate" [loading]="loading()" [clickable]="true"
                    [selected]="filter() === 'WARNING'" (pick)="toggle('WARNING')" />
      <app-kpi-card [value]="'' + (report()?.employees ?? 0)" [label]="'nx.cmp.kpi.employees' | translate" [loading]="loading()" />
      <app-kpi-card [value]="confirmed() + ' / ' + (report()?.references?.length ?? 0)" [label]="'nx.cmp.kpi.references' | translate" [loading]="loading()" />
    </div>

    <section class="card grid gap-3 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex items-center gap-1">
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(-1)" [attr.aria-label]="'nx.lv.cal.prev' | translate"><app-icon name="chevron_left" [size]="18" /></button>
          <input type="month" class="field num h-9 w-40" name="cp-month" [ngModel]="period()" (ngModelChange)="setPeriod($event)" [attr.aria-label]="'nx.lv.cal.month' | translate" />
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="moveMonth(1)" [attr.aria-label]="'nx.lv.cal.next' | translate"><app-icon name="chevron_right" [size]="18" /></button>
        </div>
        <app-segmented class="ms-auto w-full min-[700px]:w-[420px]" [onWhite]="true" [options]="filterOptions()" [value]="filter()" (valueChange)="filter.set($any($event))" />
      </div>
      <p class="text-[12px] text-secondary">{{ 'nx.cmp.hint' | translate }}</p>

      @for (g of groups(); track g.kind) {
        <div class="grid gap-1">
          <div class="flex flex-wrap items-baseline gap-2 border-b border-line pb-1">
            <h3 class="text-[15px] font-semibold">{{ ('nx.cmp.kind.' + g.kind) | translate }}</h3>
            <span class="text-[12px] text-secondary">{{ ('nx.cmp.kindHint.' + g.kind) | translate }}</span>
            <span class="ms-auto num text-[12px] text-secondary">{{ g.checks.length }}</span>
          </div>
          @for (c of g.checks; track $index) {
            <div class="grid items-start gap-x-3 gap-y-0.5 rounded-lg px-2 py-2 hover:bg-tile min-[800px]:grid-cols-[6.5rem_14rem_1fr]">
              <span [class]="'chip justify-self-start chip-' + tone(c.severity)">{{ ('nx.cmp.sev.' + c.severity) | translate }}</span>
              <span class="truncate text-[14px] font-medium">{{ c.employeeName || (('nx.cmp.who.' + g.kind) | translate) }}</span>
              <span class="text-[13px]">{{ message(c) }}
                @if (c.ref) { <span class="block text-[12px] text-secondary">{{ c.ref }}</span> }</span>
            </div>
          }
        </div>
      } @empty {
        @if (!loading()) {
          <app-empty-state icon="verified" [onWhite]="true" [compact]="true" [title]="(filter() === 'ALL' ? 'nx.cmp.clean' : 'nx.cmp.cleanFilter') | translate"
                           [text]="'nx.cmp.cleanText' | translate: { month: monthLabel() }" />
        }
      }
    </section>

    <!-- The references every check reads, with their official source. -->
    <section class="card grid gap-2 p-4" id="cp-references">
      <h3 class="text-[15px] font-semibold">{{ 'nx.cmp.references' | translate }}</h3>
      <p class="text-[12px] text-secondary">{{ 'nx.cmp.referencesHint' | translate }}</p>
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'nx.cmp.col.reference' | translate }}</th><th class="text-end">{{ 'nx.cmp.col.value' | translate }}</th>
            <th>{{ 'nx.cmp.col.status' | translate }}</th><th>{{ 'nx.cmp.col.source' | translate }}</th>
          </tr></thead>
          <tbody>
            @for (r of report()?.references ?? []; track r.code) {
              <tr>
                <td class="font-medium">{{ ('nx.cmp.ref.' + r.code) | translate }}</td>
                <td class="t-num">{{ refValue(r) }}</td>
                <td><span [class]="'chip chip-' + refTone(r)">{{ ('nx.cmp.status.' + r.status) | translate }}</span></td>
                <td class="max-w-[520px] text-[12px] text-secondary">{{ r.sourceRef || '—' }}
                  @if (r.sourceUrl) { <a class="ms-1 underline" [href]="r.sourceUrl" target="_blank" rel="noopener">{{ 'nx.cmp.openSource' | translate }}</a> }</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class HrComplianceComponent implements OnInit {
  private api = inject(ComplianceApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  loading = signal(true);
  report = signal<ComplianceReport | null>(null);
  period = signal(monthOf(new Date()));
  filter = signal<SeverityFilter>('ALL');

  groups = computed(() => groupByKind(this.report()?.checks ?? [], this.filter()));
  confirmed = computed(() => confirmedCount(this.report()?.references ?? []));
  filterOptions = computed<SegOption[]>(() => (['ALL', 'ERROR', 'WARNING', 'INFO'] as SeverityFilter[])
    .map(f => ({ value: f, label: this.i18n.t('nx.cmp.filter.' + f) })));

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.api.report(this.period()).subscribe({
      next: r => { this.loading.set(false); this.report.set(r); },
      error: e => { this.loading.set(false); this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); },
    });
  }

  setPeriod(p: string): void {
    if (!/^\d{4}-\d{2}$/.test(p ?? '') || p === this.period()) return;
    this.period.set(p);
    this.load();
  }

  moveMonth(n: number): void { this.setPeriod(shiftMonth(this.period(), n)); }

  toggle(f: SeverityFilter): void { this.filter.set(this.filter() === f ? 'ALL' : f); }

  monthLabel(): string {
    const [y, m] = this.period().split('-').map(Number);
    const lang = this.i18n.currentLang();
    return new Date(y, m - 1, 1).toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' });
  }

  /** The finding in words: the figures, the gap, the missing mentions. */
  message(c: ComplianceCheck): string {
    const money = MONEY.includes(c.kind);
    const fmt = (v: number | null | undefined) => (v == null ? '—' : money ? formatMoney(v) : this.num(v));
    const fields = (c.fields ?? []).map(f => this.i18n.t('nx.cmp.field.' + f)).join(', ');
    return this.i18n.t(`nx.cmp.msg.${c.kind}.${c.code}`, {
      value: fmt(c.value), limit: fmt(c.limit), gap: fmt(gap(c)), date: c.date ? shortDate(c.date) : '', fields,
    });
  }

  refValue(r: ComplianceReference): string {
    if (r.value == null) return '—';
    return r.unit === 'MAD' ? formatMoney(r.value) : r.unit === 'HOURS' ? this.num(r.value) + ' h' : this.num(r.value);
  }

  tone(s: ComplianceCheck['severity']): string { return severityTone(s); }
  refTone(r: ComplianceReference): string { return referenceTone(r); }

  private num(v: number): string {
    const lang = this.i18n.currentLang();
    return Number(v).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 2 });
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'compliance.errors': () => this.filter.set('ERROR'),
    'compliance.warnings': () => this.filter.set('WARNING'),
    'compliance.all': () => this.filter.set('ALL'),
    'compliance.previous': () => this.moveMonth(-1),
    'compliance.references': () => document.getElementById('cp-references')?.scrollIntoView({ behavior: 'smooth' }),
  }));
}
