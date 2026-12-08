import { Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { DrawerComponent } from '../../kit/drawer.component';
import { DialogComponent } from '../../kit/dialog.component';
import { SegmentedComponent, SegOption } from '../../kit/segmented.component';
import { IconComponent } from '../../kit/icon.component';
import type { Deal } from '../../services/crm-state.service';
import type { SalesComponent, DealActivityType } from '../sales.component';

/** Deal drawer of /sales (summary, read-only sections, activity hub, footer actions) and the "log an activity" dialog. State and actions live in SalesComponent. */
@Component({
  selector: 'app-sales-deal-drawer',
  imports: [FormsModule, TranslatePipe, DrawerComponent, DialogComponent, SegmentedComponent, IconComponent],
  template: `
    <app-drawer [open]="!!s.selectedDeal()" [title]="s.selectedDeal()?.title || ''" [closeLabel]="'nx.common.close' | translate" (closed)="s.closeDealDrawer()">
      @if (s.selectedDeal(); as deal) {
        <ng-container head><div class="flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-1"><h2 class="card-title truncate">{{ deal.title }}</h2><p class="card-desc truncate">{{ 'nx.tsl.col.client' | translate }}: {{ s.getPartnerName(deal.partnerId) }}</p></div>
          <span class="chip chip-neutral">{{ s.en('dealStage', deal.stage) }}</span>
          <button type="button" class="btn btn-white btn-sm" (click)="openPage(deal)"><app-icon name="open_in_new" [size]="16" /> {{ 'nx.p.openPage' | translate }}</button>
        </div></ng-container>
      }
      @if (s.selectedDeal(); as deal) {
        <div class="grid gap-3">
          <section class="card-white grid gap-4 p-4 min-[640px]:grid-cols-3">
            <div><span class="field-label">{{ 'nx.tsl.dd.amount' | translate }}</span>
              <p class="num text-[20px] font-semibold">{{ s.formatCurrency(deal.amount) }}</p>
              @if (deal.discount) { <p class="text-[12px] text-secondary">{{ 'nx.tsl.dd.discount' | translate: { n: deal.discount } }}</p> }</div>
            <div><span class="field-label">{{ 'nx.tsl.dd.comments' | translate }}</span><p class="text-[12px] text-secondary">{{ deal.comments || ('nx.tsl.dd.noComments' | translate) }}</p></div>
            <div><span class="field-label">{{ 'nx.tsl.dd.proposal' | translate }}</span><p class="text-[12px] text-secondary">#{{ deal.proposalId || ('nx.p.na' | translate) }} - {{ s.getProposalTitle(deal.proposalId) }}</p></div>
          </section>

          <section class="card-white grid gap-4 p-4 text-[12px] min-[640px]:grid-cols-2">
            <div><h3 class="field-label border-b border-line pb-1.5 font-semibold text-black">1. {{ 'nx.tsl.dl.identification' | translate }}</h3>
              <dl class="grid grid-cols-2 gap-y-1.5">
                <dt class="text-secondary">{{ 'nx.tsl.dl.orderNumber' | translate }}</dt><dd class="num font-semibold">{{ deal.orderNumber || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dl.dealNumber' | translate }}</dt><dd class="num font-semibold">{{ deal.dealNumber || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dl.orderDate' | translate }}</dt><dd class="num">{{ deal.orderDate || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.reqDelivery' | translate }}</dt><dd class="num">{{ deal.requestedDeliveryDate || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.col.orderStatus' | translate }}</dt><dd><span class="chip chip-neutral">{{ deal.orderStatus ? s.en('orderStatus', deal.orderStatus) : na() }}</span></dd>
              </dl></div>
            <div><h3 class="field-label border-b border-line pb-1.5 font-semibold text-black">2. {{ 'nx.tsl.dl.customer' | translate }}</h3>
              <dl class="grid grid-cols-3 gap-y-1.5">
                <dt class="text-secondary">{{ 'nx.tsl.dd.account' | translate }}</dt><dd class="col-span-2">{{ deal.customerAccount || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.contact' | translate }}</dt><dd class="col-span-2 font-medium">{{ deal.contactPerson || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.col.email' | translate }}</dt><dd class="col-span-2 truncate" [title]="deal.contactEmail || ''">{{ deal.contactEmail || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.p.phone' | translate }}</dt><dd class="num col-span-2">{{ deal.contactPhone || na() }}</dd>
              </dl>
              <div class="mt-1.5 grid gap-1 border-t border-line pt-1.5 text-secondary">
                <p><strong>{{ 'nx.tsl.dd.billing' | translate }}:</strong> {{ deal.billingAddress || na() }}</p>
                <p><strong>{{ 'nx.tsl.dd.delivery' | translate }}:</strong> {{ deal.deliveryAddress || na() }}</p>
              </div></div>
            <div><h3 class="field-label border-b border-line pb-1.5 font-semibold text-black">3. {{ 'nx.tsl.dd.salesCommercial' | translate }}</h3>
              <dl class="grid grid-cols-2 gap-y-1.5">
                <dt class="text-secondary">{{ 'nx.tsl.dl.salesPerson' | translate }}</dt><dd class="font-medium">{{ deal.salesPerson || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.region' | translate }}</dt><dd>{{ deal.salesRegion || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dl.currency' | translate }}</dt><dd class="font-semibold">{{ deal.currency || 'MAD' }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dl.terms' | translate }}</dt><dd>{{ deal.paymentTerms || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.totalAmount' | translate }}</dt><dd class="num font-semibold">{{ s.formatCurrency(deal.orderTotalAmount || deal.amount) }}</dd>
              </dl></div>
            <div><h3 class="field-label border-b border-line pb-1.5 font-semibold text-black">4. {{ 'nx.tsl.dd.vendorLogistics' | translate }}</h3>
              <dl class="grid grid-cols-2 gap-y-1.5">
                <dt class="text-secondary">{{ 'nx.tsl.dl.vendorAccount' | translate }}</dt><dd class="font-semibold">{{ deal.vendorAccount || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.poRef' | translate }}</dt><dd class="num font-semibold">{{ deal.purchaseOrderRef || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.warehouse' | translate }}</dt><dd>{{ deal.warehouseAddress || na() }}</dd>
                <dt class="text-secondary">{{ 'nx.tsl.dd.transport' | translate }}</dt><dd>{{ deal.transportationService || na() }}</dd>
              </dl></div>
          </section>

          @if (deal.emailExchange) {
            <section class="card-white p-4 text-[12px]">
              <h3 class="mb-1 flex items-center gap-1 font-semibold text-secondary"><app-icon name="mail" [size]="14" /> {{ 'nx.tsl.dd.emailLog' | translate }}</h3>
              <pre class="whitespace-pre-wrap font-sans text-secondary">{{ deal.emailExchange }}</pre>
            </section>
          }

          <!-- Activity hub -->
          <section class="card-white p-4">
            <h3 class="mb-3 flex items-center gap-1.5 text-[12px] font-semibold text-secondary"><app-icon name="forum" [size]="16" /> {{ 'nx.tsl.hub.title' | translate }}</h3>
            <app-segmented [options]="hubTabs()" [value]="s.getDealTab(deal.id)" (valueChange)="s.setDealTab(deal.id, $event)" />

            <div class="mt-3 min-h-[180px]">
              @switch (s.getDealTab(deal.id)) {
                @case ('calls') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.calls' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'calls')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.logCall' | translate }}</button></div>
                  <div class="grid gap-2">
                    @for (call of deal.activityLog?.calls; track call.id) {
                      <article class="tile grid gap-1.5 p-3">
                        <div class="flex items-start justify-between gap-2">
                          <p class="flex flex-wrap items-center gap-2"><span class="font-semibold">{{ call.callerName }}</span><span class="num text-[11px] text-secondary">{{ call.date }} ({{ 'nx.tsl.hub.minutes' | translate: { n: call.duration } }})</span></p>
                          <span class="chip" [class]="call.outcome === 'Interested' ? 'chip-pos' : call.outcome === 'Follow-up' ? 'chip-neutral text-conf-mid' : 'chip-neutral'">{{ s.en('callOutcome', call.outcome) }}</span>
                        </div>
                        <p class="text-[12px] text-secondary">{{ call.summary }}</p>
                      </article>
                    } @empty { <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noCalls' | translate }}</p> }
                  </div>
                }
                @case ('emails') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.emails' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'emails')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.logEmail' | translate }}</button></div>
                  <div class="grid gap-2">
                    @for (email of deal.activityLog?.emails; track email.id) {
                      <article class="grid gap-1.5 p-3" [class]="email.direction === 'sent' ? 'tile ms-6' : 'tile-white me-6 border border-line'">
                        <div class="flex items-start justify-between gap-2">
                          <div><p class="text-[12px] font-semibold">{{ email.subject }}</p><p class="mt-0.5 text-[11px] text-secondary">{{ 'nx.tsl.hub.fromTo' | translate: { from: email.from, to: email.to } }}</p></div>
                          <span class="num text-[11px] text-secondary">{{ email.date }}</span>
                        </div>
                        <p class="whitespace-pre-wrap text-[12px] text-secondary">{{ email.body }}</p>
                      </article>
                    }
                    @if (deal.emailExchange && (!deal.activityLog || deal.activityLog.emails.length === 0)) {
                      <article class="tile p-3 text-[12px] text-secondary">
                        <p class="mb-2 flex items-center gap-1 font-semibold"><app-icon name="history" [size]="14" /> {{ 'nx.tsl.hub.imported' | translate }}</p>
                        <pre class="whitespace-pre-wrap font-sans">{{ deal.emailExchange }}</pre>
                      </article>
                    }
                    @if (!deal.emailExchange && (!deal.activityLog || deal.activityLog.emails.length === 0)) { <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noEmails' | translate }}</p> }
                  </div>
                }
                @case ('meetings') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.meetings' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'meetings')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.logMeeting' | translate }}</button></div>
                  <div class="grid gap-2">
                    @for (meeting of deal.activityLog?.meetings; track meeting.id) {
                      <article class="tile grid gap-2 p-3">
                        <div class="flex items-start justify-between gap-2">
                          <p class="flex flex-wrap items-center gap-2"><span class="text-[12px] font-semibold">{{ meeting.title }}</span><span class="chip chip-white">{{ s.en('meetingType', meeting.type) }}</span></p>
                          <span class="num text-[11px] text-secondary">{{ 'nx.tsl.hub.dateAt' | translate: { date: meeting.date, time: meeting.time } }}</span>
                        </div>
                        <p class="flex flex-wrap items-center gap-1 text-[11px] text-secondary"><strong>{{ 'nx.tsl.act.location' | translate }}:</strong> {{ meeting.location }} | <strong>{{ 'nx.tsl.hub.attendees' | translate }}:</strong>
                          @for (att of meeting.attendees; track $index) { <span class="chip chip-white">{{ att }}</span> }</p>
                        <p class="border-t border-line pt-1.5 text-[12px] text-secondary">{{ meeting.summary }}</p>
                      </article>
                    } @empty { <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noMeetings' | translate }}</p> }
                  </div>
                }
                @case ('recordings') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.recordings' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'recordings')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.addLink' | translate }}</button></div>
                  <div class="grid gap-2">
                    @for (rec of deal.activityLog?.recordings; track rec.id) {
                      <article class="tile flex flex-wrap items-center justify-between gap-3 p-3">
                        <div class="flex items-center gap-3"><span class="grid size-8 flex-none place-items-center rounded-[9px] bg-white"><app-icon name="videocam" [size]="18" /></span>
                          <div><p class="text-[12px] font-semibold">{{ rec.title }}</p><p class="num text-[11px] text-secondary">{{ 'nx.tsl.hub.recMeta' | translate: { date: rec.date, duration: rec.duration } }}</p></div></div>
                        <div class="flex gap-1">
                          <a class="btn btn-white btn-sm" [href]="rec.meetingLink" target="_blank" rel="noopener"><app-icon name="link" [size]="14" /> Teams</a>
                          <a class="btn btn-white btn-sm" [href]="rec.recordingLink" target="_blank" rel="noopener"><app-icon name="play_arrow" [size]="14" /> {{ 'nx.tsl.hub.record' | translate }}</a>
                        </div>
                      </article>
                    } @empty { <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noRecordings' | translate }}</p> }
                  </div>
                }
                @case ('notes') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.notes' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'notes')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.addNote' | translate }}</button></div>
                  <div class="grid gap-2 min-[640px]:grid-cols-2">
                    @for (note of deal.activityLog?.notes; track note.id) {
                      <article class="tile grid gap-1.5 border-s-4 border-line p-3">
                        <p class="flex items-center justify-between text-[11px] text-secondary"><span>{{ 'nx.tsl.hub.by' | translate: { name: note.author } }}</span><span class="num">{{ note.date }}</span></p>
                        <p class="text-[12px] text-secondary">{{ note.content }}</p>
                      </article>
                    } @empty { <p class="col-span-full py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noNotes' | translate }}</p> }
                  </div>
                }
                @case ('followups') {
                  <div class="mb-3 flex items-center justify-between"><span class="field-label mb-0">{{ 'nx.tsl.hub.followups' | translate }}</span>
                    <button type="button" class="btn btn-white btn-sm" (click)="s.openAddActivityModal(deal.id, 'followups')"><app-icon name="add" [size]="16" /> {{ 'nx.tsl.hub.addFollowup' | translate }}</button></div>
                  <div class="grid gap-2">
                    @for (f of deal.activityLog?.followUps; track f.id) {
                      <article class="tile flex items-center justify-between gap-3 p-3">
                        <div class="flex items-center gap-3">
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="s.toggleFollowUpStatus(deal.id, f.id, f.status)" [attr.aria-label]="'nx.tsl.hub.toggle' | translate" [attr.aria-pressed]="f.status === 'done'"><app-icon [name]="f.status === 'done' ? 'check_circle' : 'radio_button_unchecked'" [size]="18" /></button>
                          <div><p class="text-[12px] font-semibold" [class.t-strike]="f.status === 'done'" [class.text-secondary]="f.status === 'done'">{{ f.title }}</p>
                            <p class="text-[11px] text-secondary">{{ 'nx.tsl.hub.due' | translate: { date: f.dueDate, owner: f.assignedTo } }}</p></div>
                        </div>
                        <span class="chip" [class]="f.status === 'done' ? 'chip-pos' : 'chip-neutral text-conf-mid'">{{ (f.status === 'done' ? 'nx.tsl.hub.completed' : 'nx.tsl.hub.pending') | translate }}</span>
                      </article>
                    } @empty { <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.tsl.hub.noFollowups' | translate }}</p> }
                  </div>
                }
                @case ('calendar') {
                  <div class="grid gap-4 min-[640px]:grid-cols-2">
                    <div>
                      <div class="mb-2 flex items-center justify-between px-1"><span class="field-label mb-0">{{ 'nx.tsl.cal.month' | translate }}</span>
                        <span class="flex items-center gap-1 text-[11px] font-semibold text-secondary"><span class="inline-block size-1.5 rounded-full bg-primary"></span> {{ 'nx.tsl.cal.sync' | translate }}</span></div>
                      <div class="tile p-2.5">
                        <div class="mb-1 grid grid-cols-7 gap-1 border-b border-line pb-1 text-center text-[11px] font-semibold text-secondary">@for (h of s.calendarHeaders; track h) { <div>{{ h | translate }}</div> }</div>
                        <div class="grid grid-cols-7 gap-1.5">
                          @for (day of s.calendarDays; track day) {
                            <button type="button" (click)="s.selectCalendarDay(deal.id, day)" [attr.aria-pressed]="s.isSelectedCalendarDay(deal.id, day)"
                              class="num relative flex aspect-square w-full flex-col items-center justify-center rounded-[9px] border-0 text-[11px] font-semibold"
                              [class]="s.isSelectedCalendarDay(deal.id, day) ? 'bg-black text-white' : s.hasEventsOnDay(deal, day) ? 'bg-primary-pale text-black' : 'bg-white text-secondary'">
                              {{ day }}
                              @if (s.hasEventsOnDay(deal, day) && !s.isSelectedCalendarDay(deal.id, day)) { <span class="absolute bottom-1 size-1.5 rounded-full bg-primary"></span> }
                            </button>
                          }
                        </div>
                      </div>
                    </div>
                    <div class="flex flex-col justify-between">
                      <div class="grid gap-2">
                        <span class="field-label mb-0">{{ 'nx.tsl.cal.events' | translate: { day: s.getSelectedCalendarDay(deal.id) } }}</span>
                        @for (m of s.getEventsOnDay(deal, s.getSelectedCalendarDay(deal.id) || 15); track m.id) {
                          <article class="tile p-2.5">
                            <p class="mb-1 flex items-center justify-between"><span class="text-[12px] font-semibold">{{ m.title }}</span><span class="num text-[11px] text-secondary">{{ m.time }}</span></p>
                            <p class="mb-1 text-[11px] text-secondary">{{ 'nx.tsl.cal.typeLocation' | translate: { type: s.en('meetingType', m.type), location: m.location } }}</p>
                            <p class="line-clamp-2 text-[12px] text-secondary">{{ m.summary }}</p>
                          </article>
                        } @empty { <p class="tile py-8 text-center text-[11px] text-secondary">{{ 'nx.tsl.cal.none' | translate }}</p> }
                      </div>
                      <p class="mt-4 text-[12px] text-secondary">{{ 'nx.tsl.cal.hint' | translate }}</p>
                    </div>
                  </div>
                }
              }
            </div>
          </section>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="num text-[12px] text-secondary">{{ 'nx.tsl.dd.lines' | translate: { n: deal.orderLines?.length || 0 } }}</span>
            <div class="flex flex-wrap gap-1">
              @if (!s.hasPOForDeal(deal.id) && s.canCreatePO()) {
                <button type="button" class="btn btn-white btn-sm" (click)="s.openCreatePOModal(deal)"><app-icon name="add_shopping_cart" [size]="16" /> {{ 'nx.tsl.dd.createPo' | translate }}</button>
              }
              @if (s.canCreateTask()) {
                <button type="button" class="btn btn-white btn-sm" (click)="s.openAssignTaskModal('deal', deal.id, deal.title)"><app-icon name="assignment" [size]="16" /> {{ 'nx.tsl.task.title' | translate }}</button>
              }
              @if (deal.stage === 'New' && s.canWriteDeal()) {
                <button type="button" class="btn btn-black btn-sm" (click)="s.dealsService.updateDealStage(deal.id, 'Confirmed')"><app-icon name="check" [size]="16" /> {{ 'nx.tsl.dd.confirm' | translate }}</button>
              }
              <button type="button" class="btn btn-white btn-sm" (click)="s.closeDealDrawer()">{{ 'nx.common.close' | translate }}</button>
            </div>
          </div>
        </div>
      }
    </app-drawer>

    <!-- Log an activity on a deal -->
    <app-dialog [open]="!!s.addActivityModalOpen()" [title]="activityTitle()" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="s.addActivityModalOpen.set(null)">
      @if (s.addActivityModalOpen(); as modal) {
        <form class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4" (ngSubmit)="s.saveActivityEntry()">
          @switch (modal.type) {
            @case ('calls') {
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field" type="date" name="acdate" [(ngModel)]="s.newActivityInput.calls.date" /></label>
              <div class="grid grid-cols-2 gap-3">
                <label><span class="field-label">{{ 'nx.tsl.act.duration' | translate }}</span><input class="field num" type="number" name="acdur" [(ngModel)]="s.newActivityInput.calls.duration" /></label>
                <label><span class="field-label">{{ 'nx.tsl.act.caller' | translate }}</span><input class="field" name="accaller" [(ngModel)]="s.newActivityInput.calls.callerName" /></label>
              </div>
              <label><span class="field-label">{{ 'nx.tsl.act.outcome' | translate }}</span>
                <select class="field" name="acout" [(ngModel)]="s.newActivityInput.calls.outcome">@for (o of outcomes; track o) { <option [value]="o">{{ s.en('callOutcome', o) }}</option> }</select></label>
              <label><span class="field-label">{{ 'nx.tsl.act.summary' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="acsum" [(ngModel)]="s.newActivityInput.calls.summary" [placeholder]="'nx.tsl.act.summaryPh' | translate"></textarea></label>
            }
            @case ('emails') {
              <div class="grid grid-cols-2 gap-3">
                <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field" type="date" name="aedate" [(ngModel)]="s.newActivityInput.emails.date" /></label>
                <label><span class="field-label">{{ 'nx.tsl.act.direction' | translate }}</span>
                  <select class="field" name="aedir" [(ngModel)]="s.newActivityInput.emails.direction"><option value="sent">{{ 'nx.tsl.act.sent' | translate }}</option><option value="received">{{ 'nx.tsl.act.received' | translate }}</option></select></label>
                <label><span class="field-label">{{ 'nx.tsl.act.from' | translate }}</span><input class="field" type="email" name="aefrom" [(ngModel)]="s.newActivityInput.emails.from" /></label>
                <label><span class="field-label">{{ 'nx.tsl.act.to' | translate }}</span><input class="field" type="email" name="aeto" [(ngModel)]="s.newActivityInput.emails.to" /></label>
              </div>
              <label><span class="field-label">{{ 'nx.tsl.act.subject' | translate }}</span><input class="field font-semibold" name="aesubject" [(ngModel)]="s.newActivityInput.emails.subject" [placeholder]="'nx.tsl.act.subjectPh' | translate" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.body' | translate }}</span><textarea class="field h-auto py-2.5" rows="4" name="aebody" [(ngModel)]="s.newActivityInput.emails.body" [placeholder]="'nx.tsl.act.bodyPh' | translate"></textarea></label>
            }
            @case ('meetings') {
              <label><span class="field-label">{{ 'nx.tsl.act.meetingTitle' | translate }}</span><input class="field font-semibold" name="amtitle" [(ngModel)]="s.newActivityInput.meetings.title" [placeholder]="'nx.tsl.act.meetingTitlePh' | translate" /></label>
              <div class="grid grid-cols-3 gap-3">
                <label class="col-span-2"><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field" type="date" name="amdate" [(ngModel)]="s.newActivityInput.meetings.date" /></label>
                <label><span class="field-label">{{ 'nx.tsl.act.time' | translate }}</span><input class="field num" name="amtime" [(ngModel)]="s.newActivityInput.meetings.time" placeholder="10:00" /></label>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <label><span class="field-label">{{ 'nx.col.type' | translate }}</span>
                  <select class="field" name="amtype" [(ngModel)]="s.newActivityInput.meetings.type">@for (t of meetingTypes; track t) { <option [value]="t">{{ 'nx.tsl.act.mtype.' + t | translate }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.tsl.act.location' | translate }}</span><input class="field" name="amloc" [(ngModel)]="s.newActivityInput.meetings.location" /></label>
              </div>
              <label><span class="field-label">{{ 'nx.tsl.act.attendees' | translate }}</span><input class="field" name="amatt" [(ngModel)]="s.newActivityInput.meetings.attendees" placeholder="Youssef, Karim Atlas" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.minutes' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="amsum" [(ngModel)]="s.newActivityInput.meetings.summary" [placeholder]="'nx.tsl.act.minutesPh' | translate"></textarea></label>
            }
            @case ('recordings') {
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field" type="date" name="ardate" [(ngModel)]="s.newActivityInput.recordings.date" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.recTitle' | translate }}</span><input class="field font-semibold" name="artitle" [(ngModel)]="s.newActivityInput.recordings.title" [placeholder]="'nx.tsl.act.recTitlePh' | translate" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.recDuration' | translate }}</span><input class="field" name="ardur" [(ngModel)]="s.newActivityInput.recordings.duration" placeholder="45 mins" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.meetingLink' | translate }}</span><input class="field" name="arml" [(ngModel)]="s.newActivityInput.recordings.meetingLink" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.recordingLink' | translate }}</span><input class="field" name="arrl" [(ngModel)]="s.newActivityInput.recordings.recordingLink" /></label>
            }
            @case ('notes') {
              <div class="grid grid-cols-2 gap-3">
                <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field" type="date" name="andate" [(ngModel)]="s.newActivityInput.notes.date" /></label>
                <label><span class="field-label">{{ 'nx.tsl.act.author' | translate }}</span><input class="field" name="anauthor" [(ngModel)]="s.newActivityInput.notes.author" /></label>
              </div>
              <label><span class="field-label">{{ 'nx.tsl.act.note' | translate }}</span><textarea class="field h-auto py-2.5" rows="4" name="ancontent" [(ngModel)]="s.newActivityInput.notes.content" [placeholder]="'nx.tsl.act.notePh' | translate"></textarea></label>
            }
            @case ('followups') {
              <label><span class="field-label">{{ 'nx.tsl.act.dueDate' | translate }}</span><input class="field" type="date" name="afdate" [(ngModel)]="s.newActivityInput.followups.dueDate" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.reminder' | translate }}</span><input class="field font-semibold" name="aftitle" [(ngModel)]="s.newActivityInput.followups.title" [placeholder]="'nx.tsl.act.reminderPh' | translate" /></label>
              <label><span class="field-label">{{ 'nx.tsl.act.owner' | translate }}</span>
                <select class="field" name="afowner" [(ngModel)]="s.newActivityInput.followups.assignedTo">@for (user of s.users(); track user.name) { <option [value]="user.name">{{ user.name }} ({{ user.team }})</option> }</select></label>
            }
          }
          <div class="flex justify-end gap-1 border-t border-line pt-3">
            <button type="button" class="btn btn-white" (click)="s.addActivityModalOpen.set(null)">{{ 'nx.common.cancel' | translate }}</button>
            <button type="submit" class="btn btn-black">{{ 'nx.tsl.act.save' | translate }}</button>
          </div>
        </form>
      }
    </app-dialog>
  `,
})
export class SalesDealDrawerComponent {
  host = input.required<SalesComponent>();
  get s(): SalesComponent { return this.host(); }
  private i18n = inject(TranslationService);
  private router = inject(Router);

  readonly outcomes = ['Interested', 'Follow-up', 'No Answer', 'Closed'];
  readonly meetingTypes = ['teams', 'demo', 'in-person'];

  na = computed(() => this.i18n.t('nx.p.na'));

  /** The seven tabs of the activity hub, with the number of entries of each kind. */
  hubTabs = computed<SegOption[]>(() => {
    const log = this.host().selectedDeal()?.activityLog;
    const tab = (value: DealActivityType | 'calendar', count?: number): SegOption => ({ value, label: this.i18n.t('nx.tsl.hub.tab.' + value), count });
    return [tab('calls', log?.calls?.length || 0), tab('emails', log?.emails?.length || 0), tab('meetings', log?.meetings?.length || 0), tab('recordings', log?.recordings?.length || 0),
      tab('notes', log?.notes?.length || 0), tab('followups', log?.followUps?.length || 0), tab('calendar')];
  });

  activityTitle = computed(() => {
    const type = this.host().addActivityModalOpen()?.type;
    return type ? this.i18n.t('nx.tsl.act.title.' + type) : '';
  });

  /** "Open page": the deal's own page, as the old drawer link did. */
  openPage(deal: Deal): void {
    this.host().closeDealDrawer();
    void this.router.navigate(['/sales/deals', deal.id]);
  }
}
