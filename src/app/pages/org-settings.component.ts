import { Component, DestroyRef, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CrmStateService } from '../services/crm-state.service';
import { ConfirmService } from '../shared/ui/confirm.service';
import { ToastService } from '../services/toast.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from '../kit/page.component';
import { SegOption, SegmentedComponent } from '../kit/segmented.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

const INDUSTRIES = ['Technology', 'Finance', 'Consulting', 'Logistics', 'Retail', 'Education'];

/**
 * Settings → Organization: workspace profile (name, logo, industry, timezone, fiscal year),
 * headline metrics and the danger zone. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-org-settings',
  imports: [FormsModule, TranslatePipe, PageComponent, SegmentedComponent, KpiCardComponent, IconComponent],
  template: `
    <app-page [label]="'nx.set.organization' | translate" [figure]="'' + state.activeUsers().length" [trailing]="' ' + ('nx.sta.org.activeUsers' | translate)">
      @if (showSuccess()) {
        <p class="chip chip-pos mb-2 h-8 self-start px-3 text-[13px]" role="status">
          <app-icon name="check_circle" [size]="16" />{{ 'nx.sta.org.saved' | translate }}
        </p>
      }

      <app-segmented class="max-w-[480px]" [options]="segments()" [value]="orgTab()" (valueChange)="orgTab.set($event)" />

      <div class="mt-2 grid gap-2">
        @if (orgTab() === 'profile') {
          <section class="card max-w-[720px] px-5 py-4">
            <div class="flex items-center justify-between gap-3">
              <h2 class="card-title">{{ 'nx.sta.org.profileDetails' | translate }}</h2>
              @if (isAdmin()) {
                <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleEdit()"
                  [attr.title]="(isEditing() ? 'nx.sta.org.cancelEdit' : 'nx.sta.org.editProfile') | translate"
                  [attr.aria-label]="(isEditing() ? 'nx.sta.org.cancelEdit' : 'nx.sta.org.editProfile') | translate">
                  <app-icon [name]="isEditing() ? 'close' : 'edit'" [size]="16" />
                </button>
              }
            </div>

            <div class="tile mt-3 flex flex-col gap-4 p-4 min-[640px]:flex-row min-[640px]:items-center">
              @if (state.organization().logoUrl) {
                <img [src]="resolvedLogoUrl()" [alt]="state.organization().name" class="size-16 flex-none rounded-[14px] bg-white object-contain p-1" />
              } @else {
                <!-- The square is the organization's own colour (user data). -->
                <div class="grid size-16 flex-none place-items-center rounded-[14px] bg-black text-[24px] font-semibold uppercase text-white"
                  [style.background]="state.organization().logoColor || null">{{ state.organization().logoInitials }}</div>
              }
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="text-[12px] font-medium text-secondary">{{ 'nx.sta.org.logo' | translate }}</span>
                  @if (isUploadingLogo()) {
                    <span class="flex items-center gap-1 text-[12px] text-secondary">
                      <app-icon name="refresh" [size]="14" class="animate-spin" />{{ 'nx.sta.org.uploading' | translate }}
                    </span>
                  }
                </div>
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                  <input #fileInput type="file" class="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    [attr.aria-label]="'nx.sta.org.logo' | translate" (change)="onLogoFileSelected($event)" />
                  <button type="button" class="btn btn-white btn-sm" (click)="fileInput.click()" [disabled]="!isAdmin() || isUploadingLogo()">
                    <app-icon name="upload" [size]="16" />{{ (state.organization().logoUrl ? 'nx.sta.org.changeLogo' : 'nx.sta.org.uploadLogo') | translate }}
                  </button>
                  @if (state.organization().logoUrl && isAdmin()) {
                    <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="removeLogo()" [disabled]="isUploadingLogo()">
                      <app-icon name="delete" [size]="16" />{{ 'nx.sta.org.removeLogoShort' | translate }}
                    </button>
                  }
                </div>
                <p class="mt-2 text-[12px] text-secondary">{{ 'nx.sta.org.logoHint' | translate }}</p>
              </div>
            </div>

            <div class="mt-4 grid gap-3">
              @if (isEditing()) {
                <label><span class="field-label">{{ 'nx.sta.org.name' | translate }}</span>
                  <input class="field font-semibold" [(ngModel)]="editName" [placeholder]="'nx.sta.org.name' | translate" /></label>
              } @else {
                <div class="min-w-0">
                  <p class="truncate text-[18px] font-medium">{{ state.organization().name }}</p>
                  <p class="mt-0.5 text-[12px] text-secondary">{{ 'nx.sta.idLabel' | translate }} <span dir="ltr">{{ state.organization().id }}</span></p>
                </div>
              }

              @if (isEditing()) {
                <label><span class="field-label">{{ 'nx.sta.org.industry' | translate }}</span>
                  <select class="field" [(ngModel)]="editIndustry">
                    @for (i of industries; track i) { <option [value]="i">{{ 'nx.e.industry.' + i | translate }}</option> }
                  </select></label>
                <label><span class="field-label">{{ 'nx.sta.org.timezone' | translate }}</span>
                  <input class="field" dir="ltr" [(ngModel)]="editTimezone" [placeholder]="'nx.sta.org.timezonePlaceholder' | translate" /></label>
                <label><span class="field-label">{{ 'nx.sta.org.fiscalStart' | translate }}</span>
                  <select class="field" [(ngModel)]="editFiscalStart">
                    @for (m of months; track m.value) { <option [value]="m.value">{{ getMonthName(m.value) }}</option> }
                  </select></label>
                <button type="button" class="btn btn-black w-full" (click)="saveOrgDetails()">{{ 'nx.sta.saveChanges' | translate }}</button>
              } @else {
                <div>
                  <p class="field-label">{{ 'nx.sta.org.industry' | translate }}</p>
                  <p class="text-[14px] font-semibold">{{ industryLabel(state.organization().industry) }}</p>
                </div>
                <div>
                  <p class="field-label">{{ 'nx.sta.org.timezone' | translate }}</p>
                  <p class="text-[14px] font-semibold" dir="ltr">{{ state.organization().timezone }}</p>
                </div>
                <div>
                  <p class="field-label">{{ 'nx.sta.org.fiscalStart' | translate }}</p>
                  <p class="text-[14px] font-semibold">{{ getMonthName(state.organization().fiscalYearStart) }}</p>
                </div>
              }
            </div>
          </section>
        }

        @if (orgTab() === 'metrics') {
          <section>
            <h2 class="card-title px-1">{{ 'nx.sta.org.team' | translate }}</h2>
            <div class="mb-2 mt-2 grid grid-cols-1 gap-2 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
              <app-kpi-card [value]="'' + state.users().length" [label]="('nx.sta.org.m.totalUsers' | translate) + ' · ' + ('nx.sta.org.m.totalUsersHint' | translate)" />
              <app-kpi-card [value]="'' + state.activeUsers().length" [label]="('nx.sta.org.m.activeUsers' | translate) + ' · ' + ('nx.sta.org.m.activeUsersHint' | translate)" />
              <app-kpi-card [value]="'' + state.teams().length" [label]="('nx.sta.org.m.activeTeams' | translate) + ' · ' + ('nx.sta.org.m.activeTeamsHint' | translate)" />
              <app-kpi-card [value]="'' + state.groups().length" [label]="('nx.sta.org.m.groups' | translate) + ' · ' + ('nx.sta.org.m.groupsHint' | translate)" />
            </div>
          </section>
          <section>
            <h2 class="card-title px-1">{{ 'nx.sta.org.salesPipeline' | translate }}</h2>
            <div class="mb-2 mt-2 grid grid-cols-1 gap-2 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
              <app-kpi-card [value]="'' + state.partners().length" [label]="('nx.sta.org.m.partners' | translate) + ' · ' + ('nx.sta.org.m.partnersHint' | translate)" />
              <app-kpi-card [value]="'' + openDeals()" [label]="('nx.sta.org.m.openDeals' | translate) + ' · ' + ('nx.sta.org.m.openDealsHint' | translate)" />
              <app-kpi-card [value]="formatCurrency(state.salesThisMonth())" [label]="('nx.sta.org.m.salesMonth' | translate) + ' · ' + ('nx.sta.org.m.salesMonthHint' | translate)" />
              <app-kpi-card [value]="state.winRate() + '%'" [label]="('nx.sta.org.m.winRate' | translate) + ' · ' + ('nx.sta.org.m.winRateHint' | translate)" />
            </div>
          </section>
          <section>
            <h2 class="card-title px-1">{{ 'nx.sta.org.operations' | translate }}</h2>
            <div class="mb-2 mt-2 grid grid-cols-1 gap-2 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
              <app-kpi-card [value]="'' + openTickets()" [label]="('nx.sta.org.m.openTickets' | translate) + ' · ' + ('nx.sta.org.m.openTicketsHint' | translate)" />
              <app-kpi-card [value]="'' + pendingTasks()" [label]="('nx.sta.org.m.pendingTasks' | translate) + ' · ' + ('nx.sta.org.m.pendingTasksHint' | translate)" />
              <app-kpi-card [value]="'' + state.overdueInvoices().length" [label]="('nx.sta.org.m.overdueInvoices' | translate) + ' · ' + ('nx.sta.org.m.overdueInvoicesHint' | translate)" />
              <app-kpi-card [value]="'' + activeCampaigns()" [label]="('nx.sta.org.m.activeCampaigns' | translate) + ' · ' + ('nx.sta.org.m.activeCampaignsHint' | translate)" />
            </div>
          </section>
        }

        @if (orgTab() === 'danger') {
          <section class="card max-w-[720px] px-5 py-4">
            <h2 class="card-title text-danger">{{ 'nx.sta.dangerZone' | translate }}</h2>
            <p class="mt-2 text-[13px] text-secondary">{{ 'nx.sta.org.dangerText' | translate }}</p>
            <button type="button" disabled class="btn mt-4 bg-neg-bg text-neg" [attr.title]="'nx.sta.org.deactivateHint' | translate">
              {{ 'nx.sta.org.deactivate' | translate }}
            </button>
          </section>
        }
      </div>
    </app-page>
  `,
})
export class OrgSettingsComponent {
  private notify = inject(ToastService);
  private confirmDialog = inject(ConfirmService);
  private i18n = inject(TranslationService);
  state = inject(CrmStateService);

  orgTab = signal('profile');
  isEditing = signal<boolean>(false);
  showSuccess = signal<boolean>(false);
  isUploadingLogo = signal<boolean>(false);

  resolvedLogoUrl = computed(() => {
    return this.state.resolveLogoUrl(this.state.organization().logoUrl);
  });

  editName = '';
  editIndustry = '';
  editTimezone = '';
  editFiscalStart = 1;

  /** Month names are written in the interface language by getMonthName(). */
  months = Array.from({ length: 12 }, (_, i) => ({ value: i + 1 }));
  protected readonly industries = INDUSTRIES;

  isAdmin(): boolean {
    return this.state.hasAuthority('ADMIN_ACCESS');
  }

  toggleEdit() {
    if (!this.isAdmin()) return;
    if (this.isEditing()) {
      this.isEditing.set(false);
    } else {
      const org = this.state.organization();
      this.editName = org.name;
      this.editIndustry = org.industry;
      this.editTimezone = org.timezone;
      this.editFiscalStart = org.fiscalYearStart;
      this.isEditing.set(true);
    }
  }

  saveOrgDetails() {
    if (!this.isAdmin()) return;
    this.state.updateOrganization({
      name: this.editName,
      industry: this.editIndustry,
      timezone: this.editTimezone,
      fiscalYearStart: Number(this.editFiscalStart)
    });
    this.isEditing.set(false);
    this.showSuccess.set(true);
    setTimeout(() => {
      this.showSuccess.set(false);
    }, 2000);
  }

  onLogoFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];

    // Maximum 5MB validation
    if (file.size > 5 * 1024 * 1024) {
      this.notify.show(this.i18n.t('nx.sta.org.fileTooLarge'), { type: 'warning' });
      input.value = '';
      return;
    }

    this.isUploadingLogo.set(true);
    this.state.uploadOrganizationLogo(
      file,
      () => {
        this.isUploadingLogo.set(false);
        input.value = '';
      },
      () => {
        this.isUploadingLogo.set(false);
        input.value = '';
      }
    );
  }

  async removeLogo() {
    if (!this.isAdmin()) return;
    if (await this.confirmDialog.ask({
      title: this.i18n.t('nx.sta.org.removeLogoTitle'), message: this.i18n.t('nx.sta.org.removeLogoText'),
      confirmLabel: this.i18n.t('nx.sta.org.removeLogo'), cancelLabel: this.i18n.t('nx.common.cancel'), danger: true,
    })) {
      this.state.updateOrganization({ logoUrl: '' });
    }
  }

  getMonthName(val: number): string {
    const month = this.months.find(m => m.value === Number(val))?.value ?? 1;
    return new Intl.DateTimeFormat(this.i18n.currentLang(), { month: 'long' }).format(new Date(2000, month - 1, 1));
  }

  openDeals = computed(() =>
    this.state.deals().filter(d => !['Closed Won', 'Closed Lost'].includes(d.stage)).length
  );

  openTickets = computed(() =>
    this.state.tickets().filter(t => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length
  );

  pendingTasks = computed(() =>
    this.state.tasks().filter(t => t.status === 'Pending' || t.status === 'In Progress').length
  );

  activeCampaigns = computed(() =>
    this.state.campaigns().filter(c => c.status === 'Active').length
  );

  formatCurrency(value: number) {
    const cur = this.state.globalCurrency();
    const locale = cur === 'MAD' ? 'fr-MA' : cur === 'EUR' ? 'fr-FR' : 'en-US';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(value);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The Danger Zone segment is only offered to administrators, as its button was. */
  protected segments = computed<SegOption[]>(() => [
    { value: 'profile', label: this.i18n.t('profile.profile') },
    { value: 'metrics', label: this.i18n.t('nx.sta.org.metrics') },
    ...(this.isAdmin() ? [{ value: 'danger', label: this.i18n.t('nx.sta.dangerZone') }] : []),
  ]);
  /** The stored industry is one of the English values of the list; anything else is shown as stored. */
  protected industryLabel(value: string): string {
    return INDUSTRIES.includes(value) ? this.i18n.t('nx.e.industry.' + value) : value;
  }

  // Voice commands of this page (voice/commands/admin.commands.ts) act through these.
  private needAdmin(): void {
    if (!this.isAdmin()) throw new VoiceError('nx.sta.voice.notAllowed');
  }
  /** Opens the edit form (when it is not open yet), changes what was asked and saves with the form's own save. */
  private change(patch: () => void): void {
    this.needAdmin();
    this.orgTab.set('profile');
    if (!this.isEditing()) this.toggleEdit();
    patch();
    this.saveOrgDetails();
  }
  /** "March", "mars" or "3" → 3. */
  private monthSaid(spoken: unknown): number {
    const wanted = normalize(String(spoken));
    const n = Number(wanted);
    if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
    for (const lang of ['en', 'fr']) for (let m = 1; m <= 12; m++) {
      if (normalize(new Intl.DateTimeFormat(lang, { month: 'long' }).format(new Date(2000, m - 1, 1))) === wanted) return m;
    }
    throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
  }
  /** "Africa Casablanca" or just "Casablanca" → the IANA name the field expects. */
  private zoneSaid(spoken: unknown): string {
    const wanted = normalize(String(spoken));
    const zones = Intl.supportedValuesOf('timeZone');
    const hit = zones.find(z => normalize(z.replace(/_/g, ' ')) === wanted) ?? zones.find(z => normalize((z.split('/').pop() ?? '').replace(/_/g, ' ')) === wanted);
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'org.tab': tab => {
      if (tab === 'danger') this.needAdmin();
      this.orgTab.set(String(tab));
    },
    'org.edit': () => { this.needAdmin(); this.orgTab.set('profile'); if (!this.isEditing()) this.toggleEdit(); },
    'org.cancel': () => { if (this.isEditing()) this.toggleEdit(); },
    'org.save': () => {
      this.needAdmin();
      if (!this.isEditing()) throw new VoiceError('nx.sta.voice.noForm');
      this.saveOrgDetails();
    },
    'org.rename': to => this.change(() => { this.editName = String(to); }),
    'org.industry': value => this.change(() => { this.editIndustry = String(value); }),
    'org.timezone': value => { const zone = this.zoneSaid(value); this.change(() => { this.editTimezone = zone; }); },
    'org.fiscal': month => { const m = this.monthSaid(month); this.change(() => { this.editFiscalStart = m; }); },
    /** Opens the confirmation; not awaited, so the voice bar does not wait for the user's answer. */
    'org.logo.remove': () => {
      this.needAdmin();
      if (!this.state.organization().logoUrl) throw new VoiceError('nx.sta.voice.noLogo');
      void this.removeLogo();
    },
  }));
}
