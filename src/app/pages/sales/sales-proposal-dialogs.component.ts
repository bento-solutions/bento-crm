import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DrawerComponent } from '../../kit/drawer.component';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { AttachmentsComponent } from '../../shared/attachments.component';
import { AdvancesPanelComponent } from '../advances/advances-panel.component';
import { SalesProposalSummaryComponent } from './sales-proposal-summary.component';
import type { SalesComponent } from '../sales.component';

/** Proposal drawer and the proposal dialogs of /sales: create/edit, send, confirm, convert to customer and deal, delete. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-proposal-dialogs',
  imports: [FormsModule, TranslatePipe, DrawerComponent, DialogComponent, IconComponent, ToggleComponent, AttachmentsComponent, AdvancesPanelComponent, SalesProposalSummaryComponent],
  template: `
    <!-- Proposal details -->
    <app-drawer [open]="!!s.selectedProposal()" [title]="s.selectedProposal()?.title || ''" [closeLabel]="'nx.common.close' | translate" (closed)="s.closeProposalDrawer()">
      @if (s.selectedProposal(); as prop) {
        <ng-container head><div class="flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-1"><h2 class="card-title truncate">{{ prop.title }}</h2><p class="card-desc truncate">{{ 'nx.tsl.pr.prospect' | translate }}: {{ s.getPartnerName(prop.partnerId) }} · <span class="num">#{{ prop.id.slice(0, 8) }}</span></p></div>
          <span class="chip" [class]="s.proposalTone(prop.status)">{{ s.en('propStatus', prop.status) }}</span>
        </div></ng-container>
      }
      @if (s.selectedProposal(); as prop) {
        <div class="grid gap-3">
          <section class="card-white p-4"><app-sales-proposal-summary [host]="s" [proposal]="prop" /></section>
          @if (prop.status !== 'Draft') {
            <app-advances-panel [partnerId]="prop.partnerId" [proposalId]="prop.id" [baseAmount]="prop.amount || 0" [sourceLabel]="prop.title" />
          }
          <section class="card-white p-4"><app-attachments ownerEntityType="PROPOSAL" [ownerEntityId]="prop.id" [canWrite]="s.canWriteProposal()" /></section>
          <p class="text-[12px] text-secondary">{{ s.created(prop) }}</p>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="num text-[12px] text-secondary">{{ 'nx.tsl.pr.lineCount' | translate: { n: prop.lines.length } }}</span>
            <div class="flex flex-wrap gap-1">
              <button type="button" class="btn btn-white btn-sm" (click)="s.openEditProposalModal(prop); s.closeProposalDrawer()"><app-icon name="edit" [size]="16" /> {{ 'nx.tsl.edit' | translate }}</button>
              @if (s.canDeleteProposal()) {
                <button type="button" class="btn btn-white btn-sm text-danger" (click)="s.openProposalDeleteModal(prop)"><app-icon name="delete" [size]="16" /> {{ 'nx.common.delete' | translate }}</button>
              }
              @if (prop.status === 'Draft') {
                <button type="button" class="btn btn-black btn-sm" (click)="s.openSendProposalModal(prop); s.closeProposalDrawer()">{{ 'nx.tsl.pr.send' | translate }}</button>
              } @else if (prop.status === 'Sent') {
                <button type="button" class="btn btn-black btn-sm" (click)="s.openConfirmProposalModal(prop); s.closeProposalDrawer()"><app-icon name="task_alt" [size]="16" /> {{ 'nx.common.confirm' | translate }}</button>
              } @else {
                <button type="button" class="btn btn-black btn-sm" (click)="s.openConvertProposalModal(prop); s.closeProposalDrawer()"><app-icon name="swap_horiz" [size]="16" /> {{ 'nx.tsl.pr.convertShort' | translate }}</button>
              }
              <button type="button" class="btn btn-white btn-sm" (click)="s.closeProposalDrawer()">{{ 'nx.common.close' | translate }}</button>
            </div>
          </div>
        </div>
      }
    </app-drawer>

    <!-- Create / edit proposal -->
    <app-dialog [open]="s.proposalModalOpen()" [title]="(s.editingProposalId() ? 'nx.tsl.pr.editTitle' : 'nx.tsl.pr.createTitle') | translate" [width]="760" [closeLabel]="'nx.common.close' | translate" (closed)="s.proposalModalOpen.set(false)">
      @if (s.proposalModalOpen()) {
        <form class="card grid max-h-[72dvh] gap-3 overflow-y-auto p-4" (ngSubmit)="s.saveProposal()">
          <label><span class="field-label">{{ 'nx.tsl.pf.partner' | translate }}</span>
            <select class="field" name="ppartner" [(ngModel)]="s.newProposal.partnerId">@for (partner of s.salesEligiblePartners(); track partner.id) { <option [value]="partner.id">{{ partner.name }} ({{ s.en('type', partner.type) }})</option> }</select></label>
          <label><span class="field-label">{{ 'nx.tsl.pf.title' | translate }}</span><input class="field" name="ptitle" [(ngModel)]="s.newProposal.title" [placeholder]="'nx.tsl.pf.titlePh' | translate" /></label>
          <label><span class="field-label">{{ 'nx.tsl.pf.introduction' | translate }}</span><textarea class="field" rows="2" name="pintro" [(ngModel)]="s.newProposal.introduction" [placeholder]="'nx.tsl.pf.introductionPh' | translate"></textarea></label>
          <label><span class="field-label">{{ 'nx.tsl.pf.template' | translate }}</span>
            <select class="field" name="ptemplate" [(ngModel)]="s.selectedTemplateId" (change)="s.applyTemplate()"><option value="">{{ 'nx.tsl.pf.noTemplate' | translate }}</option>@for (temp of s.proposalTemplates(); track temp.id) { <option [value]="temp.id">{{ temp.name }}</option> }</select></label>

          <fieldset class="grid gap-3 border-t border-line pt-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">{{ 'nx.tsl.pr.intel' | translate }}</legend>
            <label><span class="field-label">{{ 'nx.tsl.pr.opportunity' | translate }} (MAD)</span><input class="field num" type="number" name="popp" [(ngModel)]="s.newProposal.opportunityValue" placeholder="0" /></label>
            <label><span class="field-label">{{ 'nx.tsl.pf.probability' | translate }} (%)</span><input class="field num" type="number" min="0" max="100" name="pprob" [(ngModel)]="s.newProposal.closingProbability" placeholder="50" /></label>
            <label><span class="field-label">{{ 'nx.tsl.pf.closingDate' | translate }}</span><input class="field" type="date" name="pclose" [(ngModel)]="s.newProposal.expectedClosingDate" /></label>
            <label><span class="field-label">{{ 'nx.tsl.pr.salesStage' | translate }}</span>
              <select class="field" name="pstage" [(ngModel)]="s.newProposal.stage">@for (st of salesStages; track st) { <option [value]="st">{{ s.en('salesStage', st) }}</option> }</select></label>
            <label class="col-span-full"><span class="field-label">{{ 'nx.tsl.pf.competitors' | translate }}</span><input class="field" name="pcomp" [(ngModel)]="s.newProposal.competitors" [placeholder]="'nx.tsl.pf.competitorsPh' | translate" /></label>
          </fieldset>

          <fieldset class="grid gap-2 border-t border-line pt-3"><legend class="field-label font-semibold text-black">{{ 'nx.tsl.lineItems' | translate }}</legend>
            @for (line of s.newProposal.lines; track $index) {
              <div class="grid grid-cols-12 items-start gap-2">
                <input class="field col-span-4" [name]="'plp' + $index" [(ngModel)]="line.product" [placeholder]="'nx.tsl.pf.product' | translate" [attr.aria-label]="'nx.tsl.pf.product' | translate" />
                <textarea class="field col-span-4" rows="1" [name]="'pld' + $index" [(ngModel)]="line.description" [placeholder]="'nx.tsl.pf.pointsPh' | translate" [attr.aria-label]="'nx.col.description' | translate"></textarea>
                <input class="field num col-span-1 px-2 text-center" type="number" [name]="'plq' + $index" [(ngModel)]="line.qty" (change)="s.recalcLine(line)" [attr.aria-label]="'nx.tsl.qty' | translate" />
                <input class="field num col-span-2 text-end" type="number" [name]="'plu' + $index" [(ngModel)]="line.unitPrice" (change)="s.recalcLine(line)" [attr.aria-label]="'nx.tsl.unitPrice' | translate" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.removeLine($index)" [attr.aria-label]="'nx.tsl.removeLine' | translate" [title]="'nx.tsl.removeLine' | translate"><app-icon name="delete" [size]="16" /></button>
              </div>
            }
            <div><button type="button" class="btn btn-white btn-sm" (click)="s.addLineItem()"><app-icon name="add_circle" [size]="16" /> {{ 'nx.tsl.addLine' | translate }}</button></div>
          </fieldset>

          <div class="flex items-center justify-between gap-3 border-t border-line pt-3">
            <div class="min-w-0"><p class="text-[13px] font-medium">{{ 'nx.tsl.pf.withVat' | translate }}</p><p class="text-[12px] text-secondary">{{ (s.newProposal.withVat ? 'nx.tsl.pf.withVatOn' : 'nx.tsl.pf.withVatOff') | translate }}</p></div>
            <app-toggle [(checked)]="s.newProposal.withVat" [label]="'nx.tsl.pf.withVat' | translate" />
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p class="text-[13px] text-secondary">{{ 'nx.tsl.totalAmount' | translate }}: <strong class="num text-black">{{ s.formatCurrency(s.getNewProposalTotalTtc()) }}</strong></p>
            <div class="flex flex-wrap gap-1">
              <button type="button" class="btn btn-white" (click)="s.proposalModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
              <button type="button" class="btn btn-white" (click)="s.saveProposal(true)"><app-icon name="assignment" [size]="18" /> {{ (s.editingProposalId() ? 'nx.tsl.saveAssign' : 'nx.tsl.task.submit') | translate }}</button>
              <button type="submit" class="btn btn-black">{{ (s.editingProposalId() ? 'nx.tsl.pf.saveChanges' : 'nx.tsl.pr.createTitle') | translate }}</button>
            </div>
          </div>
        </form>
      }
    </app-dialog>

    <!-- Send proposal -->
    <app-dialog [open]="!!s.sendingProposalId()" [title]="'nx.tsl.ps.title' | translate" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="s.sendingProposalId.set(null)">
      @if (s.sendingProposalId()) {
        <div class="card grid max-h-[72dvh] gap-3 overflow-y-auto p-4">
          <div class="tile p-3"><span class="field-label">{{ 'nx.tsl.ps.target' | translate }}</span><span class="text-[14px] font-semibold">{{ s.currentProposalPartnerName() }}</span></div>

          <div role="group" [attr.aria-label]="'nx.tsl.ps.channels' | translate">
            <span class="field-label">{{ 'nx.tsl.ps.channels' | translate }}</span>
            <div class="grid grid-cols-2 gap-2">
              @for (ch of channels; track ch.value) {
                <button type="button" class="flex flex-col items-center justify-center gap-2 rounded-[12px] border-0 p-4 text-[13px] font-semibold" [class]="s.isChannelSelected(ch.value) ? 'bg-black text-white' : 'bg-tile text-secondary'" (click)="s.toggleChannel(ch.value)" [attr.aria-pressed]="s.isChannelSelected(ch.value)">
                  <app-icon [name]="ch.icon" [size]="24" /><span>{{ ch.label | translate }}</span>
                  @if (s.isChannelSelected(ch.value)) { <span class="chip chip-white">{{ 'nx.tsl.ps.selected' | translate }}</span> }
                </button>
              }
            </div>
          </div>

          @if (s.proposalOrgContacts().length > 0) {
            <label><span class="field-label">{{ 'sales.addOtherContacts' | translate }}</span>
              <select class="field" (change)="s.addContactToRecipients($event)"><option value="">{{ 'nx.tsl.ps.selectContact' | translate }}</option>@for (contact of s.proposalOrgContacts(); track contact.id) { <option [value]="contact.id">{{ contact.fullName }} · {{ contact.jobTitle }}</option> }</select></label>
          }

          <div class="grid gap-2">
            <span class="field-label mb-0">{{ 'nx.tsl.ps.recipients' | translate }}</span>
            @for (recipient of s.recipients(); track $index) {
              <div class="tile grid gap-2 p-3">
                <div class="flex items-center justify-between"><span class="max-w-[220px] truncate text-[12px] font-semibold">{{ recipient.name || ('nx.tsl.ps.newContact' | translate) }}</span>
                  @if ($index > 0) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.removeRecipient($index)" [attr.aria-label]="'nx.tsl.ps.remove' | translate" [title]="'nx.tsl.ps.remove' | translate"><app-icon name="close" [size]="16" /></button> }</div>
                @if (s.isChannelSelected('email')) {
                  <div class="flex items-center gap-2"><app-icon name="mail" [size]="16" class="flex-none text-faint" /><input class="field" type="email" [value]="recipient.email || ''" (input)="s.updateRecipientEmail($index, $event)" [placeholder]="'nx.tsl.ps.emailPh' | translate" [attr.aria-label]="'nx.tsl.ps.emailPh' | translate" /></div>
                }
                @if (s.isChannelSelected('whatsapp')) {
                  <div class="flex items-center gap-2"><app-icon name="chat" [size]="16" class="flex-none text-faint" /><input class="field" type="tel" [value]="recipient.phone || ''" (input)="s.updateRecipientPhone($index, $event)" [placeholder]="'nx.tsl.ps.phonePh' | translate" [attr.aria-label]="'nx.tsl.ps.phonePh' | translate" /></div>
                }
              </div>
            } @empty { <p class="tile py-4 text-center text-[12px] text-secondary">{{ 'nx.tsl.ps.noRecipients' | translate }}</p> }
            <div><button type="button" class="btn btn-white btn-sm" (click)="s.addManualRecipient()"><app-icon name="add_circle" [size]="16" /> {{ 'nx.tsl.ps.add' | translate }}</button></div>
          </div>

          <div class="flex justify-end gap-1 border-t border-line pt-3">
            <button type="button" class="btn btn-white" (click)="s.sendingProposalId.set(null)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="s.selectedChannels().size === 0 || s.recipients().length === 0" (click)="s.submitSendProposal()"><app-icon name="send" [size]="18" /> {{ 'nx.tsl.ps.title' | translate }}</button>
          </div>
        </div>
      }
    </app-dialog>

    <!-- Confirm proposal -->
    <app-dialog [open]="s.showConfirmProposalModal()" [title]="'nx.tsl.pc.title' | translate: { id: (s.proposalToConfirm()?.id ?? '').slice(0, 8) }" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="s.showConfirmProposalModal.set(false)">
      @if (s.showConfirmProposalModal()) {
        <div class="card grid gap-3 p-4">
          <div role="group" [attr.aria-label]="'nx.tsl.pc.channel' | translate">
            <span class="field-label">{{ 'nx.tsl.pc.channel' | translate }}</span>
            <div class="grid grid-cols-3 gap-2">
              @for (m of methods; track m.value) {
                <button type="button" class="flex flex-col items-center justify-center gap-1 rounded-[12px] border-0 px-3 py-2 text-[12px] font-semibold" [class]="s.confirmMethod() === m.value ? 'bg-black text-white' : 'bg-tile text-secondary'" (click)="s.confirmMethod.set(m.value)" [attr.aria-pressed]="s.confirmMethod() === m.value">
                  <app-icon [name]="m.icon" [size]="20" /><span>{{ m.label | translate }}</span>
                </button>
              }
            </div>
          </div>

          @if (s.confirmMethod() === 'Email' || s.confirmMethod() === 'WhatsApp') {
            <label class="block"><span class="field-label">{{ 'nx.tsl.pc.attach' | translate: { channel: s.confirmMethod() } }}</span>
              <span class="tile relative flex flex-col items-center justify-center p-4 text-center">
                <input type="file" class="absolute inset-0 size-full cursor-pointer opacity-0" accept="image/*,application/pdf" (change)="s.onConfirmFileSelected($event)" />
                <app-icon name="cloud_upload" [size]="28" class="mb-1 text-faint" />
                <span class="text-[12px] font-semibold text-secondary">{{ 'nx.tsl.pc.drop' | translate }}</span>
                <span class="mt-0.5 text-[11px] text-secondary">{{ 'nx.tsl.pc.formats' | translate }}</span>
              </span>
            </label>
            @if (s.confirmAttachmentName()) {
              <div class="tile flex items-center gap-2 p-2.5 text-[12px]">
                <app-icon name="task_alt" [size]="16" /><span class="min-w-0 flex-1 truncate font-semibold">{{ s.confirmAttachmentName() }}</span>
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.confirmAttachmentName.set(''); s.confirmAttachment.set(null)" [attr.aria-label]="'nx.tsl.pc.removeFile' | translate"><app-icon name="close" [size]="16" /></button>
              </div>
            }
            <label><span class="field-label">{{ 'nx.col.note' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="confirmNote" [ngModel]="s.confirmNote()" (ngModelChange)="s.confirmNote.set($event)" [placeholder]="'nx.tsl.pc.notePh' | translate"></textarea></label>
          } @else {
            <label><span class="field-label">{{ 'nx.tsl.pc.callNotes' | translate }}</span><textarea class="field h-auto py-2.5" rows="4" name="confirmNote" [ngModel]="s.confirmNote()" (ngModelChange)="s.confirmNote.set($event)" [placeholder]="'nx.tsl.pc.callNotesPh' | translate"></textarea></label>
          }

          <div class="flex justify-end gap-1 border-t border-line pt-3">
            <button type="button" class="btn btn-white" (click)="s.showConfirmProposalModal.set(false)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="(s.confirmMethod() !== 'Call' && !s.confirmAttachmentName()) || (s.confirmMethod() === 'Call' && !s.confirmNote().trim())" (click)="s.submitConfirmProposal()"><app-icon name="task_alt" [size]="18" /> {{ 'nx.tsl.pc.submit' | translate }}</button>
          </div>
        </div>
      }
    </app-dialog>

    <!-- Convert the prospect to a customer and the proposal to a deal -->
    <app-dialog [open]="s.showConvertProposalModal()" [title]="'nx.tsl.cv.title' | translate" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="s.showConvertProposalModal.set(false)">
      @if (s.showConvertProposalModal()) {
        <form class="card grid max-h-[72dvh] gap-3 overflow-y-auto p-4" (ngSubmit)="s.submitConvertProposal()">
          <label><span class="field-label">{{ 'nx.tsl.cv.name' | translate }}</span><input class="field" name="name" [(ngModel)]="s.newPartner.name" [placeholder]="'nx.tsl.cv.namePh' | translate" required /></label>
          <label><span class="field-label">{{ 'nx.col.email' | translate }}</span><input class="field" type="email" name="email" [(ngModel)]="s.newPartner.email" placeholder="contact@domain.ma" /></label>
          <label><span class="field-label">{{ 'nx.p.phone' | translate }}</span><input class="field num" name="phone" [(ngModel)]="s.newPartner.phone" placeholder="+212-522-XXXXXX" /></label>
          <label><span class="field-label">{{ 'nx.col.city' | translate }}</span>
            <select class="field" name="city" [(ngModel)]="s.newPartner.city">@for (c of cities; track c) { <option [value]="c">{{ c }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.tsl.cv.ice' | translate }}</span><input class="field num" name="ICE" [(ngModel)]="s.newPartner.ICE" maxlength="15" placeholder="123456789012345" required /></label>
          <label><span class="field-label">{{ 'sales.identifiantFiscal' | translate }}</span><input class="field num" name="IF" [(ngModel)]="s.newPartner.IF" placeholder="123456" required /></label>
          <label><span class="field-label">{{ 'nx.tsl.cv.rc' | translate }}</span><input class="field num" name="RC" [(ngModel)]="s.newPartner.RC" placeholder="123456" required /></label>
          <label><span class="field-label">{{ 'nx.tsl.cv.comments' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="comments" [(ngModel)]="s.newPartner.comments" [placeholder]="'nx.tsl.cv.commentsPh' | translate"></textarea></label>
          <div class="flex justify-end gap-1 border-t border-line pt-3">
            <button type="button" class="btn btn-white" (click)="s.showConvertProposalModal.set(false)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="submit" class="btn btn-black">{{ 'nx.tsl.cv.submit' | translate }}</button>
          </div>
        </form>
      }
    </app-dialog>

    <!-- Delete proposal -->
    <app-dialog [open]="s.proposalDeleteModalOpen() && !!s.proposalToDelete()" [title]="'nx.tsl.pr.delete' | translate" [width]="420" [closeLabel]="'nx.common.close' | translate" (closed)="s.cancelProposalDelete()">
      @if (s.proposalToDelete(); as doomed) {
        <div class="card grid gap-3 p-4">
          <p class="text-[13px] text-secondary">{{ 'nx.tsl.pr.deleteAsk' | translate }}</p>
          <div class="tile px-4 py-3"><p class="text-[14px] font-semibold">{{ doomed.title }}</p>@if (doomed.id) { <p class="num mt-0.5 text-[11px] text-secondary">#{{ doomed.id.slice(0, 8) }}</p> }</div>
          <div class="flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="s.cancelProposalDelete()">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" (click)="s.confirmProposalDelete()"><app-icon name="delete" [size]="18" /> {{ 'nx.common.delete' | translate }}</button>
          </div>
        </div>
      }
    </app-dialog>
  `,
})
export class SalesProposalDialogsComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }

  readonly salesStages = ['New Lead', 'Qualified', 'Meeting Scheduled', 'Proposal Sent', 'Negotiation', 'Won / Lost'];
  readonly cities = ['Casablanca', 'Rabat', 'Marrakech', 'Tangier', 'Fès'];
  readonly channels: { value: 'email' | 'whatsapp'; icon: string; label: string }[] = [{ value: 'email', icon: 'mail', label: 'nx.tsl.pc.m.email' }, { value: 'whatsapp', icon: 'chat', label: 'nx.tsl.pc.m.whatsapp' }];
  readonly methods: { value: 'Email' | 'WhatsApp' | 'Call'; icon: string; label: string }[] = [
    { value: 'Email', icon: 'mail', label: 'nx.tsl.pc.m.email' }, { value: 'WhatsApp', icon: 'chat', label: 'nx.tsl.pc.m.whatsapp' }, { value: 'Call', icon: 'call', label: 'nx.tsl.pc.m.call' },
  ];
}
