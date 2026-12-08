import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { shortDate } from '../../shared/bank.util';
import { ChecklistSummary } from '../../services/domains/checklist.service';
import { HeroComponent } from '../../kit/hero.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { PortalApi } from '../portal-api.service';
import { checklistProgress } from '../portal.util';
import { PortalNoticeComponent } from '../portal-ui';

/** The lists of documents the firm asked the client for, open ones first. Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-checklists',
  imports: [RouterLink, TranslatePipe, HeroComponent, EmptyStateComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-4">
      <app-hero [label]="'portal.checklists.title' | translate" [figure]="'' + lists().length" [loading]="!loaded() && !error()" />
      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }
      @if (loaded() && lists().length === 0) {
        <div class="card px-5"><app-empty-state icon="checklist" [title]="'portal.checklists.empty' | translate" /></div>
      }
      <div class="grid gap-2">
        @for (c of lists(); track c.id) {
          <a [routerLink]="['/portal/checklists', c.id]" class="card grid gap-2 px-5 py-4 text-black no-underline">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="break-words text-[14px] font-medium">{{ c.title }}</div>
                <div class="text-[12px] text-secondary">
                  @if (c.period) { {{ c.period }} · }
                  @if (c.dueDate) { <span class="num" [class.text-danger]="c.overdue">{{ 'portal.checklists.dueOn' | translate: { date: date(c.dueDate) } }}</span> }
                </div>
              </div>
              @if (c.status !== 'OPEN') {
                <span class="chip flex-none" [class]="c.status === 'COMPLETE' ? 'chip-pos' : 'chip-neutral'">{{ ('checklists.status.' + c.status) | translate }}</span>
              } @else if (c.missing > 0) {
                <span class="chip chip-neutral flex-none text-conf-mid">{{ 'portal.checklists.toSend' | translate: { n: c.missing } }}</span>
              } @else {
                <span class="chip chip-axis flex-none">{{ 'portal.checklists.beingChecked' | translate }}</span>
              }
            </div>
            <div class="h-1.5 overflow-hidden rounded-full bg-tile">
              <span class="block h-full rounded-full" [class]="c.items > 0 && c.accepted === c.items ? 'bg-primary' : 'bg-black'" [style.width.%]="progress(c)"></span>
            </div>
            <div class="num text-[12px] text-secondary">{{ 'checklists.acceptedOf' | translate: { done: c.accepted, total: c.items } }}</div>
          </a>
        }
      </div>
    </div>
  `,
})
export class PortalChecklistsComponent implements OnInit {
  private api = inject(PortalApi);
  private i18n = inject(TranslationService);

  lists = signal<ChecklistSummary[]>([]);
  loaded = signal(false);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.checklists().subscribe({
      next: l => {
        const order = { OPEN: 0, COMPLETE: 1, CANCELLED: 2 };
        this.lists.set([...(l ?? [])].sort((a, b) => order[a.status] - order[b.status]));
        this.loaded.set(true);
      },
      error: e => this.error.set(errorDetail(e) || this.i18n.t('portal.error')),
    });
  }

  progress(c: ChecklistSummary): number { return checklistProgress(c); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
}
