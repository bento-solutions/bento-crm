import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { DriveApi, PublicSharedFile } from '../services/domains/drive.service';
import { formatBytes } from '../shared/documents.util';
import { IconComponent } from '../kit/icon.component';
import { BrandMarkComponent } from '../kit/brand-mark.component';

/**
 * The recipient's side of a drive share link: the file's name, size and expiry, and a download
 * button. Reached with no session (like Pay-by-Link), so it renders without the app shell; the
 * token in the path is the credential. An expired or revoked link answers 404.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-shared-file',
  imports: [TranslatePipe, IconComponent, BrandMarkComponent],
  template: `
    <div class="flex min-h-dvh items-start justify-center px-4 py-8 min-[640px]:items-center">
      <div class="grid w-full max-w-[480px] gap-4">
        <div class="flex items-center gap-2.5">
          <app-brand-mark [size]="32" />
          <span class="text-[18px] font-semibold tracking-tight">Bento</span>
        </div>
        @if (loading()) {
          <div class="card p-6" aria-busy="true"><div class="skeleton h-28"></div></div>
        } @else if (file(); as f) {
          <div class="card grid gap-6 p-6 min-[640px]:p-8">
            <div class="flex min-w-0 items-center gap-3">
              <span class="grid size-11 flex-none place-items-center rounded-[12px] bg-white"><app-icon [name]="f.contentType === 'application/pdf' ? 'picture_as_pdf' : 'description'" /></span>
              <div class="min-w-0">
                <h1 class="card-title break-words">{{ f.fileName }}</h1>
                <p class="num text-[13px] text-secondary">{{ size(f.sizeBytes) }}</p>
              </div>
            </div>
            <a class="btn btn-black w-full" [href]="downloadUrl" rel="noopener">
              <app-icon name="download" [size]="18" />{{ 'sharedFile.download' | translate }}
            </a>
            <p class="text-center text-[12px] text-secondary">{{ 'sharedFile.expires' | translate: { date: date(f.expiresAt) } }}</p>
          </div>
        } @else {
          <div class="card grid place-items-center gap-2 p-8 text-center" role="alert">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="link_off" /></span>
            <h1 class="card-title mt-2">{{ (notFound() ? 'sharedFile.notFound' : 'sharedFile.error') | translate }}</h1>
            <p class="text-[13px] text-secondary">{{ (notFound() ? 'sharedFile.notFoundHint' : 'sharedFile.errorHint') | translate }}</p>
          </div>
        }
      </div>
    </div>
  `,
})
export class SharedFileComponent implements OnInit {
  private api = inject(DriveApi);
  private route = inject(ActivatedRoute);

  token = '';
  downloadUrl = '';
  loading = signal(true);
  notFound = signal(false);
  file = signal<PublicSharedFile | null>(null);

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.downloadUrl = this.api.publicDownloadUrl(this.token);
    this.api.publicFile(this.token).subscribe({
      next: f => { this.file.set(f); this.loading.set(false); },
      error: (e: { status?: number }) => {
        this.notFound.set(e?.status === 404 || e?.status === 410 || e?.status === 400);
        this.loading.set(false);
      },
    });
  }

  size(bytes?: number | null): string {
    return formatBytes(bytes);
  }

  date(iso: string): string {
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
}
