import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { errorDetail } from '../pages/bank/bank-labels';
import { IconComponent } from '../kit/icon.component';
import { PortalAuthService, PortalFirmChoice } from './portal-auth.service';
import { PortalAuthFrameComponent } from './portal-auth-frame.component';

/**
 * Client portal sign-in. When the email is a client of several firms, the API answers with the
 * firms instead of a session: the client picks one and is signed in to that firm's portal.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-portal-login',
  imports: [FormsModule, RouterLink, TranslatePipe, IconComponent, PortalAuthFrameComponent],
  template: `
    <app-portal-auth-frame [heading]="'portal.login.title' | translate" [subheading]="(firms() ? 'portal.login.chooseFirm' : 'portal.login.subtitle') | translate">
      @if (firms(); as list) {
        <div class="grid gap-1.5">
          @for (f of list; track f.organizationId) {
            <button type="button" class="arow w-full items-center border-0 bg-white text-start" [disabled]="busy()" (click)="submit(f.organizationId)">
              <span class="arow-icon"><app-icon name="business" [size]="18" /></span>
              <span class="arow-title min-w-0 flex-1 truncate">{{ f.firmName }}</span>
              <app-icon name="chevron_right" [size]="18" class="text-secondary rtl:-scale-x-100" />
            </button>
          }
        </div>
        <button type="button" class="justify-self-start border-0 bg-transparent p-0 text-[13px] font-semibold text-black underline-offset-2 hover:underline" (click)="firms.set(null)">{{ 'portal.login.back' | translate }}</button>
      } @else {
        <form class="grid gap-4" (ngSubmit)="submit()">
          <label class="block"><span class="field-label">{{ 'portal.email' | translate }}</span>
            <input class="field" type="email" name="email" autocomplete="username" required [(ngModel)]="email" /></label>
          <label class="block"><span class="field-label">{{ 'portal.password' | translate }}</span>
            <input class="field" type="password" name="password" autocomplete="current-password" required [(ngModel)]="password" /></label>
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
          <button type="submit" class="btn btn-black h-11 w-full" [disabled]="busy() || !email.trim() || !password">
            {{ (busy() ? 'portal.login.signingIn' : 'portal.login.submit') | translate }}
          </button>
        </form>
        <a routerLink="/portal/forgot" class="justify-self-start text-[13px] font-semibold text-black underline-offset-2 hover:underline">{{ 'portal.login.forgot' | translate }}</a>
      }
    </app-portal-auth-frame>
  `,
})
export class PortalLoginComponent {
  private auth = inject(PortalAuthService);
  private router = inject(Router);
  private i18n = inject(TranslationService);

  email = '';
  password = '';
  busy = signal(false);
  error = signal<string | null>(null);
  firms = signal<PortalFirmChoice[] | null>(null);

  submit(organizationId?: string): void {
    if (this.busy() || !this.email.trim() || !this.password) return;
    this.busy.set(true);
    this.error.set(null);
    this.auth.login(this.email, this.password, organizationId).subscribe({
      next: r => {
        this.busy.set(false);
        if (r.kind === 'session') {
          void this.router.navigateByUrl('/portal');
        } else {
          this.firms.set(r.firms);
        }
      },
      error: e => {
        this.busy.set(false);
        this.firms.set(null);
        this.error.set(errorDetail(e) || this.i18n.t('portal.login.failed'));
      },
    });
  }
}
