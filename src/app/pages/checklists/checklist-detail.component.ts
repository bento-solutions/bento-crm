import { Component, ElementRef, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { FilePreviewComponent } from '../../shared/file-preview.component';
import { DriveApi } from '../../services/domains/drive.service';
import {
  ChecklistApi, ChecklistDetail, ChecklistItem, ChecklistItemStatus, ChecklistStatus, RemindResult,
} from '../../services/domains/checklist.service';
import { shortDate } from '../../shared/bank.util';
import { UPLOAD_ACCEPT, checklistProgress, contentTypeFromName, needsFile } from '../../portal/portal.util';
import { errorDetail } from '../bank/bank-labels';
import { DrawerComponent } from '../../kit/drawer.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

interface ItemEdit { id: string; label: string; required: boolean }

/**
 * One checklist in a side panel: its reminders ("Remind now"), and each document asked for with
 * its status. Staff can send a file on the client's behalf, open what was received, accept it or
 * refuse it with a note the client sees, and add, rename or remove documents.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-checklist-detail',
  host: { '(document:keydown.escape)': 'escapeKey()' },
  imports: [FormsModule, TranslatePipe, FilePreviewComponent, DrawerComponent, DialogComponent, IconComponent],
  template: `
    @let d = detail();
    @let r = d.request;
    <app-drawer [open]="true" [title]="r.title" [closeLabel]="'nx.common.close' | translate" (closed)="drawerClosed()">
      <ng-container head>
        <div class="flex flex-wrap items-start gap-3">
          <div class="min-w-0 flex-1">
            <h2 class="card-title break-words">{{ r.title }}</h2>
            <p class="card-desc truncate">{{ r.partnerName || '—' }}@if (r.period) { · {{ r.period }} }</p>
          </div>
          @if (canWrite()) {
            <button type="button" class="btn btn-white btn-sm" (click)="edit.emit(d)"><app-icon name="edit" [size]="16" /> {{ 'bank.edit' | translate }}</button>
          }
        </div>
      </ng-container>

      <div class="grid gap-2">
        <section class="tile-white grid gap-3 px-4 py-4">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="chip" [class]="statusTone(r.status)">{{ ('checklists.status.' + r.status) | translate }}</span>
            @if (r.overdue) { <span class="chip chip-neg">{{ 'checklists.overdue' | translate }}</span> }
            @if (r.toCheck > 0) { <span class="chip chip-axis num">{{ 'checklists.toCheckN' | translate: { n: r.toCheck } }}</span> }
          </div>
          <div>
            <div class="h-1.5 overflow-hidden rounded-full bg-tile" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="progress()" [attr.aria-label]="'checklists.progress' | translate">
              <span class="block h-full rounded-full" [class]="r.items > 0 && r.accepted === r.items ? 'bg-primary' : 'bg-black'" [style.width.%]="progress()"></span>
            </div>
            <p class="num mt-1.5 text-[12px] text-secondary">{{ 'checklists.acceptedOf' | translate: { done: r.accepted, total: r.items } }}@if (r.missing > 0) { · {{ 'checklists.missingN' | translate: { n: r.missing } }} }</p>
          </div>
          <dl class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            <dt class="text-secondary">{{ 'checklists.dueDate' | translate }}</dt><dd class="num" [class.text-danger]="r.overdue">{{ date(r.dueDate) }}</dd>
            <dt class="text-secondary">{{ 'checklists.reminders' | translate }}</dt>
            <dd>@if (r.remindChannel === 'NONE') { {{ 'checklists.channel.NONE' | translate }} } @else { {{ 'checklists.remindSummary' | translate: { channel: channelLabel(r.remindChannel), n: r.remindEveryDays } }} }</dd>
            <dt class="text-secondary">{{ 'checklists.lastReminder' | translate }}</dt>
            <dd><span class="num">{{ r.lastReminderAt ? date(r.lastReminderAt) : '—' }}</span>@if (r.reminderCount > 0) { <span class="text-secondary"> · {{ 'checklists.reminderCount' | translate: { n: r.reminderCount } }}</span> }</dd>
          </dl>
          @if (d.note) { <p class="whitespace-pre-line break-words text-[13px] text-secondary">{{ d.note }}</p> }

          @if (canWrite() && r.status === 'OPEN') {
            <div class="grid justify-items-start gap-2">
              <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="remind()"><app-icon name="notifications_active" [size]="16" /> {{ 'checklists.remindNow' | translate }}</button>
              @if (remindResult(); as res) {
                <div class="tile flex w-full items-start gap-2 px-3 py-2.5 text-[13px]" role="status">
                  <app-icon [name]="res.email || res.whatsapp ? 'check_circle' : 'warning'" [size]="18" [class]="res.email || res.whatsapp ? 'text-conf-high' : 'text-conf-mid'" />
                  <div class="min-w-0">
                    @if (res.email && res.whatsapp) { {{ 'checklists.remindSentBoth' | translate }} }
                    @else if (res.email) { {{ 'checklists.remindSentEmail' | translate }} }
                    @else if (res.whatsapp) { {{ 'checklists.remindSentWhatsapp' | translate }} }
                    @if (res.problem) { <div class="mt-1 text-[12px] text-secondary">{{ res.problem }}</div> }
                  </div>
                </div>
              }
              @if (remindError()) { <p class="flex items-center gap-2 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" /> {{ remindError() }}</p> }
            </div>
          }
        </section>

        <!-- Items -->
        <section class="grid gap-2">
          <h3 class="px-1 pt-2 text-[14px] font-medium">{{ 'checklists.items' | translate }}</h3>
          @for (x of d.items ?? []; track x.id) {
            <div class="tile-white grid gap-2 px-4 py-3">
              @if (editing()?.id === x.id) {
                @if (editing(); as e) {
                  <fieldset class="grid gap-2" [disabled]="busy()">
                    <label><span class="field-label">{{ 'checklists.itemLabel' | translate }}</span>
                      <input class="field bg-surface" maxlength="200" [(ngModel)]="e.label" /></label>
                    <label class="inline-flex cursor-pointer items-center gap-2 text-[12px] text-secondary">
                      <input type="checkbox" class="accent-black" [(ngModel)]="e.required" />{{ 'checklists.required' | translate }}
                    </label>
                    <div class="flex justify-end gap-1">
                      <button type="button" class="btn btn-ghost btn-sm" (click)="editing.set(null)">{{ 'nx.common.cancel' | translate }}</button>
                      <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !e.label.trim()" (click)="saveItem(e)">{{ 'nx.common.save' | translate }}</button>
                    </div>
                  </fieldset>
                }
              } @else {
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="break-words text-[14px] font-medium">{{ x.label }}</div>
                    <div class="text-[12px] text-secondary">
                      @if (!x.required) { {{ 'checklists.optional' | translate }} }
                      @if (x.receivedAt) { @if (!x.required) { · } {{ 'checklists.receivedOn' | translate: { date: date(x.receivedAt) } }} }
                    </div>
                  </div>
                  <span class="chip flex-none" [class]="itemTone(x.status)">{{ ('checklists.itemStatus.' + x.status) | translate }}</span>
                </div>
                @if (x.reviewNote && x.status === 'REJECTED') {
                  <p class="break-words text-[12px] text-danger">{{ 'checklists.rejectedNote' | translate: { note: x.reviewNote } }}</p>
                }
                @if (x.fileId) {
                  <div class="flex min-w-0 items-center gap-1.5">
                    <app-icon name="attach_file" [size]="16" class="flex-none text-faint" />
                    <button type="button" class="min-w-0 truncate border-0 bg-transparent p-0 text-start text-[13px] font-medium underline" (click)="preview.set(x)">{{ x.fileName || ('checklists.file' | translate) }}</button>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8 flex-none" (click)="download(x)" [attr.aria-label]="'drive.download' | translate" [title]="'drive.download' | translate"><app-icon name="download" [size]="16" /></button>
                  </div>
                }

                @if (rejecting()?.id === x.id) {
                  <fieldset class="grid gap-2" [disabled]="busy()">
                    <label><span class="field-label">{{ 'checklists.rejectWhy' | translate }}</span>
                      <textarea class="field h-auto bg-surface py-2.5" rows="2" maxlength="500" [(ngModel)]="rejectNote" [placeholder]="'checklists.rejectPlaceholder' | translate"></textarea></label>
                    <div class="flex justify-end gap-1">
                      <button type="button" class="btn btn-ghost btn-sm" (click)="rejecting.set(null)">{{ 'nx.common.cancel' | translate }}</button>
                      <button type="button" class="btn btn-sm bg-neg-bg text-neg" [disabled]="busy() || !rejectNote.trim()" (click)="review(x, 'REJECTED')">{{ 'checklists.reject' | translate }}</button>
                    </div>
                  </fieldset>
                } @else if (canWrite()) {
                  <div class="flex flex-wrap justify-end gap-1">
                    @if (x.status === 'RECEIVED' || (x.fileId && x.status === 'REJECTED')) {
                      <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="review(x, 'ACCEPTED')"><app-icon name="check" [size]="16" /> {{ 'checklists.accept' | translate }}</button>
                    }
                    @if (x.status === 'RECEIVED' || x.status === 'ACCEPTED') {
                      <button type="button" class="btn btn-surface btn-sm" [disabled]="busy()" (click)="startReject(x)"><app-icon name="block" [size]="16" /> {{ 'checklists.reject' | translate }}</button>
                    }
                    @if (canUpload() && r.status !== 'CANCELLED') {
                      <button type="button" class="btn btn-surface btn-sm" [disabled]="busy()" (click)="pickFile(x)"><app-icon name="upload_file" [size]="16" /> {{ (x.fileId ? 'checklists.replaceFile' : (needsFile(x) ? 'checklists.uploadFile' : 'checklists.replaceFile')) | translate }}</button>
                    }
                    <button type="button" class="btn btn-ghost btn-sm" (click)="startEdit(x)">{{ 'bank.edit' | translate }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="removeItem(x)">{{ 'nx.common.delete' | translate }}</button>
                  </div>
                }
              }
            </div>
          } @empty {
            <p class="tile-white px-4 py-4 text-[13px] text-secondary">{{ 'checklists.noItems' | translate }}</p>
          }

          @if (canWrite()) {
            <fieldset class="tile flex flex-wrap items-end gap-2 px-4 py-3" [disabled]="busy()">
              <label class="min-w-40 flex-1"><span class="field-label">{{ 'checklists.newItem' | translate }}</span>
                <input class="field" maxlength="200" [(ngModel)]="newLabel" [placeholder]="'checklists.itemPlaceholder' | translate" (keyup.enter)="addItem()" /></label>
              <label class="inline-flex h-[42px] cursor-pointer items-center gap-2 text-[12px] text-secondary">
                <input type="checkbox" class="accent-black" [(ngModel)]="newRequired" />{{ 'checklists.required' | translate }}
              </label>
              <button type="button" class="btn btn-black h-[42px]" [disabled]="busy() || !newLabel.trim()" (click)="addItem()"><app-icon name="add" [size]="18" /> {{ 'checklists.add' | translate }}</button>
            </fieldset>
          }
          <input #fileInput type="file" class="hidden" [accept]="accept" (change)="onFile($event)" [attr.aria-label]="'checklists.uploadFile' | translate" tabindex="-1" />
        </section>

        @if (canWrite()) {
          <section class="flex flex-wrap gap-1 pt-2">
            @if (r.status === 'CANCELLED') {
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="setStatus('OPEN')"><app-icon name="undo" [size]="16" /> {{ 'checklists.reopen' | translate }}</button>
            } @else {
              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="cancelChecklist()"><app-icon name="do_not_disturb_on" [size]="16" /> {{ 'checklists.cancelChecklist' | translate }}</button>
            }
            <button type="button" class="btn btn-sm bg-neg-bg text-neg" [disabled]="busy()" (click)="removeChecklist()"><app-icon name="delete" [size]="16" /> {{ 'checklists.delete' | translate }}</button>
          </section>
        }
      </div>
    </app-drawer>

    <app-dialog [open]="!!preview()" [title]="preview()?.fileName || preview()?.label || ''" [subtitle]="preview()?.label || ''" [width]="960" [closeLabel]="'nx.common.close' | translate" (closed)="previewClosed()">
      @if (preview(); as p) {
        <div class="mb-2 flex justify-end">
          <button type="button" class="btn btn-surface btn-sm" (click)="download(p)"><app-icon name="download" [size]="16" /> {{ 'drive.download' | translate }}</button>
        </div>
        <app-file-preview class="h-[70vh]" [fileId]="p.fileId!" [contentType]="contentType(p)" [fileName]="p.fileName || ''" />
        @if (canWrite() && p.status === 'RECEIVED') {
          <div class="mt-4 flex justify-end gap-1">
            <button type="button" class="btn btn-surface" [disabled]="busy()" (click)="startReject(p); preview.set(null)"><app-icon name="block" [size]="18" /> {{ 'checklists.reject' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy()" (click)="review(p, 'ACCEPTED'); preview.set(null)"><app-icon name="check" [size]="18" /> {{ 'checklists.accept' | translate }}</button>
          </div>
        }
      }
    </app-dialog>
  `,
})
export class ChecklistDetailComponent {
  private api = inject(ChecklistApi);
  private drive = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  detail = input.required<ChecklistDetail>();
  /** The checklist after a change, for the page to show and to refresh its list. */
  changed = output<ChecklistDetail>();
  removed = output<void>();
  closed = output<void>();
  edit = output<ChecklistDetail>();

  readonly accept = UPLOAD_ACCEPT;
  readonly needsFile = needsFile;

  busy = signal(false);
  editing = signal<ItemEdit | null>(null);
  rejecting = signal<ChecklistItem | null>(null);
  preview = signal<ChecklistItem | null>(null);
  remindResult = signal<RemindResult | null>(null);
  remindError = signal<string | null>(null);
  newLabel = '';
  newRequired = true;
  rejectNote = '';
  private fileTarget: ChecklistItem | null = null;
  private shownId: string | null = null;

  constructor() {
    // Another checklist opened in the same panel: forget what was being done with the previous one.
    effect(() => {
      const id = this.detail().request.id;
      untracked(() => {
        if (id === this.shownId) return;
        this.shownId = id;
        this.editing.set(null);
        this.rejecting.set(null);
        this.preview.set(null);
        this.remindResult.set(null);
        this.remindError.set(null);
        this.newLabel = '';
        this.newRequired = true;
      });
    });
  }

  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }
  canUpload(): boolean { return this.canWrite() && this.state.hasAuthority('FILES_WRITE'); }

  /** Closes a dialog or inline form of the panel; false when there was none (the page then closes the panel). */
  handleEscape(): boolean {
    if (this.busy()) return true;
    if (this.preview()) { this.preview.set(null); return true; }
    if (this.rejecting()) { this.rejecting.set(null); return true; }
    if (this.editing()) { this.editing.set(null); return true; }
    return false;
  }

  remind(): void {
    this.busy.set(true);
    this.remindResult.set(null);
    this.remindError.set(null);
    const id = this.detail().request.id;
    this.api.remind(id).subscribe({
      next: res => {
        this.busy.set(false);
        this.remindResult.set(res);
        this.reload();
      },
      error: e => {
        this.busy.set(false);
        this.remindError.set(errorDetail(e) || this.i18n.t('bank.error'));
      },
    });
  }

  // Review
  startReject(x: ChecklistItem): void {
    this.rejectNote = '';
    this.editing.set(null);
    this.rejecting.set(x);
  }

  review(x: ChecklistItem, status: 'ACCEPTED' | 'REJECTED'): void {
    if (status === 'REJECTED' && !this.rejectNote.trim()) return;
    this.run(this.api.review(x.id, status, status === 'REJECTED' ? this.rejectNote.trim() : null),
      status === 'ACCEPTED' ? 'checklists.accepted' : 'checklists.rejected', () => this.rejecting.set(null));
  }

  // Items
  addItem(): void {
    const label = this.newLabel.trim();
    if (!label || this.busy()) return;
    const sortOrder = (this.detail().items ?? []).reduce((m, i) => Math.max(m, i.sortOrder), -1) + 1;
    this.run(this.api.addItem(this.detail().request.id, { label, required: this.newRequired, sortOrder }), 'checklists.itemAdded', () => {
      this.newLabel = '';
      this.newRequired = true;
    });
  }

  startEdit(x: ChecklistItem): void {
    this.rejecting.set(null);
    this.editing.set({ id: x.id, label: x.label, required: x.required });
  }

  saveItem(e: ItemEdit): void {
    this.run(this.api.updateItem(e.id, { label: e.label.trim(), required: e.required }), 'checklists.itemSaved', () => this.editing.set(null));
  }

  async removeItem(x: ChecklistItem): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('checklists.confirmDeleteItem', { label: x.label }), danger: true }))) return;
    this.run(this.api.deleteItem(x.id), 'checklists.itemDeleted');
  }

  pickFile(x: ChecklistItem): void {
    this.fileTarget = x;
    const input = this.fileInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    const target = this.fileTarget;
    if (!file || !target) return;
    this.run(this.api.upload(target.id, file), 'checklists.fileUploaded');
  }

  download(x: ChecklistItem): void {
    if (!x.fileId) return;
    this.drive.content(x.fileId, true).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = x.fileName || 'document';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: e => this.fail(e),
    });
  }

  // The checklist itself
  setStatus(status: ChecklistStatus): void {
    this.run(this.api.update(this.detail().request.id, { status }), status === 'OPEN' ? 'checklists.reopened' : 'checklists.saved');
  }

  async cancelChecklist(): Promise<void> {
    if (!(await this.confirm.ask({
      title: this.i18n.t('checklists.confirmCancel', { title: this.detail().request.title }),
      message: this.i18n.t('checklists.confirmCancelText'),
    }))) return;
    this.run(this.api.update(this.detail().request.id, { status: 'CANCELLED' }), 'checklists.cancelled');
  }

  async removeChecklist(): Promise<void> {
    const r = this.detail().request;
    if (!(await this.confirm.ask({
      title: this.i18n.t('checklists.confirmDelete', { title: r.title }),
      message: this.i18n.t('checklists.confirmDeleteText'),
      danger: true,
    }))) return;
    this.busy.set(true);
    this.api.remove(r.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('checklists.deleted'), { type: 'success' });
        this.removed.emit();
      },
      error: e => this.fail(e),
    });
  }

  // Display
  channelLabel(c: string): string { return this.i18n.t(`checklists.channel.${c}`); }
  contentType(x: ChecklistItem): string | null { return x.contentType || contentTypeFromName(x.fileName); }
  progress(): number { return checklistProgress(this.detail().request); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private reload(): void {
    this.api.detail(this.detail().request.id).subscribe({ next: d => this.changed.emit(d), error: () => { /* the panel keeps what it shows */ } });
  }

  private run(call: ReturnType<ChecklistApi['detail']>, messageKey: string, after?: () => void): void {
    this.busy.set(true);
    call.subscribe({
      next: d => {
        this.busy.set(false);
        after?.();
        this.toast.show(this.i18n.t(messageKey), { type: 'success' });
        this.changed.emit(d);
      },
      error: e => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  statusTone(s: ChecklistStatus): string { return s === 'COMPLETE' ? 'chip-pos' : s === 'CANCELLED' ? 'chip-neutral' : 'chip-axis'; }
  itemTone(s: ChecklistItemStatus): string { return s === 'ACCEPTED' ? 'chip-pos' : s === 'RECEIVED' ? 'chip-axis' : s === 'REJECTED' ? 'chip-neg' : 'chip-neutral'; }

  /**
   * The kit drawer and dialog also close on Escape. The page decides what Escape closes (innermost first,
   * nothing while a request runs), so a close that comes from the key is left to the page's handler.
   */
  private viaEscape = false;
  protected escapeKey(): void { this.viaEscape = true; setTimeout(() => (this.viaEscape = false)); }
  protected drawerClosed(): void { if (!this.viaEscape) this.closed.emit(); }
  protected previewClosed(): void { if (!this.viaEscape) this.preview.set(null); }

  /** Voice: "add the document X to this checklist" fills the new-document row and submits it. */
  addItemNamed(label: string): void { this.newLabel = label; this.newRequired = true; this.addItem(); }
}
