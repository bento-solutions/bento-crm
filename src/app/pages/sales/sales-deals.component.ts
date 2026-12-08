import { TrashButtonComponent } from '../../shared/trash/trash-button.component';
import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { KpiCardComponent } from '../../kit/kpi-card.component';
import { SegmentedComponent } from '../../kit/segmented.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { DataStatusBannerComponent } from '../../shared/data-status-banner.component';
import { SalesPipelineBoardComponent } from './sales-pipeline-board.component';
import type { SalesComponent } from '../sales.component';

/** Deals tab of /sales: the four figures, the table/board switch, the deal table with its bulk bar. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-deals',
  imports: [TrashButtonComponent, TranslatePipe, KpiCardComponent, SegmentedComponent, PaginatorComponent, IconComponent, EmptyStateComponent, DataStatusBannerComponent, SalesPipelineBoardComponent],
  template: `
    <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
      <app-kpi-card [value]="'' + s.openDealCount()" [label]="('nx.tsl.kpi.open' | translate) + ' · ' + ('nx.tsl.kpi.inPlay' | translate: { amount: s.money0(s.openDealValue()) })" />
      <app-kpi-card [value]="s.money0(s.wonValue())" [label]="('nx.tsl.kpi.won' | translate) + ' · ' + ((s.wonCount() === 1 ? 'nx.tsl.kpi.closedOne' : 'nx.tsl.kpi.closedMany') | translate: { n: s.wonCount() })" />
      <app-kpi-card [value]="s.money0(s.lostValue())" [label]="('nx.tsl.kpi.lost' | translate) + ' · ' + ((s.lostCount() === 1 ? 'nx.tsl.kpi.lostOne' : 'nx.tsl.kpi.lostMany') | translate: { n: s.lostCount() })" />
      <app-kpi-card [value]="s.money0(s.averageDeal())" [label]="('nx.tsl.kpi.average' | translate) + ' · ' + ('nx.tsl.kpi.acrossAll' | translate)" />
    </div>

    <div class="mt-2 flex flex-wrap items-center gap-2">
      <app-segmented class="w-[220px]" [options]="s.dealViews()" [value]="s.dealsView()" (valueChange)="s.dealsView.set($any($event))" />
      <span class="num ms-auto text-[12px] text-secondary">{{ (s.dealsService.allDeals().length === 1 ? 'nx.tsl.dealCountOne' : 'nx.tsl.dealCountMany') | translate: { n: s.dealsService.allDeals().length } }}</span>
      <app-trash-button type="deals" (restored)="s.trashRestored('deals')" />
    </div>

    @if (s.dealsView() === 'board') {
      <app-sales-pipeline-board class="mt-2 block" />
    } @else {
      <section class="card mt-2 px-3 pb-4 pt-4">
        @if (s.selectedDealIds().size > 0) {
          <div class="card-dark mx-2 mb-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
            <span class="num font-semibold">{{ 'nx.p.selected' | translate: { n: s.selectedDealIds().size } }}</span>
            <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.owner' | translate" (change)="s.bulkAssignDealOwner($event)">
              <option value="">{{ 'nx.p.bulk.owner' | translate }}</option>
              @for (u of s.state.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
            </select>
            <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.stage' | translate" (change)="s.bulkChangeDealStage($event)">
              <option value="">{{ 'nx.p.bulk.stage' | translate }}</option>
              @for (st of s.dealStageOptions; track st) { <option [value]="st">{{ s.en('dealStage', st) }}</option> }
            </select>
            <button type="button" class="btn btn-white btn-sm" (click)="s.bulkExportDeals()"><app-icon name="download" [size]="16" /> {{ 'nx.p.bulk.export' | translate }}</button>
            <button type="button" class="btn btn-sm bg-dark-2 text-white" (click)="s.clearDealSelection()">{{ 'nx.p.bulk.clear' | translate }}</button>
          </div>
        }

        @if (s.activeTabLoading()) {
          <app-data-status-banner [loading]="true" [variant]="'rows'" [columns]="9" [rows]="8" />
        } @else {
          <div class="hscroll">
            <table class="ptable min-w-[1040px]">
              <thead><tr>
                <th class="w-8"><input type="checkbox" [checked]="s.allDealsSelected()" (change)="s.toggleSelectAllDeals($event)" [attr.aria-label]="'nx.p.selectAll' | translate" /></th>
                <th>{{ 'nx.tsl.col.title' | translate }}</th><th>{{ 'nx.tsl.col.client' | translate }}</th><th class="t-num">{{ 'nx.col.amount' | translate }}</th><th>{{ 'nx.col.stage' | translate }}</th>
                <th>{{ 'nx.tsl.col.delivery' | translate }}</th><th>{{ 'nx.tsl.col.orderStatus' | translate }}</th><th>{{ 'nx.tsl.col.createdBy' | translate }}</th><th class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (deal of s.paginatedDeals(); track deal.id) {
                  <tr>
                    <td><input type="checkbox" [checked]="s.isDealSelected(deal.id)" (change)="s.toggleDealSelect(deal.id, $event)" [attr.aria-label]="deal.title" /></td>
                    <td>
                      <button type="button" class="block max-w-[280px] truncate border-0 bg-transparent p-0 text-start font-medium" (click)="s.openDealDrawer(deal)" [title]="'nx.tsl.view' | translate: { name: deal.title }">{{ deal.title }}</button>
                      @if (deal.dealNumber) { <div class="num text-[11px] text-faint">{{ deal.dealNumber }}</div> }
                    </td>
                    <td class="t-muted">{{ s.getPartnerName(deal.partnerId) }}</td>
                    <td class="t-num">
                      <div class="num font-medium">{{ s.formatCurrency(deal.amount) }}</div>
                      @if (deal.discount) { <div class="num text-[11px] text-secondary">-{{ deal.discount }}%</div> }
                    </td>
                    <td><span class="chip" [class]="s.dealStageTone(deal.stage)">{{ s.en('dealStage', deal.stage) }}</span></td>
                    <td class="t-muted num">{{ deal.estimatedDeliveryDate || ('nx.p.na' | translate) }}</td>
                    <td><span class="chip chip-neutral">{{ deal.orderStatus ? s.en('orderStatus', deal.orderStatus) : ('nx.p.na' | translate) }}</span></td>
                    <td class="t-muted text-[12px]">{{ s.created(deal) }}</td>
                    <td class="t-num"><button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.openDealDrawer(deal)" [attr.aria-label]="'nx.tsl.viewDetails' | translate" [title]="'nx.tsl.viewDetails' | translate"><app-icon name="visibility" [size]="16" /></button></td>
                  </tr>
                } @empty {
                  <tr><td colspan="9"><app-empty-state icon="monetization_on" [title]="'nx.tsl.noDeals' | translate" [text]="'nx.tsl.noDealsHint' | translate" /></td></tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (s.dealsService.allDeals().length > 0) {
          <app-paginator [total]="s.dealsService.allDeals().length" [size]="s.dealsPageSize()" (sizeChange)="s.dealsPageSize.set($event); s.dealsPage.set(1)" [sizes]="[10, 20, 50]" [page]="s.dealsPage() - 1" (pageChange)="s.dealsPage.set($event + 1)" />
        }
        @if (s.activeTabError()) {
          <app-data-status-banner [error]="s.activeTabError()" [variant]="'none'" />
        }
      </section>
    }
  `,
})
export class SalesDealsComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
}
