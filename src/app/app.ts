import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { Subscription, firstValueFrom, interval, of } from 'rxjs';
import { catchError, filter, timeout } from 'rxjs/operators';
import { AuthApiService, OrganizationChoice } from './core/services/auth-api.service';
import { ToastService } from './services/toast.service';
import { CRM_ROLES, CrmStateService } from './services/crm-state.service';
import { TranslationService } from './services/translation.service';
import { WhatsAppInboxStore } from './services/domains/whatsapp-inbox.service';
import { NativeService } from './core/services/native.service';
import { LanguageCode } from './core/i18n/language';
import { TranslatePipe } from './pipes/translate.pipe';
import { LoginComponent } from './pages/login.component';
import { MAIN_TABS, MAX_VISIBLE_MAIN, MainKey, MainTab } from './tabs';
import { TabsService } from './tabs.service';
import { BrandMarkComponent } from './kit/brand-mark.component';
import { AvatarComponent } from './kit/avatar.component';
import { AvatarStackComponent } from './kit/avatar-stack.component';
import { IconComponent } from './kit/icon.component';
import { SegmentedComponent, SegOption } from './kit/segmented.component';
import { AlertRowsComponent } from './kit/alert-rows.component';
import { DialogComponent } from './kit/dialog.component';
import { ToastsComponent } from './kit/toasts.component';
import { ConfirmDialogComponent } from './kit/confirm-dialog.component';
import { SearchPaletteComponent } from './shell/search-palette.component';
import { SupportModalComponent } from './shell/support-modal.component';
import { NotificationInboxDrawerComponent } from './shell/notification-inbox-drawer.component';
import { AssistantPanelComponent } from './shell/assistant-panel.component';
import { VoiceBarComponent } from './kit/voice-bar.component';
import { VoiceRegistry } from './voice/voice-registry.service';
import { VoiceError } from './voice/voice.service';

/** Application shell: the reference top bar (no sidebar), the alerts popover and the avatar menu. */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, FormsModule, TranslatePipe, LoginComponent, BrandMarkComponent, AvatarComponent, AvatarStackComponent, IconComponent,
    SegmentedComponent, AlertRowsComponent, DialogComponent, ToastsComponent, ConfirmDialogComponent, SearchPaletteComponent, VoiceBarComponent,
    SupportModalComponent, NotificationInboxDrawerComponent, AssistantPanelComponent],
  template: `
    <!-- Pay-by-Link and shared-file pages are for outsiders: always bare, even when a signed-in user opens one. -->
    @if (route().startsWith('/pay/') || route().startsWith('/f/')) {
      <router-outlet />
    } @else if (isPortal()) {
      <!-- The client portal has its own frame and session, whoever else is signed in. -->
      <router-outlet />
      <app-toasts />
    } @else if (state.isAuthenticated() && state.currentUserStatus() === 'failed') {
      <!-- The account and its permissions could not be checked with the server (bento-crm b6af858). -->
      <div class="grid min-h-dvh place-items-center p-6">
        <div class="card grid w-full max-w-md gap-4 p-6">
          <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="cloud_off" /></span>
          <div>
            <h2 class="text-[18px] font-medium">{{ 'nx.id.loadFailedTitle' | translate }}</h2>
            <p class="mt-1 text-[13px] text-secondary">{{ 'nx.id.loadFailedText' | translate }}</p>
          </div>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-white" (click)="state.logout({ reason: 'reconnect' })">{{ 'nx.id.signInAgain' | translate }}</button>
            <button type="button" class="btn btn-black" (click)="state.retrySessionInit()">{{ 'nx.id.retry' | translate }}</button>
          </div>
        </div>
      </div>
      <app-toasts />
    } @else if (state.isAuthenticated()) {
      <div class="mx-auto flex min-h-dvh max-w-[1720px] flex-col px-4 pb-[calc(16px+var(--voice-h,0px))] min-[1024px]:px-[22px] min-[1024px]:pb-[calc(22px+var(--voice-h,0px))]">
        <header class="print:hidden relative flex flex-wrap items-center gap-x-2 gap-y-3 py-4 min-[1024px]:flex-nowrap min-[1024px]:py-[26px]">
          <a routerLink="/" class="flex flex-none items-center min-[1024px]:w-[24.6%]" [attr.aria-label]="'nx.a11y.home' | translate" (click)="tabs.prefer('overview')">
            <app-brand-mark [size]="38" />
          </a>
          <div class="order-3 flex flex-none items-center gap-3 min-[1024px]:order-none">
            <app-avatar-stack [names]="teamNames()" [max]="3" [size]="40" />
            @if (state.hasAuthority('USERS_WRITE')) {
              <button type="button" class="btn btn-white h-10 px-4" (click)="openInvite()"><app-icon name="add" [size]="18" /> {{ 'nx.top.addManager' | translate }}</button>
            }
          </div>
          <nav class="hscroll order-4 -mx-4 flex w-[calc(100%+2rem)] flex-none gap-1 px-4 min-[1024px]:order-none min-[1024px]:mx-0 min-[1024px]:ms-auto min-[1024px]:w-auto min-[1024px]:px-0" [attr.aria-label]="'nx.a11y.main' | translate">
            @for (t of tabs.visibleMains(); track t.key) {
              <a class="pill h-10 px-[19px] text-[13px]" [class.bg-white]="tabs.activeMain()?.key !== t.key" [routerLink]="tabs.entry(t).route" [queryParams]="tabs.entry(t).query"
                [attr.aria-current]="tabs.activeMain()?.key === t.key ? 'page' : null" (click)="tabs.prefer(t.key)">{{ t.label | translate }}</a>
            }
            <!-- Every parent module: tick to keep it in the top bar (five at most), or click its name to open it. -->
            <button type="button" class="pill h-10 w-10 flex-none justify-center px-0" [class.bg-white]="!tabs.activeHidden()" [class.is-active]="tabs.activeHidden()" data-pop
              (click)="toggleModules()" [attr.aria-expanded]="modulesOpen()" aria-haspopup="menu"
              [attr.aria-label]="tabs.activeHidden() ? ('nx.top.modules' | translate) + ', ' + (tabs.activeMain()!.label | translate) : ('nx.top.modules' | translate)">
              <app-icon name="more_horiz" [size]="20" />
            </button>
          </nav>
          @if (modulesOpen()) {
            <div class="popover absolute end-0 top-[calc(100%-8px)] z-50 w-[min(300px,calc(100vw-2rem))] p-3 min-[1024px]:end-[120px]" role="menu" data-pop [attr.aria-label]="'nx.top.modules' | translate">
              <p class="px-2 pb-2 pt-1 text-[12px] text-secondary">{{ 'nx.top.modulesHint' | translate: { n: maxVisible } }}</p>
              @for (t of mainTabs; track t.key) {
                <div class="arow items-center gap-3 py-2">
                  <input type="checkbox" class="accent-black size-4 flex-none" [checked]="tabs.isVisible(t.key)"
                    [disabled]="tabs.isVisible(t.key) ? !tabs.canHide(t.key) : !tabs.canShow(t.key)"
                    (change)="setModuleVisible(t.key, $any($event.target).checked, $event)"
                    [attr.aria-label]="('nx.top.showInBar' | translate) + ': ' + (t.label | translate)" />
                  <a role="menuitem" class="arow-title flex-1 text-inherit no-underline" [class.font-semibold]="tabs.activeMain()?.key === t.key"
                    [routerLink]="tabs.entry(t).route" [queryParams]="tabs.entry(t).query" (click)="modulesOpen.set(false); tabs.prefer(t.key)">{{ t.label | translate }}</a>
                </div>
              }
            </div>
          }
          <div class="relative ms-auto flex flex-none items-center gap-1 min-[1024px]:ms-[30px]" data-pop>
            <button type="button" class="btn btn-white btn-icon relative" (click)="toggleAlerts()" [attr.aria-expanded]="alertsOpen()"
              [attr.aria-label]="('nx.alerts.title' | translate) + (state.unreadNotificationsCount() ? ' (' + state.unreadNotificationsCount() + ')' : '')">
              <app-icon name="notifications" />
              @if (state.unreadNotificationsCount() > 0) { <span class="absolute end-[10px] top-[8px] size-[7px] rounded-full bg-alert"></span> }
            </button>
            <button type="button" class="border-0 bg-transparent p-0" (click)="toggleMenu()" [attr.aria-expanded]="menuOpen()" [attr.aria-label]="'nx.top.account' | translate">
              <app-avatar [name]="userName()" [size]="40" [square]="true" tone="dark" />
            </button>

            @if (alertsOpen()) {
              <div class="popover absolute end-0 top-[52px] z-50 flex max-h-[min(640px,calc(100dvh-110px))] w-[min(440px,calc(100vw-2rem))] flex-col p-3" role="dialog" [attr.aria-label]="'nx.alerts.title' | translate">
                <div class="flex items-center justify-between gap-3 px-2 pb-2 pt-1">
                  <h2 class="text-[18px] font-medium">{{ 'nx.alerts.title' | translate }}</h2>
                  <app-segmented class="w-[132px]" [onWhite]="true" [options]="alertFilters()" [(value)]="alertFilter" />
                </div>
                <div class="min-h-0 flex-1 overflow-y-auto">
                  <app-alert-rows [rows]="alertRows()" (opened)="alertsOpen.set(false)" />
                </div>
                <div class="flex items-center justify-between gap-2 px-1 pt-2">
                  <a class="btn btn-surface h-11 px-7" routerLink="/" [queryParams]="{ tab: 'alerts' }" (click)="alertsOpen.set(false); tabs.prefer('overview')">{{ 'nx.alerts.viewAll' | translate }}</a>
                  <button type="button" class="btn btn-white h-11 px-4" (click)="state.markAllNotificationsRead()" [disabled]="!state.unreadNotificationsCount()">{{ 'nx.alerts.markAllRead' | translate }}</button>
                </div>
              </div>
            }

            @if (menuOpen()) {
              <div class="popover absolute end-0 top-[52px] z-50 w-[272px] p-3" role="menu">
                <div class="flex items-center gap-2 px-2 pb-3 pt-1">
                  @if (orgLogoUrl()) { <img class="size-6 flex-none rounded-[6px] object-contain" [src]="orgLogoUrl()" [alt]="state.organization().name || ('nx.fix.orgLogo' | translate)" /> }
                  <p class="truncate text-[13px] font-semibold">{{ state.organization().name || 'Bento' }}</p>
                </div>
                <div class="flex items-center gap-3 px-2 pb-3 pt-1">
                  <app-avatar [name]="userName()" [size]="36" [square]="true" tone="dark" />
                  <div class="min-w-0">
                    <p class="truncate text-[14px] font-medium">{{ userName() }}</p>
                    <p class="truncate text-[12px] text-secondary">{{ userRole() }}</p>
                  </div>
                </div>
                <!-- Every organization of this account: switching opens a session in another one without the password (bento-crm af1c5ff). -->
                <p class="px-2 pb-1 text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ 'nx.id.organizations' | translate }}</p>
                @for (org of myOrganizations(); track org.organization_id) {
                  <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2 text-start" [attr.aria-current]="org.organization_id === currentOrganizationId() ? 'true' : null"
                    [disabled]="switchingTo() !== null" (click)="switchOrganization(org.organization_id)">
                    <app-icon [name]="switchingTo() === org.organization_id ? 'progress_activity' : org.organization_id === currentOrganizationId() ? 'check' : 'apartment'" [class]="switchingTo() === org.organization_id ? 'animate-spin' : ''" />
                    <span class="arow-title min-w-0 flex-1 truncate">{{ org.organization_name }}</span>
                  </button>
                }
                <a role="menuitem" class="arow items-center py-2" routerLink="/organizations/new" (click)="menuOpen.set(false)"><app-icon name="add" /><span class="arow-title">{{ 'nx.id.org.new' | translate }}</span></a>
                <div class="my-1.5 h-px bg-tile"></div>
                <a role="menuitem" class="arow items-center py-2.5" routerLink="/profile" (click)="menuOpen.set(false)"><app-icon name="person" /><span class="arow-title">{{ 'nx.top.profile' | translate }}</span></a>
                <a role="menuitem" class="arow items-center py-2.5" routerLink="/settings" (click)="menuOpen.set(false)"><app-icon name="settings" /><span class="arow-title">{{ 'nx.top.settings' | translate }}</span></a>
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2.5 text-start" (click)="openSearch()">
                  <app-icon name="search" /><span class="arow-title flex-1">{{ 'nx.top.search' | translate }}</span><span class="chip chip-neutral">Ctrl K</span>
                </button>
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2.5 text-start" (click)="menuOpen.set(false); assistantOpen.set(!assistantOpen())" [attr.aria-expanded]="assistantOpen()">
                  <app-icon name="chat_bubble" /><span class="arow-title">{{ 'assistant.title' | translate }}</span>
                </button>
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2.5 text-start" (click)="openInbox()">
                  <app-icon name="mail" /><span class="arow-title flex-1">{{ 'nx.msc.shell.messages' | translate }}</span>
                  @if (state.unreadInboxCount() > 0) { <span class="chip chip-neutral num">{{ state.unreadInboxCount() }}</span> }
                </button>
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2.5 text-start" (click)="openSupportModal()">
                  <app-icon name="help" /><span class="arow-title">{{ 'common.helpSupport' | translate }}</span>
                </button>
                <div class="px-1 py-2"><app-segmented [onWhite]="true" [options]="languages" [value]="i18n.currentLang()" (valueChange)="setLanguage($event)" /></div>
                <button type="button" role="menuitem" class="arow w-full items-center border-0 bg-transparent py-2.5 text-start" (click)="onLogout()">
                  <app-icon name="logout" class="rtl:-scale-x-100" /><span class="arow-title">{{ 'nx.top.signOut' | translate }}</span>
                </button>
              </div>
            }
          </div>
        </header>
        <main class="flex min-h-0 flex-1 flex-col"><router-outlet /></main>
      </div>

      <app-search-palette [open]="searchOpen()" [seed]="searchSeed()" (closed)="searchOpen.set(false)" />
      <app-dialog [open]="inviteOpen()" [title]="'nx.top.addManager' | translate" [subtitle]="'nx.invite.hint' | translate" [closeLabel]="'nx.common.close' | translate" (closed)="inviteOpen.set(false)">
        <form class="card grid gap-3 p-4" (ngSubmit)="sendInvite()">
          <label><span class="field-label">{{ 'nx.invite.email' | translate }}</span>
            <input class="field" type="email" name="email" [(ngModel)]="inviteEmail" required autocomplete="off" /></label>
          <label><span class="field-label">{{ 'nx.invite.name' | translate }}</span>
            <input class="field" name="name" [(ngModel)]="inviteName" maxlength="80" /></label>
          <div class="mt-1 flex justify-end"><button type="submit" class="btn btn-black" [disabled]="!validEmail()">{{ 'nx.invite.send' | translate }}</button></div>
        </form>
      </app-dialog>
      <!-- Loaded after first paint (or at once when asked for) to keep them out of the initial bundle. -->
      @defer (on idle; when supportRequested()) {
        <app-support-modal #supportModal />
      }
      @defer (on idle; when drawerOpen()) {
        <app-notification-inbox-drawer [drawerType]="drawerType()" [open]="drawerOpen()" (closed)="closeDrawer()" (switchType)="drawerType.set($event)" (notificationOpened)="onNotificationOpened()" />
      }
      @defer (when assistantOpen()) {
        <app-assistant-panel [open]="assistantOpen()" (closed)="assistantOpen.set(false)" />
      }
      <app-voice-bar class="print:hidden" />
      <app-toasts />
      <app-confirm-dialog />
    } @else {
      <!-- A signed-out visitor reaches organisation creation, invitation acceptance and the emailed links that confirm an address or choose a new password; everything else is the sign-in screen. -->
      @if (route().startsWith('/onboarding') || route().startsWith('/invite') || route().startsWith('/verify-email') || route().startsWith('/reset-password')) {
        <router-outlet />
      } @else {
        @defer (on immediate) { <app-login /> }
      }
      <app-toasts />
    }
  `,
})
export class App implements OnInit, OnDestroy {
  protected state = inject(CrmStateService);
  protected tabs = inject(TabsService);
  protected i18n = inject(TranslationService);
  private router = inject(Router);
  private inbox = inject(WhatsAppInboxStore);
  private native = inject(NativeService);
  private authApi = inject(AuthApiService);
  private toast = inject(ToastService);

  protected readonly mainTabs: MainTab[] = MAIN_TABS;
  protected readonly maxVisible = MAX_VISIBLE_MAIN;
  protected modulesOpen = signal(false);
  protected readonly languages: SegOption[] = this.i18n.availableLanguages.map(l => ({ value: l.code, label: l.code.toUpperCase() }));
  protected route = this.tabs.path;

  protected alertsOpen = signal(false);
  protected menuOpen = signal(false);
  protected searchOpen = signal(false);
  protected searchSeed = signal('');
  protected inviteOpen = signal(false);
  protected alertFilter = signal('all');
  protected inviteEmail = '';
  protected inviteName = '';

  /** The inbox stream feeds the unread count, so it runs whenever the user may read WhatsApp. */
  private inboxLifecycle = effect(() => {
    if (this.state.isAuthenticated() && this.state.currentUserAuthorities().has('WHATSAPP_READ')) this.inbox.start(); else this.inbox.stop();
  });
  /** In the mobile app, a signed-in user's phone registers for push notifications (no-op on the web). */
  private pushRegistration = effect(() => {
    if (this.state.isAuthenticated() && this.state.currentUserStatus() === 'loaded') void this.native.registerPush();
  });

  /** What the voice bar may do in the frame around the pages. */
  private voiceActions = inject(VoiceRegistry).provide({
    'shell.search': query => this.openSearch(String(query ?? '')),
    'shell.alerts': () => { if (!this.alertsOpen()) this.toggleAlerts(); },
    'shell.invite': () => this.openInvite(),
    'shell.language': code => this.setLanguage(String(code)),
    'shell.signOut': () => this.onLogout(),
    'shell.org.new': () => { this.closePopovers(); void this.router.navigate(['/organizations/new']); },
    /** Matches the spoken name against the account's organizations, as listed in the account menu. */
    'shell.org.switch': async name => {
      const result = await firstValueFrom(this.authApi.organizations());
      this.myOrganizations.set(result.organizations);
      this.currentOrganizationId.set(result.current_organization_id);
      const spoken = String(name ?? '').trim().toLowerCase();
      const org = result.organizations.find(o => o.organization_name.toLowerCase() === spoken)
        ?? result.organizations.find(o => o.organization_name.toLowerCase().includes(spoken));
      if (!spoken || !org) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      if (org.organization_id === result.current_organization_id) throw new VoiceError('nx.id.alreadyIn', { name: org.organization_name });
      this.switchOrganization(org.organization_id);
    },
    'shell.back': () => history.back(),
    'shell.assistant': on => { this.closePopovers(); this.assistantOpen.set(!!on); },
    'shell.support': on => { this.closePopovers(); if (on === false) this.supportModal()?.closeModal(); else this.openSupportModal(); },
    'shell.drawer': type => { this.closePopovers(); if (type === 'inbox') this.openInbox(); else if (type === 'notifications') this.openNotifications(); else this.closeDrawer(); },
    'shell.notifications.readAll': () => this.state.markAllNotificationsRead(),
    'shell.modules': () => { if (!this.modulesOpen()) this.toggleModules(); },
    // A refused change (a sixth module, or the last one) opens the menu, where the limit shows.
    'shell.modules.show': key => { if (!this.tabs.setVisible(key as MainKey, true) && !this.modulesOpen()) this.toggleModules(); },
    'shell.modules.hide': key => { if (!this.tabs.setVisible(key as MainKey, false) && !this.modulesOpen()) this.toggleModules(); },
  }, true);

  // ── Carried over from bento-crm's shell: support modal, notification drawer, assistant panel ──
  /** Queried by name: a class-based query would pull the lazily loaded modal into the initial bundle. */
  private readonly supportModal = viewChild<SupportModalComponent>('supportModal');
  /** Set when the modal is asked for before its code has arrived; it opens as soon as it renders. */
  protected readonly supportRequested = signal(false);
  private openRequestedSupport = effect(() => {
    const modal = this.supportModal();
    if (modal && this.supportRequested()) {
      this.supportRequested.set(false);
      modal.openModal();
    }
  });
  /** The AI assistant side panel; once opened it stays loaded, so the conversation survives closing it. */
  protected assistantOpen = signal(false);
  protected drawerOpen = signal(false);
  protected drawerType = signal<'notifications' | 'inbox'>('notifications');

  protected openNotifications(): void {
    this.drawerType.set('notifications');
    this.drawerOpen.set(true);
    // Fresh assignments must appear the moment the bell is opened.
    this.state.refreshNotifications();
  }
  protected openInbox(): void {
    this.menuOpen.set(false);
    this.drawerType.set('inbox');
    this.drawerOpen.set(true);
  }
  protected closeDrawer(): void { this.drawerOpen.set(false); }
  protected onNotificationOpened(): void { this.closeDrawer(); }
  protected openSupportModal(): void {
    this.menuOpen.set(false);
    const modal = this.supportModal();
    if (modal) {
      modal.openModal();
    } else {
      this.supportRequested.set(true);
    }
  }
  private closePopovers(): void { this.alertsOpen.set(false); this.menuOpen.set(false); this.modulesOpen.set(false); }

  protected toggleModules(): void { this.alertsOpen.set(false); this.menuOpen.set(false); this.modulesOpen.update(v => !v); }
  /** A refused tick (sixth module, or the last one) springs back. */
  protected setModuleVisible(key: MainKey, on: boolean, event: Event): void {
    if (!this.tabs.setVisible(key, on)) (event.target as HTMLInputElement).checked = !on;
  }

  /** The organisation's logo, as in bento-crm's sidebar; empty when none is set. */
  protected orgLogoUrl = computed(() => this.state.resolveLogoUrl(this.state.organization().logoUrl));

  private me = computed(() => this.state.users().find(u => u.id === this.state.currentUserId()));
  protected userName = computed(() => this.me()?.displayName || 'User');
  protected userRole = computed(() => CRM_ROLES.find(r => r.id === this.me()?.roleId)?.label || '');
  protected teamNames = computed(() => this.state.users().filter(u => u.id !== this.state.currentUserId()).map(u => u.displayName).filter(Boolean));

  protected alertFilters = computed<SegOption[]>(() => { this.i18n.currentLang(); return [{ value: 'all', label: this.i18n.t('nx.alerts.all') }, { value: 'unread', label: this.i18n.t('nx.alerts.unreadTab') }]; });
  protected alertRows = computed(() => {
    const all = this.state.notifications();
    return (this.alertFilter() === 'unread' ? all.filter(n => !n.read) : all).slice(0, 30);
  });

  protected isPortal(): boolean { const r = this.route(); return r === '/portal' || r.startsWith('/portal/'); }

  protected toggleAlerts(): void {
    this.menuOpen.set(false);
    this.modulesOpen.set(false);
    this.alertsOpen.update(v => !v);
    // Fresh assignments must appear the moment the bell is opened.
    if (this.alertsOpen()) this.state.refreshNotifications();
  }
  protected toggleMenu(): void {
    this.alertsOpen.set(false);
    this.modulesOpen.set(false);
    this.menuOpen.update(v => !v);
    if (this.menuOpen()) this.loadMyOrganizations();
  }

  /** The account's organizations, for the switcher in the account menu. */
  protected myOrganizations = signal<OrganizationChoice[]>([]);
  protected currentOrganizationId = signal<string | null>(null);
  protected switchingTo = signal<string | null>(null);

  private loadMyOrganizations(): void {
    this.authApi.organizations().subscribe({
      next: result => {
        this.myOrganizations.set(result.organizations);
        this.currentOrganizationId.set(result.current_organization_id);
      },
      error: () => this.myOrganizations.set([]),
    });
  }

  protected switchOrganization(organizationId: string): void {
    if (organizationId === this.currentOrganizationId() || this.switchingTo()) return;
    this.switchingTo.set(organizationId);
    const refreshToken = typeof localStorage !== 'undefined' ? localStorage.getItem('refreshToken') : null;
    this.authApi.switchOrganization(organizationId, refreshToken).subscribe({
      next: session => {
        this.state.startSession(session);
        // Everything loaded belongs to the organization being left: start over in the new one.
        window.location.href = '/';
      },
      error: () => {
        this.switchingTo.set(null);
        this.toast.show(this.i18n.t('nx.id.switchFailed'), { type: 'error' });
      },
    });
  }
  protected openSearch(seed = ''): void { this.menuOpen.set(false); this.alertsOpen.set(false); this.searchSeed.set(seed); this.searchOpen.set(true); }
  /** The signed-in user's saved language drives the interface (crm-state effect), so the menu saves it the way the profile page does; switching only the display would be undone at once. */
  protected setLanguage(code: string): void {
    this.i18n.setLanguage(code as LanguageCode).subscribe();
    if (this.state.currentUserId()) this.state.updateOwnProfile({ language: code });
  }

  protected openInvite(): void { this.inviteEmail = ''; this.inviteName = ''; this.inviteOpen.set(true); }
  protected validEmail(): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.inviteEmail.trim()); }
  /** Same call as Settings › Users › Invite, with the role fixed to manager. */
  protected sendInvite(): void {
    if (!this.validEmail()) return;
    this.state.inviteUser({ email: this.inviteEmail, roleId: 'manager', teamId: null, displayName: this.inviteName, language: this.i18n.currentLang() });
    this.inviteOpen.set(false);
  }

  protected async onLogout(): Promise<void> {
    this.menuOpen.set(false);
    // The phone's push token is removed while the session can still authenticate the call.
    await this.native.unregisterPush();
    // Ends this device's session on the server too; otherwise its refresh token stayed valid
    // for 30 days after signing out. A failure must not keep the person signed in here.
    const refreshToken = typeof localStorage !== 'undefined' ? localStorage.getItem('refreshToken') : null;
    await firstValueFrom(this.authApi.logout(refreshToken).pipe(timeout(4000), catchError(() => of(null))));
    this.state.logout();
    void this.router.navigate(['/']);
  }

  @HostListener('document:keydown.control.k', ['$event'])
  @HostListener('document:keydown.meta.k', ['$event'])
  protected onShortcut(event: Event): void {
    event.preventDefault();
    if (this.state.isAuthenticated()) this.openSearch();
  }
  @HostListener('document:keydown.escape')
  protected onEscape(): void { this.closePopovers(); }
  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if ((this.alertsOpen() || this.menuOpen() || this.modulesOpen()) && !(event.target as HTMLElement).closest('[data-pop]')) this.closePopovers();
  }

  private routerSub: Subscription | null = null;
  private notifPollSub: Subscription | null = null;

  ngOnInit(): void {
    this.routerSub = this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      this.state.breadcrumbLabel.set(null);
      this.closePopovers();
    });
    // Fallback sync when the app was initialized outside appConfig (e.g. unit tests) or came from
    // a public route where initSession() skipped the /auth/me check (bento-crm b6af858).
    if (this.state.isAuthenticated() && this.state.currentUserStatus() === 'pending') {
      this.state.syncCurrentUserFromApi();
    }
    // Poll so task / lead / ticket assignments surface without a manual refresh. Skipped while
    // signed out and while the popover or the drawer is open (opening already refreshes).
    this.notifPollSub = interval(30000).subscribe(() => {
      if (this.state.isAuthenticated() && !this.alertsOpen() && !this.drawerOpen()) this.state.refreshNotifications();
    });
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
    this.notifPollSub?.unsubscribe();
  }
}
