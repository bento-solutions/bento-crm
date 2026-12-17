import { Component, DestroyRef, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { FilePreviewComponent } from '../shared/file-preview.component';
import { formatBytes, totalsMismatch } from '../shared/documents.util';
import { ContactOption, DriveApi } from '../services/domains/drive.service';
import { BankAccount, BankApi } from '../services/domains/bank.service';
import { maskAccountNumber } from '../shared/bank.util';
import { NativeService } from '../core/services/native.service';
import {
  BookRequest, InboundApi, InboundDocument, InboundKind, InboundStatus,
} from '../services/domains/inbound.service';
import { PageComponent } from '../kit/page.component';
import { ExpenseAccountFieldComponent } from '../shared/expense-account-field.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

interface ReviewForm {
  supplierMode: 'existing' | 'new';
  partnerId: string | null;
  supplierName: string;
  supplierIce: string;
  supplierIf: string;
  supplierEmail: string;
  supplierPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
}

const STATUSES: InboundStatus[] = ['NEEDS_REVIEW', 'BOOKED', 'QUEUED', 'FILED', 'DUPLICATE', 'IGNORED', 'FAILED'];
const PAGE_SIZE = 25;

function blank(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Documents inbox: supplier invoices and bank statements that arrive by email, WhatsApp or upload.
 * The AI reader books what it is sure of; the rest waits here under "To check", where a person
 * confirms or corrects what was read, beside the document itself, before it is booked.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-inbound-documents',
  host: { '(document:keydown.escape)': 'escapeKey()' },
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, SegmentedComponent, PaginatorComponent, EmptyStateComponent, FilePreviewComponent, ExpenseAccountFieldComponent],
  template: `
    <app-page [label]="'inboundDocs.title' | translate" [figure]="'' + (counts()['NEEDS_REVIEW'] ?? 0)" [trailing]="heroTrailing()"
      [action]="canUpload() ? ('inboundDocs.upload' | translate) : ''" (act)="uploadOpen.set(true)">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="card-desc min-w-0 flex-1 basis-[280px]">{{ 'inboundDocs.subtitle' | translate }}</p>
        <div class="flex flex-wrap gap-1">
          <button type="button" class="btn btn-surface btn-sm" (click)="reload()"><app-icon name="refresh" [size]="16" />{{ 'inboundDocs.refresh' | translate }}</button>
          @if (canSeeSettings()) {
            <a routerLink="/settings/inboxes" class="btn btn-surface btn-sm"><app-icon name="alternate_email" [size]="16" />{{ 'inboundDocs.addresses' | translate }}</a>
          }
          @if (canUpload() && canTakePhoto) {
            <button type="button" class="btn btn-surface btn-sm" [disabled]="busy()" (click)="takePhoto()"><app-icon name="photo_camera" [size]="16" />{{ (busy() && photoUploading() ? 'inboundDocs.reading' : 'inboundDocs.takePhoto') | translate }}</button>
            <input #photoInput type="file" class="hidden" accept="image/*" capture="environment" tabindex="-1" [attr.aria-label]="'inboundDocs.takePhoto' | translate" (change)="onPhotoPick($event)" />
          }
        </div>
      </div>

      <section class="card px-3 pb-4 pt-3">
        <div class="hscroll pb-2">
          <app-segmented class="min-w-[760px]" [options]="statusOptions()" [value]="status()" (valueChange)="setStatus($any($event))" />
        </div>

        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'inboundDocs.file' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'inboundDocs.channel' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'inboundDocs.sender' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'inboundDocs.received' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'inboundDocs.supplier' | translate }}</th>
              <th class="hidden min-[640px]:table-cell"><span class="block text-end">{{ 'inboundDocs.total' | translate }}</span></th>
              <th>{{ 'inboundDocs.statusLabel' | translate }}</th>
              <th class="hidden min-[640px]:table-cell">{{ 'inboundDocs.reason' | translate }}</th>
              <th class="hidden min-[640px]:table-cell"><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (d of docs(); track d.id) {
                <tr [class]="selected()?.id === d.id ? 'bg-white' : ''">
                  <td class="max-w-44 min-[640px]:max-w-64">
                    <button type="button" class="block w-full min-w-0 truncate border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="open(d)">{{ d.fileName || '—' }}</button>
                    <div class="truncate text-[12px] text-secondary">{{ ('inboundDocs.kind.' + d.kind) | translate }}@if (d.subject) { · {{ d.subject }} }</div>
                    <div class="truncate text-[12px] text-secondary min-[1024px]:hidden">@if (d.partnerName || d.extraction?.supplierName) { {{ d.partnerName || d.extraction?.supplierName }} · }<span class="num min-[768px]:hidden">{{ dateTime(d.receivedAt) }}</span>@if (has(d.extraction?.total)) { <span class="num min-[640px]:hidden"> · {{ money(d.extraction?.total, d.extraction?.currency) }}</span> }</div>
                    @if (d.reviewReason || d.error) { <div class="mt-1 whitespace-normal break-words text-[12px] text-secondary min-[640px]:hidden">{{ d.reviewReason || d.error }}</div> }
                  </td>
                  <td class="hidden whitespace-nowrap min-[768px]:table-cell"><span class="chip chip-neutral gap-1"><app-icon [name]="channelIcon(d.channel)" [size]="14" />{{ channelLabel(d.channel) }}</span></td>
                  <td class="t-muted hidden max-w-48 truncate min-[1024px]:table-cell">{{ d.sender || '—' }}</td>
                  <td class="t-muted num hidden whitespace-nowrap min-[768px]:table-cell">{{ dateTime(d.receivedAt) }}</td>
                  <td class="hidden max-w-48 truncate min-[1024px]:table-cell">{{ d.partnerName || d.extraction?.supplierName || '—' }}</td>
                  <td class="t-num hidden whitespace-nowrap min-[640px]:table-cell">{{ has(d.extraction?.total) ? money(d.extraction?.total, d.extraction?.currency) : '—' }}</td>
                  <td><span class="chip" [class]="statusTone(d.status)">{{ ('inboundDocs.status.' + d.status) | translate }}</span>
                    @if (d.status === 'BOOKED' && d.invoiceNumber) { <div class="num mt-1 text-[12px] text-secondary">{{ d.invoiceNumber }}</div> }</td>
                  <td class="t-muted hidden min-w-32 max-w-64 text-[12px] min-[640px]:table-cell">{{ d.reviewReason || d.error || '' }}</td>
                  <td class="hidden text-end min-[640px]:table-cell">
                    @if (isReviewable(d) || isStatementReview(d)) {
                      <button type="button" class="btn btn-black btn-sm" (click)="open(d)">{{ 'inboundDocs.review' | translate }}</button>
                    } @else {
                      <button type="button" class="btn btn-white btn-sm" (click)="open(d)">{{ 'inboundDocs.view' | translate }}</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="9"><app-empty-state icon="move_to_inbox" [title]="'inboundDocs.emptyTitle' | translate" [text]="'inboundDocs.emptyText' | translate" /></td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (totalPages() > 1) {
          <app-paginator [total]="total()" [size]="pageSize" [page]="page()" (pageChange)="goPage($event)" />
        }
      </section>
    </app-page>

    <!-- Upload -->
    <app-dialog [open]="uploadOpen()" [title]="'inboundDocs.upload' | translate" [closeLabel]="'inboundDocs.cancel' | translate" (closed)="uploadClosed()">
      <div class="card grid gap-3 p-4">
        <div role="radiogroup" [attr.aria-label]="'inboundDocs.kindLabel' | translate" class="grid gap-1.5">
          @for (k of uploadKinds; track k) {
            <label class="tile-white flex cursor-pointer items-center gap-2.5 px-3 py-2.5">
              <input type="radio" name="kind" class="accent-black" [value]="k" [checked]="uploadKind() === k" (change)="uploadKind.set(k)" />
              <span class="text-[13px]">{{ ('inboundDocs.kind.' + k) | translate }}</span>
            </label>
          }
        </div>
        <label class="block"><span class="field-label">{{ 'inboundDocs.file' | translate }}</span>
          <input type="file" class="block w-full text-[13px] text-secondary file:me-3 file:h-9 file:cursor-pointer file:rounded-[10px] file:border-0 file:bg-white file:px-3.5 file:text-[12px] file:font-medium file:text-black" accept="application/pdf,image/*" (change)="onUploadPick($event)" /></label>
        <p class="text-[12px] text-secondary">{{ 'inboundDocs.uploadHint' | translate }}</p>
      </div>
      <div class="mt-4 flex justify-end gap-1">
        <button type="button" class="btn btn-white border border-line" (click)="closeUpload()">{{ 'inboundDocs.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || !uploadFile()" (click)="upload()">{{ (busy() ? 'inboundDocs.reading' : 'inboundDocs.uploadAction') | translate }}</button>
      </div>
    </app-dialog>

    <!-- Review / detail -->
    <app-dialog [open]="!!selected()" [title]="selected()?.fileName || '—'" [subtitle]="headline()" [width]="1120" [closeLabel]="'inboundDocs.close' | translate" (closed)="reviewClosed()">
      @if (selected(); as d) {
        <div class="grid min-h-0 gap-4 min-[1024px]:grid-cols-2">
          <div class="h-[50dvh] min-h-0 min-[1024px]:h-[70dvh]">
            @if (d.fileId) {
              <app-file-preview class="h-full" [fileId]="d.fileId" [contentType]="d.contentType" [fileName]="d.fileName || ''" />
            }
          </div>

          <div class="card grid min-w-0 content-start gap-4 p-4 min-[1024px]:max-h-[70dvh] min-[1024px]:overflow-y-auto">
            <div><span class="chip" [class]="statusTone(d.status)">{{ ('inboundDocs.status.' + d.status) | translate }}</span></div>

            @if (d.reviewReason || d.error) {
              <p class="tile-white flex items-start gap-2 px-3 py-2.5 text-[13px]" [class]="d.status === 'FAILED' ? 'text-danger' : 'text-conf-mid'" role="alert">
                <app-icon [name]="d.status === 'FAILED' ? 'error' : 'warning'" [size]="18" class="flex-none" /><span class="min-w-0 break-words">{{ d.reviewReason || d.error }}</span>
              </p>
            }

            @if (d.status === 'BOOKED' && d.invoiceId) {
              <div class="flex flex-wrap items-center gap-2 rounded-[14px] bg-primary-wash px-3 py-2.5 text-[13px]">
                <app-icon name="check_circle" [size]="18" class="flex-none text-conf-high" />
                <span>{{ 'inboundDocs.bookedAs' | translate: { number: d.invoiceNumber || '' } }}</span>
                <button type="button" class="btn btn-white btn-sm" (click)="openInvoice()">{{ 'inboundDocs.openInvoice' | translate }}</button>
              </div>
            }

            @if (form(); as f) {
              <fieldset class="grid gap-3" [disabled]="busy() || !canBook()">
                <div>
                  <span class="field-label">{{ 'inboundDocs.supplier' | translate }}</span>
                  <app-segmented [options]="supplierModes()" [value]="f.supplierMode" (valueChange)="f.supplierMode = $any($event)" />
                </div>
                @if (f.supplierMode === 'existing') {
                  <label class="block"><span class="field-label">{{ 'inboundDocs.vendor' | translate }}</span>
                    <select class="field" [(ngModel)]="f.partnerId">
                      <option [ngValue]="null">{{ 'inboundDocs.pickVendor' | translate }}</option>
                      @for (v of vendors(); track v.id) { <option [ngValue]="v.id">{{ v.name }}</option> }
                    </select></label>
                  @if (d.extraction?.supplierName) {
                    <p class="text-[12px] text-secondary">{{ 'inboundDocs.readAs' | translate: { name: d.extraction?.supplierName || '' } }}</p>
                  }
                } @else {
                  <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
                    <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'inboundDocs.supplierName' | translate }}</span>
                      <input class="field" [(ngModel)]="f.supplierName" maxlength="255" /></label>
                    <label class="block"><span class="field-label">{{ 'nx.aib.inbound.ice' | translate }}</span>
                      <input class="field num" [(ngModel)]="f.supplierIce" maxlength="30" /></label>
                    <label class="block"><span class="field-label">{{ 'nx.aib.inbound.if' | translate }}</span>
                      <input class="field num" [(ngModel)]="f.supplierIf" maxlength="30" /></label>
                    <label class="block"><span class="field-label">{{ 'inboundDocs.email' | translate }}</span>
                      <input type="email" class="field" [(ngModel)]="f.supplierEmail" maxlength="255" /></label>
                    <label class="block"><span class="field-label">{{ 'inboundDocs.phone' | translate }}</span>
                      <input type="tel" class="field" [(ngModel)]="f.supplierPhone" maxlength="40" /></label>
                  </div>
                }

                <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-3">
                  <label class="block"><span class="field-label">{{ 'inboundDocs.invoiceNumber' | translate }}</span>
                    <input class="field" [(ngModel)]="f.invoiceNumber" maxlength="100" /></label>
                  <label class="block"><span class="field-label">{{ 'inboundDocs.invoiceDate' | translate }}</span>
                    <input type="date" class="field num" [(ngModel)]="f.invoiceDate" /></label>
                  <label class="block"><span class="field-label">{{ 'inboundDocs.dueDate' | translate }}</span>
                    <input type="date" class="field num" [(ngModel)]="f.dueDate" /></label>
                  <label class="block"><span class="field-label">{{ 'inboundDocs.subtotal' | translate }}</span>
                    <input type="number" step="0.01" class="field num" [(ngModel)]="f.subtotal" /></label>
                  <label class="block"><span class="field-label">{{ 'inboundDocs.tax' | translate }}</span>
                    <input type="number" step="0.01" class="field num" [(ngModel)]="f.tax" /></label>
                  <label class="block"><span class="field-label">{{ 'inboundDocs.totalTtc' | translate }}</span>
                    <input type="number" step="0.01" class="field num" [(ngModel)]="f.total" /></label>
                </div>
                @if (mismatch(f)) {
                  <p class="tile-white flex items-start gap-2 px-3 py-2.5 text-[13px] text-conf-mid" role="alert"><app-icon name="warning" [size]="18" class="flex-none" />{{ 'inboundDocs.mismatch' | translate: { sum: money((f.subtotal ?? 0) + (f.tax ?? 0), d.extraction?.currency) } }}</p>
                }
                <app-expense-account-field [partnerId]="f.supplierMode === 'existing' ? f.partnerId : null" [text]="linesText(d)" [disabled]="!canBook() || busy()" [(value)]="expenseAccount" [(remember)]="rememberAccount" />
                @if (d.extraction?.lines?.length) {
                  <p class="text-[12px] text-secondary">{{ 'inboundDocs.linesKept' | translate: { n: d.extraction?.lines?.length ?? 0 } }}</p>
                }
              </fieldset>
              @if (!canBook()) {
                <p class="text-[12px] text-secondary">{{ 'inboundDocs.noBookRight' | translate }}</p>
              }
            } @else if (d.kind === 'BANK_STATEMENT') {
              @let x = d.extraction ?? {};
              <dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <dt class="text-secondary">{{ 'inboundDocs.stmt.bank' | translate }}</dt><dd>{{ x.bank ? bankName(x.bank) : '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.stmt.accountNumber' | translate }}</dt><dd class="num break-all">{{ x.accountNumber || '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.stmt.period' | translate }}</dt><dd class="num">{{ shortDate(x.periodStart) }} → {{ shortDate(x.periodEnd) }}</dd>
                @if (has(x.rows)) {
                  <dt class="text-secondary">{{ 'inboundDocs.stmt.rows' | translate }}</dt><dd class="num">{{ x.rows }}</dd>
                }
                @if (has(x.rowsImported)) {
                  <dt class="text-secondary">{{ 'inboundDocs.stmt.imported' | translate }}</dt><dd class="num">{{ x.rowsImported }}</dd>
                  <dt class="text-secondary">{{ 'inboundDocs.stmt.skipped' | translate }}</dt><dd class="num">{{ x.rowsSkipped ?? 0 }}</dd>
                }
              </dl>
              @if (d.status === 'FILED' && x.balanceMismatch) {
                <p class="tile-white flex items-start gap-2 px-3 py-2.5 text-[13px] text-conf-mid" role="alert"><app-icon name="warning" [size]="18" class="flex-none" />{{ 'inboundDocs.stmt.mismatch' | translate }}</p>
              }
              @if (d.status === 'FILED') {
                <a routerLink="/bank" [queryParams]="{ tab: 'transactions' }" class="btn btn-white btn-sm justify-self-start">{{ 'inboundDocs.stmt.openBank' | translate }}</a>
              }
              @if (isStatementReview(d)) {
                @if (canImportStatement()) {
                  <fieldset [disabled]="busy()">
                    <label class="block"><span class="field-label">{{ 'inboundDocs.stmt.account' | translate }}</span>
                      <select class="field" [ngModel]="statementAccount()" (ngModelChange)="statementAccount.set($event)">
                        <option [ngValue]="null">{{ 'inboundDocs.stmt.pickAccount' | translate }}</option>
                        @for (a of bankAccounts(); track a.id) { <option [ngValue]="a.id">{{ a.name }} · {{ mask(a.accountNumber) }}</option> }
                      </select></label>
                  </fieldset>
                  @if (!bankAccounts().length) {
                    <p class="text-[12px] text-secondary">{{ 'inboundDocs.stmt.noAccounts' | translate }}</p>
                  }
                } @else {
                  <p class="text-[12px] text-secondary">{{ 'inboundDocs.stmt.noImportRight' | translate }}</p>
                }
                @if (canSeeBank()) {
                  <a routerLink="/bank" [queryParams]="{ tab: 'accounts' }" class="btn btn-white btn-sm justify-self-start">{{ 'inboundDocs.stmt.createAccount' | translate }}</a>
                }
              }
            } @else if (d.extraction; as x) {
              <dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <dt class="text-secondary">{{ 'inboundDocs.supplier' | translate }}</dt><dd>{{ d.partnerName || x.supplierName || '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.invoiceNumber' | translate }}</dt><dd>{{ x.invoiceNumber || '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.invoiceDate' | translate }}</dt><dd class="num">{{ shortDate(x.invoiceDate) }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.dueDate' | translate }}</dt><dd class="num">{{ shortDate(x.dueDate) }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.subtotal' | translate }}</dt><dd class="num">{{ has(x.subtotal) ? money(x.subtotal, x.currency) : '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.tax' | translate }}</dt><dd class="num">{{ has(x.tax) ? money(x.tax, x.currency) : '—' }}</dd>
                <dt class="text-secondary">{{ 'inboundDocs.totalTtc' | translate }}</dt><dd class="num font-semibold">{{ has(x.total) ? money(x.total, x.currency) : '—' }}</dd>
              </dl>
            } @else {
              <p class="text-[13px] text-secondary">{{ 'inboundDocs.notRead' | translate }}</p>
            }
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-end gap-1">
          <span class="num me-auto text-[12px] text-secondary">{{ size(d.fileSize) }}</span>
          @if (canIgnore(d)) {
            <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="ignore(d)">{{ 'inboundDocs.ignore' | translate }}</button>
          }
          @if (canRetry(d)) {
            <button type="button" class="btn btn-surface" [disabled]="busy()" (click)="retry(d)"><app-icon name="refresh" [size]="18" />{{ 'inboundDocs.retry' | translate }}</button>
          }
          @if (isStatementReview(d) && canImportStatement()) {
            <button type="button" class="btn btn-black" [disabled]="busy() || !statementAccount()" (click)="importStatement(d)">{{ (busy() ? 'inboundDocs.reading' : 'inboundDocs.stmt.import') | translate }}</button>
          }
          @if (form() && canBook()) {
            <button type="button" class="btn btn-black" [disabled]="busy() || !bookable()" (click)="book(d)">{{ 'inboundDocs.book' | translate }}</button>
          }
        </div>
      }
    </app-dialog>
  `,
})
export class InboundDocumentsComponent implements OnInit {
  private api = inject(InboundApi);
  private drive = inject(DriveApi);
  private bank = inject(BankApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private router = inject(Router);
  private native = inject(NativeService);
  private photoInput = viewChild<ElementRef<HTMLInputElement>>('photoInput');

  /** The mobile app, or a browser on a touch phone, can take a photo of an invoice. */
  readonly canTakePhoto = this.native.isNative()
    || (typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)')?.matches);
  photoUploading = signal(false);

  readonly statuses = STATUSES;
  readonly uploadKinds: InboundKind[] = ['VENDOR_INVOICE', 'BANK_STATEMENT'];

  status = signal<InboundStatus>('NEEDS_REVIEW');
  counts = signal<Partial<Record<InboundStatus, number>>>({});
  docs = signal<InboundDocument[]>([]);
  total = signal(0);
  page = signal(0);
  busy = signal(false);
  vendors = signal<ContactOption[]>([]);

  uploadOpen = signal(false);
  uploadKind = signal<InboundKind>('VENDOR_INVOICE');
  uploadFile = signal<File | null>(null);

  selected = signal<InboundDocument | null>(null);
  bankAccounts = signal<BankAccount[]>([]);
  statementAccount = signal<string | null>(null);
  private bankAccountsLoaded = false;
  form = signal<ReviewForm | null>(null);

  totalPages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));

  canBook(): boolean {
    return this.state.hasAuthority('INVOICES_CREATE');
  }

  canUpload(): boolean {
    return this.state.hasAuthority('FILES_WRITE');
  }

  canSeeSettings(): boolean {
    return this.state.hasAuthority('INVOICES_READ') || this.state.hasAuthority('PAYMENTS_READ');
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('inboundDocs.title'));
    this.reload();
    this.drive.contacts('VENDOR').subscribe({ next: v => this.vendors.set(v), error: () => { /* typed-in supplier only */ } });
  }

  reload(): void {
    this.api.counts().subscribe({ next: c => this.counts.set(c ?? {}), error: () => { /* tabs show 0 */ } });
    this.api.documents([this.status()], this.page(), PAGE_SIZE).subscribe({
      next: p => { this.docs.set(p.content); this.total.set(p.total); },
      error: e => this.fail(e),
    });
  }

  setStatus(s: InboundStatus): void {
    this.status.set(s);
    this.page.set(0);
    this.reload();
  }

  goPage(p: number): void {
    this.page.set(p);
    this.reload();
  }

  // Upload
  onUploadPick(event: Event): void {
    this.uploadFile.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  closeUpload(): void {
    this.uploadOpen.set(false);
    this.uploadFile.set(null);
  }

  upload(file: File | null = this.uploadFile(), kind: InboundKind = this.uploadKind()): void {
    if (!file) return;
    this.busy.set(true);
    this.api.upload(file, kind).subscribe({
      next: d => {
        this.busy.set(false);
        this.photoUploading.set(false);
        this.closeUpload();
        this.toast.show(this.i18n.t('inboundDocs.uploaded'), { type: 'success' });
        this.status.set(d.status);
        this.page.set(0);
        this.reload();
        if (this.isReviewable(d) || this.isStatementReview(d)) this.open(d);
      },
      error: e => this.fail(e),
    });
  }

  // Photo of a supplier invoice (phones): the camera in the mobile app, the browser's camera
  // picker on a phone's browser. The photo goes through the same upload as a picked file, so the
  // reader extracts it and it lands in the review list.
  takePhoto(): void {
    if (this.busy()) return;
    if (this.native.isNative()) {
      void this.native.takePhoto().then(file => { if (file) this.uploadPhoto(file); });
      return;
    }
    const input = this.photoInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  onPhotoPick(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.uploadPhoto(file);
  }

  private uploadPhoto(file: File): void {
    this.photoUploading.set(true);
    this.upload(file, 'VENDOR_INVOICE');
  }

  // Review
  /** A statement for an account the reader could not find: a person picks the account. */
  isStatementReview(d: InboundDocument): boolean {
    return d.status === 'NEEDS_REVIEW' && d.kind === 'BANK_STATEMENT';
  }

  canImportStatement(): boolean {
    return this.state.hasAuthority('PAYMENTS_WRITE');
  }

  canSeeBank(): boolean {
    return this.state.hasAuthority('PAYMENTS_READ');
  }

  isReviewable(d: InboundDocument): boolean {
    return d.status === 'NEEDS_REVIEW' && d.kind === 'VENDOR_INVOICE';
  }

  /** Setting a document aside or reading it again changes it: write rights for its kind. */
  canChange(d: InboundDocument): boolean {
    const authority = d.kind === 'VENDOR_INVOICE' ? 'INVOICES_WRITE' : d.kind === 'BANK_STATEMENT' ? 'PAYMENTS_WRITE' : 'FILES_WRITE';
    return this.state.hasAuthority(authority);
  }

  canIgnore(d: InboundDocument): boolean {
    return this.canChange(d) && (d.status === 'NEEDS_REVIEW' || d.status === 'FAILED' || d.status === 'QUEUED');
  }

  canRetry(d: InboundDocument): boolean {
    return this.canChange(d) && (d.status === 'NEEDS_REVIEW' || d.status === 'FAILED' || d.status === 'IGNORED');
  }

  open(d: InboundDocument): void {
    this.selected.set(d);
    this.expenseAccount.set(null);
    this.rememberAccount.set(false);
    this.form.set(this.isReviewable(d) ? this.formFrom(d) : null);
    if (this.isStatementReview(d)) this.prepareStatement(d);
  }

  close(): void {
    this.selected.set(null);
    this.form.set(null);
    this.statementAccount.set(null);
  }

  /** Loads the bank accounts once, and preselects the one whose number the statement carries. */
  private prepareStatement(d: InboundDocument): void {
    this.statementAccount.set(null);
    const pick = (accounts: BankAccount[]) => {
      const read = (d.extraction?.accountNumber ?? '').replace(/\s+/g, '');
      const hit = read.length >= 8
        ? accounts.find(a => { const n = a.accountNumber.replace(/\s+/g, ''); return n.includes(read) || read.includes(n); })
        : accounts.length === 1 ? accounts[0] : undefined;
      if (this.selected()?.id === d.id) this.statementAccount.set(hit?.id ?? null);
    };
    if (this.bankAccountsLoaded) { pick(this.bankAccounts()); return; }
    if (!this.canSeeBank()) return;
    this.bank.accounts().subscribe({
      next: a => {
        this.bankAccountsLoaded = true;
        this.bankAccounts.set((a ?? []).filter(x => x.active !== false));
        pick(this.bankAccounts());
      },
      error: () => { /* the account list stays empty; the link to /bank remains */ },
    });
  }

  importStatement(d: InboundDocument): void {
    const accountId = this.statementAccount();
    if (!accountId) return;
    this.busy.set(true);
    this.bank.importDocument(d.id, accountId).subscribe({
      next: r => {
        this.busy.set(false);
        const s = r.importSummary;
        this.toast.show(this.i18n.t('inboundDocs.stmt.importedToast', { n: s.rowsImported, skipped: s.rowsSkipped, matched: r.autoMatched }), {
          type: s.balanceMismatch ? 'warning' : 'success',
        });
        // Show it as filed, with what the import did.
        this.selected.set({
          ...d, status: 'FILED',
          extraction: { ...(d.extraction ?? {}), rowsImported: s.rowsImported, rowsSkipped: s.rowsSkipped, balanceMismatch: s.balanceMismatch, bankAccountId: accountId },
        });
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  bankName(b: string): string {
    const key = `bank.bankName.${b}`;
    const label = this.i18n.t(key);
    return label === key ? b : label;
  }

  mask(n: string | null | undefined): string {
    return maskAccountNumber(n);
  }

  /** Escape closes whichever dialog is open, unless a request is running. */
  onEscape(): void {
    if (this.busy()) return;
    if (this.uploadOpen()) this.closeUpload();
    else if (this.selected()) this.close();
  }

  private formFrom(d: InboundDocument): ReviewForm {
    const x = d.extraction ?? {};
    const name = (x.supplierName ?? '').trim().toLowerCase();
    const match = d.partnerId ?? (name ? this.vendors().find(v => v.name.trim().toLowerCase() === name)?.id : null) ?? null;
    return {
      supplierMode: match || !name ? 'existing' : 'new',
      partnerId: match,
      supplierName: blank(x.supplierName), supplierIce: blank(x.supplierIce), supplierIf: blank(x.supplierIf),
      supplierEmail: blank(x.supplierEmail), supplierPhone: blank(x.supplierPhone),
      invoiceNumber: blank(x.invoiceNumber), invoiceDate: blank(x.invoiceDate).slice(0, 10), dueDate: blank(x.dueDate).slice(0, 10),
      subtotal: num(x.subtotal), tax: num(x.tax), total: num(x.total),
    };
  }

  mismatch(f: ReviewForm): boolean {
    return totalsMismatch(f.subtotal, f.tax, f.total);
  }

  /** The expense account of the bill under review, and whether the supplier's next bills take it too. */
  protected expenseAccount = signal<string | null>(null);
  protected rememberAccount = signal(false);
  protected linesText(d: InboundDocument): string {
    return (d.extraction?.lines ?? []).map(l => l.description ?? '').filter(Boolean).join(' ; ');
  }

  bookable(): boolean {
    const f = this.form();
    if (!f || num(f.total) === null || !this.expenseAccount()) return false;
    return f.supplierMode === 'existing' ? !!f.partnerId : !!f.supplierName.trim();
  }

  book(d: InboundDocument): void {
    const f = this.form();
    if (!f) return;
    const existing = f.supplierMode === 'existing';
    const opt = (v: string): string | null => v.trim() || null;
    const body: BookRequest = {
      partnerId: existing ? f.partnerId : null,
      supplierName: existing ? null : opt(f.supplierName),
      supplierIce: existing ? null : opt(f.supplierIce),
      supplierIf: existing ? null : opt(f.supplierIf),
      supplierEmail: existing ? null : opt(f.supplierEmail),
      supplierPhone: existing ? null : opt(f.supplierPhone),
      invoiceNumber: opt(f.invoiceNumber),
      invoiceDate: opt(f.invoiceDate),
      dueDate: opt(f.dueDate),
      subtotal: num(f.subtotal),
      tax: num(f.tax),
      total: num(f.total)!,
      lines: d.extraction?.lines ?? null,
      expenseAccountId: this.expenseAccount(),
      rememberExpenseAccount: this.rememberAccount(),
    };
    this.busy.set(true);
    this.api.book(d.id, body).subscribe({
      next: booked => {
        this.busy.set(false);
        this.form.set(null);
        this.selected.set(booked);
        this.toast.show(this.i18n.t('inboundDocs.booked', { number: booked.invoiceNumber || '' }), {
          type: 'success',
          action: booked.invoiceId ? { label: this.i18n.t('inboundDocs.openInvoice'), onClick: () => this.openInvoice() } : undefined,
        });
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  ignore(d: InboundDocument): void {
    this.busy.set(true);
    this.api.ignore(d.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.close();
        this.toast.show(this.i18n.t('inboundDocs.ignored'), { type: 'success' });
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  retry(d: InboundDocument): void {
    this.busy.set(true);
    this.api.retry(d.id).subscribe({
      next: updated => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('inboundDocs.retried'), { type: 'success' });
        this.open(updated);
        this.reload();
      },
      error: e => this.fail(e),
    });
  }

  /** Vendor invoices live under Finance → Vendor invoices. */
  openInvoice(): void {
    this.close();
    this.router.navigate(['/finance'], { queryParams: { tab: 'Vendor' } });
  }

  // Display
  channelLabel(c?: string | null): string {
    return c && ['EMAIL', 'WHATSAPP', 'UPLOAD'].includes(c) ? this.i18n.t('inboundDocs.channel.' + c) : (c ?? '—');
  }

  channelIcon(c?: string | null): string {
    return c === 'EMAIL' ? 'mail' : c === 'WHATSAPP' ? 'chat' : 'upload';
  }

  money(v: number | null | undefined, currency?: string | null): string {
    try {
      return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: currency || 'MAD' }).format(Number(v) || 0);
    } catch {
      return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(Number(v) || 0);
    }
  }

  has(v: unknown): boolean {
    return v !== null && v !== undefined && v !== '';
  }

  size(bytes?: number | null): string {
    return formatBytes(bytes);
  }

  shortDate(iso?: string | null): string {
    return iso ? new Date(iso.slice(0, 10) + 'T00:00:00').toLocaleDateString('fr-FR') : '—';
  }

  dateTime(iso?: string | null): string {
    return iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.photoUploading.set(false);
    const err = e as { error?: { detail?: string } };
    this.toast.show(err?.error?.detail || this.i18n.t('inboundDocs.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly pageSize = PAGE_SIZE;

  statusTone(s: InboundStatus): string {
    switch (s) {
      case 'BOOKED': case 'FILED': return 'chip-pos';
      case 'NEEDS_REVIEW': return 'chip-neutral text-conf-mid';
      case 'FAILED': return 'chip-neg';
      case 'QUEUED': return 'chip-axis';
      default: return 'chip-neutral';
    }
  }

  /** Grey part of the hero figure: the figure counts the documents waiting for a check. */
  protected heroTrailing = computed(() => ' ' + this.i18n.t('inboundDocs.status.NEEDS_REVIEW').toLowerCase());

  protected statusOptions = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    const counts = this.counts();
    return this.statuses.map(s => ({ value: s, label: this.i18n.t('inboundDocs.status.' + s), count: counts[s] ?? 0 }));
  });

  protected supplierModes = computed<SegOption[]>(() => {
    this.i18n.currentLang();
    return [{ value: 'existing', label: this.i18n.t('inboundDocs.existingSupplier') }, { value: 'new', label: this.i18n.t('inboundDocs.newSupplier') }];
  });

  /** Second line of the review dialog's header: kind · channel · sender · received. */
  protected headline = computed(() => {
    this.i18n.currentLang();
    const d = this.selected();
    return d ? [this.i18n.t('inboundDocs.kind.' + d.kind), this.channelLabel(d.channel), d.sender, this.dateTime(d.receivedAt)].filter(Boolean).join(' · ') : '';
  });

  /**
   * The kit dialog also closes on Escape. onEscape() above decides what the key closes (nothing while a
   * request is running), so a close that comes from the key is left to it.
   */
  private viaEscape = false;
  protected escapeKey(): void { this.viaEscape = true; setTimeout(() => (this.viaEscape = false)); this.onEscape(); }
  protected uploadClosed(): void { if (!this.viaEscape) this.closeUpload(); }
  protected reviewClosed(): void { if (!this.viaEscape) this.close(); }

  // Voice commands of this page (voice/commands/inbound.commands.ts) act through these.
  private pick<T>(list: T[], names: (x: T) => (string | null | undefined)[], spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const of = (x: T): string[] => names(x).map(n => normalize(n ?? '')).filter(Boolean);
    const hit = list.find(x => of(x).includes(wanted)) ?? list.find(x => of(x).some(n => n.includes(wanted)));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** The document open in the review dialog. */
  private current(): InboundDocument {
    const d = this.selected();
    if (!d) throw new VoiceError('nx.aib.voice.noDocument');
    return d;
  }
  private reviewForm(): ReviewForm {
    this.current();
    const f = this.form();
    if (!f) throw new VoiceError('nx.aib.voice.notInvoiceReview');
    return f;
  }
  private statementReview(): InboundDocument {
    const d = this.current();
    if (!this.isStatementReview(d) || !this.canImportStatement()) throw new VoiceError('nx.aib.voice.notStatementReview');
    return d;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'inbound.status': s => this.setStatus(String(s) as InboundStatus),
    'inbound.refresh': () => this.reload(),
    'inbound.upload': kind => { this.uploadKind.set(kind ? String(kind) as InboundKind : 'VENDOR_INVOICE'); this.uploadOpen.set(true); },
    'inbound.photo': () => { if (this.canTakePhoto) this.takePhoto(); else this.uploadOpen.set(true); },
    'inbound.open': async name => {
      for (let waited = 0; !this.docs().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      this.open(this.pick(this.docs(), d => [d.fileName, d.partnerName, d.extraction?.supplierName, d.invoiceNumber, d.extraction?.invoiceNumber], name));
    },
    'inbound.close': () => { if (this.uploadOpen()) this.closeUpload(); else if (this.selected()) this.close(); },
    'inbound.supplier': name => {
      const f = this.reviewForm();
      const v = this.pick(this.vendors(), x => [x.name], name);
      this.form.set({ ...f, supplierMode: 'existing', partnerId: v.id });
    },
    'inbound.supplier.new': name => {
      const f = this.reviewForm();
      this.form.set({ ...f, supplierMode: 'new', supplierName: name ? String(name) : f.supplierName });
    },
    'inbound.book': () => {
      this.reviewForm();
      if (!this.canBook()) throw new VoiceError('inboundDocs.noBookRight');
      if (!this.bookable()) throw new VoiceError('nx.aib.voice.notBookable');
      this.book(this.current());
    },
    'inbound.ignore': () => {
      const d = this.current();
      if (!this.canIgnore(d)) throw new VoiceError('nx.aib.voice.notAllowedNow');
      this.ignore(d);
    },
    'inbound.retry': () => {
      const d = this.current();
      if (!this.canRetry(d)) throw new VoiceError('nx.aib.voice.notAllowedNow');
      this.retry(d);
    },
    'inbound.account': name => {
      this.statementReview();
      this.statementAccount.set(this.pick(this.bankAccounts(), a => [a.name, a.accountNumber], name).id);
    },
    'inbound.import': () => {
      const d = this.statementReview();
      if (!this.statementAccount()) throw new VoiceError('nx.aib.voice.noAccount');
      this.importStatement(d);
    },
    'inbound.invoice': () => {
      const d = this.current();
      if (d.status !== 'BOOKED' || !d.invoiceId) throw new VoiceError('nx.aib.voice.notBooked');
      this.openInvoice();
    },
  }));
}
