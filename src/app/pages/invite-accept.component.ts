import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthApiService, CurrentUser, isCheckEmail } from '../core/services/auth-api.service';
import { ApiClientError } from '../core/services/base-api.service';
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
        <!-- Reached from an in-app notification or typed in: only the emailed link proves the invited address, so point back to it. -->
        @if (!loadingPreview() && needsEmailLink()) {
          <div class="grid gap-4">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="mark_email_unread" /></span>
            <p class="text-[13px] leading-relaxed text-secondary">{{ 'nx.inv.emailLinkText' | translate }}</p>
            <button type="button" class="btn btn-white h-11" (click)="goToSignIn()">{{ 'nx.inv.backToBento' | translate }}</button>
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
          @if (error()) { <p class="field-error mb-4" role="alert">{{ error() }}</p> }

          @if (checkEmail(); as sentTo) {
            <!-- Joined through a copied link, which does not show the invitee reads the invited inbox: the emailed confirmation link finishes it. -->
            <div class="tile-white grid gap-3 p-5" role="status">
              <span class="grid size-10 place-items-center rounded-[10px] bg-primary"><app-icon name="mark_email_unread" /></span>
              <p class="text-[13px] font-semibold">{{ 'nx.inv.checkInbox' | translate }}</p>
              <p class="text-[12px] leading-relaxed text-secondary">{{ 'nx.inv.checkInboxText' | translate: { email: sentTo } }}</p>
              <button type="button" class="btn btn-black h-11" (click)="goToSignIn()">{{ 'nx.inv.goToSignIn' | translate }}</button>
            </div>
          } @else if (canAcceptDirectly()) {
            <div class="tile-white grid gap-3 p-5">
              <span class="grid size-10 place-items-center rounded-[10px] bg-primary"><app-icon name="how_to_reg" /></span>
              <div>
                <p class="text-[12px] text-secondary">{{ 'nx.inv.signedInAs' | translate }}</p>
                <p class="num text-[13px] font-semibold">{{ loggedInUser()?.email }}</p>
              </div>
              <p class="text-[12px] leading-relaxed text-secondary">{{ 'nx.inv.acceptKeep' | translate: { name: invite.organization_name } }}</p>
              <button type="button" class="btn btn-black h-11" (click)="acceptAsLoggedIn()" [disabled]="loading()">{{ loading() ? ('nx.inv.joiningWorkspace' | translate) : ('nx.inv.acceptAndJoin' | translate: { name: invite.organization_name }) }}</button>
            </div>
          } @else if (invite.has_account) {
            <!-- The address already signs in to Bento: one person, one password, so they sign in with it and the invitation adds this organization to their account. -->
            <form (ngSubmit)="signInAndAccept()" class="grid gap-4">
              <p class="text-[12px] leading-relaxed text-secondary">{{ 'nx.inv.hasAccount' | translate: { email: invite.email, name: invite.organization_name } }}</p>
              <div><label for="invite_signin_email" class="field-label">{{ 'nx.onb.workEmail' | translate }}</label>
                <input id="invite_signin_email" class="field" [value]="invite.email" type="email" disabled /></div>
              <div><label for="invite_signin_password" class="field-label">{{ 'nx.onb.password' | translate }}</label>
                <input id="invite_signin_password" class="field" [(ngModel)]="password" name="signinPassword" type="password" autocomplete="current-password" required /></div>
              <button type="submit" class="btn btn-black mt-1 h-11" [disabled]="loading()">{{ loading() ? ('nx.onb.joining' | translate) : ('nx.inv.signInJoin' | translate: { name: invite.organization_name }) }}</button>
            </form>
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
  needsEmailLink = signal(false);
  loggedInUser = signal<CurrentUser | null>(null);
  /** Set when the address has to be confirmed from an emailed link before the first sign-in. */
  checkEmail = signal<string | null>(null);

  displayName = '';
  phone = '';
  password = '';
  confirmPassword = '';

  private token = '';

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
    if (!this.token) {
      this.loadingPreview.set(false);
      this.needsEmailLink.set(true);
      return;
    }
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
  }

  acceptAsLoggedIn(): void {
    const targetId = this.preview()?.id;
    if (!targetId) {
      this.error.set(this.i18n.t('nx.inv.reopenLink'));
      return;
    }

    this.error.set('');
    this.loading.set(true);

    this.invitationApi.acceptLoggedIn(targetId, this.token).subscribe({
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

  /**
   * Signs the existing account in, then accepts as that signed-in person. When the account
   * belongs to several organizations, any of them will do: the session only proves who is
   * accepting, and the acceptance answers with a session in the new organization.
   */
  signInAndAccept(): void {
    const invite = this.preview();
    if (!invite?.id) {
      this.error.set(this.i18n.t('nx.inv.reopenLink'));
      return;
    }
    if (!this.password) {
      this.error.set(this.i18n.t('nx.inv.enterPassword'));
      return;
    }
    this.error.set('');
    this.loading.set(true);

    const invitationId = invite.id;
    this.authApi.login({ email: invite.email, password: this.password }).pipe(
      catchError((err: ApiClientError) => {
        const orgs = err?.organizations;
        if (err?.status === 409 && Array.isArray(orgs) && orgs.length > 0) {
          return this.authApi.login({ email: invite.email, password: this.password, organization_id: orgs[0].organization_id });
        }
        return throwError(() => err);
      }),
      switchMap(session => {
        this.state.startSession(session);
        return this.invitationApi.acceptLoggedIn(invitationId, this.token);
      })
    ).subscribe({
      next: (response) => {
        this.state.startSession(response);
        window.location.href = '/';
      },
      error: (err: ApiClientError) => {
        this.loading.set(false);
        this.error.set(err?.status === 401 ? this.i18n.t('nx.inv.wrongPassword') : err?.detail || this.i18n.t('nx.auth.inv3'));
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
        // on a login form asking for the password they just chose, unless the address still
        // has to be confirmed.
        this.loading.set(false);
        if (isCheckEmail(response)) {
          this.checkEmail.set(response.email);
          return;
        }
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

  /** A full page load: there is no login route, and the guard cancels a router navigation to '/' while signed out. */
  goToSignIn(): void {
    window.location.assign('/');
  }

  protected heading = computed(() => {
    this.i18n.currentLang();
    const t = (k: string, p?: Record<string, string>) => this.i18n.t(k, p);
    const p = this.preview();
    if (this.loadingPreview()) return { title: t('nx.inv.h.checking'), label: 'Bento' };
    if (this.needsEmailLink()) return { title: t('nx.inv.h.emailLink'), label: 'Bento' };
    if (!p) return { title: t('nx.inv.h.invalid'), label: 'Bento' };
    return { title: t('nx.onb.h.joinOrg', { name: p.organization_name }), label: p.invited_by_name ? t('nx.inv.h.invitedBy', { name: p.invited_by_name }) : t('nx.inv.h.invited') };
  });
}
