import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  EmployeeRecordApi, QUALIFICATION_CATEGORIES, Qualification, QualificationListKind, QualificationLists, QualificationReference,
} from '../../services/domains/employee-record.service';
import { HrDocument } from '../../services/domains/hr-leave.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../ledger/ledger-labels';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { QualificationForm, qualificationForm, qualificationProblem, qualificationRequest } from './family-core';
import { todayIso } from './time-core';

/**
 * The profile's Qualifications tab: diplomas and certifications with their proof, and the organization's lists of schools,
 * levels and specialties. Saved at once, apart from the rest of the profile.
 */
@Component({
  selector: 'app-employee-qualifications',
  host: { class: 'grid grid-cols-1 gap-2' },
  imports: [FormsModule, TranslatePipe, EmptyStateComponent, IconComponent],
  template: `
    @if (form(); as f) {
      <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
        <label class="block"><span class="field-label">{{ 'nx.ql.f.title' | translate }} *</span>
          <input class="field" name="ql-title" maxlength="200" [(ngModel)]="f.title" /></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.category' | translate }} *</span>
          <select class="field" name="ql-category" [(ngModel)]="f.category">
            @for (c of categories; track c) { <option [ngValue]="c">{{ ('nx.ql.cat.' + c) | translate }}</option> }
          </select></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.school' | translate }}</span>
          <input class="field" name="ql-school" maxlength="200" list="ql-schools" autocomplete="off" [(ngModel)]="f.school" /></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.level' | translate }}</span>
          <input class="field" name="ql-level" maxlength="200" list="ql-levels" autocomplete="off" [(ngModel)]="f.level" /></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.specialty' | translate }}</span>
          <input class="field" name="ql-specialty" maxlength="200" list="ql-specialties" autocomplete="off" [(ngModel)]="f.specialty" /></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.mention' | translate }}</span>
          <input class="field" name="ql-mention" maxlength="80" [(ngModel)]="f.mention" /></label>
        <label class="block"><span class="field-label">{{ 'nx.ql.f.obtainedOn' | translate }}</span>
          <input type="date" class="field num" name="ql-date" [max]="today" [(ngModel)]="f.obtainedOn" /></label>
        @if (!f.obtainedOn) {
          <label class="block"><span class="field-label">{{ 'nx.ql.f.year' | translate }}</span>
            <input type="number" min="1900" step="1" class="field num" name="ql-year" [(ngModel)]="f.obtainedYear" /></label>
        }
        <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.ql.f.proof' | translate }}</span>
          <select class="field" name="ql-proof" [(ngModel)]="f.documentId">
            <option [ngValue]="null">{{ 'nx.ql.noProof' | translate }}</option>
            @for (d of documents(); track d.id) { <option [ngValue]="d.id">{{ d.title }}</option> }
          </select>
          @if (!documents().length) { <span class="mt-1.5 block text-[12px] text-secondary">{{ 'nx.ql.proofHint' | translate }}</span> }</label>
        <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'nx.ql.f.comment' | translate }}</span>
          <textarea class="field h-auto py-2.5" name="ql-comment" rows="2" maxlength="1000" [(ngModel)]="f.comment"></textarea></label>
        <datalist id="ql-schools">@for (r of lists()?.schools; track r.id) { <option [value]="r.label"></option> }</datalist>
        <datalist id="ql-levels">@for (r of lists()?.levels; track r.id) { <option [value]="r.label"></option> }</datalist>
        <datalist id="ql-specialties">@for (r of lists()?.specialties; track r.id) { <option [value]="r.label"></option> }</datalist>
        <div class="flex flex-wrap items-center justify-end gap-1 min-[640px]:col-span-2">
          @if (problem(f); as p) { <span class="me-auto text-[12px] text-secondary">{{ ('nx.ql.err.' + p) | translate }}</span> }
          <button type="button" class="btn btn-white" (click)="edit(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !!problem(f)" (click)="save(f)">{{ (f.id ? 'nx.ql.saveOne' : 'nx.ql.addOne') | translate }}</button>
        </div>
      </fieldset>
    } @else {
      <section class="card p-4">
        <div class="flex items-center gap-2">
          <h3 class="me-auto text-[13px] font-semibold">{{ 'nx.hr.tab.qualifications' | translate }}</h3>
          @if (canWrite()) {
            <button type="button" class="btn btn-white btn-sm" [attr.aria-expanded]="managing()" (click)="managing.set(!managing())">{{ 'nx.ql.lists' | translate }}</button>
            <button type="button" class="btn btn-black btn-sm" (click)="add()"><app-icon name="add" [size]="16" />{{ 'nx.ql.new' | translate }}</button>
          }
        </div>
        @if (managing()) {
          <div class="mt-3 grid grid-cols-1 gap-4 rounded-lg bg-white p-3 min-[640px]:grid-cols-3">
            @for (l of kinds; track l.kind) {
              <div class="min-w-0">
                <div class="field-label">{{ ('nx.ql.list.' + l.kind) | translate }}</div>
                @for (r of refs(l.kind); track r.id) {
                  <div class="mb-1 flex items-center gap-1">
                    <input class="field h-8 min-w-0 flex-1 px-2" maxlength="200" [name]="'ql-ref-' + r.id" [ngModel]="r.label" #box (change)="rename(r, box)" [attr.aria-label]="'nx.ql.rename' | translate: { name: r.label }" />
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8" [disabled]="busy()" (click)="removeRef(r)" [attr.aria-label]="'nx.ql.removeNamed' | translate: { name: r.label }"><app-icon name="close" [size]="16" /></button>
                  </div>
                }
                <div class="flex items-center gap-1">
                  <input class="field h-8 min-w-0 flex-1 bg-surface px-2" maxlength="200" [name]="'ql-add-' + l.kind" #fresh (keydown.enter)="addRef(l.kind, fresh)" [placeholder]="'nx.ql.addToList' | translate" [attr.aria-label]="'nx.ql.addToList' | translate" />
                  <button type="button" class="btn btn-surface btn-icon btn-sm w-8" [disabled]="busy()" (click)="addRef(l.kind, fresh)" [attr.aria-label]="'nx.ql.addToList' | translate"><app-icon name="add" [size]="16" /></button>
                </div>
              </div>
            }
          </div>
        }
        @for (q of list(); track q.id) {
          <div class="flex items-start gap-3 border-0 border-solid border-line py-3" [class.border-t]="!$first">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span class="font-medium">{{ q.title }}</span>
                @if (q.level) { <span class="chip chip-white">{{ q.level }}</span> }
                <span class="chip chip-neutral">{{ ('nx.ql.cat.' + q.category) | translate }}</span>
              </div>
              <div class="mt-0.5 text-[12px] text-secondary">{{ line(q) }}</div>
              @if (q.comment) { <div class="mt-0.5 text-[12px] text-secondary">{{ q.comment }}</div> }
              @if (proof(q); as d) {
                <button type="button" class="mt-1 inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[12px] underline" (click)="download.emit(d)"><app-icon name="download" [size]="14" />{{ d.title }}</button>
              }
            </div>
            @if (canWrite()) {
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="edit(q)" [attr.aria-label]="'nx.ql.editNamed' | translate: { name: q.title }"><app-icon name="edit" [size]="16" /></button>
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy()" (click)="remove(q)" [attr.aria-label]="'nx.ql.removeNamed' | translate: { name: q.title }"><app-icon name="delete" [size]="16" /></button>
            }
          </div>
        } @empty {
          @if (failed()) { <p class="mt-2 text-[13px] text-secondary">{{ 'nx.ql.loadError' | translate }}</p> }
          @else if (loaded()) { <app-empty-state icon="school" [title]="'nx.ql.emptyTitle' | translate" [text]="'nx.ql.emptyText' | translate" /> }
          @else { <div class="skeleton mt-3 h-20"></div> }
        }
      </section>
    }
  `,
})
export class EmployeeQualificationsComponent implements OnInit {
  private api = inject(EmployeeRecordApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  employeeId = input.required<string>();
  canWrite = input(false);
  /** The employee's documents, to pick the proof from. */
  documents = input<HrDocument[]>([]);
  /** Opens on a new qualification (voice command). */
  startNew = input(false);
  download = output<HrDocument>();
  /** One is being typed: the profile hides its own Save meanwhile. */
  editing = output<boolean>();

  list = signal<Qualification[]>([]);
  lists = signal<QualificationLists | null>(null);
  form = signal<QualificationForm | null>(null);
  managing = signal(false);
  loaded = signal(false);
  failed = signal(false);
  busy = signal(false);

  protected readonly categories = QUALIFICATION_CATEGORIES;
  protected readonly kinds: { kind: QualificationListKind }[] = [{ kind: 'SCHOOL' }, { kind: 'LEVEL' }, { kind: 'SPECIALTY' }];
  protected readonly today = todayIso();

  ngOnInit(): void {
    this.api.qualifications(this.employeeId()).subscribe({
      next: l => { this.list.set(l ?? []); this.loaded.set(true); },
      error: () => this.failed.set(true),
    });
    // The lists only suggest values: the form works without them.
    this.api.lists().subscribe({ next: l => this.lists.set(l), error: () => undefined });
    if (this.startNew() && this.canWrite()) this.add();
  }

  refs(kind: QualificationListKind): QualificationReference[] {
    const l = this.lists();
    return (kind === 'SCHOOL' ? l?.schools : kind === 'LEVEL' ? l?.levels : l?.specialties) ?? [];
  }

  add(): void { this.show(qualificationForm()); }
  edit(q: Qualification | null): void { this.show(q ? qualificationForm(q) : null); }
  private show(f: QualificationForm | null): void { this.form.set(f); this.editing.emit(!!f); }
  problem(f: QualificationForm): string | null { return qualificationProblem(f, this.today); }

  line(q: Qualification): string {
    const when = q.obtainedOn ? shortDate(q.obtainedOn) : q.obtainedYear ? `${q.obtainedYear}` : null;
    return [q.school, q.specialty, when, q.mention].filter(x => !!x).join(' · ');
  }
  proof(q: Qualification): HrDocument | null { return this.documents().find(d => d.id === q.documentId) ?? null; }

  save(f: QualificationForm): void {
    this.busy.set(true);
    this.api.saveQualification(this.employeeId(), qualificationRequest(f), f.id).subscribe({
      next: l => {
        this.busy.set(false);
        this.list.set(l);
        this.show(null);
        this.toast.show(this.i18n.t('nx.ql.saved', { name: f.title.trim() }), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  async remove(q: Qualification): Promise<void> {
    if (!await this.confirm.ask({ title: this.i18n.t('nx.ql.confirmRemove', { name: q.title }), message: this.i18n.t('nx.ql.confirmRemoveText'), danger: true })) return;
    this.busy.set(true);
    this.api.removeQualification(this.employeeId(), q.id).subscribe({
      next: () => { this.busy.set(false); this.list.update(l => l.filter(x => x.id !== q.id)); },
      error: e => this.fail(e),
    });
  }

  addRef(kind: QualificationListKind, box: HTMLInputElement): void {
    const label = box.value.trim();
    if (!label) return;
    this.busy.set(true);
    this.api.addReference(kind, label).subscribe({ next: l => { this.busy.set(false); this.lists.set(l); box.value = ''; }, error: e => this.fail(e) });
  }

  /** The qualifications that use the old name follow. */
  rename(r: QualificationReference, box: HTMLInputElement): void {
    const label = box.value.trim();
    if (!label || label === r.label) { box.value = r.label; return; }
    this.api.renameReference(r.id, label).subscribe({
      next: l => { this.lists.set(l); this.api.qualifications(this.employeeId()).subscribe({ next: q => this.list.set(q ?? []), error: () => undefined }); },
      error: e => { box.value = r.label; this.fail(e); },
    });
  }

  removeRef(r: QualificationReference): void {
    this.busy.set(true);
    this.api.removeReference(r.id).subscribe({ next: l => { this.busy.set(false); this.lists.set(l); }, error: e => this.fail(e) });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }
}
