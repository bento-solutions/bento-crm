import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthApiService } from '../core/services/auth-api.service';
import { ApiClientError } from '../core/services/base-api.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthFrameComponent } from '../kit/auth-frame.component';
import { IconComponent } from '../kit/icon.component';

/**
 * Opened from the "Choose a new password" link. Public: the person can't sign in, which is why
 * they asked. Saving signs the account out everywhere, so it ends on the sign-in page.
 * Logic and calls are bento-crm's (af1c5ff); only the template is new.
 */
@Component({
  selector: 'app-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, AuthFrameComponent, IconComponent],
  template: `
    <app-auth-frame label="Bento" [title]="title()">
      <div class="card p-6">
        @if (done()) {
          <div class="grid gap-4" role="status">
            <span class="grid size-11 place-items-center rounded-[12px] bg-primary"><app-icon name="lock_reset" /></span>
            <p class="text-[13px] font-semibold">{{ 'reset.done' | translate }}</p>
            <a href="/" class="btn btn-black h-11">{{ 'verify.signIn' | translate }}</a>
          </div>
        } @else if (!token) {
          <div class="grid gap-4" role="alert">
            <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="link_off" /></span>
            <p class="text-[13px] leading-relaxed text-secondary">{{ 'reset.invalid' | translate }}</p>
            <a href="/" class="btn btn-white h-11">{{ 'verify.signIn' | translate }}</a>
          </div>
        } @else {
          <p class="mb-4 text-[13px] leading-relaxed text-secondary">{{ 'reset.subtitle' | translate }}</p>
          @if (error()) { <p class="field-error mb-4" role="alert">{{ error() }}</p> }
          <form (ngSubmit)="save()" class="grid gap-4">
            <div><label for="reset_password" class="field-label">{{ 'reset.password' | translate }}</label>
              <input id="reset_password" class="field" [(ngModel)]="password" name="password" type="password" autocomplete="new-password" required minlength="12" /></div>
            <div><label for="reset_confirm" class="field-label">{{ 'reset.confirm' | translate }}</label>
              <input id="reset_confirm" class="field" [(ngModel)]="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" required /></div>
            <button type="submit" class="btn btn-black mt-1 h-11" [disabled]="saving()">{{ (saving() ? 'reset.saving' : 'reset.save') | translate }}</button>
          </form>
        }
      </div>
    </app-auth-frame>
  `,
})
export class ResetPasswordComponent {
  private route = inject(ActivatedRoute);
  private authApi = inject(AuthApiService);
  private i18n = inject(TranslationService);

  readonly token = this.route.snapshot.queryParamMap.get('token') ?? '';
  password = '';
  confirmPassword = '';
  saving = signal(false);
  done = signal(false);
  error = signal('');
  protected title = computed(() => { this.i18n.currentLang(); return this.i18n.t('reset.title'); });

  save(): void {
    this.error.set('');
    if (this.password.length < 12) {
      this.error.set(this.i18n.t('reset.tooShort'));
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error.set(this.i18n.t('reset.mismatch'));
      return;
    }
    this.saving.set(true);
    this.authApi.resetPassword(this.token, this.password).subscribe({
      next: () => {
        this.saving.set(false);
        this.done.set(true);
      },
      error: (err: ApiClientError) => {
        this.saving.set(false);
        this.error.set(err?.status === 404 ? this.i18n.t('reset.invalid') : err?.detail || this.i18n.t('login.errorServer'));
      },
    });
  }
}
