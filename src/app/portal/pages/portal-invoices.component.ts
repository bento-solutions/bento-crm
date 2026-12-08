import { Component, OnInit, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { isoDate } from '../../shared/practice.util';
import { HeroComponent } from '../../kit/hero.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { PortalApi, PortalInvoice, saveBlob } from '../portal-api.service';
import { invoiceBadge } from '../portal.util';
import { PortalNoticeComponent, chipOf } from '../portal-ui';

/** The client's invoices: what is owed, the PDF, and a Pay button when the firm takes online payment. Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-invoices',
  imports: [TranslatePipe, HeroComponent, IconComponent, EmptyStateComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-4">
      <app-hero [label]="'portal.invoices.title' | translate" [figure]="'' + invoices().length" [loading]="!loaded() && !error()" />
      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }

      @if (loaded() && invoices().length === 0) {
        <div class="card px-5"><app-empty-state icon="receipt_long" [title]="'portal.invoices.empty' | translate" /></div>
      }

      <div class="grid gap-2">
        @for (inv of invoices(); track inv.id) {
          <section class="card grid gap-3 px-5 py-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="truncate text-[14px] font-medium">{{ 'portal.invoices.number' | translate: { number: inv.invoiceNumber || '—' } }}</h2>
                <p class="num text-[12px] text-secondary">
                  {{ date(inv.invoiceDate) }}
                  @if (inv.dueDate) { · <span [class.text-danger]="isLate(inv)">{{ 'portal.invoices.due' | translate: { date: date(inv.dueDate) } }}</span> }
                </p>
              </div>
              <span class="chip flex-none" [class]="chip(inv)">{{ ('portal.invoiceStatus.' + statusOf(inv)) | translate }}</span>
            </div>
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p class="text-[12px] text-secondary">{{ ((inv.owed ?? 0) > 0 ? 'portal.invoices.owed' : 'portal.invoices.total') | translate }}</p>
                <p class="num text-kpi font-medium">{{ money((inv.owed ?? 0) > 0 ? inv.owed : inv.total, inv.currency) }}</p>
                @if ((inv.owed ?? 0) > 0 && inv.total !== inv.owed) {
                  <p class="num text-[12px] text-secondary">{{ 'portal.invoices.ofTotal' | translate: { total: money(inv.total, inv.currency) } }}</p>
                }
              </div>
              <div class="flex gap-2">
                <button type="button" class="btn btn-white btn-sm" [disabled]="busy() === inv.id" (click)="pdf(inv)"><app-icon name="download" [size]="16" />{{ 'portal.invoices.pdf' | translate }}</button>
                @if (inv.payUrl) {
                  <a class="btn btn-black btn-sm no-underline" [href]="inv.payUrl" target="_blank" rel="noopener"><app-icon name="credit_card" [size]="16" />{{ 'portal.invoices.pay' | translate }}</a>
                }
              </div>
            </div>
          </section>
        }
      </div>
    </div>
  `,
})
export class PortalInvoicesComponent implements OnInit {
  private api = inject(PortalApi);
  private i18n = inject(TranslationService);
  private readonly today = isoDate(new Date());

  invoices = signal<PortalInvoice[]>([]);
  loaded = signal(false);
  busy = signal<string | null>(null);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.invoices().subscribe({
      next: list => { this.invoices.set(list ?? []); this.loaded.set(true); },
      error: e => this.fail(e),
    });
  }

  pdf(inv: PortalInvoice): void {
    this.busy.set(inv.id);
    this.api.invoicePdf(inv.id).subscribe({
      next: blob => {
        this.busy.set(null);
        saveBlob(blob, `facture-${(inv.invoiceNumber || inv.id.slice(0, 8)).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`);
      },
      error: e => { this.busy.set(null); this.fail(e); },
    });
  }

  /** Unpaid past the due date reads as overdue, whatever status the invoice was saved with. */
  isLate(inv: PortalInvoice): boolean {
    return (inv.owed ?? 0) > 0 && !!inv.dueDate && inv.dueDate < this.today;
  }

  statusOf(inv: PortalInvoice): string {
    return this.isLate(inv) && inv.status !== 'PAID' ? 'OVERDUE' : inv.status;
  }

  badge(inv: PortalInvoice): string { return invoiceBadge(this.statusOf(inv)); }
  money(v: number | null | undefined, currency?: string | null): string { return formatMoney(v, currency); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.error.set(errorDetail(e) || this.i18n.t('portal.error'));
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected chip(inv: PortalInvoice): string { return chipOf(this.badge(inv)); }
}
