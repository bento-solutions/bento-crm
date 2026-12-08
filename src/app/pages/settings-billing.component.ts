import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService } from '../services/crm-state.service';
import { InvoiceRemindersApi, ReminderRunResult } from '../services/domains/invoice-reminders.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { ToggleComponent } from '../kit/toggle.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';

/** The reminder days offered as one-click choices; any other day can be added by hand. */
const PRESETS = [-7, -3, 0, 1, 3, 7, 15, 30];

/**
 * Settings → Billing: when unpaid customer invoices are chased automatically by email. The
 * backend runs the reminders every morning and never sends the same one twice.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-billing',
  imports: [FormsModule, TranslatePipe, PageComponent, IconComponent, ToggleComponent],
  template: `
    <app-page [label]="'billing.title' | translate" [figure]="'' + offsets().size" [trailing]="heroTrailing()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'billing.subtitle' | translate }}</p>

      <section class="card grid max-w-[860px] gap-5 px-5 py-4">
        <div class="flex items-start gap-3">
          <app-toggle class="mt-0.5" [checked]="enabled()" (checkedChange)="enabled.set($event)" [disabled]="!canWrite()" [label]="'billing.enable' | translate" />
          <span>
            <span class="block text-[13px] font-medium">{{ 'billing.enable' | translate }}</span>
            <span class="text-[12px] text-secondary">{{ 'billing.enableHint' | translate }}</span>
          </span>
        </div>

        <div>
          <p class="field-label">{{ 'billing.when' | translate }}</p>
          <div class="flex flex-wrap gap-1.5">
            @for (d of choices(); track d) {
              <button type="button" class="btn btn-sm" [class]="offsets().has(d) ? 'btn-black' : 'btn-white'"
                [disabled]="!canWrite()" [attr.aria-pressed]="offsets().has(d)" (click)="toggle(d)">
                {{ label(d) }}
              </button>
            }
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <input type="number" min="-30" max="365" class="field num w-24" [disabled]="!canWrite()"
              [attr.aria-label]="'billing.customDay' | translate" [ngModel]="custom()" (ngModelChange)="custom.set($event)" />
            <button type="button" class="btn btn-white btn-sm" [disabled]="!canWrite() || !validCustom()" (click)="addCustom()">
              {{ 'billing.addDay' | translate }}
            </button>
            <span class="text-[12px] text-secondary">{{ 'billing.customHint' | translate }}</span>
          </div>
        </div>

        <label class="block">
          <span class="field-label">{{ 'billing.message' | translate }}</span>
          <textarea rows="3" maxlength="2000" class="field" [disabled]="!canWrite()"
            [placeholder]="'billing.messagePlaceholder' | translate" [ngModel]="message()" (ngModelChange)="message.set($event)"></textarea>
        </label>

        <p class="tile-white px-4 py-3 text-[12px] text-secondary">{{ 'billing.note' | translate }}</p>

        @if (lastRun(); as r) {
          <p class="num text-[12px] text-secondary" role="status">{{ 'billing.runResult' | translate: { sent: r.remindersSent, overdue: r.markedOverdue, skipped: r.skippedNoEmail } }}</p>
        }

        @if (canWrite()) {
          <div class="flex flex-wrap justify-end gap-1">
            <button type="button" class="btn btn-white" [disabled]="busy()" (click)="runNow()">
              <app-icon name="send" [size]="18" class="rtl:-scale-x-100" />{{ 'billing.runNow' | translate }}
            </button>
            <button type="button" class="btn btn-black" [disabled]="busy() || offsets().size === 0" (click)="save()">
              {{ 'billing.save' | translate }}
            </button>
          </div>
        }
      </section>
    </app-page>
  `
})
export class SettingsBillingComponent implements OnInit {
  private api = inject(InvoiceRemindersApi);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected enabled = signal(false);
  protected offsets = signal(new Set<number>([-3, 1, 7, 15]));
  protected message = signal('');
  protected custom = signal<number | null>(null);
  protected busy = signal(false);
  protected lastRun = signal<ReminderRunResult | null>(null);

  protected choices = computed(() => [...new Set([...PRESETS, ...this.offsets()])].sort((a, b) => a - b));
  protected validCustom = computed(() => {
    const v = this.custom();
    return v !== null && Number.isInteger(+v) && +v >= -30 && +v <= 365;
  });

  ngOnInit(): void {
    this.api.policy().subscribe({
      next: p => {
        this.enabled.set(p.enabled);
        this.offsets.set(new Set(p.offsetsDays));
        this.message.set(p.message ?? '');
        this.loaded.set(true);
      },
      error: e => { this.loaded.set(true); this.fail(e); },
    });
  }

  protected canWrite(): boolean {
    return this.state.hasAuthority('INVOICES_WRITE');
  }

  toggle(day: number): void {
    const next = new Set(this.offsets());
    if (next.has(day)) next.delete(day); else next.add(day);
    this.offsets.set(next);
  }

  addCustom(): void {
    if (!this.validCustom()) return;
    this.offsets.set(new Set([...this.offsets(), +this.custom()!]));
    this.custom.set(null);
  }

  label(day: number): string {
    if (day === 0) return this.i18n.t('billing.onDueDate');
    const n = Math.abs(day);
    if (n === 1) return this.i18n.t(day < 0 ? 'billing.dayBefore' : 'billing.dayAfter');
    return this.i18n.t(day < 0 ? 'billing.daysBefore' : 'billing.daysAfter', { n });
  }

  async save(): Promise<void> {
    this.busy.set(true);
    try {
      const saved = await firstValueFrom(this.api.savePolicy({
        enabled: this.enabled(),
        offsetsDays: [...this.offsets()].sort((a, b) => a - b),
        message: this.message().trim() || null,
      }));
      this.offsets.set(new Set(saved.offsetsDays));
      this.toast.show(this.i18n.t('billing.saved'), { type: 'success' });
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async runNow(): Promise<void> {
    this.busy.set(true);
    try {
      this.lastRun.set(await firstValueFrom(this.api.runNow()));
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  private fail(e: unknown): void {
    this.toast.show(((e as { error?: { detail?: string } })?.error?.detail ?? (e as { detail?: string })?.detail) || this.i18n.t('recurring.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The saved policy has arrived (or failed to): a voice command waits for it before changing anything. */
  private loaded = signal(false);

  /** Grey part of the hero figure: what the number counts, and whether the reminders run. */
  protected heroTrailing(): string {
    return ' ' + this.i18n.t(this.enabled() ? 'nx.stb.bill.heroOn' : 'nx.stb.bill.heroOff');
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  private async ready(): Promise<void> {
    for (let waited = 0; !this.loaded() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** Saves through the page's own save, which the button refuses without at least one reminder day. */
  private async saveByVoice(): Promise<void> {
    if (this.offsets().size === 0) throw new VoiceError('nx.stb.voice.billNoDay');
    await this.save();
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.billing.enabled': async on => { await this.ready(); this.enabled.set(on === true); await this.saveByVoice(); },
    'settings.billing.day': async (day, on) => {
      await this.ready();
      const d = Number(day);
      if (!Number.isInteger(d) || d < -30 || d > 365) throw new VoiceError('nx.stb.voice.billBadDay');
      if (this.offsets().has(d) !== (on === true)) this.toggle(d);
      await this.saveByVoice();
    },
    'settings.billing.message': async text => { await this.ready(); this.message.set(String(text)); await this.saveByVoice(); },
    'settings.billing.save': async () => { await this.ready(); await this.saveByVoice(); },
    'settings.billing.run': async () => { await this.ready(); await this.runNow(); },
  }));
}
