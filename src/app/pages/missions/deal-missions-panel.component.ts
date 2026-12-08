import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { MissionApi, MissionDetail, MissionStatus, MissionSummary } from '../../services/domains/mission.service';
import { formatMoney } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { IconComponent } from '../../kit/icon.component';

/**
 * The missions of a deal (GET /missions?dealId=), and "Create mission" when there is none
 * (POST /deals/{id}/mission: name, client and fee from the deal). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-deal-missions-panel',
  imports: [RouterLink, TranslatePipe, IconComponent],
  host: { class: 'contents' },
  template: `@if (canRead()) {
      <section class="card px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="card-title">{{ 'missions.dealPanel.title' | translate }}</h3>
          @if (loaded() && !missions().length && canWrite()) {
            <button type="button" class="btn btn-white btn-sm ms-auto" [disabled]="busy()" (click)="create()"><app-icon name="work" [size]="16" />{{ 'missions.dealPanel.create' | translate }}</button>
          }
        </div>
        <div class="mt-2 grid gap-1">
          @for (m of missions(); track m.id) {
            <a class="tile-white flex items-center justify-between gap-2 px-3 py-2"
               routerLink="/missions" [queryParams]="{ mission: m.id }">
              <span class="block min-w-0">
                <span class="block truncate text-[13px] font-medium">{{ m.name }}</span>
                <span class="num block text-[11px] text-secondary">{{ 'missions.deliveredOf' | translate: { done: m.delivered, total: m.deliverables } }}</span>
              </span>
              <span class="block shrink-0 text-end">
                @if (m.feeAmount !== null && m.feeAmount !== undefined) { <span class="num block text-[13px] font-semibold">{{ money(m.feeAmount) }}</span> }
                <span class="chip" [class]="statusBadge(m.status)">{{ ('missions.statusName.' + m.status) | translate }}</span>
              </span>
            </a>
          } @empty {
            @if (loaded()) { <p class="text-[12px] text-secondary">{{ 'missions.dealPanel.none' | translate }}</p> }
          }
        </div>
      </section>
    }`,
})
export class DealMissionsPanelComponent {
  private api = inject(MissionApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  dealId = input.required<string>();
  missions = signal<MissionSummary[]>([]);
  loaded = signal(false);
  busy = signal(false);

  constructor() {
    effect(() => {
      const id = this.dealId();
      untracked(() => this.load(id));
    });
  }

  canRead(): boolean { return this.state.hasAuthority('PARTNERS_READ'); }
  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }

  private load(dealId: string): void {
    this.missions.set([]);
    this.loaded.set(false);
    if (!dealId || !this.canRead()) return;
    this.api.list(null, null, dealId).subscribe({
      next: list => {
        if (this.dealId() !== dealId) return;
        // An older server ignores ?dealId=, so keep only this deal's.
        this.missions.set((list ?? []).filter(m => m.dealId === dealId));
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  create(): void {
    this.busy.set(true);
    this.api.createForDeal(this.dealId()).subscribe({
      next: r => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('missions.dealPanel.created'), { type: 'success' });
        const m = (r as MissionDetail)?.mission ?? (r as MissionSummary);
        // Show it at once, then reload the list from the server.
        if (m?.id) this.missions.set([{ ...m, dealId: this.dealId() }]);
        this.load(this.dealId());
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
      },
    });
  }

  /** The status chip's tone (same cases as bento-crm's badge). */
  statusBadge(s: MissionStatus): string {
    switch (s) {
      case 'IN_PROGRESS': return 'chip-axis';
      case 'DONE': return 'chip-pos';
      case 'CANCELLED': return 'chip-neutral';
      default: return 'chip-neutral text-conf-mid';
    }
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
}
