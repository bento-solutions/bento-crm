import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { PaymentProvider, PaymentsApi } from '../services/domains/payments.service';
import { PageComponent } from '../kit/page.component';
import { ToggleComponent } from '../kit/toggle.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';

/**
 * Settings → Payments: whether customers can pay invoices online by card, and through which
 * gateway. Stripe is offered once the server has its keys; test mode settles payments without a
 * real charge, for trying the flow end to end. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-payments',
  imports: [TranslatePipe, PageComponent, ToggleComponent],
  template: `
    <app-page [label]="'payments.title' | translate" [figure]="('payments.provider.' + provider()) | translate">
      <p class="mb-2 text-[13px] text-secondary">{{ 'payments.subtitle' | translate }}</p>

      <section class="card grid max-w-[860px] gap-5 px-5 py-4">
        <div role="radiogroup" [attr.aria-label]="'payments.provider' | translate" class="grid gap-1">
          @for (p of providers; track p) {
            <label class="tile-white flex items-start gap-3 px-4 py-3" [class]="isAvailable(p) ? 'cursor-pointer' : 'opacity-50'">
              <input type="radio" name="provider" class="mt-1 accent-black" [value]="p" [checked]="provider() === p"
                [disabled]="!canWrite() || !isAvailable(p)" (change)="provider.set(p)" />
              <span>
                <span class="block text-[13px] font-medium">{{ 'payments.provider.' + p | translate }}</span>
                <span class="text-[12px] text-secondary">{{ (isAvailable(p) ? 'payments.providerHint.' + p : 'payments.unavailable.' + p) | translate }}</span>
              </span>
            </label>
          }
        </div>

        <div class="flex items-start gap-3">
          <app-toggle class="mt-0.5" [checked]="includeInEmails()" (checkedChange)="includeInEmails.set($event)"
            [disabled]="!canWrite() || provider() === 'NONE'" [label]="'payments.inEmails' | translate" />
          <span>
            <span class="block text-[13px] font-medium">{{ 'payments.inEmails' | translate }}</span>
            <span class="text-[12px] text-secondary">{{ 'payments.inEmailsHint' | translate }}</span>
          </span>
        </div>

        <p class="tile-white px-4 py-3 text-[12px] text-secondary">{{ 'payments.howItWorks' | translate }}</p>

        @if (canWrite()) {
          <div class="flex justify-end">
            <button type="button" class="btn btn-black" [disabled]="busy()" (click)="save()">{{ 'payments.save' | translate }}</button>
          </div>
        }
      </section>
    </app-page>
  `,
})
export class SettingsPaymentsComponent implements OnInit {
  private api = inject(PaymentsApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  readonly providers: PaymentProvider[] = ['NONE', 'MOCK', 'STRIPE'];
  provider = signal<PaymentProvider>('NONE');
  includeInEmails = signal(true);
  available = signal<PaymentProvider[]>(['NONE']);
  busy = signal(false);

  canWrite(): boolean {
    return this.state.hasAuthority('ADMIN_ACCESS');
  }

  isAvailable(p: PaymentProvider): boolean {
    return this.available().includes(p);
  }

  ngOnInit(): void {
    this.api.settings().subscribe({
      next: s => {
        this.provider.set(s.provider);
        this.includeInEmails.set(s.includeInEmails);
        this.available.set(s.available);
        this.loaded.set(true);
      },
      error: () => { this.loaded.set(true); this.toast.show(this.i18n.t('payments.error'), { type: 'error' }); },
    });
  }

  save(): void {
    this.busy.set(true);
    this.api.saveSettings(this.provider(), this.includeInEmails()).subscribe({
      next: s => {
        this.busy.set(false);
        this.provider.set(s.provider);
        this.toast.show(this.i18n.t('payments.saved'), { type: 'success' });
      },
      error: e => {
        this.busy.set(false);
        const err = e as { error?: { detail?: string } };
        this.toast.show(err?.error?.detail || this.i18n.t('payments.error'), { type: 'error' });
      },
    });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The saved settings have arrived (or failed to): a voice command waits for them before changing anything. */
  private loaded = signal(false);

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  private async ready(): Promise<void> {
    for (let waited = 0; !this.loaded() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.payments.provider': async p => {
      await this.ready();
      const wanted = p as PaymentProvider;
      if (!this.isAvailable(wanted)) throw new VoiceError('payments.unavailable.' + wanted);
      this.provider.set(wanted);
      this.save();
    },
    'settings.payments.emails': async on => {
      await this.ready();
      if (this.provider() === 'NONE') throw new VoiceError('nx.stb.voice.payNoProvider');
      this.includeInEmails.set(on === true);
      this.save();
    },
    'settings.payments.save': async () => { await this.ready(); this.save(); },
  }));
}
