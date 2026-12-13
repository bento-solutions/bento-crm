import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ContactOption, DriveApi } from '../../services/domains/drive.service';
import {
  DELIVERABLE_STATUSES, Deliverable, DeliverableRequest, DeliverableStatus, DisbursementQuery, MISSION_STATUSES,
  MissionApi, MissionDetail, MissionStatus, MissionSummary,
} from '../../services/domains/mission.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { progressPercent, vatPercent } from '../../shared/practice.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { DrawerComponent } from '../../kit/drawer.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { MissionSummaryPanelComponent } from './mission-summary-panel.component';
import { ProjectWorkPanelComponent } from './project-work-panel.component';
import { ProjectPickerComponent } from '../../shared/project-picker.component';

interface MissionForm {
  id?: string;
  partnerId: string | null;
  name: string;
  description: string;
  status: MissionStatus;
  startDate: string;
  dueDate: string;
  feeAmount: number | null;
  assignedUserId: string | null;
  dealId: string | null;
}

interface DeliverableEdit {
  id: string;
  title: string;
  dueDate: string;
}

/**
 * Missions → Missions: each client's missions with their progress, fee and unbilled costs. A
 * mission opens in a side panel with its description, deliverables (and their files) and costs.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-mission-list',
  imports: [FormsModule, RouterLink, TranslatePipe, EmptyStateComponent, MissionSummaryPanelComponent, ProjectWorkPanelComponent, DialogComponent, DrawerComponent, IconComponent, ToggleComponent],
  host: { class: 'block' },
  template: `
    <section class="card px-3 py-4">
      <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
        <label class="block min-w-0"><span class="field-label">{{ 'missions.client' | translate }}</span>
          <select class="field w-auto min-w-[200px]" [ngModel]="partnerId()" (ngModelChange)="partnerId.set($event); load()">
            <option value="">{{ 'missions.allClients' | translate }}</option>
            @for (c of clients(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select></label>
        <label class="block min-w-0"><span class="field-label">{{ 'missions.status' | translate }}</span>
          <select class="field w-auto min-w-[160px]" [ngModel]="status()" (ngModelChange)="status.set($event); load()">
            <option value="">{{ 'missions.allStatuses' | translate }}</option>
            @for (s of statuses; track s) { <option [value]="s">{{ ('missions.statusName.' + s) | translate }}</option> }
          </select></label>
      </div>

      <div class="hscroll">
        <table class="ptable min-w-[900px]">
          <thead><tr>
            <th>{{ 'missions.name' | translate }}</th>
            <th>{{ 'missions.client' | translate }}</th>
            <th>{{ 'missions.status' | translate }}</th>
            <th>{{ 'missions.dates' | translate }}</th>
            <th>{{ 'missions.progress' | translate }}</th>
            <th class="text-end">{{ 'missions.fee' | translate }}</th>
            <th class="text-end">{{ 'missions.unbilled' | translate }}</th>
          </tr></thead>
          <tbody>
            @for (m of missions(); track m.id) {
              <tr>
                <td class="max-w-[280px]">
                  <button type="button" class="block w-full min-w-0 truncate border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="open(m)">{{ m.name }}</button>
                  @if (m.overdue) {
                    <div class="flex items-center gap-1 text-[12px] text-danger"><app-icon name="schedule" [size]="14" />{{ 'missions.overdue' | translate }}</div>
                  }
                </td>
                <td class="max-w-[200px] truncate">{{ m.partnerName || '—' }}</td>
                <td><span class="chip" [class]="statusBadge(m.status)">{{ ('missions.statusName.' + m.status) | translate }}</span></td>
                <td class="t-muted num whitespace-nowrap">{{ date(m.startDate) }} <span aria-hidden="true">→</span> <span [class.text-danger]="m.overdue">{{ date(m.dueDate) }}</span></td>
                <td class="min-w-[120px]">
                  <div class="h-1.5 overflow-hidden rounded-full bg-tile" aria-hidden="true">
                    <span class="block h-full rounded-full" [class]="m.deliverables > 0 && m.delivered === m.deliverables ? 'bg-conf-high' : 'bg-black'" [style.width.%]="progress(m)"></span>
                  </div>
                  <div class="num mt-1 text-[12px] text-secondary">{{ 'missions.deliveredOf' | translate: { done: m.delivered, total: m.deliverables } }}</div>
                </td>
                <td class="t-num whitespace-nowrap">{{ m.feeAmount !== null && m.feeAmount !== undefined ? money(m.feeAmount) : '—' }}</td>
                <td class="t-num whitespace-nowrap" [class.text-conf-mid]="(m.unbilledDisbursements ?? 0) > 0">{{ money(m.unbilledDisbursements) }}</td>
              </tr>
            } @empty {
              <tr><td colspan="7">
                <app-empty-state icon="work" [title]="'missions.emptyTitle' | translate" [text]="'missions.emptyText' | translate" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <input #fileInput type="file" class="hidden" (change)="onFile($event)" [attr.aria-label]="'missions.attachFile' | translate" />

    <!-- Detail -->
    @if (selected(); as d) {
      <app-drawer [open]="!form()" [title]="d.mission.name" [closeLabel]="'bank.close' | translate" (closed)="close()">
        <ng-container head>
          <h2 class="card-title break-words">{{ d.mission.name }}</h2>
          <p class="card-desc truncate">{{ d.mission.partnerName || '—' }}</p>
        </ng-container>

        <div class="grid gap-2">
          <section class="tile-white grid gap-3 px-4 py-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="chip" [class]="statusBadge(d.mission.status)">{{ ('missions.statusName.' + d.mission.status) | translate }}</span>
              @if (d.mission.overdue) { <span class="chip chip-neg">{{ 'missions.overdue' | translate }}</span> }
              @if (canWrite()) {
                <button type="button" class="btn btn-white btn-sm ms-auto" (click)="openForm(d)"><app-icon name="edit" [size]="16" />{{ 'bank.edit' | translate }}</button>
              }
            </div>
            <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <dt class="text-secondary">{{ 'missions.startDate' | translate }}</dt><dd class="num m-0">{{ date(d.mission.startDate) }}</dd>
              <dt class="text-secondary">{{ 'missions.dueDate' | translate }}</dt><dd class="num m-0" [class.text-danger]="d.mission.overdue">{{ date(d.mission.dueDate) }}</dd>
              <dt class="text-secondary">{{ 'missions.fee' | translate }}</dt><dd class="num m-0">{{ d.mission.feeAmount !== null && d.mission.feeAmount !== undefined ? money(d.mission.feeAmount) : '—' }}</dd>
              <dt class="text-secondary">{{ 'missions.assignedTo' | translate }}</dt><dd class="m-0">{{ d.mission.assignedUserName || '—' }}</dd>
              <dt class="text-secondary">{{ 'missions.deal' | translate }}</dt>
              <dd class="m-0">
                @if (d.mission.dealId) {
                  <a class="inline-flex items-center gap-1 font-medium text-black underline" [routerLink]="['/sales/deals', d.mission.dealId]"><app-icon name="handshake" [size]="14" />{{ 'missions.openDeal' | translate }}</a>
                } @else { — }
              </dd>
            </dl>
            @if (d.description) {
              <p class="whitespace-pre-line break-words text-[13px] text-secondary">{{ d.description }}</p>
            }
          </section>

          <app-mission-summary-panel [missionId]="d.mission.id" />

          <app-project-work-panel [missionId]="d.mission.id" />

          <!-- Deliverables -->
          <section class="tile-white grid gap-2 px-4 py-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title">{{ 'missions.deliverables' | translate }}</h3>
              <span class="num text-[12px] text-secondary">{{ 'missions.deliveredOf' | translate: { done: d.mission.delivered, total: d.mission.deliverables } }}</span>
            </div>
            @for (x of d.deliverables ?? []; track x.id) {
              <div class="tile grid gap-2 px-3 py-3">
                @if (editing()?.id === x.id) {
                  @if (editing(); as e) {
                    <fieldset class="m-0 grid gap-2 border-0 p-0" [disabled]="busy()">
                      <label class="block"><span class="field-label">{{ 'missions.deliverableTitle' | translate }}</span>
                        <input class="field" maxlength="160" [(ngModel)]="e.title" /></label>
                      <label class="block"><span class="field-label">{{ 'missions.dueDate' | translate }}</span>
                        <input type="date" class="field num" [(ngModel)]="e.dueDate" /></label>
                      <div class="flex justify-end gap-1">
                        <button type="button" class="btn btn-white btn-sm" (click)="editing.set(null)">{{ 'bank.cancel' | translate }}</button>
                        <button type="button" class="btn btn-black btn-sm" [disabled]="busy() || !e.title.trim()" (click)="saveEdit(x, e)">{{ 'bank.save' | translate }}</button>
                      </div>
                    </fieldset>
                  }
                } @else {
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="break-words text-[13px] font-medium">{{ x.title }}</div>
                      <div class="text-[12px] text-secondary">
                        @if (x.status === 'DELIVERED' && x.deliveredAt) { {{ 'missions.deliveredOn' | translate: { date: date(x.deliveredAt) } }} }
                        @else if (x.dueDate) { {{ 'missions.dueOn' | translate: { date: date(x.dueDate) } }} }
                        @else { {{ 'missions.noDueDate' | translate }} }
                      </div>
                    </div>
                    <span class="chip shrink-0" [class]="deliverableBadge(x.status)">{{ ('missions.deliverableStatus.' + x.status) | translate }}</span>
                  </div>

                  @if (x.fileId) {
                    <div class="flex min-w-0 items-center gap-1">
                      <app-icon name="attach_file" [size]="16" class="shrink-0 text-secondary" />
                      <button type="button" class="min-w-0 truncate border-0 bg-transparent p-0 text-start text-[13px] font-medium underline" (click)="download(x)">{{ x.fileName || ('missions.file' | translate) }}</button>
                      @if (canWrite()) {
                        <button type="button" class="btn btn-white btn-icon btn-sm w-8 shrink-0" [disabled]="busy()" (click)="patch(x, { removeFile: true }, 'missions.fileRemoved')"
                                [attr.aria-label]="'missions.removeFile' | translate" [title]="'missions.removeFile' | translate"><app-icon name="close" [size]="16" /></button>
                      }
                    </div>
                  }

                  @if (canWrite()) {
                    <div class="flex flex-wrap items-center gap-2">
                      <select class="field h-8 w-auto text-[12px]" [ngModel]="x.status" (ngModelChange)="setDeliverableStatus(x, $event)" [disabled]="busy()"
                              [attr.aria-label]="'missions.status' | translate">
                        @for (s of deliverableStatuses; track s) { <option [value]="s">{{ ('missions.deliverableStatus.' + s) | translate }}</option> }
                      </select>
                      @if (x.status !== 'DELIVERED') {
                        <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="setDeliverableStatus(x, 'DELIVERED')"><app-icon name="done_all" [size]="16" />{{ 'missions.markDelivered' | translate }}</button>
                      }
                      <span class="inline-flex items-center gap-2">
                        <app-toggle [checked]="x.visibleToClient" (checkedChange)="patch(x, { visibleToClient: $event }, 'missions.deliverableSaved')" [disabled]="busy()" [label]="'missions.visibleToClient' | translate" />
                        <span class="text-[12px] text-secondary" aria-hidden="true">{{ 'missions.visibleToClient' | translate }}</span>
                      </span>
                    </div>
                    <div class="flex flex-wrap justify-end gap-1">
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="pickFile(x)"><app-icon name="upload_file" [size]="16" />{{ (x.fileId ? 'missions.replaceFile' : 'missions.attachFile') | translate }}</button>
                      <button type="button" class="btn btn-ghost btn-sm" (click)="startEdit(x)">{{ 'bank.edit' | translate }}</button>
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="removeDeliverable(x)">{{ 'bank.delete' | translate }}</button>
                    </div>
                  } @else if (!x.visibleToClient) {
                    <div class="flex items-center gap-1 text-[12px] text-secondary"><app-icon name="visibility_off" [size]="14" />{{ 'missions.internalOnly' | translate }}</div>
                  }
                }
              </div>
            } @empty {
              <p class="text-[13px] text-secondary">{{ 'missions.noDeliverables' | translate }}</p>
            }

            @if (canWrite()) {
              <fieldset class="m-0 flex flex-wrap items-end gap-2 border-0 p-0" [disabled]="busy()">
                <label class="block min-w-[160px] flex-1"><span class="field-label">{{ 'missions.newDeliverable' | translate }}</span>
                  <input class="field bg-surface" maxlength="160" [(ngModel)]="newTitle" [placeholder]="'missions.deliverablePlaceholder' | translate" (keyup.enter)="addDeliverable(d)" /></label>
                <label class="block"><span class="field-label">{{ 'missions.dueDate' | translate }}</span>
                  <input type="date" class="field num bg-surface" [(ngModel)]="newDue" /></label>
                <button type="button" class="btn btn-black" [disabled]="busy() || !newTitle.trim()" (click)="addDeliverable(d)"><app-icon name="add" [size]="16" />{{ 'missions.add' | translate }}</button>
              </fieldset>
            }
          </section>

          <!-- Costs -->
          <section class="tile-white grid gap-2 px-4 py-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="card-title">{{ 'missions.costs' | translate }}</h3>
              <button type="button" class="btn btn-white btn-sm" (click)="openCosts.emit({ partnerId: d.mission.partnerId, missionId: d.mission.id })">{{ 'missions.manageCosts' | translate }}</button>
            </div>
            @for (c of d.disbursements ?? []; track c.id) {
              <div class="flex items-start justify-between gap-2 text-[13px]">
                <div class="min-w-0">
                  <div class="break-words">{{ c.description }}</div>
                  <div class="text-[12px] text-secondary">{{ date(c.spentOn) }}@if (c.vatRate) { · {{ 'missions.vatN' | translate: { n: vat(c.vatRate) } }} }@if (!c.rebillable) { · {{ 'missions.notRebillable' | translate }} }</div>
                </div>
                <div class="shrink-0 text-end">
                  <div class="num font-semibold">{{ money(c.amount) }}</div>
                  @if (c.invoiceNumber) { <span class="chip chip-pos">{{ c.invoiceNumber }}</span> }
                  @else if (c.rebillable) { <span class="chip chip-neutral text-conf-mid">{{ 'missions.toBill' | translate }}</span> }
                </div>
              </div>
            } @empty {
              <p class="text-[13px] text-secondary">{{ 'missions.noCosts' | translate }}</p>
            }
          </section>

          @if (canWrite()) {
            <div>
              <button type="button" class="btn btn-white btn-sm text-danger" [disabled]="busy()" (click)="removeMission(d)"><app-icon name="delete" [size]="16" />{{ 'missions.delete' | translate }}</button>
            </div>
          }
        </div>
      </app-drawer>
    }

    <!-- Create / edit -->
    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'missions.editTitle' : 'missions.new') | translate" [width]="640" [closeLabel]="'bank.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'missions.client' | translate }}</span>
            <select class="field" [(ngModel)]="f.partnerId">
              <option [ngValue]="null">{{ 'missions.pickClient' | translate }}</option>
              @for (c of clients(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'missions.name' | translate }}</span>
            <input class="field" maxlength="160" [(ngModel)]="f.name" [placeholder]="'missions.namePlaceholder' | translate" /></label>
          <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'missions.description' | translate }}</span>
            <textarea class="field h-auto py-2.5" rows="3" maxlength="2000" [(ngModel)]="f.description"></textarea></label>
          <label class="block"><span class="field-label">{{ 'missions.status' | translate }}</span>
            <select class="field" [(ngModel)]="f.status">
              @for (s of statuses; track s) { <option [ngValue]="s">{{ ('missions.statusName.' + s) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'missions.assignedTo' | translate }}</span>
            <select class="field" [(ngModel)]="f.assignedUserId">
              <option [ngValue]="null">—</option>
              @for (u of users(); track u.id) { <option [ngValue]="u.id">{{ u.displayName }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'missions.startDate' | translate }}</span>
            <input type="date" class="field num" [(ngModel)]="f.startDate" /></label>
          <label class="block"><span class="field-label">{{ 'missions.dueDate' | translate }}</span>
            <input type="date" class="field num" [(ngModel)]="f.dueDate" [min]="f.startDate" /></label>
          <label class="block"><span class="field-label">{{ 'missions.feeHt' | translate }}</span>
            <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.feeAmount" /></label>
        </fieldset>
        @if (f.startDate && f.dueDate && f.dueDate < f.startDate) {
          <p class="field-error mt-2">{{ 'missions.dueBeforeStart' | translate }}</p>
        }
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.partnerId || !f.name.trim() || (!!f.startDate && !!f.dueDate && f.dueDate < f.startDate)" (click)="save(f)">{{ 'bank.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class MissionListComponent implements OnInit {
  private api = inject(MissionApi);
  private drive = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  /** Asks the page to show the Costs tab for this mission. */
  openCosts = output<DisbursementQuery>();
  /** A mission to open on arrival (?mission= from a deal page). */
  openMissionId = input<string | null>(null);

  private fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly statuses = MISSION_STATUSES;
  readonly deliverableStatuses = DELIVERABLE_STATUSES;

  missions = signal<MissionSummary[]>([]);
  clients = signal<ContactOption[]>([]);
  partnerId = signal('');
  status = signal<MissionStatus | ''>('');
  busy = signal(false);
  form = signal<MissionForm | null>(null);
  selected = signal<MissionDetail | null>(null);
  editing = signal<DeliverableEdit | null>(null);
  users = computed(() => [...this.state.users()].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? '')));

  newTitle = '';
  newDue = '';
  private fileTarget: Deliverable | null = null;

  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }

  constructor() {
    effect(() => {
      const id = this.openMissionId();
      if (id) untracked(() => this.api.detail(id).subscribe({ next: d => this.select(d), error: e => this.fail(e) }));
    });
  }

  ngOnInit(): void {
    this.drive.contacts('CUSTOMER').subscribe({ next: c => { this.clients.set(c); this.clientsLoaded = true; }, error: () => { this.clientsLoaded = true; /* the filter stays empty */ } });
    this.load();
  }

  load(): void {
    this.api.list(this.partnerId() || null, this.status() || null).subscribe({
      next: m => { this.missions.set(m ?? []); this.loaded.set(true); },
      error: e => { this.loaded.set(true); this.fail(e); },
    });
  }

  // Mission form
  openForm(d?: MissionDetail): void {
    const m = d?.mission;
    this.form.set(m ? {
      id: m.id, partnerId: m.partnerId, name: m.name, description: d?.description ?? '', status: m.status,
      startDate: m.startDate ?? '', dueDate: m.dueDate ?? '', feeAmount: m.feeAmount ?? null, assignedUserId: m.assignedUserId ?? null,
      dealId: m.dealId ?? null,
    } : {
      partnerId: this.partnerId() || null, name: '', description: '', status: 'PLANNED',
      startDate: '', dueDate: '', feeAmount: null, assignedUserId: null, dealId: null,
    });
  }

  save(f: MissionForm): void {
    this.busy.set(true);
    this.api.save({
      partnerId: f.partnerId, name: f.name.trim(), description: f.description, status: f.status,
      startDate: f.startDate || null, dueDate: f.dueDate || null,
      feeAmount: f.feeAmount !== null && String(f.feeAmount) !== '' ? Number(f.feeAmount) : null,
      assignedUserId: f.assignedUserId,
      dealId: f.dealId,
    }, f.id).subscribe({
      next: d => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('missions.saved'), { type: 'success' });
        ProjectPickerComponent.refresh();
        this.select(d);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async removeMission(d: MissionDetail): Promise<void> {
    if (!(await this.confirm.ask({
      title: this.i18n.t('missions.confirmDelete', { name: d.mission.name }),
      message: this.i18n.t('missions.confirmDeleteText'),
      danger: true,
    }))) return;
    this.busy.set(true);
    this.api.remove(d.mission.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('missions.deleted'), { type: 'success' });
        this.close();
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  // Panel
  open(m: MissionSummary): void {
    this.api.detail(m.id).subscribe({ next: d => this.select(d), error: e => this.fail(e) });
  }

  close(): void {
    this.selected.set(null);
    this.editing.set(null);
  }

  private select(d: MissionDetail): void {
    if (this.selected()?.mission.id !== d.mission.id) {
      this.newTitle = '';
      this.newDue = '';
      this.editing.set(null);
    }
    this.selected.set(d);
  }

  /** Reloads the open mission (its counters change with every deliverable) and the list. */
  private refresh(messageKey?: string): void {
    this.busy.set(false);
    if (messageKey) this.toast.show(this.i18n.t(messageKey), { type: 'success' });
    const id = this.selected()?.mission.id;
    if (id) this.api.detail(id).subscribe({ next: d => this.select(d), error: e => this.fail(e) });
    this.load();
  }

  // Deliverables
  addDeliverable(d: MissionDetail): void {
    const title = this.newTitle.trim();
    if (!title || this.busy()) return;
    this.busy.set(true);
    this.api.addDeliverable(d.mission.id, { title, dueDate: this.newDue || null, visibleToClient: true }).subscribe({
      next: () => {
        this.newTitle = '';
        this.newDue = '';
        this.refresh('missions.deliverableAdded');
      },
      error: e => this.fail(e),
    });
  }

  startEdit(x: Deliverable): void {
    this.editing.set({ id: x.id, title: x.title, dueDate: x.dueDate ?? '' });
  }

  saveEdit(x: Deliverable, e: DeliverableEdit): void {
    this.patch(x, { title: e.title.trim(), dueDate: e.dueDate || null }, 'missions.deliverableSaved', () => this.editing.set(null));
  }

  setDeliverableStatus(x: Deliverable, status: DeliverableStatus): void {
    if (status === x.status) return;
    this.patch(x, { status }, status === 'DELIVERED' ? 'missions.markedDelivered' : 'missions.deliverableSaved');
  }

  patch(x: Deliverable, body: DeliverableRequest, messageKey: string, after?: () => void): void {
    this.busy.set(true);
    this.api.updateDeliverable(x.id, body).subscribe({
      next: () => { after?.(); this.refresh(messageKey); },
      error: e => this.fail(e),
    });
  }

  async removeDeliverable(x: Deliverable): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('missions.confirmDeleteDeliverable', { title: x.title }), danger: true }))) return;
    this.busy.set(true);
    this.api.deleteDeliverable(x.id).subscribe({
      next: () => this.refresh('missions.deliverableDeleted'),
      error: e => this.fail(e),
    });
  }

  // Files: uploaded to the drive, then linked to the deliverable.
  pickFile(x: Deliverable): void {
    this.fileTarget = x;
    const input = this.fileInput()?.nativeElement;
    if (!input) return;
    input.value = '';
    input.click();
  }

  onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    const target = this.fileTarget;
    if (!file || !target) return;
    this.busy.set(true);
    this.drive.upload(file).subscribe({
      next: f => this.patch(target, { fileId: f.id }, 'missions.fileAttached'),
      error: e => this.fail(e),
    });
  }

  download(x: Deliverable): void {
    if (!x.fileId) return;
    this.drive.content(x.fileId, true).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = x.fileName || 'file';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: e => this.fail(e),
    });
  }

  // Display
  /** The status chip's tone (same cases as bento-crm's badge). */
  statusBadge(s: MissionStatus): string {
    switch (s) {
      case 'IN_PROGRESS': return 'chip-axis';
      case 'DONE': return 'chip-pos';
      case 'CANCELLED': return 'chip-neutral';
      default: return 'chip-neutral text-conf-mid';
    }
  }

  deliverableBadge(s: DeliverableStatus): string {
    return s === 'DELIVERED' ? 'chip-pos' : s === 'IN_PROGRESS' ? 'chip-axis' : 'chip-neutral';
  }

  progress(m: MissionSummary): number { return progressPercent(m.delivered, m.deliverables); }
  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  vat(rate: number | null | undefined): number { return vatPercent(rate); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The list has arrived at least once (the page's hero waits for it). */
  loaded = signal(false);
  private clientsLoaded = false;

  private async ready(): Promise<void> {
    for (let waited = 0; !(this.loaded() && this.clientsLoaded) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private need(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  private pick<T>(list: T[], nameOf: (x: T) => string | null | undefined, spoken: unknown): T | undefined {
    const wanted = normalize(String(spoken ?? ''));
    if (!wanted) return undefined;
    return list.find(x => normalize(nameOf(x) ?? '') === wanted) ?? list.find(x => normalize(nameOf(x) ?? '').includes(wanted));
  }
  /** The mission that was said, or the open one when none was; looked up beyond the filters on screen. */
  private async spoken(name: unknown): Promise<MissionDetail> {
    if (!name) {
      const open = this.selected();
      if (!open) throw new VoiceError('nx.aum.voice.noMission');
      return open;
    }
    await this.ready();
    let hit = this.pick(this.missions(), m => m.name, name);
    if (!hit && (this.partnerId() || this.status())) hit = this.pick((await firstValueFrom(this.api.list())) ?? [], m => m.name, name);
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(name) });
    if (this.selected()?.mission.id === hit.id) return this.selected()!;
    return firstValueFrom(this.api.detail(hit.id));
  }
  /** A deliverable of the open mission, by its title. */
  private deliverable(title: unknown): Deliverable {
    const d = this.selected();
    if (!d) throw new VoiceError('nx.aum.voice.noMission');
    const x = this.pick(d.deliverables ?? [], v => v.title, title);
    if (!x) throw new VoiceError('nx.voice.notFound', { name: String(title ?? '') });
    return x;
  }

  // Voice commands of this tab (voice/commands/missions.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'missions.open': async name => this.select(await this.spoken(name)),
    'missions.close': () => this.close(),
    /** "New mission called X": the form with the name filled in; the user picks the client and saves. */
    'missions.new': name => {
      this.need();
      this.openForm();
      if (name) this.form.update(f => (f ? { ...f, name: String(name) } : f));
    },
    'missions.edit': async name => {
      this.need();
      const d = await this.spoken(name);
      this.select(d);
      this.openForm(d);
    },
    'missions.delete': async name => {
      this.need();
      const d = await this.spoken(name);
      this.select(d);
      await this.removeMission(d);
    },
    /** "Mark the mission X as done": the mission saved as its form would, with only the status changed. */
    'missions.status': async (name, status) => {
      this.need();
      const d = await this.spoken(name);
      this.select(d);
      this.openForm(d);
      const f = this.form();
      this.form.set(null);
      if (f && f.status !== status) this.save({ ...f, status: status as MissionStatus });
    },
    'missions.filter.status': status => { this.status.set((status ?? '') as MissionStatus | ''); this.load(); },
    'missions.filter.client': async name => {
      await this.ready();
      const c = this.pick(this.clients(), x => x.name, name);
      if (!c) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      this.partnerId.set(c.id);
      this.load();
    },
    'missions.filter.clear': () => { this.partnerId.set(''); this.status.set(''); this.load(); },
    /** "Manage the costs of the mission X": the Costs tab filtered to it. */
    'missions.costs': async name => {
      const d = await this.spoken(name);
      this.openCosts.emit({ partnerId: d.mission.partnerId, missionId: d.mission.id });
    },
    'missions.deliverable.add': title => {
      this.need();
      const d = this.selected();
      if (!d) throw new VoiceError('nx.aum.voice.noMission');
      this.newTitle = String(title ?? '');
      this.addDeliverable(d);
    },
    'missions.deliverable.status': (title, status) => { this.need(); this.setDeliverableStatus(this.deliverable(title), status as DeliverableStatus); },
    'missions.deliverable.edit': title => { this.need(); this.startEdit(this.deliverable(title)); },
    'missions.deliverable.delete': async title => { this.need(); await this.removeDeliverable(this.deliverable(title)); },
    'missions.deliverable.visible': (title, on) => {
      this.need();
      const x = this.deliverable(title);
      if (x.visibleToClient !== (on !== false)) this.patch(x, { visibleToClient: on !== false }, 'missions.deliverableSaved');
    },
    'missions.deliverable.removeFile': title => {
      this.need();
      const x = this.deliverable(title);
      if (!x.fileId) throw new VoiceError('nx.aum.voice.noFile', { name: x.title });
      this.patch(x, { removeFile: true }, 'missions.fileRemoved');
    },
    'missions.deliverable.download': title => {
      const x = this.deliverable(title);
      if (!x.fileId) throw new VoiceError('nx.aum.voice.noFile', { name: x.title });
      this.download(x);
    },
  }));
}
