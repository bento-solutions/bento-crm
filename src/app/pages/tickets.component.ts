import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, inject, signal, computed, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CrmStateService, Ticket, TicketStatus, TicketPriority } from '../services/crm-state.service';
import { CategoriesService, TasksService, TicketsService } from '../services/domains';
import { DataStatusBannerComponent } from '../shared/data-status-banner.component';
import { AttachmentsComponent } from '../shared/attachments.component';
import { TICKET_ASSIGNEE_FILTER_KEY } from '../shared/assignee-filter-keys';
import { CategoryPillComponent } from '../shared/ui/category-pill.component';
import { CategoryPickerComponent } from '../shared/ui/category-picker.component';
import { ProjectPickerComponent } from '../shared/project-picker.component';
import { csvCell } from '../shared/csv.util';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { AvatarComponent } from '../kit/avatar.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** Support tickets: the list, its filters, bulk actions and the create / edit dialog. Logic carried over from bento-crm. */
@Component({
  selector: 'app-tickets',
  imports: [TrashButtonComponent, 
    FormsModule, RouterLink, DataStatusBannerComponent, AttachmentsComponent, CategoryPillComponent, CategoryPickerComponent, ProjectPickerComponent, TranslatePipe,
    PageComponent, DialogComponent, IconComponent, AvatarComponent, PaginatorComponent, EmptyStateComponent,
  ],
  template: `
    <app-page [label]="'nx.pill.tickets' | translate" [figure]="'' + filteredTickets().length" [trailing]="heroTrailing()" [loading]="ticketsService.isLoading$()"
      [action]="canCreate() ? ('nx.atk.k.new' | translate) : ''" (act)="openNewTicketModal()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.atk.k.subtitle' | translate }}</p>

      <section class="card px-3 pb-4 pt-4">
        <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:flex min-[768px]:flex-wrap min-[768px]:items-center">
          <input type="search" class="field col-span-2 min-[768px]:w-[240px]" [placeholder]="'nx.atk.k.search' | translate" [attr.aria-label]="'nx.atk.k.searchLabel' | translate"
                 [ngModel]="searchTerm()" (ngModelChange)="setSearch($event)" />
          <select class="field min-[768px]:w-auto" [ngModel]="priorityFilter()" (ngModelChange)="priorityFilter.set($event)" [attr.aria-label]="'nx.atk.k.filterPriority' | translate">
            <option [ngValue]="null">{{ 'nx.atk.allPriorities' | translate }}</option>
            @for (p of priorityOptions; track p) { <option [value]="p">{{ getPriorityLabel(p) }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)" [attr.aria-label]="'nx.atk.k.filterStatus' | translate">
            <option [ngValue]="null">{{ 'nx.atk.k.allStatuses' | translate }}</option>
            @for (s of statusOptions; track s) { <option [value]="s">{{ getStatusLabel(s) }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="typeFilter()" (ngModelChange)="typeFilter.set($event)" [attr.aria-label]="'nx.atk.k.filterType' | translate">
            <option [ngValue]="null">{{ 'nx.atk.k.allTypes' | translate }}</option>
            @for (t of state.ticketTypes(); track t) { <option [value]="t">{{ typeLabel(t) }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="categoryFilter()" (ngModelChange)="categoryFilter.set($event); ticketsPage.set(1)" [attr.aria-label]="'nx.atk.k.filterCategory' | translate">
            <option value="">{{ 'nx.atk.allCategories' | translate }}</option>
            <option value="NONE">{{ 'nx.atk.cat.none' | translate }}</option>
            @for (c of categories.categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="assigneeFilter()" (ngModelChange)="setAssigneeFilter($event)" [attr.aria-label]="'nx.atk.k.filterAssignee' | translate">
            <option value="">{{ 'nx.atk.allAssignees' | translate }}</option>
            <option value="NONE">{{ 'leads.unassigned' | translate }}</option>
            @for (user of state.users(); track user.id) { <option [value]="user.id">{{ user.displayName }}</option> }
          </select>
          @if (hasActiveFilters()) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()"><app-icon name="close" [size]="16" /> {{ 'nx.atk.clear' | translate }}</button>
          }
          <span class="num col-span-2 text-[12px] text-secondary min-[768px]:ms-auto">{{ (filteredTickets().length === 1 ? 'nx.atk.k.countOne' : 'nx.atk.k.countMany') | translate: { n: filteredTickets().length } }}</span>
          <app-trash-button type="tickets" (restored)="trashRestored()" />
        </div>

        @if (selectedTicketIds().size > 0) {
          <div class="card-dark mx-2 mb-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
            <span class="num font-semibold">{{ 'nx.atk.selected' | translate: { n: selectedTicketIds().size } }}</span>
            <select class="field h-9 w-auto" (change)="bulkAssignTicketOwner($event)" [attr.aria-label]="'nx.atk.k.bulkOwner' | translate">
              <option value="">{{ 'nx.atk.k.bulkOwner' | translate }}</option>
              @for (u of state.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
            </select>
            <select class="field h-9 w-auto" (change)="bulkChangeTicketStatus($event)" [attr.aria-label]="'nx.atk.k.bulkStage' | translate">
              <option value="">{{ 'nx.atk.k.bulkStage' | translate }}</option>
              @for (s of ticketStatusOptions; track s) { <option [value]="s">{{ statusText(s) }}</option> }
            </select>
            <button type="button" class="btn btn-white btn-sm" (click)="bulkExportTickets()"><app-icon name="download" [size]="16" /> {{ 'nx.atk.exportCsv' | translate }}</button>
            <button type="button" class="btn btn-sm bg-dark-2 text-white" (click)="clearTicketSelection()">{{ 'nx.atk.clear' | translate }}</button>
          </div>
        }

        @if (ticketsService.isLoading$()) {
          <app-data-status-banner [loading]="true" [variant]="'rows'" [columns]="11" [rows]="8" />
        } @else {
          <div class="hscroll">
            <table class="ptable">
              <thead>
                <tr>
                  <th class="w-8"><input type="checkbox" class="cursor-pointer" [checked]="allTicketsOnPageSelected()" (change)="toggleSelectAllTickets($event)" [attr.aria-label]="'nx.atk.k.selectPage' | translate" /></th>
                  <!-- Narrow screens keep the subject and actions; priority, status and partner move under the subject. -->
                  <th class="hidden min-[640px]:table-cell">{{ 'nx.atk.priority' | translate }}</th>
                  <th>{{ 'nx.atk.k.col.subject' | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'nx.atk.cat.label' | translate }}</th>
                  <th class="hidden min-[1280px]:table-cell">{{ 'nx.col.type' | translate }}</th>
                  <th class="hidden min-[768px]:table-cell">{{ 'nx.atk.k.col.partner' | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'nx.pill.tasks' | translate }}</th>
                  <th class="hidden min-[1024px]:table-cell">{{ 'nx.atk.assignee' | translate }}</th>
                  <th class="hidden min-[640px]:table-cell">{{ 'nx.col.status' | translate }}</th>
                  <th class="hidden min-[1280px]:table-cell">{{ 'nx.atk.k.col.createdBy' | translate }}</th>
                  <th class="text-end">{{ 'nx.p.col.actions' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (ticket of paginatedTickets(); track ticket.id) {
                  <tr>
                    <td><input type="checkbox" class="cursor-pointer" [checked]="isTicketSelected(ticket.id)" (change)="toggleTicketSelect(ticket.id, $event)" [attr.aria-label]="ticket.title" /></td>
                    <td class="hidden whitespace-nowrap min-[640px]:table-cell">
                      <span class="inline-flex items-center gap-1 text-[12px] font-semibold" [class]="getPriorityColor(ticket.priority)">
                        <app-icon name="flag" [size]="18" />{{ getPriorityLabel(ticket.priority) }}
                      </span>
                    </td>
                    <td class="min-w-40 max-w-xs min-[640px]:min-w-[200px]">
                      <a [routerLink]="['/tickets', ticket.id]" class="font-medium text-black hover:underline" [title]="'nx.atk.k.openOne' | translate: { title: ticket.title }">{{ ticket.title }}</a>
                      @if (ticket.description) {
                        <div class="mt-0.5 max-w-xs truncate text-[12px] text-secondary" [title]="ticket.description">{{ ticket.description }}</div>
                      }
                      <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] min-[768px]:hidden">
                        <span class="inline-flex items-center gap-1 font-semibold min-[640px]:hidden" [class]="getPriorityColor(ticket.priority)"><app-icon name="flag" [size]="14" />{{ getPriorityLabel(ticket.priority) }}</span>
                        <span class="chip min-[640px]:hidden" [class]="getStatusColor(ticket.status)">{{ getStatusLabel(ticket.status) }}</span>
                        <span class="min-w-0 truncate text-secondary">{{ getPartnerName(ticket.relatedPartnerId || ticket.partnerId) }}</span>
                      </div>
                    </td>
                    <td class="hidden whitespace-nowrap min-[1024px]:table-cell"><app-category-pill [categoryId]="ticket.categoryId" [showEmpty]="true" /></td>
                    <td class="hidden whitespace-nowrap min-[1280px]:table-cell"><span class="chip chip-white">{{ ticket.type ? typeLabel(ticket.type) : ('nx.atk.na' | translate) }}</span></td>
                    <td class="t-muted hidden whitespace-nowrap min-[768px]:table-cell">{{ getPartnerName(ticket.relatedPartnerId || ticket.partnerId) }}</td>
                    <td class="hidden whitespace-nowrap min-[1024px]:table-cell">
                      @if (taskProgress(ticket); as p) {
                        @if (p.total > 0) {
                          <a [routerLink]="['/tickets', ticket.id]" class="inline-flex items-center gap-2" [title]="'nx.atk.doneOf' | translate: { done: p.done, total: p.total }">
                            <span class="num text-[12px] font-semibold" [class]="p.done === p.total ? 'text-conf-high' : 'text-secondary'">{{ p.done }}/{{ p.total }}</span>
                            <span class="h-1.5 w-16 overflow-hidden rounded-full bg-tile">
                              <span class="block h-full rounded-full" [class]="p.done === p.total ? 'bg-primary' : 'bg-black'" [style.width.%]="p.percent"></span>
                            </span>
                          </a>
                        } @else {
                          <a [routerLink]="['/tickets', ticket.id]" class="inline-flex items-center gap-1 text-[12px] text-secondary hover:text-black" [title]="'nx.atk.k.addTasks' | translate">
                            <app-icon name="add_task" [size]="14" />{{ 'nx.atk.add' | translate }}
                          </a>
                        }
                      }
                    </td>
                    <td class="hidden whitespace-nowrap min-[1024px]:table-cell">
                      <span class="flex items-center gap-2">
                        <app-avatar [text]="getAssigneeInitials(ticket.assignedToUserId)" [size]="22" />
                        {{ getAssigneeDisplayName(ticket.assignedToUserId) }}
                      </span>
                    </td>
                    <td class="hidden whitespace-nowrap min-[640px]:table-cell"><span class="chip" [class]="getStatusColor(ticket.status)">{{ getStatusLabel(ticket.status) }}</span></td>
                    <td class="t-muted num hidden whitespace-nowrap text-[12px] min-[1280px]:table-cell">{{ createdLine(ticket) || '—' }}</td>
                    <td class="whitespace-nowrap text-end">
                      <span class="inline-flex gap-1">
                        @if (canWrite()) {
                          <button type="button" (click)="openEditTicketModal(ticket)" class="btn btn-white btn-icon btn-sm w-8" [title]="'nx.atk.k.edit' | translate" [attr.aria-label]="'nx.atk.k.editOne' | translate: { title: ticket.title }">
                            <app-icon name="edit" [size]="16" />
                          </button>
                        }
                        @if (state.currentUserPermissions().canDeleteRecords) {
                          <button type="button" (click)="openDeleteModal(ticket)" class="btn btn-white btn-icon btn-sm w-8 text-danger" [title]="'tickets.deleteTicket' | translate" [attr.aria-label]="'nx.atk.k.deleteOne' | translate: { title: ticket.title }">
                            <app-icon name="delete" [size]="16" />
                          </button>
                        }
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="11">
                      <app-empty-state icon="support_agent" [title]="(hasActiveFilters() ? 'nx.atk.k.noMatch' : 'nx.atk.k.empty') | translate"
                        [text]="(hasActiveFilters() ? 'nx.atk.noMatchText' : 'nx.atk.k.emptyText') | translate" />
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (filteredTickets().length > 0) {
            <app-paginator [total]="filteredTickets().length" [size]="ticketsPageSize()" (sizeChange)="ticketsPageSize.set($event)" [sizes]="[10, 20, 50]"
              [page]="ticketsPage() - 1" (pageChange)="ticketsPage.set($event + 1)" />
          }
        }
      </section>
      @if (ticketsService.error$()) {
        <app-data-status-banner class="mt-2" [error]="ticketsService.error$()" />
      }
    </app-page>

    <!-- Ticket dialog (create / edit) -->
    <app-dialog [open]="modalOpen()" [title]="(isEditing() ? 'nx.atk.k.editTitle' : 'nx.atk.k.newTitle') | translate" [width]="600" [closeLabel]="'nx.common.close' | translate" (closed)="modalOpen.set(false)">
      @if (modalOpen()) {
        <div class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4">
          <label><span class="field-label">{{ 'nx.atk.k.col.subject' | translate }} *</span>
            <input class="field" type="text" [(ngModel)]="newTicket.title" [placeholder]="'nx.atk.k.f.titlePlaceholder' | translate" /></label>
          <div class="grid gap-3 min-[640px]:grid-cols-2">
            <label><span class="field-label">{{ 'nx.atk.k.f.type' | translate }}</span>
              <select class="field" [(ngModel)]="newTicket.type">
                @for (t of state.ticketTypes(); track t) { <option [value]="t">{{ typeLabel(t) }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'nx.atk.k.col.partner' | translate }}</span>
              <select class="field" [(ngModel)]="newTicket.relatedPartnerId">
                <option value="">{{ 'nx.atk.k.f.pickPartner' | translate }}</option>
                @for (p of state.partners(); track p.id) { <option [value]="p.id">{{ p.name }} ({{ ('nx.e.type.' + p.type) | translate }})</option> }
              </select></label>
          </div>
          <label><span class="field-label">{{ 'nx.atk.k.f.assignedTo' | translate }}</span>
            <select class="field" [(ngModel)]="newTicket.assignedToUserId">
              <option value="">{{ 'nx.atk.k.f.pickAssignee' | translate }}</option>
              @for (user of state.users(); track user.id) { <option [value]="user.id">{{ user.displayName }} ({{ user.role }})</option> }
            </select></label>
          <div><span class="field-label">{{ 'nx.atk.cat.label' | translate }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
            <app-category-picker [(value)]="newTicket.categoryId" [hint]="'nx.atk.k.f.catHint' | translate" /></div>
          <app-project-picker [(value)]="newTicket.missionId" [partnerId]="newTicket.relatedPartnerId" />
          <div class="grid grid-cols-2 gap-3">
            <label><span class="field-label">{{ 'nx.atk.priority' | translate }}</span>
              <select class="field" [(ngModel)]="newTicket.priority">
                <option value="LOW">{{ getPriorityLabel('LOW') }}</option>
                <option value="MEDIUM">{{ getPriorityLabel('MEDIUM') }}</option>
                <option value="HIGH">{{ getPriorityLabel('HIGH') }}</option>
                <option value="URGENT">{{ getPriorityLabel('URGENT') }}</option>
              </select></label>
            <label><span class="field-label">{{ 'nx.col.status' | translate }}</span>
              <select class="field" [(ngModel)]="newTicket.status">
                @for (s of statusOptions; track s) { <option [value]="s">{{ getStatusLabel(s) }}</option> }
              </select></label>
          </div>
          <label><span class="field-label">{{ 'nx.atk.description' | translate }}</span>
            <textarea class="field h-auto py-2.5" rows="3" [(ngModel)]="newTicket.description" [placeholder]="'nx.atk.k.f.descPlaceholder' | translate"></textarea></label>
          @if (isEditing() && editingTicketId()) {
            <app-attachments ownerEntityType="TICKET" [ownerEntityId]="editingTicketId()!" [canWrite]="canWrite()" />
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="modalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveTicket()" [disabled]="!newTicket.title.trim()">{{ (isEditing() ? 'nx.atk.k.saveChanges' : 'nx.atk.k.create') | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Delete confirmation -->
    <app-dialog [open]="deleteModalOpen() && !!ticketToDelete()" [title]="'tickets.deleteTicket' | translate" [width]="420" [closeLabel]="'nx.common.close' | translate" (closed)="cancelDelete()">
      @if (ticketToDelete(); as doomed) {
        <p class="text-[13px] text-secondary">{{ 'nx.atk.k.deleteAsk' | translate }}</p>
        <div class="card mt-3 px-4 py-3">
          <div class="text-[14px] font-semibold">{{ doomed.title }}</div>
          @if (doomed.id) { <div class="num mt-0.5 text-[12px] text-faint">#{{ doomed.id.slice(0, 8) }}</div> }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="cancelDelete()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="deleteConfirm()"><app-icon name="delete" [size]="16" /> {{ 'nx.common.delete' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class TicketsComponent {
  state = inject(CrmStateService);
  ticketsService = inject(TicketsService);
  tasksService = inject(TasksService);
  categories = inject(CategoriesService);

  canCreate(): boolean { return this.state.hasAuthority('TICKETS_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('TICKETS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('TICKETS_DELETE'); }

  modalOpen = signal(false);
  isEditing = signal(false);
  editingTicketId = signal<string | null>(null);
  priorityFilter = signal<TicketPriority | null>(null);
  statusFilter = signal<TicketStatus | null>(null);
  typeFilter = signal<string | null>(null);
  /** '' = every category, 'NONE' = tickets without one, otherwise a category id. */
  categoryFilter = signal<string>('');

  /** Narrow the list to tickets assigned to one user ('NONE' = unassigned, '' = everyone). Remembered across sessions. */
  assigneeFilter = signal<string>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(TICKET_ASSIGNEE_FILTER_KEY) || '' : ''
  );

  setAssigneeFilter(value: string) {
    this.assigneeFilter.set(value);
    this.ticketsPage.set(1);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TICKET_ASSIGNEE_FILTER_KEY, value);
    }
  }

  searchTerm = signal('');

  setSearch(value: string) {
    this.searchTerm.set(value ?? '');
    this.ticketsPage.set(1);
  }

  filteredTickets = computed(() => {
    const priority = this.priorityFilter();
    const status = this.statusFilter();
    const type = this.typeFilter();
    const category = this.categoryFilter();
    const assignee = this.assigneeFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.ticketsService.allTickets().filter(t =>
      (!q || t.title.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q) || t.id.toLowerCase().includes(q) ||
        this.getPartnerName(t.relatedPartnerId || t.partnerId).toLowerCase().includes(q)) &&
      (!priority || t.priority === priority) &&
      (!status || t.status === status) &&
      (!type || t.type === type) &&
      (!category || (category === 'NONE' ? !t.categoryId : t.categoryId === category)) &&
      (!assignee || (assignee === 'NONE' ? !t.assignedToUserId : t.assignedToUserId === assignee))
    );
  });

  hasActiveFilters = computed(() => !!this.searchTerm() || !!this.priorityFilter() || !!this.statusFilter() || !!this.typeFilter() || !!this.categoryFilter() || !!this.assigneeFilter());

  ticketStatusOptions = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
  selectedTicketIds = signal<Set<string>>(new Set());

  allTicketsOnPageSelected = computed(() => {
    const page = this.paginatedTickets();
    if (page.length === 0) return false;
    const selected = this.selectedTicketIds();
    return page.every(t => selected.has(t.id));
  });

  toggleTicketSelect(id: string, event: Event) {
    event.stopPropagation();
    const current = new Set(this.selectedTicketIds());
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    this.selectedTicketIds.set(current);
  }

  isTicketSelected(id: string): boolean {
    return this.selectedTicketIds().has(id);
  }

  toggleSelectAllTickets(event: Event) {
    const checked = (event.target as HTMLInputElement).checked;
    const current = new Set(this.selectedTicketIds());
    for (const ticket of this.paginatedTickets()) {
      if (checked) {
        current.add(ticket.id);
      } else {
        current.delete(ticket.id);
      }
    }
    this.selectedTicketIds.set(current);
  }

  clearTicketSelection() {
    this.selectedTicketIds.set(new Set());
  }

  bulkAssignTicketOwner(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const ids = this.selectedTicketIds();
    for (const id of ids) {
      this.ticketsService.patchTicket(id, { assignedToUserId: value });
    }
  }

  bulkChangeTicketStatus(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (!value) return;
    const ids = this.selectedTicketIds();
    for (const id of ids) {
      this.ticketsService.patchTicket(id, { status: value as TicketStatus });
    }
  }

  bulkExportTickets() {
    const ids = this.selectedTicketIds();
    const tickets = this.ticketsService.allTickets().filter(t => ids.has(t.id));
    const header = ['Title', 'Category', 'Type', 'Priority', 'Status', 'Assignee'];
    const escapeCsv = csvCell;
    const rows = tickets.map(t => [
      escapeCsv(t.title),
      escapeCsv(this.categories.get(t.categoryId)?.name || ''),
      escapeCsv(t.type || ''),
      escapeCsv(t.priority),
      escapeCsv(t.status),
      escapeCsv(this.getAssigneeDisplayName(t.assignedToUserId))
    ].join(','));
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tickets-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  ticketsPage = signal(1);
  ticketsPageSize = signal(10);
  ticketsTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredTickets().length / this.ticketsPageSize())));
  paginatedTickets = computed(() => {
    const start = (this.ticketsPage() - 1) * this.ticketsPageSize();
    return this.filteredTickets().slice(start, start + this.ticketsPageSize());
  });

  clearFilters() {
    this.searchTerm.set('');
    this.priorityFilter.set(null);
    this.statusFilter.set(null);
    this.typeFilter.set(null);
    this.categoryFilter.set('');
    this.setAssigneeFilter('');
  }

  /**
   * "2/5 tasks" for a row. Once the Tasks store is loaded it is the live source (a task
   * completed on the board is reflected here at once); before that, the counts the ticket
   * API returned with the row are used.
   */
  taskProgress(ticket: Ticket): { total: number; done: number; percent: number } {
    let total: number; let done: number;
    if (this.tasksService.isLoaded()) {
      const tasks = this.tasksService.relatedTo({ relatedEntityType: 'TICKET', relatedEntityId: ticket.id });
      total = tasks.length;
      done = tasks.filter(t => t.status === 'Completed').length;
    } else {
      total = ticket.taskCount ?? 0;
      done = ticket.taskDoneCount ?? 0;
    }
    return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
  }

  constructor() {
    this.ticketsService.load();
    this.tasksService.load();
    this.state.loadPartners();
    this.categories.load();
    const filter = this.state.ticketFilter();
    if (filter?.priority && ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].includes(filter.priority)) {
      this.priorityFilter.set(filter.priority as TicketPriority);
      this.state.ticketFilter.set(null);
    }

    effect(() => {
      const action = this.state.pendingQuickAction();
      if (!action) return;
      if (action.id === 'new-ticket') {
        this.openNewTicketModal();
        this.state.pendingQuickAction.set(null);
      } else if (action.id === 'open-ticket' && action.payload) {
        const ticket = this.ticketsService.allTickets().find(t => t.id === action.payload);
        if (ticket) {
          this.openEditTicketModal(ticket);
          this.state.pendingQuickAction.set(null);
        }
        // if not found yet (tickets still loading), leave the signal set so this effect re-runs
        // once ticketsService.allTickets() updates and the ticket becomes findable.
      }
    });
  }

  // Delete confirmation
  deleteModalOpen = signal(false);
  ticketToDelete = signal<Ticket | null>(null);

  openDeleteModal(ticket: Ticket) {
    if (!this.canDelete()) return;
    this.ticketToDelete.set(ticket);
    this.deleteModalOpen.set(true);
  }

  cancelDelete() {
    this.deleteModalOpen.set(false);
    this.ticketToDelete.set(null);
  }

  deleteConfirm() {
    if (!this.canDelete()) return;
    const ticket = this.ticketToDelete();
    if (ticket) {
      this.ticketsService.deleteTicket(ticket.id);
    }
    this.deleteModalOpen.set(false);
    this.ticketToDelete.set(null);
  }

  newTicket = {
    title: '',
    description: '',
    relatedPartnerId: '',
    assignedToUserId: '',
    categoryId: '',
    priority: 'MEDIUM' as TicketPriority,
    status: 'OPEN' as TicketStatus,
    type: 'Software issue',
    missionId: ''
  };

  openNewTicketModal() {
    if (!this.canCreate()) return;
    this.isEditing.set(false);
    this.editingTicketId.set(null);
    this.newTicket = {
      title: '',
      description: '',
      relatedPartnerId: this.state.partners()[0]?.id || '',
      assignedToUserId: this.state.users()[0]?.id || '',
      categoryId: '',
      priority: 'MEDIUM',
      status: 'OPEN',
      type: this.state.ticketTypes()[0] || 'Software issue',
      missionId: ''
    };
    this.modalOpen.set(true);
  }

  openEditTicketModal(ticket: Ticket) {
    if (!this.canWrite()) return;
    this.isEditing.set(true);
    this.editingTicketId.set(ticket.id);
    this.newTicket = {
      title: ticket.title,
      description: ticket.description || '',
      relatedPartnerId: ticket.relatedPartnerId || ticket.partnerId || '',
      assignedToUserId: ticket.assignedToUserId || '',
      categoryId: ticket.categoryId || '',
      priority: ticket.priority,
      status: ticket.status,
      type: ticket.type || this.state.ticketTypes()[0] || 'Software issue',
      missionId: ticket.missionId || ''
    };
    this.modalOpen.set(true);
  }

  saveTicket() {
    const allowed = this.isEditing() ? this.canWrite() : this.canCreate();
    if (!allowed || !this.newTicket.title.trim()) return;

    if (this.isEditing() && this.editingTicketId()) {
      this.ticketsService.patchTicket(this.editingTicketId()!, {
        title: this.newTicket.title,
        description: this.newTicket.description,
        relatedPartnerId: this.newTicket.relatedPartnerId || undefined,
        partnerId: this.newTicket.relatedPartnerId || undefined,
        relatedEntityType: this.newTicket.relatedPartnerId ? 'PARTNER' : undefined,
        relatedEntityId: this.newTicket.relatedPartnerId || undefined,
        assignedToUserId: this.newTicket.assignedToUserId || undefined,
        categoryId: this.newTicket.categoryId || undefined,
        priority: this.newTicket.priority,
        status: this.newTicket.status,
        type: this.newTicket.type,
        missionId: this.newTicket.missionId || null
      });
    } else {
      const partnerId = this.newTicket.relatedPartnerId || undefined;
      this.ticketsService.addTicket({
        title: this.newTicket.title,
        description: this.newTicket.description,
        // The backend reads the partner from `partnerId` / the generic link pair, not from
        // `relatedPartnerId` (a frontend-only alias kept for the table's existing readers).
        partnerId,
        relatedEntityType: partnerId ? 'PARTNER' : undefined,
        relatedEntityId: partnerId,
        assignedToUserId: this.newTicket.assignedToUserId || undefined,
        categoryId: this.newTicket.categoryId || undefined,
        status: this.newTicket.status,
        priority: this.newTicket.priority,
        type: this.newTicket.type,
        missionId: this.newTicket.missionId || undefined,
        assignedByUserId: this.state.currentUserId()
      });
    }
    this.modalOpen.set(false);
  }

  getPartnerName(id: string | undefined) {
    return this.state.partners().find(p => p.id === id)?.name || this.i18n.t('nx.atk.unknown');
  }

  getAssigneeDisplayName(userId: string | undefined): string {
    return this.state.users().find(u => u.id === userId)?.displayName || this.i18n.t('leads.unassigned');
  }

  getAssigneeInitials(userId: string | undefined): string {
    const user = this.state.users().find(u => u.id === userId);
    return user?.initials || 'U';
  }

  getPriorityLabel(priority: TicketPriority): string {
    return this.i18n.t('nx.e.ticketPriority.' + priority);
  }

  getStatusLabel(status: TicketStatus): string {
    return this.i18n.t('nx.e.ticketStatus.' + status);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A ticket came back from the trash (PLAN.md row X-01): read the list again. */
  protected trashRestored(): void {
    this.ticketsService.isLoaded.set(false);
    this.ticketsService.load();
  }

  private i18n = inject(TranslationService);
  private router = inject(Router);
  readonly priorityOptions: TicketPriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];
  readonly statusOptions: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

  getPriorityColor(priority: TicketPriority): string {
    return { URGENT: 'text-danger', HIGH: 'text-conf-mid', MEDIUM: 'text-conf-high', LOW: 'text-secondary' }[priority];
  }
  getStatusColor(status: TicketStatus): string {
    return { OPEN: 'chip-neg', IN_PROGRESS: 'chip-neutral text-conf-mid', RESOLVED: 'chip-pos', CLOSED: 'chip-neutral' }[status];
  }
  statusText(status: string): string { return this.getStatusLabel(status as TicketStatus); }
  /** The three built-in types are translated; a type the organization added shows as it was typed. */
  typeLabel(type: string): string {
    const key = 'nx.e.ticketType.' + type.replace(/\W/g, '');
    const label = this.i18n.t(key);
    return label === key ? type : label;
  }
  /** "Creator · date" (the old created-by badge). */
  createdLine(ticket: Ticket): string {
    const by = ticket.createdBy ? this.state.users().find(u => u.id === ticket.createdBy)?.displayName ?? '' : '';
    const on = ticket.createdAt ? new Date(ticket.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return [by, on].filter(Boolean).join(' · ');
  }
  /** Grey part of the hero figure: how many of the tickets in view are still open. */
  heroTrailing = computed(() => {
    const n = this.filteredTickets().filter(t => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length;
    return n > 0 ? ' · ' + this.i18n.t('nx.atk.k.nOpen', { n }) : '';
  });

  // Voice commands of this page (voice/commands/tickets.commands.ts) act through these.
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** The page may have just been opened by the command: the tickets get a moment to arrive. */
  private async ticketNamed(spoken: unknown): Promise<Ticket> {
    for (let waited = 0; !this.ticketsService.allTickets().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    return this.pick(this.ticketsService.allTickets(), t => t.title, spoken);
  }
  private allow(ok: boolean): void { if (!ok) throw new VoiceError('nx.atk.voice.notAllowed'); }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'tickets.form': () => { this.allow(this.canCreate()); this.openNewTicketModal(); },
    'tickets.create': title => {
      this.allow(this.canCreate());
      this.openNewTicketModal();
      this.newTicket.title = String(title);
      this.saveTicket();
    },
    'tickets.open': async title => { await this.router.navigate(['/tickets', (await this.ticketNamed(title)).id]); },
    'tickets.edit': async title => { this.allow(this.canWrite()); this.openEditTicketModal(await this.ticketNamed(title)); },
    'tickets.delete': async title => { this.allow(this.canDelete()); this.openDeleteModal(await this.ticketNamed(title)); },
    'tickets.status': async (title, status) => {
      this.allow(this.canWrite());
      this.ticketsService.patchTicket((await this.ticketNamed(title)).id, { status: String(status) as TicketStatus });
    },
    'tickets.priority': async (title, priority) => {
      this.allow(this.canWrite());
      this.ticketsService.patchTicket((await this.ticketNamed(title)).id, { priority: String(priority) as TicketPriority });
    },
    'tickets.assign': async (title, user) => {
      this.allow(this.canWrite());
      this.ticketsService.patchTicket((await this.ticketNamed(title)).id, { assignedToUserId: this.pick(this.state.users(), u => u.displayName, user).id });
    },
    'tickets.search': query => this.setSearch(String(query)),
    'tickets.filter.status': s => { this.statusFilter.set(String(s) as TicketStatus); this.ticketsPage.set(1); },
    'tickets.filter.priority': p => { this.priorityFilter.set(String(p) as TicketPriority); this.ticketsPage.set(1); },
    'tickets.filter.type': name => { this.typeFilter.set(this.pick(this.state.ticketTypes(), t => this.typeLabel(t), name)); this.ticketsPage.set(1); },
    'tickets.filter.category': name => { this.categoryFilter.set(this.pick(this.categories.categories(), c => c.name, name).id); this.ticketsPage.set(1); },
    'tickets.filter.assignee': user => this.setAssigneeFilter(this.pick(this.state.users(), u => u.displayName, user).id),
    'tickets.filter.mine': () => this.setAssigneeFilter(this.state.currentUserId()),
    'tickets.filter.unassigned': () => this.setAssigneeFilter('NONE'),
    'tickets.filter.clear': () => this.clearFilters(),
    'tickets.selectAll': () => this.selectedTicketIds.set(new Set(this.filteredTickets().map(t => t.id))),
    'tickets.selection.clear': () => this.clearTicketSelection(),
    'tickets.export': () => {
      if (!this.selectedTicketIds().size) throw new VoiceError('nx.atk.voice.noSelection');
      this.bulkExportTickets();
    },
  }));
}
