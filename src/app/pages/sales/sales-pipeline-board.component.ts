import { Component, computed, inject } from '@angular/core';
import { DragDropModule, CdkDragDrop, transferArrayItem } from '@angular/cdk/drag-drop';
import { DealsService } from '../../services/domains/deals.service';
import { PartnersService } from '../../services/domains/partners.service';
import { CrmStateService, Deal, DealStage } from '../../services/crm-state.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { AvatarComponent } from '../../kit/avatar.component';

interface StageMeta {
  stage: DealStage;
  label: string;
  probability: number;
  dot: string;
}

const PIPELINE_STAGES: StageMeta[] = [
  { stage: 'New',                 label: 'nx.e.dealStage.New',               probability: 0.10, dot: 'bg-faint' },
  { stage: 'Confirmed',           label: 'nx.e.dealStage.Confirmed',         probability: 0.50, dot: 'bg-axis' },
  { stage: 'Awaiting Invoicing',  label: 'nx.e.dealStage.AwaitingInvoicing', probability: 0.75, dot: 'bg-conf-mid' },
  { stage: 'Invoiced',            label: 'nx.e.dealStage.Invoiced',          probability: 0.90, dot: 'bg-bar-dark' },
  { stage: 'Closed Won',          label: 'nx.e.dealStage.ClosedWon',         probability: 1.00, dot: 'bg-primary' },
  { stage: 'Closed Lost',         label: 'nx.e.dealStage.ClosedLost',        probability: 0.00, dot: 'bg-danger' },
];

/** Kanban of the deal pipeline: six fixed stages, drag a card to change its stage. Logic carried over from bento-crm. */
@Component({
  selector: 'app-sales-pipeline-board',
  imports: [DragDropModule, TranslatePipe, AvatarComponent],
  template: `
    <div class="grid min-h-[600px] grid-cols-1 gap-2 min-[768px]:grid-cols-3 min-[1280px]:grid-cols-6" cdkDropListGroup>
      @for (col of columns(); track col.meta.stage) {
        <section class="card flex flex-col p-3">
          <header class="mb-3 px-1">
            <div class="mb-1 flex items-center gap-2">
              <span [class]="col.meta.dot" class="size-2.5 flex-none rounded-full"></span>
              <h3 class="truncate text-[12px] font-semibold">{{ col.meta.label | translate }}</h3>
              <span class="chip chip-neutral num ms-auto flex-none">{{ col.deals.length }}</span>
            </div>
            <div class="num text-[14px] font-semibold">{{ formatCurrency(col.totalValue) }}</div>
          </header>

          <div cdkDropList [cdkDropListData]="col.deals" (cdkDropListDropped)="onDrop($event, col.meta)" class="min-h-[100px] flex-1 space-y-2 rounded-[12px]">
            @for (deal of col.deals; track deal.id) {
              <article cdkDrag [cdkDragData]="deal" class="tile-white cursor-grab space-y-2 p-3 active:cursor-grabbing">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-2">
                    <app-avatar [name]="getPartnerName(deal.partnerId)" [size]="28" />
                    <span class="truncate text-[13px] font-semibold">{{ getPartnerName(deal.partnerId) }}</span>
                  </div>
                  <span class="mt-1 size-2.5 flex-none rounded-full" [class]="stalenessColor(deal)" [title]="stalenessLabel(deal)"></span>
                </div>
                <h4 class="line-clamp-2 text-[12px] font-medium text-secondary">{{ deal.title }}</h4>
                <div class="flex items-center justify-between border-t border-line pt-2">
                  <span class="num text-[13px] font-semibold">{{ formatCurrency(deal.amount) }}</span>
                  <span [title]="deal.salesPerson || ('nx.p.unassigned' | translate)"><app-avatar [name]="deal.salesPerson || ''" [text]="deal.salesPerson ? '' : '?'" [size]="24" /></span>
                </div>
              </article>
            } @empty {
              <p class="py-8 text-center text-[12px] text-secondary">{{ 'nx.tsl.board.empty' | translate }}</p>
            }
          </div>

          <footer class="mt-3 border-t border-line px-1 pt-3">
            <span class="block text-[11px] text-secondary">{{ 'nx.tsl.board.forecast' | translate }}</span>
            <span class="num text-[13px] font-semibold">{{ formatCurrency(col.weightedForecast) }}</span>
          </footer>
        </section>
      }
    </div>
  `
})
export class SalesPipelineBoardComponent {
  private dealsService = inject(DealsService);
  private partnersService = inject(PartnersService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  stages = PIPELINE_STAGES;

  canWriteDeal(): boolean { return this.state.hasAuthority('DEALS_WRITE'); }

  columns = computed(() => {
    const deals = this.dealsService.allDeals();
    return this.stages.map(meta => {
      const colDeals = deals.filter(d => d.stage === meta.stage);
      const totalValue = colDeals.reduce((sum, d) => sum + d.amount, 0);
      const weightedForecast = totalValue * meta.probability;
      return { meta, deals: colDeals, totalValue, weightedForecast };
    });
  });

  getPartnerName(id: string): string {
    return this.partnersService.allPartners().find(p => p.id === id)?.name || this.i18n.t('nx.tsl.unknown');
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(value);
  }

  /** Latest activity date across all logged interactions, falling back to order/creation date. */
  lastActivityDate(deal: Deal): Date {
    const dates: string[] = [
      ...(deal.activityLog?.calls.map(c => c.date) || []),
      ...(deal.activityLog?.emails.map(e => e.date) || []),
      ...(deal.activityLog?.meetings.map(m => m.date) || []),
      ...(deal.activityLog?.recordings.map(r => r.date) || []),
      ...(deal.activityLog?.notes.map(n => n.date) || []),
      deal.orderDate || deal.createdAt
    ].filter(Boolean) as string[];
    const timestamps = dates.map(d => new Date(d).getTime()).filter(t => !isNaN(t));
    return new Date(timestamps.length ? Math.max(...timestamps) : 0);
  }

  daysSinceLastActivity(deal: Deal): number {
    const ms = Date.now() - this.lastActivityDate(deal).getTime();
    return Math.floor(ms / (1000 * 60 * 60 * 24));
  }

  stalenessColor(deal: Deal): string {
    const days = this.daysSinceLastActivity(deal);
    if (days <= 3) return 'bg-faint';
    if (days <= 10) return 'bg-conf-mid';
    return 'bg-danger';
  }

  stalenessLabel(deal: Deal): string {
    const days = this.daysSinceLastActivity(deal);
    return this.i18n.t(days === 1 ? 'nx.tsl.board.staleOne' : 'nx.tsl.board.staleMany', { n: days });
  }

  onDrop(event: CdkDragDrop<Deal[]>, targetMeta: StageMeta) {
    if (!this.canWriteDeal()) return;
    if (event.previousContainer === event.container) return;

    const deal = event.item.data as Deal;
    const previousStage = deal.stage;

    transferArrayItem(
      event.previousContainer.data,
      event.container.data,
      event.previousIndex,
      event.currentIndex
    );

    this.dealsService.moveDealStage(deal.id, targetMeta.stage);
    this.toast.show(this.i18n.t('nx.tsl.board.moved', { title: deal.title, stage: this.i18n.t(targetMeta.label) }), {
      undo: () => this.dealsService.moveDealStage(deal.id, previousStage)
    });
  }
}
