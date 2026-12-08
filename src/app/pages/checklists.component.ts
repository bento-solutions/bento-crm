import { Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { ContactOption, DriveApi } from '../services/domains/drive.service';
import {
  CHECKLIST_STATUSES, ChecklistApi, ChecklistDetail, ChecklistStatus, ChecklistSummary, ChecklistTemplate,
  REMINDER_CHANNELS, ReminderChannel,
} from '../services/domains/checklist.service';
import { shortDate } from '../shared/bank.util';
import { checklistProgress } from '../portal/portal.util';
import { errorDetail } from './bank/bank-labels';
import { ChecklistDetailComponent } from './checklists/checklist-detail.component';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyComponent } from '../kit/pending.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** The create / edit form of a checklist. Items and template only matter when creating. */
export interface ChecklistForm {
  id?: string;
  partnerId: string | null;
  title: string;
  period: string;
  dueDate: string;
  remindChannel: ReminderChannel;
  remindEveryDays: number;
  note: string;
  template: string;
  items: { label: string }[];
}

/**
 * Documents à fournir: the documents asked from each client (bank statements, purchase invoices,
 * payslips…), what was received, checked or refused, and the automatic reminders.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-checklists',
  host: { '(document:keydown.escape)': 'escapeKey()' },
  imports: [FormsModule, TranslatePipe, PageComponent, DialogComponent, IconComponent, EmptyComponent, ChecklistDetailComponent],
  template: `
    <app-page [label]="'checklists.title' | translate" [figure]="'' + lists().length" [trailing]="heroTrailing()"
      [action]="canWrite() ? ('checklists.new' | translate) : ''" (act)="openForm()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'checklists.subtitle' | translate }}</p>

      <section class="card px-3 pb-4 pt-4">
        <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[640px]:flex min-[640px]:flex-wrap min-[640px]:items-end">
          <label class="min-w-0 min-[640px]:w-[240px]"><span class="field-label">{{ 'checklists.client' | translate }}</span>
            <select class="field" [ngModel]="partnerId()" (ngModelChange)="setFilter($event, status())">
              <option value="">{{ 'checklists.allClients' | translate }}</option>
              @for (c of clients(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select></label>
          <label class="min-w-0 min-[640px]:w-[200px]"><span class="field-label">{{ 'checklists.statusLabel' | translate }}</span>
            <select class="field" [ngModel]="status()" (ngModelChange)="setFilter(partnerId(), $event)">
              <option value="">{{ 'checklists.allStatuses' | translate }}</option>
              @for (s of statuses; track s) { <option [value]="s">{{ ('checklists.status.' + s) | translate }}</option> }
            </select></label>
        </div>

        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'checklists.name' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'checklists.client' | translate }}</th>
              <th class="hidden min-[640px]:table-cell">{{ 'checklists.progress' | translate }}</th>
              <th>{{ 'checklists.statusLabel' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'checklists.dueDate' | translate }}</th>
              <th class="hidden min-[1024px]:table-cell">{{ 'checklists.lastReminder' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (c of lists(); track c.id) {
                <tr [class]="selected()?.request?.id === c.id ? 'bg-white' : ''">
                  <td class="max-w-48 min-[640px]:max-w-72">
                    <button type="button" class="block w-full min-w-0 truncate border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="open(c.id)">{{ c.title }}</button>
                    <div class="truncate text-[12px] text-secondary">@if (c.period) { {{ c.period }} }<span class="min-[768px]:hidden">@if (c.period) { · }{{ c.partnerName || '—' }}</span></div>
                    <div class="num text-[12px] text-secondary min-[640px]:hidden">{{ 'checklists.acceptedOf' | translate: { done: c.accepted, total: c.items } }}</div>
                  </td>
                  <td class="hidden max-w-48 truncate min-[768px]:table-cell">{{ c.partnerName || '—' }}</td>
                  <td class="hidden min-w-36 min-[640px]:table-cell">
                    <div class="h-1.5 overflow-hidden rounded-full bg-tile">
                      <span class="block h-full rounded-full" [class]="c.items > 0 && c.accepted === c.items ? 'bg-primary' : 'bg-black'" [style.width.%]="progress(c)"></span>
                    </div>
                    <div class="num mt-1 text-[12px] text-secondary">{{ 'checklists.acceptedOf' | translate: { done: c.accepted, total: c.items } }}</div>
                    <div class="num mt-0.5 flex flex-wrap gap-x-2 text-[12px]">
                      @if (c.missing > 0) { <span class="text-conf-mid">{{ 'checklists.missingN' | translate: { n: c.missing } }}</span> }
                      @if (c.toCheck > 0) { <span class="font-medium">{{ 'checklists.toCheckN' | translate: { n: c.toCheck } }}</span> }
                    </div>
                  </td>
                  <td>
                    <span class="chip" [class]="statusTone(c.status)">{{ ('checklists.status.' + c.status) | translate }}</span>
                    @if (c.overdue) { <div class="mt-1 flex items-center gap-1 text-[12px] text-danger"><app-icon name="schedule" [size]="14" />{{ 'checklists.overdue' | translate }}</div> }
                    @if (c.toCheck > 0) { <div class="num mt-1 text-[12px] font-medium min-[640px]:hidden">{{ 'checklists.toCheckN' | translate: { n: c.toCheck } }}</div> }
                  </td>
                  <td class="num hidden whitespace-nowrap min-[1024px]:table-cell" [class]="c.overdue ? 'text-danger' : 't-muted'">{{ date(c.dueDate) }}</td>
                  <td class="t-muted hidden whitespace-nowrap min-[1024px]:table-cell">
                    <span class="num">{{ c.lastReminderAt ? date(c.lastReminderAt) : '—' }}</span>
                    @if (c.reminderCount > 0) { <div class="num text-[12px] text-faint">{{ 'checklists.reminderCount' | translate: { n: c.reminderCount } }}</div> }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6"><app-empty icon="checklist" [title]="'checklists.emptyTitle' | translate" [text]="'checklists.emptyText' | translate" /></td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </app-page>

    @if (selected(); as d) {
      <app-checklist-detail [detail]="d" (changed)="onChanged($event)" (removed)="onRemoved()" (closed)="close()" (edit)="openForm($event)" />
    }

    <!-- Create / edit -->
    <app-dialog [open]="!!form()" [title]="(form()?.id ? 'checklists.editTitle' : 'checklists.new') | translate" [width]="640" [closeLabel]="'nx.common.close' | translate" (closed)="formClosed()">
      @if (form(); as f) {
        <div class="card max-h-[70dvh] overflow-y-auto p-4">
          <fieldset class="grid gap-3 min-[640px]:grid-cols-2" [disabled]="busy()">
            @if (!f.id) {
              <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'checklists.client' | translate }} *</span>
                <select class="field" [(ngModel)]="f.partnerId">
                  <option [ngValue]="null">{{ 'checklists.pickClient' | translate }}</option>
                  @for (c of clients(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
                </select></label>
              <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'checklists.template' | translate }}</span>
                <select class="field" [ngModel]="f.template" (ngModelChange)="applyTemplate(f, $event)">
                  <option value="">{{ 'checklists.noTemplate' | translate }}</option>
                  @for (t of templates(); track t.key) { <option [value]="t.key">{{ t.title }}</option> }
                </select></label>
            }
            <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'checklists.name' | translate }} *</span>
              <input class="field" maxlength="160" [(ngModel)]="f.title" [placeholder]="'checklists.namePlaceholder' | translate" /></label>
            <label><span class="field-label">{{ 'checklists.period' | translate }}</span>
              <input class="field" maxlength="60" [(ngModel)]="f.period" [placeholder]="'checklists.periodPlaceholder' | translate" /></label>
            <label><span class="field-label">{{ 'checklists.dueDate' | translate }}</span>
              <input type="date" class="field num" [(ngModel)]="f.dueDate" /></label>
            <label><span class="field-label">{{ 'checklists.remindChannel' | translate }}</span>
              <select class="field" [(ngModel)]="f.remindChannel">
                @for (ch of channels; track ch) { <option [ngValue]="ch">{{ ('checklists.channel.' + ch) | translate }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'checklists.remindEvery' | translate }}</span>
              <input type="number" min="1" max="30" step="1" class="field num" [(ngModel)]="f.remindEveryDays" [disabled]="f.remindChannel === 'NONE'" /></label>
            <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'checklists.note' | translate }}</span>
              <textarea class="field h-auto py-2.5" rows="2" maxlength="2000" [(ngModel)]="f.note" [placeholder]="'checklists.notePlaceholder' | translate"></textarea></label>

            @if (!f.id) {
              <div class="grid gap-2 min-[640px]:col-span-2">
                <span class="field-label mb-0">{{ 'checklists.items' | translate }} *</span>
                @for (it of f.items; track $index; let i = $index) {
                  <div class="flex items-center gap-2">
                    <input class="field flex-1" maxlength="200" [(ngModel)]="it.label" [attr.aria-label]="'checklists.itemLabel' | translate" [placeholder]="'checklists.itemPlaceholder' | translate" />
                    <button type="button" class="btn btn-white btn-icon flex-none" (click)="f.items.splice(i, 1)" [attr.aria-label]="'nx.common.delete' | translate" [title]="'nx.common.delete' | translate"><app-icon name="close" [size]="18" /></button>
                  </div>
                }
                <button type="button" class="btn btn-white btn-sm justify-self-start" (click)="f.items.push({ label: '' })"><app-icon name="add" [size]="16" /> {{ 'checklists.addItem' | translate }}</button>
              </div>
            }
          </fieldset>
          @if (!validEvery(f)) { <p class="field-error mt-3" role="alert">{{ 'checklists.everyRange' | translate }}</p> }
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !canSave(f)" (click)="save(f)">{{ (f.id ? 'nx.common.save' : 'checklists.create') | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class ChecklistsComponent implements OnInit {
  private api = inject(ChecklistApi);
  private drive = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private detailPanel = viewChild(ChecklistDetailComponent);

  readonly statuses = CHECKLIST_STATUSES;
  readonly channels = REMINDER_CHANNELS;

  lists = signal<ChecklistSummary[]>([]);
  clients = signal<ContactOption[]>([]);
  templates = signal<ChecklistTemplate[]>([]);
  partnerId = signal('');
  status = signal<ChecklistStatus | ''>('');
  selected = signal<ChecklistDetail | null>(null);
  form = signal<ChecklistForm | null>(null);
  busy = signal(false);

  canWrite(): boolean { return this.state.hasAuthority('PARTNERS_WRITE'); }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('checklists.title'));
    const q = this.route.snapshot.queryParamMap;
    this.partnerId.set(q.get('partnerId') ?? '');
    const s = q.get('status') as ChecklistStatus | null;
    if (s && CHECKLIST_STATUSES.includes(s)) this.status.set(s);
    this.drive.contacts('CUSTOMER').subscribe({ next: c => this.clients.set(c), error: () => { /* the filter stays empty */ } });
    this.api.templates().subscribe({ next: t => this.templates.set(t ?? []), error: () => { /* free items only */ } });
    this.load();
    const open = q.get('open');
    if (open) this.open(open);
  }

  load(): void {
    this.api.list(this.partnerId() || null, this.status() || null).subscribe({
      next: l => this.lists.set(l ?? []),
      error: e => this.fail(e),
    });
  }

  setFilter(partnerId: string, status: ChecklistStatus | ''): void {
    this.partnerId.set(partnerId);
    this.status.set(status);
    this.router.navigate([], {
      queryParams: { partnerId: partnerId || null, status: status || null }, queryParamsHandling: 'merge', replaceUrl: true,
    });
    this.load();
  }

  open(id: string): void {
    this.api.detail(id).subscribe({ next: d => this.selected.set(d), error: e => this.fail(e) });
  }

  close(): void {
    this.selected.set(null);
    if (this.route.snapshot.queryParamMap.get('open')) {
      this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  onChanged(d: ChecklistDetail): void {
    this.selected.set(d);
    this.load();
  }

  onRemoved(): void {
    this.close();
    this.load();
  }

  // Form
  openForm(d?: ChecklistDetail): void {
    const r = d?.request;
    this.form.set(r ? {
      id: r.id, partnerId: r.partnerId, title: r.title, period: r.period ?? '', dueDate: r.dueDate ?? '',
      remindChannel: r.remindChannel, remindEveryDays: r.remindEveryDays || 7, note: d?.note ?? '', template: '', items: [],
    } : {
      partnerId: this.partnerId() || null, title: '', period: '', dueDate: '', remindChannel: 'EMAIL', remindEveryDays: 7,
      note: '', template: '', items: [{ label: '' }],
    });
  }

  /** A template fills in the title (when still empty) and its documents, which stay editable. */
  applyTemplate(f: ChecklistForm, key: string): void {
    const t = this.templates().find(x => x.key === key);
    const previous = this.templates().find(x => x.key === f.template);
    f.template = key;
    if (!t) return;
    if (!f.title.trim() || f.title === previous?.title) f.title = t.title;
    f.items = t.items.map(label => ({ label }));
  }

  validEvery(f: ChecklistForm): boolean {
    if (f.remindChannel === 'NONE') return true;
    const n = Number(f.remindEveryDays);
    return Number.isInteger(n) && n >= 1 && n <= 30;
  }

  canSave(f: ChecklistForm): boolean {
    if (!f.title.trim() || !this.validEvery(f)) return false;
    return !!f.id || (!!f.partnerId && f.items.some(i => i.label.trim()));
  }

  save(f: ChecklistForm): void {
    if (!this.canSave(f)) return;
    this.busy.set(true);
    const common = {
      title: f.title.trim(), period: f.period.trim() || null, dueDate: f.dueDate || null, remindChannel: f.remindChannel,
      remindEveryDays: f.remindChannel === 'NONE' ? null : Number(f.remindEveryDays), note: f.note.trim() || null,
    };
    const call = f.id
      ? this.api.update(f.id, common)
      : this.api.create({ ...common, partnerId: f.partnerId!, items: f.items.map(i => i.label.trim()).filter(Boolean) });
    call.subscribe({
      next: d => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t(f.id ? 'checklists.saved' : 'checklists.created'), { type: 'success' });
        this.selected.set(d);
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  /** Escape closes the innermost open dialog, unless a request is running. */
  onEscape(): void {
    if (this.busy()) return;
    if (this.form()) { this.form.set(null); return; }
    const panel = this.detailPanel();
    if (panel?.handleEscape()) return;
    if (this.selected()) this.close();
  }

  progress(c: ChecklistSummary): number { return checklistProgress(c); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  statusTone(s: ChecklistStatus): string { return s === 'COMPLETE' ? 'chip-pos' : s === 'CANCELLED' ? 'chip-neutral' : 'chip-axis'; }

  /** Grey part of the hero figure: how many received documents wait for a check, else how many are still missing. */
  heroTrailing = computed(() => {
    const toCheck = this.lists().reduce((n, c) => n + c.toCheck, 0);
    const missing = this.lists().reduce((n, c) => n + (c.status === 'OPEN' ? c.missing : 0), 0);
    if (toCheck > 0) return ' ' + this.i18n.t('checklists.toCheckN', { n: toCheck });
    return missing > 0 ? ' ' + this.i18n.t('checklists.missingN', { n: missing }) : '';
  });

  /**
   * The kit dialog also closes on Escape. onEscape() above decides what the key closes (innermost first,
   * nothing while a request runs), so a close that comes from the key is left to it.
   */
  private viaEscape = false;
  protected escapeKey(): void { this.viaEscape = true; setTimeout(() => (this.viaEscape = false)); this.onEscape(); }
  protected formClosed(): void { if (!this.viaEscape) this.form.set(null); }

  // Voice commands of this page (voice/commands/portal.commands.ts) act through these.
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
  private async clientNamed(spoken: unknown): Promise<ContactOption> {
    await this.loaded(this.clients);
    return this.pick(this.clients(), c => c.name, spoken);
  }
  /** The open checklist's panel, when the spoken action applies to a checklist in that state. */
  private openPanel(allowed: (s: ChecklistStatus) => boolean = () => true): ChecklistDetailComponent {
    const panel = this.detailPanel();
    if (!panel) throw new VoiceError('nx.cl.voice.noneOpen');
    if (!allowed(panel.detail().request.status)) throw new VoiceError('nx.cl.voice.notInThisState');
    return panel;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'portal.form': () => this.openForm(),
    'portal.new': async (client, title) => {
      const c = await this.clientNamed(client);
      this.openForm();
      this.form.update(f => (f ? { ...f, partnerId: c.id, title: title ? String(title) : f.title } : f));
    },
    'portal.open': async title => {
      await this.loaded(this.lists);
      this.open(this.pick(this.lists(), c => c.title, title).id);
    },
    'portal.filter.status': s => this.setFilter(this.partnerId(), String(s) as ChecklistStatus),
    'portal.filter.client': async client => this.setFilter((await this.clientNamed(client)).id, this.status()),
    'portal.filter.clear': () => this.setFilter('', ''),
    'portal.close': () => { if (this.selected()) this.close(); },
    'portal.remind': () => this.openPanel(s => s === 'OPEN').remind(),
    'portal.cancel': () => this.openPanel(s => s !== 'CANCELLED').cancelChecklist(),
    'portal.reopen': () => this.openPanel(s => s === 'CANCELLED').setStatus('OPEN'),
    'portal.item.add': label => this.openPanel().addItemNamed(String(label)),
  }));
}
