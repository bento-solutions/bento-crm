import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Candidate, CvReading, CvStatus, RecruitmentApi } from '../../services/domains/recruitment.service';
import { errorDetail } from '../ledger/ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { CV_LISTS, CandidateForm, CvField, CvList, CvMerge, candidateForm, candidateRequest, isPdf, mergeCv, takeList } from './candidate-core';

/**
 * Add or edit a candidate. A CV in PDF (a LinkedIn "Save to PDF" export too) is read into the empty fields; the recruiter
 * corrects them and saves. Nothing is stored before that, and nothing already typed is replaced without a click.
 */
@Component({
  selector: 'app-candidate-form',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="(f.id ? 'nx.rc.editCandidate' : 'nx.rc.addCandidate') | translate" [width]="760" [closeLabel]="'nx.pr.cancel' | translate" (closed)="closed.emit()">
      <fieldset class="m-0 grid gap-4 border-0 p-0 text-[13px]" [disabled]="busy()">
        <section class="grid gap-2 rounded-xl bg-tile p-4">
          <div class="flex flex-wrap items-center gap-2">
            <label class="btn btn-black btn-sm cursor-pointer"><app-icon name="upload_file" [size]="16" />{{ (file() || candidate()?.cvFileId ? 'nx.rc.replaceCv' : 'nx.rc.addCv') | translate }}
              <input type="file" class="sr-only" accept=".pdf,.doc,.docx,.odt,.png,.jpg,.jpeg" (change)="pick($event)" /></label>
            @if (canReadAttached()) {
              <button type="button" class="btn btn-white btn-sm" [disabled]="reading()" (click)="readAttached()"><app-icon name="document_scanner" [size]="16" />{{ 'nx.rc.cvr.readAttached' | translate }}</button>
            }
            @if (file(); as x) { <span class="min-w-0 truncate">{{ x.name }}</span> }
          </div>
          <p class="text-[12px] text-secondary">{{ 'nx.rc.cvr.hint' | translate }}</p>
          @if (reading()) {
            <p class="flex items-center gap-2" role="status"><app-icon name="progress_activity" [size]="16" class="animate-spin" />{{ 'nx.rc.cvr.reading' | translate }}</p>
          } @else if (status(); as s) {
            <p class="font-medium" role="status">{{ ('nx.rc.cvr.' + s) | translate }}</p>
          }
        </section>

        <div class="grid gap-2 min-[600px]:grid-cols-2">
          @for (x of fields; track x.name) {
            <label><span class="field-label">{{ x.label | translate }}{{ x.required ? ' *' : '' }}@if (wasRead(x.name)) { <span class="chip chip-pos ms-1">{{ 'nx.rc.cvr.fromCv' | translate }}</span> }</span>
              <input class="field" [type]="x.type" [name]="'cf-' + x.name" [(ngModel)]="f[x.name]" [maxlength]="x.max" />
              @if (merge()?.differs?.[x.name]; as v) {
                <button type="button" class="mt-1 max-w-full truncate border-0 bg-transparent p-0 text-start text-[12px] underline" (click)="take(x.name, v)">{{ 'nx.rc.cvr.useValue' | translate: { value: v } }}</button>
              }</label>
          }
        </div>

        @for (l of merge()?.listsDiffer ?? []; track l) {
          <div class="flex flex-wrap items-center gap-2 text-[12px]"><span class="text-secondary">{{ 'nx.rc.cvr.listDiffers' | translate: { list: listLabel(l) } }}</span>
            <button type="button" class="btn btn-white btn-sm" (click)="takeWhole(l)">{{ 'nx.rc.cvr.useList' | translate }}</button></div>
        }

        <section class="grid gap-2">
          <div class="flex items-center gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.p.experience' | translate }}</h4>
            @if (wasRead('experience')) { <span class="chip chip-pos">{{ 'nx.rc.cvr.fromCv' | translate }}</span> }
            <button type="button" class="btn btn-surface btn-sm ms-auto" (click)="f.experience.push({ title: '', company: '', start: '', end: '', description: '' })"><app-icon name="add" [size]="16" />{{ 'nx.rc.p.add' | translate }}</button></div>
          @for (e of f.experience; track e; let i = $index) {
            <div class="grid gap-2 rounded-xl bg-tile p-3">
              <div class="grid gap-2 min-[600px]:grid-cols-[1fr_1fr_6.5rem_6.5rem_2rem]">
                <input class="field" [name]="'x-t' + i" [(ngModel)]="e.title" maxlength="160" [placeholder]="'nx.rc.p.jobTitle' | translate" [attr.aria-label]="'nx.rc.p.jobTitle' | translate" />
                <input class="field" [name]="'x-c' + i" [(ngModel)]="e.company" maxlength="160" [placeholder]="'nx.rc.p.company' | translate" [attr.aria-label]="'nx.rc.p.company' | translate" />
                <input class="field" [name]="'x-s' + i" [(ngModel)]="e.start" maxlength="40" [placeholder]="'nx.rc.p.start' | translate" [attr.aria-label]="'nx.rc.p.start' | translate" />
                <input class="field" [name]="'x-e' + i" [(ngModel)]="e.end" maxlength="40" [placeholder]="'nx.rc.p.end' | translate" [attr.aria-label]="'nx.rc.p.end' | translate" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8 self-center" (click)="f.experience.splice(i, 1)" [attr.aria-label]="'nx.rc.p.remove' | translate"><app-icon name="close" [size]="16" /></button>
              </div>
              <textarea class="field h-16 py-2" [name]="'x-d' + i" [(ngModel)]="e.description" maxlength="1000" [placeholder]="'nx.rc.p.description' | translate" [attr.aria-label]="'nx.rc.p.description' | translate"></textarea>
            </div>
          }
        </section>

        <section class="grid gap-2">
          <div class="flex items-center gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.p.education' | translate }}</h4>
            @if (wasRead('education')) { <span class="chip chip-pos">{{ 'nx.rc.cvr.fromCv' | translate }}</span> }
            <button type="button" class="btn btn-surface btn-sm ms-auto" (click)="f.education.push({ degree: '', school: '', year: '' })"><app-icon name="add" [size]="16" />{{ 'nx.rc.p.add' | translate }}</button></div>
          @for (e of f.education; track e; let i = $index) {
            <div class="grid gap-2 rounded-xl bg-tile p-3 min-[600px]:grid-cols-[1fr_1fr_6.5rem_2rem]">
              <input class="field" [name]="'d-d' + i" [(ngModel)]="e.degree" maxlength="200" [placeholder]="'nx.rc.p.degree' | translate" [attr.aria-label]="'nx.rc.p.degree' | translate" />
              <input class="field" [name]="'d-s' + i" [(ngModel)]="e.school" maxlength="200" [placeholder]="'nx.rc.p.school' | translate" [attr.aria-label]="'nx.rc.p.school' | translate" />
              <input class="field" [name]="'d-y' + i" [(ngModel)]="e.year" maxlength="40" [placeholder]="'nx.rc.p.year' | translate" [attr.aria-label]="'nx.rc.p.year' | translate" />
              <button type="button" class="btn btn-white btn-icon btn-sm w-8 self-center" (click)="f.education.splice(i, 1)" [attr.aria-label]="'nx.rc.p.remove' | translate"><app-icon name="close" [size]="16" /></button>
            </div>
          }
        </section>

        <div class="grid gap-2 min-[600px]:grid-cols-2">
          <label><span class="field-label">{{ 'nx.rc.p.languages' | translate }}@if (wasRead('languages')) { <span class="chip chip-pos ms-1">{{ 'nx.rc.cvr.fromCv' | translate }}</span> }</span>
            <textarea class="field h-24 py-2" name="cf-langs" [(ngModel)]="f.languages"></textarea></label>
          <label><span class="field-label">{{ 'nx.rc.p.skills' | translate }}@if (wasRead('skills')) { <span class="chip chip-pos ms-1">{{ 'nx.rc.cvr.fromCv' | translate }}</span> }</span>
            <textarea class="field h-24 py-2" name="cf-skills" [(ngModel)]="f.skills"></textarea></label>
        </div>

        <div class="grid gap-2 border-t border-line pt-3 min-[600px]:grid-cols-2">
          <label><span class="field-label">{{ 'nx.rc.col.source' | translate }}</span><input class="field" name="cf-source" [(ngModel)]="f.source" maxlength="120" [placeholder]="'nx.rc.sourcePlaceholder' | translate" /></label>
          <label><span class="field-label">{{ 'nx.rc.f.interviewAt' | translate }}</span><input type="datetime-local" class="field num" name="cf-int" [(ngModel)]="f.interviewLocal" /></label>
          <label><span class="field-label">{{ 'nx.rc.col.expected' | translate }}</span><input type="number" min="0" step="0.01" class="field num" name="cf-exp" [(ngModel)]="f.expectedSalary" /></label>
          <label><span class="field-label">{{ 'nx.rc.f.offered' | translate }}</span><input type="number" min="0" step="0.01" class="field num" name="cf-off" [(ngModel)]="f.offeredSalary" /></label>
        </div>
        <p class="text-[12px] text-secondary">{{ 'nx.rc.privacy' | translate }}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || reading() || !f.firstName.trim() || !f.lastName.trim()" (click)="save()">{{ 'nx.pr.save' | translate }}</button>
        </div>
      </fieldset>
    </app-dialog>
  `,
})
export class CandidateFormComponent implements OnInit {
  private api = inject(RecruitmentApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  openingId = input.required<string>();
  /** Null: a new one. */
  candidate = input<Candidate | null>(null);
  /** Reads the attached CV as soon as the form opens. */
  readNow = input(false);
  saved = output<Candidate>();
  closed = output<void>();

  readonly fields: { name: CvField; label: string; type: string; max: number; required?: boolean }[] = [
    { name: 'firstName', label: 'nx.pr.f.firstName', type: 'text', max: 80, required: true },
    { name: 'lastName', label: 'nx.pr.f.lastName', type: 'text', max: 80, required: true },
    { name: 'email', label: 'nx.pr.f.email', type: 'email', max: 255 },
    { name: 'phone', label: 'nx.pr.f.phone', type: 'tel', max: 40 },
    { name: 'city', label: 'nx.rc.f.city', type: 'text', max: 120 },
    { name: 'currentTitle', label: 'nx.rc.f.currentTitle', type: 'text', max: 160 },
  ];

  f: CandidateForm = candidateForm();
  busy = signal(false);
  reading = signal(false);
  file = signal<File | null>(null);
  status = signal<CvStatus | 'NOT_PDF' | null>(null);
  merge = signal<CvMerge | null>(null);
  private result: CvReading | null = null;
  /** The reading asked for last: a slower answer for another file is ignored. */
  private asked = 0;

  canReadAttached = computed(() => !this.file() && !!this.candidate()?.cvFileId && (this.candidate()?.cvFileName ?? '').toLowerCase().endsWith('.pdf'));

  ngOnInit(): void {
    this.f = candidateForm(this.candidate());
    if (this.readNow() && this.canReadAttached()) this.readAttached();
  }

  wasRead(k: CvField | CvList): boolean { return !!this.merge()?.read.includes(k); }
  listLabel(l: CvList): string { return this.i18n.t('nx.rc.p.' + l); }

  pick(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.file.set(file);
    this.merge.set(null);
    this.asked++;
    this.reading.set(false);
    if (isPdf(file)) this.read(this.api.readCv(file)); else this.status.set('NOT_PDF');
  }

  readAttached(): void {
    const c = this.candidate();
    if (c) this.read(this.api.readAttachedCv(c.id));
  }

  private read(call: ReturnType<RecruitmentApi['readCv']>): void {
    const mine = ++this.asked;
    this.reading.set(true);
    this.status.set(null);
    call.subscribe({
      next: r => {
        if (mine !== this.asked) return;
        this.reading.set(false);
        this.status.set(r.status);
        if (r.status !== 'READ') return;
        this.result = r;
        const m = mergeCv(this.f, r);
        this.f = m.form;
        this.merge.set(m);
      },
      error: () => { if (mine === this.asked) { this.reading.set(false); this.status.set('FAILED'); } },
    });
  }

  take(field: CvField, value: string): void {
    this.f[field] = value;
    this.merge.update(m => m && { ...m, read: [...m.read, field], differs: { ...m.differs, [field]: undefined } });
  }

  takeWhole(l: CvList): void {
    if (!this.result || !CV_LISTS.includes(l)) return;
    this.f = takeList(this.f, this.result, l);
    this.merge.update(m => m && { ...m, read: [...m.read, l], listsDiffer: m.listsDiffer.filter(x => x !== l) });
  }

  save(): void {
    const body = candidateRequest(this.f);
    const file = this.file();
    this.busy.set(true);
    (this.f.id ? this.api.updateCandidate(this.f.id, body) : this.api.addCandidate(this.openingId(), body)).subscribe({
      next: c => {
        if (!file) { this.saved.emit(c); return; }
        this.api.uploadCv(c.id, file).subscribe({ next: x => this.saved.emit(x), error: e => { this.fail(e); this.saved.emit(c); } });
      },
      error: e => { this.busy.set(false); this.fail(e); },
    });
  }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }
}
