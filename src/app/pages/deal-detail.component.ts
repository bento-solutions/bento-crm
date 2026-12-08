import { Component, DestroyRef, inject, signal, computed, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Deal, Meeting } from '../services/crm-state.service';
import { ApiService } from '../services/api.service';
import { TranslationService } from '../services/translation.service';
import { AttachmentsComponent } from '../shared/attachments.component';
import { UserPickerComponent } from '../shared/user-picker.component';
import { ConfirmService } from '../shared/ui/confirm.service';
import { AdvancesPanelComponent } from './advances/advances-panel.component';
import { DealMissionsPanelComponent } from './missions/deal-missions-panel.component';
import { DeliveryNotesPanelComponent } from './delivery-notes/delivery-notes-panel.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';
import { DialogComponent } from '../kit/dialog.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';

type ActivityKind = 'calls' | 'emails' | 'meetings' | 'recordings' | 'notes' | 'followups';
interface DealFact { label: string; value: string; chip?: boolean; wide?: boolean; num?: boolean }
interface DealFactBlock { title: string; rows: DealFact[] }

/** One deal on its own page: header, figures, the four read-only blocks, the activity hub, advances, missions, delivery notes. Logic carried over from bento-crm. */
@Component({
  selector: 'app-deal-detail',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, AvatarComponent, IconComponent, DialogComponent, EmptyStateComponent, SegmentedComponent,
    AttachmentsComponent, UserPickerComponent, AdvancesPanelComponent, DealMissionsPanelComponent, DeliveryNotesPanelComponent],
  template: `
    @if (deal(); as deal) {
      <app-page [label]="deal.title" [figure]="amountFigure(deal.amount)" [trailing]="' ' + amountUnit(deal.amount)"
        [action]="deal.stage === 'New' && canWriteDeal() ? ('nx.tdl.confirm' | translate) : ''" (act)="state.updateDealStage(deal.id, 'Confirmed')">
        <a routerLink="/sales" class="btn btn-white btn-sm mb-2 self-start"><app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'nx.tdl.back' | translate }}</a>

        <!-- Header -->
        <section class="card flex flex-wrap items-center gap-3 px-5 py-4">
          <app-avatar [name]="getPartnerName(deal.partnerId)" [size]="52" [square]="true" tone="dark" />
          <div class="min-w-0 flex-1">
            <h2 class="card-title truncate">{{ deal.title }}</h2>
            <p class="card-desc truncate">{{ 'nx.tdl.client' | translate }}: {{ getPartnerName(deal.partnerId) }} · <span class="num">{{ deal.dealNumber || ('nx.tdl.noNumber' | translate) }}</span></p>
            <p class="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span class="chip chip-neutral">{{ enumLabel('dealStage', deal.stage) }}</span>
              @if (deal.createdBy && deal.createdAt) { <span class="text-[12px] text-secondary">{{ createdLine(deal) }}</span> }
            </p>
          </div>
          @if (!hasPOForDeal(deal.id) && canCreatePO()) {
            <button type="button" class="btn btn-white" (click)="openCreatePOModal(deal)"><app-icon name="add_shopping_cart" [size]="18" /> {{ 'nx.tdl.createPo' | translate }}</button>
          }
          @if (canCreateTask()) {
            <button type="button" class="btn btn-white" (click)="openAssignTaskModal(deal.id, deal.title)"><app-icon name="assignment" [size]="18" /> {{ 'nx.tdl.assignTask' | translate }}</button>
          }
          @if (state.currentUserPermissions().canDeleteRecords) {
            <button type="button" class="btn btn-white btn-icon text-danger" (click)="deleteDeal(deal)" [attr.aria-label]="'nx.tdl.del.button' | translate" [title]="'nx.tdl.del.button' | translate"><app-icon name="delete" [size]="18" /></button>
          }
        </section>

        <!-- General info & amounts -->
        <div class="mt-2 grid grid-cols-1 gap-2 min-[768px]:grid-cols-3">
          <div class="card flex min-h-[78px] flex-col justify-between gap-1 px-5 py-3.5">
            <span class="flex flex-wrap items-baseline gap-2"><span class="num text-kpi font-medium">{{ formatCurrency(deal.amount) }}</span>
              @if (deal.discount) { <span class="num text-[12px] font-semibold">{{ 'nx.tdl.discount' | translate: { n: deal.discount } }}</span> }</span>
            <span class="text-[12px] text-secondary">{{ 'nx.tdl.amountDetails' | translate }}</span>
          </div>
          <div class="card flex min-h-[78px] flex-col justify-between gap-1 px-5 py-3.5">
            <span class="text-[14px] font-medium"><span class="num">#{{ deal.proposalId || ('nx.tdl.na' | translate) }}</span> - {{ getProposalTitle(deal.proposalId) }}</span>
            <span class="text-[12px] text-secondary">{{ 'nx.tdl.proposal' | translate }}</span>
          </div>
          <div class="card flex min-h-[78px] flex-col justify-between gap-1 px-5 py-3.5">
            <span class="num text-kpi font-medium">{{ deal.orderLines?.length || 0 }}</span>
            <span class="text-[12px] text-secondary">{{ 'nx.tdl.lines' | translate }}</span>
          </div>
        </div>
        <section class="card mt-2 px-5 py-4">
          <h3 class="text-[13px] font-semibold">{{ 'nx.tdl.comments' | translate }}</h3>
          <p class="mt-1 whitespace-pre-wrap text-[13px] text-secondary">{{ deal.comments || ('nx.tdl.noComments' | translate) }}</p>
        </section>

        <!-- Detail grids -->
        <section class="card mt-2 p-3">
          <div class="grid gap-2 min-[1024px]:grid-cols-2">
            @for (block of facts(deal); track block.title) {
              <section class="card-white rounded-[14px] px-5 py-4">
                <h3 class="text-[13px] font-semibold">{{ block.title | translate }}</h3>
                <dl class="mt-2 grid gap-x-6 gap-y-2 min-[560px]:grid-cols-2">
                  @for (f of block.rows; track f.label) {
                    <div class="min-w-0" [class]="f.wide ? 'min-[560px]:col-span-2' : ''"><dt class="text-[11px] text-secondary">{{ f.label | translate }}</dt>
                      <dd class="truncate text-[13px]" [class.num]="f.num" [title]="f.value">@if (f.chip) { <span class="chip chip-neutral">{{ f.value }}</span> } @else { {{ f.value }} }</dd></div>
                  }
                </dl>
              </section>
            }
          </div>
        </section>

        <!-- Email exchange log -->
        @if (deal.emailExchange) {
          <section class="card mt-2 px-5 py-4">
            <h3 class="flex items-center gap-1.5 text-[13px] font-semibold"><app-icon name="mail" [size]="16" /> {{ 'nx.tdl.emailLog' | translate }}</h3>
            <pre class="mt-2 whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-secondary">{{ deal.emailExchange }}</pre>
          </section>
        }

        <!-- Activity hub -->
        <section class="card mt-2 p-3">
          <h3 class="flex items-center gap-1.5 px-2 pb-2 pt-1 text-[13px] font-semibold"><app-icon name="forum" [size]="16" /> {{ 'nx.tdl.hub' | translate }}</h3>
          <app-segmented [options]="hubTabs()" [value]="getDealTab(deal.id)" (valueChange)="setDealTab(deal.id, $event)" />

          @switch (getDealTab(deal.id)) {
            @case ('calls') {
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <div class="flex items-center justify-between gap-2 px-2 pb-1">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.calls.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'calls')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.calls.add' | translate }}</button>
                </div>
                @for (call of deal.activityLog?.calls; track call.id) {
                  <div class="arow"><span class="arow-icon"><app-icon name="call" [size]="18" /></span>
                    <div class="min-w-0 flex-1"><p class="arow-title">{{ call.callerName }}</p><p class="arow-sub whitespace-pre-wrap">{{ call.summary }}</p></div>
                    <div class="text-end"><span class="chip" [class]="outcomeTone(call.outcome)">{{ enumLabel('callOutcome', call.outcome) }}</span>
                      <p class="arow-age num mt-1">{{ call.date }} ({{ 'nx.tdl.calls.min' | translate: { n: call.duration } }})</p></div></div>
                } @empty { <app-empty-state icon="call" [onWhite]="true" [compact]="true" [title]="'nx.tdl.calls.none' | translate" /> }
              </section>
            }
            @case ('emails') {
              <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                <div class="flex items-center justify-between gap-2 pb-2">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.emails.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'emails')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.emails.add' | translate }}</button>
                </div>
                <div class="grid gap-2">
                  @for (email of deal.activityLog?.emails; track email.id) {
                    <div class="rounded-[14px] px-4 py-3" [class]="email.direction === 'sent' ? 'ms-6 bg-tile' : 'me-6 bg-surface'">
                      <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0"><p class="text-[13px] font-semibold">{{ email.subject }}</p>
                          <p class="text-[11px] text-secondary">{{ 'nx.tdl.emails.from' | translate }}: {{ email.from }} | {{ 'nx.tdl.emails.to' | translate }}: {{ email.to }}</p></div>
                        <span class="arow-age num">{{ email.date }}</span>
                      </div>
                      <p class="mt-1.5 whitespace-pre-wrap text-[12px] leading-relaxed text-secondary">{{ email.body }}</p>
                    </div>
                  }
                  @if (deal.emailExchange && (!deal.activityLog || deal.activityLog.emails.length === 0)) {
                    <div class="rounded-[14px] bg-surface px-4 py-3">
                      <p class="flex items-center gap-1.5 text-[12px] font-semibold text-secondary"><app-icon name="history" [size]="16" /> {{ 'nx.tdl.emails.imported' | translate }}</p>
                      <pre class="mt-1.5 whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-secondary">{{ deal.emailExchange }}</pre>
                    </div>
                  }
                  @if (!deal.emailExchange && (!deal.activityLog || deal.activityLog.emails.length === 0)) {
                    <app-empty-state icon="mail" [onWhite]="true" [compact]="true" [title]="'nx.tdl.emails.none' | translate" />
                  }
                </div>
              </section>
            }
            @case ('meetings') {
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <div class="flex items-center justify-between gap-2 px-2 pb-1">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.meetings.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'meetings')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.meetings.add' | translate }}</button>
                </div>
                @for (meeting of deal.activityLog?.meetings; track meeting.id) {
                  <div class="arow"><span class="arow-icon"><app-icon name="groups" [size]="18" /></span>
                    <div class="min-w-0 flex-1">
                      <p class="arow-title flex flex-wrap items-center gap-1.5">{{ meeting.title }} <span class="chip chip-neutral">{{ enumLabel('meetingType', meeting.type) }}</span></p>
                      <p class="arow-sub mt-1 flex flex-wrap items-center gap-1">{{ 'nx.tdl.meetings.location' | translate }}: {{ meeting.location }} | {{ 'nx.tdl.meetings.attendees' | translate }}:
                        @for (att of meeting.attendees; track $index) { <span class="chip chip-neutral">{{ att }}</span> }</p>
                      <p class="arow-sub mt-1.5 whitespace-pre-wrap border-t border-line pt-1.5">{{ meeting.summary }}</p>
                    </div>
                    <span class="arow-age num">{{ meeting.date }} · {{ meeting.time }}</span></div>
                } @empty { <app-empty-state icon="groups" [onWhite]="true" [compact]="true" [title]="'nx.tdl.meetings.none' | translate" /> }
              </section>
            }
            @case ('recordings') {
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <div class="flex items-center justify-between gap-2 px-2 pb-1">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.rec.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'recordings')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.rec.add' | translate }}</button>
                </div>
                @for (rec of deal.activityLog?.recordings; track rec.id) {
                  <div class="arow items-center"><span class="arow-icon"><app-icon name="videocam" [size]="18" /></span>
                    <div class="min-w-0 flex-1"><p class="arow-title truncate">{{ rec.title }}</p>
                      <p class="arow-sub num">{{ rec.date }} | {{ 'nx.tdl.rec.duration' | translate }}: {{ rec.duration }}</p></div>
                    <a [href]="rec.meetingLink" target="_blank" rel="noopener" class="btn btn-surface btn-sm"><app-icon name="link" [size]="16" /> {{ 'nx.tdl.rec.teams' | translate }}</a>
                    <a [href]="rec.recordingLink" target="_blank" rel="noopener" class="btn btn-surface btn-sm"><app-icon name="play_arrow" [size]="16" /> {{ 'nx.tdl.rec.record' | translate }}</a></div>
                } @empty { <app-empty-state icon="videocam" [onWhite]="true" [compact]="true" [title]="'nx.tdl.rec.none' | translate" /> }
              </section>
            }
            @case ('notes') {
              <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                <div class="flex items-center justify-between gap-2 pb-2">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.notes.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'notes')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.notes.add' | translate }}</button>
                </div>
                <div class="grid gap-2 min-[768px]:grid-cols-2">
                  @for (note of deal.activityLog?.notes; track note.id) {
                    <div class="rounded-[14px] border-s-4 border-line bg-surface px-4 py-3">
                      <p class="flex items-center justify-between gap-2 text-[11px] text-secondary"><span>{{ 'nx.tdl.notes.by' | translate }}: {{ note.author }}</span><span class="num">{{ note.date }}</span></p>
                      <p class="mt-1.5 whitespace-pre-wrap text-[12px] leading-relaxed">{{ note.content }}</p>
                    </div>
                  } @empty { <app-empty-state class="min-[768px]:col-span-2" icon="sticky_note_2" [onWhite]="true" [compact]="true" [title]="'nx.tdl.notes.none' | translate" /> }
                </div>
              </section>
            }
            @case ('followups') {
              <section class="card-white mt-2 rounded-[14px] px-3 py-3">
                <div class="flex items-center justify-between gap-2 px-2 pb-1">
                  <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.fu.title' | translate }}</h4>
                  <button type="button" class="btn btn-surface btn-sm" (click)="openAddActivityModal(deal.id, 'followups')"><app-icon name="add" [size]="16" /> {{ 'nx.tdl.fu.add' | translate }}</button>
                </div>
                @for (f of deal.activityLog?.followUps; track f.id) {
                  <div class="arow items-center">
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-9" (click)="toggleFollowUpStatus(deal.id, f.id, f.status)" [attr.aria-pressed]="f.status === 'done'"
                      [attr.aria-label]="(f.status === 'done' ? 'nx.tdl.fu.markPending' : 'nx.tdl.fu.markDone') | translate"><app-icon [name]="f.status === 'done' ? 'check_circle' : 'radio_button_unchecked'" [size]="18" /></button>
                    <div class="min-w-0 flex-1"><p class="arow-title" [class.line-through]="f.status === 'done'" [class.text-faint]="f.status === 'done'">{{ f.title }}</p>
                      <p class="arow-sub">{{ 'nx.tdl.fu.due' | translate }}: <span class="num">{{ f.dueDate }}</span> | {{ 'nx.tdl.fu.owner' | translate }}: {{ f.assignedTo }}</p></div>
                    <span class="chip" [class]="f.status === 'done' ? 'chip-pos' : 'chip-neutral text-conf-mid'">{{ (f.status === 'done' ? 'nx.tdl.fu.completed' : 'nx.tdl.fu.pending') | translate }}</span></div>
                } @empty { <app-empty-state icon="notification_important" [onWhite]="true" [compact]="true" [title]="'nx.tdl.fu.none' | translate" /> }
              </section>
            }
            @case ('calendar') {
              <div class="mt-2 grid gap-2 min-[768px]:grid-cols-2">
                <section class="card-white rounded-[14px] px-5 py-4">
                  <div class="flex items-center justify-between gap-2 pb-2">
                    <h4 class="text-[13px] font-semibold">{{ 'nx.tdl.cal.month' | translate }}</h4>
                    <span class="flex items-center gap-1.5 text-[11px] font-medium text-secondary"><span class="size-1.5 rounded-full bg-primary"></span> {{ 'nx.tdl.cal.sync' | translate }}</span>
                  </div>
                  <div class="grid grid-cols-7 gap-1 border-b border-line pb-1 text-center text-[11px] font-semibold text-secondary">
                    @for (h of calendarHeaders; track h) { <div>{{ h | translate }}</div> }
                  </div>
                  <div class="mt-1.5 grid grid-cols-7 gap-1.5">
                    @for (day of calendarDays; track day) {
                      <button type="button" (click)="selectCalendarDay(deal.id, day)" [attr.aria-pressed]="isSelectedCalendarDay(deal.id, day)"
                        class="num relative grid aspect-square w-full place-items-center rounded-[10px] border-0 text-[12px] font-semibold transition-colors"
                        [class]="isSelectedCalendarDay(deal.id, day) ? 'bg-black text-white' : hasEventsOnDay(deal, day) ? 'bg-tile text-black' : 'bg-surface text-secondary'">
                        {{ day }}
                        @if (hasEventsOnDay(deal, day) && !isSelectedCalendarDay(deal.id, day)) { <span class="absolute bottom-1 size-1.5 rounded-full bg-primary"></span> }
                      </button>
                    }
                  </div>
                </section>
                <section class="card-white flex flex-col justify-between rounded-[14px] px-5 py-4">
                  <div>
                    <h4 class="pb-2 text-[13px] font-semibold">{{ 'nx.tdl.cal.events' | translate }}:
                      {{ getSelectedCalendarDay(deal.id) ? ('nx.tdl.cal.day' | translate: { n: getSelectedCalendarDay(deal.id) }) : ('nx.tdl.cal.select' | translate) }}</h4>
                    <div class="grid gap-2">
                      @for (m of getEventsOnDay(deal, getSelectedCalendarDay(deal.id) || 15); track m.id) {
                        <div class="rounded-[14px] bg-surface px-4 py-3">
                          <p class="flex items-center justify-between gap-2"><span class="text-[13px] font-semibold">{{ m.title }}</span><span class="arow-age num">{{ m.time }}</span></p>
                          <p class="text-[11px] text-secondary">{{ 'nx.col.type' | translate }}: {{ enumLabel('meetingType', m.type) }} | {{ 'nx.tdl.meetings.location' | translate }}: {{ m.location }}</p>
                          <p class="mt-1 line-clamp-2 text-[12px] leading-relaxed text-secondary">{{ m.summary }}</p>
                        </div>
                      } @empty { <app-empty-state icon="event_busy" [onWhite]="true" [compact]="true" [title]="'nx.tdl.cal.none' | translate" /> }
                    </div>
                  </div>
                  <p class="mt-4 rounded-[10px] bg-surface px-3 py-2.5 text-[11px] leading-relaxed text-secondary">{{ 'nx.tdl.cal.tip' | translate }}</p>
                </section>
              </div>
            }
          }

          <div class="card-white mt-2 rounded-[14px] px-5 py-4">
            <app-attachments ownerEntityType="DEAL" [ownerEntityId]="deal.id" [canWrite]="canWriteDeal()" />
          </div>
        </section>

        <!-- Advance invoices (acomptes) of this deal -->
        <div class="mt-2 grid gap-2">
          <app-advances-panel [partnerId]="deal.partnerId" [dealId]="deal.id" [baseAmount]="deal.amount || 0"
                              [sourceLabel]="(deal.dealNumber || deal.title) + ' · ' + getPartnerName(deal.partnerId)" />
        </div>

        <!-- Mission(s) of this deal, and its delivery slips (phase 3C) -->
        <div class="mt-2 grid grid-cols-1 items-start gap-2 min-[1024px]:grid-cols-2">
          <app-deal-missions-panel [dealId]="deal.id" />
          <app-delivery-notes-panel [dealId]="deal.id" />
        </div>
      </app-page>
    } @else {
      <app-page [label]="'nx.pill.deals' | translate" figure="—">
        <a routerLink="/sales" class="btn btn-white btn-sm mb-2 self-start"><app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'nx.tdl.back' | translate }}</a>
        <section class="card px-6">
          <app-empty-state icon="error" [title]="'nx.tdl.notFound' | translate" [text]="'nx.tdl.notFoundText' | translate">
            <a routerLink="/sales" class="btn btn-black btn-sm">{{ 'nx.tdl.return' | translate }}</a>
          </app-empty-state>
        </section>
      </app-page>
    }

    <!-- Add Activity Modal -->
    @if (addActivityModalOpen(); as modal) {
      <app-dialog [open]="true" [width]="640" [title]="('nx.tdl.act.title.' + modal.type) | translate" [closeLabel]="'nx.common.close' | translate" (closed)="addActivityModalOpen.set(null)">
        <div class="card grid gap-3 p-4">
          @if (modal.type === 'calls') {
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.calls.date" /></label>
              <label><span class="field-label">{{ 'nx.tdl.f.durationMin' | translate }}</span><input class="field num" type="number" [(ngModel)]="newActivityInput.calls.duration" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.caller' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.calls.callerName" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.summary' | translate }}</span><textarea class="field" rows="3" [(ngModel)]="newActivityInput.calls.summary"></textarea></label>
            <label><span class="field-label">{{ 'nx.tdl.f.outcome' | translate }}</span>
              <select class="field" [(ngModel)]="newActivityInput.calls.outcome">
                @for (o of callOutcomes; track o) { <option [value]="o">{{ enumLabel('callOutcome', o) }}</option> }
              </select></label>
          }
          @if (modal.type === 'emails') {
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.emails.date" /></label>
              <label><span class="field-label">{{ 'nx.tdl.f.direction' | translate }}</span>
                <select class="field" [(ngModel)]="newActivityInput.emails.direction">
                  <option value="sent">{{ 'nx.e.emailDir.sent' | translate }}</option>
                  <option value="received">{{ 'nx.e.emailDir.received' | translate }}</option>
                </select></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.subject' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.emails.subject" /></label>
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.tdl.emails.from' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.emails.from" /></label>
              <label><span class="field-label">{{ 'nx.tdl.emails.to' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.emails.to" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.body' | translate }}</span><textarea class="field" rows="3" [(ngModel)]="newActivityInput.emails.body"></textarea></label>
          }
          @if (modal.type === 'meetings') {
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.meetings.date" /></label>
              <label><span class="field-label">{{ 'nx.tdl.f.time' | translate }}</span><input class="field num" type="text" [(ngModel)]="newActivityInput.meetings.time" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.title' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.meetings.title" /></label>
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.type' | translate }}</span>
                <select class="field" [(ngModel)]="newActivityInput.meetings.type">
                  @for (m of meetingTypes; track m) { <option [value]="m">{{ enumLabel('meetingType', m) }}</option> }
                </select></label>
              <label><span class="field-label">{{ 'nx.tdl.meetings.location' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.meetings.location" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.attendees' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.meetings.attendees" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.summary' | translate }}</span><textarea class="field" rows="2" [(ngModel)]="newActivityInput.meetings.summary"></textarea></label>
          }
          @if (modal.type === 'recordings') {
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.recordings.date" /></label>
              <label><span class="field-label">{{ 'nx.tdl.rec.duration' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.recordings.duration" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.title' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.recordings.title" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.meetingLink' | translate }}</span><input class="field" type="text" dir="ltr" [(ngModel)]="newActivityInput.recordings.meetingLink" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.recordingLink' | translate }}</span><input class="field" type="text" dir="ltr" [(ngModel)]="newActivityInput.recordings.recordingLink" /></label>
          }
          @if (modal.type === 'notes') {
            <div class="grid grid-cols-2 gap-3">
              <label><span class="field-label">{{ 'nx.col.date' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.notes.date" /></label>
              <label><span class="field-label">{{ 'nx.tdl.f.author' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.notes.author" /></label>
            </div>
            <label><span class="field-label">{{ 'nx.tdl.f.content' | translate }}</span><textarea class="field" rows="4" [(ngModel)]="newActivityInput.notes.content"></textarea></label>
          }
          @if (modal.type === 'followups') {
            <label><span class="field-label">{{ 'nx.tdl.f.dueDate' | translate }}</span><input class="field num" type="date" [(ngModel)]="newActivityInput.followups.dueDate" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.title' | translate }}</span><input class="field" type="text" [placeholder]="'nx.tdl.f.fuPlaceholder' | translate" [(ngModel)]="newActivityInput.followups.title" /></label>
            <label><span class="field-label">{{ 'nx.tdl.f.assignedTo' | translate }}</span><input class="field" type="text" [(ngModel)]="newActivityInput.followups.assignedTo" /></label>
          }
        </div>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn btn-surface" (click)="addActivityModalOpen.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveActivityEntry()">{{ 'nx.common.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- Create PO Modal -->
    @if (poModalOpen()) {
      <app-dialog [open]="true" [width]="860" [title]="'nx.tdl.po.title' | translate" [subtitle]="('nx.tdl.po.linked' | translate) + ' ' + (selectedDealForPO()?.title || '')"
        [closeLabel]="'nx.common.close' | translate" (closed)="poModalOpen.set(false); clearPoLocalState()">
        <div class="card grid gap-4 p-4">
          <div>
            <div class="mb-1.5 flex items-center justify-between gap-2">
              <span class="field-label mb-0" id="tdl-po-vendor">{{ 'nx.tdl.po.vendor' | translate }}</span>
              <button type="button" class="btn btn-white btn-sm" (click)="showNewVendorForm.set(!showNewVendorForm())">
                {{ (showNewVendorForm() ? 'nx.tdl.po.selectExisting' : 'nx.tdl.po.newVendor') | translate }}
              </button>
            </div>
            @if (showNewVendorForm()) {
              <div class="grid grid-cols-2 gap-3">
                <input class="field" type="text" [(ngModel)]="newVendorData.name" [placeholder]="'nx.tdl.po.vendorName' | translate" [attr.aria-label]="'nx.tdl.po.vendorName' | translate" />
                <input class="field" type="email" dir="ltr" [(ngModel)]="newVendorData.email" [placeholder]="'nx.col.email' | translate" [attr.aria-label]="'nx.col.email' | translate" />
                <input class="field num" type="text" dir="ltr" [(ngModel)]="newVendorData.phone" [placeholder]="'nx.col.phone' | translate" [attr.aria-label]="'nx.col.phone' | translate" />
                <input class="field" type="text" [(ngModel)]="newVendorData.city" [placeholder]="'nx.col.city' | translate" [attr.aria-label]="'nx.col.city' | translate" />
              </div>
            } @else {
              <select class="field" aria-labelledby="tdl-po-vendor" [ngModel]="selectedVendorId()" (ngModelChange)="selectedVendorId.set($event)">
                @for (v of state.vendors(); track v.id) {
                  <option [value]="v.id">{{ v.name }}</option>
                }
              </select>
            }
          </div>

          <label><span class="field-label">{{ 'nx.tdl.po.deliveryDate' | translate }}</span><input class="field num" type="date" [(ngModel)]="newPoDeliveryDate" /></label>

          <div>
            <span class="field-label">{{ 'nx.tdl.po.lineItems' | translate }}</span>
            <div class="grid gap-2">
              @for (line of poLines(); track $index) {
                <div class="grid grid-cols-12 items-center gap-2">
                  <input class="field col-span-12 min-[768px]:col-span-4" [(ngModel)]="line.item" [placeholder]="'nx.tdl.po.item' | translate" [attr.aria-label]="'nx.tdl.po.item' | translate" />
                  <input class="field num col-span-3 text-center min-[768px]:col-span-2" type="number" [(ngModel)]="line.qty" [placeholder]="'nx.tdl.po.qty' | translate" [attr.aria-label]="'nx.tdl.po.qty' | translate" />
                  <input class="field num col-span-4 text-end min-[768px]:col-span-3" type="number" [(ngModel)]="line.unitPrice" [placeholder]="'nx.tdl.po.unitPrice' | translate" [attr.aria-label]="'nx.tdl.po.unitPrice' | translate" />
                  <select class="field col-span-4 min-[768px]:col-span-2" [(ngModel)]="line.type" [attr.aria-label]="'nx.col.type' | translate">
                    @for (t of poLineTypes; track t) { <option [value]="t">{{ enumLabel('poLineType', t) }}</option> }
                  </select>
                  <button type="button" class="btn btn-white btn-icon btn-sm col-span-1 w-8" (click)="removePoLine($index)" [attr.aria-label]="'nx.tdl.po.removeLine' | translate"><app-icon name="delete" [size]="16" /></button>
                </div>
              }
            </div>
            <button type="button" class="btn btn-white btn-sm mt-2" (click)="addPoLineItem()"><app-icon name="add_circle" [size]="16" /> {{ 'nx.tdl.po.addLine' | translate }}</button>
          </div>
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span class="text-[13px] text-secondary">{{ 'nx.tdl.po.total' | translate }}: <strong class="num text-black">{{ formatCurrency(getPoTotal()) }}</strong></span>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-surface" (click)="poModalOpen.set(false); clearPoLocalState()">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" class="btn btn-surface" (click)="saveDraftPO()">{{ 'nx.tdl.po.saveDraft' | translate }}</button>
            <button type="button" class="btn btn-black" (click)="savePurchaseOrder()">{{ 'nx.tdl.po.send' | translate }}</button>
          </div>
        </div>
      </app-dialog>
    }

    <!-- Assign Task Modal -->
    @if (assignTaskModalOpen(); as ctx) {
      <app-dialog [open]="true" [width]="520" [title]="'nx.tdl.assignTask' | translate" [subtitle]="('nx.tdl.task.for' | translate) + ' ' + ctx.entityTitle"
        [closeLabel]="'nx.common.close' | translate" (closed)="assignTaskModalOpen.set(null)">
        <div class="card grid gap-3 p-4">
          <label><span class="field-label">{{ 'nx.tdl.task.title' | translate }}</span><input class="field" type="text" [(ngModel)]="assignTaskData.title" [placeholder]="'nx.tdl.task.titlePlaceholder' | translate" /></label>
          <label><span class="field-label">{{ 'nx.col.description' | translate }}</span><textarea class="field" rows="2" [(ngModel)]="assignTaskData.description"></textarea></label>
          <label><span class="field-label">{{ 'nx.tdl.task.team' | translate }}</span>
            <select class="field" [(ngModel)]="assignTaskData.assignedTeamId">
              <option value="">{{ 'nx.tdl.task.unassigned' | translate }}</option>
              @for (team of state.teams(); track team.id) {
                <option [value]="team.id">{{ team.name }}</option>
              }
            </select></label>
          <div>
            <span class="field-label">{{ 'nx.tdl.f.assignedTo' | translate }}</span>
            <app-user-picker [(value)]="assignTaskData.assignedToUserId" [placeholder]="'nx.tdl.task.select' | translate" />
          </div>
        </div>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn btn-surface" (click)="assignTaskModalOpen.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveAssignTask()">{{ 'nx.tdl.task.create' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class DealDetailComponent {
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  private i18n = inject(TranslationService);

  canWriteDeal(): boolean { return this.state.hasAuthority('DEALS_WRITE'); }
  canCreatePO(): boolean { return this.state.hasAuthority('PURCHASE_ORDERS_CREATE'); }
  canCreateTask(): boolean { return this.state.hasAuthority('TASKS_CREATE'); }
  canWriteDealActivity(): boolean { return this.state.hasAuthority('DEAL_ACTIVITIES_WRITE'); }
  canCreateDealActivity(): boolean { return this.state.hasAuthority('DEAL_ACTIVITIES_CREATE'); }

  dealId = signal<string | null>(null);
  private fetchedDeal = signal<Deal | null>(null);

  deal = computed(() => {
    const id = this.dealId();
    if (!id) return null;
    return this.state.deals().find(d => d.id === id) || this.fetchedDeal();
  });

  async deleteDeal(deal: Deal) {
    if (!this.state.hasAuthority('DEALS_DELETE')) return;
    if (await this.confirmDialog.ask({ title: this.i18n.t('nx.tdl.del.title'), message: this.i18n.t('nx.tdl.del.message', { title: deal.title }), confirmLabel: this.i18n.t('nx.tdl.del.button'), danger: true })) {
      this.state.deleteDeal(deal.id);
      this.router.navigate(['/sales']);
    }
  }

  // Activity Hub
  activeDealTabs = signal<Record<string, string>>({});
  addActivityModalOpen = signal<{ dealId: string; type: 'calls' | 'emails' | 'meetings' | 'recordings' | 'notes' | 'followups' } | null>(null);
  selectedCalendarDay = signal<Record<string, number>>({});

  calendarDays = Array.from({ length: 30 }, (_, i) => i + 1);
  calendarHeaders = ['nx.tdl.cal.mon', 'nx.tdl.cal.tue', 'nx.tdl.cal.wed', 'nx.tdl.cal.thu', 'nx.tdl.cal.fri', 'nx.tdl.cal.sat', 'nx.tdl.cal.sun'];

  private todayStr = new Date().toISOString().split('T')[0];

  newActivityInput = {
    calls: { date: this.todayStr, duration: 15, callerName: '', summary: '', outcome: 'Interested' },
    emails: { date: this.todayStr, from: '', to: '', subject: '', body: '', direction: 'sent' as const },
    meetings: { date: this.todayStr, time: '10:00', title: '', type: 'teams' as const, attendees: '', location: this.i18n.t('nx.tdl.d.teamsMeeting'), summary: '' },
    recordings: { date: this.todayStr, title: '', meetingLink: '', recordingLink: '', duration: this.i18n.t('nx.tdl.d.duration') },
    notes: { date: this.todayStr, author: '', content: '' },
    followups: { dueDate: this.todayStr, title: '', assignedTo: '' }
  };

  // Assign Task
  assignTaskModalOpen = signal<{ entityType: 'deal'; entityId: string; entityTitle: string } | null>(null);
  assignTaskData = {
    title: '',
    description: '',
    assignedTeamId: '',
    assignedToUserId: ''
  };

  // PO Modal
  poModalOpen = signal(false);
  selectedDealForPO = signal<Deal | null>(null);
  showNewVendorForm = signal(false);
  selectedVendorId = signal<string>('');
  newVendorData = { name: '', email: '', phone: '', city: 'Casablanca' };
  poLines = signal<{ item: string; qty: number; unitPrice: number; type: 'software' | 'hardware' | 'service' }[]>([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
  newPoDeliveryDate = '';

  constructor() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('dealId');
      this.dealId.set(id);
      this.activeDealTabs.set({});
      if (id) {
        this.api.getDeal(id).subscribe({
          next: (d) => this.fetchedDeal.set(d),
          error: () => { /* the not-found state shows */ }
        });
      }
    });
    this.state.loadDeals();
    this.state.loadPartners();
    this.state.loadProposals();
    this.state.loadTasks();
  }

  getPartnerName(id: string) {
    return this.state.partners().find(p => p.id === id)?.name || this.t('nx.tdl.unknown');
  }

  getProposalTitle(id?: string) {
    return this.state.proposals().find(p => p.id === id)?.title || this.t('nx.tdl.na');
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  hasPOForDeal(dealId: string) {
    return this.state.purchaseOrders().some(po => po.dealId === dealId);
  }

  // Activity Hub
  getDealTab(dealId: string): string {
    return this.activeDealTabs()[dealId] || 'calls';
  }

  setDealTab(dealId: string, tab: string): void {
    this.activeDealTabs.update(tabs => ({ ...tabs, [dealId]: tab }));
  }

  toggleFollowUpStatus(dealId: string, followUpId: string, currentStatus: string): void {
    if (!this.canWriteDealActivity()) return;
    const nextStatus = currentStatus === 'done' ? 'pending' : 'done';
    this.state.updateFollowUpStatus(dealId, followUpId, nextStatus);
  }

  openAddActivityModal(dealId: string, type: 'calls' | 'emails' | 'meetings' | 'recordings' | 'notes' | 'followups') {
    if (!this.canCreateDealActivity()) return;
    this.addActivityModalOpen.set({ dealId, type });
    const me = this.state.currentUser()?.name || this.state.users().find(u => u.team === 'Sales')?.name || this.i18n.t('nx.tdl.d.currentUser');
    const myEmail = this.state.currentUser()?.email || '';
    const currentDeal = this.deal();
    const clientEmail = currentDeal?.contactEmail || '';
    const today = new Date().toISOString().split('T')[0];

    this.newActivityInput = {
      calls: { date: today, duration: 15, callerName: me, summary: '', outcome: 'Interested' },
      emails: { date: today, from: myEmail, to: clientEmail, subject: this.i18n.t('nx.tdl.d.followUp') + ' ' + (currentDeal?.title || ''), body: '', direction: 'sent' },
      meetings: { date: today, time: '10:00', title: '', type: 'teams', attendees: me, location: this.i18n.t('nx.tdl.d.teamsMeeting'), summary: '' },
      recordings: { date: today, title: this.i18n.t('nx.tdl.d.recording'), meetingLink: '', recordingLink: '', duration: this.i18n.t('nx.tdl.d.duration') },
      notes: { date: today, author: me, content: '' },
      followups: { dueDate: today, title: '', assignedTo: me }
    };
  }

  saveActivityEntry() {
    if (!this.canCreateDealActivity()) return;
    const modal = this.addActivityModalOpen();
    if (!modal) return;

    const { dealId, type } = modal;
    if (type === 'calls') {
      this.state.addCallLog(dealId, { ...this.newActivityInput.calls });
    } else if (type === 'emails') {
      this.state.addEmailLog(dealId, { ...this.newActivityInput.emails });
    } else if (type === 'meetings') {
      const atts = this.newActivityInput.meetings.attendees.split(',').map(s => s.trim()).filter(Boolean);
      this.state.addMeeting(dealId, { ...this.newActivityInput.meetings, attendees: atts });
    } else if (type === 'recordings') {
      this.state.addRecording(dealId, { ...this.newActivityInput.recordings });
    } else if (type === 'notes') {
      this.state.addNote(dealId, { ...this.newActivityInput.notes });
    } else if (type === 'followups') {
      this.state.addFollowUp(dealId, { ...this.newActivityInput.followups, status: 'pending' });
    }

    this.addActivityModalOpen.set(null);
  }

  selectCalendarDay(dealId: string, day: number): void {
    this.selectedCalendarDay.update(days => ({ ...days, [dealId]: day }));
  }

  getSelectedCalendarDay(dealId: string): number {
    return this.selectedCalendarDay()[dealId] || 15;
  }

  isSelectedCalendarDay(dealId: string, day: number): boolean {
    return this.getSelectedCalendarDay(dealId) === day;
  }

  hasEventsOnDay(deal: Deal, day: number): boolean {
    if (!deal.activityLog?.meetings) return false;
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-`;
    const dateStr = prefix + String(day).padStart(2, '0');
    return deal.activityLog.meetings.some((m: Meeting) => m.date === dateStr);
  }

  getEventsOnDay(deal: Deal, day: number): Meeting[] {
    if (!deal.activityLog?.meetings) return [];
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-`;
    const dateStr = prefix + String(day).padStart(2, '0');
    return deal.activityLog.meetings.filter((m: Meeting) => m.date === dateStr);
  }

  // PO helpers
  addPoLineItem() {
    this.poLines.update(lines => [...lines, { item: '', qty: 1, unitPrice: 0, type: 'software' }]);
  }

  removePoLine(index: number) {
    this.poLines.update(lines => lines.filter((_, i) => i !== index));
  }

  getPoTotal(): number {
    return this.poLines().reduce((acc, line) => acc + (line.qty * line.unitPrice), 0);
  }

  openCreatePOModal(deal: Deal) {
    if (!this.canCreatePO()) return;
    this.selectedDealForPO.set(deal);
    this.selectedVendorId.set(this.state.vendors()[0]?.id || '');
    this.showNewVendorForm.set(false);

    if (deal.orderLines && deal.orderLines.length > 0) {
      this.poLines.set(deal.orderLines.map(l => ({
        item: l.product,
        qty: l.qty,
        unitPrice: Math.round(l.unitPrice * 0.7),
        type: 'software' as const
      })));
    } else {
      this.poLines.set([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
    }

    this.newPoDeliveryDate = '';
    this.poModalOpen.set(true);
  }

  savePurchaseOrder() {
    if (!this.canCreatePO()) return;
    const deal = this.selectedDealForPO();
    if (!deal) return;

    this.resolvePOVendorId((vendorId) => {
      if (!vendorId) return;

      const totalAmount = this.getPoTotal();

      this.state.addPurchaseOrder({
        dealId: deal.id,
        vendorId: vendorId,
        amount: totalAmount,
        status: 'Sent',
        deliveryDate: this.newPoDeliveryDate || undefined,
        sentVia: 'Email via CRM',
        lines: this.poLines().map(line => ({
          product: line.item,
          qty: line.qty,
          cost: line.unitPrice,
          type: line.type
        }))
      });

      this.state.updateDealStage(deal.id, 'Confirmed');

      this.clearPoLocalState();
      this.poModalOpen.set(false);
    });
  }

  saveDraftPO() {
    if (!this.canCreatePO()) return;
    const deal = this.selectedDealForPO();
    if (!deal) return;

    this.resolvePOVendorId((vendorId) => {
      if (!vendorId) return;

      const totalAmount = this.getPoTotal();

      this.state.addPurchaseOrder({
        dealId: deal.id,
        vendorId: vendorId,
        amount: totalAmount,
        status: 'Draft',
        deliveryDate: this.newPoDeliveryDate || undefined,
        lines: this.poLines().map(line => ({
          product: line.item,
          qty: line.qty,
          cost: line.unitPrice,
          type: line.type
        }))
      });

      this.clearPoLocalState();
      this.poModalOpen.set(false);
    });
  }

  private resolvePOVendorId(onResolved: (vendorId: string | null) => void): void {
    const vendorId = this.selectedVendorId();
    if (this.showNewVendorForm()) {
      if (this.newVendorData.name.trim()) {
        this.state.createPartnerAwaitingId({
          name: this.newVendorData.name,
          type: 'Vendor',
          email: this.newVendorData.email,
          phone: this.newVendorData.phone,
          city: this.newVendorData.city,
          comments: 'Created inline from PO generation.'
        }, (id) => {
          this.selectedVendorId.set(id);
          this.showNewVendorForm.set(false);
          onResolved(id);
        });
      } else {
        onResolved(null);
      }
      return;
    }
    onResolved(vendorId || null);
  }

  clearPoLocalState() {
    this.poLines.set([{ item: '', qty: 1, unitPrice: 0, type: 'software' }]);
    this.selectedVendorId.set('');
    this.showNewVendorForm.set(false);
    this.newVendorData = { name: '', email: '', phone: '', city: 'Casablanca' };
    this.newPoDeliveryDate = '';
    this.selectedDealForPO.set(null);
  }

  // Assign Task
  openAssignTaskModal(entityId: string, entityTitle: string) {
    if (!this.canCreateTask()) return;
    this.assignTaskData = {
      title: '',
      description: '',
      assignedTeamId: '',
      assignedToUserId: ''
    };
    this.assignTaskModalOpen.set({ entityType: 'deal', entityId, entityTitle });
  }

  saveAssignTask() {
    if (!this.canCreateTask()) return;
    const ctx = this.assignTaskModalOpen();
    if (!ctx || !this.assignTaskData.title.trim() || !this.assignTaskData.assignedToUserId) return;

    this.state.addTask({
      title: this.assignTaskData.title.trim(),
      description: this.assignTaskData.description.trim() || undefined,
      assignedTeamId: this.assignTaskData.assignedTeamId || undefined,
      assignedToUserId: this.assignTaskData.assignedToUserId,
      assignedByUserId: this.state.currentUserId(),
      status: 'Pending',
      relatedEntityType: 'DEAL',
      relatedEntityId: ctx.entityId
    });

    this.assignTaskModalOpen.set(null);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private t = (key: string, params?: Record<string, string | number>): string => { this.i18n.currentLang(); return this.i18n.t(key, params); };
  private advancesPanel = viewChild(AdvancesPanelComponent);
  private missionsPanel = viewChild(DealMissionsPanelComponent);
  private deliveryPanel = viewChild(DeliveryNotesPanelComponent);

  callOutcomes = ['Interested', 'Follow-up', 'Not Interested'];
  meetingTypes = ['teams', 'demo', 'physical'];
  poLineTypes = ['software', 'hardware', 'service'];

  /** Label of an enum value; a value the dictionaries do not know is shown as it is stored. */
  enumLabel(group: string, value: string | undefined): string {
    if (!value) return this.t('nx.tdl.na');
    const key = `nx.e.${group}.${String(value).replace(/[^A-Za-z0-9]/g, '')}`;
    const label = this.t(key);
    return label === key ? value : label;
  }

  /** The hero shows the amount's digits; its currency code goes to the grey trailing text. */
  amountFigure(amount: number): string { return this.amountParts(amount).filter(p => p.type !== 'currency').map(p => p.value).join('').trim(); }
  amountUnit(amount: number): string { return this.amountParts(amount).find(p => p.type === 'currency')?.value ?? ''; }
  private amountParts(amount: number): Intl.NumberFormatPart[] {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).formatToParts(amount || 0);
  }

  /** "Name · date" of who created the deal (bento-crm's created-by badge). */
  createdLine(deal: Deal): string {
    const who = this.state.users().find(u => u.id === deal.createdBy)?.displayName || deal.createdBy || this.t('nx.tdl.unknown');
    const at = new Date(deal.createdAt);
    const when = isNaN(at.getTime()) ? deal.createdAt : at.toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' });
    return `${who} · ${when}`;
  }

  hubTabs = computed<SegOption[]>(() => {
    const log = this.deal()?.activityLog;
    return [
      { value: 'calls', label: this.t('nx.tdl.tab.calls'), count: log?.calls?.length || 0 },
      { value: 'emails', label: this.t('nx.tdl.tab.emails'), count: log?.emails?.length || 0 },
      { value: 'meetings', label: this.t('nx.tdl.tab.meetings'), count: log?.meetings?.length || 0 },
      { value: 'recordings', label: this.t('nx.tdl.tab.recordings'), count: log?.recordings?.length || 0 },
      { value: 'notes', label: this.t('nx.tdl.tab.notes'), count: log?.notes?.length || 0 },
      { value: 'followups', label: this.t('nx.tdl.tab.followups'), count: log?.followUps?.length || 0 },
      { value: 'calendar', label: this.t('nx.tdl.tab.calendar') },
    ];
  });

  outcomeTone(outcome: string): string {
    return outcome === 'Interested' ? 'chip-pos' : outcome === 'Follow-up' ? 'chip-neutral text-conf-mid' : 'chip-neutral';
  }

  /** The four read-only blocks; an empty value shows the "N/A" of bento-crm. */
  facts(deal: Deal): DealFactBlock[] {
    const na = this.t('nx.tdl.na');
    const v = (s?: string): string => s || na;
    return [
      { title: 'nx.tdl.b.identification', rows: [
        { label: 'nx.tdl.b.orderNumber', value: v(deal.orderNumber), num: true }, { label: 'nx.tdl.b.dealNumber', value: v(deal.dealNumber), num: true },
        { label: 'nx.tdl.b.orderDate', value: v(deal.orderDate), num: true }, { label: 'nx.tdl.b.reqDelivery', value: v(deal.requestedDeliveryDate), num: true },
        { label: 'nx.tdl.b.orderStatus', value: v(deal.orderStatus), chip: true },
      ] },
      { title: 'nx.tdl.b.customer', rows: [
        { label: 'nx.tdl.b.account', value: v(deal.customerAccount) }, { label: 'nx.tdl.b.contact', value: v(deal.contactPerson) },
        { label: 'nx.col.email', value: v(deal.contactEmail) }, { label: 'nx.col.phone', value: v(deal.contactPhone), num: true },
        { label: 'nx.tdl.b.billing', value: v(deal.billingAddress), wide: true }, { label: 'nx.tdl.b.delivery', value: v(deal.deliveryAddress), wide: true },
      ] },
      { title: 'nx.tdl.b.sales', rows: [
        { label: 'nx.tdl.b.salesPerson', value: v(deal.salesPerson) }, { label: 'nx.tdl.b.region', value: v(deal.salesRegion) },
        { label: 'nx.tdl.b.currency', value: deal.currency || 'MAD' }, { label: 'nx.tdl.b.paymentTerms', value: v(deal.paymentTerms) },
        { label: 'nx.tdl.b.total', value: this.formatCurrency(deal.orderTotalAmount || deal.amount), num: true },
      ] },
      { title: 'nx.tdl.b.vendor', rows: [
        { label: 'nx.tdl.b.vendorAccount', value: v(deal.vendorAccount) }, { label: 'nx.tdl.b.poRef', value: v(deal.purchaseOrderRef), num: true },
        { label: 'nx.tdl.b.warehouse', value: v(deal.warehouseAddress) }, { label: 'nx.tdl.b.transport', value: v(deal.transportationService) },
      ] },
    ];
  }

  /** The deal on screen, for a voice action. */
  private openDeal(): Deal {
    const d = this.deal();
    if (!d) throw new VoiceError('nx.voice.notFound', { name: this.t('nx.col.deal') });
    return d;
  }

  /** Opens the activity form of a kind and, when something was dictated, fills its main field and saves. */
  private voiceLog(kind: ActivityKind, text?: string): void {
    const d = this.openDeal();
    this.setDealTab(d.id, kind);
    this.openAddActivityModal(d.id, kind);
    if (!text || !this.addActivityModalOpen()) return;
    const input = this.newActivityInput;
    if (kind === 'calls') input.calls.summary = text;
    else if (kind === 'emails') input.emails.body = text;
    else if (kind === 'meetings') input.meetings.title = text;
    else if (kind === 'recordings') input.recordings.title = text;
    else if (kind === 'notes') input.notes.content = text;
    else input.followups.title = text;
    // A recording needs its two links, an email its subject and addresses: those forms stay open for review.
    if (kind === 'calls' || kind === 'meetings' || kind === 'notes' || kind === 'followups') this.saveActivityEntry();
  }

  // Voice commands of this page (voice/commands/deals.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'deal.tab': tab => { const d = this.openDeal(); this.setDealTab(d.id, String(tab)); },
    'deal.confirm': () => {
      const d = this.openDeal();
      if (d.stage !== 'New' || !this.canWriteDeal()) throw new VoiceError('nx.tdl.voice.notNew');
      this.state.updateDealStage(d.id, 'Confirmed');
    },
    'deal.delete': () => this.deleteDeal(this.openDeal()),
    'deal.log.form': kind => this.voiceLog(String(kind) as ActivityKind),
    'deal.log': (kind, text) => this.voiceLog(String(kind) as ActivityKind, String(text)),
    'deal.followup.toggle': (title, done) => {
      const d = this.openDeal();
      const said = String(title).trim().toLowerCase();
      const list = d.activityLog?.followUps ?? [];
      const hit = list.find(f => f.title.toLowerCase() === said) ?? list.find(f => f.title.toLowerCase().includes(said));
      if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(title) });
      this.setDealTab(d.id, 'followups');
      if ((hit.status === 'done') !== !!done) this.toggleFollowUpStatus(d.id, hit.id, hit.status);
    },
    'deal.calendar.day': day => {
      const d = this.openDeal();
      const n = Number(day);
      if (!Number.isInteger(n) || n < 1 || n > 30) throw new VoiceError('nx.tdl.voice.noDay');
      this.setDealTab(d.id, 'calendar');
      this.selectCalendarDay(d.id, n);
    },
    'deal.po.form': () => {
      const d = this.openDeal();
      if (this.hasPOForDeal(d.id)) throw new VoiceError('nx.tdl.voice.hasPo');
      this.openCreatePOModal(d);
    },
    'deal.po.line': () => { if (!this.poModalOpen()) throw new VoiceError('nx.tdl.voice.noPoForm'); this.addPoLineItem(); },
    'deal.po.save': mode => {
      if (!this.poModalOpen()) throw new VoiceError('nx.tdl.voice.noPoForm');
      if (mode === 'draft') this.saveDraftPO(); else this.savePurchaseOrder();
    },
    'deal.task.form': title => {
      const d = this.openDeal();
      this.openAssignTaskModal(d.id, d.title);
      if (title) this.assignTaskData.title = String(title);
    },
    'deal.advance.form': () => {
      this.openDeal();
      const panel = this.advancesPanel();
      if (!panel || !panel.canCreate() || !panel.partnerId()) throw new VoiceError('nx.tdl.voice.noRight');
      panel.open.set(true);
    },
    'deal.deliveryNote.create': () => {
      this.openDeal();
      const panel = this.deliveryPanel();
      if (!panel || !panel.canRead() || !panel.canWrite()) throw new VoiceError('nx.tdl.voice.noRight');
      panel.create();
    },
    'deal.mission.create': () => {
      this.openDeal();
      const panel = this.missionsPanel();
      if (!panel || !panel.canRead() || !panel.canWrite()) throw new VoiceError('nx.tdl.voice.noRight');
      if (!panel.loaded() || panel.missions().length) throw new VoiceError('nx.tdl.voice.hasMission');
      panel.create();
    },
  }));
}
