import { Component, DestroyRef, effect, inject, input, output } from '@angular/core';
import { WhatsAppCampaignsService, CampaignRecipient } from '../../services/domains/whatsapp-campaigns.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DrawerComponent } from '../../kit/drawer.component';

/**
 * Live per-recipient view of a WhatsApp campaign.
 *
 * <p>Dispatch and relances happen server-side, so this polls while the drawer is
 * open rather than assuming the state it loaded once is still current.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-whatsapp-campaign-detail',
  imports: [TranslatePipe, DrawerComponent],
  template: `
    <app-drawer [open]="!!campaignId()" [title]="campaignTitle() || ('nx.mk.campaign' | translate)" [closeLabel]="'nx.common.close' | translate" (closed)="closed.emit()">
      <div head>
        <h2 class="card-title truncate">{{ campaignTitle() || ('nx.mk.campaign' | translate) }}</h2>
        <p class="card-desc mt-0.5">{{ 'nx.mk.live.subtitle' | translate }}</p>
      </div>

      @if (wa.stats(); as s) {
        <div class="grid grid-cols-3 gap-2 min-[640px]:grid-cols-6">
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.total }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.total' | translate }}</p></div>
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.sent + s.delivered + s.read }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.sent' | translate }}</p></div>
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-conf-high">{{ s.replied }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.replied' | translate }}</p></div>
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-danger">{{ s.failed }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.failed' | translate }}</p></div>
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium text-conf-mid">{{ s.followupsPending }}</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.followupsDue' | translate }}</p></div>
          <div class="tile-white px-3 py-3"><p class="num text-[20px] font-medium">{{ s.replyRate }} %</p><p class="text-[11px] text-secondary">{{ 'nx.mk.stat.replyRate' | translate }}</p></div>
        </div>
      }

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span class="text-[12px] text-secondary" aria-live="polite">{{ (wa.isLoadingRecipients() ? 'nx.mk.refreshing' : 'nx.mk.autoRefresh') | translate }}</span>
        @if ((wa.stats()?.followupsPending ?? 0) > 0) {
          <button type="button" class="btn btn-white btn-sm" (click)="cancelFollowups()">{{ 'nx.mk.cancelFollowups' | translate }}</button>
        }
      </div>

      <div class="card-white hscroll mt-2 rounded-[14px] px-1">
        <table class="ptable">
          <thead>
            <tr>
              <th>{{ 'nx.mk.col.contact' | translate }}</th>
              <th>{{ 'nx.col.status' | translate }}</th>
              <th>{{ 'nx.mk.col.followup' | translate }}</th>
              @if (wa.isMock()) { <th>{{ 'nx.mk.col.test' | translate }}</th> }
            </tr>
          </thead>
          <tbody>
            @for (r of wa.recipients(); track r.id) {
              <tr>
                <td>
                  <div class="font-medium">{{ r.partnerName }}</div>
                  <div class="num text-[12px] text-secondary" dir="ltr">{{ r.phone || '—' }}</div>
                </td>
                <td>
                  <span class="chip" [class]="statusTone(r.status)">{{ statusKey(r.status) | translate }}</span>
                  @if (r.errorTitle) { <div class="mt-1 max-w-[260px] text-[11px] text-danger">{{ r.errorCode }}: {{ r.errorTitle }}</div> }
                </td>
                <td class="text-[12px]">
                  @if (r.followupDueAt) {
                    <span class="text-conf-mid">{{ 'nx.mk.live.due' | translate: { when: when(r.followupDueAt) } }}</span>
                  } @else if (r.followupCount > 0) {
                    <span class="text-secondary">{{ 'nx.mk.live.sent' | translate: { when: when(r.lastFollowupAt) } }}</span>
                  } @else if (r.status === 'REPLIED') {
                    <span class="text-conf-high">{{ 'nx.mk.live.notNeeded' | translate }}</span>
                  } @else {
                    <span class="text-secondary">—</span>
                  }
                </td>
                @if (wa.isMock()) {
                  <td>
                    @if (r.phone && r.status !== 'REPLIED' && r.status !== 'FAILED') {
                      <button type="button" class="btn btn-surface btn-sm" (click)="simulateReply(r)">{{ 'nx.mk.live.simulate' | translate }}</button>
                    }
                  </td>
                }
              </tr>
            } @empty {
              <tr><td [attr.colspan]="wa.isMock() ? 4 : 3" class="text-center t-muted">{{ 'nx.mk.live.empty' | translate }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </app-drawer>
  `,
})
export class WhatsAppCampaignDetailComponent {
  campaignId = input<string | null>(null);
  /** Empty shows the translated word "Campaign" (bento-crm defaulted to the English word). */
  campaignTitle = input<string>('');
  closed = output<void>();

  wa = inject(WhatsAppCampaignsService);
  private destroyRef = inject(DestroyRef);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    effect(() => {
      const id = this.campaignId();
      this.stopPolling();
      if (!id) return;

      this.refresh(id);
      // The backend dispatches asynchronously and relances fire on their own
      // schedule, so a single load would show a snapshot that is already stale.
      this.timer = setInterval(() => this.refresh(id), 5000);
    });

    this.destroyRef.onDestroy(() => this.stopPolling());
  }

  private refresh(id: string): void {
    this.wa.loadRecipients(id);
    this.wa.loadStats(id);
  }

  private stopPolling(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  cancelFollowups(): void {
    const id = this.campaignId();
    if (id) this.wa.cancelFollowups(id, () => this.refresh(id));
  }

  simulateReply(r: CampaignRecipient): void {
    const id = this.campaignId();
    if (!r.phone || !id) return;
    this.wa.simulateReply(r.phone, 'Oui, ça m\'intéresse', () => this.refresh(id));
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);

  /** Translation key of a recipient status: OPTED_OUT → nx.e.rstatus.OPTEDOUT */
  statusKey(status: string): string { return 'nx.e.rstatus.' + String(status).replace(/[^A-Za-z0-9]/g, ''); }

  statusTone(status: string): string {
    switch (status) {
      case 'REPLIED': return 'chip-pos';
      case 'READ': case 'DELIVERED': return 'chip-axis';
      case 'FAILED': return 'chip-neg';
      case 'OPTED_OUT': case 'SKIPPED': return 'chip-neutral text-conf-mid';
      default: return 'chip-neutral';
    }
  }

  /** Day, month and time in the interface language (was the English 'd MMM, HH:mm'). */
  when(iso?: string): string {
    return iso ? new Date(iso).toLocaleString(this.i18n.currentLang(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  }
}
