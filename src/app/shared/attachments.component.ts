import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { ApiService } from '../services/api.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { IconComponent } from '../kit/icon.component';

export interface StoredFileDto {
  id: string;
  fileName: string;
  sizeBytes?: number;
  createdAt?: string;
  contentType?: string;
}

/**
 * Generic attachment list for any entity, backed directly by the `/files` API
 * (`ownerEntityType`/`ownerEntityId`) rather than a locally-cached array: the file
 * list itself is the source of truth, so it survives a page reload. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-attachments',
  imports: [TranslatePipe, IconComponent],
  host: { class: 'block' },
  template: `
    <div class="grid gap-2">
      <div class="flex items-center justify-between gap-2">
        <h4 class="text-[13px] font-semibold">{{ 'nx.sh.att.title' | translate }}</h4>
        @if (canWrite()) {
          <label class="btn btn-white btn-sm cursor-pointer" [class.opacity-55]="uploading()">
            <app-icon name="attach_file" [size]="16" />
            {{ (uploading() ? 'nx.sh.att.uploading' : 'nx.sh.att.add') | translate }}
            <input type="file" class="sr-only" [disabled]="uploading()" (change)="onFileSelected($event)" />
          </label>
        }
      </div>

      @if (loading()) {
        <p class="text-[12px] text-secondary">{{ 'nx.sh.att.loading' | translate }}</p>
      } @else if (files().length === 0) {
        <p class="text-[12px] text-secondary">{{ 'nx.sh.att.none' | translate }}</p>
      } @else {
        <div class="grid gap-1">
          @for (file of files(); track file.id) {
            <div class="tile-white flex items-center justify-between gap-2 px-3 py-2">
              <div class="flex min-w-0 items-center gap-2">
                @if (isImage(file) && previewUrls()[file.id]; as previewUrl) {
                  <button type="button" class="size-8 shrink-0 overflow-hidden rounded-[6px] border-0 bg-transparent p-0" (click)="openPreview(file)" [attr.aria-label]="'nx.sh.att.preview' | translate: { name: file.fileName }">
                    <img [src]="previewUrl" alt="" class="size-8 object-cover" />
                  </button>
                  <button type="button" class="min-w-0 truncate border-0 bg-transparent p-0 text-start text-[12px] font-semibold hover:underline" (click)="openPreview(file)">{{ file.fileName }}</button>
                } @else {
                  <app-icon name="description" [size]="18" class="shrink-0 text-faint" />
                  <span class="min-w-0 truncate text-[12px] font-semibold">{{ file.fileName }}</span>
                }
                <span class="num shrink-0 text-[11px] text-secondary">{{ formatFileSize(file.sizeBytes) }}</span>
              </div>
              <div class="flex shrink-0 items-center gap-0.5">
                <button type="button" (click)="downloadFile(file)" [title]="'nx.sh.att.download' | translate" [attr.aria-label]="'nx.sh.att.download' | translate" class="btn btn-surface btn-icon btn-sm w-8">
                  <app-icon name="file_download" [size]="16" />
                </button>
                @if (canWrite()) {
                  <button type="button" (click)="deleteFile(file.id)" [title]="'nx.common.delete' | translate" [attr.aria-label]="'nx.common.delete' | translate" class="btn btn-surface btn-icon btn-sm w-8 text-danger">
                    <app-icon name="close" [size]="16" />
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>

    @if (previewFile(); as preview) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events -->
      <div class="scrim z-[70] grid place-items-center p-6" role="dialog" aria-modal="true" [attr.aria-label]="preview.fileName" (click)="$event.target === $event.currentTarget && closePreview()">
        <img [src]="preview.url" [alt]="preview.fileName" class="max-h-full max-w-full rounded-[14px] shadow-pop" />
        <button type="button" (click)="closePreview()" [attr.aria-label]="'nx.common.close' | translate" class="btn btn-white btn-icon btn-sm absolute end-4 top-4 w-8">
          <app-icon name="close" [size]="18" />
        </button>
      </div>
    }
  `,
})
export class AttachmentsComponent {
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);

  ownerEntityType = input.required<string>();
  ownerEntityId = input.required<string>();
  canWrite = input<boolean>(true);

  files = signal<StoredFileDto[]>([]);
  loading = signal(false);
  uploading = signal(false);

  // Object URLs for image attachments, fetched via the authenticated Blob download
  // rather than a plain <img src>: the /files/{id} endpoint requires a Bearer token,
  // which a browser-issued <img> request can't carry. Keyed by file id, revoked on
  // owner change / delete / destroy so they don't leak.
  previewUrls = signal<Record<string, string>>({});
  previewFile = signal<{ url: string; fileName: string } | null>(null);

  constructor() {
    effect(() => {
      const type = this.ownerEntityType();
      const id = this.ownerEntityId();
      if (!id) return;
      this.loading.set(true);
      // Reading `previewUrls()` here (even via the private helper) would make the effect
      // depend on it, and since clearPreviews() also writes a fresh `{}` to it, the effect
      // would retrigger itself on every run, hammering this endpoint in an infinite loop.
      untracked(() => this.clearPreviews());
      this.api.getFilesForOwner(type, id).subscribe({
        next: (files) => {
          this.files.set(files || []);
          this.loading.set(false);
          (files || []).filter(f => this.isImage(f)).forEach(f => this.loadPreview(f));
        },
        error: () => this.loading.set(false)
      });
    });

    this.destroyRef.onDestroy(() => this.clearPreviews());
  }

  isImage(file: StoredFileDto): boolean {
    return !!file.contentType?.startsWith('image/');
  }

  openPreview(file: StoredFileDto): void {
    const url = this.previewUrls()[file.id];
    if (!url) return;
    this.previewFile.set({ url, fileName: file.fileName });
  }

  closePreview(): void {
    this.previewFile.set(null);
  }

  private loadPreview(file: StoredFileDto): void {
    if (this.previewUrls()[file.id]) return;
    this.api.downloadStoredFile(file.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        this.previewUrls.update(urls => ({ ...urls, [file.id]: url }));
      },
      error: () => { /* leave the generic file icon as a fallback */ }
    });
  }

  private clearPreviews(): void {
    Object.values(this.previewUrls()).forEach(url => URL.revokeObjectURL(url));
    this.previewUrls.set({});
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.canWrite()) return;
    this.uploading.set(true);
    this.api.uploadFile(file, this.ownerEntityType(), this.ownerEntityId()).subscribe({
      next: (dto) => {
        this.uploading.set(false);
        this.files.update(files => [...files, dto]);
        if (this.isImage(dto)) this.loadPreview(dto);
        input.value = '';
      },
      error: () => {
        this.uploading.set(false);
        input.value = '';
      }
    });
  }

  deleteFile(fileId: string): void {
    if (!this.canWrite()) return;
    const prev = this.files();
    this.files.update(files => files.filter(f => f.id !== fileId));
    const url = this.previewUrls()[fileId];
    if (url) {
      URL.revokeObjectURL(url);
      this.previewUrls.update(urls => {
        const rest = { ...urls };
        delete rest[fileId];
        return rest;
      });
    }
    this.api.deleteFile(fileId).subscribe({
      error: () => this.files.set(prev)
    });
  }

  downloadFile(file: StoredFileDto): void {
    this.api.downloadStoredFile(file.id).subscribe({
      next: (blob) => this.api.downloadBlob(blob, file.fileName),
      error: () => { /* handle error */ }
    });
  }

  private i18n = inject(TranslationService);

  formatFileSize(bytes?: number): string {
    if (!bytes) return this.i18n.t('nx.sh.att.noSize');
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
