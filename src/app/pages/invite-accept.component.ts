import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { AuthApiService, CurrentUser } from '../core/services/auth-api.service';
import { InvitationApiService, InvitationPreview, InvitationRole } from '../core/services/invitation-api.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthFrameComponent } from '../kit/auth-frame.component';
import { IconComponent } from '../kit/icon.component';

const ROLES: InvitationRole[] = ['ADMIN', 'MANAGER', 'SALESPERSON', 'SUPPORT', 'VIEWER'];

/**
 * Public counterpart to the onboarding page: onboarding creates an organization, this joins an
 * existing one. Logic, calls and payloads are bento-crm's; only the template is new.
 */
@Component({
  selector: 'app-invite-accept',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, AuthFrameComponent, IconComponent],
  template: `
    <app-auth-frame [label]="heading().label" [title]="heading().title">
      <div class="card p-6">
        @if (loadingPreview()) {
          <p class="flex items-center gap-3 py-8 text-[13px] text-secondary"><app-icon name="progress_activity" class="animate-spin" /> {{ 'nx.inv.checking' | translate }}</p>
        }
        @if (!loadingPreview() && invalid()) {
          <div class="grid gap-4">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="link_off" /></span>
            <p class="text-[13px] leading-relaxed text-secondary">{{ 'nx.inv.invalidText' | translate }}</p>
            <button type="button" class="btn btn-white h-11" (click)="goToSignIn()">{{ 'nx.inv.goToSignIn' | translate }}</button>
          </div>
        }
        @if (!loadingPreview() && preview(); as invite) {
          <!-- The role was pre-assigned by the admin and is not the invitee's to change, so it is shown as a fact. -->
          <dl class="tile mb-2 grid gap-2.5 px-4 py-3 text-[13px]">
            <div class="flex items-center justify-between gap-3"><dt class="text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.inv.yourRole' | translate }}</dt><dd><span class="chip chip-white">{{ roleLabel() }}</span></dd></div>
            @if (preview()?.team_name) {
              <div class="flex items-center justify-between gap-3"><dt class="text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.onb.team' | translate }}</dt><dd class="flex items-center gap-1 font-semibold"><app-icon name="groups" [size]="16" />{{ preview()?.team_name }}</dd></div>
            }
            <p class="text-[11px] leading-relaxed text-secondary">{{ roleBlurb() }}</p>
          </dl>
          <p class="tile mb-4 flex gap-2.5 px-4 py-3 text-[12px] leading-relaxed text-secondary">
            <app-icon name="info" [size]="18" class="flex-none text-black" />
            <span><strong class="font-semibold text-black">{{ 'nx.inv.singleOrgTitle' | translate }}</strong> {{ 'nx.inv.singleOrgText' | translate: { name: invite.organization_name } }}</span>
          </p>
          @if (error()) { <p class="field-error mb-4" role="alert">{{ error() }}</p> }

          @if (canAcceptDirectly() && !showPasswordForm()) {
            <div class="tile-white grid gap-3 p-5">
              <span class="grid size-10 place-items-center rounded-[10px] bg-primary"><app-icon name="how_to_reg" /></span>
              <div>
                <p class="text-[12px] text-secondary">{{ 'nx.inv.signedInAs' | translate }}</p>
                <p class="num text-[13px] font-semibold">{{ loggedInUser()?.email }}</p>
              </div>
              <p class="text-[12px] leading-relaxed text-secondary">{{ 'nx.inv.acceptText' | translate: { name: invite.organization_name } }}</p>
              <button type="button" class="btn btn-black h-11" (click)="acceptAsLoggedIn()" [disabled]="loading()">{{ loading() ? ('nx.inv.joiningWorkspace' | translate) : ('nx.inv.acceptAndJoin' | translate: { name: invite.organization_name }) }}</button>
            </div>
            <button type="button" class="mt-3 border-0 bg-transparent p-0 text-[12px] text-secondary underline" (click)="showPasswordForm.set(true)">{{ 'nx.inv.setPasswordInstead' | translate }}</button>
          } @else {
            <form (ngSubmit)="submit()" class="grid gap-4">
              <!-- Fixed by the invitation: accepting on a different address would sidestep whatever vetting the admin did before inviting. -->
              <div><label for="invite_email" class="field-label">{{ 'nx.onb.workEmail' | translate }}</label>
                <input id="invite_email" class="field" [value]="invite.email" type="email" disabled /></div>
              <div><label for="invite_name" class="field-label">{{ 'nx.onb.fullName' | translate }}</label>
                <input id="invite_name" class="field" [(ngModel)]="displayName" name="displayName" type="text" placeholder="Jane Doe" autocomplete="name" required /></div>
              <div><label for="invite_phone" class="field-label">{{ 'nx.onb.phone' | translate }} <span class="font-normal">{{ 'nx.onb.optional' | translate }}</span></label>
                <input id="invite_phone" class="field" [(ngModel)]="phone" name="phone" type="tel" placeholder="+212-661-234567" autocomplete="tel" /></div>
              <div><label for="invite_password" class="field-label">{{ 'nx.onb.password' | translate }}</label>
                <input id="invite_password" class="field" [(ngModel)]="password" name="password" type="password" [placeholder]="'nx.onb.passwordPlaceholder8' | translate" autocomplete="new-password" required minlength="8" /></div>
              <div><label for="invite_confirm" class="field-label">{{ 'nx.onb.confirmPassword' | translate }}</label>
                <input id="invite_confirm" class="field" [(ngModel)]="confirmPassword" name="confirmPassword" type="password" [placeholder]="'nx.onb.confirmPlaceholder' | translate" autocomplete="new-password" required /></div>
              <button type="submit" class="btn btn-black mt-1 h-11" [disabled]="loading()">{{ loading() ? ('nx.onb.joining' | translate) : ('nx.onb.joinOrg' | translate: { name: invite.organization_name }) }}</button>
            </form>
            @if (canAcceptDirectly() && showPasswordForm()) {
              <button type="button" class="mt-3 border-0 bg-transparent p-0 text-[12px] text-secondary underline" (click)="showPasswordForm.set(false)">{{ 'nx.inv.backToOneClick' | translate }}</button>
            }
          }
          <p class="mt-5 text-[12px] text-secondary">{{ 'nx.inv.expires' | translate: { date: expiryLabel() } }}</p>
        }
      </div>
    </app-auth-frame>
  `,
})
export class InviteAcceptComponent {
  private i18n = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private state = inject(CrmStateService);
  private authApi = inject(AuthApiService);
  private invitationApi = inject(InvitationApiService);

  loadingPreview = signal(true);
  preview = signal<InvitationPreview | null>(null);
  invalid = signal(false);
  loading = signal(false);
  error = signal('');
  loggedInUser = signal<CurrentUser | null>(null);
  showPasswordForm = signal(false);

  displayName = '';
  phone = '';
  password = '';
  confirmPassword = '';

  private token = '';
  private invitationId = '';

  roleLabel = computed(() => {
    const role = this.preview()?.role;
    this.i18n.currentLang();
    return role ? (ROLES.includes(role) ? this.i18n.t('nx.inv.role.' + role) : role) : '';
  });

  roleBlurb = computed(() => {
    const role = this.preview()?.role;
    this.i18n.currentLang();
    return role && ROLES.includes(role) ? this.i18n.t('nx.inv.blurb.' + role) : '';
  });

  expiryLabel = computed(() => {
    const expiresAt = this.preview()?.expires_at;
    if (!expiresAt) return this.i18n.t('nx.inv.soon');
    return new Date(expiresAt).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'long', year: 'numeric' });
  });

  canAcceptDirectly = computed(() => {
    const p = this.preview();
    const u = this.loggedInUser();
    if (!p || !u) return false;
    return p.email.trim().toLowerCase() === u.email.trim().toLowerCase();
  });

  constructor() {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    this.invitationId = this.route.snapshot.queryParamMap.get('invitationId') ?? '';

    const hasAccessToken = !!localStorage.getItem('accessToken');
    if (hasAccessToken) {
      this.authApi.me().subscribe({
        next: (me) => {
          this.loggedInUser.set(me);
          this.loadInvitation();
        },
        error: () => {
          this.loadInvitation();
        }
      });
    } else {
      this.loadInvitation();
    }
  }

  private loadInvitation(): void {
    if (this.token) {
      this.invitationApi.preview(this.token).subscribe({
        next: (invite) => {
          this.preview.set(invite);
          this.displayName = invite.display_name ?? '';
          this.loadingPreview.set(false);
        },
        error: () => {
          this.loadingPreview.set(false);
          this.invalid.set(true);
        }
      });
    } else if (this.invitationId) {
      // Arriving via in-app notification with invitationId
      this.invitationApi.getMyPendingInvitations().subscribe({
        next: (list) => {
          const found = list.find(i => i.id === this.invitationId) || list[0];
          if (found) {
            this.preview.set({
              id: found.id,
              email: found.email,
              organization_name: found.organization_name || 'Organization',
              role: found.role,
              team_id: found.team_id,
              team_name: found.team_name,
              display_name: found.display_name,
              job_title: found.job_title,
              invited_by_name: found.invited_by_name,
              expires_at: found.expires_at
            });
            this.displayName = found.display_name ?? '';
            this.loadingPreview.set(false);
          } else {
            this.loadingPreview.set(false);
            this.invalid.set(true);
          }
        },
        error: () => {
          this.loadingPreview.set(false);
          this.invalid.set(true);
        }
      });
    } else if (localStorage.getItem('accessToken')) {
      // Logged-in user navigated to /invite/accept directly: check for any pending invites
      this.invitationApi.getMyPendingInvitations().subscribe({
        next: (list) => {
          if (list && list.length > 0) {
            const first = list[0];
            this.invitationId = first.id;
            this.preview.set({
              id: first.id,
              email: first.email,
              organization_name: first.organization_name || 'Organization',
              role: first.role,
              team_id: first.team_id,
              team_name: first.team_name,
              display_name: first.display_name,
              job_title: first.job_title,
              invited_by_name: first.invited_by_name,
              expires_at: first.expires_at
            });
            this.displayName = first.display_name ?? '';
            this.loadingPreview.set(false);
          } else {
            this.loadingPreview.set(false);
            this.invalid.set(true);
          }
        },
        error: () => {
          this.loadingPreview.set(false);
          this.invalid.set(true);
        }
      });
    } else {
      this.loadingPreview.set(false);
      this.invalid.set(true);
    }
  }

  acceptAsLoggedIn(): void {
    const targetId = this.invitationId || this.preview()?.id;
    if (!targetId) {
      this.error.set(this.i18n.t('nx.auth.inv1'));
      this.showPasswordForm.set(true);
      return;
    }

    this.error.set('');
    this.loading.set(true);

    this.invitationApi.acceptLoggedIn(targetId).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.state.startSession(response);
        window.location.href = '/';
      },
      error: (err) => {
        this.loading.set(false);
        const detail = err?.error?.detail || err?.error?.message || this.i18n.t('nx.auth.inv2');
        this.error.set(detail);
      }
    });
  }

  submit(): void {
    this.error.set('');

    if (!this.displayName.trim()) {
      this.error.set(this.i18n.t('nx.auth.onb3'));
      return;
    }
    if (this.password.length < 8) {
      this.error.set(this.i18n.t('nx.auth.onb4'));
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error.set(this.i18n.t('nx.auth.onb5'));
      return;
    }

    this.loading.set(true);

    this.invitationApi.accept({
      token: this.token,
      display_name: this.displayName.trim(),
      password: this.password,
      phone: this.phone.trim() || undefined
    }).subscribe({
      next: (response) => {
        // Accepting returns a full session, so the invitee lands inside the app rather than
        // on a login form asking for the password they just chose.
        this.loading.set(false);
        this.state.startSession(response);
        this.router.navigate(['/']);
      },
      error: (err) => {
        this.loading.set(false);
        const detail = (err as { error?: { detail?: string } })?.error?.detail;
        this.error.set(detail || this.i18n.t('nx.auth.inv3'));
      }
    });
  }

  goToSignIn(): void {
    this.router.navigate(['/']);
  }

  protected heading = computed(() => {
    this.i18n.currentLang();
    const t = (k: string, p?: Record<string, string>) => this.i18n.t(k, p);
    const p = this.preview();
    if (this.loadingPreview()) return { title: t('nx.inv.h.checking'), label: 'Bento' };
    if (!p) return { title: t('nx.inv.h.invalid'), label: 'Bento' };
    return { title: t('nx.onb.h.joinOrg', { name: p.organization_name }), label: p.invited_by_name ? t('nx.inv.h.invitedBy', { name: p.invited_by_name }) : t('nx.inv.h.invited') };
  });
}
