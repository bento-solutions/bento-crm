import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthApiService } from '../core/services/auth-api.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { AuthFrameComponent } from '../kit/auth-frame.component';
import { IconComponent } from '../kit/icon.component';

/**
 * Opened from the "Confirm your email address" link. Public: the person has no session until
 * their address is confirmed, so the token in the link is the only credential. Logic and calls
 * are bento-crm's (af1c5ff); only the template is new.
 */
@Component({
  selector: 'app-verify-email',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AuthFrameComponent, IconComponent],
  template: `
    <app-auth-frame label="Bento" [title]="title()">
      <div class="card p-6">
        @switch (state()) {
          @case ('checking') {
            <p class="flex items-center gap-3 py-8 text-[13px] text-secondary" role="status"><app-icon name="progress_activity" class="animate-spin" /> {{ 'verify.checking' | translate }}</p>
          }
          @case ('done') {
            <div class="grid gap-4" role="status">
              <span class="grid size-11 place-items-center rounded-[12px] bg-primary"><app-icon name="verified" /></span>
              <p class="text-[13px] font-semibold">{{ 'verify.done' | translate }}</p>
              <a href="/" class="btn btn-black h-11">{{ 'verify.signIn' | translate }}</a>
            </div>
          }
          @default {
            <div class="grid gap-4" role="alert">
              <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="link_off" /></span>
              <p class="text-[13px] font-semibold">{{ 'verify.failed' | translate }}</p>
              <p class="text-[12px] leading-relaxed text-secondary">{{ 'verify.failedHelp' | translate }}</p>
              <a href="/" class="btn btn-white h-11">{{ 'verify.signIn' | translate }}</a>
            </div>
          }
        }
      </div>
    </app-auth-frame>
  `,
})
export class VerifyEmailComponent {
  private route = inject(ActivatedRoute);
  private authApi = inject(AuthApiService);
  private i18n = inject(TranslationService);

  state = signal<'checking' | 'done' | 'failed'>('checking');
  protected title = computed(() => { this.i18n.currentLang(); return this.i18n.t('nx.id.verifyTitle'); });

  constructor() {
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';
    if (!token) {
      this.state.set('failed');
      return;
    }
    this.authApi.verifyEmail(token).subscribe({
      next: () => this.state.set('done'),
      error: () => this.state.set('failed'),
    });
  }
}
