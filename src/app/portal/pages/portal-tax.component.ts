import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { shortDate } from '../../shared/bank.util';
import { daysLeft, isoDate } from '../../shared/practice.util';
import { HeroComponent } from '../../kit/hero.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { PortalApi, PortalTaxDeadline } from '../portal-api.service';
import { PortalNoticeComponent, chipOf } from '../portal-ui';

/** The client's tax filing deadlines (TVA, IS, IR, CNSS) as the firm tracks them. Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-tax',
  imports: [TranslatePipe, HeroComponent, EmptyStateComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-4">
      <div>
        <app-hero [label]="'portal.tax.title' | translate" [figure]="'' + deadlines().length" [loading]="!loaded() && !error()" />
        <p class="card-desc mt-1">{{ 'portal.tax.subtitle' | translate }}</p>
      </div>
      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }
      @if (loaded() && deadlines().length === 0) {
        <div class="card px-5"><app-empty-state icon="event_note" [title]="'portal.tax.empty' | translate" /></div>
      }
      <div class="grid gap-2">
        @for (d of deadlines(); track d.id) {
          <section class="card flex items-start justify-between gap-3 border px-5 py-4" [class]="d.overdue ? 'border-danger' : 'border-transparent'">
            <div class="min-w-0">
              <h2 class="text-[14px] font-medium">{{ ('tax.kind.' + d.kind) | translate }}</h2>
              <p class="text-[12px] text-secondary">{{ d.periodLabel || '' }}</p>
              <p class="num mt-1 text-[12px]" [class]="d.overdue ? 'text-danger' : 'text-black'">
                {{ date(d.dueDate) }}
                @if (d.status === 'TODO' || d.overdue) { · {{ left(d).key | translate: { n: left(d).n } }} }
              </p>
            </div>
            <span class="chip flex-none" [class]="chip(d)">{{ ('tax.status.' + (d.overdue ? 'OVERDUE' : d.status)) | translate }}</span>
          </section>
        }
      </div>
    </div>
  `,
})
export class PortalTaxComponent implements OnInit {
  private api = inject(PortalApi);
  private i18n = inject(TranslationService);
  private readonly today = isoDate(new Date());

  deadlines = signal<PortalTaxDeadline[]>([]);
  loaded = signal(false);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.taxDeadlines().subscribe({
      next: d => { this.deadlines.set(d ?? []); this.loaded.set(true); },
      error: e => this.error.set(errorDetail(e) || this.i18n.t('portal.error')),
    });
  }

  left(d: PortalTaxDeadline) { return daysLeft(d.dueDate, this.today); }

  badge(d: PortalTaxDeadline): string {
    if (d.overdue) return 'badge-danger';
    return d.status === 'DONE' ? 'badge-success' : d.status === 'NOT_APPLICABLE' ? 'badge-neutral' : 'badge-warning';
  }

  date(iso: string | null | undefined): string { return shortDate(iso); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected chip(d: PortalTaxDeadline): string { return chipOf(this.badge(d)); }
}
