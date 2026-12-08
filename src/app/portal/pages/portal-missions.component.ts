import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { shortDate } from '../../shared/bank.util';
import { HeroComponent } from '../../kit/hero.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { PortalApi, PortalDeliverable, PortalMission, saveBlob } from '../portal-api.service';
import { PortalNoticeComponent, chipOf } from '../portal-ui';

/** The work the firm does for the client, and what it delivered (with the files to download). Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-missions',
  imports: [TranslatePipe, HeroComponent, IconComponent, EmptyStateComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-4">
      <app-hero [label]="'portal.missions.title' | translate" [figure]="'' + missions().length" [loading]="!loaded() && !error()" />
      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }
      @if (loaded() && missions().length === 0) {
        <div class="card px-5"><app-empty-state icon="work" [title]="'portal.missions.empty' | translate" /></div>
      }
      <div class="grid gap-2">
        @for (m of missions(); track m.id) {
          <section class="card grid gap-3 px-5 py-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="break-words text-[14px] font-semibold">{{ m.name }}</h2>
                <p class="num text-[12px] text-secondary">{{ date(m.startDate) }} → {{ date(m.dueDate) }}</p>
              </div>
              <span class="chip flex-none" [class]="chip(m.status)">{{ ('missions.statusName.' + m.status) | translate }}</span>
            </div>
            @if ((m.deliverables ?? []).length) {
              <ul class="m-0 grid list-none gap-1.5 p-0">
                @for (x of m.deliverables ?? []; track x.id) {
                  <li class="tile-white flex items-center justify-between gap-3 px-4 py-2.5">
                    <div class="min-w-0">
                      <div class="break-words text-[13px]">{{ x.title }}</div>
                      <div class="num text-[12px] text-secondary">
                        @if (x.status === 'DELIVERED' && x.deliveredAt) { {{ 'missions.deliveredOn' | translate: { date: date(x.deliveredAt) } }} }
                        @else if (x.dueDate) { {{ 'missions.dueOn' | translate: { date: date(x.dueDate) } }} }
                        @else { {{ ('missions.deliverableStatus.' + x.status) | translate }} }
                      </div>
                    </div>
                    @if (x.hasFile) {
                      <button type="button" class="btn btn-surface btn-sm flex-none" [disabled]="busy() === x.id" (click)="download(x)"><app-icon name="download" [size]="16" />{{ 'portal.missions.download' | translate }}</button>
                    } @else {
                      <span class="chip flex-none" [class]="x.status === 'DELIVERED' ? 'chip-pos' : 'chip-neutral'">{{ ('missions.deliverableStatus.' + x.status) | translate }}</span>
                    }
                  </li>
                }
              </ul>
            }
          </section>
        }
      </div>
    </div>
  `,
})
export class PortalMissionsComponent implements OnInit {
  private api = inject(PortalApi);
  private i18n = inject(TranslationService);

  missions = signal<PortalMission[]>([]);
  loaded = signal(false);
  busy = signal<string | null>(null);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.missions().subscribe({
      next: m => { this.missions.set(m ?? []); this.loaded.set(true); },
      error: e => this.fail(e),
    });
  }

  download(x: PortalDeliverable): void {
    this.busy.set(x.id);
    this.api.deliverableFile(x.id).subscribe({
      next: blob => { this.busy.set(null); saveBlob(blob, x.fileName || x.title || 'document'); },
      error: e => { this.busy.set(null); this.fail(e); },
    });
  }

  missionBadge(s: string): string {
    return s === 'IN_PROGRESS' ? 'badge-info' : s === 'DONE' ? 'badge-success' : s === 'CANCELLED' ? 'badge-neutral' : 'badge-warning';
  }

  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.error.set(errorDetail(e) || this.i18n.t('portal.error'));
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected chip(s: string): string { return chipOf(this.missionBadge(s)); }
}
