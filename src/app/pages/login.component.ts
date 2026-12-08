import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { AuthApiService, LoginResponse, OrganizationChoice, isEmailNotVerified } from '../core/services/auth-api.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { AuthFrameComponent } from '../kit/auth-frame.component';
import { AvatarComponent } from '../kit/avatar.component';
import { IconComponent } from '../kit/icon.component';

/** Sign-in. Logic, calls and payloads are bento-crm's; only the template is new. */
@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, TranslatePipe, AuthFrameComponent, AvatarComponent, IconComponent],
  template: `
    @if (availableOrgs().length > 0) {
      <app-auth-frame [label]="'login.multipleWorkspacesDesc' | translate" [title]="'login.selectWorkspace' | translate">
        <div class="card p-3">
          @if (error()) { <p class="field-error px-3 pb-2" role="alert">{{ error() }}</p> }
          @for (org of availableOrgs(); track org.organization_id) {
            <button type="button" class="arow w-full border-0 bg-transparent text-start" (click)="selectOrganizationAndLogin(org.organization_id)" [disabled]="loading()">
              @if (org.logo_url) {
                <img class="size-9 flex-none rounded-[10px] object-cover" [src]="resolveLogoUrl(org.logo_url)" alt="" />
              } @else {
                <app-avatar [name]="org.organization_name" [size]="36" [square]="true" tone="light" />
              }
              <span class="min-w-0 flex-1">
                <span class="arow-title block truncate">{{ org.organization_name }}</span>
                <span class="arow-sub block truncate">
                  @if (org.role) { {{ org.role }} }
                  @if (org.joined_at) { · {{ 'login.joinedDate' | translate }}: {{ org.joined_at | date:'mediumDate' }} }
                  @if (org.last_active_at) { • {{ 'login.lastActive' | translate }}: {{ org.last_active_at | date:'mediumDate' }} }
                </span>
              </span>
              <app-icon [name]="loading() && selectedOrgId() === org.organization_id ? 'progress_activity' : 'chevron_right'" [class]="loading() && selectedOrgId() === org.organization_id ? 'animate-spin' : 'rtl:-scale-x-100'" />
            </button>
          }
          <button type="button" class="btn btn-white mt-3" (click)="resetToLoginForm()" [disabled]="loading()">
            <app-icon name="arrow_back" [size]="18" class="rtl:-scale-x-100" /> <span>{{ 'login.backToLogin' | translate }}</span>
          </button>
        </div>
      </app-auth-frame>
    } @else if (mode() === 'forgot') {
      <app-auth-frame [label]="'login.forgotSubtitle' | translate" [title]="'login.forgotTitle' | translate">
        <form class="card grid gap-4 p-6" (ngSubmit)="sendResetLink()">
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
          @if (info()) { <p class="tile px-4 py-3 text-[12px] leading-relaxed text-secondary" role="status">{{ info() }}</p> }
          <div>
            <label class="field-label" for="reset-email">{{ 'login.email' | translate }}</label>
            <input id="reset-email" class="field" type="email" name="email" [(ngModel)]="email" autocomplete="email" [placeholder]="'login.emailPlaceholder' | translate" required />
          </div>
          <button type="submit" class="btn btn-black h-11" [disabled]="loading()">{{ loading() ? ('login.sending' | translate) : ('login.sendResetLink' | translate) }}</button>
          <button type="button" class="btn btn-white" (click)="backToSignIn()" [disabled]="loading()">
            <app-icon name="arrow_back" [size]="18" class="rtl:-scale-x-100" /> <span>{{ 'login.backToLogin' | translate }}</span>
          </button>
        </form>
      </app-auth-frame>
    } @else {
      <app-auth-frame [label]="'login.subtitle' | translate" [title]="'login.title' | translate">
        <form class="card grid gap-4 p-6" (ngSubmit)="onLogin()">
          @if (reconnectRequired() && !error() && !info() && !notVerifiedEmail()) {
            <p class="tile px-4 py-3 text-[12px] leading-relaxed text-secondary" role="alert"><strong class="block font-semibold text-black">{{ 'login.sessionExpiredTitle' | translate }}</strong>{{ 'login.sessionExpired' | translate }}</p>
          }
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
          @if (notVerifiedEmail(); as unverified) {
            <!-- Right password, unconfirmed address: the API has just emailed a link. -->
            <div class="tile px-4 py-3 text-[12px] leading-relaxed text-secondary" role="status">
              <strong class="block font-semibold text-black">{{ 'login.notVerifiedTitle' | translate }}</strong>
              {{ 'login.notVerified' | translate: { email: unverified } }}
              <div class="mt-1.5">
                @if (info()) { {{ info() }} } @else {
                  <button type="button" class="border-0 bg-transparent p-0 font-semibold text-black underline" (click)="resendVerification()" [disabled]="loading()">{{ 'login.resendLink' | translate }}</button>
                }
              </div>
            </div>
          }
          <div>
            <label class="field-label" for="email">{{ 'login.email' | translate }}</label>
            <input id="email" class="field" type="email" name="email" [(ngModel)]="email" autocomplete="email" [placeholder]="'login.emailPlaceholder' | translate" />
          </div>
          <div>
            <label class="field-label" for="password">{{ 'login.password' | translate }}</label>
            <div class="relative">
              <input id="password" class="field pe-11" [type]="showPassword() ? 'text' : 'password'" name="password" [(ngModel)]="password" autocomplete="current-password" [placeholder]="'login.passwordPlaceholder' | translate" />
              <button type="button" class="absolute end-1 top-1 grid size-[34px] place-items-center rounded-[8px] border-0 bg-transparent text-secondary" (click)="togglePasswordVisibility()"
                [attr.aria-label]="(showPassword() ? 'login.hidePassword' : 'login.showPassword') | translate">
                <app-icon [name]="showPassword() ? 'visibility_off' : 'visibility'" [size]="18" />
              </button>
            </div>
          </div>
          <button type="button" class="justify-self-end border-0 bg-transparent p-0 text-[12px] text-secondary" (click)="openForgot()">{{ 'login.forgotPassword' | translate }}</button>
          <button type="submit" class="btn btn-black h-11" [disabled]="loading()">{{ loading() ? ('login.signingIn' | translate) : ('login.signIn' | translate) }}</button>
        </form>
        <p class="mt-5 text-[13px] text-secondary">{{ 'login.newToBento' | translate }} <a routerLink="/onboarding" class="font-semibold text-black">{{ 'login.createOrg' | translate }}</a></p>
      </app-auth-frame>
    }
  `,
})
export class LoginComponent {
  private state = inject(CrmStateService);
  private router = inject(Router);
  private authApi = inject(AuthApiService);
  private translation = inject(TranslationService);

  email = signal('');
  password = signal('');
  showPassword = signal(false);
  availableOrgs = signal<OrganizationChoice[]>([]);
  selectedOrgId = signal<string | null>(null);
  loading = signal(false);
  error = signal('');
  /** Shown when a previous session was automatically disconnected because its token was missing or expired. */
  reconnectRequired = this.state.reconnectRequired;
  /** 'forgot' shows the form that emails a link to choose a new password. */
  mode = signal<'signin' | 'forgot'>('signin');
  /** Neutral notices, such as "a link is on its way". */
  info = signal('');
  /** Set when the password was right but the address isn't confirmed yet. */
  notVerifiedEmail = signal<string | null>(null);

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  resetToLoginForm(): void {
    this.availableOrgs.set([]);
    this.selectedOrgId.set(null);
    this.error.set('');
  }

  resolveLogoUrl(url?: string): string {
    return this.state.resolveLogoUrl(url);
  }

  onLogin(): void {
    const email = this.email().trim();
    // Do not trim the password: leading/trailing spaces are valid characters and
    // silently stripping them locks out anyone whose password uses them.
    const password = this.password();

    if (!email || !password) {
      this.error.set(this.translation.t('login.errorRequired'));
      return;
    }

    this.loading.set(true);
    this.error.set('');
    this.info.set('');
    this.notVerifiedEmail.set(null);

    this.authApi.login({ email, password }).subscribe({
      next: (response) => {
        this.handleLoginSuccess(response);
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API error, as in bento-crm
      error: (err: any) => {
        console.error('Login failed:', err);

        // Robustly extract organizations whether err is ApiClientError or HttpErrorResponse
        let orgs: OrganizationChoice[] | undefined;
        if (Array.isArray(err?.organizations)) {
          orgs = err.organizations;
        } else if (Array.isArray(err?.body?.organizations)) {
          orgs = err.body.organizations;
        } else if (Array.isArray(err?.error?.organizations)) {
          orgs = err.error.organizations;
        } else if (typeof err?.error === 'string') {
          try {
            const parsed = JSON.parse(err.error);
            if (Array.isArray(parsed?.organizations)) {
              orgs = parsed.organizations;
            }
          } catch { /* not JSON: fall through to the generic message */ }
        }

        if (Array.isArray(orgs) && orgs.length > 0) {
          this.availableOrgs.set(orgs);
          this.loading.set(false);
          this.error.set('');
          return;
        }

        if (isEmailNotVerified(err)) {
          this.notVerifiedEmail.set(email);
        } else if (err.status === 429) {
          this.error.set(this.translation.t('login.errorRateLimit'));
        } else if (err.status === 0 || err.status >= 500) {
          this.error.set(this.translation.t('login.errorServer'));
        } else {
          const detail = err?.detail || err?.body?.detail || err?.error?.detail;
          this.error.set(detail || this.translation.t('login.errorInvalid'));
        }
        this.loading.set(false);
      }
    });
  }

  selectOrganizationAndLogin(orgId: string): void {
    const email = this.email().trim();
    const password = this.password();

    this.selectedOrgId.set(orgId);
    this.loading.set(true);
    this.error.set('');

    this.authApi.login({ email, password, organization_id: orgId }).subscribe({
      next: (response) => {
        this.handleLoginSuccess(response);
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped API error, as in bento-crm
      error: (err: any) => {
        console.error('Organization login failed:', err);
        this.loading.set(false);
        this.selectedOrgId.set(null);
        const detail = err?.detail || err?.body?.detail || err?.error?.detail;
        this.error.set(detail || this.translation.t('login.errorInvalid'));
      }
    });
  }

  openForgot(): void {
    this.mode.set('forgot');
    this.error.set('');
    this.info.set('');
    this.notVerifiedEmail.set(null);
  }

  backToSignIn(): void {
    this.mode.set('signin');
    this.error.set('');
    this.info.set('');
  }

  /** The API answers the same whether or not the address has an account, and so does this screen. */
  sendResetLink(): void {
    const email = this.email().trim();
    if (!email) {
      this.error.set(this.translation.t('login.errorRequired'));
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.info.set('');
    this.authApi.requestPasswordReset(email).subscribe({
      next: () => {
        this.loading.set(false);
        this.info.set(this.translation.t('login.resetSent', { email }));
      },
      error: (err: { status?: number }) => {
        this.loading.set(false);
        this.error.set(this.translation.t(err?.status === 429 ? 'login.errorRateLimit' : 'login.errorServer'));
      },
    });
  }

  resendVerification(): void {
    const email = this.notVerifiedEmail();
    if (!email) return;
    this.loading.set(true);
    this.authApi.resendVerification(email).subscribe({
      next: () => {
        this.loading.set(false);
        this.info.set(this.translation.t('login.linkResent'));
      },
      error: (err: { status?: number }) => {
        this.loading.set(false);
        this.error.set(this.translation.t(err?.status === 429 ? 'login.errorRateLimit' : 'login.errorServer'));
      },
    });
  }

  private handleLoginSuccess(response: LoginResponse): void {
    this.loading.set(false);
    this.state.startSession(response);
    // While signed out, authGuard turned the first navigation away, which leaves
    // the router believing it is already at "/" -- so a plain navigate(['/']) was
    // ignored as a same-URL navigation and the shell came up with an empty outlet
    // (a blank dashboard) until a reload. 'reload' makes the router run it anyway.
    this.router.navigate(['/'], { onSameUrlNavigation: 'reload' });
  }

}
