import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { AccessApi, AccessAuditEntry, AccessOverview, AccessRole, JobRole, UserAccess } from '../services/domains/access.service';
import { errorDetail } from './ledger/ledger-labels';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { IconComponent } from '../kit/icon.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { matchByName } from './payroll/leave-core';
import { byArea, diff, grantable, matches, ordered, parseLogged, permissionsOf } from './access-core';

export type AccessSection = 'users' | 'jobRoles' | 'accessRoles' | 'log';
const SECTIONS: AccessSection[] = ['users', 'jobRoles', 'accessRoles', 'log'];

interface UserForm { user: UserAccess; jobRoleId: string | null; chosen: Set<string> }
interface JobForm { id?: string; builtIn: boolean; code?: string; name: string; description: string; chosen: Set<string>; defaults: string[] }

/**
 * Settings → Access management (HR plan step 4a). Each user gets a job role ("Financial Analyst", "HR Officer"…), whose
 * access roles ("Accounts payable", "Bank", "HR"…) are their rights; an admin can add or remove access roles for one
 * user. A user without a job role keeps the rights of their Bento role. No one changes their own access or grants rights
 * they don't hold, and the server keeps at least one active user able to manage access. Rights reach a user's screens at
 * their next sign-in or session refresh (within about 15 minutes). ACCESS_MANAGE.
 */
@Component({
  selector: 'app-settings-access',
  imports: [FormsModule, TranslatePipe, PageComponent, DialogComponent, EmptyStateComponent, IconComponent, SegmentedComponent],
  template: `
    <app-page [label]="'nx.acc.title' | translate" [figure]="'' + assignedCount()" [trailing]="'nx.acc.trailing' | translate: { n: overview()?.users?.length ?? 0 }"
      [loading]="loading()" [action]="section() === 'jobRoles' ? ('nx.acc.job.new' | translate) : ''" (act)="openJob()">
      <p class="mb-2 max-w-[860px] text-[13px] text-secondary">{{ 'nx.acc.subtitle' | translate }}</p>

      <section class="card px-3 pb-4 pt-4">
        <div class="flex flex-wrap items-center gap-2 px-2">
          <app-segmented class="min-w-0 flex-1 min-[900px]:max-w-[620px]" [onWhite]="true" [options]="sectionOptions()" [value]="section()" (valueChange)="section.set($any($event))" />
          @if (section() === 'users') {
            <input class="field ms-auto h-9 w-60" name="acc-q" [placeholder]="'nx.acc.search' | translate" [attr.aria-label]="'nx.acc.search' | translate" [ngModel]="query()" (ngModelChange)="query.set($event)" />
          }
        </div>

        <div class="mt-3">
          @switch (section()) {
            <!-- ── Users ── -->
            @case ('users') {
              @if (!shownUsers().length) {
                @if (!loading()) { <app-empty-state icon="group" [title]="'nx.acc.user.emptyTitle' | translate" [text]="'nx.acc.user.emptyText' | translate" /> }
              } @else {
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr>
                      <th>{{ 'nx.acc.col.user' | translate }}</th><th>{{ 'nx.acc.col.jobRole' | translate }}</th><th>{{ 'nx.acc.col.access' | translate }}</th>
                      <th class="text-end">{{ 'nx.acc.col.rights' | translate }}</th><th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                    </tr></thead>
                    <tbody>
                      @for (u of shownUsers(); track u.id) {
                        <tr [class.opacity-60]="!u.active">
                          <td><div class="font-medium">{{ u.displayName }}@if (u.self) { <span class="chip chip-neutral ms-1">{{ 'nx.acc.you' | translate }}</span> }@if (!u.active) { <span class="chip chip-neutral ms-1">{{ 'nx.acc.inactive' | translate }}</span> }</div>
                            <div class="text-[12px] text-secondary">{{ u.email }}</div></td>
                          <td>
                            @if (u.jobRoleId) { <div class="font-medium">{{ jobName(u.jobRoleId) }}</div> }
                            @else { <div class="text-secondary">{{ 'nx.acc.user.bentoRole' | translate: { role: bentoRole(u.role) } }}</div> }
                          </td>
                          <td class="max-w-[420px]">
                            @if (u.jobRoleId) {
                              <div class="flex flex-wrap gap-1">
                                @for (c of u.accessRoles; track c) { <span class="chip" [class.chip-pos]="u.added.includes(c)" [class.chip-neutral]="!u.added.includes(c)">{{ roleName(c) }}</span> }
                                @for (c of u.removed; track c) { <span class="chip chip-neg line-through" [title]="'nx.acc.user.removedHint' | translate">{{ roleName(c) }}</span> }
                              </div>
                            } @else { <span class="text-[12px] text-secondary">{{ 'nx.acc.user.legacyHint' | translate }}</span> }
                          </td>
                          <td class="t-num">{{ u.permissions.length }}</td>
                          <td class="whitespace-nowrap text-end">
                            @if (u.editable) {
                              <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openUser(u)"><app-icon name="manage_accounts" [size]="16" />{{ 'nx.acc.user.edit' | translate }}</button>
                            } @else {
                              <span class="text-[12px] text-secondary" [title]="(u.self ? 'nx.acc.user.selfHint' : 'nx.acc.user.higherHint') | translate">{{ (u.self ? 'nx.acc.user.self' : 'nx.acc.user.higher') | translate }}</span>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
              <p class="mt-3 px-2 text-[12px] text-secondary">{{ 'nx.acc.user.note' | translate }}</p>
            }

            <!-- ── Job roles ── -->
            @case ('jobRoles') {
              <div class="hscroll">
                <table class="ptable">
                  <thead><tr>
                    <th>{{ 'nx.acc.col.jobRole' | translate }}</th><th>{{ 'nx.acc.col.access' | translate }}</th><th class="text-end">{{ 'nx.acc.col.users' | translate }}</th>
                    <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
                  </tr></thead>
                  <tbody>
                    @for (j of activeJobs(); track j.id) {
                      <tr>
                        <td class="max-w-[300px]"><div class="font-medium">{{ jobLabel(j) }}
                            @if (!j.builtIn) { <span class="chip chip-neutral ms-1">{{ 'nx.acc.job.custom' | translate }}</span> }
                            @if (j.changed) { <span class="chip chip-axis ms-1">{{ 'nx.acc.job.changed' | translate }}</span> }</div>
                          <div class="text-[12px] text-secondary">{{ jobText(j) }}</div></td>
                        <td class="max-w-[460px]"><div class="flex flex-wrap gap-1">@for (c of j.accessRoles; track c) { <span class="chip chip-neutral">{{ roleName(c) }}</span> }</div></td>
                        <td class="t-num">{{ j.users }}</td>
                        <td class="whitespace-nowrap text-end">
                          @if (j.locked) { <span class="text-[12px] text-secondary">{{ 'nx.acc.job.locked' | translate }}</span> }
                          @else {
                            <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy() || !canEditJob(j)" (click)="openJob(j)" [attr.aria-label]="'nx.pr.edit' | translate" [title]="'nx.pr.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                            @if (j.changed) { <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy() || !canEditJob(j)" (click)="resetJob(j)" [attr.aria-label]="'nx.acc.job.reset' | translate" [title]="'nx.acc.job.reset' | translate"><app-icon name="restart_alt" [size]="16" /></button> }
                            @if (!j.builtIn) { <button type="button" class="btn btn-white btn-icon btn-sm ms-1 w-8" [disabled]="busy()" (click)="archiveJob(j)" [attr.aria-label]="'nx.acc.job.archive' | translate" [title]="'nx.acc.job.archive' | translate"><app-icon name="archive" [size]="16" /></button> }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }

            <!-- ── Access roles ── -->
            @case ('accessRoles') {
              <div class="grid gap-3 px-2">
                @for (g of areas(); track g.area) {
                  <div>
                    <h3 class="mb-1 text-[13px] font-semibold">{{ ('nx.acc.area.' + g.area) | translate }}</h3>
                    <div class="hscroll">
                      <table class="ptable">
                        <tbody>
                          @for (r of g.roles; track r.code) {
                            <tr>
                              <td class="w-[220px] font-medium">{{ roleName(r.code) }}</td>
                              <td class="text-[13px]">{{ ('nx.acc.role.' + r.code + '.desc') | translate }}
                                <div class="mt-0.5 font-mono text-[11px] text-secondary" dir="ltr">{{ r.permissions.join(' · ') }}</div></td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </div>
                }
                <p class="text-[12px] text-secondary">{{ 'nx.acc.role.note' | translate }}</p>
              </div>
            }

            <!-- ── Log ── -->
            @case ('log') {
              @if (!log().length) {
                @if (!loading()) { <app-empty-state icon="history" [title]="'nx.acc.log.emptyTitle' | translate" [text]="'nx.acc.log.emptyText' | translate" /> }
              } @else {
                <div class="hscroll">
                  <table class="ptable">
                    <thead><tr><th>{{ 'nx.acc.col.when' | translate }}</th><th>{{ 'nx.acc.col.who' | translate }}</th><th>{{ 'nx.acc.col.what' | translate }}</th><th>{{ 'nx.acc.col.change' | translate }}</th></tr></thead>
                    <tbody>
                      @for (e of log(); track e.id) {
                        <tr>
                          <td class="num whitespace-nowrap">{{ when(e.at) }}</td>
                          <td>{{ e.actorName || '—' }}</td>
                          <td>{{ ('nx.acc.log.' + e.action) | translate: { user: e.userName || '—', job: logJob(e) } }}</td>
                          <td class="max-w-[520px] text-[13px]"><span class="text-secondary">{{ logged(e, e.before) }}</span> → {{ logged(e, e.after) }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }
          }
        </div>
      </section>
    </app-page>

    <!-- ── A user's access ── -->
    @if (userForm(); as f) {
      <app-dialog [open]="true" [title]="'nx.acc.user.title' | translate: { name: f.user.displayName }" [width]="720" [closeLabel]="'nx.pr.cancel' | translate" (closed)="userForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'nx.acc.col.jobRole' | translate }} *</span>
            <select class="field" name="u-job" [ngModel]="f.jobRoleId" (ngModelChange)="pickJob(f, $event)">
              <option [ngValue]="null">—</option>
              @for (j of activeJobs(); track j.id) { <option [ngValue]="j.id" [disabled]="!grantableJob(j)">{{ jobLabel(j) }}</option> }
            </select></label>
          @if (!f.user.jobRoleId) { <p class="text-[12px] text-secondary">{{ 'nx.acc.user.fromRole' | translate: { role: bentoRole(f.user.role) } }}</p> }
          @if (f.jobRoleId) {
            <div class="grid gap-3 min-[640px]:grid-cols-2">
              @for (g of areas(); track g.area) {
                <div>
                  <div class="field-label">{{ ('nx.acc.area.' + g.area) | translate }}</div>
                  @for (r of g.roles; track r.code) {
                    <label class="flex items-start gap-2 py-0.5 text-[13px]" [class.opacity-50]="!canGrant(r) && !f.chosen.has(r.code)">
                      <input type="checkbox" class="mt-0.5" [name]="'u-r-' + r.code" [disabled]="!canGrant(r)" [ngModel]="f.chosen.has(r.code)" (ngModelChange)="toggle(f.chosen, r.code, $event); userForm.set({ ...f })" />
                      <span>{{ roleName(r.code) }}
                        @if (isDefault(f, r.code) && !f.chosen.has(r.code)) { <span class="chip chip-neg ms-1">{{ 'nx.acc.user.removed' | translate }}</span> }
                        @else if (!isDefault(f, r.code) && f.chosen.has(r.code)) { <span class="chip chip-pos ms-1">{{ 'nx.acc.user.added' | translate }}</span> }
                      </span>
                    </label>
                  }
                </div>
              }
            </div>
          }
        </fieldset>
        @if (f.jobRoleId) {
          <div class="card mt-2 p-4 text-[13px]">{{ 'nx.acc.user.summary' | translate: { n: rightsOf(f.chosen).length } }}
            <div class="mt-1 font-mono text-[11px] text-secondary" dir="ltr">{{ rightsOf(f.chosen).join(' · ') }}</div></div>
        }
        <div class="mt-4 flex flex-wrap justify-end gap-1">
          @if (f.user.jobRoleId) { <button type="button" class="btn btn-white me-auto" [disabled]="busy()" (click)="clearUser(f)">{{ 'nx.acc.user.clear' | translate }}</button> }
          <button type="button" class="btn btn-white" (click)="userForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.jobRoleId" (click)="saveUser(f)">{{ 'nx.acc.user.save' | translate }}</button>
        </div>
      </app-dialog>
    }

    <!-- ── A job role ── -->
    @if (jobForm(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'nx.acc.job.editTitle' : 'nx.acc.job.new') | translate" [width]="720" [closeLabel]="'nx.pr.cancel' | translate" (closed)="jobForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          @if (f.builtIn) {
            <div><div class="font-medium">{{ ('nx.acc.job.' + f.code) | translate }}</div><div class="text-[12px] text-secondary">{{ ('nx.acc.job.' + f.code + '.desc') | translate }}</div>
              <p class="mt-1 text-[12px] text-secondary">{{ 'nx.acc.job.builtInHint' | translate }}</p></div>
          } @else {
            <label class="block"><span class="field-label">{{ 'nx.acc.job.name' | translate }} *</span>
              <input class="field" name="j-name" maxlength="120" [(ngModel)]="f.name" /></label>
            <label class="block"><span class="field-label">{{ 'nx.acc.job.description' | translate }}</span>
              <input class="field" name="j-desc" maxlength="500" [(ngModel)]="f.description" /></label>
          }
          <div class="grid gap-3 min-[640px]:grid-cols-2">
            @for (g of areas(); track g.area) {
              <div>
                <div class="field-label">{{ ('nx.acc.area.' + g.area) | translate }}</div>
                @for (r of g.roles; track r.code) {
                  <label class="flex items-start gap-2 py-0.5 text-[13px]" [class.opacity-50]="!canGrant(r)">
                    <input type="checkbox" class="mt-0.5" [name]="'j-r-' + r.code" [disabled]="!canGrant(r)" [ngModel]="f.chosen.has(r.code)" (ngModelChange)="toggle(f.chosen, r.code, $event); jobForm.set({ ...f })" />
                    <span>{{ roleName(r.code) }}@if (f.defaults.includes(r.code)) { <span class="ms-1 text-[11px] text-secondary">{{ 'nx.acc.job.default' | translate }}</span> }</span>
                  </label>
                }
              </div>
            }
          </div>
        </fieldset>
        <div class="card mt-2 p-4 text-[13px]">{{ 'nx.acc.user.summary' | translate: { n: rightsOf(f.chosen).length } }}</div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="jobForm.set(null)">{{ 'nx.pr.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || (!f.builtIn && !f.name.trim()) || !f.chosen.size" (click)="saveJob(f)">{{ 'nx.acc.job.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class SettingsAccessComponent implements OnInit {
  private api = inject(AccessApi);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  section = signal<AccessSection>('users');
  overview = signal<AccessOverview | null>(null);
  log = signal<AccessAuditEntry[]>([]);
  loading = signal(true);
  busy = signal(false);
  query = signal('');
  userForm = signal<UserForm | null>(null);
  jobForm = signal<JobForm | null>(null);

  sectionOptions = computed<SegOption[]>(() => SECTIONS.map(s => ({ value: s, label: this.i18n.t('nx.acc.section.' + s) })));
  catalog = computed<AccessRole[]>(() => this.overview()?.accessRoles ?? []);
  areas = computed(() => byArea(this.catalog()));
  mine = computed<ReadonlySet<string>>(() => new Set(this.overview()?.myPermissions ?? []));
  activeJobs = computed(() => (this.overview()?.jobRoles ?? []).filter(j => !j.archived));
  assignedCount = computed(() => (this.overview()?.users ?? []).filter(u => u.jobRoleId).length);
  shownUsers = computed(() => {
    const q = this.query().trim();
    const all = this.overview()?.users ?? [];
    return q ? all.filter(u => matches(`${u.displayName} ${u.email}`, q)) : all;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.overview().subscribe({
      next: o => { this.overview.set(o); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
    this.api.audit().subscribe({ next: l => this.log.set(l), error: () => this.log.set([]) });
  }

  // ── Labels ──

  roleName(code: string): string { return this.i18n.t('nx.acc.role.' + code); }
  bentoRole(role: string): string { return this.i18n.t('nx.acc.bento.' + role); }
  jobLabel(j: JobRole): string { return j.name ?? this.i18n.t('nx.acc.job.' + j.code); }
  jobText(j: JobRole): string { return j.builtIn ? this.i18n.t('nx.acc.job.' + j.code + '.desc') : (j.description ?? ''); }
  jobName(id: string | null): string {
    const j = (this.overview()?.jobRoles ?? []).find(x => x.id === id);
    return j ? this.jobLabel(j) : '—';
  }
  logJob(e: AccessAuditEntry): string {
    if (e.jobRoleName) return e.jobRoleName;
    return e.jobRoleCode && !e.jobRoleCode.startsWith('CUSTOM_') ? this.i18n.t('nx.acc.job.' + e.jobRoleCode) : '—';
  }
  logged(e: AccessAuditEntry, value: string | null): string {
    const v = parseLogged(value, e.action === 'USER_ACCESS');
    if (!v) return '—';
    if (v.kind === 'role') return this.i18n.t('nx.acc.user.bentoRole', { role: this.bentoRole(v.role) });
    if (v.kind === 'list') return v.codes.map(c => this.roleName(c)).join(', ') || '—';
    const job = (this.overview()?.jobRoles ?? []).find(j => j.code === v.code);
    return [job ? this.jobLabel(job) : v.code, ...v.added.map(c => '+' + this.roleName(c)), ...v.removed.map(c => '−' + this.roleName(c))].join(' ');
  }
  when(at: string): string {
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { dateStyle: 'short', timeStyle: 'short' }).format(new Date(at));
  }

  // ── Rules the server applies too ──

  canGrant(r: AccessRole): boolean { return grantable(r, this.mine()); }
  grantableJob(j: JobRole): boolean { return j.accessRoles.every(c => { const r = this.catalog().find(x => x.code === c); return !r || this.canGrant(r); }); }
  canEditJob(j: JobRole): boolean { return !j.locked && this.grantableJob(j); }
  rightsOf(chosen: Set<string>): string[] { return permissionsOf(chosen, this.catalog()); }
  isDefault(f: UserForm, code: string): boolean { return this.defaultsOf(f.jobRoleId).includes(code); }
  toggle(set: Set<string>, code: string, on: boolean): void { if (on) set.add(code); else set.delete(code); }

  private defaultsOf(jobRoleId: string | null): string[] {
    return (this.overview()?.jobRoles ?? []).find(j => j.id === jobRoleId)?.accessRoles ?? [];
  }

  // ── A user's access ──

  openUser(u: UserAccess): void {
    if (!u.editable) return;
    this.userForm.set({ user: u, jobRoleId: u.jobRoleId, chosen: new Set(u.jobRoleId ? u.accessRoles : []) });
  }

  pickJob(f: UserForm, jobRoleId: string | null): void {
    // A new job role starts from its defaults; going back to the user's own keeps their changes.
    const chosen = jobRoleId && jobRoleId === f.user.jobRoleId ? new Set(f.user.accessRoles) : new Set(this.defaultsOf(jobRoleId));
    this.userForm.set({ ...f, jobRoleId, chosen });
  }

  saveUser(f: UserForm): void {
    if (!f.jobRoleId) return;
    const { added, removed } = diff(this.defaultsOf(f.jobRoleId), f.chosen, this.catalog());
    this.run(this.api.assign(f.user.id, { jobRoleId: f.jobRoleId, added, removed }), () => {
      this.userForm.set(null);
      this.toast.show(this.i18n.t('nx.acc.user.saved', { name: f.user.displayName }), { type: 'success' });
    });
  }

  async clearUser(f: UserForm): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('nx.acc.user.confirmClear', { name: f.user.displayName }),
      message: this.i18n.t('nx.acc.user.confirmClearText', { role: this.bentoRole(f.user.role) }), danger: true,
    });
    if (!ok) return;
    this.run(this.api.clear(f.user.id), () => {
      this.userForm.set(null);
      this.toast.show(this.i18n.t('nx.acc.user.saved', { name: f.user.displayName }), { type: 'success' });
    });
  }

  // ── Job roles ──

  openJob(j?: JobRole): void {
    if (j && !this.canEditJob(j)) return;
    this.jobForm.set(j
      ? { id: j.id, builtIn: j.builtIn, code: j.code, name: j.name ?? '', description: j.description ?? '', chosen: new Set(j.accessRoles), defaults: j.defaults }
      : { builtIn: false, name: '', description: '', chosen: new Set(['SELF_SERVICE']), defaults: [] });
  }

  saveJob(f: JobForm): void {
    const accessRoles = ordered(f.chosen, this.catalog());
    const body = { name: f.builtIn ? null : f.name.trim(), description: f.builtIn ? null : (f.description.trim() || null), accessRoles };
    const call = f.id ? this.api.updateJobRole(f.id, body) : this.api.createJobRole({ ...body, name: f.name.trim() });
    this.run(call, () => { this.jobForm.set(null); this.toast.show(this.i18n.t('nx.acc.job.saved'), { type: 'success' }); });
  }

  async resetJob(j: JobRole): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.acc.job.confirmReset', { name: this.jobLabel(j) }), message: this.i18n.t('nx.acc.job.confirmResetText', { n: j.users }) });
    if (ok) this.run(this.api.resetJobRole(j.id), () => this.toast.show(this.i18n.t('nx.acc.job.saved'), { type: 'success' }));
  }

  async archiveJob(j: JobRole): Promise<void> {
    const ok = await this.confirm.ask({ title: this.i18n.t('nx.acc.job.confirmArchive', { name: this.jobLabel(j) }), message: this.i18n.t('nx.acc.job.confirmArchiveText'), danger: true });
    if (ok) this.run(this.api.archiveJobRole(j.id));
  }

  // ── Plumbing ──

  private run<T>(obs: Observable<T>, after?: (v: T) => void): void {
    this.busy.set(true);
    obs.subscribe({ next: v => { this.busy.set(false); after?.(v); this.load(); }, error: e => this.fail(e) });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('nx.pr.error'), { type: 'error' });
  }

  // ── Voice ──

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'access.user.edit': (name: unknown) => {
      this.section.set('users');
      const found = matchByName(this.overview()?.users ?? [], name, u => u.displayName);
      if (found.length === 1) this.openUser(found[0]); else if (name != null) this.query.set(String(name));
    },
    'access.jobRoles.open': () => this.section.set('jobRoles'),
    'access.jobRole.new': () => { this.section.set('jobRoles'); this.openJob(); },
    'access.roles.open': () => this.section.set('accessRoles'),
    'access.log.open': () => this.section.set('log'),
  }));
}
