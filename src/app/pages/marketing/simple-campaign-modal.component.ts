import { Component, effect, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CampaignsService, Campaign } from '../../services/domains';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

/**
 * Lightweight create/edit form for Email and SMS campaigns. There is no SMTP or
 * SMS-provider integration on the backend (only WhatsApp has a real send path via
 * `WhatsAppCampaignModalComponent`), so this only creates/updates a Draft campaign
 * record — it does not send anything. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-simple-campaign-modal',
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="open()" [width]="520" [closeLabel]="'nx.common.close' | translate" (closed)="onClose()"
      [title]="(campaign() ? 'nx.mk.s.titleEdit' : 'nx.mk.s.titleNew') | translate: { channel: channelKey() | translate }">
      <form class="card grid gap-3 p-4" (ngSubmit)="save()">
        @if (!campaign()) {
          <p class="tile-white flex items-start gap-2 px-4 py-3 text-[12px] text-secondary">
            <app-icon name="info" [size]="18" class="flex-none text-conf-mid" />
            <span>{{ 'nx.mk.s.draftNote' | translate: { channel: channelKey() | translate } }}</span>
          </p>
        }
        <label for="campaign_title"><span class="field-label">{{ 'campaigns.campaignTitle' | translate }} *</span>
          <input class="field" id="campaign_title" name="title" type="text" [(ngModel)]="title" required [placeholder]="'campaigns.q3Newsletter' | translate" /></label>
        <label for="target_audience"><span class="field-label">{{ 'campaigns.targetAudience' | translate }}</span>
          <input class="field" id="target_audience" name="audience" type="text" [(ngModel)]="targetAudience" [placeholder]="'campaigns.allActiveCustomers' | translate" /></label>
        <label for="status"><span class="field-label">{{ 'nx.col.status' | translate }}</span>
          <select class="field" id="status" name="status" [(ngModel)]="status">
            @for (s of statuses; track s) { <option [value]="s">{{ 'nx.e.cstatus.' + s | translate }}</option> }
          </select></label>
        <div class="mt-1 flex justify-end gap-2">
          <button type="button" class="btn btn-white" (click)="onClose()">{{ 'nx.common.cancel' | translate }}</button>
          <button type="submit" class="btn btn-black" [disabled]="!title.trim()">{{ (campaign() ? 'nx.mk.s.saveChanges' : 'nx.mk.s.createDraft') | translate }}</button>
        </div>
      </form>
    </app-dialog>
  `
})
export class SimpleCampaignModalComponent {
  private campaignsService = inject(CampaignsService);

  open = input<boolean>(false);
  channel = input<'Email' | 'SMS'>('Email');
  campaign = input<Campaign | null>(null);
  closeEmitted = output<void>();
  saved = output<void>();

  title = '';
  targetAudience = '';
  status: Campaign['status'] = 'Draft';

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const c = this.campaign();
      this.title = c?.title ?? '';
      this.targetAudience = c?.targetAudience ?? '';
      this.status = c?.status ?? 'Draft';
    });
  }

  onClose(): void {
    this.closeEmitted.emit();
  }

  save(): void {
    if (!this.title.trim()) return;
    const existing = this.campaign();
    if (existing) {
      // patchCampaign merges onto the stored campaign — the backend's PATCH re-validates the
      // whole record (channel is @NotNull), and this form never collects a channel to send.
      this.campaignsService.patchCampaign(existing.id, {
        title: this.title.trim(),
        targetAudience: this.targetAudience.trim(),
        status: this.status
      });
    } else {
      this.campaignsService.addCampaign({
        title: this.title.trim(),
        type: this.channel(),
        status: this.status,
        targetAudience: this.targetAudience.trim(),
        sentCount: 0
      });
    }
    this.saved.emit();
    this.closeEmitted.emit();
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Draft / Active / Completed only, as in bento-crm: Scheduled and Sending are set from the campaign page. */
  readonly statuses: Campaign['status'][] = ['Draft', 'Active', 'Completed'];
  channelKey(): string { return 'nx.e.channel.' + this.channel(); }
}
