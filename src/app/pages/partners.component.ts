import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, inject, signal, computed, effect } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Lead, LeadActivity, LeadAttachment, CrmUser } from '../services/crm-state.service';
import { PartnersService, Partner } from '../services/domains/partners.service';
import { ApiService } from '../services/api.service';
import { ToastService } from '../services/toast.service';
import { TranslationService } from '../services/translation.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { csvCell } from '../shared/csv.util';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { DialogComponent } from '../kit/dialog.component';
import { DrawerComponent } from '../kit/drawer.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyComponent } from '../kit/pending.component';
import { LedgerPartnerGroupsComponent } from './ledger/ledger-partner-groups.component';
import { ImportLeadsComponent } from './partners/import-leads.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

import { buildLeadFacts, LeadFactBlock } from './partners/lead-facts';

/** Customers tab: the partner directory (customers, leads and prospects, suppliers). Logic carried over from bento-crm. */
@Component({
  selector: 'app-partners',
  imports: [FormsModule, TranslatePipe, TrashButtonComponent, PageComponent, KpiCardComponent, SegmentedComponent, PaginatorComponent, DialogComponent, DrawerComponent, AvatarComponent, IconComponent, EmptyComponent,
    LedgerPartnerGroupsComponent, ImportLeadsComponent],
  template: `
    <app-page [label]="hero().label" [figure]="hero().figure" [trailing]="hero().trailing" [action]="canCreate() ? hero().action : ''" [action2]="canCreate() ? hero().action2 : ''" [loading]="state.partnersLoading()"
      (act)="isLeadScope() ? openAddLeadModal() : openCreateModal()" (act2)="openCreateModal('Prospect')">

      @if (state.partnersError(); as err) {
        <p class="card mb-2 flex items-center gap-2 px-5 py-3 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" /> {{ 'nx.p.loadFailed' | translate }}</p>
      }

      <!-- Leads and prospects share the Leads pill. -->
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2 empty:hidden">
        @if (activeTab() === 'Lead' || activeTab() === 'Prospect') {
          <app-segmented class="w-[min(360px,100%)]" [options]="leadTabs()" [value]="activeTab()" (valueChange)="pickTab($event)" />
        }
        <div class="ms-auto flex items-center gap-2">
          @if (activeTab() === 'Lead' && canCreate()) {
            <button type="button" class="btn btn-white" (click)="importOpen.set(true)"><app-icon name="upload_file" [size]="18" /> {{ 'nx.p.import' | translate }}</button>
          }
          <app-trash-button type="partners" (restored)="trashRestored()" />
        </div>
      </div>

      @if (state.partnersLoading()) {
        <div class="card grid gap-2 p-5" aria-busy="true">@for (i of [1,2,3,4,5,6]; track i) { <div class="skeleton h-10"></div> }</div>
      } @else if (activeTab() === 'Lead') {
        <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-4">
          <app-kpi-card [value]="'' + totalLeadsCount()" [label]="'nx.p.kpi.total' | translate" />
          <app-kpi-card [value]="'' + qualifiedLeadsCount()" [label]="'nx.p.kpi.qualified' | translate" />
          <app-kpi-card [value]="avgLeadScore() + ' %'" [label]="'nx.p.kpi.score' | translate" />
          <app-kpi-card [value]="conversionRate() + ' %'" [label]="'nx.p.kpi.conversion' | translate" />
        </div>

        <section class="card mt-2 px-3 pb-4 pt-4">
          <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
            <label class="relative block w-[220px] max-w-full">
              <app-icon name="search" [size]="18" class="absolute start-3 top-3 text-faint" />
              <input class="field ps-10" type="search" name="q" [placeholder]="'nx.p.search' | translate" [attr.aria-label]="'nx.p.search' | translate" [ngModel]="searchQuery()" (ngModelChange)="searchQuery.set($event); currentPage.set(1)" />
            </label>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.status' | translate" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event); currentPage.set(1)">
              <option value="">{{ 'nx.p.f.status' | translate }}</option>
              @for (s of leadStatusOptions; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }
            </select>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.priority' | translate" [ngModel]="priorityFilter()" (ngModelChange)="priorityFilter.set($event); currentPage.set(1)">
              <option value="">{{ 'nx.p.f.priority' | translate }}</option>
              @for (s of ['High', 'Medium', 'Low']; track s) { <option [value]="s">{{ en('priority', s) | translate }}</option> }
            </select>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.brand' | translate" [ngModel]="brandFilter()" (ngModelChange)="brandFilter.set($event); currentPage.set(1)">
              <option value="">{{ 'nx.p.f.brand' | translate }}</option>
              @for (b of state.brands(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }
            </select>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.businessType' | translate" [ngModel]="businessTypeFilter()" (ngModelChange)="businessTypeFilter.set($event); currentPage.set(1)">
              <option value="">{{ 'nx.p.f.businessType' | translate }}</option>
              @for (b of state.businessTypes(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }
            </select>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.product' | translate" [ngModel]="interestedProductFilter()" (ngModelChange)="interestedProductFilter.set($event); currentPage.set(1)">
              <option value="">{{ 'nx.p.f.product' | translate }}</option>
              @for (b of state.brands(); track b.id) { <option [value]="b.name">{{ b.name }}</option> }
            </select>
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.owner' | translate" [ngModel]="assigneeFilter()" (ngModelChange)="setAssigneeFilter($event)">
              <option value="">{{ 'nx.p.f.owner' | translate }}</option>
              <option value="NONE">{{ 'nx.p.unassigned' | translate }}</option>
              @for (u of state.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
            </select>
            <span class="ms-auto text-[12px] text-secondary num">{{ 'nx.p.showing' | translate: { from: pageStart(), to: pageEnd(), total: filteredLeads().length } }}</span>
          </div>

          @if (selectedLeadIds().size > 0) {
            <div class="card-dark mx-2 mb-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
              <span class="num font-semibold">{{ 'nx.p.selected' | translate: { n: selectedLeadIds().size } }}</span>
              <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.owner' | translate" (change)="bulkAssignLeadOwner($event)">
                <option value="">{{ 'nx.p.bulk.owner' | translate }}</option>
                @for (u of state.assignableMembers(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
              </select>
              <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.stage' | translate" (change)="bulkChangeLeadStage($event)">
                <option value="">{{ 'nx.p.bulk.stage' | translate }}</option>
                @for (s of leadStatusOptions; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }
              </select>
              <button type="button" class="btn btn-white btn-sm" (click)="bulkExportLeads()"><app-icon name="download" [size]="16" /> {{ 'nx.p.bulk.export' | translate }}</button>
              <button type="button" class="btn btn-sm bg-dark-2 text-white" (click)="clearLeadSelection()">{{ 'nx.p.bulk.clear' | translate }}</button>
            </div>
          }

          <div class="hscroll">
            <table class="ptable min-w-[1080px]">
              <thead><tr>
                <th class="w-8"><input type="checkbox" [checked]="paginatedLeads().length > 0 && selectedLeadIds().size === paginatedLeads().length" (change)="toggleSelectAllLeads($event)" [attr.aria-label]="'nx.p.selectAll' | translate" /></th>
                <th>{{ 'nx.p.col.lead' | translate }}</th><th>{{ 'nx.p.col.company' | translate }}</th><th>{{ 'nx.p.col.qual' | translate }}</th><th>{{ 'nx.col.score' | translate }}</th>
                <th>{{ 'nx.p.col.origin' | translate }}</th><th>{{ 'nx.p.col.owner' | translate }}</th><th>{{ 'nx.col.status' | translate }}</th><th class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (lead of paginatedLeads(); track lead.id) {
                  <tr>
                    <td><input type="checkbox" [checked]="isLeadSelected(lead.id)" (change)="toggleLeadSelect(lead.id, $event)" [attr.aria-label]="lead.name" /></td>
                    <td>
                      <div class="flex items-center gap-3">
                        <app-avatar [name]="lead.name" [size]="34" />
                        <div class="min-w-0">
                          <button type="button" class="flex items-center gap-1.5 border-0 bg-transparent p-0 text-start font-medium" (click)="selectLead(lead)">
                            @if (lead.brandColor) { <span class="size-2 flex-none rounded-full" [style.background]="lead.brandColor" [title]="lead.brandName || ''"></span> }
                            <span class="truncate">{{ lead.name }}</span>
                          </button>
                          <div class="num text-[11px] text-faint">#{{ lead.id.slice(0, 8) }}</div>
                        </div>
                      </div>
                    </td>
                    <td><div>{{ lead.companyName }}</div><div class="text-[11px] text-secondary">{{ lead.company?.city || ('nx.p.noCity' | translate) }}, {{ lead.company?.country || ('nx.p.noCountry' | translate) }}</div></td>
                    <td>
                      @if (canWrite()) {
                        <select class="chip cursor-pointer appearance-none border-0" [class]="qualTone(lead.qualification)" [ngModel]="lead.qualification" (ngModelChange)="onQualificationChange(lead.id, $event)" [attr.aria-label]="'nx.p.col.qual' | translate">
                          @for (q of leadQualificationOptions; track q) { <option [value]="q">{{ en('qual', q) | translate }}</option> }
                        </select>
                      } @else { <span class="chip" [class]="qualTone(lead.qualification)">{{ en('qual', lead.qualification) | translate }}</span> }
                      <div class="mt-1 flex gap-1">
                        <span class="chip" [class]="lead.priority === 'High' ? 'chip-neg' : lead.priority === 'Medium' ? 'chip-axis' : 'chip-neutral'">{{ en('priority', lead.priority) | translate }}</span>
                        <span class="chip" [class]="lead.temperature === 'Hot' ? 'chip-neg' : lead.temperature === 'Warm' ? 'chip-axis' : 'chip-neutral'">{{ en('temp', lead.temperature) | translate }}</span>
                      </div>
                    </td>
                    <td>
                      @if (canWrite() && scoreEditFor() === lead.id) {
                        <div class="flex items-center gap-2">
                          <input type="range" min="0" max="100" step="1" class="w-24" [ngModel]="scoreDraft()" (ngModelChange)="scoreDraft.set($event)" (change)="commitScore(lead.id)" [attr.aria-label]="('nx.col.score' | translate) + ' ' + lead.name" />
                          <span class="num w-7 text-[12px] font-semibold">{{ scoreDraft() }}</span>
                        </div>
                      } @else {
                        <button type="button" class="flex items-center gap-2 border-0 bg-transparent p-0" [disabled]="!canWrite()" (click)="openScoreEditor(lead, $event)" [title]="canWrite() ? ('nx.p.editScore' | translate) : ''">
                          <span class="block h-1.5 w-20 overflow-hidden rounded-full bg-tile"><span class="block h-full rounded-full" [class]="lead.score >= 80 ? 'bg-primary' : lead.score >= 50 ? 'bg-conf-mid' : 'bg-bar-dark'" [style.width.%]="lead.score"></span></span>
                          <span class="num text-[12px] font-semibold">{{ lead.score }}</span>
                        </button>
                      }
                    </td>
                    <td><span class="chip chip-white">{{ lead.origin || lead.campaigns?.[0]?.source || '—' }}</span><div class="mt-1 text-[11px] text-secondary">{{ lead.campaigns?.[0]?.campaign || '—' }}</div></td>
                    <td>
                      @if (canWrite()) {
                        <button type="button" class="flex items-center gap-1.5 border-0 bg-transparent p-0 text-[13px]" (click)="openOwnerMenu(lead, $event)" [title]="'nx.p.assignOwner' | translate">
                          @if (lead.assignedToUserId) { <app-avatar [name]="state.leadOwnerName(lead)" [size]="22" /> } @else { <app-icon name="person" [size]="18" class="text-faint" /> }
                          <span>{{ state.leadOwnerName(lead) || ('nx.p.unassigned' | translate) }}</span><app-icon name="expand_more" [size]="16" class="text-faint" />
                        </button>
                      } @else { <span class="text-secondary">{{ state.leadOwnerName(lead) || ('nx.p.unassigned' | translate) }}</span> }
                    </td>
                    <td>
                      @if (canWrite()) {
                        <select class="chip cursor-pointer appearance-none border-0" [class]="statusTone(lead.status)" [ngModel]="lead.status" (ngModelChange)="onStatusChange(lead.id, $event)" [attr.aria-label]="'nx.col.status' | translate">
                          @for (s of leadStatusOptions; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }
                        </select>
                      } @else { <span class="chip" [class]="statusTone(lead.status)">{{ en('status', lead.status) | translate }}</span> }
                    </td>
                    <td class="t-num">
                      <div class="relative inline-flex items-center gap-1">
                        @if (lead.status !== 'Converted' && canWrite()) {
                          <button type="button" class="btn btn-white btn-sm" (click)="$event.stopPropagation(); toggleConvertMenu(lead.id, $event)" [attr.aria-expanded]="activeConvertMenuId() === lead.id">{{ 'nx.p.convert' | translate }}</button>
                          @if (activeConvertMenuId() === lead.id) {
                            <div class="popover absolute end-10 top-9 z-30 w-[220px] p-1.5 text-start" role="menu">
                              <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="$event.stopPropagation(); convertLeadToProspect(lead); activeConvertMenuId.set(null)"><app-icon name="swap_horiz" [size]="18" /><span class="text-[13px] font-medium">{{ 'nx.p.toProspect' | translate }}</span></button>
                              <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="$event.stopPropagation(); markLeadAsLost(lead); activeConvertMenuId.set(null)"><app-icon name="cancel" [size]="18" /><span class="text-[13px] font-medium">{{ 'nx.p.markLost' | translate }}</span></button>
                            </div>
                          }
                        } @else { <span class="chip chip-pos">{{ en('status', 'Converted') | translate }}</span> }
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="selectLead(lead)" [attr.aria-label]="'nx.p.viewLead' | translate" [title]="'nx.p.viewLead' | translate"><app-icon name="visibility" [size]="16" /></button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="9"><app-empty icon="group" [title]="'nx.p.noLeads' | translate" [text]="'nx.p.noLeadsHint' | translate" /></td></tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginator [total]="filteredLeads().length" [size]="pageSize()" (sizeChange)="pageSize.set($event); currentPage.set(1)" [sizes]="[10, 20, 50]" [page]="currentPage() - 1" (pageChange)="goToPage($event + 1)" />
        </section>

        @if (ownerMenuFor(); as menuLeadId) {
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
          <div class="fixed inset-0 z-40" (click)="closeOwnerMenu()" (window:scroll)="closeOwnerMenu()" (window:resize)="closeOwnerMenu()">
            <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
            <div class="popover fixed max-h-[320px] w-64 overflow-y-auto p-1.5" [style.left.px]="ownerMenuPos().x" [style.top.px]="ownerMenuPos().y" role="menu" (click)="$event.stopPropagation()">
              <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="chooseOwner(menuLeadId, null)"><app-icon name="person_off" [size]="18" /><span class="text-[13px]">{{ 'nx.p.unassigned' | translate }}</span></button>
              @for (u of state.assignableMembers(); track u.id) {
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="chooseOwner(menuLeadId, u.id)">
                  <app-avatar [name]="u.displayName" [size]="24" />
                  <span class="min-w-0 flex-1"><span class="block truncate text-[13px] font-medium">{{ u.displayName }}</span><span class="block truncate text-[11px] text-secondary">{{ memberTeamName(u) }}</span></span>
                  @if (state.isMarketingMember(u)) { <span class="chip chip-axis">{{ 'nx.p.marketing' | translate }}</span> }
                </button>
              } @empty { <p class="px-3 py-2 text-[12px] text-secondary">{{ 'nx.p.noMembers' | translate }}</p> }
            </div>
          </div>
        }
      } @else {
        <!-- Customers, prospects, suppliers -->
        <section class="card px-3 pb-4 pt-4">
          <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
            <app-segmented class="w-[200px]" [options]="views()" [value]="partnerView()" (valueChange)="setView($event)" />
            <select class="field w-auto" [attr.aria-label]="'nx.p.f.owner' | translate" [ngModel]="assigneeFilter()" (ngModelChange)="setAssigneeFilter($event)">
              <option value="">{{ 'nx.p.f.owner' | translate }}</option>
              <option value="NONE">{{ 'nx.p.unassigned' | translate }}</option>
              @for (u of state.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
            </select>
            <span class="ms-auto text-[12px] text-secondary num">{{ filteredPartners().length }} {{ en('type', activeTab()) + (filteredPartners().length === 1 ? '' : '.many') | translate }}</span>
          </div>

          @if (selectedPartnerIds().size > 0) {
            <div class="card-dark mx-2 mb-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
              <span class="num font-semibold">{{ 'nx.p.selected' | translate: { n: selectedPartnerIds().size } }}</span>
              <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.owner' | translate" (change)="bulkAssignPartnerOwner($event)">
                <option value="">{{ 'nx.p.bulk.owner' | translate }}</option>
                @for (u of state.users(); track u.id) { <option [value]="u.displayName">{{ u.displayName }}</option> }
              </select>
              <select class="field h-9 w-auto" [attr.aria-label]="'nx.p.bulk.stage' | translate" (change)="bulkChangePartnerStage($event)">
                <option value="">{{ 'nx.p.bulk.stage' | translate }}</option>
                @for (s of partnerStatusOptions; track s) { <option [value]="s">{{ en('pstatus', s) | translate }}</option> }
              </select>
              <button type="button" class="btn btn-white btn-sm" (click)="bulkExportPartners()"><app-icon name="download" [size]="16" /> {{ 'nx.p.bulk.export' | translate }}</button>
              <button type="button" class="btn btn-sm bg-dark-2 text-white" (click)="clearPartnerSelection()">{{ 'nx.p.bulk.clear' | translate }}</button>
            </div>
          }

          @if (partnerView() === 'table') {
            <div class="hscroll">
              <table class="ptable min-w-[860px]">
                <thead><tr>
                  <th class="w-8"><input type="checkbox" [checked]="paginatedPartners().length > 0 && selectedPartnerIds().size === paginatedPartners().length" (change)="toggleSelectAllPartners($event)" [attr.aria-label]="'nx.p.selectAll' | translate" /></th>
                  <th>{{ en('type', activeTab()) | translate }}</th><th>{{ 'nx.p.col.contact' | translate }}</th><th>{{ 'nx.p.col.owner' | translate }}</th><th>{{ 'nx.col.status' | translate }}</th><th>{{ 'nx.col.created' | translate }}</th><th class="t-num">{{ 'nx.p.col.actions' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (partner of paginatedPartners(); track partner.id) {
                    <tr>
                      <td><input type="checkbox" [checked]="isPartnerSelected(partner.id)" (change)="togglePartnerSelect(partner.id, $event)" [attr.aria-label]="partner.name" /></td>
                      <td>
                        <div class="flex items-center gap-3">
                          <app-avatar [name]="partner.name" [src]="logoOf(partner)" [size]="34" />
                          <div class="min-w-0">
                            @if (partner.type !== 'Vendor' || state.hasAuthority('LEDGER_READ')) {
                              <button type="button" class="block max-w-full truncate border-0 bg-transparent p-0 text-start font-medium" (click)="openPartnerPrimary(partner)">{{ partner.name }}</button>
                            } @else { <span class="block truncate font-medium">{{ partner.name }}</span> }
                            <div class="text-[11px] text-secondary">{{ partner.city || ('nx.p.noCity' | translate) }}</div>
                          </div>
                        </div>
                      </td>
                      <td><div>{{ partner.email || '—' }}</div><div class="num text-[11px] text-secondary">{{ partner.phone }}</div></td>
                      <td class="t-muted">{{ partner.assignedTo ? getUserName(partner.assignedTo) : ('nx.p.unassigned' | translate) }}</td>
                      <td>@if (partner.status) { <span class="chip" [class]="pstatusTone(partner.status)">{{ en('pstatus', partner.status) | translate }}</span> } @else { — }</td>
                      <td class="t-muted text-[12px]">{{ created(partner) }}</td>
                      <td class="t-num">
                        <div class="inline-flex gap-1">
                          @if (partner.type === 'Customer') { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openCustomerCard(partner.id)" [attr.aria-label]="'nx.p.viewCard' | translate" [title]="'nx.p.viewCard' | translate"><app-icon name="visibility" [size]="16" /></button> }
                          @if (partner.type === 'Prospect' && canWrite()) { <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openConvertModal(partner)" [attr.aria-label]="'nx.p.toCustomer' | translate" [title]="'nx.p.toCustomer' | translate"><app-icon name="published_with_changes" [size]="16" /></button> }
                          @if (state.currentUserPermissions().canDeleteRecords) { <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="deletePartner(partner)" [attr.aria-label]="'nx.common.delete' | translate" [title]="'nx.common.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7"><app-empty icon="group" [title]="'nx.p.none' | translate" [text]="'nx.p.noneHint' | translate" /></td></tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="grid gap-1 px-2 min-[720px]:grid-cols-2 min-[1280px]:grid-cols-3">
              @for (partner of paginatedPartners(); track partner.id) {
                <article class="tile-white flex flex-col gap-3 p-5">
                  <div class="flex items-start gap-3">
                    <input type="checkbox" class="mt-2.5" [checked]="isPartnerSelected(partner.id)" (change)="togglePartnerSelect(partner.id, $event)" [attr.aria-label]="partner.name" />
                    <app-avatar [name]="partner.name" [src]="logoOf(partner)" [size]="40" [square]="true" tone="dark" />
                    <div class="min-w-0 flex-1">
                      <h3 class="truncate text-[15px] font-medium">{{ partner.name }}</h3>
                      <p class="mt-1 flex flex-wrap gap-1"><span class="chip" [class]="partner.type === 'Customer' ? 'chip-pos' : partner.type === 'Prospect' ? 'chip-axis' : 'chip-neutral'">{{ en('type', partner.type || activeTab()) | translate }}</span><span class="chip chip-neutral">{{ partner.city || 'Casablanca' }}</span></p>
                    </div>
                  </div>
                  <dl class="grid gap-1 text-[12px]">
                    <div class="flex justify-between gap-3"><dt class="text-secondary">{{ 'nx.col.email' | translate }}</dt><dd class="truncate">{{ partner.email || ('nx.p.na' | translate) }}</dd></div>
                    <div class="flex justify-between gap-3"><dt class="text-secondary">{{ 'nx.p.phone' | translate }}</dt><dd class="num">{{ partner.phone || ('nx.p.na' | translate) }}</dd></div>
                    <div class="flex justify-between gap-3"><dt class="text-secondary">{{ 'nx.col.created' | translate }}</dt><dd class="truncate">{{ created(partner) }}</dd></div>
                  </dl>
                  @if (partner.comments) { <p class="text-[12px] text-secondary">{{ 'nx.p.notes' | translate }}: {{ partner.comments }}</p> }
                  @if (getPartnerInvoices(partner.id); as invoices) {
                    @if (invoices.length) {
                      <div class="tile px-3 py-2">
                        <p class="pb-1 text-[11px] font-medium text-secondary">{{ 'nx.pill.invoices' | translate }}</p>
                        @for (inv of invoices; track inv.id) {
                          <p class="flex items-center justify-between gap-2 py-0.5 text-[12px]"><span class="num text-secondary">#{{ inv.id.slice(0, 8) }}</span><span class="num font-semibold">{{ formatCurrency(inv.amount) }}</span>
                            <span [class]="inv.status === 'Paid' ? 'text-conf-high' : inv.status === 'Overdue' ? 'text-danger' : 'text-secondary'">({{ inv.status }})</span></p>
                        }
                      </div>
                    }
                  }
                  <div class="mt-auto flex items-center gap-1">
                    @if (partner.type === 'Customer') { <button type="button" class="btn btn-surface btn-sm flex-1" (click)="openCustomerCard(partner.id)">{{ 'nx.p.viewCard' | translate }}</button> }
                    @if (partner.type === 'Prospect' && canWrite()) { <button type="button" class="btn btn-surface btn-sm flex-1" (click)="openConvertModal(partner)">{{ 'nx.p.toCustomer' | translate }}</button> }
                    @if (partner.type === 'Vendor' && state.hasAuthority('LEDGER_READ')) { <button type="button" class="btn btn-surface btn-sm flex-1" (click)="openPartnerPrimary(partner)">{{ 'nx.p.statement' | translate }}</button> }
                    @if (state.currentUserPermissions().canDeleteRecords) { <button type="button" class="btn btn-surface btn-icon btn-sm ms-auto w-8 text-danger" (click)="deletePartner(partner)" [attr.aria-label]="'nx.common.delete' | translate"><app-icon name="delete" [size]="16" /></button> }
                  </div>
                </article>
              } @empty {
                <div class="col-span-full"><app-empty icon="group" [title]="'nx.p.none' | translate" [text]="'nx.p.noneHint' | translate" /></div>
              }
            </div>
          }
          @if (filteredPartners().length > 0) {
            <app-paginator [total]="filteredPartners().length" [size]="partnersPageSize()" (sizeChange)="partnersPageSize.set($event)" [sizes]="[20, 50, 100]" [page]="partnersPage() - 1" (pageChange)="partnersPage.set($event + 1)" />
          }
        </section>
      }
    </app-page>

    <!-- Lead panel -->
    <app-drawer [open]="!!selectedLead()" [title]="selectedLead()?.name || ''" [closeLabel]="'nx.common.close' | translate" (closed)="closeDetails()">
      @if (selectedLead(); as lead) {
        <ng-container head><div class="flex flex-wrap items-center gap-3">
          <app-avatar [name]="lead.name" [size]="44" [square]="true" tone="dark" />
          <div class="min-w-0 flex-1"><h2 class="card-title truncate">{{ lead.name }}</h2><p class="card-desc truncate"><span class="num">#{{ lead.id.slice(0, 8) }}</span> • {{ lead.companyName }}</p></div>
          <select class="chip h-8 cursor-pointer appearance-none border-0 px-3" [class]="statusTone(lead.status)" [ngModel]="lead.status" (ngModelChange)="onStatusChange(lead.id, $event)" [attr.aria-label]="'nx.col.status' | translate">
            @for (s of leadStatusOptions; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }
          </select>
          <button type="button" class="btn btn-white btn-sm" (click)="router.navigate(['/partners/lead', lead.id])">{{ 'nx.p.openPage' | translate }}</button>
        </div></ng-container>
      }
      @if (selectedLead(); as lead) {
        <app-segmented [options]="detailTabs()" [value]="activeDetailTab()" (valueChange)="setDetailTab($event)" />

        @switch (activeDetailTab()) {
          @case ('info') {
            @for (block of leadFacts(lead); track block.title) {
              <section class="card-white mt-2 rounded-[14px] px-5 py-4">
                <h3 class="text-[13px] font-semibold">{{ block.title | translate }}</h3>
                <dl class="mt-2 grid gap-x-6 gap-y-2 min-[560px]:grid-cols-2">
                  @for (f of block.rows; track f.label) {
                    <div><dt class="text-[11px] text-secondary">{{ f.label | translate }}</dt>
                      <dd class="text-[13px]">@if (f.href && f.value) { <a class="underline" [href]="f.href" target="_blank" rel="noopener">{{ f.value }}</a> } @else { <span class="inline-flex items-center gap-1.5">@if (f.dot) { <span class="size-2 rounded-full" [style.background]="f.dot"></span> }{{ f.value || '—' }}</span> }</dd></div>
                  }
                </dl>
              </section>
            }
          }
          @case ('activities') {
            <section class="card-white mt-2 rounded-[14px] px-5 py-4">
              <h3 class="text-[13px] font-semibold">{{ 'nx.p.d.potential' | translate }}</h3>
              <dl class="mt-2 grid gap-x-6 gap-y-2 min-[560px]:grid-cols-2">
                <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.product' | translate }}</dt><dd class="text-[13px]">{{ lead.productInterests?.[0]?.product || '—' }}</dd></div>
                <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.solution' | translate }}</dt><dd class="text-[13px]">{{ lead.productInterests?.[0]?.solution || '—' }}</dd></div>
                <div><dt class="text-[11px] text-secondary">{{ 'nx.p.col.origin' | translate }}</dt><dd class="text-[13px]">{{ lead.origin || '—' }}</dd></div>
                <div><dt class="text-[11px] text-secondary">{{ 'nx.p.d.probability' | translate }}</dt><dd class="num text-[13px]">{{ lead.probability || 0 }} %</dd></div>
              </dl>
              <h3 class="mt-4 text-[13px] font-semibold">{{ 'nx.p.d.notes' | translate }}</h3>
              <p class="mt-1 text-[13px] text-secondary">{{ lead.notes || ('nx.p.d.noNotes' | translate) }}</p>
            </section>
            <form class="card-white mt-2 grid gap-3 rounded-[14px] px-5 py-4" (ngSubmit)="submitActivity(lead.id)">
              <h3 class="text-[13px] font-semibold">{{ 'nx.p.d.logTitle' | translate }}</h3>
              <div class="grid grid-cols-2 gap-3">
                <label><span class="field-label">{{ 'nx.col.type' | translate }}</span>
                  <select class="field bg-surface" name="atype" [(ngModel)]="newActivity.type">@for (t of ['Call', 'Email', 'Meeting', 'Note', 'Task']; track t) { <option [value]="t">{{ en('act', t) | translate }}</option> }</select></label>
                <label><span class="field-label">{{ 'nx.p.d.date' | translate }}</span><input class="field num bg-surface" type="date" name="adate" [(ngModel)]="newActivity.date" /></label>
              </div>
              <label><span class="field-label">{{ 'nx.p.d.summary' | translate }}</span><input class="field bg-surface" name="asummary" [(ngModel)]="newActivity.summary" required /></label>
              <label><span class="field-label">{{ 'nx.p.d.details' | translate }}</span><textarea class="field h-auto bg-surface py-2.5" rows="2" name="adetail" [(ngModel)]="newActivity.detail"></textarea></label>
              <div class="flex justify-end"><button type="submit" class="btn btn-black">{{ 'nx.p.d.log' | translate }}</button></div>
            </form>
            <section class="card-white mt-2 rounded-[14px] px-3 py-3">
              <h3 class="px-2 pb-1 text-[13px] font-semibold">{{ 'nx.p.d.timeline' | translate }}</h3>
              @for (a of lead.activities || []; track a.id) {
                <div class="arow"><span class="arow-icon"><app-icon [name]="a.type === 'Call' ? 'call' : a.type === 'Email' ? 'mail' : a.type === 'Meeting' ? 'groups' : a.type === 'Task' ? 'task_alt' : 'sticky_note_2'" [size]="18" /></span>
                  <div class="min-w-0 flex-1"><p class="arow-title">{{ a.summary }}</p>@if (a.detail) { <p class="arow-sub">{{ a.detail }}</p> }<p class="arow-sub">{{ 'nx.p.d.assigned' | translate }}: {{ a.assignedTo || '—' }}</p></div>
                  <div class="text-end"><span class="chip chip-neutral">{{ en('act', a.type) | translate }}</span><p class="arow-age mt-1 num">{{ a.date }}</p></div></div>
              } @empty { <p class="px-2 py-3 text-[12px] text-secondary">{{ 'nx.p.d.noActivity' | translate }}</p> }
            </section>
          }
          @case ('attachments') {
            <section class="card-white mt-2 rounded-[14px] px-5 py-4">
              <label class="btn btn-black cursor-pointer"><app-icon name="upload" [size]="18" /> {{ (uploading() ? 'nx.p.d.uploading' : 'nx.p.d.upload') | translate }}
                <input type="file" class="sr-only" (change)="onFileSelected($event, lead.id)" [disabled]="uploading()" /></label>
              <h3 class="mt-4 text-[13px] font-semibold">{{ 'nx.p.d.files' | translate }}</h3>
              @for (file of lead.attachments || []; track file.id) {
                <div class="arow items-center px-0">
                  <span class="arow-icon"><app-icon name="description" [size]="18" /></span>
                  <div class="min-w-0 flex-1">
                    @if (file.fileId) { <a href="#" class="arow-title block truncate underline" (click)="downloadAttachment($event, file)">{{ file.fileName }}</a> } @else { <p class="arow-title truncate">{{ file.fileName }}</p> }
                    <p class="arow-sub num">{{ file.uploadedAt }} • {{ file.fileSize || ('nx.p.na' | translate) }}</p>
                  </div>
                  <button type="button" class="btn btn-surface btn-icon btn-sm w-8 text-danger" (click)="deleteAttachment(lead.id, file)" [attr.aria-label]="'nx.common.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                </div>
              } @empty { <p class="py-3 text-[12px] text-secondary">{{ 'nx.p.d.noFiles' | translate }}</p> }
            </section>
          }
          @case ('history') {
            <section class="card-white mt-2 rounded-[14px] px-3 py-3">
              <h3 class="px-2 pb-1 text-[13px] font-semibold">{{ 'nx.p.d.historyTitle' | translate }}</h3>
              @for (h of lead.statusHistory || []; track $index) {
                <div class="arow"><span class="arow-icon"><app-icon name="history" [size]="18" /></span>
                  <div class="min-w-0 flex-1"><p class="arow-title">{{ 'nx.p.d.statusTo' | translate }} {{ en('status', h.status) | translate }}</p><p class="arow-sub">{{ 'nx.p.d.changedBy' | translate }}: {{ h.user }}</p></div>
                  <span class="arow-age num">{{ h.timestamp }}</span></div>
              } @empty { <p class="px-2 py-3 text-[12px] text-secondary">{{ 'nx.p.d.noHistory' | translate }}</p> }
            </section>
          }
        }
      }
    </app-drawer>

    <!-- Add lead -->
    <app-dialog [open]="addLeadModalOpen()" [title]="'nx.p.l.title' | translate" [width]="720" [closeLabel]="'nx.common.close' | translate" (closed)="addLeadModalOpen.set(false)">
      <form class="card grid max-h-[70dvh] gap-4 overflow-y-auto p-4" (ngSubmit)="saveLead()">
        <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">1. {{ 'nx.p.l.basic' | translate }}</legend>
          <label><span class="field-label">{{ 'nx.p.l.name' | translate }} *</span><input class="field" name="lname" [(ngModel)]="newLead.name" required /></label>
          <label><span class="field-label">{{ 'nx.p.l.company' | translate }} *</span><input class="field" name="lcompany" [(ngModel)]="newLead.companyName" required /></label>
          <label><span class="field-label">{{ 'nx.col.email' | translate }}</span><input class="field" type="email" name="lemail" [(ngModel)]="newLead.email" /></label>
          <label><span class="field-label">{{ 'nx.p.phone' | translate }}</span><input class="field" name="lphone" [(ngModel)]="newLead.phone" /></label>
        </fieldset>
        <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">2. {{ 'nx.p.l.companyInfo' | translate }}</legend>
          <label><span class="field-label">{{ 'nx.p.l.industry' | translate }}</span><input class="field" name="lindustry" [(ngModel)]="newLead.industry" /></label>
          <label><span class="field-label">{{ 'nx.p.l.size' | translate }}</span><input class="field" name="lsize" [(ngModel)]="newLead.companySize" /></label>
          <label><span class="field-label">{{ 'nx.col.city' | translate }}</span><input class="field" name="lcity" [(ngModel)]="newLead.city" /></label>
          <label><span class="field-label">{{ 'nx.p.l.country' | translate }}</span><input class="field" name="lcountry" [(ngModel)]="newLead.country" /></label>
        </fieldset>
        <fieldset class="grid gap-3 min-[560px]:grid-cols-2"><legend class="field-label col-span-full font-semibold text-black">3. {{ 'nx.p.l.qualification' | translate }}</legend>
          <label><span class="field-label">{{ 'nx.col.status' | translate }}</span><select class="field" name="lstatus" [(ngModel)]="newLead.status">@for (s of leadStatusOptions; track s) { <option [value]="s">{{ en('status', s) | translate }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.p.l.priority' | translate }}</span><select class="field" name="lpriority" [(ngModel)]="newLead.priority">@for (s of ['Low', 'Medium', 'High']; track s) { <option [value]="s">{{ en('priority', s) | translate }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.p.l.temperature' | translate }}</span><select class="field" name="ltemp" [(ngModel)]="newLead.temperature">@for (s of ['Cold', 'Warm', 'Hot']; track s) { <option [value]="s">{{ en('temp', s) | translate }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.p.col.origin' | translate }}</span><select class="field" name="lorigin" [(ngModel)]="newLead.origin">@for (s of ['Landing Page', 'Marketing Campaign', 'Email', 'WhatsApp', 'Facebook', 'Other']; track s) { <option [value]="s">{{ en('origin', s) | translate }}</option> }</select></label>
          <label class="col-span-full"><span class="field-label">{{ 'nx.p.l.salesperson' | translate }}</span><select class="field" name="lowner" [(ngModel)]="newLead.assignedSalesperson"><option value="">{{ 'nx.p.unassigned' | translate }}</option>@for (u of state.users(); track u.id) { <option [value]="u.displayName">{{ u.displayName }} ({{ u.roleId }})</option> }</select></label>
        </fieldset>
        <fieldset class="grid gap-3 min-[560px]:grid-cols-3"><legend class="field-label col-span-full font-semibold text-black">4. {{ 'nx.p.l.brandBlock' | translate }}</legend>
          <label><span class="field-label">{{ 'nx.p.l.brand' | translate }}</span><select class="field" name="lbrand" [(ngModel)]="newLead.brandId">@for (b of state.brands(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.p.l.businessType' | translate }}</span><select class="field" name="lbt" [(ngModel)]="newLead.businessTypeId"><option value="">{{ 'nx.p.notSet' | translate }}</option>@for (b of state.businessTypes(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }</select></label>
          <label><span class="field-label">{{ 'nx.p.d.product' | translate }}</span><select class="field" name="lproduct" [(ngModel)]="newLead.interestedProduct"><option value="">{{ 'nx.p.notSet' | translate }}</option>@for (b of state.brands(); track b.id) { <option [value]="b.name">{{ b.name }}</option> }</select></label>
        </fieldset>
        <label><span class="field-label">{{ 'nx.p.notes' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="lnotes" [(ngModel)]="newLead.notes"></textarea></label>
        <div class="flex justify-end gap-1"><button type="button" class="btn btn-white" (click)="addLeadModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button><button type="submit" class="btn btn-black">{{ 'nx.p.l.save' | translate }}</button></div>
      </form>
    </app-dialog>

    <!-- Add partner / convert prospect -->
    <app-dialog [open]="showCreateModal()" [title]="en('add', newPartner.type) | translate" [width]="560" [closeLabel]="'nx.common.close' | translate" (closed)="showCreateModal.set(false)">
      <form class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4" (ngSubmit)="savePartner()">
        <label for="ptype"><span class="field-label">{{ 'nx.p.m.type' | translate }}</span>
          @if (supplierScope()) { <select class="field" id="ptype" name="ptype" disabled><option>{{ en('type', 'Vendor') | translate }}</option></select> }
          @else { <input class="field" id="ptype" [value]="en('type', newPartner.type) | translate" disabled /> }
        </label>
        <label><span class="field-label">{{ 'nx.p.m.name' | translate }} *</span><input class="field" name="pname" [(ngModel)]="newPartner.name" required /></label>
        <div class="grid grid-cols-2 gap-3">
          <label><span class="field-label">{{ 'nx.col.email' | translate }}</span><input class="field" type="email" name="pemail" [(ngModel)]="newPartner.email" /></label>
          <label><span class="field-label">{{ 'nx.p.phone' | translate }}</span><input class="field" name="pphone" [(ngModel)]="newPartner.phone" /></label>
        </div>
        <label><span class="field-label">{{ 'nx.col.city' | translate }}</span><select class="field" name="pcity" [(ngModel)]="newPartner.city">@for (c of ['Casablanca', 'Rabat', 'Marrakech', 'Tangier', 'Fès']; track c) { <option [value]="c">{{ c }}</option> }</select></label>
        @if (newPartner.type === 'Customer') {
          <div class="grid gap-3 min-[560px]:grid-cols-3">
            <label><span class="field-label">{{ 'nx.p.m.ice' | translate }} *</span><input class="field num" name="pice" maxlength="15" [(ngModel)]="newPartner.ICE" /></label>
            <label><span class="field-label">{{ 'nx.p.m.if' | translate }} *</span><input class="field num" name="pif" [(ngModel)]="newPartner.IF" /></label>
            <label><span class="field-label">{{ 'nx.p.m.rc' | translate }} *</span><input class="field num" name="prc" [(ngModel)]="newPartner.RC" /></label>
          </div>
        }
        @if (newPartner.type === 'Lead') {
          <div class="grid gap-3 min-[560px]:grid-cols-3">
            <label><span class="field-label">{{ 'nx.p.m.score' | translate }}</span><input class="field num" type="number" min="0" max="100" name="pscore" [(ngModel)]="newPartner.score" /></label>
            <label><span class="field-label">{{ 'nx.p.m.source' | translate }}</span><select class="field" name="psource" [(ngModel)]="newPartner.source">@for (s of ['Website form', 'Trade show', 'LinkedIn', 'Marketing campaign', 'Referral']; track s) { <option [value]="s">{{ en('source', s) | translate }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.p.l.salesperson' | translate }}</span><select class="field" name="powner" [(ngModel)]="newPartner.assignedTo"><option value="">{{ 'nx.p.unassigned' | translate }}</option>@for (u of state.users(); track u.id) { <option [value]="u.displayName">{{ u.displayName }}</option> }</select></label>
          </div>
        } @else {
          <app-ledger-partner-groups [side]="newPartner.type === 'Vendor' ? 'SUPPLIER' : 'CUSTOMER'" [(customerGroupId)]="newPartner.customerGroupId" [(supplierGroupId)]="newPartner.supplierGroupId" [(businessGroupId)]="newPartner.businessGroupId" [(expenseAccountId)]="newPartner.expenseAccountId" />
        }
        <label><span class="field-label">{{ 'nx.p.m.comments' | translate }}</span><textarea class="field h-auto py-2.5" rows="3" name="pcomments" [(ngModel)]="newPartner.comments"></textarea></label>
        <div class="flex justify-end gap-1"><button type="button" class="btn btn-white" (click)="showCreateModal.set(false)">{{ 'nx.common.cancel' | translate }}</button><button type="submit" class="btn btn-black">{{ 'nx.p.m.save' | translate }}</button></div>
      </form>
    </app-dialog>

    @if (importOpen()) { <app-import-leads (closed)="importOpen.set(false)" /> }
  `,
})
export class PartnersComponent {
  private notify = inject(ToastService);
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  partnersService = inject(PartnersService);
  /** The company logo, when the record has one (leads have none). */
  protected logoOf(p: object): string | undefined { return 'logo' in p ? (p as { logo?: string }).logo : undefined; }
  api = inject(ApiService);
  router = inject(Router);
  private route = inject(ActivatedRoute);
  uploading = signal(false);
  activeTab = signal<'Lead' | 'Customer' | 'Prospect' | 'Vendor'>('Lead');
  /**
   * Two scopes share this page: the CRM one (Leads, Customers, Prospects, titled "Partners") and the
   * supplier one (?tab=Vendor, from Account Payables → Suppliers), which lists vendors only.
   */
  supplierScope = computed(() => this.activeTab() === 'Vendor');
  showCreateModal = signal(false);

  canCreate(): boolean {
    return this.state.hasAuthority('PARTNERS_CREATE');
  }

  canWrite(): boolean {
    return this.state.hasAuthority('PARTNERS_WRITE');
  }

  async deletePartner(partner: { id: string; name: string }) {
    if (!this.state.hasAuthority('PARTNERS_DELETE')) return;
    if (await this.confirmDialog.ask({ title: this.i18n.t('nx.p.del.title'), message: this.i18n.t('nx.p.del.message', { name: partner.name }), confirmLabel: this.i18n.t('nx.p.del.confirm'), danger: true })) {
      this.state.deletePartner(partner.id);
    }
  }

  // Leads-specific state
  searchQuery = signal('');
  statusFilter = signal('');
  priorityFilter = signal('');
  brandFilter = signal('');
  businessTypeFilter = signal('');
  interestedProductFilter = signal('');

  /** Narrow leads / customers / prospects / vendors to one owner ('NONE' = unassigned, '' = everyone). Remembered across sessions. */
  private static readonly ASSIGNEE_FILTER_KEY = 'bento_partner_assignee_filter';
  assigneeFilter = signal<string>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(PartnersComponent.ASSIGNEE_FILTER_KEY) || '' : ''
  );

  setAssigneeFilter(value: string) {
    this.assigneeFilter.set(value);
    this.currentPage.set(1);
    this.partnersPage.set(1);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PartnersComponent.ASSIGNEE_FILTER_KEY, value);
    }
  }

  selectedLead = signal<Lead | null>(null);
  activeDetailTab = signal<'info' | 'activities' | 'attachments' | 'history'>('info');
  activeConvertMenuId = signal<string | null>(null);
  addLeadModalOpen = signal(false);
  pageSize = signal(10);
  currentPage = signal(1);

  // Lead bulk selection
  selectedLeadIds = signal<Set<string>>(new Set());
  leadStatusOptions = ['New','Contacted','Attempted Contact','Meeting Scheduled','Qualified','Proposal Requested','Converted','Lost','Disqualified'];
  leadQualificationOptions: Lead['qualification'][] = ['Qualified','Unqualified','Pending'];

  // Inline table editors state (score slider / owner picker)
  scoreEditFor = signal<string | null>(null);
  scoreDraft = signal<number>(0);
  ownerMenuFor = signal<string | null>(null);
  ownerMenuPos = signal({ x: 0, y: 0 });

  // Partner (Customer/Prospect/Vendor) bulk selection
  selectedPartnerIds = signal<Set<string>>(new Set());
  partnerStatusOptions: ('prospect' | 'active' | 'inactive' | 'archived')[] = ['prospect', 'active', 'inactive', 'archived'];

  newActivity = {
    type: 'Call' as LeadActivity['type'],
    date: new Date().toISOString().split('T')[0],
    summary: '',
    detail: ''
  };

  newLead = {
    name: '',
    companyName: '',
    email: '',
    phone: '',
    industry: '',
    companySize: '',
    city: '',
    country: '',
    status: 'New' as Lead['status'],
    priority: 'Medium' as Lead['priority'],
    temperature: 'Warm' as Lead['temperature'],
    origin: 'Landing Page' as Lead['origin'],
    interestedProduct: '',
    brandId: '',
    businessTypeId: '',
    assignedSalesperson: '',
    notes: ''
  };

  constructor() {
    this.partnersService.load();
    this.state.loadPartners();
    effect(() => {
      const tab = this.state.navigateTab();
      if (tab) {
        this.activeTab.set(tab as 'Lead' | 'Customer' | 'Prospect' | 'Vendor');
        this.state.navigateTab.set(null);
      }
    });
    // The sidebar opens Customers and Suppliers through ?tab=; the page's own tabs write it back.
    const TABS = ['Lead', 'Customer', 'Prospect', 'Vendor'] as const;
    let urlTab: string | null = null;
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const q = params.get('tab');
      const t = (TABS as readonly string[]).includes(q ?? '') ? q as typeof TABS[number] : 'Lead';
      urlTab = t;
      if (t !== this.activeTab()) {
        this.activeTab.set(t);
        this.partnersPage.set(1);
      }
    });
    effect(() => {
      const t = this.activeTab();
      if (urlTab !== null && t !== urlTab) {
        urlTab = t;
        this.router.navigate([], { relativeTo: this.route, queryParams: { tab: t === 'Lead' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
      }
    });
    // The breadcrumb names the scope, not the tab: "Partners" (CRM) or "Suppliers".
    effect(() => this.state.breadcrumbLabel.set(this.supplierScope() ? 'Suppliers' : 'Partners'));
    effect(() => {
      if (this.currentPage() > this.totalPages()) {
        this.currentPage.set(this.totalPages());
      }
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('click', () => {
        this.activeConvertMenuId.set(null);
      });
    }
    effect(() => {
      const action = this.state.pendingQuickAction();
      if (action?.id === 'new-partner') {
        this.state.partnersSubTab.set('Customer');
        this.activeTab.set('Customer');
        this.openCreateModal();
        this.state.pendingQuickAction.set(null);
      }
    });
  }

  // Derived partner types - keep as computed derived from CrmStateService for now
  // since PartnersService doesn't support type filtering. These will be refactored
  // once PartnersService adds support for partner type/role classification.
  customers = computed(() => this.state.partners().filter(p => p.type === 'Customer'));
  prospects = computed(() => this.state.partners().filter(p => p.type === 'Prospect'));
  vendors = computed(() => this.state.partners().filter(p => p.type === 'Vendor'));

  // Leads KPI computed
  totalLeadsCount = computed(() => this.state.leadsData().length);
  qualifiedLeadsCount = computed(() => this.state.leadsData().filter(l => l.status === 'Qualified').length);
  avgLeadScore = computed(() => {
    const list = this.state.leadsData();
    if (list.length === 0) return 0;
    const total = list.reduce((sum, l) => sum + l.score, 0);
    return Math.round(total / list.length);
  });
  conversionRate = computed(() => {
    const total = this.state.leadsData().length;
    if (total === 0) return 0;
    const converted = this.state.leadsData().filter(l => l.status === 'Converted').length;
    return Math.round((converted / total) * 100);
  });

  // Filtered Leads
  filteredLeads = computed(() => {
    let list = this.state.leadsData();
    if (this.statusFilter()) {
      list = list.filter(l => l.status === this.statusFilter());
    }
    if (this.priorityFilter()) {
      list = list.filter(l => l.priority === this.priorityFilter());
    }
    if (this.brandFilter()) {
      list = list.filter(l => l.brandId === this.brandFilter());
    }
    if (this.businessTypeFilter()) {
      list = list.filter(l => l.businessTypeId === this.businessTypeFilter());
    }
    if (this.interestedProductFilter()) {
      list = list.filter(l => (l.productInterests || []).some(pi => pi.product === this.interestedProductFilter()));
    }
    const assignee = this.assigneeFilter();
    if (assignee) {
      list = list.filter(l => assignee === 'NONE' ? !l.assignedToUserId : l.assignedToUserId === assignee);
    }
    if (this.searchQuery().trim()) {
      const q = this.searchQuery().toLowerCase();
      list = list.filter(l => 
        l.name.toLowerCase().includes(q) || 
        l.companyName.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q)
      );
    }
    return list;
  });

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredLeads().length / this.pageSize())));
  paginatedLeads = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.filteredLeads().slice(start, start + this.pageSize());
  });
  pageStart = computed(() => (this.currentPage() - 1) * this.pageSize() + 1);
  pageEnd = computed(() => Math.min(this.currentPage() * this.pageSize(), this.filteredLeads().length));

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  // Lead bulk selection
  toggleLeadSelect(id: string, event: Event) {
    event.stopPropagation();
    const next = new Set(this.selectedLeadIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.selectedLeadIds.set(next);
  }

  isLeadSelected(id: string): boolean {
    return this.selectedLeadIds().has(id);
  }

  toggleSelectAllLeads(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked) {
      this.selectedLeadIds.set(new Set(this.paginatedLeads().map(l => l.id)));
    } else {
      this.selectedLeadIds.set(new Set());
    }
  }

  clearLeadSelection() {
    this.selectedLeadIds.set(new Set());
  }

  bulkAssignLeadOwner(event: Event) {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    if (!value) return;
    const ids = this.selectedLeadIds();
    for (const id of ids) {
      this.state.assignLead(id, value);
    }
    select.value = '';
  }

  bulkChangeLeadStage(event: Event) {
    const value = (event.target as HTMLSelectElement).value as Lead['status'];
    if (!value) return;
    const ids = this.selectedLeadIds();
    for (const id of ids) {
      this.state.updateLeadStatus(id, value);
    }
    (event.target as HTMLSelectElement).value = '';
  }

  bulkExportLeads() {
    const ids = this.selectedLeadIds();
    const rows = this.state.leadsData().filter(l => ids.has(l.id));
    const header = ['Name', 'Company', 'Status', 'Score', 'Owner'];
    const csvRows = [header.join(',')];
    for (const l of rows) {
      const cells = [l.name, l.companyName, l.status, String(l.score), l.assignedSalesperson || ''];
      csvRows.push(cells.map(csvCell).join(','));
    }
    const csv = csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'leads-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  openLeadDetail(lead: Lead) {
    this.router.navigate(['/partners/lead', lead.id]);
  }

  /** The type is fixed by the button that opened the form: New customer, New prospect, or the supplier scope's own. */
  openCreateModal(type?: 'Prospect' | 'Customer') {
    if (!this.canCreate()) return;
    this.newPartner.id = undefined;
    this.newPartner.type = type ?? this.activeTab();
    this.newPartner.customerGroupId = null;
    this.newPartner.supplierGroupId = null;
    this.newPartner.businessGroupId = null;
    this.newPartner.expenseAccountId = null;
    this.showCreateModal.set(true);
  }

  openConvertModal(partner: Partner | Lead) {
    if (!this.canWrite()) return;
    this.newPartner = {
      id: partner.id,
      name: partner.name,
      type: 'Customer',
      email: partner.email || '',
      phone: partner.phone || '',
      city: partner.city || 'Casablanca',
      comments: partner.comments || '',
      ICE: '',
      IF: '',
      RC: '',
      score: undefined,
      source: 'Website form',
      assignedTo: '',
      customerGroupId: 'customerGroupId' in partner ? partner.customerGroupId ?? null : null,
      supplierGroupId: 'supplierGroupId' in partner ? partner.supplierGroupId ?? null : null,
      businessGroupId: 'businessGroupId' in partner ? partner.businessGroupId ?? null : null,
      expenseAccountId: null
    };
    this.showCreateModal.set(true);
  }

  openCustomerCard(partnerId: string) {
    this.router.navigate(['/partners', partnerId, 'customer-card']);
  }

  /** Table-view name click: same primary destination as the card's main button. A vendor opens its ledger statement. */
  openPartnerPrimary(partner: Partner | Lead) {
    if (partner.type === 'Customer') this.openCustomerCard(partner.id);
    else if (partner.type === 'Prospect') this.openConvertModal(partner);
    else if (partner.type === 'Vendor' && this.state.hasAuthority('LEDGER_READ')) this.router.navigate(['/payables/balances', partner.id]);
  }


  newPartner = {
    id: '' as string | undefined,
    name: '',
    type: 'Lead' as 'Lead' | 'Prospect' | 'Customer' | 'Vendor',
    email: '',
    phone: '',
    city: 'Casablanca',
    comments: '',
    ICE: '',
    IF: '',
    RC: '',
    score: undefined as number | undefined,
    source: 'Website form' as 'Website form' | 'Trade show' | 'LinkedIn' | 'Marketing campaign' | 'Referral',
    assignedTo: '',
    customerGroupId: null as string | null | undefined,
    supplierGroupId: null as string | null | undefined,
    businessGroupId: null as string | null | undefined,
    expenseAccountId: null as string | null | undefined
  };

  filteredPartners = () => {
    if (this.activeTab() === 'Lead') {
      return this.state.leadsData();
    }
    // Note: Using state.partners() for type-based filtering since PartnersService
    // Partner model doesn't include type field. For full PartnersService integration,
    // the service should be extended to support partner type/role classification.
    const assignee = this.assigneeFilter();
    return this.state.partners().filter(p =>
      p.type === this.activeTab() &&
      (!assignee || (assignee === 'NONE' ? !p.assignedTo : p.assignedTo === assignee))
    );
  };

  partnersPage = signal(1);
  partnersPageSize = signal(20);
  /** Cards vs table layout for the Customer/Prospect/Vendor tabs. */
  partnerView = signal<'cards' | 'table'>('cards');  partnersTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredPartners().length / this.partnersPageSize())));
  paginatedPartners = computed(() => {
    const start = (this.partnersPage() - 1) * this.partnersPageSize();
    return this.filteredPartners().slice(start, start + this.partnersPageSize());
  });

  getPartnerInvoices(partnerId: string) {
    return this.state.invoices().filter(i => i.partnerId === partnerId);
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  // Partner (Customer/Prospect/Vendor) bulk selection
  togglePartnerSelect(id: string, event: Event) {
    event.stopPropagation();
    const next = new Set(this.selectedPartnerIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.selectedPartnerIds.set(next);
  }

  isPartnerSelected(id: string): boolean {
    return this.selectedPartnerIds().has(id);
  }

  toggleSelectAllPartners(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked) {
      this.selectedPartnerIds.set(new Set(this.paginatedPartners().map(p => p.id)));
    } else {
      this.selectedPartnerIds.set(new Set());
    }
  }

  clearPartnerSelection() {
    this.selectedPartnerIds.set(new Set());
  }

  bulkAssignPartnerOwner(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const ids = this.selectedPartnerIds();
    for (const id of ids) {
      this.state.updatePartner(id, { assignedTo: value });
    }
    (event.target as HTMLSelectElement).value = '';
  }

  bulkChangePartnerStage(event: Event) {
    const value = (event.target as HTMLSelectElement).value as Partner['status'];
    if (!value) return;
    const ids = this.selectedPartnerIds();
    for (const id of ids) {
      this.state.updatePartner(id, { status: value });
    }
    (event.target as HTMLSelectElement).value = '';
  }

  bulkExportPartners() {
    const ids = this.selectedPartnerIds();
    const rows = this.state.partners().filter(p => ids.has(p.id));
    const header = ['Name', 'Type', 'Status', 'Email', 'Phone'];
    const csvRows = [header.join(',')];
    for (const p of rows) {
      const cells = [p.name, p.type, p.status || '', p.email || '', p.phone || ''];
      csvRows.push(cells.map(csvCell).join(','));
    }
    const csv = csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'partners-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  savePartner() {
    const allowed = this.newPartner.id ? this.canWrite() : this.canCreate();
    if (allowed && this.newPartner.name.trim()) {
      if (this.newPartner.type === 'Customer') {
        if (!this.newPartner.ICE || this.newPartner.ICE.length !== 15) { this.notify.show(this.i18n.t('nx.p.m.iceInvalid'), { type: 'warning' }); return; }
        if (!this.newPartner.IF || !this.newPartner.IF.trim()) { this.notify.show(this.i18n.t('nx.p.m.ifRequired'), { type: 'warning' }); return; }
        if (!this.newPartner.RC || !this.newPartner.RC.trim()) { this.notify.show(this.i18n.t('nx.p.m.rcRequired'), { type: 'warning' }); return; }
      }

      const groups = this.newPartner.type === 'Lead' ? {} : {
        customerGroupId: this.newPartner.customerGroupId ?? null,
        supplierGroupId: this.newPartner.supplierGroupId ?? null,
        businessGroupId: this.newPartner.businessGroupId ?? null,
        ...(this.newPartner.type === 'Vendor' && this.newPartner.expenseAccountId ? { expenseAccountId: this.newPartner.expenseAccountId } : {}),
      };
      if (this.newPartner.id) {
        this.state.updatePartner(this.newPartner.id, { status: 'active', ...groups });
      } else {
        const fiscal = this.newPartner.type === 'Customer'
          ? { ice: this.newPartner.ICE, ifField: this.newPartner.IF, rc: this.newPartner.RC }
          : undefined;
        this.state.addPartner({
          type: this.newPartner.type,
          name: this.newPartner.name,
          email: this.newPartner.email,
          phone: this.newPartner.phone,
          city: this.newPartner.city,
          comments: this.newPartner.comments,
          status: 'active',
          ...groups
        } as Omit<Partner, 'id' | 'createdAt' | 'createdBy'>, fiscal);
      }

      this.activeTab.set(this.newPartner.type);
      this.showCreateModal.set(false);
      this.newPartner = {
        id: undefined,
        name: '',
        type: 'Lead',
        email: '',
        phone: '',
        city: 'Casablanca',
        comments: '',
        ICE: '',
        IF: '',
        RC: '',
        score: undefined,
        source: 'Website form',
        assignedTo: '',
        customerGroupId: null,
        supplierGroupId: null,
        businessGroupId: null,
        expenseAccountId: null
      };
    }
  }

  // Leads methods
  toggleConvertMenu(leadId: string, event: Event) {
    event.stopPropagation();
    if (this.activeConvertMenuId() === leadId) {
      this.activeConvertMenuId.set(null);
    } else {
      this.activeConvertMenuId.set(leadId);
    }
  }

  markLeadAsLost(lead: Lead) {
    if (!this.canWrite()) return;
    this.state.updateLeadStatus(lead.id, 'Lost');
  }

  convertLeadToProspect(lead: Lead) {
    if (!this.canWrite()) return;
    this.state.convertLeadDataToProspect(lead);
  }

  selectLead(lead: Lead) {
    this.selectedLead.set(lead);
    this.state.loadLeadDetails(lead.id);
    this.activeDetailTab.set('info');
    this.newActivity = {
      type: 'Call',
      date: new Date().toISOString().split('T')[0],
      summary: '',
      detail: ''
    };
  }

  closeDetails() {
    this.selectedLead.set(null);
  }

  onStatusChange(leadId: string, status: Lead['status']) {
    this.state.updateLeadStatus(leadId, status);
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) {
      this.selectedLead.set(updated);
    }
  }

  submitActivity(leadId: string) {
    if (!this.canWrite() || !this.newActivity.summary.trim()) return;
    this.state.addLeadActivity(leadId, {
      type: this.newActivity.type,
      date: this.newActivity.date,
      summary: this.newActivity.summary,
      detail: this.newActivity.detail,
      assignedTo: 'Achraf (Manager)'
    });
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) {
      this.selectedLead.set(updated);
    }
    this.newActivity = {
      type: 'Call',
      date: new Date().toISOString().split('T')[0],
      summary: '',
      detail: ''
    };
  }

  onFileSelected(event: Event, leadId: string) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.canWrite()) return;
    if (!this.state.isPersistedPartnerId(leadId)) {
      // Lead not yet persisted (local-only id): keep the attachment local-only.
      this.state.addLeadAttachment(leadId, {
        fileName: file.name,
        fileSize: this.formatFileSize(file.size),
        uploadedAt: new Date().toISOString().split('T')[0]
      });
      input.value = '';
      return;
    }
    this.uploading.set(true);
    this.api.uploadFile(file, 'PARTNER', leadId).subscribe({
      next: (dto) => {
        this.uploading.set(false);
        this.state.addLeadAttachment(leadId, {
          fileName: dto.fileName,
          fileSize: this.formatFileSize(dto.sizeBytes),
          uploadedAt: new Date().toISOString().split('T')[0],
          fileId: dto.id
        });
        const updated = this.state.leadsData().find(l => l.id === leadId);
        if (updated) {
          this.selectedLead.set(updated);
        }
        input.value = '';
      },
      error: () => {
        this.uploading.set(false);
        input.value = '';
      }
    });
  }

  formatFileSize(bytes?: number): string {
    if (!bytes) return 'N/A';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  downloadAttachment(event: Event, file: LeadAttachment): void {
    event.preventDefault();
    if (!file.fileId) return;
    this.api.downloadStoredFile(file.fileId).subscribe({
      next: (blob) => this.api.downloadBlob(blob, file.fileName),
      error: () => { /* handle error */ }
    });
  }

  deleteAttachment(leadId: string, file: LeadAttachment) {
    if (!this.canWrite()) return;
    this.state.removeLeadAttachment(leadId, file.id);
    if (file.fileId) {
      this.api.deleteFile(file.fileId).subscribe({ error: () => { /* handle error */ } });
    }
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) {
      this.selectedLead.set(updated);
    }
  }

  openAddLeadModal() {
    if (!this.canCreate()) return;
    this.newLead = {
      name: '',
      companyName: '',
      email: '',
      phone: '',
      industry: '',
      companySize: '',
      city: '',
      country: '',
      status: 'New',
      priority: 'Medium',
      temperature: 'Warm',
      origin: 'Landing Page',
      interestedProduct: '',
      brandId: this.state.brands().find(b => b.isDefault)?.id || this.state.brands()[0]?.id || '',
      businessTypeId: '',
      assignedSalesperson: this.state.users()[0]?.name || '',
      notes: ''
    };
    this.addLeadModalOpen.set(true);
  }

  saveLead() {
    if (!this.canCreate()) return;
    if (!this.newLead.name.trim() || !this.newLead.companyName.trim()) {
      this.notify.show(this.i18n.t('nx.p.l.required'), { type: 'warning' });
      return;
    }
    const randomScore = Math.floor(Math.random() * 40) + 50;
    const assignee = this.state.users().find(u => u.name === this.newLead.assignedSalesperson);
    this.state.addLead({
      name: this.newLead.name,
      companyName: this.newLead.companyName,
      status: this.newLead.status,
      qualification: this.newLead.status === 'Qualified' ? 'Qualified' : 'Pending',
      priority: this.newLead.priority,
      origin: this.newLead.origin,
      score: randomScore,
      temperature: this.newLead.temperature,
      stage: 'Discovery Meeting',
      assignedSalesperson: this.newLead.assignedSalesperson,
      assignedToUserId: assignee?.id,
      salesTeam: 'Enterprise Sales',
      territory: this.newLead.country || 'International',
      businessUnit: 'Cloud Solutions',
      decisionMaker: 'IT Manager',
      probability: this.newLead.status === 'Qualified' ? 70 : 30,
      expectedCloseDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      notes: this.newLead.notes,
      brandId: this.newLead.brandId || undefined,
      businessTypeId: this.newLead.businessTypeId || undefined,
      company: {
        industry: this.newLead.industry,
        size: this.newLead.companySize,
        city: this.newLead.city,
        country: this.newLead.country,
        address: 'Main Office Address'
      },
      contacts: [
        {
          id: 'lc-' + Date.now(),
          name: this.newLead.name,
          email: this.newLead.email,
          phone: this.newLead.phone,
          mobile: this.newLead.phone
        }
      ],
      campaigns: [
        {
          source: this.newLead.origin ?? '',
          campaign: 'General Lead Capture'
        }
      ],
      productInterests: this.newLead.interestedProduct
        ? [{ product: this.newLead.interestedProduct, solution: 'Cloud Solution Integration' }]
        : []
    });
    this.addLeadModalOpen.set(false);
  }

  // Helpers
  getInitials(name: string): string {
    if (!name) return 'LD';
    return name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();
  }


  // Inline table editors (qualification / score / owner)
  onQualificationChange(leadId: string, value: Lead['qualification']) {
    if (!this.canWrite()) return;
    this.state.updateLead(leadId, { qualification: value });
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) this.selectedLead.set(updated);
  }

  openScoreEditor(lead: Lead, event: Event) {
    event.stopPropagation();
    if (!this.canWrite()) return;
    this.scoreDraft.set(lead.score);
    this.scoreEditFor.set(lead.id);
  }

  commitScore(leadId: string) {
    this.state.updateLead(leadId, { score: this.scoreDraft() });
    this.scoreEditFor.set(null);
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) this.selectedLead.set(updated);
  }

  openOwnerMenu(lead: Lead, event: MouseEvent) {
    event.stopPropagation();
    if (!this.canWrite()) return;
    const width = 256;
    const height = 300;
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8));
    const below = event.clientY + 12;
    const y = below + height > window.innerHeight - 8 ? Math.max(8, event.clientY - height - 8) : below;
    this.ownerMenuPos.set({ x, y });
    this.scoreEditFor.set(null);
    this.ownerMenuFor.set(lead.id);
  }

  closeOwnerMenu() {
    this.ownerMenuFor.set(null);
  }

  chooseOwner(leadId: string, userId: string | null) {
    this.state.assignLead(leadId, userId);
    this.ownerMenuFor.set(null);
    const updated = this.state.leadsData().find(l => l.id === leadId);
    if (updated) this.selectedLead.set(updated);
  }

  memberTeamName(user: CrmUser): string {
    return this.state.teams().find(t => t.id === user.teamId)?.name || '';
  }

  getUserName(userId: string): string {
    return this.state.users().find(u => u.id === userId)?.displayName || userId;
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A record came back from the trash (PLAN.md row X-01): read the directory again. */
  protected trashRestored(): void {
    this.state.partnersLoaded.set(false);
    this.state.loadPartners();
    this.partnersService.load(undefined, true);
  }

  private i18n = inject(TranslationService);
  importOpen = signal(false);
  private t = (key: string, params?: Record<string, string | number>): string => { this.i18n.currentLang(); return this.i18n.t(key, params); };

  /** Translation key of an enum value: en('status', 'Attempted Contact') → nx.e.status.AttemptedContact */
  en(group: string, value: string): string { return `nx.e.${group}.${String(value).replace(/[^A-Za-z0-9]/g, '')}`; }

  private thisMonth(iso?: string): boolean {
    if (!iso) return false;
    const d = new Date(iso), now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }

  hero = computed(() => {
    const tab = this.activeTab();
    if (tab === 'Lead') {
      const leads = this.state.leadsData();
      return { label: this.t('nx.pill.leads'), figure: String(leads.length), trailing: ' ' + this.t('nx.p.newThisMonth', { n: leads.filter(l => this.thisMonth(l.createdDate)).length }), action: this.t('nx.p.newLead'), action2: this.t('nx.p.newProspect') };
    }
    const list = tab === 'Customer' ? this.customers() : tab === 'Prospect' ? this.prospects() : this.vendors();
    const label = tab === 'Customer' ? 'nx.pill.customers' : tab === 'Prospect' ? 'nx.e.type.Prospect.many' : 'nx.pill.suppliers';
    return { label: this.t(label), figure: String(list.length), trailing: tab === 'Vendor' ? '' : ' ' + this.t('nx.p.newThisMonth', { n: list.filter(p => this.thisMonth(p.createdAt)).length }),
      // Leads & prospects offer both kinds side by side; Partners creates customers only.
      action: this.t(tab === 'Customer' ? 'nx.p.newCustomer' : tab === 'Prospect' ? 'nx.p.newLead' : this.en('add', tab)),
      action2: tab === 'Prospect' ? this.t('nx.p.newProspect') : '' };
  });

  leadTabs = computed<SegOption[]>(() => [
    { value: 'Lead', label: `${this.t('nx.pill.leads')} · ${this.state.leadsData().length}` },
    { value: 'Prospect', label: `${this.t('nx.e.type.Prospect.many')} · ${this.prospects().length}` },
  ]);
  /** Leads and prospects share one scope: both tabs offer New lead and New prospect. */
  isLeadScope(): boolean { return this.activeTab() === 'Lead' || this.activeTab() === 'Prospect'; }

  pickTab(value: string): void { this.activeTab.set(value as 'Lead' | 'Prospect'); this.partnersPage.set(1); }

  views = computed<SegOption[]>(() => [{ value: 'cards', label: this.t('nx.p.cards') }, { value: 'table', label: this.t('nx.p.table') }]);
  setView(value: string): void { this.partnerView.set(value as 'cards' | 'table'); }

  detailTabs = computed<SegOption[]>(() => [
    { value: 'info', label: this.t('nx.p.d.info') }, { value: 'activities', label: this.t('nx.p.d.activities') },
    { value: 'attachments', label: this.t('nx.p.d.attachments') }, { value: 'history', label: this.t('nx.p.d.history') },
  ]);
  setDetailTab(value: string): void { this.activeDetailTab.set(value as 'info' | 'activities' | 'attachments' | 'history'); }

  statusTone(status: string): string {
    if (status === 'Converted') return 'chip-pos';
    if (status === 'Lost' || status === 'Disqualified') return 'chip-neg';
    if (status === 'New') return 'chip-neutral';
    return status === 'Contacted' || status === 'Attempted Contact' ? 'chip-axis' : 'chip-white';
  }
  qualTone(q: string): string { return q === 'Qualified' ? 'chip-pos' : q === 'Unqualified' ? 'chip-neg' : 'chip-neutral'; }
  pstatusTone(s: string): string { return s === 'active' ? 'chip-pos' : s === 'prospect' ? 'chip-axis' : 'chip-neutral'; }

  /** "Created by, on": what the old created-by badge showed. */
  created(p: { createdBy?: string; createdAt?: string }): string {
    const who = p.createdBy ? this.getUserName(p.createdBy) : '';
    const when = p.createdAt ? new Date(p.createdAt).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return [who, when].filter(Boolean).join(' · ') || '—';
  }

  leadFacts(lead: Lead): LeadFactBlock[] {
    return buildLeadFacts(lead, this.t('nx.p.unassigned'), this.created({ createdBy: lead.createdBy, createdAt: lead.createdDate }), [lead.modifiedBy, lead.modifiedDate].filter(Boolean).join(' · '));
  }

  // Voice commands of this page (voice/commands/partners.commands.ts) act through these.
  private byName<T extends { name: string }>(list: T[], spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(x.name) === wanted) ?? list.find(x => normalize(x.name).includes(wanted))
      // Extra words around the name ("…and call it ABC consulting"): the record whose whole name was said.
      ?? list.filter(x => normalize(x.name).length > 2 && (' ' + wanted + ' ').includes(' ' + normalize(x.name) + ' ')).sort((a, b) => b.name.length - a.name.length)[0];
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'partners.search': q => { this.searchQuery.set(String(q)); this.currentPage.set(1); },
    'partners.filter.status': s => { this.statusFilter.set(String(s)); this.currentPage.set(1); },
    'partners.filter.clear': () => { this.searchQuery.set(''); this.statusFilter.set(''); this.priorityFilter.set(''); this.brandFilter.set(''); this.businessTypeFilter.set(''); this.interestedProductFilter.set(''); this.setAssigneeFilter(''); this.currentPage.set(1); },
    'partners.view': v => this.setView(String(v)),
    'partners.import': () => this.importOpen.set(true),
    'partners.export': () => (this.activeTab() === 'Lead' ? this.bulkExportLeads() : this.bulkExportPartners()),
    'partners.lead.form': () => this.openAddLeadModal(),
    'partners.lead.new': (name, company) => { this.openAddLeadModal(); this.newLead.name = String(name); this.newLead.companyName = String(company); this.saveLead(); },
    'partners.lead.page': name => { void this.router.navigate(['/partners/lead', this.byName(this.state.leadsData(), name).id]); },
    'partners.lead.open': name => this.selectLead(this.byName(this.state.leadsData(), name)),
    'partners.lead.status': (name, status) => this.onStatusChange(this.byName(this.state.leadsData(), name).id, String(status) as Lead['status']),
    'partners.lead.convert': name => this.convertLeadToProspect(this.byName(this.state.leadsData(), name)),
    'partners.lead.assign': (name, owner) => {
      const user = this.state.assignableMembers().find(u => normalize(u.displayName).includes(normalize(String(owner))));
      if (!user) throw new VoiceError('nx.voice.notFound', { name: String(owner) });
      this.chooseOwner(this.byName(this.state.leadsData(), name).id, user.id);
    },
    'partners.form': () => this.openCreateModal(),
    'partners.open': name => this.openPartnerPrimary(this.byName(this.state.partners(), name)),
    'partners.delete': name => this.deletePartner(this.byName(this.state.partners(), name)),
  }));
}
