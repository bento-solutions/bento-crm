import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeResourceUrl, SafeUrl } from '@angular/platform-browser';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from '../kit/icon.component';
import { DriveApi } from '../services/domains/drive.service';
import { previewKind } from './documents.util';

/**
 * Inline preview of a drive file (PDF or image). The bytes are fetched with the session and shown
 * from an object URL, like the attachments list does: the content endpoint needs the Bearer token,
 * which a plain <iframe>/<img> src cannot carry. Other types show a short "no preview" note.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-file-preview',
  imports: [IconComponent, TranslatePipe],
  template: `
    @if (!kind()) {
      <div class="tile flex h-full min-h-48 flex-col items-center justify-center gap-2 p-6 text-center">
        <app-icon name="description" [size]="32" class="text-faint" />
        <p class="text-[13px] text-secondary">{{ 'drive.noPreview' | translate }}</p>
      </div>
    } @else if (failed()) {
      <div class="tile flex h-full min-h-48 items-center justify-center p-6">
        <p class="text-[13px] text-secondary" role="alert">{{ 'drive.previewFailed' | translate }}</p>
      </div>
    } @else if (!objectUrl()) {
      <div class="skeleton h-full min-h-48" aria-busy="true"></div>
    } @else if (kind() === 'pdf') {
      <!-- The browser's PDF toolbar would title the document with the blob URL's id, so it is hidden
           and the file's own name heads the preview instead. -->
      <div class="tile flex h-full min-h-96 flex-col overflow-hidden">
        <div class="flex min-w-0 items-center gap-2 px-3 py-2">
          <app-icon name="picture_as_pdf" [size]="18" class="text-secondary" />
          <span class="min-w-0 flex-1 truncate text-[13px]">{{ fileName() }}</span>
          <a class="btn btn-white btn-icon btn-sm w-8" [href]="safeDownloadUrl()" [attr.download]="fileName() || 'document.pdf'" [attr.aria-label]="'drive.download' | translate" [title]="'drive.download' | translate"><app-icon name="download" [size]="18" /></a>
          <a class="btn btn-white btn-icon btn-sm w-8" [href]="safeDownloadUrl()" target="_blank" rel="noopener" [attr.aria-label]="'drive.openNewTab' | translate" [title]="'drive.openNewTab' | translate"><app-icon name="open_in_new" [size]="18" /></a>
        </div>
        <iframe class="min-h-0 w-full flex-1 border-0 bg-white" [src]="safeUrl()" [title]="fileName()"></iframe>
      </div>
    } @else {
      <div class="tile flex h-full items-center justify-center overflow-auto">
        <img [src]="objectUrl()" [alt]="fileName()" class="max-h-full max-w-full object-contain" />
      </div>
    }
  `,
  host: { class: 'block' },
})
export class FilePreviewComponent {
  private api = inject(DriveApi);
  private sanitizer = inject(DomSanitizer);

  fileId = input.required<string>();
  contentType = input<string | null | undefined>(null);
  fileName = input<string>('');

  kind = signal<'pdf' | 'image' | null>(null);
  objectUrl = signal<string | null>(null);
  safeUrl = signal<SafeResourceUrl | null>(null);
  safeDownloadUrl = signal<SafeUrl | null>(null);
  failed = signal(false);

  constructor() {
    effect(() => {
      const id = this.fileId();
      const kind = previewKind(this.contentType());
      untracked(() => {
        this.release();
        this.kind.set(kind);
        this.failed.set(false);
        if (!id || !kind) return;
        this.api.content(id).subscribe({
          next: blob => {
            if (this.fileId() !== id) return;
            const url = URL.createObjectURL(blob);
            this.objectUrl.set(url);
            this.safeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(kind === 'pdf' ? url + '#toolbar=0&navpanes=0' : url));
            this.safeDownloadUrl.set(this.sanitizer.bypassSecurityTrustUrl(url));
          },
          error: () => this.failed.set(true),
        });
      });
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  private release(): void {
    const url = this.objectUrl();
    if (url) URL.revokeObjectURL(url);
    this.objectUrl.set(null);
    this.safeUrl.set(null);
    this.safeDownloadUrl.set(null);
  }
}
