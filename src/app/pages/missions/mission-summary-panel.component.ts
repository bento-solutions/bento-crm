import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { MissionApi, MissionDocumentType, MissionFinancials } from '../../services/domains/mission.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';

/** Where each document of the timeline opens. */
export function missionDocumentLink(type: MissionDocumentType, id: string, dealId?: string | null): { path: string; query: Record<string, string> } | null {
  switch (type) {
    case 'DEAL': return { path: `/sales/deals/${id}`, query: {} };
    case 'PROPOSAL': return dealId ? { path: `/sales/deals/${dealId}`, query: {} } : { path: '/sales', query: {} };
    case 'DELIVERY_NOTE': return { path: '/finance/delivery-notes', query: { note: id } };
    case 'INVOICE':
    case 'ADVANCE': return { path: '/finance', query: {} };
    case 'BILL': return { path: '/finance', query: { tab: 'Vendor' } };
    case 'EXPENSE': return { path: '/finance', query: { tab: 'Expenses' } };
    default: return null;
  }
}

const DOC_ICONS: Record<MissionDocumentType, string> = {
  PROPOSAL: 'description', DEAL: 'handshake', DELIVERY_NOTE: 'local_shipping', INVOICE: 'receipt',
  ADVANCE: 'request_quote', BILL: 'request_page', EXPENSE: 'payments',
};

/**
 * "Mission summary": quoted, invoiced, costs by account and margin, and the timeline of the
 * documents behind them (GET /missions/{id}/summary). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-mission-summary-panel',
  imports: [RouterLink, TranslatePipe, IconComponent],
  host: { class: 'block' },
  template: `
    <section class="tile-white grid gap-3 px-4 py-4">
      <h3 class="card-title">{{ 'missions.summary.title' | translate }}</h3>
      @if (summary(); as s) {
        <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
          <dt class="text-secondary">{{ 'missions.summary.quoted' | translate }}</dt><dd class="num m-0 text-end">{{ money(s.quoted) }}</dd>
          <dt class="text-secondary">{{ 'missions.summary.invoiced' | translate }}</dt><dd class="num m-0 text-end">{{ money(s.invoiced) }}</dd>
          @if (s.advances) {
            <dt class="text-secondary">{{ 'missions.summary.advances' | translate }}</dt><dd class="num m-0 text-end text-secondary">{{ money(s.advances) }}</dd>
          }
          <dt class="text-secondary">{{ 'missions.summary.costs' | translate }}</dt><dd class="num m-0 text-end">{{ money(s.costsTotal) }}</dd>
          <dt class="border-t border-line pt-1.5 font-semibold">{{ 'missions.summary.margin' | translate }}</dt>
          <dd class="num m-0 border-t border-line pt-1.5 text-end font-semibold" [class.text-danger]="(s.margin ?? 0) < 0" [class.text-conf-high]="(s.margin ?? 0) > 0">{{ money(s.margin) }}</dd>
        </dl>

        @if (s.costs?.length) {
          <div class="grid gap-1">
            <div class="text-[12px] font-semibold text-secondary">{{ 'missions.summary.costsByAccount' | translate }}</div>
            @for (c of s.costs; track c.accountCode) {
              <div class="flex justify-between gap-2 text-[12px]">
                <span class="truncate text-secondary"><span class="num">{{ c.accountCode }}</span> · {{ c.accountName || '' }}</span>
                <span class="num shrink-0">{{ money(c.amount) }}</span>
              </div>
            }
          </div>
        }
        @if (s.costsByCostCenter.length) {
          <div class="grid gap-1">
            <div class="text-[12px] font-semibold text-secondary">{{ 'missions.summary.costsByCostCenter' | translate }}</div>
            @for (c of s.costsByCostCenter; track c.costCenterId ?? $index) {
              <div class="flex justify-between gap-2 text-[12px]">
                <span class="truncate text-secondary">@if (c.code || c.name) { @if (c.code) { <span class="num">{{ c.code }}</span> · }{{ c.name || '' }} } @else { {{ 'ledger.groups.noCostCenter' | translate }} }</span>
                <span class="num shrink-0">{{ money(c.amount) }}</span>
              </div>
            }
          </div>
        }
        @if (!s.costs?.length && !s.costsByCostCenter.length) {
          <p class="text-[12px] text-secondary">{{ 'missions.summary.noCosts' | translate }}</p>
        }

        <div class="grid gap-1">
          <div class="text-[12px] font-semibold text-secondary">{{ 'missions.summary.timeline' | translate }}</div>
          <ol class="m-0 grid list-none gap-1 p-0">
            @for (d of s.documents ?? []; track d.type + d.id) {
              <li class="flex items-center gap-2 text-[13px]">
                <app-icon [name]="icon(d.type)" [size]="16" class="shrink-0 text-secondary" />
                <span class="num w-20 shrink-0 text-[12px] text-secondary">{{ date(d.date) }}</span>
                <span class="min-w-0 flex-1 truncate">
                  @if (link(d.type, d.id, s.dealId); as r) {
                    <a class="font-medium text-black underline" [routerLink]="r.path" [queryParams]="r.query">{{ ('missions.summary.doc.' + d.type) | translate }} {{ d.number || '' }}</a>
                  } @else {
                    {{ ('missions.summary.doc.' + d.type) | translate }} {{ d.number || '' }}
                  }
                  @if (d.status) { <span class="text-[12px] text-secondary"> · {{ d.status }}</span> }
                </span>
                @if (d.amount !== null && d.amount !== undefined) { <span class="num shrink-0 text-[12px]">{{ money(d.amount) }}</span> }
              </li>
            } @empty {
              <li class="text-[12px] text-secondary">{{ 'missions.summary.noDocuments' | translate }}</li>
            }
          </ol>
        </div>
      } @else if (failed()) {
        <p class="text-[12px] text-secondary">{{ 'missions.summary.unavailable' | translate }}</p>
      } @else {
        <p class="text-[12px] text-secondary">{{ 'missions.summary.loading' | translate }}</p>
      }
    </section>
  `,
})
export class MissionSummaryPanelComponent {
  private api = inject(MissionApi);

  missionId = input.required<string>();
  summary = signal<MissionFinancials | null>(null);
  failed = signal(false);

  constructor() {
    effect(() => {
      const id = this.missionId();
      untracked(() => this.load(id));
    });
  }

  reload(): void { this.load(this.missionId()); }

  private load(id: string): void {
    this.summary.set(null);
    this.failed.set(false);
    if (!id) return;
    this.api.summary(id).subscribe({
      next: s => { if (this.missionId() === id) this.summary.set(s); },
      error: () => { if (this.missionId() === id) this.failed.set(true); },
    });
  }

  icon(t: MissionDocumentType): string { return DOC_ICONS[t] ?? 'description'; }
  link(t: MissionDocumentType, id: string, dealId?: string | null) { return missionDocumentLink(t, id, dealId); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(v: string | null | undefined): string { return shortDate(v); }
}
