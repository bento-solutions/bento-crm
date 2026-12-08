import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { CONTRACT_TYPES, ContractType, Employee, EmployeeRequest, PayrollApi } from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegOption, SegmentedComponent } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { integer } from '../../kit/money';

export type EmployeeFilter = 'active' | 'left' | 'all';

interface EmployeeForm {
  id?: string;
  firstName: string; lastName: string; cin: string; cnssNumber: string; jobTitle: string; department: string;
  contractType: ContractType; hireDate: string; exitDate: string; monthlyGross: number | null;
  costCenterId: string | null; email: string; phone: string; notes: string; dependents: number | null;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Payroll → Employees (new front end, bento-api V51): who works here, their contract, their cost
 * center and monthly gross salary. LEDGER_READ to see, LEDGER_WRITE to change.
 */
@Component({
  selector: 'app-payroll-employees',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, KpiCardComponent, SegmentedComponent, PaginatorComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
      <app-kpi-card [value]="count(stats().active)" [label]="'nx.pr.kpi.active' | translate" [loading]="loading()" />
      <app-kpi-card [value]="money(stats().gross)" [label]="'nx.pr.kpi.gross' | translate" [loading]="loading()" [selected]="true" />
      <app-kpi-card [value]="money(stats().average)" [label]="'nx.pr.kpi.average' | translate" [loading]="loading()" />
      <app-kpi-card [value]="count(stats().leftThisYear)" [label]="'nx.pr.kpi.left' | translate" [loading]="loading()" />
    </div>

    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-center gap-2 px-2">
        <input type="search" class="field h-9 min-w-0 flex-1 min-[640px]:max-w-72" [placeholder]="'nx.pr.search' | translate"
          [attr.aria-label]="'nx.pr.search' | translate" [ngModel]="query()" (ngModelChange)="query.set($event); page.set(0)" />
        <app-segmented class="min-w-[260px]" [onWhite]="true" [options]="filterOptions()" [value]="filter()" (valueChange)="setFilter($any($event))" />
        @if (canWrite()) {
          <button type="button" class="btn btn-black ms-auto" (click)="openForm()"><app-icon name="person_add" [size]="18" />{{ 'nx.pr.new' | translate }}</button>
        }
      </div>
      <div class="hscroll mt-2">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'nx.pr.col.name' | translate }}</th>
            <th>{{ 'nx.pr.col.contract' | translate }}</th>
            <th class="hidden min-[640px]:table-cell">{{ 'nx.pr.col.hired' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'nx.pr.col.costCenter' | translate }}</th>
            <th class="text-end">{{ 'nx.pr.col.gross' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (e of pageRows(); track e.id) {
              <tr>
                <td>
                  <div class="font-medium">{{ e.firstName }} {{ e.lastName }}</div>
                  <div class="text-[12px] text-secondary">{{ e.jobTitle || '—' }}@if (e.department) { · {{ e.department }} }</div>
                </td>
                <td class="whitespace-nowrap">
                  <span class="chip chip-neutral">{{ ('nx.pr.contract.' + e.contractType) | translate }}</span>
                  @if (!e.active) { <span class="chip chip-neg ms-1">{{ 'nx.pr.left' | translate: { date: date(e.exitDate) } }}</span> }
                  @else if (e.exitDate) { <span class="chip chip-neutral ms-1 text-conf-mid">{{ 'nx.pr.leaves' | translate: { date: date(e.exitDate) } }}</span> }
                </td>
                <td class="t-muted num hidden whitespace-nowrap min-[640px]:table-cell">{{ date(e.hireDate) }}</td>
                <td class="t-muted hidden min-[768px]:table-cell">{{ e.costCenterCode ? e.costCenterCode + ' · ' + e.costCenterName : '—' }}</td>
                <td class="t-num whitespace-nowrap">{{ money(e.monthlyGross) }}</td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openForm(e)" [attr.aria-label]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                    <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="remove(e)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6">
                @if (!loading()) {
                  <app-empty-state icon="badge" [title]="(employees().length ? 'nx.pr.noMatch' : 'nx.pr.emptyTitle') | translate" [text]="employees().length ? '' : ('nx.pr.emptyText' | translate)" />
                }
              </td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (shown().length > size()) {
        <app-paginator [total]="shown().length" [(page)]="page" [(size)]="size" [sizes]="[10, 25, 50]" />
      }
    </section>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.pr.editTitle' : 'nx.pr.new') | translate" [width]="680" [closeLabel]="'nx.pr.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.pr.f.firstName' | translate }} *</span>
            <input class="field" name="emp-first" maxlength="80" [(ngModel)]="f.firstName" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.lastName' | translate }} *</span>
            <input class="field" name="emp-last" maxlength="80" [(ngModel)]="f.lastName" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.jobTitle' | translate }}</span>
            <input class="field" name="emp-job" maxlength="120" [(ngModel)]="f.jobTitle" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.department' | translate }}</span>
            <input class="field" name="emp-dept" maxlength="80" [(ngModel)]="f.department" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.cin' | translate }}</span>
            <input class="field num uppercase" name="emp-cin" maxlength="20" [(ngModel)]="f.cin" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.cnss' | translate }}</span>
            <input class="field num" name="emp-cnss" maxlength="20" inputmode="numeric" [(ngModel)]="f.cnssNumber" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.contract' | translate }}</span>
            <select class="field" name="emp-contract" [(ngModel)]="f.contractType">
              @for (c of contracts; track c) { <option [ngValue]="c">{{ ('nx.pr.contract.' + c) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.gross' | translate }}</span>
            <input type="number" min="0" step="0.01" class="field num" name="emp-gross" [(ngModel)]="f.monthlyGross" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.dependents' | translate }}</span>
            <input type="number" min="0" max="6" step="1" class="field num" name="emp-dependents" [(ngModel)]="f.dependents" />
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.pr.f.dependentsHint' | translate }}</span></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.hireDate' | translate }} *</span>
            <input type="date" class="field num" name="emp-hire" [(ngModel)]="f.hireDate" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.exitDate' | translate }}</span>
            <input type="date" class="field num" name="emp-exit" [min]="f.hireDate" [(ngModel)]="f.exitDate" />
            @if (exitTooEarly(f)) { <span class="field-error mt-1 block">{{ 'nx.pr.f.exitTooEarly' | translate }}</span> }</label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.costCenter' | translate }}</span>
            <select class="field" name="emp-cc" [(ngModel)]="f.costCenterId">
              <option [ngValue]="null">—</option>
              @for (c of groups.costCenters(); track c.id) { <option [ngValue]="c.id">{{ c.code }} · {{ c.name }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.email' | translate }}</span>
            <input type="email" class="field" name="emp-email" maxlength="255" [(ngModel)]="f.email" /></label>
          <label class="block"><span class="field-label">{{ 'nx.pr.f.phone' | translate }}</span>
            <input type="tel" class="field num" name="emp-phone" maxlength="40" [(ngModel)]="f.phone" /></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.pr.f.notes' | translate }}</span>
            <textarea class="field h-auto py-2.5" name="emp-notes" rows="2" maxlength="2000" [(ngModel)]="f.notes"></textarea></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !valid(f)" (click)="save(f)">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class PayrollEmployeesComponent implements OnInit {
  private api = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private confirm = inject(ConfirmService);
  readonly groups = inject(LedgerGroupsStore);

  protected readonly contracts = CONTRACT_TYPES;
  employees = signal<Employee[]>([]);
  loading = signal(true);
  busy = signal(false);
  form = signal<EmployeeForm | null>(null);
  filter = signal<EmployeeFilter>('active');
  query = signal('');
  protected page = signal(0);
  protected size = signal(10);

  stats = computed(() => {
    const active = this.employees().filter(e => e.active);
    const gross = active.reduce((s, e) => s + (Number(e.monthlyGross) || 0), 0);
    const year = String(new Date().getFullYear());
    return {
      active: active.length, gross, average: active.length ? gross / active.length : 0,
      leftThisYear: this.employees().filter(e => !e.active && e.exitDate?.startsWith(year)).length,
    };
  });

  filterOptions = computed<SegOption[]>(() => {
    const all = this.employees();
    return [
      { value: 'active', label: this.i18n.t('nx.pr.filter.active'), count: all.filter(e => e.active).length },
      { value: 'left', label: this.i18n.t('nx.pr.filter.left'), count: all.filter(e => !e.active).length },
      { value: 'all', label: this.i18n.t('nx.pr.filter.all'), count: all.length },
    ];
  });

  shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.employees().filter(e => (f === 'all' || (f === 'active') === e.active) && (!q || [e.firstName, e.lastName,
      e.jobTitle, e.department, e.cin, e.costCenterCode].some(v => v?.toLowerCase().includes(q))));
  });
  pageRows = computed(() => this.shown().slice(this.page() * this.size(), (this.page() + 1) * this.size()));

  ngOnInit(): void {
    this.groups.ensure(true);
    this.load();
  }

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }

  load(): void {
    this.loading.set(true);
    this.api.employees().subscribe({
      next: list => { this.employees.set(list ?? []); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  setFilter(f: EmployeeFilter): void { this.filter.set(f); this.page.set(0); }

  openForm(e?: Employee): void {
    this.form.set({
      id: e?.id, firstName: e?.firstName ?? '', lastName: e?.lastName ?? '', cin: e?.cin ?? '', cnssNumber: e?.cnssNumber ?? '',
      jobTitle: e?.jobTitle ?? '', department: e?.department ?? '', contractType: e?.contractType ?? 'CDI',
      hireDate: e?.hireDate ?? today(), exitDate: e?.exitDate ?? '', monthlyGross: e?.monthlyGross ?? null,
      costCenterId: e?.costCenterId ?? null, email: e?.email ?? '', phone: e?.phone ?? '', notes: e?.notes ?? '',
      dependents: e?.dependents ?? 0,
    });
  }

  exitTooEarly(f: EmployeeForm): boolean { return !!f.exitDate && !!f.hireDate && f.exitDate < f.hireDate; }

  valid(f: EmployeeForm): boolean {
    return !!f.firstName.trim() && !!f.lastName.trim() && !!f.hireDate && !this.exitTooEarly(f) && (f.monthlyGross === null || Number(f.monthlyGross) >= 0)
      && (f.dependents === null || (Number.isInteger(Number(f.dependents)) && Number(f.dependents) >= 0 && Number(f.dependents) <= 6));
  }

  save(f: EmployeeForm): void {
    const t = (s: string) => s.trim() || null;
    const body: EmployeeRequest = {
      firstName: f.firstName.trim(), lastName: f.lastName.trim(), cin: t(f.cin), cnssNumber: t(f.cnssNumber), jobTitle: t(f.jobTitle),
      department: t(f.department), contractType: f.contractType, hireDate: f.hireDate, exitDate: f.exitDate || null,
      monthlyGross: Math.round((Number(f.monthlyGross) || 0) * 100) / 100, costCenterId: f.costCenterId, email: t(f.email),
      phone: t(f.phone), notes: t(f.notes), dependents: Number(f.dependents) || 0,
    };
    this.busy.set(true);
    this.api.saveEmployee(body, f.id).subscribe({
      next: saved => {
        this.busy.set(false);
        this.form.set(null);
        this.employees.update(list => f.id ? list.map(e => e.id === saved.id ? saved : e) : [...list, saved]
          .sort((a, b) => (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName)));
        this.toast.show(this.i18n.t('nx.pr.saved', { name: `${saved.firstName} ${saved.lastName}` }), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  async remove(e: Employee): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.pr.confirmDelete', { name: `${e.firstName} ${e.lastName}` }),
      message: this.i18n.t('nx.pr.confirmDeleteText'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.removeEmployee(e.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.employees.update(list => list.filter(x => x.id !== e.id));
        this.toast.show(this.i18n.t('nx.pr.deleted'), { type: 'success' });
      },
      error: err => this.fail(err),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  count(n: number): string { return integer(n); }
  date(v: string | null | undefined): string { return v ? shortDate(v) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }

  // ── Voice (new front end): the payroll.* commands act through these ──

  private findByName(name: string): Employee[] {
    const words = String(name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return this.employees().filter(e => words.every(w => `${e.firstName} ${e.lastName}`.toLowerCase().includes(w)));
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'payroll.employee.new': () => { if (this.canWrite()) this.openForm(); },
    'payroll.employee.find': (name: unknown) => {
      this.filter.set('all');
      this.query.set(String(name ?? ''));
      this.page.set(0);
      const found = this.findByName(String(name ?? ''));
      if (found.length === 1 && this.canWrite()) this.openForm(found[0]);
    },
    'payroll.employees.filter': (f: unknown) => this.setFilter((['active', 'left', 'all'].includes(String(f)) ? f : 'active') as EmployeeFilter),
    'payroll.total': () => this.toast.show(this.i18n.t('nx.pr.v.total', { n: this.stats().active, amount: this.money(this.stats().gross) }), { type: 'info' }),
  }));
}
