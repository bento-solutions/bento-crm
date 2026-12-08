import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { CrmStateService, Invoice } from '../../services/crm-state.service';
import { AdvancesApi } from '../../services/domains/advances.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { AdvanceInvoiceDialogComponent } from './advance-invoice-dialog.component';
import { IconComponent } from '../../kit/icon.component';

/**
 * The advance invoices of a deal or a quote, with their paid status, and "Create advance invoice".
 * Reads GET /invoices?dealId= (or ?proposalId=) and keeps the ADVANCE ones. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-advances-panel',
  imports: [RouterLink, TranslatePipe, AdvanceInvoiceDialogComponent, IconComponent],
  host: { class: 'contents' },
  template: `@if (canRead()) {
      <section class="card px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="card-title">{{ 'advances.title' | translate }}</h3>
          @if (advances().length) {
            <span class="num text-[12px] text-secondary">{{ 'advances.summary' | translate: { total: money(total()), paid: money(paid()) } }}</span>
          }
          @if (canCreate() && partnerId()) {
            <button type="button" class="btn btn-white btn-sm ms-auto" (click)="open.set(true)"><app-icon name="request_quote" [size]="16" />{{ 'advances.create' | translate }}</button>
          }
        </div>
        <div class="mt-2 grid gap-1">
          @for (a of advances(); track a.id) {
            <div class="tile-white flex items-center justify-between gap-2 px-3 py-2">
              <div class="min-w-0">
                <div class="truncate text-[13px] font-medium">
                  <span class="chip chip-axis me-1">{{ 'advances.badge' | translate }}</span>{{ a.invoiceNumber || ('advances.draftNumber' | translate) }}
                </div>
                <div class="num text-[11px] text-secondary">{{ date(a.invoiceDate || a.createdAt) }}</div>
              </div>
              <div class="shrink-0 text-end">
                <div class="num text-[13px] font-semibold">{{ money(a.amount) }}</div>
                <span class="chip" [class]="statusBadge(a)">{{ ('advances.status.' + a.status) | translate }}</span>
              </div>
            </div>
          } @empty {
            <p class="text-[12px] text-secondary">{{ 'advances.none' | translate }}</p>
          }
        </div>
        @if (advances().length) {
          <a class="mt-2 inline-block text-[12px] font-medium underline" routerLink="/finance">{{ 'advances.openInvoices' | translate }}</a>
        }
      </section>

      @if (open()) {
        <app-advance-invoice-dialog [partnerId]="partnerId()" [dealId]="dealId()" [proposalId]="proposalId()"
                                    [baseAmount]="baseAmount()" [sourceLabel]="sourceLabel()"
                                    (created)="onCreated()" (closed)="open.set(false)" />
      }
    }`,
})
export class AdvancesPanelComponent {
  private api = inject(AdvancesApi);
  private state = inject(CrmStateService);
  private invoices = inject(InvoicesService);

  partnerId = input<string>('');
  dealId = input<string | null>(null);
  proposalId = input<string | null>(null);
  baseAmount = input<number>(0);
  sourceLabel = input<string>('');

  advances = signal<Invoice[]>([]);
  open = signal(false);

  total = computed(() => this.advances().reduce((s, a) => s + (a.amount || 0), 0));
  paid = computed(() => this.advances().reduce((s, a) => s + (a.status === 'Paid' ? (a.amount || 0) : (a.amountPaid || 0)), 0));

  constructor() {
    effect(() => {
      const dealId = this.dealId();
      const proposalId = this.proposalId();
      untracked(() => this.load(dealId, proposalId));
    });
  }

  canRead(): boolean { return this.state.hasAuthority('INVOICES_READ'); }
  canCreate(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }

  private load(dealId: string | null, proposalId: string | null): void {
    this.advances.set([]);
    if ((!dealId && !proposalId) || !this.canRead()) return;
    this.api.invoicesOf({ dealId, proposalId }).subscribe({
      next: list => {
        if (this.dealId() !== dealId || this.proposalId() !== proposalId) return;
        this.advances.set(list.filter(i => i.kind === 'ADVANCE'));
      },
      error: () => { /* no advance to show */ },
    });
  }

  onCreated(): void {
    this.open.set(false);
    this.load(this.dealId(), this.proposalId());
    // The invoices list picks the new draft up.
    this.invoices.load(undefined, true);
  }

  /** The status chip's tone (same cases as bento-crm's badge). */
  statusBadge(a: Invoice): string {
    switch (a.status) {
      case 'Paid': return 'chip-pos';
      case 'Overdue': return 'chip-neg';
      case 'Pending': return (a.amountPaid || 0) > 0 ? 'chip-neutral text-conf-mid' : 'chip-neutral';
      default: return 'chip-neutral';
    }
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return shortDate(v); }
}
