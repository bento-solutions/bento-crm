import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import {
  ApplicationForm, ApplicationQuestion, ConsentTexts, Opening, PROOF_KINDS, ProofDocument, ProofKind, QUESTION_KINDS, RecruitmentApi,
} from '../../services/domains/recruitment.service';
import { errorDetail } from '../ledger/ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { lines } from './candidate-core';

interface QuestionRow { q: ApplicationQuestion; options: string }

const MAX_QUESTIONS = 30;
const MAX_DOCUMENTS = 9;

/** HR's side of the public application form: its link, the questions, the documents asked for, and the consent notice. */
@Component({
  selector: 'app-application-form',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.rc.app.title' | translate" [subtitle]="opening().title" [width]="820" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      @if (form(); as a) {
        <fieldset class="m-0 grid gap-5 border-0 p-0 text-[13px]" [disabled]="busy()">
          <section class="grid gap-2 rounded-xl bg-tile p-4">
            <h4 class="text-[14px] font-semibold">{{ 'nx.rc.app.link' | translate }}</h4>
            @if (a.url) {
              <div class="flex flex-wrap gap-2">
                <input class="field num min-w-0 flex-1" name="ap-url" dir="ltr" readonly [value]="a.url" [attr.aria-label]="'nx.rc.app.link' | translate" />
                <button type="button" class="btn btn-black" (click)="copyLink.emit(a.url)"><app-icon name="content_copy" [size]="16" />{{ 'nx.rc.app.copy' | translate }}</button>
                <a class="btn btn-white" [href]="a.url" target="_blank" rel="noopener"><app-icon name="open_in_new" [size]="16" />{{ 'nx.rc.app.preview' | translate }}</a>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="btn btn-white btn-sm" (click)="renew()">{{ 'nx.rc.app.renew' | translate }}</button>
                <button type="button" class="btn btn-white btn-sm" (click)="close()">{{ 'nx.rc.app.close' | translate }}</button>
              </div>
            } @else {
              <p class="text-secondary">{{ (opening().status !== 'OPEN' ? 'nx.rc.app.notOpen' : a.closed ? 'nx.rc.app.isClosed' : 'nx.rc.app.none') | translate }}</p>
              @if (opening().status === 'OPEN') { <button type="button" class="btn btn-black btn-sm justify-self-start" (click)="link()">{{ 'nx.rc.app.create' | translate }}</button> }
            }
          </section>

          <section class="grid gap-2">
            <div class="flex items-center gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.app.questions' | translate }}</h4>
              <button type="button" class="btn btn-surface btn-sm ms-auto" [disabled]="questions.length >= maxQuestions" (click)="addQuestion()"><app-icon name="add" [size]="16" />{{ 'nx.rc.app.addQuestion' | translate }}</button></div>
            <p class="text-[12px] text-secondary">{{ 'nx.rc.app.questionsHint' | translate }}</p>
            @for (r of questions; track r; let i = $index) {
              <div class="grid gap-2 rounded-xl bg-tile p-3">
                <div class="flex flex-wrap items-center gap-2">
                  <input class="field min-w-[200px] flex-1" [name]="'q-l' + i" [(ngModel)]="r.q.label" maxlength="300" [placeholder]="'nx.rc.app.question' | translate" [attr.aria-label]="'nx.rc.app.question' | translate" />
                  <select class="field w-40" [name]="'q-k' + i" [(ngModel)]="r.q.kind" [attr.aria-label]="'nx.rc.app.answerType' | translate">
                    @for (k of questionKinds; track k) { <option [ngValue]="k">{{ ('nx.rc.app.kind.' + k) | translate }}</option> }</select>
                  <label class="flex items-center gap-1.5"><input type="checkbox" [name]="'q-r' + i" [(ngModel)]="r.q.required" />{{ 'nx.rc.app.required' | translate }}</label>
                  <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="i === 0" (click)="up(i)" [attr.aria-label]="'nx.rc.app.moveUp' | translate"><app-icon name="arrow_upward" [size]="16" /></button>
                  <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="questions.splice(i, 1)" [attr.aria-label]="'nx.rc.p.remove' | translate"><app-icon name="close" [size]="16" /></button>
                </div>
                @if (r.q.kind === 'CHOICE') {
                  <label><span class="field-label">{{ 'nx.rc.app.options' | translate }}</span><textarea class="field h-20 py-2" [name]="'q-o' + i" [(ngModel)]="r.options"></textarea></label>
                }
              </div>
            }
          </section>

          <section class="grid gap-2">
            <div class="flex items-center gap-2"><h4 class="text-[14px] font-semibold">{{ 'nx.rc.app.documents' | translate }}</h4>
              <button type="button" class="btn btn-surface btn-sm ms-auto" [disabled]="documents.length >= maxDocuments" (click)="addDocument()"><app-icon name="add" [size]="16" />{{ 'nx.rc.app.addDocument' | translate }}</button></div>
            <p class="text-[12px] text-secondary">{{ 'nx.rc.app.documentsHint' | translate }}</p>
            @for (d of documents; track d; let i = $index) {
              <div class="flex flex-wrap items-center gap-2 rounded-xl bg-tile p-3">
                <select class="field w-44" [name]="'d-k' + i" [ngModel]="d.kind" (ngModelChange)="setKind(d, $event)" [attr.aria-label]="'nx.rc.app.documentType' | translate">
                  @for (k of proofKinds; track k) { <option [ngValue]="k">{{ ('nx.rc.app.doc.' + k) | translate }}</option> }</select>
                <input class="field min-w-[200px] flex-1" [name]="'d-l' + i" [(ngModel)]="d.label" maxlength="160" [placeholder]="'nx.rc.app.documentLabel' | translate" [attr.aria-label]="'nx.rc.app.documentLabel' | translate" />
                <label class="flex items-center gap-1.5"><input type="checkbox" [name]="'d-r' + i" [(ngModel)]="d.required" />{{ 'nx.rc.app.required' | translate }}</label>
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="documents.splice(i, 1)" [attr.aria-label]="'nx.rc.p.remove' | translate"><app-icon name="close" [size]="16" /></button>
              </div>
            }
          </section>
          @if (!valid()) { <p class="field-error">{{ 'nx.rc.app.invalid' | translate }}</p> }
          <div class="flex justify-end"><button type="button" class="btn btn-black" [disabled]="!valid()" (click)="save()">{{ 'nx.rc.app.save' | translate }}</button></div>

          @if (consent(); as t) {
            <details class="border-t border-line pt-3">
              <summary class="cursor-pointer text-[14px] font-semibold">{{ 'nx.rc.app.consent' | translate }}</summary>
              <div class="mt-2 grid gap-2">
                <p class="text-[12px] text-secondary">{{ 'nx.rc.app.consentHint' | translate }}</p>
                @for (l of i18n.availableLanguages; track l.code) {
                  <label><span class="field-label">{{ l.nativeLabel }} · {{ (t.custom.includes(l.code) ? 'nx.rc.app.consentOwn' : 'nx.rc.app.consentDefault') | translate }}</span>
                    <textarea class="field h-32 py-2" [name]="'ct-' + l.code" [dir]="l.dir" [(ngModel)]="t[l.code]" maxlength="5000"></textarea></label>
                }
                <button type="button" class="btn btn-black justify-self-end" (click)="saveConsent(t)">{{ 'nx.rc.app.consentSave' | translate }}</button>
              </div>
            </details>
          }
        </fieldset>
      } @else { <div class="skeleton h-40" aria-busy="true"></div> }
    </app-dialog>
  `,
})
export class ApplicationFormComponent implements OnInit {
  private api = inject(RecruitmentApi);
  protected i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  opening = input.required<Opening>();
  copyLink = output<string>();
  /** The link changed: the opening shown behind is out of date. */
  changed = output<void>();
  closed = output<void>();

  readonly questionKinds = QUESTION_KINDS;
  readonly proofKinds = PROOF_KINDS;
  readonly maxQuestions = MAX_QUESTIONS;
  readonly maxDocuments = MAX_DOCUMENTS;
  busy = signal(false);
  form = signal<ApplicationForm | null>(null);
  consent = signal<ConsentTexts | null>(null);
  questions: QuestionRow[] = [];
  documents: ProofDocument[] = [];

  ngOnInit(): void {
    this.api.applicationForm(this.opening().id).subscribe({ next: a => this.fill(a), error: e => { this.fail(e); this.closed.emit(); } });
    this.api.consent().subscribe({ next: t => this.consent.set({ ...t, custom: t.custom ?? [] }), error: e => this.fail(e) });
  }

  private fill(a: ApplicationForm): void {
    this.form.set(a);
    this.questions = (a.questions ?? []).map(q => ({ q: { ...q }, options: (q.options ?? []).join('\n') }));
    this.documents = (a.documents ?? []).map(d => ({ ...d }));
  }

  addQuestion(): void { this.questions.push({ q: { label: '', kind: 'TEXT', options: [], required: false }, options: '' }); }
  addDocument(): void { this.documents.push({ label: this.i18n.t('nx.rc.app.doc.CIN'), kind: 'CIN', required: true }); }
  up(i: number): void { this.questions.splice(i - 1, 0, ...this.questions.splice(i, 1)); }

  /** The label follows the type until HR writes its own. */
  setKind(d: ProofDocument, kind: ProofKind): void {
    if (!d.label.trim() || d.label === this.i18n.t('nx.rc.app.doc.' + d.kind)) d.label = kind === 'OTHER' ? '' : this.i18n.t('nx.rc.app.doc.' + kind);
    d.kind = kind;
  }

  valid(): boolean {
    return this.questions.every(r => r.q.label.trim() && (r.q.kind !== 'CHOICE' || lines(r.options).length >= 2)) && this.documents.every(d => d.label.trim());
  }

  save(): void {
    const questions = this.questions.map(r => ({ ...r.q, label: r.q.label.trim(), options: r.q.kind === 'CHOICE' ? lines(r.options) : [] }));
    this.run(this.api.saveApplicationForm(this.opening().id, questions, this.documents.map(d => ({ ...d, label: d.label.trim() }))), a => {
      this.fill(a);
      this.toast.show(this.i18n.t('nx.rc.app.saved'), { type: 'success' });
    });
  }

  link(): void { this.run(this.api.newApplicationLink(this.opening().id), a => this.linked(a)); }

  async renew(): Promise<void> {
    if (await this.confirm.ask({ title: this.i18n.t('nx.rc.app.renew'), message: this.i18n.t('nx.rc.app.renewText') })) this.link();
  }

  async close(): Promise<void> {
    if (!await this.confirm.ask({ title: this.i18n.t('nx.rc.app.close'), message: this.i18n.t('nx.rc.app.closeText') })) return;
    this.run(this.api.closeApplicationLink(this.opening().id), a => this.linked(a));
  }

  /** Only the link: questions being written stay as they are. */
  private linked(a: ApplicationForm): void {
    this.form.update(f => f && { ...f, url: a.url, closed: a.closed });
    this.changed.emit();
  }

  saveConsent(t: ConsentTexts): void {
    this.run(this.api.saveConsent({ en: t.en, fr: t.fr, ar: t.ar }), x => {
      this.consent.set({ ...x, custom: x.custom ?? [] });
      this.toast.show(this.i18n.t('nx.rc.app.consentSaved'), { type: 'success' });
    });
  }

  private run<T>(call: Observable<T>, done: (v: T) => void): void {
    this.busy.set(true);
    call.subscribe({ next: v => { this.busy.set(false); done(v); }, error: e => { this.busy.set(false); this.fail(e); } });
  }

  private fail(e: unknown): void { this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' }); }
}
