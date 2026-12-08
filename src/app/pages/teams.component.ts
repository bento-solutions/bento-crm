import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CrmStateService, CrmTeam, CrmUser } from '../services/crm-state.service';
import { errorMessage } from '../shared/error-message.util';
import { IDENTITY_PALETTE } from '../shared/ui/identity-color';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { AvatarComponent } from '../kit/avatar.component';
import { AvatarStackComponent } from '../kit/avatar-stack.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const DEPARTMENTS: CrmTeam['department'][] = ['Sales', 'Operations', 'Finance', 'Support', 'Custom'];

/**
 * Settings → Teams: create and delete teams, list their members, add and remove members and
 * hand the lead over. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-teams',
  imports: [FormsModule, TranslatePipe, PageComponent, DialogComponent, AvatarComponent, AvatarStackComponent, IconComponent, EmptyStateComponent],
  template: `
    <app-page [label]="'nx.set.teams' | translate" [figure]="'' + state.teams().length" [trailing]="heroTrailing()"
      [action]="canCreate() ? ('nx.sta.teams.create' | translate) : ''" (act)="toggleCreateForm()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.sta.teams.subtitle' | translate }}</p>

      <div class="grid gap-2">
        @if (showCreateForm()) {
          <section class="card px-5 py-4">
            <h2 class="card-title">{{ 'teams.createTeam' | translate }}</h2>
            <div class="mt-3 grid gap-3 min-[768px]:grid-cols-2">
              <label><span class="field-label">{{ 'nx.sta.teams.name' | translate }} *</span>
                <input class="field" type="text" [(ngModel)]="newTeamName" [placeholder]="'nx.sta.teams.namePlaceholder' | translate" /></label>
              <label><span class="field-label">{{ 'nx.sta.teams.department' | translate }}</span>
                <select class="field" [(ngModel)]="newTeamDept">
                  @for (d of departments; track d) { <option [value]="d">{{ 'nx.e.department.' + d | translate }}</option> }
                </select></label>
              <label><span class="field-label">{{ 'nx.sta.teams.lead' | translate }} *</span>
                <select class="field" [(ngModel)]="newTeamLeadId">
                  <option value="">{{ 'nx.sta.teams.selectLead' | translate }}</option>
                  @for (mgr of getAvailableLeads(); track mgr.id) {
                    <option [value]="mgr.id">{{ mgr.displayName }} ({{ mgr.jobTitle || ('roles.manager' | translate) }})</option>
                  }
                </select></label>
              <div>
                <p class="field-label">{{ 'nx.sta.teams.color' | translate }}</p>
                <div class="flex flex-wrap items-center gap-3">
                  @for (c of presetColors; track c) {
                    <!-- Swatches are the identity palette (data offered to the user). -->
                    <button type="button" class="size-6 rounded-full border-0 ring-black ring-offset-2 ring-offset-surface" (click)="selectedColor.set(c)"
                      [style.background]="c" [class.ring-2]="selectedColor() === c" [attr.aria-pressed]="selectedColor() === c"
                      [attr.aria-label]="'nx.sta.teams.selectColor' | translate: { color: c }"></button>
                  }
                </div>
              </div>
              <label class="min-[768px]:col-span-2"><span class="field-label">{{ 'nx.sta.teams.description' | translate }}</span>
                <textarea class="field" rows="2" [(ngModel)]="newTeamDesc" [placeholder]="'nx.sta.teams.descriptionPlaceholder' | translate"></textarea></label>
            </div>
            <div class="mt-4 flex justify-end gap-1">
              <button type="button" class="btn btn-white" (click)="closeCreateForm()">{{ 'nx.common.cancel' | translate }}</button>
              <button type="button" class="btn btn-black" (click)="saveTeam()" [disabled]="!newTeamName.trim() || !newTeamLeadId">{{ 'nx.sta.teams.create' | translate }}</button>
            </div>
          </section>
        }

        <div class="grid items-start gap-2 min-[768px]:grid-cols-2">
          @for (team of state.teams(); track team.id) {
            <section class="card px-5 py-4">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <h2 class="card-title flex items-center gap-2">
                    <!-- The dot is the team's own colour (user data). -->
                    <span class="size-3 flex-none rounded-full bg-faint" [style.background]="team.color || null"></span>
                    <span class="truncate">{{ team.name }}</span>
                  </h2>
                  <span class="chip chip-white mt-1.5">{{ 'nx.e.department.' + team.department | translate }}</span>
                </div>
                <div class="flex flex-none items-center gap-2">
                  <span class="num text-[12px] font-semibold text-secondary">
                    {{ (team.memberUserIds.length === 1 ? 'nx.sta.teams.member1' : 'nx.sta.teams.memberN') | translate: { n: team.memberUserIds.length } }}
                  </span>
                  @if (canDelete()) {
                    <button type="button" class="btn btn-icon btn-sm w-8 bg-neg-bg text-neg" (click)="openDeleteModal(team)"
                      [attr.title]="'teams.deleteTeam' | translate" [attr.aria-label]="'nx.sta.teams.deleteOf' | translate: { name: team.name }">
                      <app-icon name="delete" [size]="16" /></button>
                  }
                </div>
              </div>

              @if (team.description) { <p class="mt-3 text-[13px] text-secondary">{{ team.description }}</p> }

              <div class="tile mt-3 flex items-center gap-3 p-3">
                <app-avatar [name]="getLeadName(team.leadUserId)" [size]="36" />
                <div class="min-w-0 flex-1">
                  <p class="flex items-center gap-1 text-[13px] font-semibold">
                    <span class="truncate">{{ getLeadName(team.leadUserId) }}</span>
                    <app-icon name="star" [size]="16" class="text-secondary" />
                  </p>
                  <span class="block text-[12px] text-secondary">{{ 'nx.sta.teams.leadRole' | translate }}</span>
                </div>
              </div>

              <div class="mt-3 flex items-center justify-between gap-3">
                <app-avatar-stack [names]="memberNames(team)" [size]="28" [max]="4" />
                <button type="button" class="btn btn-white btn-sm" (click)="toggleAccordion(team.id)" [attr.aria-expanded]="isExpanded(team.id)">
                  {{ (isExpanded(team.id) ? 'nx.sta.teams.hideMembers' : 'nx.sta.teams.viewMembers') | translate }}
                  <app-icon name="expand_more" [size]="18" class="transition-transform" [class.rotate-180]="isExpanded(team.id)" />
                </button>
              </div>

              @if (isExpanded(team.id)) {
                <div class="mt-4 border-t border-line pt-4">
                  <h3 class="text-[12px] font-medium text-secondary">{{ 'nx.sta.teams.memberList' | translate }}</h3>

                  <div class="mt-2 grid max-h-48 gap-1 overflow-y-auto pe-1">
                    @for (userId of team.memberUserIds; track userId) {
                      @let user = getUser(userId);
                      @if (user) {
                        <div class="flex items-center justify-between gap-2 rounded-[12px] p-2 hover:bg-tile">
                          <div class="flex min-w-0 items-center gap-2">
                            <app-avatar [name]="user.displayName" [size]="28" />
                            <div class="min-w-0">
                              <span class="block truncate text-[13px] font-semibold">{{ user.displayName }}</span>
                              <span class="block text-[12px] text-secondary">{{ user.jobTitle || ('users.noTitle' | translate) }}</span>
                            </div>
                          </div>
                          <div class="flex flex-none items-center gap-1.5">
                            @if (user.id === team.leadUserId) {
                              <app-icon name="workspace_premium" [size]="16" class="text-conf-mid" [label]="'nx.sta.teams.leadRole' | translate" />
                              @if (canWrite()) {
                                <button type="button" class="btn btn-white btn-sm" (click)="startTransferLead(team.id)">{{ 'nx.sta.teams.transferLead' | translate }}</button>
                              }
                            } @else if (canWrite()) {
                              <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="removeMember(team.id, user.id)"
                                [attr.title]="'nx.sta.teams.removeMember' | translate" [attr.aria-label]="'nx.sta.teams.removeMemberOf' | translate: { name: user.displayName }">
                                <app-icon name="close" [size]="16" /></button>
                            }
                          </div>
                        </div>
                      }
                    }
                  </div>

                  @if (transferLeadTeamId() === team.id) {
                    <div class="tile mt-3 p-3">
                      <label class="field-label" [attr.for]="'transfer-' + team.id">{{ 'nx.sta.teams.transferTo' | translate }}</label>
                      <div class="flex items-center gap-2">
                        <select class="field flex-1" [id]="'transfer-' + team.id" (change)="executeLeadTransfer(team.id, $event)">
                          <option value="">{{ 'nx.sta.teams.selectMember' | translate }}</option>
                          @for (mid of team.memberUserIds; track mid) {
                            @if (mid !== team.leadUserId) { <option [value]="mid">{{ getLeadName(mid) }}</option> }
                          }
                        </select>
                        <button type="button" class="btn btn-ghost btn-sm" (click)="cancelTransferLead()">{{ 'nx.common.cancel' | translate }}</button>
                      </div>
                      @if (leadTransferError()) { <p class="field-error mt-1">{{ leadTransferError() }}</p> }
                    </div>
                  }

                  @if (memberErrorTeamId() === team.id) {
                    <p class="field-error mt-3 flex items-center gap-1.5" role="alert">
                      <app-icon name="error" [size]="16" /><span>{{ memberErrorMessage() }}</span>
                    </p>
                  }

                  @if (canWrite()) {
                    <div class="relative mt-3">
                      <input #searchBox class="field" type="text" [placeholder]="'nx.sta.teams.addMember' | translate" [attr.aria-label]="'nx.sta.teams.addMember' | translate"
                        (input)="searchUsersToAdd(team.id, searchBox.value)" (focus)="searchUsersToAdd(team.id, searchBox.value)" (blur)="clearSearchDelay()" />
                      @if (activeTeamSearchId() === team.id && searchMatches().length > 0) {
                        <div class="popover absolute inset-x-0 z-10 mt-1 max-h-40 overflow-y-auto p-1">
                          @for (match of searchMatches(); track match.id) {
                            <button type="button" class="flex w-full items-center gap-2 rounded-[10px] border-0 bg-transparent px-2 py-1.5 text-start text-[13px] hover:bg-tile"
                              (click)="addMember(team.id, match.id)">
                              <app-avatar [name]="match.displayName" [size]="20" /><span>{{ match.displayName }}</span>
                            </button>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </section>
          } @empty {
            <section class="card px-5 py-4 min-[768px]:col-span-2">
              <app-empty-state icon="groups" [title]="'nx.sta.teams.emptyTitle' | translate" [text]="'nx.sta.teams.emptyText' | translate" />
            </section>
          }
        </div>
      </div>
    </app-page>

    <app-dialog [open]="deleteModalOpen() && !!teamToDelete()" [title]="'teams.deleteTeam' | translate" [width]="400" [closeLabel]="'nx.common.close' | translate" (closed)="cancelDelete()">
      <p class="text-[13px] text-secondary">{{ 'nx.sta.teams.deleteConfirm' | translate }}</p>
      <p class="tile mt-3 px-4 py-3 text-[14px] font-semibold">{{ teamToDelete()?.name }}</p>
      <div class="mt-6 flex justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="cancelDelete()">{{ 'nx.common.cancel' | translate }}</button>
        <button type="button" class="btn bg-neg-bg text-neg" (click)="deleteConfirm()"><app-icon name="delete" [size]="16" />{{ 'nx.common.delete' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class TeamsComponent {
  state = inject(CrmStateService);
  private i18n = inject(TranslationService);

  // Signals
  showCreateForm = signal<boolean>(false);
  selectedColor = signal<string>(IDENTITY_PALETTE[1]);

  newTeamName = '';
  newTeamDept: 'Sales' | 'Operations' | 'Finance' | 'Support' | 'Custom' = 'Sales';
  newTeamLeadId = '';
  newTeamDesc = '';

  expandedTeamIds = signal<Record<string, boolean>>({});
  transferLeadTeamId = signal<string | null>(null);
  leadTransferError = signal<string | null>(null);

  memberErrorTeamId = signal<string | null>(null);
  memberErrorMessage = signal<string | null>(null);

  activeTeamSearchId = signal<string | null>(null);
  searchMatches = signal<CrmUser[]>([]);

  presetColors = [...IDENTITY_PALETTE];

  // Filters leads
  getAvailableLeads(): CrmUser[] {
    // A lead must be a Manager or an Admin. A fresh organization only has its Admin, and
    // restricting leads to Managers meant it could not create its first team at all.
    return this.state.users().filter(u => u.isActive && (u.roleId === 'manager' || u.roleId === 'admin'));
  }

  canCreate(): boolean {
    return this.state.hasAuthority('TEAMS_CREATE');
  }

  canWrite(): boolean {
    return this.state.hasAuthority('TEAMS_WRITE');
  }

  canDelete(): boolean {
    return this.state.hasAuthority('TEAMS_DELETE');
  }

  // Delete confirmation
  deleteModalOpen = signal(false);
  teamToDelete = signal<CrmTeam | null>(null);

  openDeleteModal(team: CrmTeam) {
    if (!this.canDelete()) return;
    this.teamToDelete.set(team);
    this.deleteModalOpen.set(true);
  }

  cancelDelete() {
    this.deleteModalOpen.set(false);
    this.teamToDelete.set(null);
  }

  deleteConfirm() {
    if (!this.canDelete()) return;
    const team = this.teamToDelete();
    if (team) {
      this.state.deleteTeam(team.id);
    }
    this.deleteModalOpen.set(false);
    this.teamToDelete.set(null);
  }

  toggleCreateForm() {
    if (!this.canCreate()) return;
    this.showCreateForm.set(!this.showCreateForm());
    if (this.showCreateForm()) {
      this.newTeamName = '';
      this.newTeamLeadId = '';
      this.newTeamDesc = '';
      this.newTeamDept = 'Sales';
      this.selectedColor.set(IDENTITY_PALETTE[1]);
    }
  }

  closeCreateForm() {
    this.showCreateForm.set(false);
  }

  saveTeam() {
    if (!this.canCreate() || !this.newTeamName.trim() || !this.newTeamLeadId) return;

    this.state.addTeam({
      name: this.newTeamName,
      department: this.newTeamDept,
      description: this.newTeamDesc,
      leadUserId: this.newTeamLeadId,
      memberUserIds: [this.newTeamLeadId],
      color: this.selectedColor()
    });

    this.showCreateForm.set(false);
  }

  // Accordion details
  isExpanded(teamId: string): boolean {
    return !!this.expandedTeamIds()[teamId];
  }

  toggleAccordion(teamId: string) {
    this.expandedTeamIds.update(v => ({ ...v, [teamId]: !v[teamId] }));
    this.memberErrorTeamId.set(null);
    this.memberErrorMessage.set(null);
  }

  // Lead Transfer
  startTransferLead(teamId: string) {
    if (!this.canWrite()) return;
    this.transferLeadTeamId.set(teamId);
    this.leadTransferError.set(null);
  }

  executeLeadTransfer(teamId: string, event: Event) {
    if (!this.canWrite()) return;
    const selectedUserId = (event.target as HTMLSelectElement).value;
    if (!selectedUserId) return;

    try {
      this.state.updateTeam(teamId, { leadUserId: selectedUserId });
      this.cancelTransferLead();
    } catch (err: unknown) {
      this.leadTransferError.set(errorMessage(err, this.i18n.t('teams.transferFailed')));
    }
  }

  cancelTransferLead() {
    this.transferLeadTeamId.set(null);
    this.leadTransferError.set(null);
  }

  // Member Management
  removeMember(teamId: string, userId: string) {
    if (!this.canWrite()) return;
    try {
      this.state.removeTeamMember(teamId, userId);
      this.memberErrorTeamId.set(null);
      this.memberErrorMessage.set(null);
    } catch (err: unknown) {
      this.memberErrorTeamId.set(teamId);
      this.memberErrorMessage.set(errorMessage(err, this.i18n.t('teams.removeMemberFailed')));
    }
  }

  // Add Member search
  searchUsersToAdd(teamId: string, query: string) {
    this.activeTeamSearchId.set(teamId);
    const cleaned = query.toLowerCase().trim();
    if (!cleaned) {
      this.searchMatches.set([]);
      return;
    }

    const team = this.state.teams().find(t => t.id === teamId);
    if (!team) return;

    // Users not in this team who are active
    const candidates = this.state.users().filter(u =>
      u.isActive &&
      !team.memberUserIds.includes(u.id) &&
      u.displayName.toLowerCase().includes(cleaned)
    );

    this.searchMatches.set(candidates);
  }

  clearSearchDelay() {
    // Timeout to allow clicking the dropdown item before it disappears
    setTimeout(() => {
      this.activeTeamSearchId.set(null);
      this.searchMatches.set([]);
    }, 200);
  }

  addMember(teamId: string, userId: string) {
    if (!this.canWrite()) return;
    this.state.addTeamMember(teamId, userId);
    this.activeTeamSearchId.set(null);
    this.searchMatches.set([]);
  }

  // Helpers
  getLeadName(userId: string): string {
    return this.state.users().find(u => u.id === userId)?.displayName || this.i18n.t('nx.sta.teams.unknown');
  }

  getUser(userId: string): CrmUser | undefined {
    return this.state.users().find(u => u.id === userId);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected readonly departments = DEPARTMENTS;
  /** Grey part of the hero figure: how many people the teams gather. */
  protected heroTrailing(): string {
    const teams = this.state.teams();
    if (!teams.length) return '';
    const n = new Set(teams.flatMap(t => t.memberUserIds)).size;
    return ' ' + this.i18n.t(n === 1 ? 'nx.sta.teams.member1' : 'nx.sta.teams.memberN', { n });
  }
  /** Names behind the avatar stack (the kit avatars are drawn from names). */
  protected memberNames(team: CrmTeam): string[] {
    return team.memberUserIds.map(id => this.getUser(id)?.displayName ?? '');
  }

  // Voice commands of this page (voice/commands/admin.commands.ts) act through these.
  private need(allowed: boolean): void {
    if (!allowed) throw new VoiceError('nx.sta.voice.notAllowed');
  }
  /** The page may have just been opened by the command: the lists get a moment to arrive. */
  private async until(ready: () => boolean): Promise<void> {
    for (let waited = 0; !ready() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private pick<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private async teamNamed(spoken: unknown): Promise<CrmTeam> {
    await this.until(() => this.state.teams().length > 0);
    return this.pick(this.state.teams(), t => t.name, spoken);
  }
  private async usersReady(): Promise<void> {
    await this.until(() => this.state.users().length > 0);
  }
  private expand(teamId: string): void {
    if (!this.isExpanded(teamId)) this.toggleAccordion(teamId);
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Create a team (called X)": the form, with the name filled in when one was said; the user picks the lead and saves. */
    'teams.form': name => {
      this.need(this.canCreate());
      if (!this.showCreateForm()) this.toggleCreateForm();
      if (name) this.newTeamName = String(name);
    },
    /** "Create a team called X led by Y": saved through the form's own button. */
    'teams.create': async (name, lead) => {
      this.need(this.canCreate());
      await this.usersReady();
      const leadUser = this.pick(this.getAvailableLeads(), u => u.displayName, lead);
      if (!this.showCreateForm()) this.toggleCreateForm();
      this.newTeamName = String(name);
      this.newTeamLeadId = leadUser.id;
      this.saveTeam();
    },
    'teams.form.save': () => {
      this.need(this.canCreate());
      if (!this.showCreateForm()) throw new VoiceError('nx.sta.voice.noForm');
      if (!this.newTeamName.trim() || !this.newTeamLeadId) throw new VoiceError('nx.sta.voice.formIncomplete');
      this.saveTeam();
    },
    'teams.form.cancel': () => this.closeCreateForm(),
    'teams.members': async (name, open) => {
      const team = await this.teamNamed(name);
      if (this.isExpanded(team.id) !== (open !== false)) this.toggleAccordion(team.id);
    },
    'teams.member.add': async (user, name) => {
      this.need(this.canWrite());
      const team = await this.teamNamed(name);
      await this.usersReady();
      const member = this.pick(this.state.users().filter(u => u.isActive && !team.memberUserIds.includes(u.id)), u => u.displayName, user);
      this.expand(team.id);
      this.addMember(team.id, member.id);
    },
    'teams.member.remove': async (user, name) => {
      this.need(this.canWrite());
      const team = await this.teamNamed(name);
      await this.usersReady();
      // The lead is handed over, not removed: the list offers no remove button for them either.
      const member = this.pick(this.state.users().filter(u => team.memberUserIds.includes(u.id) && u.id !== team.leadUserId), u => u.displayName, user);
      this.expand(team.id);
      this.removeMember(team.id, member.id);
      if (this.memberErrorTeamId() === team.id) throw new VoiceError('nx.voice.failed');
    },
    /** "Make Y the lead of team X": what the transfer selector does, among the team's members. */
    'teams.lead': async (name, user) => {
      this.need(this.canWrite());
      const team = await this.teamNamed(name);
      await this.usersReady();
      const member = this.pick(this.state.users().filter(u => team.memberUserIds.includes(u.id) && u.id !== team.leadUserId), u => u.displayName, user);
      this.expand(team.id);
      this.startTransferLead(team.id);
      try {
        this.state.updateTeam(team.id, { leadUserId: member.id });
        this.cancelTransferLead();
      } catch (err: unknown) {
        this.leadTransferError.set(errorMessage(err, this.i18n.t('teams.transferFailed')));
        throw new VoiceError('nx.voice.failed');
      }
    },
    /** Opens the confirmation dialog; the team is deleted when the user confirms there. */
    'teams.delete': async name => { this.need(this.canDelete()); this.openDeleteModal(await this.teamNamed(name)); },
    'teams.delete.confirm': () => {
      this.need(this.canDelete());
      if (!this.teamToDelete()) throw new VoiceError('nx.sta.voice.nothingPending');
      this.deleteConfirm();
    },
    'teams.delete.cancel': () => this.cancelDelete(),
  }));
}
