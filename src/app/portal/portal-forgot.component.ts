import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { errorDetail } from '../pages/bank/bank-labels';
import { PortalAuthService } from './portal-auth.service';
import { PortalAuthFrameComponent } from './portal-auth-frame.component';
import { PortalNoticeComponent } from './portal-ui';

/**
 * Forgotten password: asks for a reset link. The answer never says whether an account exists for
 * the email, so the page shows the same neutral message either way. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-portal-forgot',
  imports: [FormsModule, RouterLink, TranslatePipe, PortalAuthFrameComponent, PortalNoticeComponent],
  template: `
    <app-portal-auth-frame [heading]="'portal.forgot.title' | translate" [subheading]="'portal.forgot.subtitle' | translate">
      @if (sent()) {
        <app-portal-notice tone="success">{{ 'portal.forgot.sent' | translate }}</app-portal-notice>
      } @else {
        <form class="grid gap-4" (ngSubmit)="submit()">
          <label class="block"><span class="field-label">{{ 'portal.email' | translate }}</span>
            <input class="field" type="email" name="email" autocomplete="username" required [(ngModel)]="email" /></label>
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
          <button type="submit" class="btn btn-black h-11 w-full" [disabled]="busy() || !email.trim()">{{ 'portal.forgot.submit' | translate }}</button>
        </form>
      }
      <a routerLink="/portal/login" class="justify-self-start text-[13px] font-semibold text-black underline-offset-2 hover:underline">{{ 'portal.toLogin' | translate }}</a>
    </app-portal-auth-frame>
  `,
})
export class PortalForgotComponent {
  private auth = inject(PortalAuthService);
  private i18n = inject(TranslationService);

  email = '';
  busy = signal(false);
  sent = signal(false);
  error = signal<string | null>(null);

  submit(): void {
    if (this.busy() || !this.email.trim()) return;
    this.busy.set(true);
    this.error.set(null);
    this.auth.forgot(this.email).subscribe({
      next: () => { this.busy.set(false); this.sent.set(true); },
      error: e => {
        this.busy.set(false);
        this.error.set(errorDetail(e) || this.i18n.t('portal.error'));
      },
    });
  }
}
