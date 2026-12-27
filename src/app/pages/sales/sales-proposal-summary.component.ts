import { Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent } from '../../kit/icon.component';
import type { Proposal } from '../../services/crm-state.service';
import type { SalesComponent } from '../sales.component';
import { devisTotals } from '../../shared/devis-totals';

/** What a proposal card and the proposal drawer both show: lines and total, the sales-intelligence block, the confirmation proof. */
@Component({
  selector: 'app-sales-proposal-summary',
  imports: [TranslatePipe, IconComponent],
  host: { class: 'grid gap-3' },
  template: `
    @let prop = proposal();
    <div class="tile grid gap-1.5 p-3 text-[12px]">
      <span class="field-label mb-0">{{ 'nx.tsl.pr.lines' | translate }}</span>
      @for (line of prop.lines; track $index) {
        <div class="flex justify-between gap-3 text-secondary"><span class="min-w-0 truncate"><span class="num">{{ line.qty }}</span>x {{ line.product }}</span><span class="num flex-none">{{ s.formatCurrency(line.total) }}</span></div>
      }
      <div class="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><span class="flex flex-wrap items-center gap-1.5">{{ (card() ? 'nx.tsl.pr.total' : 'nx.tsl.totalAmount') | translate }} @if (prop.withVat === false) { <span class="chip chip-white">{{ 'nx.tsl.pr.noVat' | translate }}</span> }</span><span class="num">{{ s.formatCurrency(totalTtc()) }}</span></div>
    </div>

    <div>
      <span class="field-label">{{ 'nx.tsl.pr.intel' | translate }}</span>
      <dl class="tile-white grid grid-cols-2 gap-3 p-3 text-[12px]">
        <div><dt class="text-[11px] text-secondary">{{ 'nx.tsl.pr.opportunity' | translate }}</dt><dd class="num font-semibold">{{ s.formatCurrency(prop.opportunityValue || 0) }}</dd></div>
        <div><dt class="text-[11px] text-secondary">{{ 'nx.tsl.pr.probability' | translate }}</dt>
          <dd class="mt-0.5 flex items-center gap-1.5"><span class="block h-1.5 w-[60px] overflow-hidden rounded-full bg-tile"><span class="block h-full rounded-full bg-primary" [style.width.%]="prop.closingProbability || 0"></span></span><span class="num font-semibold">{{ prop.closingProbability || 0 }}%</span></dd></div>
        <div><dt class="text-[11px] text-secondary">{{ 'nx.tsl.pr.expectedClose' | translate }}</dt><dd class="num font-semibold">{{ prop.expectedClosingDate || ('nx.tsl.pr.tbd' | translate) }}</dd></div>
        <div><dt class="text-[11px] text-secondary">{{ (card() ? 'nx.tsl.pr.salesStage' : 'nx.col.stage') | translate }}</dt><dd class="mt-0.5"><span class="chip" [class]="s.salesStageTone(prop.stage)">{{ s.en('salesStage', prop.stage || 'New Lead') }}</span></dd></div>
        @if (card() || (prop.competitors && prop.competitors.length > 0)) {
          <div class="col-span-2"><dt class="text-[11px] text-secondary">{{ 'nx.tsl.pr.competitors' | translate }}</dt>
            <dd class="mt-1 flex flex-wrap gap-1">
              @for (comp of prop.competitors || []; track comp) { <span class="chip chip-neutral">{{ comp }}</span> } @empty { <span class="text-secondary">{{ 'nx.tsl.pr.noCompetitors' | translate }}</span> }
            </dd></div>
        }
      </dl>
    </div>

    @if (prop.status === 'Confirmed' && prop.confirmationMethod) {
      <div>
        <span class="field-label">{{ 'nx.tsl.pr.proof' | translate }}</span>
        <div class="tile grid gap-2 p-3 text-[12px]">
          <div class="flex items-center gap-1.5 font-semibold">
            <app-icon [name]="prop.confirmationMethod === 'Email' ? 'mail' : prop.confirmationMethod === 'WhatsApp' ? 'chat' : 'call'" [size]="16" />
            <span>{{ (prop.confirmationMethod === 'Email' ? 'nx.tsl.pr.proofEmail' : prop.confirmationMethod === 'WhatsApp' ? 'nx.tsl.pr.proofWhatsapp' : 'nx.tsl.pr.proofCall') | translate }}</span>
            @if (prop.confirmedAt) { <span class="num ms-auto font-normal text-secondary">{{ s.confirmedOn(prop.confirmedAt) }}</span> }
          </div>
          @if (prop.confirmationAttachmentName) {
            <div class="flex items-center gap-1.5 rounded-[9px] bg-white p-2">
              <app-icon name="attach_file" [size]="14" /><span class="min-w-0 flex-1 truncate">{{ prop.confirmationAttachmentName }}</span>
              @if (prop.confirmationAttachmentData) { <a class="flex-none font-semibold underline" [href]="prop.confirmationAttachmentData" [download]="prop.confirmationAttachmentName">{{ 'nx.tsl.download' | translate }}</a> }
            </div>
          }
          @if (prop.confirmationNote) { <p class="rounded-[9px] bg-white p-2 italic text-secondary">"{{ prop.confirmationNote }}"</p> }
        </div>
      </div>
    }
  `,
})
export class SalesProposalSummaryComponent {
  host = input.required<SalesComponent>();
  proposal = input.required<Proposal>();
  /** Card layout: "Total proposal amount", "Sales stage", and the competitors row even when empty. */
  card = input(false);
  /** Total TTC (the amount before tax when the devis is without VAT), the figure the devis PDF ends on; the lines above it are pre-VAT, as on the PDF. */
  totalTtc = computed(() => devisTotals(this.proposal().lines, Number(this.proposal().opportunityValue) || 0, this.proposal().withVat !== false).ttc);
  get s(): SalesComponent { return this.host(); }
}
