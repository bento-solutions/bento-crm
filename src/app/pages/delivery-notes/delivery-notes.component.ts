import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { DELIVERY_NOTE_STATUSES, DeliveryNote, DeliveryNoteStatus, DeliveryNotesApi } from '../../services/domains/delivery-notes.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { DeliveryNoteDialogComponent } from './delivery-note-dialog.component';
import { deliveryNoteBadge } from './delivery-note-labels';
import { PageComponent } from '../../kit/page.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { voiceLoaded, voicePick } from '../../voice/commands/documents.pick';

/**
 * Accounts Receivable → Delivery slips: every bon de livraison, filtered by status, each opening
 * in its panel. ?note=<id> opens one (the mission timeline links here).
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-delivery-notes',
  imports: [RouterLink, TranslatePipe, PageComponent, SegmentedComponent, PaginatorComponent, EmptyStateComponent, DeliveryNoteDialogComponent],
  template: `
    <app-page [label]="'deliveryNotes.title' | translate" [figure]="'' + total()" [trailing]="heroTrailing()"
      [action]="canWrite() ? ('deliveryNotes.new' | translate) : ''" (act)="openNew()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'deliveryNotes.subtitle' | translate }}</p>

      <section class="card px-3 pb-4 pt-3">
        <app-segmented class="mb-2 min-[768px]:max-w-[640px]" [attr.aria-label]="'deliveryNotes.statusFilter' | translate"
          [options]="statusOptions()" [value]="status() ?? ''" (valueChange)="setStatus(asStatus($event))" />

        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'deliveryNotes.number' | translate }}</th>
              <th>{{ 'deliveryNotes.customer' | translate }}</th>
              <th class="hidden min-[640px]:table-cell">{{ 'deliveryNotes.date' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'deliveryNotes.deal' | translate }}</th>
              <th class="hidden text-end min-[768px]:table-cell">{{ 'deliveryNotes.lines' | translate }}</th>
              <th>{{ 'deliveryNotes.statusLabel' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (n of notes(); track n.id) {
                <tr [class]="open()?.id === n.id ? 'bg-white' : ''">
                  <td><button type="button" class="num border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="open.set(n)">{{ n.number || ('deliveryNotes.draftNumber' | translate) }}</button></td>
                  <td class="max-w-48 truncate">{{ partnerName(n) }}</td>
                  <td class="t-muted num hidden whitespace-nowrap min-[640px]:table-cell">{{ date(n.deliveredAt || n.date) }}</td>
                  <td class="hidden min-[768px]:table-cell">
                    @if (n.dealId) { <a class="font-medium underline" [routerLink]="['/sales/deals', n.dealId]">{{ 'missions.openDeal' | translate }}</a> } @else { — }
                  </td>
                  <td class="t-num hidden min-[768px]:table-cell">{{ n.lines?.length || 0 }}</td>
                  <td><span class="chip" [class]="badge(n.status)">{{ ('deliveryNotes.status.' + n.status) | translate }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="6">
                  <app-empty-state icon="local_shipping" [title]="'deliveryNotes.emptyTitle' | translate" [text]="'deliveryNotes.emptyText' | translate" />
                </td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (totalPages() > 1) {
          <app-paginator [total]="total()" [sizes]="[10, 20, 50]" [size]="size()" (sizeChange)="size.set(+$event); page.set(0); load()"
                         [page]="page()" (pageChange)="goPage($event)" />
        }
      </section>
    </app-page>

    @if (open() !== undefined) {
      <app-delivery-note-dialog [initial]="open() ?? null" (changed)="load()" (closed)="close()" />
    }
  `,
})
export class DeliveryNotesComponent implements OnInit {
  private api = inject(DeliveryNotesApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly statuses = DELIVERY_NOTE_STATUSES;
  notes = signal<DeliveryNote[]>([]);
  status = signal<DeliveryNoteStatus | null>(null);
  page = signal(0);
  size = signal(20);
  totalPages = signal(0);
  /** undefined: closed; null: a new slip; a note: that slip. */
  open = signal<DeliveryNote | null | undefined>(undefined);

  canWrite(): boolean { return this.state.hasAuthority('INVOICES_CREATE'); }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('deliveryNotes.title'));
    if (!this.state.partners().length) this.state.loadPartners();
    this.load();
    const id = this.route.snapshot.queryParamMap.get('note');
    if (id) this.api.getOne(id).subscribe({ next: n => this.open.set(n), error: e => this.fail(e) });
  }

  load(): void {
    this.api.list({ status: this.status(), page: this.page(), size: this.size() }).subscribe({
      next: p => {
        this.notes.set(p?.content ?? []);
        this.totalPages.set(p?.total_pages ?? 0);
        this.total.set(p?.total_elements ?? (p?.content ?? []).length);
      },
      error: e => this.fail(e),
    });
  }

  setStatus(s: DeliveryNoteStatus | null): void {
    this.status.set(s);
    this.page.set(0);
    this.load();
  }

  openNew(): void { this.open.set(null); }

  close(): void {
    this.open.set(undefined);
    if (this.route.snapshot.queryParamMap.get('note')) {
      this.router.navigate([], { queryParams: { note: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  partnerName(n: DeliveryNote): string {
    return n.partnerName || this.state.partners().find(p => p.id === n.partnerId)?.name || '—';
  }

  badge(s: string): string { return deliveryNoteBadge(s); }
  date(v: string | null | undefined): string { return shortDate(v); }

  private fail(e: unknown): void {
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** How many slips the status filter matches on the server (the hero figure and the paginator's range). */
  protected total = signal(0);
  protected statusOptions = computed<SegOption[]>(() => [
    { value: '', label: this.i18n.t('deliveryNotes.allStatuses') },
    ...this.statuses.map(s => ({ value: s as string, label: this.i18n.t('deliveryNotes.status.' + s) })),
  ]);
  protected asStatus(v: string): DeliveryNoteStatus | null { return (this.statuses as string[]).includes(v) ? v as DeliveryNoteStatus : null; }
  /** The paginator also reports page 0 after a size change, which has already reloaded. */
  protected goPage(p: number): void { if (p !== this.page()) { this.page.set(p); this.load(); } }
  /** Grey part of the hero figure: the status the list is filtered on. */
  protected heroTrailing = computed(() => {
    const s = this.status();
    return s ? ' ' + this.i18n.t('deliveryNotes.status.' + s).toLowerCase() : '';
  });

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'delivery.new': () => this.openNew(),
    'delivery.filter': s => this.setStatus(this.asStatus(String(s ?? ''))),
    'delivery.open': async number => {
      await voiceLoaded(this.notes);
      this.open.set(voicePick(this.notes(), n => `${n.number ?? ''} ${this.partnerName(n)}`, number));
    },
    'delivery.close': () => { if (this.open() !== undefined) this.close(); },
  }));
}
