import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  CUSTODY_HOLDERS, END_REASONS, EmployeeRecordApi, Family, RELATIONSHIPS, Relative, WORK_STATUSES,
} from '../../services/domains/employee-record.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { FamilyTreeComponent } from './family-tree.component';
import { RelativeForm, allowanceKey, asksCustody, blankRelative, isChild, newMarriage, relativeForm, relativeProblem, relativeRequest } from './family-core';
import { todayIso } from './time-core';

/**
 * The profile's Family tab: the situation at a glance, the tree, and each relative with what follows from their record
 * (income tax, insurance, family allowance). A relative is saved at once, apart from the rest of the profile.
 */
@Component({
  selector: 'app-employee-family',
  host: { class: 'grid grid-cols-1 gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent, FamilyTreeComponent],
  template: `
    @if (form(); as f) {
      <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
        <label class="block"><span class="field-label">{{ 'nx.fm.f.relationship' | translate }} *</span>
          <select class="field" name="fm-rel" [(ngModel)]="f.relationship">
            @for (r of relationships; track r) { <option [ngValue]="r">{{ ('nx.fm.rel.' + r) | translate }}</option> }
          </select></label>
        <label class="block"><span class="field-label">{{ 'nx.fm.f.name' | translate }} *</span>
          <input class="field" name="fm-name" maxlength="160" [(ngModel)]="f.name" /></label>
        <label class="block"><span class="field-label">{{ 'nx.fm.f.birthDate' | translate }}@if (child(f)) { * }</span>
          <input type="date" class="field num" name="fm-birth" [max]="today" [(ngModel)]="f.birthDate" /></label>
        <label class="block"><span class="field-label">{{ 'nx.pr.f.cin' | translate }}</span>
          <input class="field num uppercase" name="fm-cin" maxlength="20" [(ngModel)]="f.cin" /></label>

        @if (f.relationship === 'SPOUSE') {
          <label class="block"><span class="field-label">{{ 'nx.fm.f.work' | translate }}</span>
            <select class="field" name="fm-work" [(ngModel)]="f.workStatus">
              <option [ngValue]="null">—</option>
              @for (w of workStatuses; track w) { <option [ngValue]="w">{{ ('nx.fm.work.' + w) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'nx.fm.f.cover' | translate }}</span>
            <select class="field" name="fm-cover" [(ngModel)]="f.socialCover">
              <option [ngValue]="null">{{ 'nx.fm.cover.unknown' | translate }}</option>
              <option [ngValue]="true">{{ 'nx.fm.cover.yes' | translate }}</option>
              <option [ngValue]="false">{{ 'nx.fm.cover.no' | translate }}</option>
            </select></label>
          <div class="grid gap-2 min-[640px]:col-span-2">
            @for (m of f.marriages; track $index) {
              <div class="grid grid-cols-1 items-end gap-3 min-[640px]:grid-cols-[1fr_1fr_1fr_auto]">
                <label class="block"><span class="field-label">{{ 'nx.fm.f.married' | translate }} *</span>
                  <input type="date" class="field num" [name]="'fm-start-' + $index" [max]="today" [(ngModel)]="m.startedOn" /></label>
                <label class="block"><span class="field-label">{{ 'nx.fm.f.ended' | translate }}</span>
                  <input type="date" class="field num" [name]="'fm-end-' + $index" [min]="m.startedOn" [max]="today" [(ngModel)]="m.endedOn" /></label>
                <label class="block"><span class="field-label">{{ 'nx.fm.f.endReason' | translate }}</span>
                  <select class="field" [name]="'fm-reason-' + $index" [(ngModel)]="m.endReason">
                    <option [ngValue]="null">—</option>
                    @for (r of endReasons; track r) { <option [ngValue]="r">{{ ('nx.fm.end.' + r) | translate }}</option> }
                  </select></label>
                @if (f.marriages.length > 1) {
                  <button type="button" class="btn btn-white btn-icon btn-sm mb-1 w-8" (click)="f.marriages.splice($index, 1)" [attr.aria-label]="'nx.fm.removeMarriage' | translate"><app-icon name="delete" [size]="16" /></button>
                }
              </div>
            }
            <button type="button" class="btn btn-white btn-sm justify-self-start" (click)="addMarriage(f)">{{ 'nx.fm.addMarriage' | translate }}</button>
          </div>
        }

        @if (child(f)) {
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.fm.f.otherParent' | translate }}</span>
            <select class="field" name="fm-parent" [(ngModel)]="f.otherParentId">
              <option [ngValue]="null">{{ 'nx.fm.noParent' | translate }}</option>
              @for (s of spouses(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
            </select></label>
          <label class="flex items-center gap-2 self-center text-[13px]"><input type="checkbox" name="fm-disabled" [(ngModel)]="f.disabled" />{{ 'nx.fm.f.disabled' | translate }}</label>
          @if (f.disabled) {
            <label class="block"><span class="field-label">{{ 'nx.fm.f.approved' | translate }}</span>
              <input type="date" class="field num" name="fm-approved" [max]="today" [(ngModel)]="f.disabilityApprovedOn" /></label>
          } @else { <span class="hidden min-[640px]:block"></span> }
          @if (custody(f)) {
            <label class="block"><span class="field-label">{{ 'nx.fm.f.custody' | translate }}</span>
              <select class="field" name="fm-custody" [(ngModel)]="f.custodyHolder">
                <option [ngValue]="null">{{ 'nx.fm.custody.none' | translate }}</option>
                @for (c of custodyHolders; track c) { <option [ngValue]="c">{{ ('nx.fm.custody.' + c) | translate }}</option> }
              </select></label>
            @if (f.custodyHolder) {
              <label class="block"><span class="field-label">{{ 'nx.fm.f.custodyDate' | translate }} *</span>
                <input type="date" class="field num" name="fm-custody-date" [max]="today" [(ngModel)]="f.custodyDecidedOn" /></label>
              <label class="flex items-center gap-2 text-[13px] min-[640px]:col-span-2"><input type="checkbox" name="fm-custody-final" [(ngModel)]="f.custodyFinal" />{{ 'nx.fm.f.custodyFinal' | translate }}</label>
            }
          }
        }

        @if (f.relationship !== 'OTHER') {
          <div class="min-[640px]:col-span-2">
            <label class="flex items-center gap-2 text-[13px]"><input type="checkbox" name="fm-charge" [(ngModel)]="f.atCharge" />{{ 'nx.fm.f.atCharge' | translate }}</label>
            <p class="mt-1 text-[12px] text-secondary">{{ (f.relationship === 'SPOUSE' ? 'nx.fm.atChargeSpouse' : 'nx.fm.atChargeChild') | translate }}</p>
          </div>
        } @else { <p class="text-[12px] text-secondary min-[640px]:col-span-2">{{ 'nx.fm.otherHint' | translate }}</p> }
        <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.fm.f.note' | translate }}</span>
          <input class="field" name="fm-note" maxlength="500" [(ngModel)]="f.note" /></label>
        <div class="flex flex-wrap items-center justify-end gap-1 min-[640px]:col-span-2">
          @if (problem(f); as p) { <span class="me-auto text-[12px] text-secondary">{{ ('nx.fm.err.' + p) | translate }}</span> }
          <button type="button" class="btn btn-white" (click)="edit(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !!problem(f)" (click)="save(f)">{{ (f.id ? 'nx.fm.saveRelative' : 'nx.fm.addRelative') | translate }}</button>
        </div>
      </fieldset>
    } @else if (family(); as fam) {
      <div class="grid grid-cols-2 gap-2 min-[640px]:grid-cols-4">
        <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.pe.f.marital' | translate }}</div>
          <div class="text-[15px] font-semibold">{{ fam.maritalStatus ? (('nx.pe.marital.' + fam.maritalStatus) | translate) : '—' }}</div></div>
        <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.fm.k.spouse' | translate }}</div>
          <div class="truncate text-[15px] font-semibold">{{ currentSpouses() || '—' }}</div></div>
        <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.fm.k.children' | translate }}</div>
          <div class="text-[15px] font-semibold num">{{ fam.children }}</div>
          @if (fam.children) { <div class="text-[12px] text-secondary">{{ 'nx.fm.k.dependentChildren' | translate: { n: fam.dependentChildren } }}</div> }</div>
        <div class="tile px-3 py-2"><div class="text-[12px] text-secondary">{{ 'nx.pr.f.dependents' | translate }}</div>
          <div class="text-[15px] font-semibold num">{{ fam.dependents }}</div>
          <div class="text-[12px] text-secondary">{{ (fam.dependentsFromFamily ? 'nx.fm.k.fromFamily' : 'nx.fm.k.typed') | translate }}</div></div>
      </div>

      @if (fam.relatives.length) {
        <section class="card p-4"><app-family-tree [family]="fam" [name]="name()" /></section>
      }
      <section class="card p-4">
        <div class="flex items-center gap-2">
          <h3 class="me-auto text-[13px] font-semibold">{{ 'nx.fm.relatives' | translate }}</h3>
          @if (canWrite()) { <button type="button" class="btn btn-black btn-sm" (click)="add()"><app-icon name="person_add" [size]="16" />{{ 'nx.fm.new' | translate }}</button> }
        </div>
        @for (r of fam.relatives; track r.id) {
          <div class="flex items-start gap-3 border-0 border-solid border-line py-3" [class.border-t]="!$first">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span class="font-medium">{{ r.name }}</span>
                <span class="text-secondary">{{ ('nx.fm.rel.' + r.relationship) | translate }}@if (r.age !== null && r.age !== undefined) { · {{ 'nx.fm.age' | translate: { n: r.age } }} }</span>
                @if (r.relationship !== 'OTHER') { <span class="chip" [class.chip-pos]="r.tax.counted" [class.chip-white]="!r.tax.counted">{{ ('nx.fm.tax.' + r.tax.reason) | translate }}</span> }
                @if (r.insurance) { <span class="chip chip-white">{{ ('nx.fm.ins.' + r.insurance) | translate }}</span> }
                @if (r.disabled) { <span class="chip chip-white">{{ (r.disabilityApprovedOn ? 'nx.fm.disabledApproved' : 'nx.fm.disabledPending') | translate }}</span> }
              </div>
              @for (m of r.marriages ?? []; track $index) {
                <div class="mt-0.5 text-[12px] text-secondary">{{ ('nx.fm.marriage.' + (m.endReason ?? 'current')) | translate: { from: date(m.startedOn), to: date(m.endedOn) } }}</div>
              }
              @if (r.workStatus) { <div class="mt-0.5 text-[12px] text-secondary">{{ ('nx.fm.work.' + r.workStatus) | translate }}</div> }
              @if (r.otherParentName) { <div class="mt-0.5 text-[12px] text-secondary">{{ 'nx.fm.otherParentIs' | translate: { name: r.otherParentName } }}</div> }
              @if (r.custodyHolder) {
                <div class="mt-0.5 text-[12px] text-secondary">{{ 'nx.fm.custodyIs' | translate: { who: ('nx.fm.custody.' + r.custodyHolder | translate), date: date(r.custodyDecidedOn) } }} · {{ (r.custodyFinal ? 'nx.fm.final' : 'nx.fm.notFinal') | translate }}</div>
              }
              @if (allowance(r); as a) { <div class="mt-0.5 text-[12px] text-secondary">{{ a }}</div> }
              @if (r.note) { <div class="mt-0.5 text-[12px] text-secondary">{{ r.note }}</div> }
            </div>
            @if (canWrite()) {
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="edit(r)" [attr.aria-label]="'nx.fm.editNamed' | translate: { name: r.name }"><app-icon name="edit" [size]="16" /></button>
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy()" (click)="remove(r)" [attr.aria-label]="'nx.fm.removeNamed' | translate: { name: r.name }"><app-icon name="delete" [size]="16" /></button>
            }
          </div>
        } @empty { <app-empty-state icon="group" [title]="'nx.fm.emptyTitle' | translate" [text]="'nx.fm.emptyText' | translate" /> }
      </section>
      @if (fam.children) {
        <p class="px-1 text-[12px] text-secondary">{{ 'nx.fm.allowanceInfo' | translate }}
          @if (fam.toConfirm.length) { {{ 'nx.fm.toConfirm' | translate: { list: missing(fam) } }} }</p>
      }
    } @else if (failed()) {
      <p class="card p-4 text-[13px] text-secondary">{{ 'nx.fm.loadError' | translate }}</p>
    } @else { <div class="skeleton h-40"></div> }
  `,
})
export class EmployeeFamilyComponent implements OnInit {
  private api = inject(EmployeeRecordApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  employeeId = input.required<string>();
  name = input.required<string>();
  canWrite = input(false);
  /** Opens on a new relative (voice command). */
  startNew = input(false);
  /** The family after each change: the profile shows its marital status and dependants. */
  changed = output<Family>();
  /** A relative is being typed: the profile hides its own Save meanwhile. */
  editing = output<boolean>();

  family = signal<Family | null>(null);
  form = signal<RelativeForm | null>(null);
  failed = signal(false);
  busy = signal(false);

  protected readonly relationships = RELATIONSHIPS;
  protected readonly workStatuses = WORK_STATUSES;
  protected readonly endReasons = END_REASONS;
  protected readonly custodyHolders = CUSTODY_HOLDERS;
  protected readonly today = todayIso();

  spouses = computed(() => this.family()?.relatives.filter(r => r.relationship === 'SPOUSE') ?? []);
  currentSpouses = computed(() => this.spouses().filter(s => s.currentSpouse).map(s => s.name).join(', '));

  ngOnInit(): void {
    this.api.family(this.employeeId()).subscribe({
      next: f => { this.family.set(f); if (this.startNew() && this.canWrite()) this.add(); },
      error: () => this.failed.set(true),
    });
  }

  add(): void { this.show(blankRelative(this.family()?.relatives ?? [])); }
  edit(r: Relative | null): void { this.show(r ? relativeForm(r) : null); }
  private show(f: RelativeForm | null): void { this.form.set(f); this.editing.emit(!!f); }

  child(f: RelativeForm): boolean { return isChild(f.relationship); }
  custody(f: RelativeForm): boolean { return asksCustody(f, this.family()?.relatives ?? []); }
  problem(f: RelativeForm): string | null { return relativeProblem(f, this.today); }
  addMarriage(f: RelativeForm): void { f.marriages.push(newMarriage()); }

  save(f: RelativeForm): void {
    this.busy.set(true);
    this.api.saveRelative(this.employeeId(), relativeRequest(f), f.id).subscribe({
      next: fam => { this.done(fam); this.toast.show(this.i18n.t('nx.fm.saved', { name: f.name.trim() }), { type: 'success' }); },
      error: e => this.fail(e),
    });
  }

  async remove(r: Relative): Promise<void> {
    if (!await this.confirm.ask({ title: this.i18n.t('nx.fm.confirmRemove', { name: r.name }), message: this.i18n.t('nx.fm.confirmRemoveText'), danger: true })) return;
    this.busy.set(true);
    this.api.removeRelative(this.employeeId(), r.id).subscribe({ next: fam => this.done(fam), error: e => this.fail(e) });
  }

  private done(fam: Family): void {
    this.busy.set(false);
    this.family.set(fam);
    this.show(null);
    this.changed.emit(fam);
  }

  /** The child's family allowance in one sentence, amounts only when the accountant has set them. */
  allowance(r: Relative): string | null {
    const a = r.allowance;
    const key = allowanceKey(r);
    if (!a || !key) return null;
    const p = { date: shortDate(a.endsOn), since: shortDate(a.heldSince), n: a.heldMonths, amount: formatMoney(a.heldAmount) };
    const parts = [this.i18n.t('nx.fm.al.' + key, p)];
    if (a.status === 'ELIGIBLE') {
      if (a.monthly !== null && a.monthly !== undefined) parts.push(this.i18n.t('nx.fm.al.monthly', { amount: formatMoney(a.monthly) }));
      if (a.payee && a.payee !== 'EMPLOYEE') parts.push(this.i18n.t('nx.fm.al.paidTo', { who: this.i18n.t('nx.fm.custody.' + a.payee) }));
      if (a.released && a.heldMonths) parts.push(this.i18n.t(a.heldAmount === null || a.heldAmount === undefined ? 'nx.fm.al.released' : 'nx.fm.al.releasedAmount', p));
    }
    return parts.join(' · ');
  }

  missing(f: Family): string { return f.toConfirm.map(c => this.i18n.t('nx.fm.param.' + c)).join(', '); }
  date(v: string | null | undefined): string { return shortDate(v); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}
