import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { DeliveryNote, DeliveryNotesApi } from '../../services/domains/delivery-notes.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { DeliveryNoteDialogComponent } from './delivery-note-dialog.component';
import { deliveryNoteBadge } from './delivery-note-labels';
import { IconComponent } from '../../kit/icon.component';

/**
 * The delivery slips of a deal (GET /delivery-notes?dealId=), and "Create delivery slip"
 * (POST /deals/{id}/delivery-note, a DRAFT from the deal's order lines). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-delivery-notes-panel',
  imports: [TranslatePipe, DeliveryNoteDialogComponent, IconComponent],
  host: { class: 'contents' },
  template: `@if (canRead()) {
      <section class="card px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="card-title">{{ 'deliveryNotes.title' | translate }}</h3>
          @if (canWrite()) {
            <button type="button" class="btn btn-white btn-sm ms-auto" [disabled]="busy()" (click)="create()"><app-icon name="local_shipping" [size]="16" />{{ 'deliveryNotes.create' | translate }}</button>
          }
        </div>
        <div class="mt-2 grid gap-1">
          @for (n of notes(); track n.id) {
            <button type="button" class="tile-white flex w-full items-center justify-between gap-2 border-0 px-3 py-2 text-start" (click)="open.set(n)">
              <span class="block min-w-0">
                <span class="block truncate text-[13px] font-medium">{{ n.number || ('deliveryNotes.draftNumber' | translate) }}</span>
                <span class="num block text-[11px] text-secondary">{{ date(n.deliveredAt || n.date) }} · {{ 'deliveryNotes.nLines' | translate: { n: n.lines?.length || 0 } }}</span>
              </span>
              <span class="chip shrink-0" [class]="badge(n.status)">{{ ('deliveryNotes.status.' + n.status) | translate }}</span>
            </button>
          } @empty {
            <p class="text-[12px] text-secondary">{{ 'deliveryNotes.none' | translate }}</p>
          }
        </div>
      </section>

      @if (open(); as n) {
        <app-delivery-note-dialog [initial]="n" (changed)="load(dealId())" (closed)="open.set(null)" />
      }
    }`,
})
export class DeliveryNotesPanelComponent {
  private api = inject(DeliveryNotesApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  dealId = input.required<string>();
  notes = signal<DeliveryNote[]>([]);
  open = signal<DeliveryNote | null>(null);
  busy = signal(false);

  constructor() {
    effect(() => {
      const id = this.dealId();
      untracked(() => this.load(id));
    });
  }

  canRead(): boolean { return this.state.hasAuthority('INVOICES_READ'); }
  canWrite(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }

  load(dealId: string): void {
    if (!dealId || !this.canRead()) { this.notes.set([]); return; }
    this.api.list({ dealId, size: 100 }).subscribe({
      next: p => { if (this.dealId() === dealId) this.notes.set(p?.content ?? []); },
      error: () => { /* no slip to show */ },
    });
  }

  create(): void {
    this.busy.set(true);
    this.api.fromDeal(this.dealId()).subscribe({
      next: n => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('deliveryNotes.created'), { type: 'success' });
        this.load(this.dealId());
        this.open.set(n);
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
      },
    });
  }

  badge(s: string): string { return deliveryNoteBadge(s); }
  date(v: string | null | undefined): string { return shortDate(v); }
}
