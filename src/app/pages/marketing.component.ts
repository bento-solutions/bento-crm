import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { ApplicationRef, Component, DestroyRef, inject, signal, computed, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CrmStateService } from '../services/crm-state.service';
import { CampaignsService, Campaign } from '../services/domains';
import { WhatsAppCampaignsService } from '../services/domains/whatsapp-campaigns.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { KpiCardComponent } from '../kit/kpi-card.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { PaginatorComponent } from '../kit/paginator.component';
import { DialogComponent } from '../kit/dialog.component';
import { IconComponent } from '../kit/icon.component';
import { WhatsAppCampaignModalComponent } from './marketing/whatsapp-campaign-modal.component';
import { SimpleCampaignModalComponent } from './marketing/simple-campaign-modal.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** Campaigns: the email, WhatsApp and SMS campaign lists. Logic carried over from bento-crm. */
@Component({
  selector: 'app-marketing',
  imports: [TrashButtonComponent, RouterLink, TranslatePipe, PageComponent, KpiCardComponent, SegmentedComponent, PaginatorComponent, DialogComponent, IconComponent,
    WhatsAppCampaignModalComponent, SimpleCampaignModalComponent],
  template: `
    <app-page [label]="'nx.mk.title' | translate" [figure]="'' + campaignCount()" [trailing]="' ' + ('nx.mk.heroTrail' | translate: { channel: channelKey(activeTab()) | translate })"
      [action]="'nx.mk.new' | translate" [loading]="campaignsService.isLoading$()" (act)="onNewCampaign()">
      <p class="card-desc mb-2">{{ 'nx.mk.subtitle' | translate }}</p>

      @if (campaignsService.error$()) {
        <p class="card mb-2 flex items-center gap-2 px-5 py-3 text-[13px] text-danger" role="alert"><app-icon name="error" [size]="18" /> {{ 'nx.mk.loadFailed' | translate }}</p>
      }

      <div class="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3">
        <app-kpi-card [value]="'' + activeCount()" [label]="'nx.mk.kpi.active' | translate" [loading]="campaignsService.isLoading$()" />
        <app-kpi-card [value]="'' + messagesSent()" [label]="'nx.mk.kpi.sent' | translate" [loading]="campaignsService.isLoading$()" />
        <app-kpi-card class="col-span-2 min-[1024px]:col-span-1" [value]="'' + campaignCount()" [label]="'nx.mk.kpi.channel' | translate: { channel: channelKey(activeTab()) | translate }" [loading]="campaignsService.isLoading$()" />
      </div>

      <section class="card mt-2 px-3 pb-4 pt-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <app-segmented class="w-[min(460px,100%)]" [options]="tabOptions()" [value]="activeTab()" (valueChange)="pickTab($event)" />
          @if (activeTab() === 'WhatsApp' && wa.account(); as account) {
            <p class="flex flex-wrap items-center gap-2 px-2 text-[12px] text-secondary">
              <span class="size-2 flex-none rounded-full bg-primary"></span>
              <span>{{ 'nx.mk.connected' | translate }} <span class="num text-black" dir="ltr">{{ account.displayPhoneNumber }}</span></span>
              @if (account.provider === 'MOCK') { <span class="chip chip-white text-conf-mid">{{ 'nx.mk.simulated' | translate }}</span> }
            </p>
          }
          <app-trash-button type="campaigns" (restored)="trashRestored()" />
        </div>

        @if (campaignsService.isLoading$()) {
          <div class="mt-3 grid gap-2 px-2" aria-busy="true">@for (i of [1, 2, 3, 4, 5]; track i) { <div class="skeleton h-10"></div> }</div>
        } @else {
          <div class="hscroll mt-2">
            <table class="ptable min-w-[820px]">
              <thead><tr>
                <th scope="col">{{ 'nx.mk.col.title' | translate }}</th><th scope="col">{{ 'nx.mk.col.audience' | translate }}</th><th scope="col" class="t-num">{{ 'nx.mk.col.sent' | translate }}</th>
                <th scope="col">{{ 'nx.col.status' | translate }}</th><th scope="col">{{ 'nx.mk.col.createdBy' | translate }}</th><th scope="col" class="t-num">{{ 'nx.mk.col.actions' | translate }}</th>
              </tr></thead>
              <tbody>
                @for (campaign of paginatedCampaigns(); track campaign.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/campaigns', campaign.id]" class="inline-flex items-center gap-1 font-medium text-black" [title]="'nx.mk.view' | translate: { title: campaign.title }">
                        <span>{{ campaign.title }}</span><app-icon name="chevron_right" [size]="16" class="text-faint rtl:-scale-x-100" />
                      </a>
                    </td>
                    <td class="t-muted">{{ audienceText(campaign) }}</td>
                    <td class="t-num">{{ campaign.sentCount }}</td>
                    <td><span class="chip" [class]="statusTone(campaign.status)">{{ statusText(campaign.status) }}</span></td>
                    <td class="t-muted text-[12px]">{{ created(campaign) }}</td>
                    <td class="t-num">
                      <div class="inline-flex gap-1">
                        @if (canWriteCampaign() && !isWhatsApp(campaign)) {
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openEditCampaign(campaign)" [attr.aria-label]="'nx.mk.edit' | translate" [title]="'nx.mk.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                        }
                        @if (canDeleteCampaign()) {
                          <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="openDeleteCampaignModal(campaign)" [attr.aria-label]="'nx.mk.delete' | translate" [title]="'nx.mk.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6">
                      <div class="grid place-items-center gap-1 py-10 text-center">
                        <span class="grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="campaign" /></span>
                        <p class="card-title mt-2">{{ 'nx.mk.empty.title' | translate: { channel: channelKey(activeTab()) | translate } }}</p>
                        <p class="card-desc">{{ 'nx.mk.empty.text' | translate }}</p>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (filteredCampaigns().length > 0) {
            <app-paginator [total]="filteredCampaigns().length" [sizes]="[5, 10, 20, 50]" [size]="campaignsPageSize()" (sizeChange)="campaignsPageSize.set($event)"
              [page]="campaignsPage() - 1" (pageChange)="campaignsPage.set($event + 1)" />
          }
        }
      </section>

      <app-whatsapp-campaign-modal
        [open]="showComposer()"
        (closed)="showComposer.set(false)"
        (created)="onCampaignCreated($event)" />

      <app-simple-campaign-modal
        [open]="showSimpleComposer()"
        [channel]="simpleComposerChannel()"
        [campaign]="editingCampaign()"
        (closeEmitted)="showSimpleComposer.set(false)"
        (saved)="refreshCampaigns()" />

      <!-- Delete campaign confirmation -->
      <app-dialog [open]="deleteCampaignModalOpen() && !!campaignToDelete()" [title]="'nx.mk.delete' | translate" [width]="420" [closeLabel]="'nx.common.close' | translate" (closed)="cancelDeleteCampaign()">
        <p class="card-desc">{{ 'nx.mk.deleteAsk' | translate }}</p>
        <p class="tile mt-3 px-4 py-3 text-[14px] font-semibold">{{ campaignToDelete()?.title }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn btn-ghost" (click)="cancelDeleteCampaign()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" (click)="confirmDeleteCampaign()"><app-icon name="delete" [size]="18" /> {{ 'nx.common.delete' | translate }}</button>
        </div>
      </app-dialog>
    </app-page>
  `})
export class MarketingComponent {
  state = inject(CrmStateService);
  campaignsService = inject(CampaignsService);
  wa = inject(WhatsAppCampaignsService);
  activeTab = signal<'Email' | 'WhatsApp' | 'SMS'>('Email');
  readonly channelTabs = [
    { id: 'Email' as const, icon: 'email' },
    { id: 'WhatsApp' as const, icon: 'chat' },
    { id: 'SMS' as const, icon: 'sms' },
  ];

  showComposer = signal(false);
  private router = inject(Router);

  showSimpleComposer = signal(false);
  simpleComposerChannel = signal<'Email' | 'SMS'>('Email');
  editingCampaign = signal<Campaign | null>(null);

  deleteCampaignModalOpen = signal(false);
  campaignToDelete = signal<Campaign | null>(null);

  campaignsPage = signal(1);
  campaignsPageSize = signal(10);
  campaignsTotalPages = computed(() => Math.max(1, Math.ceil(this.filteredCampaigns().length / this.campaignsPageSize())));
  paginatedCampaigns = computed(() => {
    const start = (this.campaignsPage() - 1) * this.campaignsPageSize();
    return this.filteredCampaigns().slice(start, start + this.campaignsPageSize());
  });

  constructor() {
    this.campaignsService.load();
    this.wa.loadAccount();
    const tab = this.state.navigateTab();
    if (tab) {
      this.activeTab.set(tab as 'Email' | 'WhatsApp' | 'SMS');
      this.state.navigateTab.set(null);
    }
    this.state.breadcrumbLabel.set(this.activeTab());
  }

  /**
   * The API returns `channel: 'WHATSAPP'` while older seeded records carry
   * `type: 'WhatsApp'`. Matching on both keeps real and legacy rows visible in the
   * same table.
   */
  private channelOf = (c: Campaign & { channel?: string }): string => {
    const raw = c.channel ?? c.type ?? '';
    switch (String(raw).toUpperCase()) {
      case 'WHATSAPP': return 'WhatsApp';
      case 'EMAIL': return 'Email';
      case 'SMS': return 'SMS';
      default: return String(raw);
    }
  };

  filteredCampaigns = () =>
    this.campaignsService.allCampaigns().filter((c: Campaign) => this.channelOf(c) === this.activeTab());

  filteredByType = (type: string) =>
    this.campaignsService.allCampaigns().filter((c: Campaign) => this.channelOf(c) === type);

  isWhatsApp = (c: Campaign) => this.channelOf(c) === 'WhatsApp';

  audienceLabel = (c: Campaign) =>
    c.targetAudience ?? (this.isWhatsApp(c) ? 'Selected contacts' : '—');

  activeCount = computed(() =>
    this.filteredCampaigns().filter((c: Campaign) =>
      ['ACTIVE', 'SENDING', 'Active'].includes(String(c.status))).length);

  messagesSent = computed(() =>
    this.filteredCampaigns().reduce((sum: number, c: Campaign) => sum + Number(c.sentCount ?? 0), 0));

  campaignCount = computed(() => this.filteredCampaigns().length);

  onNewCampaign(): void {
    if (this.activeTab() === 'WhatsApp') {
      this.showComposer.set(true);
      return;
    }
    this.editingCampaign.set(null);
    this.simpleComposerChannel.set(this.activeTab() as 'Email' | 'SMS');
    this.showSimpleComposer.set(true);
  }

  canWriteCampaign(): boolean {
    return this.state.hasAuthority('CAMPAIGNS_WRITE');
  }

  canDeleteCampaign(): boolean {
    return this.state.hasAuthority('CAMPAIGNS_DELETE');
  }

  openEditCampaign(campaign: Campaign): void {
    if (!this.canWriteCampaign()) return;
    this.editingCampaign.set(campaign);
    this.simpleComposerChannel.set(this.activeTab() as 'Email' | 'SMS');
    this.showSimpleComposer.set(true);
  }

  openDeleteCampaignModal(campaign: Campaign): void {
    if (!this.canDeleteCampaign()) return;
    this.campaignToDelete.set(campaign);
    this.deleteCampaignModalOpen.set(true);
  }

  cancelDeleteCampaign(): void {
    this.deleteCampaignModalOpen.set(false);
    this.campaignToDelete.set(null);
  }

  confirmDeleteCampaign(): void {
    if (!this.canDeleteCampaign()) return;
    const campaign = this.campaignToDelete();
    if (campaign) {
      this.campaignsService.deleteCampaign(campaign.id);
    }
    this.deleteCampaignModalOpen.set(false);
    this.campaignToDelete.set(null);
  }

  onCampaignCreated(campaignId: string): void {
    this.refreshCampaigns();
    // The detail page is where recipients get added and (for WhatsApp) the campaign is
    // launched, so go straight there instead of leaving the agent on the list.
    this.router.navigate(['/campaigns', campaignId]);
  }

  refreshCampaigns(): void {
    this.campaignsService.isLoaded.set(false);
    this.campaignsService.load();
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** A campaign came back from the trash (PLAN.md row X-01): read the list again. */
  protected trashRestored(): void {
    this.campaignsService.isLoaded.set(false);
    this.campaignsService.load();
  }

  private i18n = inject(TranslationService);
  private route = inject(ActivatedRoute);
  private appRef = inject(ApplicationRef);
  private t(key: string, params?: Record<string, string | number>): string { this.i18n.currentLang(); return this.i18n.t(key, params); }

  channelKey(channel: string): string { return 'nx.e.channel.' + channel; }

  tabOptions = computed<SegOption[]>(() => this.channelTabs.map(tab => ({ value: tab.id, label: this.t(this.channelKey(tab.id)), count: this.filteredByType(tab.id).length })));

  /** What a click on a channel tab did in bento-crm, plus the ?tab= the search palette and voice commands open the page with. */
  pickTab(value: string): void {
    const tab = value as 'Email' | 'WhatsApp' | 'SMS';
    this.activeTab.set(tab);
    this.state.breadcrumbLabel.set(tab);
    this.campaignsPage.set(1);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tab === 'Email' ? null : tab }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  private urlTab = this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
    const tab = this.channelTabs.find(c => c.id === params.get('tab'))?.id;
    if (!tab || tab === this.activeTab()) return;
    this.activeTab.set(tab);
    this.state.breadcrumbLabel.set(tab);
    this.campaignsPage.set(1);
  });

  /** Campaign status in the interface language; a value the list does not know is shown as received. */
  statusText(status: string): string {
    const known = ['Draft', 'Scheduled', 'Sending', 'Active', 'Completed'].find(s => s.toUpperCase() === String(status).toUpperCase());
    return known ? this.t('nx.e.cstatus.' + known) : String(status);
  }
  statusTone(status: string): string {
    switch (String(status).toUpperCase()) {
      case 'ACTIVE': return 'chip-pos';
      case 'COMPLETED': return 'chip-neutral';
      case 'DRAFT': return 'chip-white';
      default: return 'chip-axis';
    }
  }

  /** audienceLabel() in the interface language: the audience, or "Selected contacts" for a WhatsApp campaign without one. */
  audienceText(c: Campaign): string {
    return (c.targetAudience as string | null | undefined) ?? (this.isWhatsApp(c) ? this.t('nx.mk.selectedContacts') : '—');
  }

  /** "Created by, on": what the old created-by badge showed. */
  created(c: { createdBy?: string; createdAt?: string }): string {
    if (!c.createdBy || !c.createdAt) return '—';
    const who = this.state.users().find(u => u.id === c.createdBy)?.displayName || c.createdBy;
    return `${who} · ${new Date(c.createdAt).toLocaleDateString(this.i18n.currentLang(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }

  // Voice commands of this page (voice/commands/marketing.commands.ts) act through these.
  private simpleModal = viewChild(SimpleCampaignModalComponent);
  private composer = viewChild(WhatsAppCampaignModalComponent);
  private byTitle(spoken: unknown): Campaign {
    const wanted = normalize(String(spoken));
    const list = this.campaignsService.allCampaigns();
    const hit = list.find(c => normalize(c.title) === wanted) ?? list.find(c => normalize(c.title).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'marketing.form': channel => { this.pickTab(String(channel)); this.onNewCampaign(); },
    'marketing.create': (channel, title) => {
      this.pickTab(String(channel));
      this.onNewCampaign();
      if (this.activeTab() === 'WhatsApp') { this.composer()?.title.set(String(title)); return; }
      // The form fills itself when it opens; the title is set after that, then saved as the form's own button does.
      this.appRef.tick();
      const form = this.simpleModal();
      if (!form) return;
      form.title = String(title);
      form.save();
    },
    'marketing.open': title => { void this.router.navigate(['/campaigns', this.byTitle(title).id]); },
    'marketing.edit': title => {
      const c = this.byTitle(title);
      if (this.isWhatsApp(c)) { void this.router.navigate(['/campaigns', c.id]); return; }
      const tab = this.channelTabs.find(x => x.id === this.channelOf(c));
      if (tab) this.pickTab(tab.id);
      this.openEditCampaign(c);
    },
    'marketing.delete': title => { this.campaignToDelete.set(this.byTitle(title)); this.confirmDeleteCampaign(); },
    'marketing.wa.connect': () => this.wa.connectMock(),
  }));
}
