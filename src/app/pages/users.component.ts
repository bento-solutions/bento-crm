import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CrmStateService, CrmUser, RoleId } from '../services/crm-state.service';
import { ToastService } from '../services/toast.service';
import { InvitationDto, InvitationRole, InvitationStatus } from '../core/services/invitation-api.service';
import { RoleBadgeComponent } from '../shared/role-badge.component';
import { errorMessage } from '../shared/error-message.util';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from '../kit/page.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { ToggleComponent } from '../kit/toggle.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const ROLE_IDS: RoleId[] = ['admin', 'manager', 'salesperson', 'support', 'viewer'];

/**
 * Settings → Users: invitations (send, edit, resend, revoke, copy link), the user list with its
 * filters, editing a user, changing a role and deactivating an account. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-users',
  imports: [FormsModule, RouterLink, TranslatePipe, RoleBadgeComponent, PageComponent, AvatarComponent, IconComponent, PaginatorComponent, ToggleComponent, EmptyStateComponent],
  template: `
    <app-page [label]="'nx.set.users' | translate" [figure]="'' + state.users().length" [trailing]="heroTrailing()"
      [action]="canWrite() ? ('nx.sta.users.invite' | translate) : ''" (act)="openAddPanel()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.sta.users.subtitle' | translate }}</p>

      <div class="grid gap-2">
        <!-- Invite / edit user / edit invitation: one form, three modes. -->
        @if (showAddPanel()) {
          <section class="card px-5 py-4">
            <h2 class="card-title">{{ panelTitle() }}</h2>
            @if (!editingUser() && !editingInvitation()) {
              <p class="mt-1 text-[12px] text-secondary">{{ 'nx.sta.users.inviteHint' | translate }}</p>
            }
            <div class="mt-3 grid gap-3 min-[768px]:grid-cols-2">
              <label><span class="field-label">{{ 'nx.sta.users.displayName' | translate }}{{ isInviteMode() ? '' : ' *' }}</span>
                <input class="field" type="text" [(ngModel)]="formDisplayName" [placeholder]="'nx.sta.users.displayNamePlaceholder' | translate" /></label>
              <label><span class="field-label">{{ 'nx.sta.users.email' | translate }} *</span>
                <input class="field" type="email" dir="ltr" [(ngModel)]="formEmail" [disabled]="!!editingUser() || !!editingInvitation()"
                  [placeholder]="'nx.sta.users.emailPlaceholder' | translate" /></label>
              <label><span class="field-label">{{ 'nx.sta.users.jobTitle' | translate }}</span>
                <input class="field" type="text" [(ngModel)]="formJobTitle" [placeholder]="'nx.sta.users.jobTitlePlaceholder' | translate" /></label>
              <!-- Hidden when inviting: an invitation carries no phone number (the invitee supplies
                   their own on the acceptance form), so a value typed here would be discarded. -->
              <label [hidden]="isInviteMode()"><span class="field-label">{{ 'nx.sta.users.phone' | translate }}</span>
                <input class="field" type="text" dir="ltr" [(ngModel)]="formPhone" [placeholder]="'nx.sta.users.phonePlaceholder' | translate" /></label>
              <label><span class="field-label">{{ 'profile.systemRole' | translate }}</span>
                <select class="field" [(ngModel)]="formRoleId">
                  @for (r of roleIds; track r) { <option [value]="r">{{ 'roles.' + r | translate }}</option> }
                </select></label>
              <label><span class="field-label">{{ 'nx.sta.users.teamAssignment' | translate }}</span>
                <select class="field" [(ngModel)]="formTeamId">
                  <option value="">{{ 'nx.sta.unassigned' | translate }}</option>
                  @for (team of state.teams(); track team.id) {
                    <option [value]="team.id">{{ team.name }} ({{ 'nx.e.department.' + team.department | translate }})</option>
                  }
                </select></label>
            </div>
            <div class="mt-4 flex justify-end gap-1">
              <button type="button" class="btn btn-white" (click)="closeAddPanel()">{{ 'nx.common.cancel' | translate }}</button>
              <button type="button" class="btn btn-black" (click)="saveUser()" [disabled]="!canSubmit()">{{ submitLabel() }}</button>
            </div>
          </section>
        }

        <!-- Invitations. Only rendered when there are any, so an organization that never
             invites anyone doesn't carry a permanently empty table. -->
        @if (canRead() && visibleInvitations().length > 0) {
          <section class="card px-3 py-4">
            <div class="flex flex-wrap items-center justify-between gap-3 px-2 pb-3">
              <div class="flex items-center gap-2">
                <app-icon name="mail" [size]="18" class="text-secondary" />
                <h2 class="card-title">{{ 'nx.sta.users.invitations' | translate }}</h2>
                <span class="chip chip-neutral num">{{ 'nx.sta.users.pendingN' | translate: { n: pendingCount() } }}</span>
              </div>
              <div class="flex items-center gap-2 text-[13px] text-secondary">
                <app-toggle [checked]="showResolvedInvitations()" (checkedChange)="showResolvedInvitations.set($event)" [label]="'nx.sta.users.showResolved' | translate" />
                <span aria-hidden="true">{{ 'nx.sta.users.showResolved' | translate }}</span>
              </div>
            </div>
            <div class="hscroll">
              <table class="ptable min-w-[900px]">
                <thead><tr>
                  <th>{{ 'nx.col.email' | translate }}</th>
                  <th>{{ 'nx.sta.users.preRole' | translate }}</th>
                  <th>{{ 'nx.sta.team' | translate }}</th>
                  <th>{{ 'nx.col.status' | translate }}</th>
                  <th>{{ 'nx.sta.users.invitedBy' | translate }}</th>
                  <th class="text-end">{{ 'nx.p.col.actions' | translate }}</th>
                </tr></thead>
                <tbody>
                  @for (invite of visibleInvitations(); track invite.id) {
                    <tr>
                      <td class="whitespace-nowrap">
                        <span class="block font-medium" dir="ltr">{{ invite.email }}</span>
                        @if (invite.display_name) { <span class="block text-[12px] text-secondary">{{ invite.display_name }}</span> }
                      </td>
                      <td class="whitespace-nowrap"><app-role-badge [roleId]="roleIdOf(invite)" /></td>
                      <td class="t-muted whitespace-nowrap">{{ getTeamName(invite.team_id) }}</td>
                      <td class="whitespace-nowrap">
                        <span class="chip" [class]="invitationStatusClass(invite.status)">{{ invitationStatusLabel(invite.status) }}</span>
                        <span class="mt-1 block text-[12px] text-secondary">{{ invitationSubtext(invite) }}</span>
                      </td>
                      <td class="t-muted whitespace-nowrap">{{ invite.invited_by_name || '—' }}</td>
                      <td class="whitespace-nowrap text-end">
                        @if (canWrite() && isOutstanding(invite)) {
                          <div class="flex items-center justify-end gap-1">
                            <!-- The server only sends the link to someone who could have sent this invitation. -->
                            @if (invitationLink(invite)) {
                              <button type="button" class="btn btn-white btn-sm" (click)="copyInvitationLink(invite)" [attr.title]="'nx.sta.users.copyLinkTitle' | translate">
                                <app-icon name="content_copy" [size]="14" />{{ (copiedInviteId() === invite.id ? 'nx.sta.users.copied' : 'nx.sta.users.copyLink') | translate }}
                              </button>
                            }
                            <button type="button" class="btn btn-white btn-sm" (click)="editInvitation(invite)">{{ 'nx.sta.edit' | translate }}</button>
                            <button type="button" class="btn btn-white btn-sm" (click)="resendInvitation(invite.id)">{{ 'nx.sta.users.resend' | translate }}</button>
                            @if (revokeConfirmId() === invite.id) {
                              <button type="button" class="btn btn-black btn-sm" (click)="executeRevoke(invite.id)">{{ 'nx.sta.users.confirmRevoke' | translate }}</button>
                              <button type="button" class="btn btn-ghost btn-sm" (click)="revokeConfirmId.set(null)">{{ 'nx.common.cancel' | translate }}</button>
                            } @else {
                              <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="revokeConfirmId.set(invite.id)">{{ 'nx.sta.users.revoke' | translate }}</button>
                            }
                          </div>
                        } @else {
                          <span class="text-faint">—</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        <!-- Users: filters and list -->
        <section class="card px-3 py-4">
          <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
            <input class="field w-64 max-w-full" type="search" [ngModel]="searchTerm()" (ngModelChange)="searchTerm.set($event)"
              [placeholder]="'nx.sta.users.searchPlaceholder' | translate" [attr.aria-label]="'nx.sta.users.searchLabel' | translate" />
            <select class="field w-auto min-w-[150px]" [ngModel]="selectedRole()" (ngModelChange)="selectedRole.set($event)" [attr.aria-label]="'nx.sta.users.filterRole' | translate">
              <option value="all">{{ 'nx.sta.users.allRoles' | translate }}</option>
              @for (r of roleIds; track r) { <option [value]="r">{{ 'roles.' + r | translate }}</option> }
            </select>
            <select class="field w-auto min-w-[150px]" [ngModel]="selectedTeam()" (ngModelChange)="selectedTeam.set($event)" [attr.aria-label]="'nx.sta.users.filterTeam' | translate">
              <option value="all">{{ 'nx.sta.users.allTeams' | translate }}</option>
              <option value="unassigned">{{ 'nx.sta.unassigned' | translate }}</option>
              @for (t of state.teams(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }
            </select>
            <div class="ms-auto flex items-center gap-2 text-[13px] text-secondary">
              <app-toggle [checked]="showInactive()" (checkedChange)="showInactive.set($event)" [label]="'nx.sta.users.showInactive' | translate" />
              <span aria-hidden="true">{{ 'nx.sta.users.showInactive' | translate }}</span>
            </div>
          </div>

          <div class="hscroll">
            <table class="ptable min-w-[860px]">
              <thead><tr>
                <th>{{ 'nx.sta.users.details' | translate }}</th>
                <th>{{ 'nx.col.email' | translate }}</th>
                <th>{{ 'profile.systemRole' | translate }}</th>
                <th>{{ 'nx.sta.team' | translate }}</th>
                <th>{{ 'nx.col.status' | translate }}</th>
                <th class="text-end">{{ 'nx.p.col.actions' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (user of paginatedUsers(); track user.id) {
                  <tr>
                    <td class="whitespace-nowrap">
                      <div class="flex items-center gap-3">
                        <a [routerLink]="['/settings/users', user.id]" [attr.aria-label]="user.displayName"><app-avatar [name]="user.displayName" [size]="36" /></a>
                        <div>
                          <a [routerLink]="['/settings/users', user.id]" class="block font-semibold hover:underline">{{ user.displayName }}</a>
                          <span class="block text-[12px] text-secondary">{{ user.jobTitle || ('users.noTitle' | translate) }}</span>
                        </div>
                      </div>
                    </td>
                    <td class="t-muted whitespace-nowrap" dir="ltr">{{ user.email }}</td>
                    <td class="whitespace-nowrap">
                      @if (editingRoleIdUserId() === user.id) {
                        <select class="field h-9 w-auto" [value]="user.roleId" (change)="changeUserRole(user.id, $event)" (blur)="cancelRoleEdit()" (keydown.esc)="cancelRoleEdit()"
                          [attr.aria-label]="'nx.sta.users.changeRole' | translate">
                          @for (r of roleIds; track r) { <option [value]="r" [selected]="r === user.roleId">{{ 'roles.' + r | translate }}</option> }
                        </select>
                        @if (roleErrorUserId() === user.id) { <p class="field-error mt-1">{{ roleErrorMessage() }}</p> }
                      } @else {
                        <app-role-badge [roleId]="user.roleId" />
                      }
                    </td>
                    <td class="t-muted whitespace-nowrap">{{ getTeamName(user.teamId) }}</td>
                    <td class="whitespace-nowrap">
                      <span class="chip" [class]="user.isActive ? 'chip-pos' : 'chip-neutral'">{{ (user.isActive ? 'profile.active' : 'profile.inactive') | translate }}</span>
                    </td>
                    <td class="whitespace-nowrap text-end">
                      @if (canWrite()) {
                        <div class="flex items-center justify-end gap-1">
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="editUser(user)"
                            [attr.title]="'nx.sta.users.editDetails' | translate" [attr.aria-label]="'nx.sta.users.editDetailsOf' | translate: { name: user.displayName }">
                            <app-icon name="edit" [size]="16" /></button>
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="startRoleEdit(user.id)"
                            [attr.title]="'nx.sta.users.changeRole' | translate" [attr.aria-label]="'nx.sta.users.changeRoleOf' | translate: { name: user.displayName }">
                            <app-icon name="swap_horiz" [size]="16" /></button>
                          @if (user.isActive && user.id !== state.currentUserId()) {
                            <button type="button" class="btn btn-icon btn-sm w-8 bg-neg-bg text-neg" (click)="confirmDeactivate(user.id)"
                              [attr.title]="'nx.sta.deactivate' | translate" [attr.aria-label]="'nx.sta.users.deactivateOf' | translate: { name: user.displayName }">
                              <app-icon name="block" [size]="16" /></button>
                          }
                        </div>
                      }
                    </td>
                  </tr>

                  <!-- Inline deactivation confirmation -->
                  @if (deactivateConfirmUserId() === user.id) {
                    <tr>
                      <td colspan="6">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                          <div class="flex items-center gap-2 text-[13px] font-semibold">
                            <app-icon name="warning" [size]="18" class="text-danger" />
                            <span>{{ 'nx.sta.users.deactivateConfirm' | translate: { name: user.displayName } }}</span>
                          </div>
                          <div class="flex items-center gap-1">
                            @if (deactivateErrorMessage()) { <span class="field-error me-2">{{ deactivateErrorMessage() }}</span> }
                            <button type="button" class="btn btn-white btn-sm" (click)="cancelDeactivate()">{{ 'nx.common.cancel' | translate }}</button>
                            <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="executeDeactivate(user.id)">{{ 'nx.sta.confirmDeactivation' | translate }}</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  }
                } @empty {
                  <tr><td colspan="6">
                    <app-empty-state icon="group_off" [title]="'nx.sta.users.emptyTitle' | translate" [text]="'nx.sta.users.emptyText' | translate">
                      <button type="button" class="btn btn-white btn-sm" (click)="clearFilters()">{{ 'nx.sta.users.clearFilters' | translate }}</button>
                    </app-empty-state>
                  </td></tr>
                }
              </tbody>
            </table>
          </div>
          @if (filteredUsers().length > 0) {
            <app-paginator [total]="filteredUsers().length" [sizes]="pageSizes"
              [page]="usersPage() - 1" (pageChange)="usersPage.set($event + 1)"
              [size]="usersPageSize()" (sizeChange)="usersPageSize.set($event)" />
          }
        </section>
      </div>
    </app-page>
  `,
})
export class UsersComponent {
  state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private router = inject(Router);

  // Filters signals
  searchTerm = signal<string>('');
  selectedRole = signal<string>('all');
  selectedTeam = signal<string>('all');
  showInactive = signal<boolean>(false);

  // Add / Edit form signals. The panel serves three modes: inviting someone new, editing an
  // existing user, and editing a still-pending invitation.
  showAddPanel = signal<boolean>(false);
  editingUser = signal<CrmUser | null>(null);
  editingInvitation = signal<InvitationDto | null>(null);

  // Invitations
  showResolvedInvitations = signal<boolean>(false);
  revokeConfirmId = signal<string | null>(null);
  copiedInviteId = signal<string | null>(null);

  formDisplayName = '';
  formEmail = '';
  formJobTitle = '';
  formPhone = '';
  formRoleId: RoleId = 'viewer';
  formTeamId = '';

  // Interactivity signals
  editingRoleIdUserId = signal<string | null>(null);
  roleErrorUserId = signal<string | null>(null);
  roleErrorMessage = signal<string>('');

  deactivateConfirmUserId = signal<string | null>(null);
  deactivateErrorMessage = signal<string>('');

  constructor() {
    // Invitations are loaded here rather than eagerly at startup: they are only ever shown on
    // this page, and only to a user who can read them. The effect waits for the authority
    // check to become true, since the current user may still be hydrating when this runs.
    effect(() => {
      if (this.canRead() && !this.state.invitationsLoaded()) {
        this.state.loadInvitations();
      }
    });
  }

  canWrite(): boolean {
    return this.state.hasAuthority('USERS_WRITE');
  }

  canRead(): boolean {
    return this.state.hasAuthority('USERS_READ');
  }

  // Filter computation
  filteredUsers = computed(() => {
    let list = this.state.users();
    const query = this.searchTerm().toLowerCase().trim();
    const role = this.selectedRole();
    const team = this.selectedTeam();
    const activeOnly = !this.showInactive();

    // 1. Status Filter
    if (activeOnly) {
      list = list.filter(u => u.isActive);
    }

    // 2. Role Filter
    if (role !== 'all') {
      list = list.filter(u => u.roleId === role);
    }

    // 3. Team Filter
    if (team !== 'all') {
      if (team === 'unassigned') {
        list = list.filter(u => !u.teamId);
      } else {
        list = list.filter(u => u.teamId === team);
      }
    }

    // 4. Search Query Filter
    if (query) {
      list = list.filter(u =>
        u.displayName.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query)
      );
    }

    return list;
  });

  usersPage = signal(1);
  usersPageSize = signal(10);
  usersTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredUsers().length / this.usersPageSize())));
  paginatedUsers = computed(() => {
    const start = (this.usersPage() - 1) * this.usersPageSize();
    return this.filteredUsers().slice(start, start + this.usersPageSize());
  });

  // Actions
  clearFilters() {
    this.searchTerm.set('');
    this.selectedRole.set('all');
    this.selectedTeam.set('all');
    this.showInactive.set(false);
  }

  openAddPanel() {
    if (!this.canWrite()) return;
    this.editingUser.set(null);
    this.editingInvitation.set(null);
    this.formDisplayName = '';
    this.formEmail = '';
    this.formJobTitle = '';
    this.formPhone = '';
    this.formRoleId = 'viewer';
    this.formTeamId = '';
    this.showAddPanel.set(true);
  }

  editUser(user: CrmUser) {
    if (!this.canWrite()) return;
    this.editingUser.set(user);
    this.editingInvitation.set(null);
    this.formDisplayName = user.displayName;
    this.formEmail = user.email;
    this.formJobTitle = user.jobTitle || '';
    this.formPhone = user.phone || '';
    this.formRoleId = user.roleId;
    this.formTeamId = user.teamId || '';
    this.showAddPanel.set(true);
  }

  /** Reuses the same panel so changing a pending invite's role reads like editing a user. */
  editInvitation(invite: InvitationDto) {
    if (!this.canWrite()) return;
    this.editingUser.set(null);
    this.editingInvitation.set(invite);
    this.formDisplayName = invite.display_name || '';
    this.formEmail = invite.email;
    this.formJobTitle = invite.job_title || '';
    this.formPhone = '';
    this.formRoleId = this.roleIdOf(invite);
    this.formTeamId = invite.team_id || '';
    this.showAddPanel.set(true);
    this.revokeConfirmId.set(null);
  }

  closeAddPanel() {
    this.showAddPanel.set(false);
    this.editingUser.set(null);
    this.editingInvitation.set(null);
  }

  isInviteMode(): boolean {
    return !this.editingUser() && !this.editingInvitation();
  }

  panelTitle(): string {
    if (this.editingUser()) return this.i18n.t('nx.sta.users.editUserTitle');
    if (this.editingInvitation()) return this.i18n.t('nx.sta.users.editInvitationTitle');
    return this.i18n.t('nx.sta.users.inviteTitle');
  }

  submitLabel(): string {
    if (this.editingUser()) return this.i18n.t('nx.sta.saveChanges');
    if (this.editingInvitation()) return this.i18n.t('nx.sta.users.saveInvitation');
    return this.i18n.t('nx.sta.users.sendInvitation');
  }

  canSubmit(): boolean {
    // Inviting needs only an address -- the display name is a suggestion the invitee can
    // overwrite when they accept, so requiring it would block the common case of inviting
    // someone whose exact spelling you don't know.
    if (this.isInviteMode()) return !!this.formEmail.trim();
    return !!this.formDisplayName.trim() && !!this.formEmail.trim();
  }

  saveUser() {
    if (!this.canWrite()) return;
    const editMode = this.editingUser();
    if (editMode) {
      this.state.updateUser(editMode.id, {
        displayName: this.formDisplayName,
        jobTitle: this.formJobTitle,
        phone: this.formPhone,
        roleId: this.formRoleId,
        teamId: this.formTeamId || null
      });
      // Handle potential team memberships update
      const oldTeamId = editMode.teamId;
      const newTeamId = this.formTeamId;
      if (oldTeamId !== newTeamId) {
        if (oldTeamId) {
          try {
            this.state.removeTeamMember(oldTeamId, editMode.id);
          } catch {
            /* ignore removal errors */
          }
        }
        if (newTeamId) {
          this.state.addTeamMember(newTeamId, editMode.id);
        }
      }
    } else if (this.editingInvitation()) {
      this.state.updateInvitation(this.editingInvitation()!.id, {
        email: this.formEmail,
        roleId: this.formRoleId,
        teamId: this.formTeamId || null,
        displayName: this.formDisplayName,
        jobTitle: this.formJobTitle
      });
    } else {
      // Creating the account outright would mean generating a password nobody ever sees.
      // An invitation defers account creation until the invitee sets their own.
      this.state.inviteUser({
        email: this.formEmail,
        roleId: this.formRoleId,
        teamId: this.formTeamId || null,
        displayName: this.formDisplayName,
        jobTitle: this.formJobTitle
      });
    }
    this.closeAddPanel();
  }

  // ------------------------------------------------------------- invitations

  private static readonly ROLE_ID_BY_INVITATION_ROLE: Record<InvitationRole, RoleId> = {
    ADMIN: 'admin', MANAGER: 'manager', SALESPERSON: 'salesperson', SUPPORT: 'support', VIEWER: 'viewer'
  };

  roleIdOf(invite: InvitationDto): RoleId {
    return UsersComponent.ROLE_ID_BY_INVITATION_ROLE[invite.role] ?? 'viewer';
  }

  visibleInvitations = computed(() => {
    const list = this.state.invitations();
    if (this.showResolvedInvitations()) return list;
    return list.filter(i => i.status === 'PENDING' || i.status === 'EXPIRED');
  });

  pendingCount = computed(() => this.state.invitations().filter(i => i.status === 'PENDING').length);

  /** Only a live invitation can be resent, edited or revoked. */
  isOutstanding(invite: InvitationDto): boolean {
    return invite.status === 'PENDING' || invite.status === 'EXPIRED';
  }

  invitationStatusLabel(status: InvitationStatus): string {
    switch (status) {
      case 'PENDING':
      case 'ACCEPTED':
      case 'REVOKED':
      case 'EXPIRED': return this.i18n.t('nx.e.invitationStatus.' + status);
      default: return status;
    }
  }

  invitationStatusClass(status: InvitationStatus): string {
    switch (status) {
      case 'ACCEPTED': return 'chip-pos';
      case 'PENDING': return 'chip-neutral text-conf-mid';
      case 'EXPIRED': return 'chip-neutral';
      case 'REVOKED': return 'chip-neutral';
      default: return 'chip-neutral';
    }
  }

  /** The line under the badge: whichever date actually explains the current status. */
  invitationSubtext(invite: InvitationDto): string {
    if (invite.status === 'ACCEPTED' && invite.accepted_at) {
      return this.i18n.t('nx.sta.users.inv.joined', { date: this.formatDate(invite.accepted_at) });
    }
    if (invite.status === 'REVOKED' && invite.revoked_at) {
      return this.i18n.t('nx.sta.users.inv.revoked', { date: this.formatDate(invite.revoked_at) });
    }
    if (invite.status === 'EXPIRED') {
      return this.i18n.t('nx.sta.users.inv.expired', { date: this.formatDate(invite.expires_at) });
    }
    const sent = invite.send_count > 1 ? ' · ' + this.i18n.t('nx.sta.users.inv.sent', { n: invite.send_count }) : '';
    return this.i18n.t('nx.sta.users.inv.expires', { date: this.formatDate(invite.expires_at) }) + sent;
  }

  private formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /** The link to pass on, or null when the server kept it from this user. */
  invitationLink(invite: InvitationDto): string | null {
    return invite.invitation_url || (invite.token ? `${window.location.origin}/invite/accept?token=${invite.token}` : null);
  }

  copyInvitationLink(invite: InvitationDto) {
    const link = this.invitationLink(invite);
    if (link) {
      navigator.clipboard.writeText(link).then(() => {
        this.copiedInviteId.set(invite.id);
        this.toast.show(this.i18n.t('nx.sta.users.linkCopied'), { type: 'success' });
        setTimeout(() => {
          if (this.copiedInviteId() === invite.id) {
            this.copiedInviteId.set(null);
          }
        }, 2500);
      }).catch(() => {
        this.toast.show(this.i18n.t('nx.sta.users.linkCopyFailed'), { type: 'error' });
      });
    }
  }

  resendInvitation(id: string) {
    if (!this.canWrite()) return;
    this.state.resendInvitation(id);
    this.revokeConfirmId.set(null);
  }

  executeRevoke(id: string) {
    if (!this.canWrite()) return;
    this.state.revokeInvitation(id);
    this.revokeConfirmId.set(null);
  }

  // Inline role editing
  startRoleEdit(userId: string) {
    if (!this.canWrite()) return;
    this.editingRoleIdUserId.set(userId);
    this.roleErrorUserId.set(null);
    this.roleErrorMessage.set('');
  }

  changeUserRole(userId: string, event: Event) {
    const val = (event.target as HTMLSelectElement).value as RoleId;
    try {
      this.state.updateUserRole(userId, val);
      this.cancelRoleEdit();
    } catch (err: unknown) {
      this.roleErrorUserId.set(userId);
      this.roleErrorMessage.set(errorMessage(err, this.i18n.t('users.operationFailed')));
    }
  }

  cancelRoleEdit() {
    this.editingRoleIdUserId.set(null);
  }

  // Deactivation
  confirmDeactivate(userId: string) {
    if (!this.canWrite()) return;
    this.deactivateConfirmUserId.set(userId);
    this.deactivateErrorMessage.set('');
  }

  executeDeactivate(userId: string) {
    try {
      this.state.deactivateUser(userId);
      this.cancelDeactivate();
    } catch (err: unknown) {
      this.deactivateErrorMessage.set(errorMessage(err, this.i18n.t('users.deactivationFailed')));
    }
  }

  cancelDeactivate() {
    this.deactivateConfirmUserId.set(null);
    this.deactivateErrorMessage.set('');
  }

  // Getters
  getTeamName(teamId: string | null): string {
    if (!teamId) return '—';
    return this.state.teams().find(t => t.id === teamId)?.name || '—';
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected readonly roleIds = ROLE_IDS;
  protected readonly pageSizes = [10, 25, 50];
  /** Grey part of the hero figure: how many of the accounts are active. */
  protected heroTrailing(): string {
    return this.state.users().length ? ' ' + this.i18n.t('nx.sta.users.activeN', { n: this.state.activeUsers().length }) : '';
  }

  // Voice commands of this page (voice/commands/admin.commands.ts) act through these.
  private needWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.sta.voice.notAllowed');
  }
  /** The page may have just been opened by the command: the lists get a moment to arrive. */
  private async until(ready: () => boolean): Promise<void> {
    for (let waited = 0; !ready() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private notFound(spoken: unknown): VoiceError {
    return new VoiceError('nx.voice.notFound', { name: String(spoken) });
  }
  private async userNamed(spoken: unknown): Promise<CrmUser> {
    await this.until(() => this.state.users().length > 0);
    const wanted = normalize(String(spoken));
    const list = this.state.users();
    const hit = list.find(u => normalize(u.displayName) === wanted) ?? list.find(u => normalize(u.displayName).includes(wanted))
      ?? list.find(u => normalize(u.email).includes(wanted));
    if (!hit) throw this.notFound(spoken);
    return hit;
  }
  /** A live invitation by the invitee's name or address. */
  private async invitationNamed(spoken: unknown): Promise<InvitationDto> {
    await this.until(() => this.state.invitationsLoaded());
    const wanted = normalize(String(spoken));
    const list = this.state.invitations().filter(i => this.isOutstanding(i));
    const hit = list.find(i => normalize(i.display_name ?? '') === wanted || normalize(i.email) === wanted)
      ?? list.find(i => normalize(i.display_name ?? '').includes(wanted) || normalize(i.email).includes(wanted));
    if (!hit) throw this.notFound(spoken);
    return hit;
  }
  /** A team by its name; '' for "unassigned / no team". */
  private async teamIdNamed(spoken: unknown): Promise<string> {
    await this.until(() => this.state.teams().length > 0);
    const wanted = normalize(String(spoken));
    const list = this.state.teams();
    const hit = list.find(t => normalize(t.name) === wanted) ?? list.find(t => normalize(t.name).includes(wanted));
    if (!hit) throw this.notFound(spoken);
    return hit.id;
  }
  private roleSaid(role: unknown): RoleId {
    const id = String(role) as RoleId;
    if (!ROLE_IDS.includes(id)) throw this.notFound(role);
    return id;
  }
  private needForm(): void {
    if (!this.showAddPanel()) throw new VoiceError('nx.sta.voice.noForm');
  }
  /** Narrows the list to one user so the row (and what opens in it) is on screen. */
  private showRow(user: CrmUser): void {
    if (!user.isActive) this.showInactive.set(true);
    this.selectedRole.set('all');
    this.selectedTeam.set('all');
    this.searchTerm.set(user.displayName);
    this.usersPage.set(1);
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Invite a user (called X)": the invitation form, with the name filled in when one was said; the user types the address and sends. */
    'users.invite.form': name => {
      this.needWrite();
      this.openAddPanel();
      if (name) this.formDisplayName = String(name);
    },
    'users.edit': async name => { this.needWrite(); this.editUser(await this.userNamed(name)); },
    'users.open': async name => { await this.router.navigate(['/settings/users', (await this.userNamed(name)).id]); },
    /** "Make X a manager": what the role selector of the row does. */
    'users.role': async (name, role) => {
      this.needWrite();
      const user = await this.userNamed(name);
      const roleId = this.roleSaid(role);
      this.showRow(user);
      this.startRoleEdit(user.id);
      try {
        this.state.updateUserRole(user.id, roleId);
        this.cancelRoleEdit();
      } catch (err: unknown) {
        this.roleErrorUserId.set(user.id);
        this.roleErrorMessage.set(errorMessage(err, this.i18n.t('users.operationFailed')));
        throw new VoiceError('nx.voice.failed');
      }
    },
    /** Opens the row's own confirmation; the account is deactivated when the user confirms there (or says "confirm the deactivation"). */
    'users.deactivate': async name => {
      this.needWrite();
      const user = await this.userNamed(name);
      if (!user.isActive || user.id === this.state.currentUserId()) throw new VoiceError('nx.sta.voice.cannotDeactivate', { name: user.displayName });
      this.showRow(user);
      this.confirmDeactivate(user.id);
    },
    'users.deactivate.confirm': () => {
      this.needWrite();
      const id = this.deactivateConfirmUserId();
      if (!id) throw new VoiceError('nx.sta.voice.nothingPending');
      this.executeDeactivate(id);
    },
    'users.deactivate.cancel': () => this.cancelDeactivate(),
    'users.search': query => { this.searchTerm.set(String(query ?? '')); this.usersPage.set(1); },
    'users.filter.role': role => { this.selectedRole.set(role === 'all' ? 'all' : this.roleSaid(role)); this.usersPage.set(1); },
    'users.filter.team': async name => {
      this.selectedTeam.set(name === 'all' || name === 'unassigned' ? name : await this.teamIdNamed(name));
      this.usersPage.set(1);
    },
    'users.inactive': show => { this.showInactive.set(show === true); this.usersPage.set(1); },
    'users.filter.clear': () => { this.clearFilters(); this.usersPage.set(1); },
    // The form that is open (invitation, user or pending invitation).
    'users.form.role': role => { this.needForm(); this.formRoleId = this.roleSaid(role); },
    'users.form.team': async name => { this.needForm(); this.formTeamId = name === 'unassigned' ? '' : await this.teamIdNamed(name); },
    'users.form.save': () => {
      this.needWrite();
      this.needForm();
      if (!this.canSubmit()) throw new VoiceError('nx.sta.voice.formIncomplete');
      this.saveUser();
    },
    'users.form.cancel': () => this.closeAddPanel(),
    // Invitations.
    'users.invitation.edit': async name => { this.needWrite(); this.editInvitation(await this.invitationNamed(name)); },
    'users.invitation.resend': async name => { this.needWrite(); this.resendInvitation((await this.invitationNamed(name)).id); },
    'users.invitation.revoke': async name => { this.needWrite(); this.executeRevoke((await this.invitationNamed(name)).id); },
    'users.invitation.copy': async name => {
      this.needWrite();
      const invite = await this.invitationNamed(name);
      if (!this.invitationLink(invite)) throw new VoiceError('nx.sta.voice.notAllowed');
      this.copyInvitationLink(invite);
    },
    'users.invitations.resolved': show => this.showResolvedInvitations.set(show === true),
  }));
}
