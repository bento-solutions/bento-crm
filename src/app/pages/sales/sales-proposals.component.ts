import { TrashButtonComponent } from '../../shared/trash/trash-button.component';
import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PaginatorComponent } from '../../kit/paginator.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { SalesProposalSummaryComponent } from './sales-proposal-summary.component';
import type { SalesComponent } from '../sales.component';

/** Proposals (quotes) tab of /sales: one card per proposal with its status-dependent action. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-proposals',
  imports: [TrashButtonComponent, TranslatePipe, PaginatorComponent, IconComponent, EmptyStateComponent, SalesProposalSummaryComponent],
  template: `
    <div class="mb-2 flex justify-end"><app-trash-button type="proposals" (restored)="s.trashRestored('proposals')" /></div>
    <div class="grid grid-cols-1 gap-2 min-[768px]:grid-cols-2">
      @for (prop of s.paginatedProposals(); track prop.id) {
        <article class="card flex flex-col justify-between gap-4 px-5 py-4">
          <div class="grid gap-3">
            <div class="flex items-start justify-between gap-2">
              <span class="chip" [class]="s.proposalTone(prop.status)">{{ s.en('propStatus', prop.status) }}</span>
              <span class="num text-[12px] text-secondary">#{{ prop.id.slice(0, 8) }}</span>
            </div>
            <div>
              <h3 class="card-title">{{ prop.title }}</h3>
              <p class="card-desc">{{ 'nx.tsl.pr.prospect' | translate }}: {{ s.getPartnerName(prop.partnerId) }}</p>
              <p class="mt-1 text-[12px] text-secondary">{{ s.created(prop) }}</p>
            </div>
            <app-sales-proposal-summary [host]="s" [proposal]="prop" [card]="true" />
          </div>

          <div class="flex flex-wrap items-center gap-1 border-t border-line pt-3">
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.openProposalDrawer(prop)" [attr.aria-label]="'nx.tsl.viewDetails' | translate" [title]="'nx.tsl.viewDetails' | translate"><app-icon name="visibility" [size]="16" /></button>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.downloadProposalPdf(prop)" [attr.aria-label]="'nx.tsl.pr.pdf' | translate" [title]="'nx.tsl.pr.pdf' | translate"><app-icon name="picture_as_pdf" [size]="16" /></button>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.openEditProposalModal(prop)" [attr.aria-label]="'nx.tsl.pr.edit' | translate" [title]="'nx.tsl.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
            @if (s.canDeleteProposal()) {
              <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="s.openProposalDeleteModal(prop)" [attr.aria-label]="'nx.tsl.pr.delete' | translate" [title]="'nx.tsl.pr.delete' | translate"><app-icon name="delete" [size]="16" /></button>
            }
            <span class="flex-1"></span>
            @if (prop.status === 'Draft') {
              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.openAssignTaskModal('proposal', prop.id, prop.title)" [attr.aria-label]="'nx.tsl.task.title' | translate" [title]="'nx.tsl.task.title' | translate"><app-icon name="assignment" [size]="16" /></button>
              <button type="button" class="btn btn-black btn-sm" (click)="s.openSendProposalModal(prop)">{{ 'nx.tsl.pr.send' | translate }}</button>
            } @else if (prop.status === 'Sent') {
              <button type="button" class="btn btn-black btn-sm" (click)="s.openConfirmProposalModal(prop)"><app-icon name="task_alt" [size]="16" /> {{ 'nx.tsl.pr.confirmBc' | translate }}</button>
            } @else {
              <button type="button" class="btn btn-black btn-sm" (click)="s.openConvertProposalModal(prop)"><app-icon name="swap_horiz" [size]="16" /> {{ 'nx.tsl.pr.convert' | translate }}</button>
            }
          </div>
        </article>
      } @empty {
        <section class="card col-span-full"><app-empty-state icon="description" [title]="'nx.tsl.pr.none' | translate" [text]="'nx.tsl.pr.noneHint' | translate" /></section>
      }
    </div>
    @if (s.proposalsService.allProposals().length > 0) {
      <app-paginator [total]="s.proposalsService.allProposals().length" [size]="s.proposalsPageSize()" (sizeChange)="s.proposalsPageSize.set($event); s.proposalsPage.set(1)" [sizes]="[10, 20, 50]" [page]="s.proposalsPage() - 1" (pageChange)="s.proposalsPage.set($event + 1)" />
    }
  `,
})
export class SalesProposalsComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
}
