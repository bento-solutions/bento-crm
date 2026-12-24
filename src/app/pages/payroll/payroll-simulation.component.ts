import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import {
  MARITAL_STATUSES, PayrollApi, Simulation, SimulationInput, SimulationResult, compareSimulations,
} from '../../services/domains/payroll.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { saveBlob } from '../delivery-notes/delivery-note-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { simulationInput } from './payroll-core';
import { todayIso } from './time-core';


/**
 * Payroll → Simulation: from gross to net or net to gross for one profile, with the employer contributions and the
 * monthly and annual cost to the company, at the organization's rates. Saved simulations can be compared side by
 * side and printed.
 */
@Component({
  selector: 'app-payroll-simulation',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.pc.simulation' | translate" [width]="1040" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div class="grid gap-3 min-[900px]:grid-cols-[22rem_1fr]">
        <fieldset class="card m-0 grid content-start gap-2 border-0 p-4" [disabled]="busy()">
          <div class="flex gap-1" role="radiogroup" [attr.aria-label]="'nx.pc.direction' | translate">
            @for (d of directions; track d) {
              <button type="button" role="radio" class="btn btn-sm flex-1" [class.btn-black]="form.direction === d" [class.btn-white]="form.direction !== d"
                [attr.aria-checked]="form.direction === d" (click)="form.direction = d">{{ ('nx.pc.dir.' + d) | translate }}</button>
            }
          </div>
          <label><span class="field-label">{{ (form.direction === 'GROSS_TO_NET' ? 'nx.pc.baseSalary' : 'nx.pc.netWanted') | translate }} *</span>
            <input type="number" min="0" step="0.01" class="field num" name="sim-amount" [(ngModel)]="form.amount" /></label>
          <div class="grid grid-cols-2 gap-2">
            <label><span class="field-label">{{ 'nx.pe.f.marital' | translate }}</span>
              <select class="field" name="sim-ms" [(ngModel)]="form.maritalStatus">
                <option [ngValue]="null">—</option>
                @for (m of maritals; track m) { <option [ngValue]="m">{{ ('nx.pe.marital.' + m) | translate }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.pc.dependents' | translate }}</span>
              <input type="number" min="0" max="6" class="field num" name="sim-dep" [(ngModel)]="form.dependents" /></label>
            <label><span class="field-label">{{ 'nx.pc.seniorityYears' | translate }}</span>
              <input type="number" min="0" max="60" class="field num" name="sim-sen" [(ngModel)]="form.seniorityYears" /></label>
            <label><span class="field-label">{{ 'nx.pc.simDate' | translate }}</span>
              <input type="date" class="field num" name="sim-date" [(ngModel)]="form.date" /></label>
            <label><span class="field-label">{{ 'nx.pc.transport' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-tr" [(ngModel)]="form.transport" /></label>
            <label><span class="field-label">{{ 'nx.pc.meal' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-meal" [(ngModel)]="form.meal" /></label>
            <label><span class="field-label">{{ 'nx.pc.travel' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-trv" [(ngModel)]="form.travel" /></label>
            <label><span class="field-label">{{ 'nx.pc.otherTaxable' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-oth" [(ngModel)]="form.otherTaxable" /></label>
            <label><span class="field-label">{{ 'nx.pc.cimrEmployee' | translate }}</span>
              <input type="number" min="0" step="any" class="field num" name="sim-ce" [(ngModel)]="form.cimrEmployeeRate" /></label>
            <label><span class="field-label">{{ 'nx.pc.cimrEmployer' | translate }}</span>
              <input type="number" min="0" step="any" class="field num" name="sim-cr" [(ngModel)]="form.cimrEmployerRate" /></label>
            <label><span class="field-label">{{ 'nx.pc.homeLoan' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-hl" [(ngModel)]="form.homeLoanInterest" /></label>
            <label><span class="field-label">{{ 'nx.pc.pension' | translate }}</span>
              <input type="number" min="0" step="0.01" class="field num" name="sim-vp" [(ngModel)]="form.voluntaryPension" /></label>
          </div>
          <button type="button" class="btn btn-black" [disabled]="busy() || !(form.amount! > 0)" (click)="calculate()"><app-icon name="calculate" [size]="18" />{{ 'nx.pc.simulate' | translate }}</button>
        </fieldset>

        <div class="grid content-start gap-3">
          @if (result(); as r) {
            <section class="card grid gap-3 p-4" [attr.aria-label]="'nx.pc.result' | translate">
              @if (r.missing.length) {
                <p class="tile px-3 py-2 text-[12px]" role="status">{{ 'nx.pc.simMissing' | translate: { codes: r.missing.join(', ') } }}</p>
              }
              <div class="grid grid-cols-2 gap-2 min-[640px]:grid-cols-3">
                @for (k of figures(r); track k.label) {
                  <div class="tile px-3 py-2" [class.font-semibold]="k.strong"><div class="text-[12px] text-secondary">{{ k.label | translate }}</div><div class="num">{{ money(k.value) }}</div></div>
                }
              </div>
              <details><summary class="cursor-pointer text-[13px] font-medium">{{ 'nx.pc.lines' | translate }}</summary>
                <table class="ptable mt-2">
                  <tbody>
                    @for (l of r.lines; track l.position) {
                      <tr [class.text-secondary]="l.section === 'EMPLOYER' || l.section === 'INFO'">
                        <td class="text-[13px]">{{ l.label }}</td>
                        <td class="t-num whitespace-nowrap">{{ l.rate != null ? pct(l.rate) : '' }}</td>
                        <td class="t-num whitespace-nowrap">{{ l.section === 'DEDUCTION' ? '− ' : '' }}{{ money(l.amount) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </details>
              @if (canSave()) {
                <div class="flex flex-wrap items-end gap-2">
                  <label class="min-w-0 flex-1"><span class="field-label">{{ 'nx.pc.simName' | translate }}</span>
                    <input class="field" name="sim-name" maxlength="120" [(ngModel)]="name" /></label>
                  <button type="button" class="btn btn-white" [disabled]="busy() || !name.trim()" (click)="save()"><app-icon name="save" [size]="18" />{{ 'nx.pc.saveSim' | translate }}</button>
                </div>
              }
            </section>
          }

          <section class="card grid gap-2 p-4">
            <h4 class="text-[14px] font-semibold">{{ 'nx.pc.savedSims' | translate }}</h4>
            @for (s of saved(); track s.id) {
              <div class="flex flex-wrap items-center gap-2 text-[13px]">
                <label class="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" [checked]="picked().includes(s.id)" (change)="toggle(s.id)" />
                  <span class="truncate font-medium">{{ s.name }}</span>
                  <span class="text-[12px] text-secondary">{{ ('nx.pc.dir.' + s.direction) | translate }} · {{ d(s.createdAt) }}</span></label>
                <span class="num">{{ money(s.result.netPay) }}</span>
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="pdf(s)" [attr.aria-label]="'nx.pe.pdf' | translate"><app-icon name="picture_as_pdf" [size]="16" /></button>
                @if (canSave()) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="remove(s)" [attr.aria-label]="'nx.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
              </div>
            } @empty { <p class="text-[13px] text-secondary">{{ 'nx.pc.noSims' | translate }}</p> }
            @if (comparison().length) {
              <div class="hscroll mt-2">
                <table class="ptable">
                  <thead><tr><th>{{ 'nx.pc.compare' | translate }}</th>@for (s of pickedSims(); track s.id) { <th class="text-end">{{ s.name }}</th> }</tr></thead>
                  <tbody>
                    @for (c of comparison(); track c.key) {
                      <tr><td class="text-[13px]">{{ ('nx.pc.f.' + c.key) | translate }}</td>
                        @for (v of c.values; track $index) {
                          <td class="t-num whitespace-nowrap">{{ money(v) }}@if ($index > 0 && c.deltas[$index]) { <div class="text-[11px] text-secondary">{{ c.deltas[$index] > 0 ? '+' : '' }}{{ money(c.deltas[$index]) }}</div> }</td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>
        </div>
      </div>
    </app-dialog>
  `,
})
export class PayrollSimulationComponent implements OnInit {
  private api = inject(PayrollApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  readonly closed = output<void>();
  /** A monthly base salary to start from (Recruitment opens it with an opening's planned salary). */
  readonly start = input<number | null>(null);

  protected readonly directions = ['GROSS_TO_NET', 'NET_TO_GROSS'] as const;
  protected readonly maritals = MARITAL_STATUSES;
  form: SimulationInput = { direction: 'GROSS_TO_NET', amount: null, maritalStatus: null, dependents: 0, seniorityYears: 0, date: todayIso() };
  name = '';
  busy = signal(false);
  result = signal<SimulationResult | null>(null);
  saved = signal<Simulation[]>([]);
  picked = signal<string[]>([]);

  pickedSims = computed(() => this.saved().filter(s => this.picked().includes(s.id)));
  comparison = computed(() => (this.pickedSims().length >= 2 ? compareSimulations(this.pickedSims()) : []));

  ngOnInit(): void {
    const start = this.start();
    if (start != null && start > 0) this.form.amount = start;
    this.load();
  }

  canSave(): boolean { return this.state.hasAuthority('PAYROLL_WRITE'); }

  private load(): void {
    this.api.simulations().subscribe({ next: l => this.saved.set(l ?? []), error: () => this.saved.set([]) });
  }

  calculate(): void {
    this.busy.set(true);
    this.api.simulate(simulationInput(this.form)).subscribe({ next: r => { this.busy.set(false); this.result.set(r); }, error: e => this.fail(e) });
  }

  save(): void {
    this.busy.set(true);
    this.api.saveSimulation(this.name.trim(), simulationInput(this.form)).subscribe({
      next: s => { this.busy.set(false); this.name = ''; this.saved.update(l => [s, ...l]); this.toast.show(this.i18n.t('nx.pc.simSaved'), { type: 'success' }); },
      error: e => this.fail(e),
    });
  }

  remove(s: Simulation): void {
    this.api.removeSimulation(s.id).subscribe({
      next: () => { this.saved.update(l => l.filter(x => x.id !== s.id)); this.picked.update(p => p.filter(x => x !== s.id)); },
      error: e => this.fail(e),
    });
  }

  pdf(s: Simulation): void {
    this.api.simulationPdf(s.id).subscribe({ next: b => saveBlob(b, `simulation-${s.name.replace(/\s+/g, '-').toLowerCase()}.pdf`), error: e => this.fail(e) });
  }

  toggle(id: string): void { this.picked.update(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id])); }

  figures(r: SimulationResult): { label: string; value: number; strong?: boolean }[] {
    return [
      { label: 'nx.pc.f.baseSalary', value: r.baseSalary }, { label: 'nx.pc.f.gross', value: r.gross },
      { label: 'nx.pc.f.nonTaxable', value: r.nonTaxable }, { label: 'nx.pc.f.employeeContributions', value: r.employeeContributions },
      { label: 'nx.pc.f.ir', value: r.ir }, { label: 'nx.pc.f.netPay', value: r.netPay, strong: true },
      { label: 'nx.pc.f.employerContributions', value: r.employerContributions }, { label: 'nx.pc.f.monthlyCost', value: r.monthlyCost, strong: true },
      { label: 'nx.pc.f.annualCost', value: r.annualCost, strong: true },
    ];
  }

  pct(r: number): string { return `${(Math.round(Number(r) * 1000000) / 10000).toLocaleString(this.i18n.currentLang())} %`; }
  money(v: number | null | undefined): string { return formatMoney(v); }
  d(v: string): string { return shortDate(v); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}
