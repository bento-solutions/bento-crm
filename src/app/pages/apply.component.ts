import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LanguageCode } from '../core/i18n/language';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { JobApplicationApi, PublicOpening } from '../services/domains/job-application.service';
import { formatBytes } from '../shared/documents.util';
import { IconComponent } from '../kit/icon.component';
import { BrandMarkComponent } from '../kit/brand-mark.component';
import { APPLY_TYPES, applicationBody, applyError, applyProblems, documentPart, emptyApplication, fileProblem } from './apply-core';

/**
 * The candidate's side of an opening's application link: the post, HR's questions, the CV and the documents asked for,
 * and the notice to accept. No session, no app shell; the token in the path is the credential. A closed link, a filled
 * post and an unknown address all look the same.
 */
@Component({
  selector: 'app-apply',
  imports: [FormsModule, TranslatePipe, IconComponent, BrandMarkComponent],
  template: `
    <div class="flex min-h-dvh justify-center px-4 py-8">
      <div class="grid w-full max-w-[680px] content-start gap-4">
        <div class="flex items-center gap-2.5">
          <app-brand-mark [size]="32" />
          <span class="text-[18px] font-semibold tracking-tight">Bento</span>
          <select class="field ms-auto h-9 w-auto" name="a-lang" [ngModel]="i18n.currentLang()" (ngModelChange)="language($event)" [attr.aria-label]="'nx.apply.language' | translate">
            @for (l of i18n.availableLanguages; track l.code) { <option [ngValue]="l.code">{{ l.nativeLabel }}</option> }
          </select>
        </div>

        @if (loading()) {
          <div class="card p-6" aria-busy="true"><div class="skeleton h-40"></div></div>
        } @else if (sent()) {
          <div class="card grid place-items-center gap-2 p-8 text-center" role="status">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="check" /></span>
            <h1 class="card-title mt-2">{{ 'nx.apply.sentTitle' | translate }}</h1>
            <p class="text-[13px] text-secondary">{{ 'nx.apply.sentText' | translate }}</p>
          </div>
        } @else if (opening(); as o) {
          <section class="card grid gap-4 p-6">
            <div>
              <h1 class="text-[24px] font-medium leading-tight break-words">{{ o.title }}</h1>
              <p class="mt-1 text-[13px] text-secondary">{{ ('nx.pr.contract.' + o.contractType) | translate }} · {{ ('nx.rc.basis.' + o.timeBasis) | translate }}@if (o.workMode) { · {{ ('nx.hr.mode.' + o.workMode) | translate }} }</p>
            </div>
            @if (o.description) { <p class="whitespace-pre-line break-words text-[14px] leading-relaxed">{{ o.description }}</p> }
            @if (sought().length) {
              <dl class="grid gap-3 text-[13px] min-[640px]:grid-cols-2">
                @for (s of sought(); track s.key) { <div><dt class="field-label">{{ s.key | translate }}</dt><dd class="break-words">{{ s.text }}</dd></div> }
              </dl>
            }
          </section>

          <form class="grid gap-4" (ngSubmit)="send(o)" novalidate>
            <fieldset class="card m-0 grid gap-4 border-0 p-6" [disabled]="busy()">
              <h2 class="card-title">{{ 'nx.apply.you' | translate }}</h2>
              <div class="grid gap-3 min-[640px]:grid-cols-2">
                <label><span class="field-label">{{ 'nx.pr.f.firstName' | translate }} *</span>
                  <input class="field" name="firstName" autocomplete="given-name" maxlength="80" [(ngModel)]="form.firstName" [class.field-invalid]="problem('firstName')" />
                  @if (problem('firstName'); as p) { <span class="field-error">{{ p | translate }}</span> }</label>
                <label><span class="field-label">{{ 'nx.pr.f.lastName' | translate }} *</span>
                  <input class="field" name="lastName" autocomplete="family-name" maxlength="80" [(ngModel)]="form.lastName" [class.field-invalid]="problem('lastName')" />
                  @if (problem('lastName'); as p) { <span class="field-error">{{ p | translate }}</span> }</label>
                <label><span class="field-label">{{ 'nx.pr.f.email' | translate }} *</span>
                  <input type="email" class="field" name="email" autocomplete="email" maxlength="255" dir="ltr" [(ngModel)]="form.email" [class.field-invalid]="problem('email')" />
                  @if (problem('email'); as p) { <span class="field-error">{{ p | translate }}</span> }</label>
                <label><span class="field-label">{{ 'nx.pr.f.phone' | translate }} *</span>
                  <input type="tel" class="field" name="phone" autocomplete="tel" maxlength="40" dir="ltr" [(ngModel)]="form.phone" [class.field-invalid]="problem('phone')" />
                  @if (problem('phone'); as p) { <span class="field-error">{{ p | translate }}</span> }</label>
                <label><span class="field-label">{{ 'nx.rc.f.city' | translate }}</span>
                  <input class="field" name="city" autocomplete="address-level2" maxlength="120" [(ngModel)]="form.city" /></label>
              </div>
            </fieldset>

            @if (o.questions.length) {
              <fieldset class="card m-0 grid gap-4 border-0 p-6" [disabled]="busy()">
                <h2 class="card-title">{{ 'nx.apply.questions' | translate }}</h2>
                @for (q of o.questions; track q.id) {
                  <div><label class="field-label break-words" [attr.for]="'q-' + q.id">{{ q.label }}{{ q.required ? ' *' : '' }}</label>
                    @switch (q.kind) {
                      @case ('LONG_TEXT') { <textarea class="field h-28 py-2" [id]="'q-' + q.id" [name]="'q-' + q.id" maxlength="3000" [(ngModel)]="form.answers[q.id!]"></textarea> }
                      @case ('YES_NO') {
                        <select class="field" [id]="'q-' + q.id" [name]="'q-' + q.id" [(ngModel)]="form.answers[q.id!]">
                          <option [ngValue]="undefined">—</option><option ngValue="YES">{{ 'nx.rc.answer.YES' | translate }}</option><option ngValue="NO">{{ 'nx.rc.answer.NO' | translate }}</option></select>
                      }
                      @case ('CHOICE') {
                        <select class="field" [id]="'q-' + q.id" [name]="'q-' + q.id" [(ngModel)]="form.answers[q.id!]">
                          <option [ngValue]="undefined">—</option>@for (x of q.options; track x) { <option [ngValue]="x">{{ x }}</option> }</select>
                      }
                      @case ('NUMBER') { <input type="number" step="any" class="field num" [id]="'q-' + q.id" [name]="'q-' + q.id" [(ngModel)]="form.answers[q.id!]" /> }
                      @case ('DATE') { <input type="date" class="field num" [id]="'q-' + q.id" [name]="'q-' + q.id" [(ngModel)]="form.answers[q.id!]" /> }
                      @default { <input class="field" [id]="'q-' + q.id" [name]="'q-' + q.id" maxlength="500" [(ngModel)]="form.answers[q.id!]" /> }
                    }
                    @if (problem('answer-' + q.id); as p) { <span class="field-error">{{ p | translate }}</span> }</div>
                }
              </fieldset>
            }

            <fieldset class="card m-0 grid gap-4 border-0 p-6" [disabled]="busy()">
              <div><h2 class="card-title">{{ 'nx.apply.files' | translate }}</h2>
                <p class="card-desc mt-1">{{ 'nx.apply.filesHint' | translate: { max: o.maxFileMb, total: o.maxTotalMb } }}</p></div>
              @for (part of parts(); track part.name) {
                <div class="grid gap-1.5">
                  <span class="field-label mb-0 break-words">{{ part.key ? (part.key | translate) : part.label }}{{ part.required ? ' *' : '' }}</span>
                  <div class="flex min-w-0 flex-wrap items-center gap-2">
                    <label class="btn btn-white btn-sm cursor-pointer"><app-icon name="upload_file" [size]="16" />{{ (files()[part.name] ? 'nx.apply.replace' : 'nx.apply.choose') | translate }}
                      <input type="file" class="sr-only" [accept]="types" (change)="pick(part.name, o, $event)" [attr.aria-label]="part.key ? (part.key | translate) : part.label" /></label>
                    @if (files()[part.name]; as f) {
                      <span class="min-w-0 truncate text-[13px]">{{ f.name }} <span class="num text-secondary">{{ size(f.size) }}</span></span>
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="drop(part.name)" [attr.aria-label]="'nx.rc.removeFile' | translate"><app-icon name="close" [size]="16" /></button>
                    }
                  </div>
                  @if (part.name === 'cv') { <p class="text-[12px] text-secondary">{{ 'nx.apply.linkedin' | translate }}</p> }
                  @if (fileErrors()[part.name] || problem(part.name); as p) { <span class="field-error" role="alert">{{ p | translate: { max: o.maxFileMb } }}</span> }
                </div>
              }
              @if (problem('files'); as p) { <span class="field-error" role="alert">{{ p | translate }}</span> }
            </fieldset>

            <section class="card grid gap-4 p-6">
              <h2 class="card-title">{{ 'nx.apply.consentTitle' | translate }}</h2>
              <p class="whitespace-pre-line text-[13px] leading-relaxed">{{ notice() }}</p>
              <label class="flex items-start gap-2 text-[13px] font-medium"><input type="checkbox" class="mt-0.5" name="consent" [(ngModel)]="form.consent" [disabled]="busy()" />{{ 'nx.apply.consent' | translate }} *</label>
              @if (problem('consent'); as p) { <span class="field-error">{{ p | translate }}</span> }
              @if (error(); as e) { <p class="field-error" role="alert">{{ e | translate }}</p> }
              @else if (tried() && missing()) { <p class="field-error" role="alert">{{ 'nx.apply.err.check' | translate }}</p> }
              <button type="submit" class="btn btn-black h-11" [disabled]="busy()">{{ (busy() ? 'nx.apply.sending' : 'nx.apply.send') | translate }}</button>
            </section>
          </form>
        } @else {
          <div class="card grid place-items-center gap-2 p-8 text-center" role="alert">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="link_off" /></span>
            <h1 class="card-title mt-2">{{ (closed() ? 'nx.apply.closedTitle' : 'nx.apply.errorTitle') | translate }}</h1>
            <p class="text-[13px] text-secondary">{{ (closed() ? 'nx.apply.closedText' : 'nx.apply.errorText') | translate }}</p>
          </div>
        }
      </div>
    </div>
  `,
})
export class ApplyComponent implements OnInit {
  protected i18n = inject(TranslationService);
  private api = inject(JobApplicationApi);
  private route = inject(ActivatedRoute);

  readonly types = APPLY_TYPES;
  private token = '';
  form = emptyApplication();
  loading = signal(true);
  closed = signal(false);
  busy = signal(false);
  sent = signal(false);
  tried = signal(false);
  error = signal<string | null>(null);
  opening = signal<PublicOpening | null>(null);
  files = signal<Record<string, File>>({});
  fileErrors = signal<Record<string, string>>({});

  notice = computed(() => this.opening()?.consent[this.i18n.currentLang() as LanguageCode] ?? '');
  /** The CV first, then what HR asked for. */
  parts = computed(() => [{ name: 'cv', key: 'nx.rc.cv', label: '', required: true },
    ...(this.opening()?.documents ?? []).map(d => ({ name: documentPart(d.id), key: '', label: d.label, required: d.required }))]);
  sought = computed(() => {
    const o = this.opening();
    return ([['nx.rc.f.education', o?.education], ['nx.rc.f.experience', o?.experience], ['nx.rc.f.skills', o?.skills], ['nx.rc.f.languages', o?.languages]] as const)
      .filter(([, text]) => !!text).map(([key, text]) => ({ key, text }));
  });

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.api.opening(this.token).subscribe({
      next: o => { this.opening.set(o); this.loading.set(false); },
      error: (e: { status?: number }) => { this.closed.set(e?.status === 404); this.loading.set(false); },
    });
  }

  language(code: LanguageCode): void { this.i18n.setLanguage(code).subscribe(); }

  size(n: number): string { return formatBytes(n); }

  private problems(): Record<string, string> {
    const o = this.opening();
    return o ? applyProblems(this.form, this.files(), o) : {};
  }

  /** Shown once the candidate has tried to send. */
  problem(field: string): string | null { return this.tried() ? this.problems()[field] ?? null : null; }
  missing(): boolean { return Object.keys(this.problems()).length > 0; }

  pick(part: string, o: PublicOpening, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const wrong = fileProblem(file, o.maxFileMb);
    this.fileErrors.update(e => { const next = { ...e }; if (wrong) next[part] = wrong; else delete next[part]; return next; });
    if (!wrong) this.files.update(f => ({ ...f, [part]: file }));
  }

  drop(part: string): void {
    this.files.update(f => Object.fromEntries(Object.entries(f).filter(([k]) => k !== part)));
  }

  send(o: PublicOpening): void {
    this.tried.set(true);
    this.error.set(null);
    if (this.busy() || Object.keys(applyProblems(this.form, this.files(), o)).length) return;
    this.busy.set(true);
    this.api.apply(this.token, applicationBody(this.form, this.i18n.currentLang()), this.files()).subscribe({
      next: () => { this.busy.set(false); this.sent.set(true); },
      error: (e: { status?: number }) => { this.busy.set(false); this.error.set(applyError(e?.status)); },
    });
  }
}
