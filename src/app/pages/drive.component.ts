import { Component, DestroyRef, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { FilePreviewComponent } from '../shared/file-preview.component';
import { absoluteUrl, formatBytes } from '../shared/documents.util';
import {
  ContactOption, DriveApi, DriveFile, DriveFolder, DriveListing, FileSource, ShareLink,
} from '../services/domains/drive.service';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

interface FolderForm {
  id?: string;
  name: string;
  parentId: string | null;
  partnerId?: string | null;
  /** 'rename' shows the name only, 'move' the parent only. */
  mode: 'new' | 'rename' | 'move';
}

interface FileForm {
  id: string;
  fileName: string;
  tags: string;
  description: string;
  partnerId: string | null;
  folderId: string | null;
  originalPartnerId: string | null;
  originalFolderId: string | null;
}

const PAGE_SIZE = 50;

/**
 * Documents: the organisation's drive. Folders (some are kept by the system: per contact, inbound
 * mail...), files with tags and a contact, search across the whole drive, drag-and-drop upload,
 * inline preview and time-limited public share links. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-drive',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, DialogComponent, IconComponent, PaginatorComponent, EmptyStateComponent, FilePreviewComponent],
  template: `
    <app-page [label]="'drive.title' | translate" [figure]="'' + (listing()?.totalFiles ?? 0)" [trailing]="heroTrailing()"
      [action]="canWrite() ? ((uploading() ? 'drive.uploading' : 'drive.upload') | translate) : ''" [actionDisabled]="uploading()" (act)="pickFiles()">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="card-desc min-w-0 flex-1 basis-[280px]">{{ 'drive.subtitle' | translate }}</p>
        <div class="flex flex-wrap gap-1">
          @if (canSeeInbox()) {
            <a routerLink="/inbox-documents" class="btn btn-surface btn-sm"><app-icon name="move_to_inbox" [size]="16" />{{ 'drive.inbox' | translate }}</a>
          }
          @if (canWrite()) {
            <button type="button" class="btn btn-surface btn-sm" (click)="openNewFolder()"><app-icon name="create_new_folder" [size]="16" />{{ 'drive.newFolder' | translate }}</button>
            <input #fileInput type="file" multiple class="hidden" tabindex="-1" [attr.aria-label]="'drive.upload' | translate" [disabled]="uploading()" (change)="onPick($event)" />
          }
        </div>
      </div>

      <!-- Where we are -->
      <nav class="mb-2 flex flex-wrap items-center gap-1 text-[13px]" [attr.aria-label]="'drive.breadcrumb' | translate">
        <button type="button" class="btn btn-sm" [class]="folderId() ? 'btn-surface' : 'btn-white'" (click)="openFolder(null)" [attr.aria-current]="folderId() ? null : 'location'">
          <app-icon name="folder_open" [size]="16" />{{ 'drive.root' | translate }}
        </button>
        @for (f of listing()?.path ?? []; track f.id; let last = $last) {
          <app-icon name="chevron_right" [size]="16" class="text-faint rtl:-scale-x-100" />
          <button type="button" class="btn btn-sm" [class]="last ? 'btn-white' : 'btn-surface'" (click)="openFolder(f.id)" [attr.aria-current]="last ? 'location' : null">{{ f.name }}</button>
        }
        @if (currentFolder(); as cf) {
          @if (canWrite() && !cf.locked && !searching()) {
            <span class="ms-auto flex flex-wrap gap-1">
              <button type="button" class="btn btn-surface btn-sm" (click)="openRename(cf)"><app-icon name="edit" [size]="16" />{{ 'drive.rename' | translate }}</button>
              <button type="button" class="btn btn-surface btn-sm" (click)="openMoveFolder(cf)"><app-icon name="drive_file_move" [size]="16" />{{ 'drive.move' | translate }}</button>
              <button type="button" class="btn btn-surface btn-sm" (click)="deleteFolder(cf)"><app-icon name="delete" [size]="16" />{{ 'drive.delete' | translate }}</button>
            </span>
          } @else if (cf.locked) {
            <span class="chip chip-neutral ms-auto gap-1"><app-icon name="lock" [size]="14" />{{ 'drive.systemFolder' | translate }}</span>
          }
        }
      </nav>

      @if (!searching() && (listing()?.folders ?? []).length) {
        <div class="mb-2 grid grid-cols-2 gap-2 min-[640px]:grid-cols-3 min-[1024px]:grid-cols-5">
          @for (f of listing()!.folders; track f.id) {
            <button type="button" class="card flex min-w-0 items-center gap-2.5 border-0 px-4 py-3.5 text-start transition-colors hover:bg-white" (click)="openFolder(f.id)">
              <app-icon [name]="f.locked ? 'folder_special' : 'folder'" class="flex-none text-secondary" />
              <span class="truncate text-[13px] font-medium">{{ f.name }}</span>
            </button>
          }
        </div>
      }

      <section class="card px-3 pb-4 pt-4 outline-2 -outline-offset-2 outline-solid transition-[outline-color]" [class]="dragging() ? 'outline-primary' : 'outline-transparent'"
        (dragover)="onDragOver($event)" (dragleave)="dragging.set(false)" (drop)="onDrop($event)" [attr.aria-label]="'drive.files' | translate">
        <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:flex min-[768px]:flex-wrap min-[768px]:items-center">
          <label class="relative col-span-2 block min-[768px]:w-[280px]">
            <app-icon name="search" [size]="18" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-secondary" />
            <input class="field ps-10" type="search" [placeholder]="'drive.search' | translate" [attr.aria-label]="'drive.search' | translate"
              [ngModel]="q()" (ngModelChange)="onSearch($event)" />
          </label>
          <select class="field min-w-0 min-[768px]:w-[180px]" [ngModel]="tag()" (ngModelChange)="tag.set($event); page.set(0); load()" [attr.aria-label]="'drive.tag' | translate">
            <option [ngValue]="null">{{ 'drive.allTags' | translate }}</option>
            @for (t of tags(); track t) { <option [ngValue]="t">{{ t }}</option> }
          </select>
          <select class="field min-w-0 min-[768px]:w-[200px]" [ngModel]="partnerId()" (ngModelChange)="partnerId.set($event); page.set(0); load()" [attr.aria-label]="'drive.contact' | translate">
            <option [ngValue]="null">{{ 'drive.allContacts' | translate }}</option>
            @for (c of contacts(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
          @if (searching()) {
            <button type="button" class="btn btn-white btn-sm justify-self-start" (click)="clearFilters()">{{ 'drive.clearFilters' | translate }}</button>
          }
          <span class="num col-span-2 text-[12px] text-secondary min-[768px]:ms-auto">{{ 'drive.fileCount' | translate: { n: listing()?.totalFiles ?? 0 } }}</span>
        </div>

        @if (searching()) {
          <p class="px-3.5 pb-2 text-[12px] text-secondary">{{ 'drive.searchAll' | translate }}</p>
        }

        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'drive.name' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'drive.tags' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'drive.contact' | translate }}</th>
              <th class="hidden min-[640px]:table-cell"><span class="block text-end">{{ 'drive.size' | translate }}</span></th>
              <th class="hidden min-[768px]:table-cell">{{ 'drive.source' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'drive.date' | translate }}</th>
              <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (f of listing()?.files ?? []; track f.id) {
                <tr>
                  <td class="max-w-48 min-[640px]:max-w-72">
                    <button type="button" class="flex w-full min-w-0 items-center gap-2 border-0 bg-transparent p-0 text-start" (click)="preview.set(f)">
                      <app-icon [name]="icon(f)" [size]="18" class="flex-none text-secondary" />
                      <span class="truncate font-medium hover:underline">{{ f.fileName }}</span>
                    </button>
                    @if (f.description) { <div class="truncate text-[12px] text-secondary">{{ f.description }}</div> }
                    <div class="truncate text-[12px] text-secondary min-[1024px]:hidden">
                      @if (f.partnerName) { {{ f.partnerName }} · }<span class="num min-[640px]:hidden">{{ size(f.sizeBytes) }} · </span><span class="num min-[768px]:hidden">{{ date(f.uploadedAt) }}</span>
                    </div>
                    @if (f.tags.length) {
                      <div class="mt-1 flex flex-wrap gap-1 min-[1024px]:hidden">
                        @for (t of f.tags; track t) { <button type="button" class="chip chip-white border-0" (click)="tag.set(t); page.set(0); load()">{{ t }}</button> }
                      </div>
                    }
                  </td>
                  <td class="hidden min-[1024px]:table-cell">
                    <div class="flex flex-wrap gap-1">
                      @for (t of f.tags; track t) { <button type="button" class="chip chip-white border-0" (click)="tag.set(t); page.set(0); load()">{{ t }}</button> }
                    </div>
                  </td>
                  <td class="t-muted hidden whitespace-nowrap min-[1024px]:table-cell">{{ f.partnerName || '—' }}</td>
                  <td class="t-muted num hidden whitespace-nowrap text-end min-[640px]:table-cell">{{ size(f.sizeBytes) }}</td>
                  <td class="hidden min-[768px]:table-cell"><span class="chip" [class]="sourceTone(f.source)">{{ ('drive.source.' + (f.source || 'UPLOAD')) | translate }}</span></td>
                  <td class="t-muted num hidden whitespace-nowrap min-[768px]:table-cell">{{ date(f.uploadedAt) }}</td>
                  <td>
                    <div class="flex justify-end gap-1">
                      <button type="button" class="btn btn-white btn-icon btn-sm hidden w-8 min-[640px]:inline-flex" (click)="preview.set(f)" [title]="'drive.preview' | translate" [attr.aria-label]="'drive.preview' | translate"><app-icon name="visibility" [size]="18" /></button>
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="download(f)" [title]="'drive.download' | translate" [attr.aria-label]="'drive.download' | translate"><app-icon name="download" [size]="18" /></button>
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openShare(f)" [title]="'drive.share' | translate" [attr.aria-label]="'drive.share' | translate"><app-icon name="share" [size]="18" /></button>
                      @if (canWrite()) {
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openEdit(f)" [title]="'drive.edit' | translate" [attr.aria-label]="'drive.edit' | translate"><app-icon name="edit" [size]="18" /></button>
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8 hover:text-danger" (click)="deleteFile(f)" [title]="'drive.delete' | translate" [attr.aria-label]="'drive.delete' | translate"><app-icon name="delete" [size]="18" /></button>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7">
                  <app-empty-state icon="folder_open" [title]="(searching() ? 'drive.noResults' : 'drive.emptyTitle') | translate"
                    [text]="canWrite() && !searching() ? ('drive.emptyText' | translate) : ''" />
                </td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (totalPages() > 1) {
          <app-paginator [total]="listing()?.totalFiles ?? 0" [size]="pageSize" [page]="page()" (pageChange)="goPage($event)" />
        }
        @if (canWrite()) {
          <p class="mt-3 flex items-center gap-1.5 px-3.5 text-[12px] text-secondary"><app-icon name="upload_file" [size]="16" />{{ 'drive.dropHint' | translate }}</p>
        }
      </section>
    </app-page>

    <!-- New / rename / move folder -->
    <app-dialog [open]="!!folderForm()" [title]="folderForm() ? (('drive.folderTitle.' + folderForm()!.mode) | translate) : ''" [closeLabel]="'drive.cancel' | translate" (closed)="folderForm.set(null)">
      @if (folderForm(); as ff) {
        <div class="card p-4">
          @if (ff.mode !== 'move') {
            <label class="block"><span class="field-label">{{ 'drive.folderName' | translate }}</span>
              <input class="field" [(ngModel)]="ff.name" maxlength="120" (keydown.enter)="saveFolder(ff)" /></label>
          }
          @if (ff.mode === 'move') {
            <label class="block"><span class="field-label">{{ 'drive.moveTo' | translate }}</span>
              <select class="field" [(ngModel)]="ff.parentId">
                <option [ngValue]="null">{{ 'drive.root' | translate }}</option>
                @for (o of folderOptions(ff.id); track o.id) { <option [ngValue]="o.id">{{ o.label }}</option> }
              </select></label>
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-surface" (click)="folderForm.set(null)">{{ 'drive.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !ff.name.trim()" (click)="saveFolder(ff)">{{ 'drive.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Edit file -->
    <app-dialog [open]="!!fileForm()" [title]="'drive.editFile' | translate" [width]="640" [closeLabel]="'drive.cancel' | translate" (closed)="fileForm.set(null)">
      @if (fileForm(); as fm) {
        <div class="card grid grid-cols-1 gap-3 p-4 min-[640px]:grid-cols-2">
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'drive.name' | translate }}</span>
            <input class="field" [(ngModel)]="fm.fileName" maxlength="255" /></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'drive.tags' | translate }}</span>
            <input class="field" [(ngModel)]="fm.tags" [placeholder]="'drive.tagsPlaceholder' | translate" list="drive-tags" />
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'drive.tagsHint' | translate }}</span></label>
          <datalist id="drive-tags">@for (t of tags(); track t) { <option [value]="t"></option> }</datalist>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'drive.description' | translate }}</span>
            <textarea class="field" rows="2" maxlength="500" [(ngModel)]="fm.description"></textarea></label>
          <label class="block"><span class="field-label">{{ 'drive.contact' | translate }}</span>
            <select class="field" [(ngModel)]="fm.partnerId">
              <option [ngValue]="null">{{ 'drive.noContact' | translate }}</option>
              @for (c of contacts(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'drive.folder' | translate }}</span>
            <select class="field" [(ngModel)]="fm.folderId">
              <option [ngValue]="null">{{ 'drive.root' | translate }}</option>
              @for (o of folderOptions(); track o.id) { <option [ngValue]="o.id">{{ o.label }}</option> }
            </select></label>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-surface" (click)="fileForm.set(null)">{{ 'drive.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !fm.fileName.trim()" (click)="saveFile(fm)">{{ 'drive.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Preview -->
    <app-dialog [open]="!!preview()" [title]="preview()?.fileName || ''" [subtitle]="previewLine()" [width]="1120" [closeLabel]="'drive.close' | translate" (closed)="preview.set(null)">
      @if (preview(); as p) {
        <app-file-preview class="h-[72dvh] min-h-0" [fileId]="p.id" [contentType]="p.contentType" [fileName]="p.fileName" />
        <div class="mt-4 flex justify-end">
          <button type="button" class="btn btn-black" (click)="download(p)"><app-icon name="download" [size]="18" />{{ 'drive.download' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Share links -->
    <app-dialog [open]="!!sharing()" [title]="'drive.shareTitle' | translate" [subtitle]="sharing()?.fileName || ''" [width]="640" [closeLabel]="'drive.close' | translate" (closed)="sharing.set(null)">
      @if (sharing(); as s) {
        @if (canWrite()) {
          <div class="card p-4">
            <div class="flex flex-wrap items-end gap-2">
              <label class="block"><span class="field-label">{{ 'drive.expiresIn' | translate }}</span>
                <input type="number" min="1" max="90" step="1" class="field num w-28" [(ngModel)]="shareDays" /></label>
              <button type="button" class="btn btn-black" [disabled]="busy() || !validDays()" (click)="createShare(s)"><app-icon name="link" [size]="18" />{{ 'drive.createLink' | translate }}</button>
            </div>
            <p class="mt-3 text-[12px] text-secondary">{{ 'drive.shareHint' | translate }}</p>
          </div>
        }
        <div class="card hscroll mt-2 px-1 py-1">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'drive.link' | translate }}</th>
              <th>{{ 'drive.expires' | translate }}</th>
              <th><span class="block text-end">{{ 'drive.downloads' | translate }}</span></th>
              <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (l of shares(); track l.id) {
                <tr>
                  <td class="max-w-56"><span class="block truncate font-mono text-[12px]" dir="ltr" [title]="l.url">{{ l.url }}</span>
                    @if (!l.active) { <span class="chip chip-neutral mt-1">{{ 'drive.inactive' | translate }}</span> }</td>
                  <td class="t-muted num whitespace-nowrap">{{ date(l.expiresAt) }}</td>
                  <td class="t-num">{{ l.downloadCount }}</td>
                  <td>
                    @if (l.active) {
                      <div class="flex items-center justify-end gap-1">
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="copy(l)" [title]="'drive.copy' | translate" [attr.aria-label]="'drive.copy' | translate"><app-icon name="content_copy" [size]="18" /></button>
                        @if (canWrite()) {
                          <button type="button" class="btn btn-ghost btn-sm" (click)="revoke(s, l)">{{ 'drive.revoke' | translate }}</button>
                        }
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="t-muted text-center">{{ 'drive.noLinks' | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-dialog>
  `,
})
export class DriveComponent implements OnInit, OnDestroy {
  private api = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  listing = signal<DriveListing | null>(null);
  allFolders = signal<DriveFolder[]>([]);
  tags = signal<string[]>([]);
  contacts = signal<ContactOption[]>([]);

  folderId = signal<string | null>(null);
  q = signal('');
  tag = signal<string | null>(null);
  partnerId = signal<string | null>(null);
  page = signal(0);

  busy = signal(false);
  uploading = signal(false);
  dragging = signal(false);

  folderForm = signal<FolderForm | null>(null);
  fileForm = signal<FileForm | null>(null);
  preview = signal<DriveFile | null>(null);
  sharing = signal<DriveFile | null>(null);
  shares = signal<ShareLink[]>([]);
  shareDays = 7;

  private searchTimer?: ReturnType<typeof setTimeout>;

  searching = computed(() => !!this.q().trim() || !!this.tag() || !!this.partnerId());
  currentFolder = computed(() => this.listing()?.folder ?? null);
  totalPages = computed(() => Math.max(1, Math.ceil((this.listing()?.totalFiles ?? 0) / PAGE_SIZE)));

  canWrite(): boolean {
    return this.state.hasAuthority('FILES_WRITE');
  }

  canSeeInbox(): boolean {
    return this.state.hasAuthority('INVOICES_READ') || this.state.hasAuthority('PAYMENTS_READ');
  }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('drive.title'));
    this.load();
    this.loadMeta();
    this.api.contacts().subscribe({ next: c => this.contacts.set(c), error: () => { /* the filter just stays empty */ } });
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }

  load(): void {
    this.api.list({
      folderId: this.searching() ? null : this.folderId(),
      q: this.q().trim() || null, tag: this.tag(), partnerId: this.partnerId(),
      page: this.page(), size: PAGE_SIZE,
    }).subscribe({ next: l => this.listing.set(l), error: e => this.fail(e) });
  }

  private loadMeta(): void {
    this.api.folders().subscribe({ next: f => this.allFolders.set(f), error: () => { /* pickers fall back to root only */ } });
    this.api.tags().subscribe({ next: t => this.tags.set(t), error: () => { /* no tag filter */ } });
  }

  openFolder(id: string | null): void {
    this.folderId.set(id);
    this.q.set('');
    this.tag.set(null);
    this.partnerId.set(null);
    this.page.set(0);
    this.load();
  }

  onSearch(value: string): void {
    this.q.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.page.set(0); this.load(); }, 300);
  }

  clearFilters(): void {
    this.openFolder(this.folderId());
  }

  goPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  // Upload
  onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.uploadAll(files);
  }

  onDragOver(event: DragEvent): void {
    if (!this.canWrite()) return;
    event.preventDefault();
    this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    if (!this.canWrite()) return;
    event.preventDefault();
    this.dragging.set(false);
    this.uploadAll(Array.from(event.dataTransfer?.files ?? []));
  }

  private uploadAll(files: File[]): void {
    if (!files.length || !this.canWrite()) return;
    // Uploads land in the folder being viewed, not in a search's "all folders" view.
    const target = this.folderId();
    this.uploading.set(true);
    let done = 0;
    let failed = 0;
    const next = (): void => {
      const file = files[done + failed];
      if (!file) {
        this.uploading.set(false);
        if (done) this.toast.show(this.i18n.t('drive.uploaded', { n: done }), { type: 'success' });
        this.load();
        this.loadMeta();
        return;
      }
      this.api.upload(file, target).subscribe({
        next: () => { done++; next(); },
        error: e => { failed++; this.fail(e, file.name); next(); },
      });
    };
    next();
  }

  // Folders
  openNewFolder(): void {
    this.folderForm.set({ name: '', parentId: this.folderId(), mode: 'new' });
  }

  openRename(f: DriveFolder): void {
    this.folderForm.set({ id: f.id, name: f.name, parentId: f.parentId ?? null, partnerId: f.partnerId ?? null, mode: 'rename' });
  }

  openMoveFolder(f: DriveFolder): void {
    this.folderForm.set({ id: f.id, name: f.name, parentId: f.parentId ?? null, partnerId: f.partnerId ?? null, mode: 'move' });
  }

  saveFolder(ff: FolderForm): void {
    const name = ff.name.trim();
    if (!name || this.busy()) return;
    this.busy.set(true);
    const req = ff.id
      ? this.api.updateFolder(ff.id, { name, parentId: ff.parentId, partnerId: ff.partnerId ?? null })
      : this.api.createFolder(name, ff.parentId);
    req.subscribe({
      next: () => {
        this.busy.set(false);
        this.folderForm.set(null);
        this.toast.show(this.i18n.t('drive.folderSaved'), { type: 'success' });
        this.load();
        this.loadMeta();
      },
      error: e => this.fail(e),
    });
  }

  async deleteFolder(f: DriveFolder): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('drive.deleteFolderTitle', { name: f.name }),
      message: this.i18n.t('drive.deleteFolderText'),
      confirmLabel: this.i18n.t('drive.delete'), cancelLabel: this.i18n.t('drive.cancel'), danger: true,
    });
    if (!ok) return;
    this.api.deleteFolder(f.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.t('drive.folderDeleted'), { type: 'success' });
        this.loadMeta();
        this.openFolder(f.parentId ?? null);
      },
      error: e => this.fail(e),
    });
  }

  /** Every folder as "Parent / Child", for the move pickers; `exclude` drops a folder and its sub-folders. */
  folderOptions(exclude?: string): { id: string; label: string }[] {
    const all = this.allFolders();
    const byId = new Map(all.map(f => [f.id, f]));
    const isUnder = (f: DriveFolder): boolean => {
      for (let cur: DriveFolder | undefined = f; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
        if (cur.id === exclude) return true;
      }
      return false;
    };
    const label = (f: DriveFolder): string => {
      const parts: string[] = [];
      for (let cur: DriveFolder | undefined = f; cur && parts.length < 10; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
        parts.unshift(cur.name);
      }
      return parts.join(' / ');
    };
    return all.filter(f => !exclude || !isUnder(f)).map(f => ({ id: f.id, label: label(f) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  // Files
  openEdit(f: DriveFile): void {
    this.fileForm.set({
      id: f.id, fileName: f.fileName, tags: (f.tags ?? []).join(', '), description: f.description ?? '',
      partnerId: f.partnerId ?? null, folderId: f.folderId ?? null,
      originalPartnerId: f.partnerId ?? null, originalFolderId: f.folderId ?? null,
    });
  }

  saveFile(fm: FileForm): void {
    this.busy.set(true);
    const tags = fm.tags.split(',').map(t => t.trim()).filter(Boolean);
    this.api.updateFile(fm.id, {
      fileName: fm.fileName.trim(),
      tags: [...new Set(tags)],
      description: fm.description.trim(),
      ...(fm.partnerId ? { partnerId: fm.partnerId } : fm.originalPartnerId ? { unlinkPartner: true } : {}),
      ...(fm.folderId ? { folderId: fm.folderId } : fm.originalFolderId ? { moveToRoot: true } : {}),
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.fileForm.set(null);
        this.toast.show(this.i18n.t('drive.fileSaved'), { type: 'success' });
        this.load();
        this.loadMeta();
      },
      error: e => this.fail(e),
    });
  }

  async deleteFile(f: DriveFile): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('drive.deleteFileTitle', { name: f.fileName }),
      message: this.i18n.t('drive.deleteFileText'),
      confirmLabel: this.i18n.t('drive.delete'), cancelLabel: this.i18n.t('drive.cancel'), danger: true,
    });
    if (!ok) return;
    this.api.deleteFile(f.id).subscribe({
      next: () => { this.toast.show(this.i18n.t('drive.fileDeleted'), { type: 'success' }); this.load(); },
      error: e => this.fail(e),
    });
  }

  download(f: DriveFile): void {
    this.api.content(f.id, true).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = f.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: e => this.fail(e),
    });
  }

  // Sharing
  openShare(f: DriveFile): void {
    this.sharing.set(f);
    this.shares.set([]);
    this.shareDays = 7;
    this.loadShares(f);
  }

  private loadShares(f: DriveFile): void {
    this.api.shares(f.id).subscribe({ next: s => this.shares.set(s), error: e => this.fail(e) });
  }

  validDays(): boolean {
    const d = Number(this.shareDays);
    return Number.isInteger(d) && d >= 1 && d <= 90;
  }

  createShare(f: DriveFile): void {
    if (!this.validDays()) return;
    this.busy.set(true);
    this.api.share(f.id, Number(this.shareDays)).subscribe({
      next: link => {
        this.busy.set(false);
        this.loadShares(f);
        this.copy(link);
      },
      error: e => this.fail(e),
    });
  }

  copy(link: ShareLink): void {
    const url = absoluteUrl(link.url, window.location.origin);
    navigator.clipboard?.writeText(url).then(
      () => this.toast.show(this.i18n.t('drive.linkCopied'), { type: 'success' }),
      () => this.toast.show(url, { type: 'info' }),
    );
  }

  async revoke(f: DriveFile, link: ShareLink): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('drive.revokeTitle'), message: this.i18n.t('drive.revokeText'),
      confirmLabel: this.i18n.t('drive.revoke'), cancelLabel: this.i18n.t('drive.cancel'), danger: true,
    });
    if (!ok) return;
    this.api.revokeShare(link.id).subscribe({ next: () => this.loadShares(f), error: e => this.fail(e) });
  }

  // Display
  icon(f: DriveFile): string {
    const t = (f.contentType ?? '').toLowerCase();
    if (t === 'application/pdf') return 'picture_as_pdf';
    if (t.startsWith('image/')) return 'image';
    if (t.includes('sheet') || t.includes('excel') || t.includes('csv')) return 'table_chart';
    return 'description';
  }

  size(bytes?: number | null): string {
    return formatBytes(bytes);
  }

  date(iso?: string | null): string {
    return iso ? new Date(iso).toLocaleDateString('fr-FR') : '—';
  }

  private fail(e: unknown, context?: string): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    const msg = err?.error?.detail || this.i18n.t('drive.error');
    this.toast.show(context ? `${context}: ${msg}` : msg, { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  readonly pageSize = PAGE_SIZE;
  private fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  /** The hero's Upload button opens the same multi-file picker the old header label wrapped. */
  protected pickFiles(): void {
    if (!this.uploading()) this.fileInput()?.nativeElement.click();
  }

  sourceTone(source?: FileSource | null): string {
    switch (source) {
      case 'EMAIL': return 'chip-axis';
      case 'WHATSAPP': return 'chip-pos';
      case 'SYSTEM': return 'chip-white';
      default: return 'chip-neutral';
    }
  }

  /** Grey part of the hero figure: the figure counts the files of the folder or search on screen. */
  protected heroTrailing = computed(() => ' ' + this.i18n.t('drive.files').toLowerCase());

  /** Second line of the preview dialog's header: size · contact. */
  protected previewLine = computed(() => {
    const p = this.preview();
    return p ? [this.size(p.sizeBytes), p.partnerName].filter(Boolean).join(' · ') : '';
  });

  // Voice commands of this page (voice/commands/drive.commands.ts) act through these.
  private find<T>(list: T[], name: (x: T) => string, spoken: unknown): T | undefined {
    const wanted = normalize(String(spoken));
    return list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
  }
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const hit = this.find(list, name, spoken);
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private async until(done: () => boolean): Promise<void> {
    for (let waited = 0; !done() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** A folder by name: a sub-folder on screen first, then any folder of the drive. */
  private async folderNamed(spoken: unknown): Promise<DriveFolder> {
    await this.until(() => !!this.listing());
    const here = this.find(this.listing()?.folders ?? [], f => f.name, spoken);
    if (here) return here;
    await this.until(() => this.allFolders().length > 0);
    return this.pick(this.allFolders(), f => f.name, spoken);
  }
  /** A file by name: in the list on screen first, then anywhere in the drive (the same search the box runs). */
  private async fileNamed(spoken: unknown): Promise<DriveFile> {
    await this.until(() => !!this.listing());
    const here = this.find(this.listing()?.files ?? [], f => f.fileName, spoken);
    if (here) return here;
    const found = await firstValueFrom(this.api.list({ folderId: null, q: String(spoken).trim(), tag: null, partnerId: null, page: 0, size: PAGE_SIZE }));
    return this.pick(found.files, f => f.fileName, spoken);
  }
  /** The folder being viewed, when it may be changed. */
  private editableFolder(): DriveFolder {
    const cf = this.currentFolder();
    if (!cf || this.searching()) throw new VoiceError('nx.aib.voice.noFolder');
    if (cf.locked) throw new VoiceError('nx.aib.voice.systemFolder');
    return cf;
  }
  /** Saves a file with one thing changed, through the edit form's own save. */
  private saveWith(f: DriveFile, change: (fm: FileForm) => void): void {
    this.openEdit(f);
    const fm = this.fileForm()!;
    this.fileForm.set(null);
    change(fm);
    this.saveFile(fm);
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'drive.root': () => this.openFolder(null),
    'drive.folder.open': async name => this.openFolder((await this.folderNamed(name)).id),
    'drive.folder.up': () => {
      const cf = this.currentFolder();
      if (cf) this.openFolder(cf.parentId ?? null);
    },
    'drive.folder.form': () => this.openNewFolder(),
    'drive.folder.create': name => this.saveFolder({ name: String(name), parentId: this.folderId(), mode: 'new' }),
    'drive.folder.rename': name => {
      const cf = this.editableFolder();
      if (name) this.saveFolder({ id: cf.id, name: String(name), parentId: cf.parentId ?? null, partnerId: cf.partnerId ?? null, mode: 'rename' });
      else this.openRename(cf);
    },
    'drive.folder.move': async name => {
      const cf = this.editableFolder();
      if (!name) { this.openMoveFolder(cf); return; }
      const allowed = new Set(this.folderOptions(cf.id).map(o => o.id));
      const target = await this.folderNamed(name);
      if (!allowed.has(target.id)) throw new VoiceError('nx.voice.notFound', { name: String(name) });
      this.saveFolder({ id: cf.id, name: cf.name, parentId: target.id, partnerId: cf.partnerId ?? null, mode: 'move' });
    },
    'drive.folder.delete': () => this.deleteFolder(this.editableFolder()),
    'drive.search': q => { this.q.set(String(q)); this.page.set(0); this.load(); },
    'drive.tag': t => { this.tag.set(this.pick(this.tags(), x => x, t)); this.page.set(0); this.load(); },
    'drive.contact': async name => {
      await this.until(() => this.contacts().length > 0);
      this.partnerId.set(this.pick(this.contacts(), c => c.name, name).id);
      this.page.set(0);
      this.load();
    },
    'drive.clear': () => this.clearFilters(),
    'drive.upload': () => this.pickFiles(),
    'drive.file.preview': async name => this.preview.set(await this.fileNamed(name)),
    'drive.file.download': async name => this.download(await this.fileNamed(name)),
    'drive.file.share': async name => this.openShare(await this.fileNamed(name)),
    'drive.file.edit': async name => this.openEdit(await this.fileNamed(name)),
    'drive.file.rename': async (name, to) => this.saveWith(await this.fileNamed(name), fm => (fm.fileName = String(to))),
    'drive.file.move': async (name, folder) => {
      const f = await this.fileNamed(name);
      const target = folder ? (await this.folderNamed(folder)).id : null;
      this.saveWith(f, fm => (fm.folderId = target));
    },
    'drive.file.tag': async (name, tag) => this.saveWith(await this.fileNamed(name), fm => (fm.tags = [fm.tags, String(tag)].filter(Boolean).join(', '))),
    'drive.file.delete': async name => this.deleteFile(await this.fileNamed(name)),
    'drive.share.create': days => {
      const f = this.sharing() ?? this.preview();
      if (!f) throw new VoiceError('nx.aib.voice.noFile');
      if (!this.sharing()) this.openShare(f);
      if (days !== undefined && days !== null) this.shareDays = Number(days);
      if (!this.validDays()) throw new VoiceError('nx.aib.voice.shareDays');
      this.createShare(f);
    },
    'drive.close': () => {
      if (this.folderForm()) this.folderForm.set(null);
      else if (this.fileForm()) this.fileForm.set(null);
      else if (this.sharing()) this.sharing.set(null);
      else if (this.preview()) this.preview.set(null);
    },
  }));
}
