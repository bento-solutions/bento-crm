import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ApiService } from '../../services/api.service';
import { CrmStateService, Task, Ticket } from '../../services/crm-state.service';
import { shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { UserPickerComponent } from '../../shared/user-picker.component';
import { IconComponent } from '../../kit/icon.component';

const TASK_STATUSES: Task['status'][] = ['Pending', 'In Progress', 'Completed'];

/**
 * A project's work: its tasks (added and assigned from here) and its tickets. Tasks and tickets link to a
 * project from their own pages too; this panel lists every one that belongs to it.
 */
@Component({
  selector: 'app-project-work-panel',
  imports: [FormsModule, RouterLink, TranslatePipe, UserPickerComponent, IconComponent],
  host: { class: 'block' },
  template: `
    <section class="tile-white grid gap-2 px-4 py-4" data-testid="project-tasks">
      <div class="flex items-center justify-between gap-2">
        <h3 class="card-title">{{ 'nx.prj.tasks' | translate }}</h3>
        <span class="num text-[12px] text-secondary">{{ 'nx.prj.doneOf' | translate: { done: doneCount(), total: tasks().length } }}</span>
      </div>
      @for (t of tasks(); track t.id) {
        <div class="tile flex flex-wrap items-center gap-2 px-3 py-2">
          <div class="min-w-0 flex-1">
            <div class="break-words text-[13px] font-medium" [class.line-through]="t.status === 'Completed'">{{ t.title }}</div>
            <div class="text-[12px] text-secondary">
              {{ userName(t.assignedToUserId) || ('nx.sh.userPicker.unassigned' | translate) }}@if (t.dueDate) { · {{ 'nx.prj.dueOn' | translate: { date: date(t.dueDate) } }} }
            </div>
          </div>
          @if (canWrite()) {
            <select class="field h-8 w-auto text-[12px]" [ngModel]="t.status" (ngModelChange)="setStatus(t, $event)" [disabled]="busy()"
                    [attr.aria-label]="'nx.col.status' | translate">
              @for (s of statuses; track s) { <option [value]="s">{{ statusLabel(s) }}</option> }
            </select>
          } @else {
            <span class="chip chip-neutral">{{ statusLabel(t.status) }}</span>
          }
        </div>
      } @empty {
        <p class="text-[13px] text-secondary">{{ 'nx.prj.noTasks' | translate }}</p>
      }

      @if (canWrite()) {
        <fieldset class="m-0 grid gap-2 border-0 p-0 min-[640px]:grid-cols-[1fr_200px_150px_auto] min-[640px]:items-end" [disabled]="busy()">
          <label class="block min-w-0"><span class="field-label">{{ 'nx.prj.newTask' | translate }}</span>
            <input class="field bg-surface" maxlength="255" [(ngModel)]="newTitle" [placeholder]="'nx.prj.taskPlaceholder' | translate"
                   (keyup.enter)="addTask()" data-testid="project-task-title" /></label>
          <div class="min-w-0"><span class="field-label">{{ 'nx.atk.t.f.person' | translate }}</span>
            <app-user-picker [(value)]="newAssignee" /></div>
          <label class="block"><span class="field-label">{{ 'nx.atk.dueDate' | translate }}</span>
            <input type="date" class="field num bg-surface" [(ngModel)]="newDue" /></label>
          <button type="button" class="btn btn-black" [disabled]="busy() || !newTitle.trim()" (click)="addTask()" data-testid="project-task-add">
            <app-icon name="add" [size]="16" />{{ 'nx.prj.assign' | translate }}</button>
        </fieldset>
      }
    </section>

    <section class="tile-white grid gap-2 px-4 py-4" data-testid="project-tickets">
      <h3 class="card-title">{{ 'nx.prj.tickets' | translate }}</h3>
      @for (t of tickets(); track t.id) {
        <a class="flex items-center justify-between gap-2 text-[13px] text-black no-underline hover:underline" [routerLink]="['/tickets', t.id]">
          <span class="min-w-0 truncate font-medium">{{ t.title }}</span>
          <span class="chip chip-neutral shrink-0">{{ t.status }}</span>
        </a>
      } @empty {
        <p class="text-[13px] text-secondary">{{ 'nx.prj.noTickets' | translate }}</p>
      }
    </section>
  `,
})
export class ProjectWorkPanelComponent {
  private api = inject(ApiService);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  missionId = input.required<string>();

  readonly statuses = TASK_STATUSES;
  tasks = signal<Task[]>([]);
  tickets = signal<Ticket[]>([]);
  busy = signal(false);
  doneCount = computed(() => this.tasks().filter(t => t.status === 'Completed').length);

  newTitle = '';
  newAssignee = '';
  newDue = '';

  constructor() {
    effect(() => {
      const id = this.missionId();
      untracked(() => this.load(id));
    });
  }

  canWrite(): boolean { return this.state.hasAuthority('TASKS_WRITE'); }

  private load(id: string): void {
    this.api.getProjectTasks(id).subscribe({ next: t => this.tasks.set(this.sorted(t)), error: e => this.fail(e) });
    this.api.getProjectTickets(id).subscribe({ next: t => this.tickets.set(t ?? []), error: () => this.tickets.set([]) });
  }

  /** Open tasks first, by due date; done ones last. */
  private sorted(list: Task[]): Task[] {
    const due = (t: Task) => t.dueDate ? t.dueDate.slice(0, 10) : '9999-12-31';
    return [...(list ?? [])].sort((a, b) => Number(a.status === 'Completed') - Number(b.status === 'Completed') || due(a).localeCompare(due(b)));
  }

  addTask(): void {
    const title = this.newTitle.trim();
    if (!title || this.busy()) return;
    this.busy.set(true);
    this.api.createTask({
      title, status: 'Pending', priority: 'Medium', missionId: this.missionId(),
      assignedByUserId: this.state.currentUserId(),
      assignedToUserId: this.newAssignee || undefined,
      dueDate: this.newDue || undefined,
    }).subscribe({
      next: t => {
        this.busy.set(false);
        this.newTitle = '';
        this.newAssignee = '';
        this.newDue = '';
        this.tasks.update(l => this.sorted([...l, t]));
        this.toast.show(this.i18n.t('nx.prj.taskAdded'), { type: 'success' });
      },
      error: e => this.fail(e),
    });
  }

  setStatus(t: Task, status: Task['status']): void {
    if (status === t.status) return;
    this.busy.set(true);
    this.api.updateTask(t.id, { ...t, status }).subscribe({
      next: saved => { this.busy.set(false); this.tasks.update(l => this.sorted(l.map(x => x.id === t.id ? saved : x))); },
      error: e => this.fail(e),
    });
  }

  userName(id?: string | null): string { return id ? this.state.users().find(u => u.id === id)?.displayName ?? '' : ''; }
  statusLabel(s: Task['status']): string {
    return this.i18n.t(s === 'Completed' ? 'nx.prj.st.done' : s === 'In Progress' ? 'nx.prj.st.inProgress' : 'nx.prj.st.todo');
  }
  date(iso: string): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }
}
