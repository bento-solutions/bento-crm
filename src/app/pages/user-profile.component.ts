import { Component, DestroyRef, inject, signal, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, CrmUser, RoleId } from '../services/crm-state.service';
import { RoleBadgeComponent } from '../shared/role-badge.component';
import { errorMessage } from '../shared/error-message.util';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';
import { ToggleComponent } from '../kit/toggle.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { AuthApiService } from '../core/services/auth-api.service';

const ROLE_IDS: RoleId[] = ['admin', 'manager', 'salesperson', 'support', 'viewer'];
const THEMES: CrmUser['preferences']['theme'][] = ['light', 'dark', 'system'];
type NotifyKey = 'notifyOnLeadAssign' | 'notifyOnDealUpdate' | 'notifyOnMention';

/**
 * A user's profile: /profile for the signed-in user, /settings/users/:userId for anyone else.
 * Identity (name, job title, phone), role and team, notification / appearance / language
 * preferences, collaboration groups, activity and deactivation. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-user-profile',
  imports: [FormsModule, RouterLink, DatePipe, TranslatePipe, RoleBadgeComponent, PageComponent, SegmentedComponent, AvatarComponent, IconComponent, ToggleComponent, EmptyStateComponent],
  template: `
    <app-page [label]="(isOwnProfile() ? 'nx.sta.profile.mine' : 'nx.sta.profile.user') | translate" [figure]="heroFigure()" [trailing]="heroTrailing()">
      <p class="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-secondary">
        @if (!isOwnProfile()) {
          <a routerLink="/settings/users" class="btn btn-white btn-sm">
            <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" />{{ 'nx.set.users' | translate }}
          </a>
        }
        <span>{{ (isOwnProfile() ? 'nx.sta.profile.mineSubtitle' : 'nx.sta.profile.userSubtitle') | translate }}</span>
      </p>

      @if (user(); as u) {
        <div class="grid gap-2">
          <!-- Identity -->
          <section class="card px-5 py-4">
            <div class="flex items-start justify-between gap-3">
              <div class="flex min-w-0 flex-col items-center gap-4 min-[640px]:flex-row min-[640px]:items-start">
                <app-avatar [name]="u.displayName" [size]="56" />
                <div class="min-w-0 text-center min-[640px]:text-start">
                  <div class="flex flex-wrap items-center justify-center gap-2 min-[640px]:justify-start">
                    @if (isEditingName()) {
                      <input class="field h-9 w-56" [(ngModel)]="editName" [attr.aria-label]="'nx.sta.users.displayName' | translate" (keydown.enter)="toggleEditName()" />
                    } @else {
                      <h2 class="text-[18px] font-medium" data-record-title>{{ u.displayName }}</h2>
                    }
                    @if (canEdit()) {
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleEditName()"
                        [attr.aria-label]="(isEditingName() ? 'nx.sta.profile.saveName' : 'nx.sta.profile.editName') | translate">
                        <app-icon [name]="isEditingName() ? 'check' : 'edit'" [size]="16" /></button>
                    }
                  </div>

                  <div class="mt-1 flex flex-wrap items-center justify-center gap-2 min-[640px]:justify-start">
                    @if (isEditingJobTitle()) {
                      <input class="field h-9 w-56" [(ngModel)]="editJobTitle" [attr.aria-label]="'nx.sta.users.jobTitle' | translate" (keydown.enter)="toggleEditJobTitle()" />
                    } @else {
                      <span class="text-[14px] text-secondary">{{ u.jobTitle || ('profile.noJobTitle' | translate) }}</span>
                    }
                    @if (canEdit()) {
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleEditJobTitle()"
                        [attr.aria-label]="(isEditingJobTitle() ? 'nx.sta.profile.saveJobTitle' : 'nx.sta.profile.editJobTitle') | translate">
                        <app-icon [name]="isEditingJobTitle() ? 'check' : 'edit'" [size]="16" /></button>
                    }
                  </div>

                  <p class="mt-1.5 text-[12px] text-secondary">{{ 'nx.sta.idLabel' | translate }} <span dir="ltr">{{ u.id }}</span></p>
                </div>
              </div>
              <span class="chip flex-none" [class]="u.isActive ? 'chip-pos' : 'chip-neutral'">{{ (u.isActive ? 'profile.active' : 'profile.inactive') | translate }}</span>
            </div>

            <div class="mt-4 grid gap-4 border-t border-line pt-4 min-[640px]:grid-cols-2">
              <div>
                <p class="field-label">{{ 'nx.col.email' | translate }} ({{ 'profile.immutable' | translate }})</p>
                <p class="text-[14px] font-semibold" dir="ltr">{{ u.email }}</p>
              </div>
              <div>
                <div class="mb-1.5 flex items-center gap-1.5">
                  <span class="text-[12px] font-medium text-secondary">{{ 'profile.phone' | translate }}</span>
                  @if (canEdit()) {
                    <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleEditPhone()"
                      [attr.aria-label]="(isEditingPhone() ? 'nx.sta.profile.savePhone' : 'nx.sta.profile.editPhone') | translate">
                      <app-icon [name]="isEditingPhone() ? 'check' : 'edit'" [size]="16" /></button>
                  }
                </div>
                @if (isEditingPhone()) {
                  <input class="field max-w-[320px]" dir="ltr" [(ngModel)]="editPhone" [attr.aria-label]="'profile.phone' | translate" (keydown.enter)="toggleEditPhone()" />
                } @else {
                  <p class="text-[14px] font-semibold" dir="ltr">{{ u.phone || '—' }}</p>
                }
              </div>
            </div>
          </section>

          <app-segmented class="max-w-[560px]" [options]="segments()" [value]="profileTab()" (valueChange)="profileTab.set($event)" />

          @if (profileTab() === 'profile') {
            <section class="card px-5 py-4">
              <h2 class="card-title">{{ 'profile.roleTeam' | translate }}</h2>
              <div class="mt-3 grid gap-6 min-[640px]:grid-cols-2">
                <div>
                  @if (isAdmin()) {
                    <label class="field-label" for="profile-role">{{ 'profile.systemRole' | translate }}</label>
                    <select id="profile-role" class="field max-w-[320px]" [value]="u.roleId" (change)="updateUserRole(u.id, $event)">
                      @for (r of roleIds; track r) { <option [value]="r" [selected]="r === u.roleId">{{ 'roles.' + r | translate }}</option> }
                    </select>
                    @if (roleError()) { <p class="field-error mt-1">{{ roleError() }}</p> }
                  } @else {
                    <p class="field-label">{{ 'profile.systemRole' | translate }}</p>
                    <app-role-badge [roleId]="u.roleId" />
                  }
                </div>
                <div>
                  <p class="field-label">{{ 'profile.teamLink' | translate }}</p>
                  @if (u.teamId) {
                    <a routerLink="/settings/teams" class="btn btn-white btn-sm"><app-icon name="groups" [size]="16" />{{ getTeamName(u.teamId) }}</a>
                  } @else {
                    <span class="text-[13px] font-semibold text-secondary">— {{ 'nx.sta.unassigned' | translate }}</span>
                  }
                </div>
              </div>
            </section>
          }

          @if (profileTab() === 'preferences') {
            <section class="card px-5 py-4">
              <h2 class="card-title">{{ 'profile.notificationPrefs' | translate }}</h2>
              <div class="mt-3 grid max-w-[480px] gap-2">
                @for (p of notifyRows; track p.key) {
                  <div class="tile flex items-center justify-between gap-3 px-3 py-2.5">
                    <div aria-hidden="true">
                      <span class="block text-[13px] font-semibold">{{ p.label | translate }}</span>
                      <span class="block text-[12px] text-secondary">{{ p.hint | translate }}</span>
                    </div>
                    <app-toggle [checked]="u.preferences[p.key]" (checkedChange)="togglePreference(u, p.key)" [label]="p.label | translate" />
                  </div>
                }
              </div>

              <div class="mt-4 border-t border-line pt-4">
                <label class="field-label" for="profile-theme">{{ 'nx.sta.profile.appearance' | translate }}</label>
                <select id="profile-theme" class="field max-w-[320px]" [value]="u.preferences.theme" (change)="changeTheme(u, $event)">
                  @for (t of themes; track t) { <option [value]="t" [selected]="t === u.preferences.theme">{{ 'nx.e.theme.' + t | translate }}</option> }
                </select>
              </div>

              <div class="mt-4 border-t border-line pt-4">
                <label class="field-label" for="profile-language">{{ 'profile.interfaceLanguage' | translate }}</label>
                <select id="profile-language" class="field max-w-[320px]" [value]="u.preferences.language" (change)="changeLanguage(u, $event)">
                  @for (lang of translation.availableLanguages; track lang.code) {
                    <option [value]="lang.code" [selected]="lang.code === u.preferences.language">{{ lang.nativeLabel }} ({{ lang.code }})</option>
                  }
                </select>
              </div>
            </section>
          }

          @if (profileTab() === 'groups') {
            <section class="card px-5 py-4">
              <div class="flex items-center gap-2">
                <h2 class="card-title">{{ 'nx.sta.profile.groups' | translate }}</h2>
                <span class="chip chip-neutral num">{{ getUserGroups(u.id).length }}</span>
              </div>
              <div class="mt-3 flex flex-wrap gap-1.5">
                @for (grp of getUserGroups(u.id); track grp.id) {
                  <a [routerLink]="['/groups']" [queryParams]="{ groupId: grp.id }" class="btn btn-white btn-sm"># {{ grp.name }}</a>
                } @empty {
                  <span class="text-[13px] text-secondary">{{ 'nx.sta.profile.noGroups' | translate }}</span>
                }
              </div>
            </section>
          }

          @if (profileTab() === 'security' && isOwnProfile()) {
            <!-- The account's password and sessions, and this organization's membership (bento-crm af1c5ff). -->
            <section class="card px-5 py-4">
              <h2 class="card-title">{{ 'nx.id.sec.password' | translate }}</h2>
              <p class="mt-1 text-[13px] text-secondary">{{ 'nx.id.sec.passwordText' | translate }}</p>
              @if (passwordMessage()) { <p class="tile mt-3 px-4 py-3 text-[13px]" role="status">{{ passwordMessage() }}</p> }
              @if (passwordError()) { <p class="field-error mt-3" role="alert">{{ passwordError() }}</p> }
              <form (ngSubmit)="changePassword()" class="mt-3 grid grid-cols-1 items-end gap-4 min-[640px]:grid-cols-3">
                <div><label for="current_password" class="field-label">{{ 'nx.id.sec.current' | translate }}</label>
                  <input id="current_password" class="field" [(ngModel)]="currentPassword" name="currentPassword" type="password" autocomplete="current-password" required /></div>
                <div><label for="new_password" class="field-label">{{ 'nx.id.sec.new' | translate }}</label>
                  <input id="new_password" class="field" [(ngModel)]="newPassword" name="newPassword" type="password" autocomplete="new-password" required minlength="12" /></div>
                <div><label for="confirm_new_password" class="field-label">{{ 'nx.id.sec.confirm' | translate }}</label>
                  <input id="confirm_new_password" class="field" [(ngModel)]="confirmNewPassword" name="confirmNewPassword" type="password" autocomplete="new-password" required /></div>
                <div class="flex justify-end min-[640px]:col-span-3"><button type="submit" class="btn btn-black btn-sm" [disabled]="busy()">{{ 'nx.id.sec.change' | translate }}</button></div>
              </form>
            </section>

            <section class="card px-5 py-4">
              <h2 class="card-title">{{ 'nx.id.sec.sessions' | translate }}</h2>
              <p class="mt-1 text-[13px] text-secondary">{{ 'nx.id.sec.sessionsText' | translate }}</p>
              @if (confirmSignOutEverywhere()) {
                <div class="tile mt-3 p-4" role="alert">
                  <p class="text-[13px] font-semibold">{{ 'nx.id.sec.signOutAllConfirm' | translate }}</p>
                  <div class="mt-3 flex flex-wrap items-center gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="confirmSignOutEverywhere.set(false)">{{ 'nx.common.cancel' | translate }}</button>
                    <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="signOutEverywhere()" [disabled]="busy()">{{ 'nx.id.sec.signOutAll' | translate }}</button>
                  </div>
                </div>
              } @else {
                <button type="button" class="btn btn-white btn-sm mt-3" (click)="confirmSignOutEverywhere.set(true)">{{ 'nx.id.sec.signOutAll' | translate }}</button>
              }
            </section>

            <section class="card px-5 py-4">
              <h2 class="card-title text-danger">{{ 'nx.id.sec.leave' | translate: { name: state.organization().name || ('nx.id.sec.thisOrg' | translate) } }}</h2>
              <p class="mt-1 text-[13px] text-secondary">{{ 'nx.id.sec.leaveText' | translate }}</p>
              @if (leaveError()) { <p class="field-error mt-3" role="alert">{{ leaveError() }}</p> }
              @if (confirmLeave()) {
                <div class="tile mt-3 p-4" role="alert">
                  <p class="text-[13px] font-semibold">{{ 'nx.id.sec.leaveConfirm' | translate: { name: state.organization().name || ('nx.id.sec.thisOrg' | translate) } }}</p>
                  <div class="mt-3 flex flex-wrap items-center gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="confirmLeave.set(false)">{{ 'nx.common.cancel' | translate }}</button>
                    <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="leaveOrganization()" [disabled]="busy()">{{ 'nx.id.sec.leaveButton' | translate }}</button>
                  </div>
                </div>
              } @else {
                <button type="button" class="btn btn-sm mt-3 bg-neg-bg text-neg" (click)="confirmLeave.set(true)">{{ 'nx.id.sec.leaveOrg' | translate }}</button>
              }
            </section>
          }

          @if (profileTab() === 'activity') {
            <section class="card px-5 py-4">
              <h2 class="card-title">{{ 'nx.sta.profile.activityDetails' | translate }}</h2>
              <div class="mt-3 grid gap-4 min-[640px]:grid-cols-2">
                <div>
                  <p class="field-label">{{ 'nx.sta.profile.memberSince' | translate }}</p>
                  <p class="num text-[13px] font-semibold">{{ u.createdAt | date: 'dd MMMM yyyy, HH:mm' }}</p>
                </div>
                <div>
                  <p class="field-label">{{ 'nx.sta.profile.lastActive' | translate }}</p>
                  <p class="text-[13px] font-semibold">{{ getRelativeTime(u.lastActiveAt) }}</p>
                </div>
              </div>
            </section>

            <!-- Danger zone: admins only, never on one's own profile. -->
            @if (isAdmin() && u.id !== state.currentUserId()) {
              <section class="card px-5 py-4">
                <h2 class="card-title text-danger">{{ 'nx.sta.dangerZone' | translate }}</h2>
                <p class="mt-2 text-[13px] text-secondary">{{ 'nx.sta.profile.dangerText' | translate }}</p>
                @if (showDeactivateConfirm()) {
                  <div class="tile mt-3 p-4">
                    <p class="text-[13px] font-semibold">{{ 'nx.sta.profile.deactivateConfirm' | translate: { name: u.displayName } }}</p>
                    <div class="mt-3 flex flex-wrap items-center gap-1">
                      <button type="button" class="btn btn-white btn-sm" (click)="showDeactivateConfirm.set(false)">{{ 'nx.common.cancel' | translate }}</button>
                      <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="deactivateAccount(u.id)">{{ 'nx.sta.confirmDeactivation' | translate }}</button>
                      @if (deactivateError()) { <span class="field-error ms-2">{{ deactivateError() }}</span> }
                    </div>
                  </div>
                } @else {
                  <button type="button" class="btn btn-sm mt-3 bg-neg-bg text-neg" (click)="showDeactivateConfirm.set(true)">{{ 'nx.sta.profile.deactivateAccount' | translate }}</button>
                }
              </section>
            }
          }
        </div>
      } @else {
        <section class="card px-5 py-4">
          <app-empty-state icon="error" [title]="'nx.sta.profile.notFoundTitle' | translate" [text]="'nx.sta.profile.notFoundText' | translate">
            <a routerLink="/settings/users" class="btn btn-white btn-sm">{{ 'nx.sta.profile.returnToList' | translate }}</a>
          </app-empty-state>
        </section>
      }
    </app-page>
  `,
})
export class UserProfileComponent {
  state = inject(CrmStateService);
  translation = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authApi = inject(AuthApiService);

  userId = signal<string | null>(null);
  profileTab = signal('profile');
  readonly profileTabs = [
    { id: 'profile', label: 'profile.profile' },
    { id: 'preferences', label: 'profile.preferences' },
    { id: 'groups', label: 'profile.groups' },
    { id: 'activity', label: 'profile.activity' },
  ];

  // Edit fields
  isEditingName = signal(false);
  isEditingJobTitle = signal(false);
  isEditingPhone = signal(false);

  editName = '';
  editJobTitle = '';
  editPhone = '';

  roleError = signal<string | null>(null);
  showDeactivateConfirm = signal(false);
  deactivateError = signal<string | null>(null);

  constructor() {
    this.route.paramMap.subscribe(params => {
      // The /profile route has no :userId param — it always shows the logged-in user.
      this.userId.set(params.get('userId') || this.state.currentUserId());
      const u = this.user();
      if (u) {
        this.editName = u.displayName;
        this.editJobTitle = u.jobTitle || '';
        this.editPhone = u.phone || '';
        this.isEditingName.set(false);
        this.isEditingJobTitle.set(false);
        this.isEditingPhone.set(false);
        this.roleError.set(null);
        this.showDeactivateConfirm.set(false);
        this.deactivateError.set(null);
      }
    });
  }

  isOwnProfile = computed(() => this.state.currentUserId() === this.userId());

  user = computed(() => {
    const id = this.userId();
    if (!id) return null;
    return this.state.users().find(u => u.id === id) || null;
  });

  canEdit(): boolean {
    const meId = this.state.currentUserId();
    const targetUser = this.user();
    if (!targetUser) return false;

    // Admin can edit anyone, users can edit their own profiles
    return meId === targetUser.id || this.isAdmin();
  }

  isAdmin(): boolean {
    const meId = this.state.currentUserId();
    const meUser = this.state.users().find(u => u.id === meId);
    return meUser?.roleId === 'admin';
  }

  isSelf(): boolean {
    return this.state.currentUserId() === this.userId();
  }

  /** Self-edits go through the self-service endpoint (no USERS_WRITE needed); admins editing someone else use the admin endpoint. */
  private saveUserPatch(userId: string, patch: { displayName?: string; jobTitle?: string; phone?: string }) {
    if (this.isSelf()) {
      this.state.updateOwnProfile(patch);
    } else {
      this.state.updateUser(userId, patch);
    }
  }

  // Toggles & Saves
  toggleEditName() {
    if (this.isEditingName()) {
      if (this.editName.trim()) {
        const u = this.user();
        if (u) {
          this.saveUserPatch(u.id, { displayName: this.editName });
        }
      }
      this.isEditingName.set(false);
    } else {
      this.editName = this.user()?.displayName || '';
      this.isEditingName.set(true);
    }
  }

  toggleEditJobTitle() {
    if (this.isEditingJobTitle()) {
      const u = this.user();
      if (u) {
        this.saveUserPatch(u.id, { jobTitle: this.editJobTitle });
      }
      this.isEditingJobTitle.set(false);
    } else {
      this.editJobTitle = this.user()?.jobTitle || '';
      this.isEditingJobTitle.set(true);
    }
  }

  toggleEditPhone() {
    if (this.isEditingPhone()) {
      const u = this.user();
      if (u) {
        this.saveUserPatch(u.id, { phone: this.editPhone });
      }
      this.isEditingPhone.set(false);
    } else {
      this.editPhone = this.user()?.phone || '';
      this.isEditingPhone.set(true);
    }
  }

  togglePreference(user: CrmUser, key: 'notifyOnLeadAssign' | 'notifyOnDealUpdate' | 'notifyOnMention') {
    const currentVal = user.preferences[key];
    if (this.isSelf()) {
      this.state.updateOwnProfile({ language: user.preferences.language });
      return;
    }
    this.state.updateUser(user.id, {
      preferences: {
        ...user.preferences,
        [key]: !currentVal
      }
    });
  }

  changeTheme(user: CrmUser, event: Event) {
    const val = (event.target as HTMLSelectElement).value as 'light' | 'dark' | 'system';
    if (this.isSelf()) {
      this.state.updateOwnProfile({ theme: val });
      // updateOwnProfile persists + applies via CrmStateService.setTheme;
      // re-assert here so the switch feels instant even if state has no user yet.
      this.applyTheme(val);
      return;
    }
    this.state.updateUser(user.id, {
      preferences: {
        ...user.preferences,
        theme: val
      }
    });
  }

  changeLanguage(user: CrmUser, event: Event) {
    const val = (event.target as HTMLSelectElement).value as 'en' | 'fr' | 'ar';
    if (this.isSelf()) {
      this.state.updateOwnProfile({ language: val });
      return;
    }
    this.state.updateUser(user.id, {
      preferences: {
        ...user.preferences,
        language: val
      }
    });
  }

  private applyTheme(theme: 'light' | 'dark' | 'system') {
    // Single source of truth lives in CrmStateService (persist + DOM + signal);
    // keep this thin wrapper so the template path never drifts from boot logic.
    this.state.setTheme(theme);
  }

  updateUserRole(userId: string, event: Event) {
    const val = (event.target as HTMLSelectElement).value as RoleId;
    try {
      this.state.updateUserRole(userId, val);
      this.roleError.set(null);
    } catch (err: unknown) {
      this.roleError.set(errorMessage(err, this.translation.t('users.operationFailed')));
      // Reset select element visual state
      event.preventDefault();
    }
  }

  deactivateAccount(userId: string) {
    try {
      this.state.deactivateUser(userId);
      this.showDeactivateConfirm.set(false);
      this.deactivateError.set(null);
      this.router.navigate(['/settings/users']);
    } catch (err: unknown) {
      this.deactivateError.set(errorMessage(err, this.translation.t('users.operationFailed')));
    }
  }

  // Getters
  getTeamName(teamId: string): string {
    return this.state.teams().find(t => t.id === teamId)?.name || '';
  }

  getUserGroups(userId: string) {
    return this.state.groupsByUser(userId);
  }

  getRelativeTime(date: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - new Date(date).getTime();
    const diffHrs = Math.floor(diffMs / (3600000));

    if (diffHrs < 1) {
      const mins = Math.floor(diffMs / 60000);
      return mins <= 1 ? this.translation.t('nx.sta.profile.justActive') : this.translation.t('nx.sta.profile.activeMinutes', { n: mins });
    }
    if (diffHrs < 24) {
      return this.translation.t('nx.sta.profile.activeHours', { n: diffHrs });
    }
    const days = Math.floor(diffHrs / 24);
    return days === 1 ? this.translation.t('nx.sta.profile.activeYesterday') : this.translation.t('nx.sta.profile.activeDays', { n: days });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected readonly roleIds = ROLE_IDS;
  protected readonly themes = THEMES;
  protected readonly notifyRows: { key: NotifyKey; label: string; hint: string }[] = [
    { key: 'notifyOnLeadAssign', label: 'profile.notifyLeadAssign', hint: 'profile.notifyLeadAssignDesc' },
    { key: 'notifyOnDealUpdate', label: 'profile.notifyDealUpdate', hint: 'profile.notifyDealUpdateDesc' },
    { key: 'notifyOnMention', label: 'profile.notifyMentions', hint: 'profile.notifyMentionsDesc' },
  ];
  /** The Security tab is about the signed-in person's own account, so it never shows on someone else's profile. */
  visibleTabs = computed(() => this.isOwnProfile() ? [...this.profileTabs, { id: 'security', label: 'nx.id.sec.tab' }] : this.profileTabs);

  // Security tab (bento-crm af1c5ff)
  currentPassword = '';
  newPassword = '';
  confirmNewPassword = '';
  busy = signal(false);
  passwordMessage = signal('');
  passwordError = signal('');
  confirmSignOutEverywhere = signal(false);
  confirmLeave = signal(false);
  leaveError = signal('');

  changePassword(): void {
    this.passwordMessage.set('');
    this.passwordError.set('');
    if (this.newPassword.length < 12) {
      this.passwordError.set(this.translation.t('nx.id.sec.tooShort'));
      return;
    }
    if (this.newPassword !== this.confirmNewPassword) {
      this.passwordError.set(this.translation.t('nx.id.sec.mismatch'));
      return;
    }
    this.busy.set(true);
    this.authApi.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: session => {
        // The change ended every session, this one included; the answer is this device's new one.
        this.state.startSession(session);
        this.busy.set(false);
        this.currentPassword = this.newPassword = this.confirmNewPassword = '';
        this.passwordMessage.set(this.translation.t('nx.id.sec.changed'));
      },
      error: err => {
        this.busy.set(false);
        this.passwordError.set(errorMessage(err, this.translation.t('nx.id.sec.changeFailed')));
      },
    });
  }

  signOutEverywhere(): void {
    this.busy.set(true);
    this.authApi.signOutEverywhere().subscribe({
      next: () => this.endLocalSession(),
      error: err => {
        this.busy.set(false);
        this.confirmSignOutEverywhere.set(false);
        this.passwordError.set(errorMessage(err, this.translation.t('nx.id.sec.signOutFailed')));
      },
    });
  }

  leaveOrganization(): void {
    this.leaveError.set('');
    this.busy.set(true);
    this.authApi.leaveOrganization().subscribe({
      // This organization's session is over; signing in again opens one of the others.
      next: () => this.endLocalSession(),
      error: err => {
        this.busy.set(false);
        this.confirmLeave.set(false);
        this.leaveError.set(errorMessage(err, this.translation.t('nx.id.sec.leaveFailed')));
      },
    });
  }

  private endLocalSession(): void {
    this.busy.set(false);
    this.state.logout();
    void this.router.navigate(['/']);
  }

  protected segments = computed<SegOption[]>(() => this.visibleTabs().map(t => ({ value: t.id, label: this.translation.t(t.label) })));
  /** Hero figure: how many collaboration groups the user is in. */
  protected heroFigure(): string {
    const u = this.user();
    return u ? '' + this.getUserGroups(u.id).length : '—';
  }
  protected heroTrailing(): string {
    const u = this.user();
    if (!u) return '';
    return ' ' + this.translation.t(this.getUserGroups(u.id).length === 1 ? 'nx.sta.profile.group1' : 'nx.sta.profile.groupN');
  }

  // Voice commands of this page (voice/commands/admin.commands.ts) act through these.
  /** The profile on screen, once the user list has arrived. */
  private async shown(): Promise<CrmUser> {
    for (let waited = 0; !this.user() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const u = this.user();
    if (!u) throw new VoiceError('nx.sta.voice.noProfile');
    return u;
  }
  private async editable(): Promise<CrmUser> {
    const u = await this.shown();
    if (!this.canEdit()) throw new VoiceError('nx.sta.voice.notAllowed');
    return u;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'profile.tab': tab => {
      if (!this.visibleTabs().some(t => t.id === tab)) throw new VoiceError('nx.voice.notFound', { name: String(tab) });
      this.profileTab.set(String(tab));
    },
    // Name, job title, phone: typed into the inline field, then saved by the field's own check button.
    'profile.name': async to => {
      await this.editable();
      if (!this.isEditingName()) this.toggleEditName();
      this.editName = String(to);
      this.toggleEditName();
    },
    'profile.jobTitle': async to => {
      await this.editable();
      if (!this.isEditingJobTitle()) this.toggleEditJobTitle();
      this.editJobTitle = String(to);
      this.toggleEditJobTitle();
    },
    'profile.phone': async to => {
      await this.editable();
      if (!this.isEditingPhone()) this.toggleEditPhone();
      this.editPhone = String(to);
      this.toggleEditPhone();
    },
    /** A notification switch: flipped only when it is not already as asked. */
    'profile.notify': async (key, on) => {
      const u = await this.editable();
      const k = key as NotifyKey;
      this.profileTab.set('preferences');
      if (u.preferences[k] !== (on === true)) this.togglePreference(u, k);
    },
    'profile.theme': async theme => {
      const u = await this.editable();
      const value = String(theme) as CrmUser['preferences']['theme'];
      if (!THEMES.includes(value)) throw new VoiceError('nx.voice.notFound', { name: String(theme) });
      this.profileTab.set('preferences');
      // Same two paths as the Appearance selector.
      if (this.isSelf()) {
        this.state.updateOwnProfile({ theme: value });
        this.applyTheme(value);
        return;
      }
      this.state.updateUser(u.id, { preferences: { ...u.preferences, theme: value } });
    },
    /** The role selector of the profile: administrators only, as on the page. */
    'profile.role': async role => {
      const u = await this.shown();
      if (!this.isAdmin()) throw new VoiceError('nx.sta.voice.notAllowed');
      const roleId = String(role) as RoleId;
      if (!ROLE_IDS.includes(roleId)) throw new VoiceError('nx.voice.notFound', { name: String(role) });
      this.profileTab.set('profile');
      try {
        this.state.updateUserRole(u.id, roleId);
        this.roleError.set(null);
      } catch (err: unknown) {
        this.roleError.set(errorMessage(err, this.translation.t('users.operationFailed')));
        throw new VoiceError('nx.voice.failed');
      }
    },
    /** Opens the Security tab on the part asked for; leaving and signing out everywhere still wait for the button. */
    'profile.security': async part => {
      await this.shown();
      if (!this.isOwnProfile()) throw new VoiceError('nx.sta.voice.notAllowed');
      this.profileTab.set('security');
      if (part === 'signOutAll') this.confirmSignOutEverywhere.set(true);
      else if (part === 'leave') this.confirmLeave.set(true);
      else setTimeout(() => document.getElementById('current_password')?.focus());
    },
    /** Opens the danger zone's own confirmation; the account is deactivated when the user confirms there. */
    'profile.deactivate': async () => {
      const u = await this.shown();
      if (!this.isAdmin() || u.id === this.state.currentUserId()) throw new VoiceError('nx.sta.voice.notAllowed');
      this.profileTab.set('activity');
      this.showDeactivateConfirm.set(true);
    },
    // Shared with the Users page: the one "confirm / cancel the deactivation" command answers whichever confirmation is on screen.
    'users.deactivate.confirm': async () => {
      const u = await this.shown();
      if (!this.isAdmin() || u.id === this.state.currentUserId()) throw new VoiceError('nx.sta.voice.notAllowed');
      if (!this.showDeactivateConfirm()) throw new VoiceError('nx.sta.voice.nothingPending');
      this.deactivateAccount(u.id);
    },
    'users.deactivate.cancel': () => this.showDeactivateConfirm.set(false),
  }));
}
