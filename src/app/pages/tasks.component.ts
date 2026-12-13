import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, inject, signal, computed } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DragDropModule, CdkDragDrop, transferArrayItem } from '@angular/cdk/drag-drop';
import { CrmStateService, Task, Ticket, TicketStatus, TicketPriority } from '../services/crm-state.service';
import { CategoriesService, TasksService, TicketsService } from '../services/domains';
import { DataStatusBannerComponent } from '../shared/data-status-banner.component';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { RelatedEntityPickerComponent } from '../shared/related-entity-picker.component';
import { UserPickerComponent } from '../shared/user-picker.component';
import { ProjectPickerComponent } from '../shared/project-picker.component';
import { RelatedEntityService } from '../services/related-entity.service';
import { EntityLink } from '../shared/related-entity.model';
import { ConfirmService } from '../shared/ui/confirm.service';
import { TASK_ASSIGNEE_FILTER_KEY } from '../shared/assignee-filter-keys';
import { CategoryPillComponent } from '../shared/ui/category-pill.component';
import { CategoryPickerComponent } from '../shared/ui/category-picker.component';
import { csvCell } from '../shared/csv.util';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { AvatarComponent } from '../kit/avatar.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

type TaskScope = 'open' | 'overdue' | 'completed' | 'all';
type TaskSort = 'smart' | 'due' | 'priority' | 'newest';
type TaskView = 'tickets' | 'list' | 'kanban';

/** Tasks that share a ticket (or, under key `NONE`, the ones that belong to no ticket). */
interface TaskGroup {
  key: string;
  ticket?: Ticket;
  /** Tasks to show (after the tab and filters). */
  tasks: Task[];
  /** Progress counts cover every task on the ticket, whatever the tab is hiding. */
  total: number;
  done: number;
  percent: number;
  overdue: number;
}

const NO_TICKET = 'NONE';

/** Tasks: by ticket, as a flat list, or as a board. Logic carried over from bento-crm. */
@Component({
  selector: 'app-tasks',
  imports: [TrashButtonComponent, 
    DatePipe, NgTemplateOutlet, FormsModule, DragDropModule, RouterLink, DataStatusBannerComponent, TranslatePipe, RelatedEntityPickerComponent,
    UserPickerComponent, ProjectPickerComponent, CategoryPillComponent, CategoryPickerComponent, PageComponent, DialogComponent, IconComponent, AvatarComponent,
    PaginatorComponent, SegmentedComponent, EmptyStateComponent,
  ],
  styles: [`
    .kanban-column.cdk-drop-list-dragging .kanban-card:not(.cdk-drag-placeholder) { transition: transform 250ms cubic-bezier(0, 0, 0.2, 1); }
    .kanban-card.cdk-drag-placeholder { opacity: 0; }
    .kanban-card.cdk-drag-preview { border-radius: 14px; box-shadow: var(--shadow-pop); rotate: 3deg; transition: none; }
    .kanban-card { transition: transform 200ms cubic-bezier(0, 0, 0.2, 1); }
  `],
  template: `
    <app-page [label]="'nx.pill.tasks' | translate" [figure]="'' + visibleCount()" [trailing]="heroTrailing()" [loading]="tasksService.isLoading$()"
      [action]="canCreate() ? ('tasks.newTask' | translate) : ''" (act)="openCreateTaskModal()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.atk.t.subtitle' | translate }}</p>

      <div class="mb-2 grid gap-2 min-[1024px]:grid-cols-2">
        <app-segmented [options]="viewOptions()" [value]="activeView()" (valueChange)="pickView($event)" [attr.aria-label]="'nx.atk.t.view' | translate" />
        @if (activeView() !== 'kanban') {
          <app-segmented [options]="scopeOptions()" [value]="scope()" (valueChange)="pickScope($event)" [attr.aria-label]="'nx.atk.t.scope' | translate" />
        }
      </div>

      <section class="card mb-2 px-5 py-4">
        <div class="grid grid-cols-2 gap-2 min-[768px]:flex min-[768px]:flex-wrap min-[768px]:items-center">
          <input type="search" class="field col-span-2 min-[768px]:w-[240px]" [placeholder]="'nx.atk.t.search' | translate" [attr.aria-label]="'nx.atk.t.searchLabel' | translate"
                 [ngModel]="searchTerm()" (ngModelChange)="setSearch($event)" />
          <select class="field min-[768px]:w-auto" [ngModel]="activePriorityFilter()" (ngModelChange)="activePriorityFilter.set($event); resetPages()" [attr.aria-label]="'nx.atk.t.filterPriority' | translate">
            <option [ngValue]="null">{{ 'nx.atk.allPriorities' | translate }}</option>
            @for (p of priorityOptions; track p) { <option [value]="p">{{ taskPriorityLabel(p) }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="categoryFilter()" (ngModelChange)="categoryFilter.set($event); resetPages()" [attr.aria-label]="'nx.atk.t.filterCategory' | translate">
            <option value="">{{ 'nx.atk.allCategories' | translate }}</option>
            <option value="NONE">{{ 'nx.atk.cat.none' | translate }}</option>
            @for (c of categories.categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="assigneeFilter()" (ngModelChange)="setAssigneeFilter($event)" [attr.aria-label]="'nx.atk.t.filterAssignee' | translate">
            <option value="">{{ 'nx.atk.allAssignees' | translate }}</option>
            <option value="NONE">{{ 'leads.unassigned' | translate }}</option>
            @for (user of state.users(); track user.id) { <option [value]="user.id">{{ user.displayName }}</option> }
          </select>
          <select class="field min-[768px]:w-auto" [ngModel]="linkFilter()" (ngModelChange)="linkFilter.set($event); resetPages()" [attr.aria-label]="'nx.atk.t.filterLink' | translate">
            <option value="">{{ 'nx.atk.t.link.all' | translate }}</option>
            <option value="TICKET">{{ 'nx.atk.t.link.TICKET' | translate }}</option>
            <option value="DEAL">{{ 'nx.atk.t.link.DEAL' | translate }}</option>
            <option value="PARTNER">{{ 'nx.atk.t.link.PARTNER' | translate }}</option>
            <option value="NONE">{{ 'nx.atk.t.link.NONE' | translate }}</option>
          </select>
          @if (activeView() === 'list') {
            <select class="field min-[768px]:w-auto" [ngModel]="sortBy()" (ngModelChange)="sortBy.set($event); resetPages()" [attr.aria-label]="'nx.atk.t.sort' | translate">
              @for (s of sortOptions; track s) { <option [value]="s">{{ ('nx.atk.t.sort.' + s) | translate }}</option> }
            </select>
          }
          @if (activeView() === 'tickets' && groups().length > 1) {
            <button type="button" class="btn btn-white btn-sm" (click)="allCollapsed() ? expandAll() : collapseAll()">
              <app-icon [name]="allCollapsed() ? 'unfold_more' : 'unfold_less'" [size]="16" />
              {{ (allCollapsed() ? 'nx.atk.t.expandAll' : 'nx.atk.t.collapseAll') | translate }}
            </button>
          }
          @if (hasActiveFilters()) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()"><app-icon name="close" [size]="16" /> {{ 'nx.atk.clear' | translate }}</button>
          }
          <span class="num col-span-2 text-[12px] text-secondary min-[768px]:ms-auto">
            {{ (visibleCount() === 1 ? 'nx.atk.t.countOne' : 'nx.atk.t.countMany') | translate: { n: visibleCount() } }}@if (activeView() === 'tickets' && ticketGroupCount() > 0) { · {{ (ticketGroupCount() === 1 ? 'nx.atk.k.countOne' : 'nx.atk.k.countMany') | translate: { n: ticketGroupCount() } }}}
          </span>
          <app-trash-button type="tasks" (restored)="trashRestored()" />
        </div>

        @if (selectedIds().size > 0 && activeView() !== 'kanban') {
          <div class="card-dark mt-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-[13px]">
            <span class="num font-semibold">{{ 'nx.atk.selected' | translate: { n: selectedIds().size } }}</span>
            @if (canWrite()) {
              <select class="field h-9 w-auto" (change)="bulkAssign($event)" [attr.aria-label]="'nx.atk.t.bulkAssignLabel' | translate">
                <option value="">{{ 'nx.atk.t.bulkAssign' | translate }}</option>
                @for (u of state.users(); track u.id) { <option [value]="u.id">{{ u.displayName }}</option> }
              </select>
              <select class="field h-9 w-auto" (change)="bulkChangeStatus($event)" [attr.aria-label]="'nx.atk.t.bulkStatusLabel' | translate">
                <option value="">{{ 'nx.atk.t.bulkStatus' | translate }}</option>
                @for (s of statusOptions; track s) { <option [value]="s">{{ taskStatusLabel(s) }}</option> }
              </select>
              <select class="field h-9 w-auto max-w-[240px]" (change)="bulkAttach($event)" [attr.aria-label]="'nx.atk.t.bulkAttachLabel' | translate">
                <option value="">{{ 'nx.atk.t.bulkAttach' | translate }}</option>
                @for (t of ticketChoices().open; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
              </select>
            }
            <button type="button" class="btn btn-white btn-sm" (click)="bulkExport()"><app-icon name="download" [size]="16" /> {{ 'nx.atk.exportCsv' | translate }}</button>
            <button type="button" class="btn btn-sm bg-dark-2 text-white" (click)="clearSelection()">{{ 'nx.atk.clear' | translate }}</button>
          </div>
        }
      </section>

      @if (tasksService.isLoading$()) {
        <app-data-status-banner [loading]="true" [variant]="'rows'" [columns]="6" [rows]="8" />
      } @else {

      <!-- One task, as a checklist line. showLink adds the record chip (list view / standalone group). -->
      <ng-template #taskRow let-task let-showLink="showLink">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2 border-s-[3px] border-t border-t-line px-4 py-3 first:border-t-0 hover:bg-white"
             [class]="rowEdge(task) + (selectedIds().has(task.id) ? ' bg-white' : '')">
          <input type="checkbox" class="cursor-pointer" [checked]="selectedIds().has(task.id)" (change)="toggleSelect(task.id)" [attr.aria-label]="'nx.atk.t.selectOne' | translate: { title: task.title }" />
          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleDone(task)" [disabled]="!canWrite()"
                  [title]="(task.status === 'Completed' ? 'nx.atk.t.reopen' : 'nx.atk.t.markDone') | translate"
                  [attr.aria-label]="(task.status === 'Completed' ? 'nx.atk.t.reopenOne' : 'nx.atk.t.markDoneOne') | translate: { title: task.title }">
            <app-icon [name]="statusIcon(task.status)" [size]="18" [class]="statusIconInk(task.status)" />
          </button>

          <div class="min-w-[200px] flex-1 basis-[260px]">
            <div class="flex items-start gap-2">
              <button type="button" (click)="openEditModal(task)" [disabled]="!canWrite()"
                      class="min-w-0 break-words border-0 bg-transparent p-0 text-start text-[14px] font-medium enabled:hover:underline"
                      [class]="task.status === 'Completed' ? 'text-faint line-through' : 'text-black'"
                      [title]="createdTooltip(task)">{{ task.title }}</button>
              <app-category-pill class="shrink-0" [categoryId]="task.categoryId" [note]="isOnTicket(task) ? ('nx.atk.t.sameAsTicket' | translate) : ''" />
            </div>
            @if (task.description) {
              <div class="mt-0.5 max-w-[520px] truncate text-[12px] text-secondary" [title]="task.description">{{ task.description }}</div>
            }
            @if (showLink) {
              @if (getRelatedLabel(task); as label) {
                <div class="mt-1.5">
                  @if (ticketRoute(task); as route) {
                    <a [routerLink]="route" class="chip chip-white max-w-full hover:underline" [title]="'nx.atk.openTicket' | translate">
                      <app-icon [name]="getRelatedIcon(task)" [size]="13" />
                      <span class="max-w-[280px] truncate">{{ label }}</span>
                    </a>
                  } @else {
                    <span class="chip chip-white max-w-full">
                      <app-icon [name]="getRelatedIcon(task)" [size]="13" />
                      <span class="max-w-[280px] truncate">{{ label }}</span>
                    </span>
                  }
                </div>
              }
            }
          </div>

          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            @if (task.priority) {
              <span class="chip" [class]="priorityTone(task.priority)">{{ taskPriorityLabel(task.priority) }}</span>
            }
            @if (task.assignedToUserId) {
              <span class="flex min-w-0 items-center gap-1.5 text-[12px] text-secondary" [title]="getAssigneeName(task.assignedToUserId)">
                <app-avatar [name]="getAssigneeName(task.assignedToUserId)" [size]="20" />
                <span class="max-w-[140px] truncate">{{ getAssigneeName(task.assignedToUserId) }}</span>
              </span>
            } @else if (task.status !== 'Completed' && canWrite()) {
              <button type="button" (click)="openAssignModal(task)" class="btn btn-white btn-sm px-2.5">
                <app-icon name="person_add" [size]="16" /> {{ 'nx.atk.assign' | translate }}
              </button>
            } @else {
              <span class="text-[12px] text-faint">{{ 'leads.unassigned' | translate }}</span>
            }
            @if (dueInfo(task); as due) {
              <span class="num inline-flex items-center gap-1 whitespace-nowrap text-[12px]" [class]="due.cls" [title]="due.title">
                <app-icon [name]="due.icon" [size]="14" />{{ due.label }}
              </span>
            } @else {
              <span class="text-faint">—</span>
            }
            <select [ngModel]="task.status" (ngModelChange)="tasksService.updateStatus(task.id, $event)" [disabled]="!canWrite()"
                    class="field h-8 w-auto pe-7 text-[12px]" [attr.aria-label]="'nx.atk.t.statusOf' | translate: { title: task.title }">
              @if (!statusOptions.includes(task.status)) { <option [value]="task.status">{{ taskStatusLabel(task.status) }}</option> }
              @for (st of statusOptions; track st) { <option [value]="st">{{ taskStatusLabel(st) }}</option> }
            </select>
          </div>

          <div class="ms-auto inline-flex items-center gap-1">
            @if (canWrite()) {
              @if (task.status === 'Pending' || task.status === 'Blocked') {
                <button type="button" (click)="tasksService.updateStatus(task.id, 'In Progress')" class="btn btn-white btn-icon btn-sm w-8"
                        [title]="(task.status === 'Blocked' ? 'nx.atk.t.resume' : 'nx.atk.t.start') | translate" [attr.aria-label]="'nx.atk.t.startOne' | translate: { title: task.title }">
                  <app-icon name="play_arrow" [size]="16" />
                </button>
              }
              @if (task.status !== 'Completed') {
                <button type="button" (click)="openAssignModal(task)" class="btn btn-white btn-icon btn-sm w-8" [title]="'nx.atk.assign' | translate" [attr.aria-label]="'nx.atk.t.assignOne' | translate: { title: task.title }">
                  <app-icon name="person_add" [size]="16" />
                </button>
              }
              @if (!isOnTicket(task)) {
                <button type="button" (click)="openAttachModal(task)" class="btn btn-white btn-icon btn-sm w-8" [title]="'nx.atk.t.attachTitle' | translate" [attr.aria-label]="'nx.atk.t.attachOne' | translate: { title: task.title }">
                  <app-icon name="confirmation_number" [size]="16" />
                </button>
              }
              <button type="button" (click)="openEditModal(task)" class="btn btn-white btn-icon btn-sm w-8" [title]="'nx.atk.t.edit' | translate" [attr.aria-label]="'nx.atk.t.editOne' | translate: { title: task.title }">
                <app-icon name="edit" [size]="16" />
              </button>
            }
            @if (state.currentUserPermissions().canDeleteRecords) {
              <button type="button" (click)="deleteTask(task)" class="btn btn-white btn-icon btn-sm w-8 text-danger" [title]="'nx.atk.t.delete' | translate" [attr.aria-label]="'nx.atk.t.deleteOne' | translate: { title: task.title }">
                <app-icon name="delete" [size]="16" />
              </button>
            }
          </div>
        </div>
      </ng-template>

      <!-- By ticket: one card per ticket, its tasks nested underneath -->
      @if (activeView() === 'tickets') {
        <div class="grid gap-2">
          @for (g of pagedGroups(); track g.key) {
            <section class="card overflow-hidden">
              <div class="flex flex-wrap items-center gap-3 px-4 py-3" [class]="collapsed().has(g.key) ? '' : 'border-b border-line'">
                <input type="checkbox" class="cursor-pointer" [checked]="groupAllSelected(g)" (change)="toggleGroupSelect(g)" [attr.aria-label]="'nx.atk.t.selectGroup' | translate: { title: groupTitle(g) }" />
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleGroup(g.key)" [attr.aria-expanded]="!collapsed().has(g.key)"
                        [attr.aria-label]="(collapsed().has(g.key) ? 'nx.atk.t.expandOne' : 'nx.atk.t.collapseOne') | translate: { title: groupTitle(g) }">
                  <app-icon [name]="collapsed().has(g.key) ? 'chevron_right' : 'expand_more'" [size]="18" [class]="collapsed().has(g.key) ? 'rtl:-scale-x-100' : ''" />
                </button>
                <app-icon [name]="g.key === NO_TICKET ? 'checklist' : 'confirmation_number'" [size]="20" class="shrink-0 text-secondary" />
                <div class="min-w-0 flex-1 basis-[240px]">
                  @if (g.key === NO_TICKET) {
                    <div class="text-[14px] font-semibold">{{ 'nx.atk.t.standalone' | translate }}</div>
                    <div class="mt-0.5 text-[12px] text-secondary">{{ 'nx.atk.t.notOnTicket' | translate }}</div>
                  } @else if (g.ticket; as t) {
                    <a [routerLink]="['/tickets', t.id]" class="break-words text-[14px] font-semibold text-black hover:underline" [title]="'nx.atk.openTicket' | translate">{{ t.title }}</a>
                    <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-secondary">
                      <app-category-pill [categoryId]="t.categoryId" />
                      <span class="chip" [class]="ticketStatusClass(t.status)">{{ ticketStatusLabel(t.status) }}</span>
                      <span class="inline-flex items-center gap-0.5 font-semibold" [class]="ticketPriorityInk(t.priority)">
                        <app-icon name="flag" [size]="14" />{{ ticketPriorityLabel(t.priority) }}
                      </span>
                      @if (partnerNameOf(t); as partner) {
                        <span class="inline-flex items-center gap-1"><app-icon name="business" [size]="14" />{{ partner }}</span>
                      }
                      @if (t.deadline) {
                        <span class="num inline-flex items-center gap-1"><app-icon name="event" [size]="14" />{{ 'nx.atk.dueOn' | translate: { date: (t.deadline | date:'d MMM') ?? '' } }}</span>
                      }
                    </div>
                  } @else {
                    <div class="text-[14px] font-semibold">{{ 'nx.atk.t.ticketGone' | translate }}</div>
                    <div class="mt-0.5 text-[12px] text-secondary">{{ 'nx.atk.t.ticketGoneText' | translate }}</div>
                  }
                </div>
                @if (g.overdue > 0) {
                  <span class="chip chip-neg num shrink-0">{{ 'nx.atk.t.nOverdue' | translate: { n: g.overdue } }}</span>
                }
                @if (g.key !== NO_TICKET) {
                  <span class="inline-flex shrink-0 items-center gap-2" [title]="'nx.atk.doneOf' | translate: { done: g.done, total: g.total }">
                    <span class="num text-[12px] font-semibold" [class]="g.done === g.total ? 'text-conf-high' : 'text-secondary'">{{ g.done }}/{{ g.total }}</span>
                    <span class="h-1.5 w-20 overflow-hidden rounded-full bg-tile">
                      <span class="block h-full rounded-full" [class]="g.done === g.total ? 'bg-primary' : 'bg-black'" [style.width.%]="g.percent"></span>
                    </span>
                  </span>
                  <a [routerLink]="['/tickets', g.key]" class="btn btn-white btn-icon btn-sm w-8 shrink-0" [title]="'nx.atk.openTicket' | translate" [attr.aria-label]="'nx.atk.openTicket' | translate">
                    <app-icon name="open_in_new" [size]="16" />
                  </a>
                }
              </div>

              @if (!collapsed().has(g.key)) {
                <div>
                  @for (task of g.tasks; track task.id) {
                    <ng-container [ngTemplateOutlet]="taskRow" [ngTemplateOutletContext]="{ $implicit: task, showLink: g.key === NO_TICKET }" />
                  }
                </div>
                @if (g.key !== NO_TICKET && canCreate()) {
                  <div class="border-t border-line px-4 py-2.5">
                    @if (addingTo() === g.key) {
                      <div class="flex flex-wrap items-center gap-2">
                        <input [id]="'quick-add-' + g.key" type="text" class="field h-9 min-w-[180px] flex-1" [placeholder]="'nx.atk.t.quickPlaceholder' | translate" [attr.aria-label]="'nx.atk.t.quickLabel' | translate"
                               [(ngModel)]="quickTitle" (keydown.enter)="quickAdd(g.key)" (keydown.escape)="addingTo.set(null)" />
                        <button type="button" (click)="quickAdd(g.key)" [disabled]="!quickTitle.trim()" class="btn btn-black btn-sm">{{ 'nx.atk.add' | translate }}</button>
                        <button type="button" (click)="addingTo.set(null)" class="btn btn-white btn-sm">{{ 'nx.atk.done' | translate }}</button>
                      </div>
                    } @else {
                      <button type="button" (click)="startQuickAdd(g.key)" class="btn btn-white btn-sm">
                        <app-icon name="add" [size]="16" /> {{ 'nx.atk.t.addToTicket' | translate }}
                      </button>
                    }
                  </div>
                }
              }
            </section>
          } @empty {
            <section class="card px-5 py-4">
              <app-empty-state icon="task_alt"
                [title]="hasActiveFilters() ? ('nx.atk.t.noMatch' | translate) : emptyTitle()"
                [text]="(hasActiveFilters() ? 'nx.atk.noMatchText' : 'nx.atk.t.emptyTextGrouped') | translate" />
            </section>
          }
        </div>
        @if (groups().length > 0) {
          <app-paginator class="pb-3" [total]="groups().length" [size]="groupsPageSize()" (sizeChange)="groupsPageSize.set($event)" [sizes]="[10, 20, 50]"
            [page]="currentGroupPage() - 1" (pageChange)="groupsPage.set($event + 1)" [attr.aria-label]="'nx.atk.t.ticketsPerPage' | translate" [title]="'nx.atk.t.ticketsPerPage' | translate" />
        }
      }

      <!-- Flat list -->
      @if (activeView() === 'list') {
        <section class="card overflow-hidden">
          @for (task of paginatedTasks(); track task.id) {
            <ng-container [ngTemplateOutlet]="taskRow" [ngTemplateOutletContext]="{ $implicit: task, showLink: true }" />
          } @empty {
            <app-empty-state icon="task_alt"
              [title]="hasActiveFilters() ? ('nx.atk.t.noMatch' | translate) : emptyTitle()"
              [text]="(hasActiveFilters() ? 'nx.atk.noMatchText' : 'nx.atk.t.emptyText') | translate" />
          }
          @if (scopeFiltered().length > 0) {
            <app-paginator class="pb-3" [total]="scopedTasks().length" [size]="tasksPageSize()" (sizeChange)="tasksPageSize.set($event)" [sizes]="[10, 20, 50]"
              [page]="currentPage() - 1" (pageChange)="tasksPage.set($event + 1)" />
          }
        </section>
      }

      <!-- Board -->
      @if (activeView() === 'kanban') {
        <div class="grid min-h-[600px] grid-cols-1 gap-2 min-[768px]:grid-cols-3" cdkDropListGroup>
          @for (col of boardColumns; track col.status) {
            <section class="card flex flex-col px-4 py-4">
              <div class="mb-3 flex items-center justify-between px-1">
                <div class="flex items-center gap-2">
                  <span class="size-2.5 rounded-full" [class]="col.dot"></span>
                  <h3 class="text-[11px] font-medium uppercase tracking-[.08em] text-faint">{{ col.label | translate }}</h3>
                </div>
                <span class="chip chip-white num">{{ col.tasks().length }}</span>
              </div>
              <div cdkDropList [cdkDropListData]="col.tasks()" (cdkDropListDropped)="onDrop($event, col.status)" class="kanban-column grid min-h-[100px] flex-1 content-start gap-2 rounded-[14px]">
                @for (task of col.tasks(); track task.id) {
                  <div cdkDrag [cdkDragData]="task" class="kanban-card tile-white cursor-grab p-4 active:cursor-grabbing">
                    <div class="mb-2 flex items-start justify-between gap-2">
                      <span class="num text-[12px] text-faint">#{{ task.id.slice(0, 8) }}</span>
                      <div class="flex flex-wrap items-center justify-end gap-1">
                        @if (task.priority) {
                          <span class="chip" [class]="priorityTone(task.priority)">{{ taskPriorityLabel(task.priority) }}</span>
                        }
                        <span class="chip" [class]="statusTone(task.status)">{{ taskStatusLabel(task.status) }}</span>
                      </div>
                    </div>
                    <h4 class="mb-2 break-words text-[14px] font-medium leading-snug">{{ task.title }}</h4>
                    @if (task.categoryId) { <app-category-pill class="mb-2" [categoryId]="task.categoryId" /> }
                    @if (getRelatedLabel(task); as label) {
                      <div class="mb-2">
                        @if (ticketRoute(task); as route) {
                          <a [routerLink]="route" (mousedown)="$event.stopPropagation()" class="chip chip-neutral max-w-full text-black hover:underline" [title]="'nx.atk.openTicket' | translate">
                            <app-icon [name]="getRelatedIcon(task)" [size]="13" />
                            <span class="max-w-[180px] truncate">{{ label }}</span>
                          </a>
                        } @else {
                          <span class="chip chip-neutral max-w-full">
                            <app-icon [name]="getRelatedIcon(task)" [size]="13" />
                            <span class="max-w-[180px] truncate">{{ label }}</span>
                          </span>
                        }
                      </div>
                    }
                    <div class="flex items-center gap-2 border-t border-line pt-2 text-[12px] text-secondary">
                      @if (task.assignedToUserId) {
                        <app-avatar [name]="getAssigneeName(task.assignedToUserId)" [size]="18" />
                        <span class="truncate font-medium">{{ getAssigneeName(task.assignedToUserId) }}</span>
                      } @else {
                        <app-icon name="person" [size]="14" />
                        <span class="truncate font-medium">{{ 'leads.unassigned' | translate }}</span>
                      }
                      @if (task.assignedTeamId) {
                        <span class="chip chip-neutral ms-auto">{{ getTeamName(task.assignedTeamId) }}</span>
                      }
                    </div>
                    @if (createdLine(task); as created) {
                      <div class="num mt-2 border-t border-line pt-2 text-[12px] text-faint">{{ created }}</div>
                    }
                  </div>
                } @empty {
                  <div class="py-8 text-center text-[12px] text-faint">{{ 'tasks.noTasks' | translate }}</div>
                }
              </div>
            </section>
          }
        </div>
      }
      }
      @if (tasksService.error$()) {
        <app-data-status-banner class="mt-2" [error]="tasksService.error$()" />
      }
    </app-page>

    <!-- Create task -->
    <app-dialog [open]="taskModalOpen()" [title]="'tasks.newTask' | translate" [width]="560" [closeLabel]="'nx.common.close' | translate" (closed)="closeTaskModal()">
      @if (taskModalOpen()) {
        <div class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4">
          <label><span class="field-label">{{ 'nx.atk.t.f.title' | translate }}</span>
            <input class="field" type="text" [(ngModel)]="newTaskData.title" [placeholder]="'tasks.placeholder' | translate" /></label>
          <label><span class="field-label">{{ 'nx.atk.description' | translate }}</span>
            <textarea class="field h-auto py-2.5" rows="2" [(ngModel)]="newTaskData.description"></textarea></label>
          <label><span class="field-label">{{ 'nx.atk.ticket' | translate }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
            <select class="field" [(ngModel)]="newTaskData.ticketId">
              <option value="">{{ 'nx.atk.t.notOnTicket' | translate }}</option>
              <optgroup [label]="'nx.atk.t.openTickets' | translate">
                @for (t of ticketChoices().open; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
              </optgroup>
              @if (ticketChoices().closed.length) {
                <optgroup [label]="'nx.atk.t.closedTickets' | translate">
                  @for (t of ticketChoices().closed; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
                </optgroup>
              }
            </select></label>
          <div class="grid grid-cols-2 gap-3">
            <label><span class="field-label">{{ 'nx.atk.t.f.team' | translate }}</span>
              <select class="field" [(ngModel)]="newTaskData.assignedTeamId">
                <option value="">{{ 'leads.unassigned' | translate }}</option>
                @for (team of state.teams(); track team.id) { <option [value]="team.id">{{ team.name }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'nx.atk.priority' | translate }}</span>
              <select class="field" [(ngModel)]="newTaskData.priority">
                <option value="Low">{{ taskPriorityLabel('Low') }}</option>
                <option value="Medium">{{ taskPriorityLabel('Medium') }}</option>
                <option value="Urgent">{{ taskPriorityLabel('Urgent') }}</option>
              </select></label>
          </div>
          <label><span class="field-label">{{ 'nx.atk.dueDate' | translate }}</span>
            <input class="field num" type="date" [(ngModel)]="newTaskData.dueDate" /></label>
          <app-project-picker [(value)]="newTaskData.missionId" />
          <div><span class="field-label">{{ 'nx.atk.t.f.person' | translate }}</span>
            <app-user-picker [(value)]="newTaskData.assignedToUserId" /></div>
          <div><span class="field-label">{{ 'nx.atk.cat.label' | translate }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
            <app-category-picker [value]="newTaskData.ticketId ? ticketCategoryId(newTaskData.ticketId) : newTaskData.categoryId"
                                 (valueChange)="newTaskData.categoryId = $event" [disabled]="!!newTaskData.ticketId"
                                 [hint]="newTaskData.ticketId ? ('nx.atk.t.catLocked' | translate) : ''" /></div>
          @if (!newTaskData.ticketId) {
            <app-related-entity-picker [(link)]="newTaskData.link" [label]="'nx.atk.t.f.otherLink' | translate" />
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="closeTaskModal()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveTask()" [disabled]="!newTaskData.title.trim()">{{ 'nx.common.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Edit task -->
    <app-dialog [open]="!!editingTask()" [title]="'nx.atk.t.edit' | translate" [width]="560" [closeLabel]="'nx.common.close' | translate" (closed)="closeEditModal()">
      @if (editingTask(); as task) {
        <div class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4">
          <label><span class="field-label">{{ 'nx.atk.t.f.title' | translate }}</span>
            <input class="field" type="text" [(ngModel)]="editData.title" /></label>
          <label><span class="field-label">{{ 'nx.atk.description' | translate }}</span>
            <textarea class="field h-auto py-2.5" rows="3" [(ngModel)]="editData.description"></textarea></label>
          <label><span class="field-label">{{ 'nx.atk.ticket' | translate }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
            <select class="field" [(ngModel)]="editData.ticketId">
              <option value="">{{ 'nx.atk.t.notOnTicket' | translate }}</option>
              <optgroup [label]="'nx.atk.t.openTickets' | translate">
                @for (t of ticketChoices().open; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
              </optgroup>
              @if (ticketChoices().closed.length) {
                <optgroup [label]="'nx.atk.t.closedTickets' | translate">
                  @for (t of ticketChoices().closed; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
                </optgroup>
              }
            </select>
            @if (!isOnTicket(task) && getRelatedLabel(task); as other) {
              <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.atk.t.replacesLink' | translate: { name: other } }}</span>
            }
          </label>
          <div><span class="field-label">{{ 'nx.atk.cat.label' | translate }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
            <app-category-picker [value]="editData.ticketId ? ticketCategoryId(editData.ticketId) : editData.categoryId"
                                 (valueChange)="editData.categoryId = $event" [disabled]="!!editData.ticketId"
                                 [hint]="editData.ticketId ? ('nx.atk.t.catLocked' | translate) : ''" /></div>
          <div class="grid grid-cols-2 gap-3">
            <label><span class="field-label">{{ 'nx.col.status' | translate }}</span>
              <select class="field" [(ngModel)]="editData.status">
                @if (!statusOptions.includes(editData.status)) { <option [value]="editData.status">{{ taskStatusLabel(editData.status) }}</option> }
                @for (st of statusOptions; track st) { <option [value]="st">{{ taskStatusLabel(st) }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'nx.atk.priority' | translate }}</span>
              <select class="field" [(ngModel)]="editData.priority">
                <option value="">{{ 'nx.atk.none' | translate }}</option>
                @for (p of priorityOptions; track p) { <option [value]="p">{{ taskPriorityLabel(p) }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'nx.atk.dueDate' | translate }}</span>
              <input class="field num" type="date" [(ngModel)]="editData.dueDate" /></label>
            <app-project-picker [(value)]="editData.missionId" />
            <label><span class="field-label">{{ 'nx.atk.t.f.team' | translate }}</span>
              <select class="field" [(ngModel)]="editData.assignedTeamId">
                <option value="">{{ 'leads.unassigned' | translate }}</option>
                @for (team of state.teams(); track team.id) { <option [value]="team.id">{{ team.name }}</option> }
              </select></label>
          </div>
          <div><span class="field-label">{{ 'nx.atk.t.f.person' | translate }}</span>
            <app-user-picker [(value)]="editData.assignedToUserId" /></div>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="closeEditModal()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveEdit(task)" [disabled]="!editData.title.trim()">{{ 'nx.common.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Attach to ticket -->
    <app-dialog [open]="!!attachingTask()" [title]="'nx.atk.t.attachTitle' | translate" [width]="440" [closeLabel]="'nx.common.close' | translate" (closed)="attachingTask.set(null)">
      @if (attachingTask(); as task) {
        <p class="mb-3 text-[13px] text-secondary">{{ 'nx.atk.t.attachText' | translate: { title: task.title } }}</p>
        <div class="card p-4">
          <label><span class="field-label">{{ 'nx.atk.ticket' | translate }}</span>
            <select class="field" [(ngModel)]="attachTicketId">
              <option value="">{{ 'nx.atk.t.pickTicket' | translate }}</option>
              <optgroup [label]="'nx.atk.t.openTickets' | translate">
                @for (t of ticketChoices().open; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
              </optgroup>
              @if (ticketChoices().closed.length) {
                <optgroup [label]="'nx.atk.t.closedTickets' | translate">
                  @for (t of ticketChoices().closed; track t.id) { <option [value]="t.id">{{ ticketOptionLabel(t) }}</option> }
                </optgroup>
              }
            </select></label>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="attachingTask.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveAttach(task)" [disabled]="!attachTicketId">{{ 'nx.atk.t.attach' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Assign -->
    <app-dialog [open]="assignModalOpen()" [title]="'nx.atk.t.assignTitle' | translate: { title: selectedTask()?.title || '' }" [width]="440" [closeLabel]="'nx.common.close' | translate" (closed)="assignModalOpen.set(false)">
      @if (assignModalOpen()) {
        <div class="card min-h-[120px] p-4">
          <span class="field-label">{{ 'nx.atk.t.pickAssignee' | translate }}</span>
          <app-user-picker [(value)]="reassignedUser" />
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="assignModalOpen.set(false)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="saveAssignment()">{{ 'nx.atk.assign' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class TasksComponent {
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  tasksService = inject(TasksService);
  ticketsService = inject(TicketsService);
  categories = inject(CategoriesService);
  translation = inject(TranslationService);
  private related = inject(RelatedEntityService);

  readonly NO_TICKET = NO_TICKET;

  canCreate(): boolean { return this.state.hasAuthority('TASKS_CREATE'); }
  canWrite(): boolean { return this.state.hasAuthority('TASKS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('TASKS_DELETE'); }

  /** The chosen view is remembered; "By ticket" is the default. */
  private static readonly VIEW_KEY = 'bento_tasks_view';
  activeView = signal<TaskView>(TasksComponent.storedView());
  activePriorityFilter = signal<'Urgent' | 'Medium' | 'Low' | null>(null);

  private static storedView(): TaskView {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem(TasksComponent.VIEW_KEY) : null;
      return v === 'list' || v === 'kanban' ? v : 'tickets';
    } catch { return 'tickets'; }
  }

  setView(view: TaskView) {
    this.activeView.set(view);
    try { localStorage.setItem(TasksComponent.VIEW_KEY, view); } catch { /* storage unavailable */ }
  }

  /** Narrow the board to tasks linked to one kind of record ('NONE' = unlinked, '' = all). */
  linkFilter = signal<'' | 'TICKET' | 'DEAL' | 'PARTNER' | 'NONE'>('');

  /** '' = every category, 'NONE' = tasks without one, otherwise a category id. */
  categoryFilter = signal<string>('');

  /** Narrow the board to tasks assigned to one user ('NONE' = unassigned, '' = everyone). Remembered across sessions. */
  assigneeFilter = signal<string>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(TASK_ASSIGNEE_FILTER_KEY) || '' : ''
  );

  setAssigneeFilter(value: string) {
    this.assigneeFilter.set(value);
    this.resetPages();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TASK_ASSIGNEE_FILTER_KEY, value);
    }
  }

  searchTerm = signal('');
  scope = signal<TaskScope>('open');
  sortBy = signal<TaskSort>('smart');
  selectedIds = signal<Set<string>>(new Set());

  readonly scopeTabs: { id: TaskScope; label: string; icon: string }[] = [
    { id: 'open', label: 'nx.atk.t.scope.open', icon: 'pending_actions' },
    { id: 'overdue', label: 'nx.atk.t.scope.overdue', icon: 'event_busy' },
    { id: 'completed', label: 'nx.atk.t.scope.completed', icon: 'task_alt' },
    { id: 'all', label: 'nx.atk.t.scope.all', icon: 'list_alt' }
  ];
  readonly statusOptions: Task['status'][] = ['Pending', 'In Progress', 'Completed'];

  /** Local calendar day (YYYY-MM-DD): due dates are plain dates, so compare against the user's today, not UTC's. */
  private today = TasksComponent.localDay(new Date());
  private static localDay(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  private static dayNumber(day: string): number {
    return Math.round(Date.parse(day.slice(0, 10) + 'T00:00:00Z') / 86_400_000);
  }

  resetPages() {
    this.tasksPage.set(1);
    this.groupsPage.set(1);
  }

  setSearch(value: string) {
    this.searchTerm.set(value ?? '');
    this.resetPages();
  }

  setScope(scope: TaskScope) {
    this.scope.set(scope);
    this.resetPages();
  }

  // ---- Tickets ----

  private ticketMap = computed(() => new Map(this.ticketsService.allTickets().map(t => [t.id, t])));

  isOnTicket(task: Task): boolean {
    return task.relatedEntityType === 'TICKET' && !!task.relatedEntityId;
  }

  ticketOf(task: Task): Ticket | undefined {
    return this.isOnTicket(task) ? this.ticketMap().get(task.relatedEntityId!) : undefined;
  }

  /** Tickets to pick from, open ones first. */
  ticketChoices = computed(() => {
    const all = [...this.ticketsService.allTickets()].sort((a, b) => a.title.localeCompare(b.title));
    const isOpen = (t: Ticket) => t.status === 'OPEN' || t.status === 'IN_PROGRESS';
    return { open: all.filter(isOpen), closed: all.filter(t => !isOpen(t)) };
  });

  partnerNameOf(ticket: Ticket): string {
    const id = ticket.relatedPartnerId || ticket.partnerId;
    return id ? this.state.partners().find(p => p.id === id)?.name ?? '' : '';
  }

  /** A task on a ticket takes the ticket's category, so the forms show it rather than offering a choice. */
  ticketCategoryId(ticketId: string): string {
    return this.ticketMap().get(ticketId)?.categoryId ?? '';
  }

  ticketOptionLabel(ticket: Ticket): string {
    const partner = this.partnerNameOf(ticket);
    return partner ? `${ticket.title} · ${partner}` : ticket.title;
  }

  ticketStatusLabel(status: TicketStatus): string {
    return this.translation.t('nx.e.ticketStatus.' + status);
  }

  ticketPriorityLabel(priority: TicketPriority): string {
    return this.translation.t('nx.e.ticketPriority.' + priority);
  }

  // ---- Filtering, scoping, sorting ----

  /** Search, priority, linked record and assignee: shared by every view. */
  filteredTasks = computed(() => {
    const priority = this.activePriorityFilter();
    const link = this.linkFilter();
    const category = this.categoryFilter();
    const assignee = this.assigneeFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.tasksService.allTasks().filter(t =>
      (!q || t.title.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q) || t.id.toLowerCase().includes(q) ||
        this.getRelatedLabel(t).toLowerCase().includes(q) || this.getAssigneeName(t.assignedToUserId).toLowerCase().includes(q)) &&
      (!priority || t.priority === priority) &&
      (!link || (link === 'NONE' ? !t.relatedEntityType : t.relatedEntityType === link)) &&
      (!category || (category === 'NONE' ? !t.categoryId : t.categoryId === category)) &&
      (!assignee || (assignee === 'NONE' ? !t.assignedToUserId : t.assignedToUserId === assignee))
    );
  });

  hasActiveFilters = computed(() => !!this.searchTerm() || !!this.activePriorityFilter() || !!this.linkFilter() || !!this.categoryFilter() || !!this.assigneeFilter());

  isOverdue(task: Task): boolean {
    return !!task.dueDate && task.status !== 'Completed' && task.dueDate.slice(0, 10) < this.today;
  }

  /** Tab counts follow the active filters, so "Overdue 3" always means 3 matching tasks. */
  scopeCounts = computed<Record<TaskScope, number>>(() => {
    const tasks = this.filteredTasks();
    return {
      open: tasks.filter(t => t.status !== 'Completed').length,
      overdue: tasks.filter(t => this.isOverdue(t)).length,
      completed: tasks.filter(t => t.status === 'Completed').length,
      all: tasks.length
    };
  });

  /** Filtered tasks within the active tab. */
  scopeFiltered = computed(() => {
    const scope = this.scope();
    return this.filteredTasks().filter(t =>
      scope === 'all' || (scope === 'open' && t.status !== 'Completed') ||
      (scope === 'overdue' && this.isOverdue(t)) || (scope === 'completed' && t.status === 'Completed'));
  });

  /** The flat list, ordered per the sort picker. */
  scopedTasks = computed(() => this.sortTasks(this.scopeFiltered(), this.sortBy()));

  visibleCount = computed(() => this.activeView() === 'kanban' ? this.filteredTasks().length : this.scopeFiltered().length);

  private sortTasks(tasks: Task[], sort: TaskSort): Task[] {
    const prio = (t: Task) => t.priority === 'Urgent' ? 0 : t.priority === 'Medium' ? 1 : t.priority === 'Low' ? 2 : 3;
    const due = (t: Task) => t.dueDate ? t.dueDate.slice(0, 10) : '9999-12-31';
    const done = (t: Task) => t.status === 'Completed' ? 1 : 0;
    const newest = (a: Task, b: Task) => (b.createdAt || '').localeCompare(a.createdAt || '');
    return [...tasks].sort((a, b) => {
      switch (sort) {
        case 'due': return done(a) - done(b) || due(a).localeCompare(due(b)) || newest(a, b);
        case 'priority': return done(a) - done(b) || prio(a) - prio(b) || due(a).localeCompare(due(b)) || newest(a, b);
        case 'newest': return newest(a, b);
        default: // most urgent: overdue → priority → soonest due → newest; finished work sinks
          return done(a) - done(b) || Number(this.isOverdue(b)) - Number(this.isOverdue(a)) ||
            prio(a) - prio(b) || due(a).localeCompare(due(b)) || newest(a, b);
      }
    });
  }

  pendingTasks = computed(() => this.filteredTasks().filter(t => t.status === 'Pending'));
  inProgressTasks = computed(() => this.filteredTasks().filter(t => t.status === 'In Progress'));
  completedTasks = computed(() => this.filteredTasks().filter(t => t.status === 'Completed'));

  // ---- Flat list paging ----

  tasksPage = signal(1);
  tasksPageSize = signal(20);
  tasksTotalPages = computed(() => Math.max(1, Math.ceil(this.scopedTasks().length / this.tasksPageSize())));
  /** The requested page, held within range when tasks leave the tab (e.g. completing one on "Open"). */
  currentPage = computed(() => Math.min(this.tasksPage(), this.tasksTotalPages()));
  paginatedTasks = computed(() => {
    const start = (this.currentPage() - 1) * this.tasksPageSize();
    return this.scopedTasks().slice(start, start + this.tasksPageSize());
  });

  // ---- By-ticket groups ----

  /**
   * One group per ticket that has tasks in view, plus a "standalone" group for tasks that belong
   * to no ticket (or to a deal/partner instead). Needs-attention groups come first: most overdue,
   * then the ticket's own priority, then the soonest due task.
   */
  groups = computed<TaskGroup[]>(() => {
    const tickets = this.ticketMap();
    const keyOf = (t: Task) => this.isOnTicket(t) ? t.relatedEntityId! : NO_TICKET;

    const wholeTicket = new Map<string, Task[]>();
    for (const t of this.tasksService.allTasks()) {
      if (!this.isOnTicket(t)) continue;
      const list = wholeTicket.get(t.relatedEntityId!) ?? [];
      list.push(t);
      wholeTicket.set(t.relatedEntityId!, list);
    }

    const buckets = new Map<string, Task[]>();
    for (const t of this.sortTasks(this.scopeFiltered(), 'smart')) {
      const list = buckets.get(keyOf(t)) ?? [];
      list.push(t);
      buckets.set(keyOf(t), list);
    }

    const rank = (g: TaskGroup) => g.ticket ? ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].indexOf(g.ticket.priority) : 4;
    const nextDue = (g: TaskGroup) => g.tasks.filter(t => t.status !== 'Completed' && t.dueDate).map(t => t.dueDate!.slice(0, 10)).sort()[0] ?? '9999-12-31';
    const title = (g: TaskGroup) => (g.ticket?.title ?? '').toLowerCase();

    return [...buckets].map(([key, tasks]): TaskGroup => {
      const whole = key === NO_TICKET ? tasks : (wholeTicket.get(key) ?? tasks);
      const done = whole.filter(t => t.status === 'Completed').length;
      return {
        key, tasks, ticket: tickets.get(key),
        total: whole.length, done, percent: whole.length ? Math.round((done / whole.length) * 100) : 0,
        overdue: tasks.filter(t => this.isOverdue(t)).length
      };
    }).sort((a, b) =>
      Number(a.key === NO_TICKET) - Number(b.key === NO_TICKET) ||
      b.overdue - a.overdue || rank(a) - rank(b) || nextDue(a).localeCompare(nextDue(b)) || title(a).localeCompare(title(b)));
  });

  ticketGroupCount = computed(() => this.groups().filter(g => g.key !== NO_TICKET).length);

  groupsPage = signal(1);
  groupsPageSize = signal(10);
  groupTotalPages = computed(() => Math.max(1, Math.ceil(this.groups().length / this.groupsPageSize())));
  currentGroupPage = computed(() => Math.min(this.groupsPage(), this.groupTotalPages()));
  pagedGroups = computed(() => {
    const start = (this.currentGroupPage() - 1) * this.groupsPageSize();
    return this.groups().slice(start, start + this.groupsPageSize());
  });

  groupTitle(g: TaskGroup): string {
    return g.key === NO_TICKET ? this.translation.t('nx.atk.t.standalone') : (g.ticket?.title ?? this.translation.t('nx.atk.ticket'));
  }

  collapsed = signal<Set<string>>(new Set());
  allCollapsed = computed(() => this.groups().length > 0 && this.groups().every(g => this.collapsed().has(g.key)));

  toggleGroup(key: string) {
    const next = new Set(this.collapsed());
    if (!next.delete(key)) next.add(key);
    this.collapsed.set(next);
  }

  expandAll() { this.collapsed.set(new Set()); }
  collapseAll() { this.collapsed.set(new Set(this.groups().map(g => g.key))); }

  // ---- Quick add (inside a ticket card) ----

  addingTo = signal<string | null>(null);
  quickTitle = '';

  startQuickAdd(key: string) {
    this.quickTitle = '';
    this.addingTo.set(key);
    setTimeout(() => document.getElementById('quick-add-' + key)?.focus());
  }

  /** Stays open after adding, so several tasks can be entered in a row. */
  quickAdd(ticketId: string) {
    const title = this.quickTitle.trim();
    if (!title || !this.canCreate()) return;
    this.tasksService.addTaskToTicket(ticketId, { title });
    this.quickTitle = '';
  }

  toggleDone(task: Task) {
    if (!this.canWrite()) return;
    this.tasksService.updateStatus(task.id, task.status === 'Completed' ? 'Pending' : 'Completed');
  }

  statusIcon(status: string): string {
    switch (status) {
      case 'Completed': return 'check_circle';
      case 'In Progress': return 'timelapse';
      case 'Blocked': return 'block';
      default: return 'radio_button_unchecked';
    }
  }

  createdTooltip(task: Task): string {
    const by = task.createdBy ? this.getAssigneeName(task.createdBy) : '';
    const on = task.createdAt ? new Date(task.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    if (by && on) return this.translation.t('nx.atk.createdByOn', { name: by, date: on });
    if (by) return this.translation.t('nx.atk.createdBy', { name: by });
    return on ? this.translation.t('nx.atk.createdOn', { date: on }) : task.title;
  }

  emptyTitle(): string {
    switch (this.scope()) {
      case 'overdue': return this.translation.t('nx.atk.t.empty.overdue');
      case 'completed': return this.translation.t('nx.atk.t.empty.completed');
      case 'open': return this.translation.t('nx.atk.t.empty.open');
      default: return this.translation.t('nx.atk.t.empty.all');
    }
  }

  /** Due-date cell: relative wording and urgency colour, with the exact date on hover. */
  dueInfo(task: Task): { label: string; cls: string; icon: string; title: string } | null {
    if (!task.dueDate) return null;
    const day = task.dueDate.slice(0, 10);
    const diff = TasksComponent.dayNumber(day) - TasksComponent.dayNumber(this.today);
    const date = new Date(day + 'T00:00:00');
    const sameYear = date.getFullYear() === new Date().getFullYear();
    const exact = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
    const title = date.toLocaleDateString(undefined, { dateStyle: 'full' });
    const t = (key: string, n?: number) => this.translation.t('nx.atk.due.' + key, n === undefined ? undefined : { n });
    if (task.status === 'Completed') return { label: exact, cls: 'text-faint', icon: 'event_available', title };
    if (diff < 0) return { label: t('overdue', -diff), cls: 'text-danger font-semibold', icon: 'event_busy', title };
    if (diff === 0) return { label: t('today'), cls: 'text-conf-mid font-semibold', icon: 'today', title };
    if (diff === 1) return { label: t('tomorrow'), cls: 'text-conf-mid', icon: 'event', title };
    if (diff <= 7) return { label: t('inDays', diff), cls: 'text-secondary', icon: 'event', title };
    return { label: exact, cls: 'text-secondary', icon: 'event', title };
  }

  clearFilters() {
    this.searchTerm.set('');
    this.activePriorityFilter.set(null);
    this.linkFilter.set('');
    this.categoryFilter.set('');
    this.setAssigneeFilter('');
  }

  // ---- Selection & bulk actions ----

  toggleSelect(id: string) {
    const next = new Set(this.selectedIds());
    if (!next.delete(id)) next.add(id);
    this.selectedIds.set(next);
  }

  groupAllSelected(g: TaskGroup): boolean {
    const selected = this.selectedIds();
    return g.tasks.length > 0 && g.tasks.every(t => selected.has(t.id));
  }

  toggleGroupSelect(g: TaskGroup) {
    const next = new Set(this.selectedIds());
    const all = this.groupAllSelected(g);
    for (const t of g.tasks) {
      if (all) next.delete(t.id); else next.add(t.id);
    }
    this.selectedIds.set(next);
  }

  clearSelection() {
    this.selectedIds.set(new Set());
  }

  private selectedTasks(): Task[] {
    const ids = this.selectedIds();
    return this.tasksService.allTasks().filter(t => ids.has(t.id));
  }

  bulkAssign(event: Event) {
    const select = event.target as HTMLSelectElement;
    if (!select.value || !this.canWrite()) return;
    for (const t of this.selectedTasks()) this.tasksService.updateStatus(t.id, t.status, select.value);
    select.value = '';
    this.clearSelection();
  }

  bulkChangeStatus(event: Event) {
    const select = event.target as HTMLSelectElement;
    if (!select.value || !this.canWrite()) return;
    for (const t of this.selectedTasks()) this.tasksService.updateStatus(t.id, select.value as Task['status']);
    select.value = '';
    this.clearSelection();
  }

  bulkAttach(event: Event) {
    const select = event.target as HTMLSelectElement;
    if (!select.value || !this.canWrite()) return;
    for (const t of this.selectedTasks()) this.tasksService.relink(t.id, { relatedEntityType: 'TICKET', relatedEntityId: select.value });
    select.value = '';
    this.clearSelection();
  }

  bulkExport() {
    const escapeCsv = csvCell;
    const rows = this.selectedTasks().map(t => [
      t.title, this.categories.get(t.categoryId)?.name || '', t.priority || '', t.status, this.getAssigneeName(t.assignedToUserId), t.dueDate?.slice(0, 10) || '', this.getRelatedLabel(t)
    ].map(escapeCsv).join(','));
    const csv = [['Title', 'Category', 'Priority', 'Status', 'Assignee', 'Due', 'Related to'].join(','), ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tasks-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async deleteTask(task: Task) {
    if (!this.canDelete()) return;
    if (await this.confirmDialog.ask({
      title: this.translation.t('nx.atk.t.deleteAsk'), message: this.translation.t('nx.atk.t.deleteText', { title: task.title }),
      confirmLabel: this.translation.t('nx.atk.t.delete'), danger: true,
    })) {
      this.tasksService.deleteTask(task.id);
    }
  }

  taskModalOpen = signal(false);
  assignModalOpen = signal(false);
  selectedTask = signal<Task | null>(null);
  reassignedUser = '';

  newTaskData: {
    title: string;
    description: string;
    ticketId: string;
    categoryId: string;
    assignedTeamId: string;
    assignedToUserId: string;
    priority: 'Urgent' | 'Medium' | 'Low';
    dueDate: string;
    missionId: string;
    link: EntityLink;
  } = {
    title: '',
    description: '',
    ticketId: '',
    categoryId: '',
    assignedTeamId: '',
    assignedToUserId: '',
    priority: 'Medium',
    dueDate: '',
    missionId: '',
    link: {}
  };

  constructor() {
    this.tasksService.load();
    // Tasks are grouped under, and linked to, their ticket, so the tickets (and the partners they name) are needed.
    this.ticketsService.load();
    this.state.loadPartners();
    this.categories.load();
    const filter = this.state.taskFilter();
    if (filter?.priority && ['Urgent', 'Medium', 'Low'].includes(filter.priority)) {
      this.activePriorityFilter.set(filter.priority as 'Urgent' | 'Medium' | 'Low');
      this.state.taskFilter.set(null);
    }
    const tab = this.state.navigateTab();
    if (tab === 'kanban') {
      this.activeView.set('kanban');
      this.state.navigateTab.set(null);
    }
    // New front end: the navigation commands and the search open the board with /tasks?tab=kanban.
    inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(q => { if (q.get('tab') === 'kanban') this.activeView.set('kanban'); });
  }

  getRelatedLabel(task: Task): string {
    const ticket = this.ticketOf(task);
    if (ticket) return ticket.title;
    return this.related.labelOfLink({
      relatedEntityType: task.relatedEntityType,
      relatedEntityId: task.relatedEntityId
    }) || '';
  }

  getRelatedIcon(task: Task): string {
    return this.related.iconOfLink({
      relatedEntityType: task.relatedEntityType,
      relatedEntityId: task.relatedEntityId
    });
  }

  /** Ticket tasks link through to their ticket page; other kinds have no page of their own here. */
  ticketRoute(task: Task): string[] | null {
    return this.isOnTicket(task) ? ['/tickets', task.relatedEntityId!] : null;
  }

  getTeamName(teamId?: string): string {
    if (!teamId) return '—';
    return this.state.teams().find(t => t.id === teamId)?.name || this.translation.t('nx.atk.unknownTeam');
  }

  getAssigneeName(userId?: string): string {
    if (!userId) return '';
    return this.state.users().find(u => u.id === userId)?.displayName || this.translation.t('nx.atk.unknown');
  }

  onDrop(event: CdkDragDrop<Task[]>, targetStatus: Task['status']) {
    if (event.previousContainer === event.container || !this.canWrite()) return;
    const task = event.item.data as Task;
    transferArrayItem(
      event.previousContainer.data,
      event.container.data,
      event.previousIndex,
      event.currentIndex
    );
    this.tasksService.updateStatus(task.id, targetStatus);
  }

  openCreateTaskModal() {
    if (!this.canCreate()) return;
    this.newTaskData = {
      title: '',
      description: '',
      ticketId: '',
      categoryId: '',
      assignedTeamId: '',
      assignedToUserId: '',
      priority: 'Medium',
      dueDate: '',
      missionId: '',
      link: {}
    };
    this.taskModalOpen.set(true);
  }

  closeTaskModal() {
    this.taskModalOpen.set(false);
  }

  saveTask() {
    if (!this.canCreate() || !this.newTaskData.title.trim()) return;
    const link: EntityLink = this.newTaskData.ticketId
      ? { relatedEntityType: 'TICKET', relatedEntityId: this.newTaskData.ticketId }
      : this.newTaskData.link;
    this.tasksService.addTask({
      title: this.newTaskData.title.trim(),
      description: this.newTaskData.description,
      // On a ticket the server uses the ticket's category whatever is sent here.
      categoryId: this.newTaskData.ticketId ? undefined : this.newTaskData.categoryId || undefined,
      assignedTeamId: this.newTaskData.assignedTeamId || undefined,
      assignedToUserId: this.newTaskData.assignedToUserId || undefined,
      assignedByUserId: this.state.currentUserId(),
      status: 'Pending',
      priority: this.newTaskData.priority,
      dueDate: this.newTaskData.dueDate || undefined,
      missionId: this.newTaskData.missionId || undefined,
      relatedEntityType: link.relatedEntityType ?? undefined,
      relatedEntityId: link.relatedEntityId ?? undefined
    });
    this.taskModalOpen.set(false);
  }

  // ---- Edit ----

  editingTask = signal<Task | null>(null);
  editData = { title: '', description: '', ticketId: '', categoryId: '', status: 'Pending' as Task['status'], priority: '' as Task['priority'] | '', assignedTeamId: '', assignedToUserId: '', dueDate: '', missionId: '' };

  openEditModal(task: Task) {
    if (!this.canWrite()) return;
    this.editData = {
      title: task.title,
      description: task.description || '',
      ticketId: this.isOnTicket(task) ? task.relatedEntityId! : '',
      categoryId: task.categoryId || '',
      status: task.status,
      priority: task.priority || '',
      assignedTeamId: task.assignedTeamId || '',
      assignedToUserId: task.assignedToUserId || '',
      dueDate: task.dueDate?.slice(0, 10) || '',
      missionId: task.missionId || ''
    };
    this.editingTask.set(task);
  }

  closeEditModal() {
    this.editingTask.set(null);
  }

  saveEdit(task: Task) {
    const d = this.editData;
    const title = d.title.trim();
    if (!title || !this.canWrite()) return;
    const originalTicket = this.isOnTicket(task) ? task.relatedEntityId! : '';
    // The link is only touched when the ticket choice changed, so a deal/partner link survives an unrelated edit.
    const linkChange: Partial<Pick<Task, 'relatedEntityType' | 'relatedEntityId'>> = d.ticketId === originalTicket ? {}
      : d.ticketId ? { relatedEntityType: 'TICKET', relatedEntityId: d.ticketId }
      : { relatedEntityType: undefined, relatedEntityId: undefined };
    this.tasksService.updateDetails(task.id, {
      title,
      description: d.description.trim() || undefined,
      categoryId: d.ticketId ? undefined : d.categoryId || undefined,
      status: d.status,
      priority: d.priority || undefined,
      assignedTeamId: d.assignedTeamId || undefined,
      assignedToUserId: d.assignedToUserId || undefined,
      dueDate: d.dueDate || undefined,
      missionId: d.missionId || null,
      ...linkChange
    }, () => this.closeEditModal());
  }

  // ---- Attach to a ticket ----

  attachingTask = signal<Task | null>(null);
  attachTicketId = '';

  openAttachModal(task: Task) {
    if (!this.canWrite()) return;
    this.attachTicketId = '';
    this.attachingTask.set(task);
  }

  saveAttach(task: Task) {
    if (!this.attachTicketId || !this.canWrite()) return;
    this.tasksService.relink(task.id, { relatedEntityType: 'TICKET', relatedEntityId: this.attachTicketId });
    this.attachingTask.set(null);
  }

  // ---- Assign ----

  openAssignModal(task: Task) {
    if (!this.canWrite()) return;
    this.selectedTask.set(task);
    this.reassignedUser = task.assignedToUserId || '';
    this.assignModalOpen.set(true);
  }

  saveAssignment() {
    if (!this.canWrite()) return;
    const task = this.selectedTask();
    if (task) {
      this.tasksService.updateStatus(task.id, task.status, this.reassignedUser);
      this.assignModalOpen.set(false);
    }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A task came back from the trash (PLAN.md row X-01): read the list again. */
  protected trashRestored(): void {
    this.tasksService.isLoaded.set(false);
    this.tasksService.load();
  }

  readonly priorityOptions: NonNullable<Task['priority']>[] = ['Urgent', 'Medium', 'Low'];
  readonly sortOptions: TaskSort[] = ['smart', 'due', 'priority', 'newest'];
  /** The three columns of the board. A task with another status (Blocked) is in none, as in bento-crm. */
  readonly boardColumns: { status: Task['status']; label: string; dot: string; tasks: () => Task[] }[] = [
    { status: 'Pending', label: 'tasks.pending', dot: 'bg-faint', tasks: this.pendingTasks },
    { status: 'In Progress', label: 'tasks.inProgress', dot: 'bg-secondary', tasks: this.inProgressTasks },
    { status: 'Completed', label: 'tasks.completed', dot: 'bg-primary', tasks: this.completedTasks },
  ];

  viewOptions = computed<SegOption[]>(() => [
    { value: 'tickets', label: this.translation.t('nx.atk.t.view.tickets') },
    { value: 'list', label: this.translation.t('tasks.list') },
    { value: 'kanban', label: this.translation.t('nx.atk.t.view.board') },
  ]);
  scopeOptions = computed<SegOption[]>(() => this.scopeTabs.map(s => ({ value: s.id, label: this.translation.t(s.label), count: this.scopeCounts()[s.id] })));
  pickView(v: string): void { this.setView(v as TaskView); }
  pickScope(v: string): void { this.setScope(v as TaskScope); }

  /** Grey part of the hero figure: how many of the tasks in view are overdue. */
  heroTrailing = computed(() => {
    const n = this.scopeCounts().overdue;
    return n > 0 ? ' ' + this.translation.t('nx.atk.t.nOverdue', { n }) : '';
  });

  taskStatusLabel(status: string): string {
    const key = 'nx.e.taskStatus.' + status.replace(/\W/g, '');
    const label = this.translation.t(key);
    return label === key ? status : label;
  }
  taskPriorityLabel(priority: string): string { return this.translation.t('nx.e.taskPriority.' + priority); }

  statusTone(status: string): string {
    switch (status) {
      case 'Completed': return 'chip-pos';
      case 'In Progress': return 'chip-axis';
      case 'Blocked': return 'chip-neutral text-conf-mid';
      default: return 'chip-neutral';
    }
  }
  priorityTone(priority: string): string {
    switch (priority) {
      case 'Urgent': return 'chip-neg';
      case 'Medium': return 'chip-neutral text-conf-mid';
      case 'Low': return 'chip-pos';
      default: return 'chip-neutral';
    }
  }
  statusIconInk(status: string): string {
    switch (status) {
      case 'Completed': return 'text-conf-high';
      case 'In Progress': return 'text-black';
      case 'Blocked': return 'text-conf-mid';
      default: return 'text-faint';
    }
  }
  /** The coloured start edge of a row: red for urgent, amber for medium. */
  rowEdge(task: Task): string {
    return task.priority === 'Urgent' ? 'border-s-danger' : task.priority === 'Medium' ? 'border-s-conf-mid' : 'border-s-transparent';
  }
  ticketStatusClass(status: TicketStatus): string {
    return { OPEN: 'chip-neg', IN_PROGRESS: 'chip-neutral text-conf-mid', RESOLVED: 'chip-pos', CLOSED: 'chip-neutral' }[status];
  }
  ticketPriorityInk(priority: TicketPriority): string {
    return { URGENT: 'text-danger', HIGH: 'text-conf-mid', MEDIUM: 'text-conf-high', LOW: 'text-secondary' }[priority];
  }
  /** "Creator · date" under a board card (the old created-by badge). */
  createdLine(task: Task): string {
    const by = task.createdBy ? this.getAssigneeName(task.createdBy) : '';
    const on = task.createdAt ? new Date(task.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return [by, on].filter(Boolean).join(' · ');
  }

  // Voice commands of this page (voice/commands/tasks.commands.ts) act through these.
  /** The page may have just been opened by the command: its lists get a moment to arrive. */
  private async loaded(list: () => unknown[]): Promise<void> {
    for (let waited = 0; !list().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private async taskNamed(spoken: unknown): Promise<Task> {
    await this.loaded(this.tasksService.allTasks);
    return this.pick(this.tasksService.allTasks(), t => t.title, spoken);
  }
  private async ticketNamed(spoken: unknown): Promise<Ticket> {
    await this.loaded(this.ticketsService.allTickets);
    return this.pick(this.ticketsService.allTickets(), t => t.title, spoken);
  }
  private userNamed(spoken: unknown): string {
    return this.pick(this.state.users(), u => u.displayName, spoken).id;
  }
  private allow(ok: boolean): void { if (!ok) throw new VoiceError('nx.atk.voice.notAllowed'); }
  /** Local day `days` from today, as the date inputs write it. */
  private dayFromNow(days: unknown): string {
    const d = new Date();
    d.setDate(d.getDate() + Number(days));
    return TasksComponent.localDay(d);
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'tasks.form': () => { this.allow(this.canCreate()); this.openCreateTaskModal(); },
    'tasks.create': title => {
      this.allow(this.canCreate());
      this.openCreateTaskModal();
      this.newTaskData.title = String(title);
      this.saveTask();
    },
    'tasks.addToTicket': async (title, ticket) => {
      this.allow(this.canCreate());
      this.tasksService.addTaskToTicket((await this.ticketNamed(ticket)).id, { title: String(title) });
    },
    'tasks.open': async title => { this.allow(this.canWrite()); this.openEditModal(await this.taskNamed(title)); },
    'tasks.status': async (title, status) => {
      this.allow(this.canWrite());
      this.tasksService.updateStatus((await this.taskNamed(title)).id, String(status) as Task['status']);
    },
    'tasks.assign': async (title, user) => {
      this.allow(this.canWrite());
      const task = await this.taskNamed(title);
      this.tasksService.updateStatus(task.id, task.status, this.userNamed(user));
    },
    'tasks.priority': async (title, priority) => {
      this.allow(this.canWrite());
      this.tasksService.updateDetails((await this.taskNamed(title)).id, { priority: String(priority) as Task['priority'] });
    },
    'tasks.due': async (title, days) => {
      this.allow(this.canWrite());
      this.tasksService.updateDetails((await this.taskNamed(title)).id, { dueDate: this.dayFromNow(days) });
    },
    'tasks.attach': async (title, ticket) => {
      this.allow(this.canWrite());
      this.tasksService.relink((await this.taskNamed(title)).id, { relatedEntityType: 'TICKET', relatedEntityId: (await this.ticketNamed(ticket)).id });
    },
    'tasks.delete': async title => this.deleteTask(await this.taskNamed(title)),
    'tasks.view': view => this.setView(String(view) as TaskView),
    'tasks.scope': scope => { if (this.activeView() === 'kanban') this.setView('tickets'); this.setScope(String(scope) as TaskScope); },
    'tasks.sort': sort => { this.setView('list'); this.sortBy.set(String(sort) as TaskSort); this.resetPages(); },
    'tasks.search': query => this.setSearch(String(query)),
    'tasks.filter.priority': p => { this.activePriorityFilter.set(String(p) as 'Urgent' | 'Medium' | 'Low'); this.resetPages(); },
    'tasks.filter.link': link => { this.linkFilter.set(String(link) as 'TICKET' | 'DEAL' | 'PARTNER' | 'NONE'); this.resetPages(); },
    'tasks.filter.assignee': user => this.setAssigneeFilter(this.userNamed(user)),
    'tasks.filter.mine': () => this.setAssigneeFilter(this.state.currentUserId()),
    'tasks.filter.unassigned': () => this.setAssigneeFilter('NONE'),
    'tasks.filter.category': name => { this.categoryFilter.set(this.pick(this.categories.categories(), c => c.name, name).id); this.resetPages(); },
    'tasks.filter.clear': () => { this.clearFilters(); this.resetPages(); },
    'tasks.expandAll': () => { this.setView('tickets'); this.expandAll(); },
    'tasks.collapseAll': () => { this.setView('tickets'); this.collapseAll(); },
    'tasks.selectAll': () => {
      if (this.activeView() === 'kanban') this.setView('list');
      this.selectedIds.set(new Set(this.scopeFiltered().map(t => t.id)));
    },
    'tasks.selection.clear': () => this.clearSelection(),
    'tasks.export': () => {
      if (!this.selectedIds().size) throw new VoiceError('nx.atk.voice.noSelection');
      this.bulkExport();
    },
  }));
}
