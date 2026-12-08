import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { AuthApiService, LoginResponse, OrganizationChoice } from '../core/services/auth-api.service';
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
          <p class="tile mb-2 px-4 py-3 text-[12px] text-secondary"><strong class="font-semibold text-black">{{ 'login.singleOrgTitle' | translate }}:</strong> {{ 'login.singleOrgNotice' | translate }}</p>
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
    } @else {
      <app-auth-frame [label]="'login.subtitle' | translate" [title]="'login.title' | translate">
        <form class="card grid gap-4 p-6" (ngSubmit)="onLogin()">
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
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
          <a class="justify-self-end text-[12px] text-secondary">{{ 'login.forgotPassword' | translate }}</a>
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

        if (err.status === 429) {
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
