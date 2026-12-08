import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { shortDate } from '../../shared/bank.util';
import { ChecklistDetail, ChecklistItem } from '../../services/domains/checklist.service';
import { HeroComponent } from '../../kit/hero.component';
import { IconComponent } from '../../kit/icon.component';
import { PortalApi, saveBlob } from '../portal-api.service';
import { UPLOAD_ACCEPT, checklistProgress, itemBadge, needsFile } from '../portal.util';
import { PortalNoticeComponent, chipOf, heroParts } from '../portal-ui';

/**
 * One checklist: each document asked for, with a button to send it (a PDF, or a photo taken
 * with the phone), why it was refused when it was, and the client's own file once sent.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-portal-checklist-detail',
  imports: [RouterLink, TranslatePipe, HeroComponent, IconComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-4">
      <a routerLink="/portal/checklists" class="inline-flex items-center gap-1 justify-self-start text-[13px] font-semibold text-black no-underline hover:underline">
        <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" />{{ 'portal.checklists.title' | translate }}
      </a>
      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }
      @if (done()) { <app-portal-notice tone="success">{{ done() }}</app-portal-notice> }

      @if (detail(); as d) {
        <div class="grid gap-2">
          <app-hero [label]="'checklists.acceptedOf' | translate: { done: d.request.accepted, total: d.request.items }" [figure]="title(d).figure" [trailing]="title(d).trailing" [compact]="true" />
          @if (d.request.period || d.request.dueDate) {
            <p class="text-[13px] text-secondary">
              @if (d.request.period) { {{ d.request.period }} · }
              @if (d.request.dueDate) { <span class="num" [class.text-danger]="d.request.overdue">{{ 'portal.checklists.dueOn' | translate: { date: date(d.request.dueDate) } }}</span> }
            </p>
          }
          <div class="h-1.5 overflow-hidden rounded-full bg-surface">
            <span class="block h-full rounded-full" [class]="d.request.items > 0 && d.request.accepted === d.request.items ? 'bg-primary' : 'bg-black'" [style.width.%]="progress(d)"></span>
          </div>
        </div>
        @if (d.note) { <p class="card whitespace-pre-line break-words px-5 py-4 text-[13px]">{{ d.note }}</p> }

        <div class="grid gap-2">
          @for (x of d.items ?? []; track x.id) {
            <section class="card grid gap-2 px-5 py-4">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <h2 class="break-words text-[14px] font-medium">{{ x.label }}</h2>
                  @if (!x.required) { <p class="text-[12px] text-secondary">{{ 'checklists.optional' | translate }}</p> }
                </div>
                <span class="chip flex-none" [class]="chip(x)">{{ ('portal.itemStatus.' + x.status) | translate }}</span>
              </div>
              @if (x.status === 'REJECTED' && x.reviewNote) {
                <p class="break-words rounded-[14px] bg-neg-bg px-4 py-3 text-[13px] text-neg"><span class="font-semibold">{{ 'portal.checklists.rejectedBecause' | translate }}</span> {{ x.reviewNote }}</p>
              }
              @if (x.status === 'RECEIVED') { <p class="text-[12px] text-secondary">{{ 'portal.checklists.receivedHint' | translate }}</p> }
              @if (x.fileId || (d.request.status === 'OPEN' && canSend(x))) {
                <div class="flex flex-wrap items-center gap-2">
                  @if (x.fileId) {
                    <button type="button" class="btn btn-white btn-sm min-w-0 max-w-full" (click)="download(x)">
                      <app-icon name="attach_file" [size]="16" /><span class="truncate">{{ x.fileName || ('portal.checklists.yourFile' | translate) }}</span>
                    </button>
                  }
                  @if (d.request.status === 'OPEN' && canSend(x)) {
                    <button type="button" class="btn btn-black btn-sm ms-auto" [disabled]="busy()" (click)="pick(x)">
                      <app-icon name="upload" [size]="16" />{{ (busy() === x.id ? 'portal.checklists.sending' : (x.status === 'REJECTED' ? 'portal.checklists.sendAgain' : 'portal.checklists.send')) | translate }}
                    </button>
                  }
                </div>
              }
            </section>
          }
        </div>
        <p class="text-[12px] text-secondary">{{ 'portal.checklists.fileHint' | translate }}</p>
        <input #fileInput type="file" class="hidden" [accept]="accept" (change)="onFile($event)" />
      } @else if (!error()) {
        <div class="card grid gap-3 p-5" role="status" [attr.aria-label]="'nx.common.loading' | translate">
          <div class="skeleton h-5 w-40"></div>
          <div class="skeleton h-[72px] w-full"></div>
          <div class="skeleton h-[72px] w-full"></div>
        </div>
      }
    </div>
  `,
})
export class PortalChecklistDetailComponent implements OnInit {
  private api = inject(PortalApi);
  private route = inject(ActivatedRoute);
  private i18n = inject(TranslationService);
  private fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly accept = UPLOAD_ACCEPT;

  detail = signal<ChecklistDetail | null>(null);
  /** The id of the item whose file is being sent. */
  busy = signal<string | null>(null);
  error = signal<string | null>(null);
  done = signal<string | null>(null);
  private target: ChecklistItem | null = null;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.api.checklist(id).subscribe({ next: d => this.detail.set(d), error: e => this.fail(e) });
  }

  canSend(x: ChecklistItem): boolean { return needsFile(x); }

  pick(x: ChecklistItem): void {
    this.target = x;
    const input = this.fileInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    const x = this.target;
    if (!file || !x) return;
    this.busy.set(x.id);
    this.error.set(null);
    this.done.set(null);
    this.api.upload(x.id, file).subscribe({
      next: d => {
        this.busy.set(null);
        this.detail.set(d);
        this.done.set(this.i18n.t('portal.checklists.sent', { label: x.label }));
      },
      error: e => { this.busy.set(null); this.fail(e); },
    });
  }

  download(x: ChecklistItem): void {
    this.api.checklistFile(x.id).subscribe({
      next: blob => saveBlob(blob, x.fileName || 'document'),
      error: e => this.fail(e),
    });
  }

  badge(x: ChecklistItem): string { return itemBadge(x.status); }
  progress(d: ChecklistDetail): number { return checklistProgress(d.request); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.error.set(errorDetail(e) || this.i18n.t('portal.error'));
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected chip(x: ChecklistItem): string { return chipOf(this.badge(x)); }
  protected title(d: ChecklistDetail): { figure: string; trailing: string } { return heroParts(d.request.title ?? ''); }
}
