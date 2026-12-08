import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from '../kit/icon.component';
import { PortalAuthService } from './portal-auth.service';
import { PortalApi } from './portal-api.service';
import { PortalSessionStore } from './portal-session';
import { PortalLanguageComponent } from './portal-language.component';
import { environment } from '../../environments/environment';

/** The firm's logo as an image URL: stored paths are served from the API host, like the staff sidebar's. */
export function firmLogoSrc(url: string | null | undefined): string {
  if (!url) return '';
  if (/^(https?:|data:)/.test(url)) return url;
  const base = environment.apiUrl.replace(/\/api\/v1\/?$/, '');
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

/**
 * The client portal's own frame: the firm's name and logo, a short navigation (a bottom bar on
 * phones, a row of pills on wider screens) and sign-out. No staff navigation, no voice bar.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-portal-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe, IconComponent, PortalLanguageComponent],
  template: `
    <div class="mx-auto min-h-dvh w-full max-w-[960px] px-4 pb-24 min-[640px]:pb-10">
      <header class="flex items-center gap-3 py-4">
        <a routerLink="/portal" class="flex min-w-0 flex-1 items-center gap-3 text-black no-underline">
          @if (logoUrl()) {
            <img [src]="logoUrl()" alt="" class="h-[38px] w-auto max-w-28 flex-none object-contain" />
          } @else {
            <span class="grid size-[38px] flex-none place-items-center rounded-[10px] bg-black text-white"><app-icon name="business" [size]="20" /></span>
          }
          <span class="min-w-0">
            <span class="block truncate text-[17px] font-semibold leading-tight tracking-tight">{{ me()?.firmName || ('portal.title' | translate) }}</span>
            <span class="block truncate text-[12px] text-secondary">{{ me()?.companyName || me()?.email }}</span>
          </span>
        </a>
        <app-portal-language />
        <button type="button" class="btn btn-surface h-[34px] flex-none px-3 text-[12px]" (click)="logout()" [attr.aria-label]="'portal.signOut' | translate">
          <app-icon name="logout" [size]="18" class="rtl:-scale-x-100" /><span class="hidden min-[640px]:inline">{{ 'portal.signOut' | translate }}</span>
        </button>
      </header>

      <nav class="hscroll hidden gap-2 pb-2 min-[640px]:flex" [attr.aria-label]="'portal.nav' | translate">
        @for (n of nav; track n.route) {
          <a class="pill" [routerLink]="n.route" routerLinkActive="!bg-black !text-white" [routerLinkActiveOptions]="{ exact: n.exact }" ariaCurrentWhenActive="page">
            <app-icon [name]="n.icon" [size]="18" />{{ n.label | translate }}
          </a>
        }
      </nav>

      <main class="pt-4">
        <router-outlet />
      </main>

      <!-- Phones: the sections sit under the thumb. -->
      <nav class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white min-[640px]:hidden" [attr.aria-label]="'portal.nav' | translate">
        @for (n of nav; track n.route) {
          <a [routerLink]="n.route" routerLinkActive="!text-black font-semibold" [routerLinkActiveOptions]="{ exact: n.exact }" ariaCurrentWhenActive="page"
             class="flex min-w-0 flex-col items-center gap-0.5 py-2 text-secondary no-underline">
            <app-icon [name]="n.icon" [size]="22" />
            <span class="max-w-full truncate px-1 text-[11px]">{{ n.short | translate }}</span>
          </a>
        }
      </nav>
    </div>
  `,
})
export class PortalShellComponent implements OnInit {
  private auth = inject(PortalAuthService);
  private api = inject(PortalApi);
  private store = inject(PortalSessionStore);

  readonly me = this.store.me;
  readonly logoUrl = computed(() => firmLogoSrc(this.me()?.firmLogoUrl));

  readonly nav = [
    { route: '/portal', icon: 'home', label: 'portal.nav.home', short: 'portal.nav.home', exact: true },
    { route: '/portal/checklists', icon: 'checklist', label: 'portal.nav.checklists', short: 'portal.nav.checklistsShort', exact: false },
    { route: '/portal/invoices', icon: 'receipt_long', label: 'portal.nav.invoices', short: 'portal.nav.invoices', exact: false },
    { route: '/portal/missions', icon: 'work', label: 'portal.nav.missions', short: 'portal.nav.missions', exact: false },
    { route: '/portal/tax', icon: 'event_note', label: 'portal.nav.tax', short: 'portal.nav.taxShort', exact: false },
  ];

  ngOnInit(): void {
    // Keeps the firm's name and logo current (they may have changed since sign-in).
    this.api.me().subscribe({ next: me => this.store.setMe(me), error: () => { /* a 401 already signs out */ } });
  }

  logout(): void {
    this.auth.logout();
  }
}
