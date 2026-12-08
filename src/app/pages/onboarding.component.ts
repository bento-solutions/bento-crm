import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { AuthApiService, isCheckEmail } from '../core/services/auth-api.service';
import { OrganizationApiService } from '../core/services/organization-api.service';
import { InvitationApiService, InvitationPreview } from '../core/services/invitation-api.service';
import { IDENTITY_PALETTE } from '../shared/ui/identity-color';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthFrameComponent } from '../kit/auth-frame.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { IconComponent } from '../kit/icon.component';

const INDUSTRIES = ['Technology', 'Finance', 'Consulting', 'Logistics', 'Retail', 'Education', 'Healthcare', 'Other'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD'];
const LOGO_COLORS = IDENTITY_PALETTE;

type StockIssueTrigger = 'DEAL_WON' | 'INVOICE_SENT' | 'MANUAL';

/** Same defaults as the server's StockSettings.defaultFor. */
function defaultStockTrigger(industry: string): StockIssueTrigger {
  switch (industry.trim().toLowerCase()) {
    case 'logistics': return 'DEAL_WON';
    case 'consulting': case 'finance': case 'education': case 'healthcare': return 'MANUAL';
    default: return 'INVOICE_SENT';
  }
}

/** Create an organisation, or join one with an invitation. Logic, calls and payloads are bento-crm's; only the template is new. */
@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, AuthFrameComponent, SegmentedComponent, IconComponent],
  template: `
    <app-auth-frame [label]="heading().label" [title]="heading().title">
      @if (checkEmail(); as sentTo) {
        <!-- The account exists but has no session yet: the emailed link confirms the address. Same panel whether or not the address was already registered (see the API). -->
        <div class="card grid gap-3 p-6" role="status">
          <span class="grid size-10 place-items-center rounded-[10px] bg-primary"><app-icon name="mark_email_unread" /></span>
          <p class="text-[13px] font-semibold">{{ 'nx.inv.checkInbox' | translate }}</p>
          <p class="text-[12px] leading-relaxed text-secondary">{{ 'nx.onb.checkInboxText' | translate: { email: sentTo } }}</p>
          <a href="/" class="btn btn-black h-11">{{ 'nx.inv.goToSignIn' | translate }}</a>
        </div>
      } @else {
      <app-segmented class="mb-2" [options]="modes()" [value]="mode()" (valueChange)="setMode($event === 'join' ? 'join' : 'create')" />
      <div class="card p-6">
        @if (error()) { <p class="field-error mb-4" role="alert">{{ error() }}</p> }
        @if (mode() === 'create') {
          <div class="mb-5 flex items-center gap-2" aria-hidden="true">
            @for (s of [1, 2]; track s) {
              <span class="h-1.5 rounded-full transition-all duration-200" [class]="(step() === s ? 'w-8 ' : 'w-4 ') + (step() >= s ? 'bg-black' : 'bg-bar')"></span>
            }
          </div>
          @if (step() === 1) {
            <form (ngSubmit)="goToStep2()" class="grid gap-4">
              <div><label for="full_name" class="field-label">{{ 'nx.onb.fullName' | translate }}</label>
                <input id="full_name" class="field" [(ngModel)]="adminName" name="adminName" type="text" placeholder="Jane Doe" autocomplete="name" required /></div>
              <div><label for="work_email" class="field-label">{{ 'nx.onb.workEmail' | translate }}</label>
                <input id="work_email" class="field" [(ngModel)]="adminEmail" name="adminEmail" type="email" placeholder="you@company.com" autocomplete="email" required /></div>
              <div><label for="password" class="field-label">{{ 'nx.onb.password' | translate }}</label>
                <input id="password" class="field" [(ngModel)]="adminPassword" name="adminPassword" type="password" [placeholder]="'nx.onb.passwordPlaceholder12' | translate" autocomplete="new-password" required minlength="12" />
                <p class="mt-1.5 text-[11px] text-secondary">{{ 'nx.onb.passwordRule' | translate }}</p></div>
              <div><label for="confirm_password" class="field-label">{{ 'nx.onb.confirmPassword' | translate }}</label>
                <input id="confirm_password" class="field" [(ngModel)]="confirmPassword" name="confirmPassword" type="password" [placeholder]="'nx.onb.confirmPlaceholder' | translate" autocomplete="new-password" required /></div>
              <button type="submit" class="btn btn-black mt-1 h-11">{{ 'nx.onb.continue' | translate }}</button>
            </form>
          }
          @if (step() === 2) {
            <form (ngSubmit)="submit()" class="grid gap-4">
              <div><label for="organization_name" class="field-label">{{ 'nx.onb.orgName' | translate }}</label>
                <input id="organization_name" class="field" [(ngModel)]="orgName" name="orgName" type="text" placeholder="Acme Inc." autocomplete="organization" required /></div>
              <div><label for="industry" class="field-label">{{ 'nx.onb.industry' | translate }}</label>
                <select id="industry" class="field" [(ngModel)]="orgIndustry" name="orgIndustry">
                  @for (i of industries; track i) { <option [value]="i">{{ 'nx.onb.industry.' + i | translate }}</option> }
                </select></div>
              <div><label for="stockTrigger" class="field-label">{{ 'nx.onb.stockTrigger' | translate }}</label>
                <select id="stockTrigger" class="field" [ngModel]="stockTrigger()" (ngModelChange)="stockTriggerChoice.set($event)" name="stockTrigger">
                  @for (t of stockTriggers; track t.value) { <option [value]="t.value">{{ 'nx.onb.stock.' + t.value | translate }}</option> }
                </select>
                <p class="mt-1.5 text-[11px] text-secondary">{{ 'nx.onb.stockHint' | translate }}</p></div>
              <div class="grid grid-cols-2 gap-3">
                <div><label for="timezone" class="field-label">{{ 'nx.onb.timezone' | translate }}</label>
                  <input id="timezone" class="field" [(ngModel)]="orgTimezone" name="orgTimezone" type="text" placeholder="Africa/Casablanca" /></div>
                <div><label for="currency" class="field-label">{{ 'nx.onb.currency' | translate }}</label>
                  <select id="currency" class="field" [(ngModel)]="orgCurrency" name="orgCurrency">
                    @for (c of currencies; track c) { <option [value]="c">{{ c }}</option> }
                  </select></div>
              </div>
              <div class="mt-1 flex gap-2">
                <button type="button" class="btn btn-white h-11 flex-1" (click)="step.set(1)" [disabled]="loading()">{{ 'nx.onb.back' | translate }}</button>
                <button type="submit" class="btn btn-black h-11 flex-1" [disabled]="loading()">{{ (loading() ? 'nx.onb.creating' : 'nx.onb.create') | translate }}</button>
              </div>
            </form>
          }
        } @else {
          @if (!invitePreview()) {
            <form (ngSubmit)="loadInvitePreview()" class="grid gap-4">
              <div><label for="invite_input" class="field-label">{{ 'nx.onb.inviteInput' | translate }} *</label>
                <div class="relative">
                  <app-icon name="link" [size]="18" class="absolute start-3 top-3 text-faint" />
                  <input id="invite_input" class="field num ps-10" [(ngModel)]="inviteInput" name="inviteInput" type="text" [placeholder]="'nx.onb.invitePlaceholder' | translate" required />
                </div>
                <p class="mt-1.5 text-[11px] text-secondary">{{ 'nx.onb.inviteHint' | translate }}</p></div>
              <button type="submit" class="btn btn-black mt-1 h-11" [disabled]="loadingInvite() || !inviteInput().trim()">{{ (loadingInvite() ? 'nx.onb.verifying' : 'nx.onb.findInvitation') | translate }}</button>
            </form>
          } @else {
            <dl class="tile mb-4 grid gap-2.5 px-4 py-3 text-[13px]">
              <div class="flex items-center justify-between gap-3"><dt class="text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.onb.workspace' | translate }}</dt><dd class="font-semibold">{{ invitePreview()!.organization_name }}</dd></div>
              <div class="flex items-center justify-between gap-3"><dt class="text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.onb.role' | translate }}</dt><dd><span class="chip chip-white">{{ invitePreview()!.role }}</span></dd></div>
              @if (invitePreview()!.team_name) {
                <div class="flex items-center justify-between gap-3"><dt class="text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.onb.team' | translate }}</dt><dd class="flex items-center gap-1 font-semibold"><app-icon name="groups" [size]="16" />{{ invitePreview()!.team_name }}</dd></div>
              }
            </dl>
            <form (ngSubmit)="submitJoin()" class="grid gap-4">
              <div><label for="join_email" class="field-label">{{ 'nx.onb.workEmail' | translate }}</label>
                <input id="join_email" class="field num" [value]="invitePreview()!.email" type="email" disabled /></div>
              <div><label for="join_name" class="field-label">{{ 'nx.onb.fullName' | translate }}</label>
                <input id="join_name" class="field" [(ngModel)]="joinDisplayName" name="joinDisplayName" type="text" placeholder="Jane Doe" autocomplete="name" required /></div>
              <div><label for="join_phone" class="field-label">{{ 'nx.onb.phone' | translate }} <span class="font-normal">{{ 'nx.onb.optional' | translate }}</span></label>
                <input id="join_phone" class="field" [(ngModel)]="joinPhone" name="joinPhone" type="tel" placeholder="+212-661-234567" autocomplete="tel" /></div>
              <div><label for="join_password" class="field-label">{{ 'nx.onb.password' | translate }}</label>
                <input id="join_password" class="field" [(ngModel)]="joinPassword" name="joinPassword" type="password" [placeholder]="'nx.onb.passwordPlaceholder8' | translate" autocomplete="new-password" required minlength="8" /></div>
              <div><label for="join_confirm" class="field-label">{{ 'nx.onb.confirmPassword' | translate }}</label>
                <input id="join_confirm" class="field" [(ngModel)]="joinConfirmPassword" name="joinConfirmPassword" type="password" [placeholder]="'nx.onb.confirmPlaceholder' | translate" autocomplete="new-password" required /></div>
              <div class="mt-1 flex gap-2">
                <button type="button" class="btn btn-white h-11" (click)="resetInvite()" [disabled]="loading()">{{ 'nx.onb.back' | translate }}</button>
                <button type="submit" class="btn btn-black h-11 flex-1" [disabled]="loading()">{{ loading() ? ('nx.onb.joining' | translate) : ('nx.onb.joinOrg' | translate: { name: invitePreview()!.organization_name }) }}</button>
              </div>
            </form>
          }
        }
      </div>
      }
      <p class="mt-5 text-[13px] text-secondary">{{ 'nx.onb.haveAccount' | translate }} <a href="/" class="font-semibold text-black">{{ 'nx.onb.signIn' | translate }}</a></p>
    </app-auth-frame>
  `,
})
export class OnboardingComponent {
  private i18n = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private state = inject(CrmStateService);
  private authApi = inject(AuthApiService);
  private orgApi = inject(OrganizationApiService);
  private invitationApi = inject(InvitationApiService);

  industries = INDUSTRIES;
  currencies = CURRENCIES;

  mode = signal<'create' | 'join'>('create');
  step = signal<1 | 2>(1);
  loading = signal(false);
  /** Set when the address has to be confirmed from an emailed link before anyone signs in. */
  checkEmail = signal<string | null>(null);
  error = signal('');

  // Create organization form signals
  adminName = signal('');
  adminEmail = signal('');
  adminPassword = signal('');
  confirmPassword = signal('');

  orgName = signal('');
  orgIndustry = signal(INDUSTRIES[0]);
  readonly stockTriggers: { value: StockIssueTrigger; label: string }[] = [
    { value: 'INVOICE_SENT', label: 'The invoice is sent' },
    { value: 'DEAL_WON', label: 'The deal is won' },
    { value: 'MANUAL', label: 'Only when I record it' },
  ];
  /** Set once the person picks a trigger; until then it follows the industry. */
  stockTriggerChoice = signal<StockIssueTrigger | null>(null);
  stockTrigger = computed(() => this.stockTriggerChoice() ?? defaultStockTrigger(this.orgIndustry()));
  orgTimezone = signal(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  orgCurrency = signal(CURRENCIES[0]);

  // Join organization signals
  inviteInput = signal('');
  loadingInvite = signal(false);
  invitePreview = signal<InvitationPreview | null>(null);
  joinDisplayName = signal('');
  joinPhone = signal('');
  joinPassword = signal('');
  joinConfirmPassword = signal('');

  constructor() {
    const queryToken = this.route.snapshot.queryParamMap.get('token');
    if (queryToken) {
      this.mode.set('join');
      this.inviteInput.set(queryToken);
      this.loadInvitePreview(queryToken);
    }
  }

  setMode(newMode: 'create' | 'join'): void {
    this.mode.set(newMode);
    this.error.set('');
  }

  extractToken(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.includes('token=')) {
      try {
        if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
          const url = new URL(trimmed);
          const t = url.searchParams.get('token');
          if (t) return t;
        }
        const match = trimmed.match(/[?&]token=([^&]+)/);
        if (match) return decodeURIComponent(match[1]);
      } catch {
        const match = trimmed.match(/token=([a-zA-Z0-9_-]+)/);
        if (match) return match[1];
      }
    }
    return trimmed;
  }

  loadInvitePreview(rawInput?: string): void {
    const token = this.extractToken(rawInput ?? this.inviteInput());
    if (!token) {
      this.error.set(this.i18n.t('nx.auth.onb1'));
      return;
    }

    this.error.set('');
    this.loadingInvite.set(true);

    this.invitationApi.preview(token).subscribe({
      next: (preview) => {
        this.invitePreview.set(preview);
        this.joinDisplayName.set(preview.display_name || '');
        this.loadingInvite.set(false);
      },
      error: (err) => {
        this.loadingInvite.set(false);
        const detail = err?.error?.detail || err?.error?.message || this.i18n.t('nx.auth.onb2');
        this.error.set(detail);
      }
    });
  }

  resetInvite(): void {
    this.invitePreview.set(null);
    this.error.set('');
  }

  submitJoin(): void {
    this.error.set('');
    const token = this.extractToken(this.inviteInput());

    if (!this.joinDisplayName().trim()) {
      this.error.set(this.i18n.t('nx.auth.onb3'));
      return;
    }
    if (this.joinPassword().length < 8) {
      this.error.set(this.i18n.t('nx.auth.onb4'));
      return;
    }
    if (this.joinPassword() !== this.joinConfirmPassword()) {
      this.error.set(this.i18n.t('nx.auth.onb5'));
      return;
    }

    this.loading.set(true);

    this.invitationApi.accept({
      token,
      display_name: this.joinDisplayName().trim(),
      password: this.joinPassword(),
      phone: this.joinPhone().trim() || undefined
    }).subscribe({
      next: (response) => {
        this.loading.set(false);
        if (isCheckEmail(response)) {
          this.checkEmail.set(response.email);
          return;
        }
        this.state.startSession(response);
        window.location.href = '/';
      },
      error: (err) => {
        this.loading.set(false);
        const detail = err?.error?.detail || err?.error?.message || this.i18n.t('nx.auth.onb6');
        this.error.set(detail);
      }
    });
  }

  goToStep2(): void {
    this.error.set('');

    if (!this.adminName().trim() || !this.adminEmail().trim() || !this.adminPassword()) {
      this.error.set(this.i18n.t('nx.auth.onb7'));
      return;
    }
    if (this.adminPassword().length < 12) {
      this.error.set(this.i18n.t('nx.auth.onb8'));
      return;
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).+$/.test(this.adminPassword())) {
      this.error.set(this.i18n.t('nx.auth.onb9'));
      return;
    }
    if (this.adminPassword() !== this.confirmPassword()) {
      this.error.set(this.i18n.t('nx.auth.onb5'));
      return;
    }

    this.step.set(2);
  }

  submit(): void {
    this.error.set('');

    if (!this.orgName().trim()) {
      this.error.set(this.i18n.t('nx.auth.onb10'));
      return;
    }

    this.loading.set(true);

    this.orgApi.create({
      name: this.orgName().trim(),
      industry: this.orgIndustry(),
      timezone: this.orgTimezone().trim() || 'UTC',
      default_currency: this.orgCurrency(),
      stock_issue_trigger: this.stockTrigger(),
      admin_name: this.adminName().trim(),
      admin_email: this.adminEmail().trim(),
      admin_password: this.adminPassword(),
    }).subscribe({
      next: (created) => {
        if (isCheckEmail(created)) {
          this.loading.set(false);
          this.checkEmail.set(created.email);
          return;
        }
        const org = created;
        const initials = org.name
          .split(/\s+/)
          .map(w => w[0])
          .filter(Boolean)
          .slice(0, 2)
          .join('')
          .toUpperCase();

        this.state.organization.set({
          id: org.id,
          name: org.name,
          logoInitials: initials || 'ORG',
          logoColor: LOGO_COLORS[Math.floor(Math.random() * LOGO_COLORS.length)],
          industry: org.industry || this.orgIndustry(),
          timezone: org.timezone || this.orgTimezone(),
          fiscalYearStart: org.fiscalYearStartMonth || 1,
          createdAt: org.createdAt ? new Date(org.createdAt) : new Date(),
        });

        this.authApi.login({ email: this.adminEmail().trim(), password: this.adminPassword() }).subscribe({
          next: (response) => {
            this.loading.set(false);
            this.state.startSession(response);
            this.router.navigate(['/']);
          },
          error: (err) => {
            console.error('Auto-login after onboarding failed:', err);
            this.loading.set(false);
            this.error.set(this.i18n.t('nx.auth.onb11'));
            this.router.navigate(['/']);
          }
        });
      },
      error: (err) => {
        console.error('Organization creation failed:', err);
        this.loading.set(false);
        const errorData = err?.error;
        let serverMsg = '';
        if (typeof errorData === 'string') {
          serverMsg = errorData;
        } else if (errorData?.detail) {
          serverMsg = errorData.detail;
        } else if (errorData?.message) {
          serverMsg = errorData.message;
        } else if (errorData?.error) {
          serverMsg = errorData.error;
        } else if (Array.isArray(errorData?.validation_errors) && errorData.validation_errors.length > 0) {
          serverMsg = errorData.validation_errors[0]?.message || errorData.validation_errors[0];
        } else if (Array.isArray(errorData?.errors) && errorData.errors.length > 0) {
          serverMsg = errorData.errors[0]?.defaultMessage || errorData.errors[0];
        }
        this.error.set(serverMsg || this.i18n.t('nx.auth.onb12'));
      }
    });
  }

  protected modes = computed<SegOption[]>(() => { this.i18n.currentLang(); return [{ value: 'create', label: this.i18n.t('nx.onb.modeCreate') }, { value: 'join', label: this.i18n.t('nx.onb.modeJoin') }]; });
  /** Header of the current step. */
  protected heading = computed(() => {
    this.i18n.currentLang();
    const t = (k: string, p?: Record<string, string>) => this.i18n.t(k, p);
    if (this.mode() === 'create') return this.step() === 1 ? { title: t('nx.onb.h.account'), label: t('nx.onb.h.accountSub') } : { title: t('nx.onb.h.org'), label: t('nx.onb.h.orgSub') };
    const p = this.invitePreview();
    if (!p) return { title: t('nx.onb.h.join'), label: t('nx.onb.h.joinSub') };
    return { title: t('nx.onb.h.joinOrg', { name: p.organization_name }), label: p.invited_by_name ? t('nx.onb.h.invitedBy', { name: p.invited_by_name }) : t('nx.onb.h.invited') };
  });
}
