import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, Task, Ticket, TicketPriority, TicketStatus } from '../services/crm-state.service';
import { TasksService, TicketsService } from '../services/domains';
import { RelatedEntityService } from '../services/related-entity.service';
import { ApiService, TicketCommentDto } from '../services/api.service';
import { UserPickerComponent } from '../shared/user-picker.component';
import { AttachmentsComponent } from '../shared/attachments.component';
import { ClampDetectDirective } from '../shared/clamp-detect.directive';
import { ToastService } from '../services/toast.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { CategoryPillComponent } from '../shared/ui/category-pill.component';
import { CategoryPickerComponent } from '../shared/ui/category-picker.component';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { AvatarComponent } from '../kit/avatar.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

type TaskPriority = NonNullable<Task['priority']>;
interface TaskDraft { title: string; description: string; status: Task['status']; priority: TaskPriority | ''; assignedToUserId: string; dueDate: string }

/**
 * One ticket and the work raised for it: the ticket's own fields, editable in place, and its
 * sub-tasks with a progress bar. Tasks live in the shared Tasks store, so anything done here is
 * immediately visible on the Tasks board and vice versa; the ticket's own `taskCount` from the API
 * is only a fallback until that store has loaded. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ticket-detail',
  imports: [
    DatePipe, FormsModule, RouterLink, UserPickerComponent, AttachmentsComponent, ClampDetectDirective, CategoryPillComponent, CategoryPickerComponent,
    TranslatePipe, PageComponent, DialogComponent, IconComponent, AvatarComponent, EmptyStateComponent,
  ],
  template: `
    @if (ticket(); as t) {
      <app-page [label]="'nx.atk.d.label' | translate: { id: t.id.slice(0, 8) }" [figure]="progress().done + '/' + progress().total" [trailing]="' ' + ('nx.atk.d.tasksDone' | translate)"
        [action]="(copied() ? 'nx.atk.d.copied' : 'nx.atk.d.copy') | translate" (act)="copyTicket(t)">
        <a routerLink="/tickets" class="btn btn-white btn-sm mb-2 self-start"><app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'nx.atk.d.back' | translate }}</a>

        <!-- Header -->
        <section class="card px-5 py-4">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="grid min-w-0 flex-1 gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <app-category-pill [categoryId]="t.categoryId" />
                <span class="chip" [class]="statusColor(t.status)">{{ statusLabel(t.status) }}</span>
                <span class="inline-flex items-center gap-1 text-[12px] font-semibold" [class]="priorityColor(t.priority)">
                  <app-icon name="flag" [size]="16" />{{ priorityLabel(t.priority) }}
                </span>
                @if (t.type) { <span class="chip chip-white">{{ typeLabel(t.type) }}</span> }
                <span class="num text-[12px] text-faint">#{{ t.id.slice(0, 8) }}</span>
              </div>
              @if (editingTitle()) {
                <input [(ngModel)]="draftTitle" (keydown.enter)="saveTitle()" (keydown.escape)="editingTitle.set(false)" class="field text-[17px]" [attr.aria-label]="'nx.atk.d.rename' | translate" />
                <div class="flex gap-1">
                  <button type="button" (click)="saveTitle()" class="btn btn-black btn-sm">{{ 'nx.common.save' | translate }}</button>
                  <button type="button" (click)="editingTitle.set(false)" class="btn btn-white btn-sm">{{ 'nx.common.cancel' | translate }}</button>
                </div>
              } @else {
                <h1 class="flex items-start gap-2 text-[22px] font-medium leading-tight">
                  <span class="min-w-0 break-words" data-record-title>{{ t.title }}</span>
                  @if (canWrite()) {
                    <button type="button" (click)="startEditTitle(t)" class="btn btn-white btn-icon btn-sm w-8 shrink-0" [title]="'nx.atk.d.rename' | translate" [attr.aria-label]="'nx.atk.d.rename' | translate">
                      <app-icon name="edit" [size]="16" />
                    </button>
                  }
                </h1>
              }
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-secondary">
                @if (partner(); as p) {
                  <a [routerLink]="partnerRoute(p.id, p.type)" class="inline-flex items-center gap-1.5 font-medium text-secondary hover:text-black">
                    <app-icon name="business" [size]="16" />{{ p.name }}
                  </a>
                }
                @if (t.deadline) {
                  <span class="num inline-flex items-center gap-1.5" [class]="isOverdue(t) ? 'text-danger' : ''">
                    <app-icon name="event" [size]="16" />{{ 'nx.atk.dueOn' | translate: { date: (t.deadline | date:'mediumDate') ?? '' } }}
                  </span>
                }
                @if (createdLine(t); as created) { <span class="num">{{ created }}</span> }
              </div>
            </div>
            @if (canDelete()) {
              <button type="button" (click)="deleteTicket(t)" class="btn btn-white btn-icon btn-sm w-8 text-danger" [title]="'tickets.deleteTicket' | translate" [attr.aria-label]="'tickets.deleteTicket' | translate">
                <app-icon name="delete" [size]="16" />
              </button>
            }
          </div>

          <!-- Inline-editable fields -->
          <div class="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 min-[768px]:grid-cols-4">
            <label><span class="field-label">{{ 'nx.col.status' | translate }}</span>
              <select class="field" [ngModel]="t.status" (ngModelChange)="patch({ status: $event })" [disabled]="!canWrite()">
                @for (s of statusOptions; track s) { <option [value]="s">{{ statusLabel(s) }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'nx.atk.priority' | translate }}</span>
              <select class="field" [ngModel]="t.priority" (ngModelChange)="patch({ priority: $event })" [disabled]="!canWrite()">
                @for (p of priorityOptions; track p) { <option [value]="p">{{ priorityLabel(p) }}</option> }
              </select></label>
            <div><span class="field-label">{{ 'nx.atk.assignee' | translate }}</span>
              @if (canWrite()) {
                <app-user-picker [value]="t.assignedToUserId || ''" (valueChange)="patch({ assignedToUserId: $event || undefined })" />
              } @else {
                <div class="flex h-[42px] items-center gap-2 text-[13px] text-secondary">
                  @if (t.assignedToUserId) { <app-avatar [name]="userName(t.assignedToUserId)" [size]="20" /> }
                  {{ userName(t.assignedToUserId) }}
                </div>
              }
            </div>
            <label><span class="field-label">{{ 'nx.atk.d.deadline' | translate }}</span>
              <input class="field num" type="date" [ngModel]="t.deadline || ''" (ngModelChange)="patch({ deadline: $event || undefined })" [disabled]="!canWrite()" /></label>
            <div class="col-span-2 min-[768px]:col-span-4"><span class="field-label">{{ 'nx.atk.cat.label' | translate }}</span>
              <app-category-picker [value]="t.categoryId || ''" (valueChange)="patch({ categoryId: $event || undefined })" [disabled]="!canWrite()"
                                   [hint]="'nx.atk.d.catHint' | translate" /></div>
          </div>
        </section>

        <div class="mt-2 grid grid-cols-1 gap-2 min-[1024px]:grid-cols-3">
          <div class="grid min-w-0 content-start gap-2 min-[1024px]:col-span-2">
            <!-- Tasks -->
            <section class="card px-5 py-4">
              <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-2">
                  <app-icon name="task_alt" [size]="20" class="text-secondary" />
                  <h2 class="card-title">{{ 'nx.pill.tasks' | translate }}</h2>
                  <span class="chip chip-white num">{{ progress().done }}/{{ progress().total }}</span>
                </div>
                @if (progress().total > 0) {
                  <span class="num text-[12px] font-semibold" [class]="progress().done === progress().total ? 'text-conf-high' : 'text-secondary'">{{ 'nx.atk.d.percentDone' | translate: { n: progress().percent } }}</span>
                }
              </div>

              @if (progress().total > 0) {
                <div class="mt-3 h-2 w-full overflow-hidden rounded-full bg-tile" role="progressbar" [attr.aria-label]="'nx.atk.d.progress' | translate" [attr.aria-valuenow]="progress().percent" aria-valuemin="0" aria-valuemax="100">
                  <div class="h-full rounded-full transition-[width] duration-300" [class]="progress().done === progress().total ? 'bg-primary' : 'bg-black'" [style.width.%]="progress().percent"></div>
                </div>
              }

              @if (allDoneNudge()) {
                <div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-primary-wash px-4 py-3 text-[13px]">
                  <span class="inline-flex items-center gap-2"><app-icon name="check_circle" [size]="18" class="text-conf-high" />{{ 'nx.atk.d.allDone' | translate }}</span>
                  <button type="button" (click)="patch({ status: 'RESOLVED' })" class="btn btn-black btn-sm">{{ 'nx.atk.d.markResolved' | translate }}</button>
                </div>
              }

              <!-- Task rows -->
              <ul class="mt-2">
                @for (task of tasks(); track task.id) {
                  <li class="flex items-start gap-3 border-b border-line py-3 last:border-b-0" [class.opacity-60]="task.status === 'Completed'">
                    <input type="checkbox" [checked]="task.status === 'Completed'" (change)="toggleDone(task)" [disabled]="!canWriteTasks()"
                           class="mt-1 shrink-0 cursor-pointer" [attr.aria-label]="(task.status === 'Completed' ? 'nx.atk.t.reopenOne' : 'nx.atk.t.markDoneOne') | translate: { title: task.title }" />
                    <div class="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-2">
                      <div class="min-w-[200px] flex-1">
                        <button type="button" (click)="openTask(task)" class="block w-full break-words border-0 bg-transparent p-0 text-start text-[14px] font-medium text-black hover:underline" [class.line-through]="task.status === 'Completed'">{{ task.title }}</button>
                        @if (task.description) {
                          <button type="button" (click)="openTask(task)" class="mt-1 block w-full border-0 bg-transparent p-0 text-start text-[12px] text-secondary" [attr.aria-label]="'nx.atk.d.readFull' | translate: { title: task.title }">
                            <span appClampDetect #clamp="clampDetect" class="line-clamp-2 whitespace-pre-line break-words">{{ task.description }}</span>
                            @if (clamp.clamped()) {
                              <span class="mt-0.5 inline-flex items-center gap-0.5 text-[12px] font-semibold text-black">{{ 'nx.atk.d.readMore' | translate }}<app-icon name="chevron_right" [size]="14" class="rtl:-scale-x-100" /></span>
                            }
                          </button>
                        }
                        <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-secondary">
                          @if (task.priority) {
                            <span class="chip" [class]="taskPriorityColor(task.priority)">{{ taskPriorityLabel(task.priority) }}</span>
                          }
                          <span class="inline-flex min-w-0 items-center gap-1.5" [title]="userName(task.assignedToUserId)">
                            @if (task.assignedToUserId) {
                              <app-avatar [name]="userName(task.assignedToUserId)" [size]="18" />
                              <span class="max-w-[10rem] truncate">{{ userName(task.assignedToUserId) }}</span>
                            } @else {
                              <app-icon name="person" [size]="14" class="text-faint" /><span>{{ 'leads.unassigned' | translate }}</span>
                            }
                          </span>
                          @if (task.dueDate) {
                            <span class="num inline-flex items-center gap-1" [class]="isTaskOverdue(task) ? 'font-semibold text-danger' : ''">
                              <app-icon name="event" [size]="14" />{{ task.dueDate | date:'d MMM' }}
                            </span>
                          }
                        </div>
                      </div>
                      <div class="flex shrink-0 items-center gap-1">
                        <select [ngModel]="task.status" (ngModelChange)="setStatus(task, $event)" [disabled]="!canWriteTasks()" class="field h-8 w-auto pe-7 text-[12px]" [attr.aria-label]="'nx.atk.t.statusOf' | translate: { title: task.title }">
                          @if (!taskStatusOptions.includes(task.status)) { <option [value]="task.status">{{ taskStatusLabel(task.status) }}</option> }
                          @for (s of taskStatusOptions; track s) { <option [value]="s">{{ taskStatusLabel(s) }}</option> }
                        </select>
                        <button type="button" (click)="openTask(task)" [title]="'nx.atk.d.openTask' | translate" [attr.aria-label]="'nx.atk.d.openTaskOne' | translate: { title: task.title }" class="btn btn-white btn-icon btn-sm w-8">
                          <app-icon name="open_in_full" [size]="16" />
                        </button>
                        @if (canWriteTasks()) {
                          <button type="button" (click)="tasksService.relink(task.id, {})" [title]="'nx.atk.d.unlink' | translate" [attr.aria-label]="'nx.atk.d.unlinkOne' | translate: { title: task.title }" class="btn btn-white btn-icon btn-sm w-8">
                            <app-icon name="link_off" [size]="16" />
                          </button>
                        }
                        @if (canDeleteTasks()) {
                          <button type="button" (click)="deleteTask(task)" [title]="'nx.atk.t.delete' | translate" [attr.aria-label]="'nx.atk.t.deleteOne' | translate: { title: task.title }" class="btn btn-white btn-icon btn-sm w-8 text-danger">
                            <app-icon name="delete" [size]="16" />
                          </button>
                        }
                      </div>
                    </div>
                  </li>
                } @empty {
                  <li><app-empty-state icon="checklist" [compact]="true" [title]="'nx.atk.d.noTasks' | translate" [text]="'nx.atk.d.noTasksText' | translate" /></li>
                }
              </ul>

              <!-- Add task -->
              @if (canCreateTasks()) {
                <form (ngSubmit)="addTask()" class="mt-2 grid gap-2 border-t border-line pt-4">
                  <div class="flex gap-2">
                    <input name="title" [(ngModel)]="newTask.title" (keydown.enter)="$event.preventDefault(); addTask()" type="text" [placeholder]="'nx.atk.d.addPlaceholder' | translate" [attr.aria-label]="'nx.atk.t.quickLabel' | translate" autocomplete="off"
                           class="field min-w-0 flex-1" />
                    <button type="submit" [disabled]="!newTask.title.trim() || adding()" class="btn btn-black">
                      <app-icon name="add" [size]="18" />{{ 'nx.atk.add' | translate }}
                    </button>
                  </div>
                  <div class="grid grid-cols-1 gap-2 min-[640px]:grid-cols-3">
                    <app-user-picker [(value)]="newTask.assignedToUserId" [placeholder]="'nx.atk.d.assigneeDefault' | translate: { name: userName(t.assignedToUserId) }" />
                    <select name="priority" [(ngModel)]="newTask.priority" class="field" [attr.aria-label]="'nx.atk.d.taskPriority' | translate">
                      <option value="">{{ 'nx.atk.d.prioritySame' | translate }}</option>
                      @for (p of taskPriorityOptions; track p) { <option [value]="p">{{ taskPriorityLabel(p) }}</option> }
                    </select>
                    <input name="dueDate" [(ngModel)]="newTask.dueDate" type="date" class="field num" [attr.aria-label]="'nx.atk.d.taskDue' | translate" [title]="t.deadline ? ('nx.atk.d.dueDefault' | translate) : ''" />
                  </div>
                </form>
              }

              <!-- Link existing -->
              @if (canWriteTasks() && unlinkedTasks().length > 0) {
                <label class="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-secondary">
                  <app-icon name="link" [size]="16" />
                  <span class="font-semibold">{{ 'nx.atk.d.linkExisting' | translate }}</span>
                  <select [ngModel]="''" (ngModelChange)="linkExisting($event)" class="field h-9 w-auto min-w-0 max-w-full flex-1">
                    <option value="">{{ 'nx.atk.d.linkPick' | translate }}</option>
                    @for (u of unlinkedTasks(); track u.id) { <option [value]="u.id">{{ u.title }}</option> }
                  </select>
                </label>
              }
            </section>

            <!-- Conversation -->
            <section class="card px-5 py-4">
              <div class="flex items-center gap-2">
                <app-icon name="forum" [size]="20" class="text-secondary" />
                <h2 class="card-title">{{ 'nx.atk.d.conversation' | translate }}</h2>
                <span class="chip chip-white num">{{ comments().length }}</span>
              </div>

              @if (comments().length === 0) {
                <p class="py-6 text-center text-[12px] text-secondary">{{ 'nx.atk.d.noComments' | translate }}</p>
              } @else {
                <div class="mt-3 grid gap-2">
                  @for (c of comments(); track c.id) {
                    <div class="tile-white border-s-[3px] p-4" [class]="c.isInternal ? 'border-s-conf-mid' : 'border-s-transparent'">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="text-[13px] font-semibold">{{ c.authorName }}</span>
                          @if (c.authorRole) { <span class="text-[12px] text-secondary">({{ c.authorRole }})</span> }
                          @if (c.isInternal) { <span class="chip chip-neutral text-conf-mid">{{ 'nx.atk.d.internal' | translate }}</span> }
                        </div>
                        <span class="num text-[12px] text-faint">{{ c.createdAt | date:'medium' }}</span>
                      </div>
                      <p class="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-secondary">{{ c.content }}</p>
                    </div>
                  }
                </div>
              }

              @if (canWrite()) {
                <div class="mt-3 grid gap-2 border-t border-line pt-3">
                  <textarea [(ngModel)]="newCommentText" rows="3" [placeholder]="'nx.atk.d.commentPlaceholder' | translate" [attr.aria-label]="'nx.atk.d.commentPlaceholder' | translate"
                            class="field h-auto resize-none py-2.5"></textarea>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <label class="flex cursor-pointer select-none items-center gap-1.5 text-[12px] text-secondary">
                      <input type="checkbox" [(ngModel)]="isInternalNote" />
                      <span>{{ 'nx.atk.d.internalOnly' | translate }}</span>
                    </label>
                    <button type="button" (click)="addComment()" [disabled]="!newCommentText.trim() || submittingComment()" class="btn btn-black btn-sm">
                      {{ (submittingComment() ? 'nx.atk.d.posting' : isInternalNote ? 'nx.atk.d.postNote' : 'nx.atk.d.postReply') | translate }}
                    </button>
                  </div>
                </div>
              }
            </section>
          </div>

          <!-- Side column -->
          <div class="grid min-w-0 content-start gap-2">
            <section class="card px-5 py-4">
              <h2 class="card-title mb-3">{{ 'nx.atk.description' | translate }}</h2>
              @if (canWrite()) {
                <textarea [ngModel]="t.description || ''" (ngModelChange)="draftDescription = $event" (blur)="saveDescription(t)" rows="6" [placeholder]="'nx.atk.k.f.descPlaceholder' | translate" [attr.aria-label]="'nx.atk.description' | translate"
                          class="field h-auto py-2.5"></textarea>
              } @else {
                <p class="whitespace-pre-wrap text-[13px] text-secondary">{{ t.description || ('nx.atk.d.noDescription' | translate) }}</p>
              }
            </section>

            @if (t.status === 'RESOLVED' || t.status === 'CLOSED' || t.resolution) {
              <section class="card px-5 py-4">
                <h2 class="card-title mb-3">{{ 'nx.atk.d.resolution' | translate }}</h2>
                @if (canWrite()) {
                  <textarea [ngModel]="t.resolution || ''" (ngModelChange)="draftResolution = $event" (blur)="saveResolution(t)" rows="4" [placeholder]="'nx.atk.d.resolutionPlaceholder' | translate" [attr.aria-label]="'nx.atk.d.resolution' | translate"
                            class="field h-auto py-2.5"></textarea>
                } @else {
                  <p class="whitespace-pre-wrap text-[13px] text-secondary">{{ t.resolution || '—' }}</p>
                }
              </section>
            }

            <section class="card px-5 py-4">
              <app-attachments ownerEntityType="TICKET" [ownerEntityId]="t.id" [canWrite]="canWrite()" />
            </section>
          </div>
        </div>
      </app-page>
    } @else if (loading()) {
      <app-page [label]="'nx.pill.tickets' | translate" figure="—" [loading]="true">
        <section class="card px-6 py-16 text-center text-[13px] text-secondary">{{ 'nx.atk.d.loading' | translate }}</section>
      </app-page>
    } @else {
      <app-page [label]="'nx.pill.tickets' | translate" figure="—">
        <section class="card px-5 py-4">
          <app-empty-state icon="support_agent" [title]="'nx.atk.d.notFound' | translate">
            <a routerLink="/tickets" class="btn btn-white btn-sm">{{ 'nx.atk.d.return' | translate }}</a>
          </app-empty-state>
        </section>
      </app-page>
    }

    <!-- Task dialog: the full task, readable and (with TASKS_WRITE) editable -->
    <app-dialog [open]="!!openedTask()" [title]="'nx.atk.d.taskTitle' | translate: { id: (openedTask()?.id || '').slice(0, 8) }" [width]="640" [closeLabel]="'nx.common.close' | translate" (closed)="closeTask()">
      @if (openedTask(); as task) {
        <div class="card grid max-h-[70dvh] gap-3 overflow-y-auto p-4">
          <button type="button" (click)="copyTask(task)" class="btn btn-white btn-sm justify-self-end"><app-icon name="content_copy" [size]="16" /> {{ 'nx.atk.d.copyTask' | translate }}</button>
          @if (canWriteTasks()) {
            <label><span class="field-label">{{ 'nx.atk.d.f.title' | translate }}</span>
              <textarea [(ngModel)]="taskDraft.title" rows="2" class="field h-auto resize-y py-2.5 font-semibold"></textarea></label>
            <label><span class="field-label">{{ 'nx.atk.description' | translate }}</span>
              <textarea [(ngModel)]="taskDraft.description" rows="8" [placeholder]="'nx.atk.d.f.descPlaceholder' | translate" class="field h-auto resize-y py-2.5"></textarea></label>
            <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
              <label><span class="field-label">{{ 'nx.col.status' | translate }}</span>
                <select [(ngModel)]="taskDraft.status" class="field">
                  @if (!taskStatusOptions.includes(taskDraft.status)) { <option [value]="taskDraft.status">{{ taskStatusLabel(taskDraft.status) }}</option> }
                  @for (s of taskStatusOptions; track s) { <option [value]="s">{{ taskStatusLabel(s) }}</option> }
                </select></label>
              <label><span class="field-label">{{ 'nx.atk.priority' | translate }}</span>
                <select [(ngModel)]="taskDraft.priority" class="field">
                  <option value="">{{ 'nx.atk.none' | translate }}</option>
                  @for (p of taskPriorityOptions; track p) { <option [value]="p">{{ taskPriorityLabel(p) }}</option> }
                </select></label>
              <div><span class="field-label">{{ 'nx.atk.assignee' | translate }}</span>
                <app-user-picker [(value)]="taskDraft.assignedToUserId" /></div>
              <label><span class="field-label">{{ 'nx.atk.dueDate' | translate }}</span>
                <input type="date" [(ngModel)]="taskDraft.dueDate" class="field num" /></label>
            </div>
          } @else {
            <h3 class="card-title break-words">{{ task.title }}</h3>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-secondary">
              <span class="font-semibold text-black">{{ taskStatusLabel(task.status) }}</span>
              @if (task.priority) { <span class="chip" [class]="taskPriorityColor(task.priority)">{{ taskPriorityLabel(task.priority) }}</span> }
              <span class="inline-flex items-center gap-1.5">
                @if (task.assignedToUserId) { <app-avatar [name]="userName(task.assignedToUserId)" [size]="18" /> }
                {{ userName(task.assignedToUserId) }}
              </span>
              @if (task.dueDate) {
                <span class="num inline-flex items-center gap-1" [class]="isTaskOverdue(task) ? 'font-semibold text-danger' : ''">
                  <app-icon name="event" [size]="14" />{{ task.dueDate | date:'mediumDate' }}
                </span>
              }
            </div>
            <div>
              <h4 class="field-label">{{ 'nx.atk.description' | translate }}</h4>
              <p class="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-secondary">{{ task.description || ('nx.atk.d.noDescription' | translate) }}</p>
            </div>
          }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          @if (canWriteTasks()) {
            <button type="button" (click)="closeTask()" class="btn btn-white">{{ 'nx.common.cancel' | translate }}</button>
            <button type="button" (click)="saveTask(task)" [disabled]="!taskDraft.title.trim() || savingTask()" class="btn btn-black">{{ (savingTask() ? 'nx.atk.d.saving' : 'nx.common.save') | translate }}</button>
          } @else {
            <button type="button" (click)="closeTask()" class="btn btn-white">{{ 'nx.common.close' | translate }}</button>
          }
        </div>
      }
    </app-dialog>
  `,
})
export class TicketDetailComponent {
  private confirmDialog = inject(ConfirmService);
  state = inject(CrmStateService);
  tasksService = inject(TasksService);
  ticketsService = inject(TicketsService);
  private api = inject(ApiService);
  private related = inject(RelatedEntityService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  readonly statusOptions: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

  ticketId = signal<string>('');
  loading = signal(true);
  editingTitle = signal(false);
  adding = signal(false);
  draftTitle = '';
  draftDescription: string | null = null;
  draftResolution: string | null = null;

  comments = signal<TicketCommentDto[]>([]);
  newCommentText = '';
  isInternalNote = false;
  submittingComment = signal(false);

  /** The task shown in the modal. Read live from the store so a save elsewhere is reflected. */
  private openedTaskId = signal<string | null>(null);
  openedTask = computed(() => {
    const id = this.openedTaskId();
    return id ? this.tasksService.getTaskById(id) : undefined;
  });
  taskDraft: TaskDraft = this.emptyTaskDraft();
  savingTask = signal(false);
  copied = signal(false);

  newTask: { title: string; assignedToUserId: string; priority: TaskPriority | ''; dueDate: string } =
    { title: '', assignedToUserId: '', priority: '', dueDate: '' };

  ticket = computed<Ticket | undefined>(() => this.ticketsService.getTicketById(this.ticketId()));
  partner = computed(() => {
    const t = this.ticket();
    const id = t?.relatedPartnerId || t?.partnerId
      || (t?.relatedEntityType === 'PARTNER' ? t.relatedEntityId : undefined);
    return id ? this.state.partners().find(p => p.id === id) : undefined;
  });

  /** Sub-tasks, open first, then by due date; completed ones sink to the bottom. */
  tasks = computed(() => {
    const id = this.ticketId();
    if (!id) return [];
    const rank = (t: Task) => t.status === 'Completed' ? 2 : t.status === 'In Progress' ? 0 : 1;
    return [...this.tasksService.relatedTo(this.related.linkTo('TICKET', id))]
      .sort((a, b) => rank(a) - rank(b) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  });

  unlinkedTasks = computed(() => this.tasksService.unlinked());

  progress = computed(() => {
    // The task store is the live source; the ticket's own counts cover the moment before it loads.
    const t = this.ticket();
    const local = this.tasks();
    const total = this.tasksService.isLoaded() ? local.length : (t?.taskCount ?? local.length);
    const done = this.tasksService.isLoaded()
      ? local.filter(x => x.status === 'Completed').length
      : (t?.taskDoneCount ?? 0);
    return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
  });

  allDoneNudge = computed(() => {
    const t = this.ticket();
    const p = this.progress();
    return !!t && this.canWrite() && p.total > 0 && p.done === p.total && t.status !== 'RESOLVED' && t.status !== 'CLOSED';
  });

  canWrite(): boolean { return this.state.hasAuthority('TICKETS_WRITE'); }
  canDelete(): boolean { return this.state.hasAuthority('TICKETS_DELETE'); }
  canCreateTasks(): boolean { return this.state.hasAuthority('TASKS_CREATE'); }
  canWriteTasks(): boolean { return this.state.hasAuthority('TASKS_WRITE'); }
  canDeleteTasks(): boolean { return this.state.hasAuthority('TASKS_DELETE'); }

  constructor() {
    this.tasksService.load();
    this.ticketsService.load();
    this.state.loadPartners();

    const sub = this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      this.ticketId.set(id);
      this.editingTitle.set(false);
      this.loading.set(true);
      // Always fetch: the list may be stale or, on a deep link, not loaded at all.
      this.ticketsService.fetchTicket(id).subscribe({
        next: () => this.loading.set(false),
        error: () => this.loading.set(false)
      });
      if (id) {
        this.api.getTicketComments(id).subscribe({
          next: (res) => this.comments.set(res || []),
          error: () => this.comments.set([])
        });
      }
    });
    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.state.breadcrumbLabel.set(null);
    });

    effect(() => {
      const t = this.ticket();
      this.state.breadcrumbLabel.set(t ? t.title : null);
    });
  }

  addComment() {
    const text = this.newCommentText.trim();
    if (!text || this.submittingComment()) return;
    this.submittingComment.set(true);
    const currentUser = this.state.currentUser();
    const payload = {
      content: text,
      authorName: currentUser?.name || 'Support Staff',
      authorRole: currentUser?.role || 'Staff',
      isInternal: this.isInternalNote
    };
    this.api.addTicketComment(this.ticketId(), payload).subscribe({
      next: (comment) => {
        this.comments.update(list => [...list, comment]);
        this.newCommentText = '';
        this.isInternalNote = false;
        this.submittingComment.set(false);
      },
      error: () => {
        this.submittingComment.set(false);
      }
    });
  }

  // ---- Ticket edits ----

  patch(changes: Partial<Ticket>) {
    if (!this.canWrite()) return;
    this.ticketsService.patchTicket(this.ticketId(), changes);
  }

  startEditTitle(t: Ticket) {
    this.draftTitle = t.title;
    this.editingTitle.set(true);
  }

  saveTitle() {
    const title = this.draftTitle.trim();
    if (title && title !== this.ticket()?.title) this.patch({ title });
    this.editingTitle.set(false);
  }

  saveDescription(t: Ticket) {
    if (this.draftDescription !== null && this.draftDescription !== (t.description || '')) {
      this.patch({ description: this.draftDescription });
    }
    this.draftDescription = null;
  }

  saveResolution(t: Ticket) {
    if (this.draftResolution !== null && this.draftResolution !== (t.resolution || '')) {
      this.patch({ resolution: this.draftResolution });
    }
    this.draftResolution = null;
  }

  async deleteTicket(t: Ticket) {
    if (!this.canDelete()) return;
    const n = this.progress().total;
    const note = n > 0 ? ' ' + this.i18n.t(n === 1 ? 'nx.atk.d.deleteNoteOne' : 'nx.atk.d.deleteNoteMany', { n }) : '';
    if (await this.confirmDialog.ask({
      title: this.i18n.t('nx.atk.d.deleteAsk'), message: this.i18n.t('nx.atk.d.deleteText', { title: t.title }) + note,
      confirmLabel: this.i18n.t('tickets.deleteTicket'), danger: true,
    })) {
      this.ticketsService.deleteTicket(t.id);
      this.router.navigate(['/tickets']);
    }
  }

  // ---- Task edits ----

  addTask() {
    const title = this.newTask.title.trim();
    if (!title || !this.canCreateTasks() || this.adding()) return;
    this.adding.set(true);
    this.tasksService.addTaskToTicket(this.ticketId(), {
      title,
      assignedToUserId: this.newTask.assignedToUserId || undefined,
      priority: this.newTask.priority || undefined,
      dueDate: this.newTask.dueDate || undefined
    }, () => {
      this.newTask = { title: '', assignedToUserId: '', priority: '', dueDate: '' };
    });
    // Re-enable the form whether the call succeeded or not; the toast reports failures.
    setTimeout(() => this.adding.set(false), 300);
  }

  toggleDone(task: Task) {
    if (!this.canWriteTasks()) return;
    this.tasksService.updateStatus(task.id, task.status === 'Completed' ? 'Pending' : 'Completed');
  }

  setStatus(task: Task, status: Task['status']) {
    if (!this.canWriteTasks() || status === task.status) return;
    this.tasksService.updateStatus(task.id, status);
  }

  linkExisting(taskId: string) {
    if (!taskId || !this.canWriteTasks()) return;
    this.tasksService.relink(taskId, this.related.linkTo('TICKET', this.ticketId()));
  }

  async deleteTask(task: Task) {
    if (!this.canDeleteTasks()) return;
    if (await this.confirmDialog.ask({
      title: this.i18n.t('nx.atk.t.deleteAsk'), message: this.i18n.t('nx.atk.t.deleteText', { title: task.title }),
      confirmLabel: this.i18n.t('nx.atk.t.delete'), danger: true,
    })) {
      this.tasksService.deleteTask(task.id);
    }
  }

  // ---- Task modal ----

  openTask(task: Task) {
    this.taskDraft = this.draftFrom(task);
    this.openedTaskId.set(task.id);
  }

  /** Escape, the scrim and the close button all arrive here through the dialog's (closed). */
  async closeTask() {
    const task = this.openedTask();
    if (!task || this.askingDiscard) return;
    if (this.taskDraftDirty(task)) {
      this.askingDiscard = true;
      const discard = await this.confirmDialog.ask({
        title: this.i18n.t('nx.atk.d.discardAsk'), message: this.i18n.t('nx.atk.d.discardText'),
        confirmLabel: this.i18n.t('nx.atk.d.discard'), cancelLabel: this.i18n.t('nx.atk.d.keepEditing'), danger: true,
      });
      this.askingDiscard = false;
      if (!discard) return;
    }
    this.openedTaskId.set(null);
  }

  saveTask(task: Task) {
    const title = this.taskDraft.title.trim();
    if (!title || !this.canWriteTasks() || this.savingTask()) return;
    if (!this.taskDraftDirty(task)) { this.openedTaskId.set(null); return; }
    const d = this.taskDraft;
    this.savingTask.set(true);
    this.tasksService.updateDetails(task.id, {
      title,
      description: d.description.trim() || undefined,
      status: d.status,
      priority: d.priority || undefined,
      assignedToUserId: d.assignedToUserId || undefined,
      dueDate: d.dueDate || undefined
    }, () => this.openedTaskId.set(null));
    // Re-enable Save whether the call succeeded or not; the toast reports failures.
    setTimeout(() => this.savingTask.set(false), 300);
  }

  private taskDraftDirty(task: Task): boolean {
    const a = this.draftFrom(task);
    const b = this.taskDraft;
    return a.title !== b.title.trim() || a.description !== b.description.trim() || a.status !== b.status
      || a.priority !== b.priority || a.assignedToUserId !== b.assignedToUserId || a.dueDate !== b.dueDate;
  }

  private draftFrom(task: Task): TaskDraft {
    return {
      title: task.title,
      description: task.description || '',
      status: task.status,
      priority: task.priority || '',
      assignedToUserId: task.assignedToUserId || '',
      dueDate: task.dueDate || ''
    };
  }

  private emptyTaskDraft(): TaskDraft {
    return { title: '', description: '', status: 'Pending', priority: '', assignedToUserId: '', dueDate: '' };
  }

  // ---- Copy ----

  /** Copies the ticket as Markdown (plain text) and HTML, so it pastes well in Slack, docs and email alike. */
  copyTicket(t: Ticket) {
    const tasks = this.tasks();
    const done = tasks.filter(x => x.status === 'Completed').length;

    const md: string[] = [`# ${t.title}`, ''];
    const html: string[] = [`<h1>${esc(t.title)}</h1>`];
    md.push('## Description', '', t.description?.trim() || '_No description._', '');
    html.push('<h2>Description</h2>', paragraphs(t.description) || '<p><em>No description.</em></p>');

    md.push(`## Tasks (${done}/${tasks.length} done)`, '');
    html.push(`<h2>Tasks (${done}/${tasks.length} done)</h2>`);
    if (tasks.length === 0) {
      md.push('_No tasks._');
      html.push('<p><em>No tasks.</em></p>');
    } else {
      html.push('<ol>');
      tasks.forEach((task, i) => {
        const box = task.status === 'Completed' ? '[x]' : '[ ]';
        md.push(`${i + 1}. ${box} **${task.title}**`);
        const desc = task.description?.trim();
        if (desc) desc.split('\n').forEach(line => md.push(`   ${line}`.trimEnd()));
        md.push('');
        html.push(`<li><p>${task.status === 'Completed' ? '☑' : '☐'} <strong>${esc(task.title)}</strong></p>${paragraphs(desc)}</li>`);
      });
      html.push('</ol>');
    }

    this.writeClipboard(md.join('\n').trimEnd() + '\n', html.join(''), () => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
      this.toast.show(this.i18n.t('nx.atk.d.copiedToast'), { type: 'success' });
    });
  }

  copyTask(task: Task) {
    const desc = task.description?.trim();
    const md = `**${task.title}**` + (desc ? `\n\n${desc}` : '') + '\n';
    const html = `<p><strong>${esc(task.title)}</strong></p>${paragraphs(desc)}`;
    this.writeClipboard(md, html, () => this.toast.show(this.i18n.t('nx.atk.d.taskCopiedToast'), { type: 'success' }));
  }

  private writeClipboard(text: string, html: string, onDone: () => void) {
    // Rich copy where supported; plain text is always included for editors that ignore HTML.
    // Falls back to a copy event where the async Clipboard API is missing or its permission
    // is denied (embedded webviews, locked-down browsers, non-HTTPS origins).
    const fallback = () => copyViaEvent(text, html)
      ? onDone()
      : this.toast.show(this.i18n.t('nx.atk.d.copyFailed'), { type: 'error' });
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const item = new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' })
      });
      navigator.clipboard.write([item]).then(onDone, fallback);
    } else {
      fallback();
    }
  }

  // ---- Display helpers ----

  userName(userId?: string): string {
    if (!userId) return this.i18n.t('leads.unassigned');
    return this.state.users().find(u => u.id === userId)?.displayName || this.i18n.t('nx.atk.unknown');
  }

  partnerRoute(id: string, type: string): string[] {
    return type === 'Lead' ? ['/partners/lead', id] : ['/partners', id, 'customer-card'];
  }

  isOverdue(t: Ticket): boolean {
    return !!t.deadline && t.status !== 'RESOLVED' && t.status !== 'CLOSED' && t.deadline < this.today();
  }

  isTaskOverdue(task: Task): boolean {
    return !!task.dueDate && task.status !== 'Completed' && task.dueDate < this.today();
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  statusLabel(status: TicketStatus): string {
    return this.i18n.t('nx.e.ticketStatus.' + status);
  }

  priorityLabel(priority: TicketPriority): string {
    return this.i18n.t('nx.e.ticketPriority.' + priority);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private askingDiscard = false;
  readonly priorityOptions: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
  readonly taskStatusOptions: Task['status'][] = ['Pending', 'In Progress', 'Completed'];
  readonly taskPriorityOptions: TaskPriority[] = ['Urgent', 'Medium', 'Low'];

  statusColor(status: TicketStatus): string {
    return { OPEN: 'chip-neg', IN_PROGRESS: 'chip-neutral text-conf-mid', RESOLVED: 'chip-pos', CLOSED: 'chip-neutral' }[status];
  }
  priorityColor(priority: TicketPriority): string {
    return { URGENT: 'text-danger', HIGH: 'text-conf-mid', MEDIUM: 'text-conf-high', LOW: 'text-secondary' }[priority] ?? 'text-secondary';
  }
  taskPriorityColor(priority: string): string {
    switch (priority) {
      case 'Urgent': return 'chip-neg';
      case 'Medium': return 'chip-neutral text-conf-mid';
      case 'Low': return 'chip-pos';
      default: return 'chip-neutral';
    }
  }
  taskStatusLabel(status: string): string {
    const key = 'nx.e.taskStatus.' + status.replace(/\W/g, '');
    const label = this.i18n.t(key);
    return label === key ? status : label;
  }
  taskPriorityLabel(priority: string): string { return this.i18n.t('nx.e.taskPriority.' + priority); }
  /** The three built-in types are translated; a type the organization added shows as it was typed. */
  typeLabel(type: string): string {
    const key = 'nx.e.ticketType.' + type.replace(/\W/g, '');
    const label = this.i18n.t(key);
    return label === key ? type : label;
  }
  /** "Creator · date" (the old created-by badge). */
  createdLine(t: Ticket): string {
    const by = t.createdBy ? this.state.users().find(u => u.id === t.createdBy)?.displayName ?? '' : '';
    const on = t.createdAt ? new Date(t.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return [by, on].filter(Boolean).join(' · ');
  }

  // Voice commands of this page (voice/commands/tickets.commands.ts) act through these.
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private allow(ok: boolean): void { if (!ok) throw new VoiceError('nx.atk.voice.notAllowed'); }
  /** The ticket on screen; a command that needs TICKETS_WRITE says so when the user lacks it. */
  private current(write = true): Ticket {
    const t = this.ticket();
    if (!t) throw new VoiceError('nx.atk.voice.noTicket');
    if (write) this.allow(this.canWrite());
    return t;
  }
  private say(text: unknown, internal: boolean): void {
    this.current();
    this.newCommentText = String(text);
    this.isInternalNote = internal;
    this.addComment();
  }
  private voiceActions = this.destroyRef.onDestroy(inject(VoiceRegistry).provide({
    'ticket.status': status => { this.current(); this.patch({ status: String(status) as TicketStatus }); },
    'ticket.priority': priority => { this.current(); this.patch({ priority: String(priority) as TicketPriority }); },
    'ticket.assign': user => { this.current(); this.patch({ assignedToUserId: this.pick(this.state.users(), u => u.displayName, user).id }); },
    'ticket.unassign': () => { this.current(); this.patch({ assignedToUserId: undefined }); },
    'ticket.rename': title => { this.current(); this.draftTitle = String(title); this.saveTitle(); },
    'ticket.deadline': days => {
      this.current();
      const d = new Date();
      d.setDate(d.getDate() + Number(days));
      this.patch({ deadline: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` });
    },
    'ticket.reply': text => this.say(text, false),
    'ticket.note': text => this.say(text, true),
    'ticket.copy': () => this.copyTicket(this.current(false)),
    'ticket.delete': () => { this.allow(this.canDelete()); return this.deleteTicket(this.current(false)); },
    'ticket.back': () => { void this.router.navigate(['/tickets']); },
    'ticket.task.add': title => {
      this.current(false);
      this.allow(this.canCreateTasks());
      this.newTask = { ...this.newTask, title: String(title) };
      this.addTask();
    },
    'ticket.task.open': title => this.openTask(this.pick(this.tasks(), t => t.title, title)),
    'ticket.task.status': (title, status) => {
      this.allow(this.canWriteTasks());
      this.setStatus(this.pick(this.tasks(), t => t.title, title), String(status) as Task['status']);
    },
    'ticket.task.unlink': title => { this.allow(this.canWriteTasks()); this.tasksService.relink(this.pick(this.tasks(), t => t.title, title).id, {}); },
    'ticket.task.delete': title => { this.allow(this.canDeleteTasks()); return this.deleteTask(this.pick(this.tasks(), t => t.title, title)); },
  }));
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Synchronous clipboard write through the legacy copy command; needs no clipboard permission. */
function copyViaEvent(text: string, html: string): boolean {
  let written = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.clipboardData.setData('text/plain', text);
    e.clipboardData.setData('text/html', html);
    e.preventDefault();
    written = true;
  };
  document.addEventListener('copy', onCopy);
  try {
    document.execCommand('copy');
  } finally {
    document.removeEventListener('copy', onCopy);
  }
  return written;
}

/** Blank-line-separated paragraphs, single newlines kept as line breaks. */
function paragraphs(text?: string): string {
  const trimmed = text?.trim();
  if (!trimmed) return '';
  return trimmed.split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
