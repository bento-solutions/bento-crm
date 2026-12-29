import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../core/config/api-config';
import { CrmStateService } from '../services/crm-state.service';
import { VoiceError } from '../voice/voice.service';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { ClaudeAssistantService } from '../services/claude-assistant.service';
import { PageComponent } from '../kit/page.component';
import { ToggleComponent } from '../kit/toggle.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { WhisperService } from '../voice/whisper.service';
import { Microphone, listMics, openMic, preferredMic, setPreferredMic } from '../voice/microphone';
import { TalkKeyService, mouseCode, reservedKey, talkKeyName } from '../voice/talk-key';

/**
 * Settings → AI assistant: whether the voice assistant answers me; for admins, who may use it,
 * the organization's monthly budget, and this month's spend. Also the push-to-talk key and the
 * microphone, which the voice bar uses with or without the assistant.
 */
@Component({
  selector: 'app-settings-claude',
  imports: [FormsModule, TranslatePipe, PageComponent, ToggleComponent, IconComponent],
  template: `
    <app-page [label]="'nx.claude.settings.title' | translate" [figure]="statusFigure()" [trailing]="''">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.claude.settings.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        <section class="card grid gap-4 px-5 py-4">
          <div class="tile-white flex items-center gap-3 px-4 py-3" aria-live="polite">
            <app-icon [name]="statusIcon()" [size]="18" [class]="claude.health() === 'ready' ? 'text-conf-high' : 'text-secondary'" />
            <span class="min-w-0 flex-1 text-[13px]">{{ ('nx.claude.health.' + claude.health()) | translate }}</span>
            <button type="button" class="btn btn-surface btn-sm" (click)="test()">{{ 'nx.claude.settings.test' | translate }}</button>
          </div>

          @if (isAdmin()) {
            @if (admin(); as a) {
              <h2 class="card-title">{{ 'nx.claude.admin.title' | translate }}</h2>
              @if (!a.configured) { <p class="tile-white px-4 py-3 text-[12px] text-secondary">{{ 'nx.claude.admin.notConfigured' | translate }}</p> }
              <div class="flex items-start gap-3">
                <app-toggle class="mt-0.5" [checked]="enabled()" (checkedChange)="enabled.set($event)" [label]="'nx.claude.admin.enable' | translate" />
                <span>
                  <span class="block text-[13px] font-medium">{{ 'nx.claude.admin.enable' | translate }}</span>
                  <span class="text-[12px] text-secondary">{{ 'nx.claude.admin.enableHint' | translate: { model: a.model } }}</span>
                </span>
              </div>

              <div>
                <span class="field-label">{{ 'nx.claude.admin.users' | translate }}</span>
                <ul class="grid gap-1 min-[640px]:grid-cols-2">
                  @for (u of users(); track u.id) {
                    <li>
                      <label class="tile-white flex items-center gap-3 px-3 py-2" [class.cursor-pointer]="!alwaysAllowed(u.id)">
                        <input type="checkbox" class="accent-black size-4" [checked]="chosen().has(u.id) || alwaysAllowed(u.id)" [disabled]="alwaysAllowed(u.id)" (change)="toggleUser(u.id)" />
                        <span class="min-w-0 flex-1 truncate text-[13px]">{{ u.displayName }}</span>
                        @if (spentBy(u.id); as cost) { <span class="num text-[12px] text-secondary">{{ cost }}</span> }
                      </label>
                    </li>
                  }
                </ul>
              </div>

              <div class="grid gap-3 min-[640px]:grid-cols-2">
                <label class="block">
                  <span class="field-label">{{ 'nx.claude.admin.budget' | translate }}</span>
                  <input class="field" type="number" min="0" max="10000" step="1" dir="ltr" [ngModel]="budget()" (ngModelChange)="budget.set(+$event)" />
                </label>
                <div class="tile-white grid content-center gap-1 px-4 py-2">
                  <span class="text-[12px] text-secondary">{{ 'nx.claude.admin.spent' | translate }}</span>
                  <span class="num text-[15px] font-medium">{{ money(a.spentThisMonthUsd) }} / {{ money(budget()) }}</span>
                  <span class="h-1.5 overflow-hidden rounded-full bg-black/10"><span class="block h-full rounded-full bg-primary" [style.width.%]="spentShare()"></span></span>
                </div>
              </div>

              <div class="flex justify-end">
                <button type="button" class="btn btn-black" [disabled]="saving()" (click)="saveAdmin()">{{ 'nx.claude.settings.save' | translate }}</button>
              </div>
            }
          }
          <p class="text-[12px] text-secondary">{{ 'nx.claude.settings.privacy' | translate }}</p>
          @if (claude.transcription()) { <p class="text-[12px] text-secondary">{{ 'nx.claude.settings.speechSent' | translate }}</p> }
        </section>

        <section class="card grid gap-3 px-5 py-4">
          <h2 class="card-title">{{ 'nx.talk.title' | translate }}</h2>
          <p class="text-[12px] text-secondary">{{ 'nx.talk.hint' | translate }}</p>
          <div class="flex flex-wrap items-center gap-2" aria-live="polite">
            @if (talk.capturing()) {
              <span class="tile-white flex-1 px-4 py-2.5 text-[13px] font-medium">{{ 'nx.talk.press' | translate }}</span>
            } @else {
              <span class="flex-1 text-[13px]">{{ 'nx.talk.current' | translate: { key: talk.name() } }}</span>
              @if (talk.code() !== 'CapsLock') {
                <button type="button" class="btn btn-surface" (click)="talk.set('CapsLock')">{{ 'nx.talk.reset' | translate }}</button>
              }
              <button type="button" class="btn btn-black" (click)="captureKey()">{{ 'nx.talk.change' | translate }}</button>
            }
          </div>
          @if (reserved(); as r) { <p class="text-[12px] text-danger">{{ 'nx.talk.reserved' | translate: { key: r } }}</p> }
        </section>

        <section class="card grid gap-3 px-5 py-4">
          <h2 class="card-title">{{ 'nx.mic.title' | translate }}</h2>
          <p class="text-[12px] text-secondary">{{ 'nx.mic.hint' | translate }}</p>
          <div class="flex flex-wrap items-end gap-2">
            <label class="block min-w-[260px] flex-1">
              <span class="field-label">{{ 'nx.mic.label' | translate }}</span>
              <select class="field" [ngModel]="mic()" (ngModelChange)="chooseMic($event)">
                <option value="">{{ 'nx.mic.browser' | translate }}</option>
                @for (m of mics(); track m.id; let i = $index) {
                  <option [value]="m.id">{{ m.label || (('nx.mic.unnamed' | translate) + ' ' + (i + 1)) }}</option>
                }
              </select>
            </label>
            @if (!micNamed()) {
              <button type="button" class="btn btn-surface" (click)="allowMic()">{{ 'nx.mic.showNames' | translate }}</button>
            }
            <button type="button" class="btn btn-surface" [disabled]="testing()" (click)="testMic()">{{ (testing() ? 'nx.mic.testing' : 'nx.mic.test') | translate }}</button>
          </div>
          @if (testing()) {
            <div class="tile-white flex items-center gap-3 px-4 py-3 text-[12px]" aria-live="polite">
              <span class="flex-none text-secondary">{{ 'nx.mic.speakNow' | translate }}</span>
              <span class="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><span class="block h-full rounded-full bg-primary transition-[width] duration-100" [style.width.%]="testLevel() * 100"></span></span>
            </div>
          }
          @if (micError()) { <p class="text-[12px] text-danger">{{ 'nx.mic.denied' | translate }}</p> }
        </section>


      </div>
    </app-page>
  `,
})
export class SettingsClaudeComponent implements OnInit {
  protected claude = inject(ClaudeAssistantService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  private http = inject(HttpClient);
  private state = inject(CrmStateService);

  // ── Admin: who may use the assistant, and the monthly budget ──
  protected isAdmin = computed(() => this.state.hasAuthority('ADMIN_ACCESS'));
  protected admin = signal<AdminSettings | null>(null);
  protected enabled = signal(false);
  protected budget = signal(30);
  protected chosen = signal<Set<string>>(new Set());
  protected saving = signal(false);
  protected users = computed(() => this.state.activeUsers());
  protected spentShare = computed(() => {
    const a = this.admin();
    const b = this.budget();
    return !a || b <= 0 ? 100 : Math.min(100, (Number(a.spentThisMonthUsd) / b) * 100);
  });

  private settingsUrl(): string { return `${API_CONFIG.baseUrl}/assistant/voice/settings`; }

  private async loadAdmin(): Promise<void> {
    if (!this.isAdmin()) return;
    try {
      this.apply(await firstValueFrom(this.http.get<AdminSettings>(this.settingsUrl())));
    } catch { /* the page still shows the status line */ }
  }

  private apply(a: AdminSettings): void {
    this.admin.set(a);
    this.enabled.set(a.enabled);
    this.budget.set(Number(a.monthlyBudgetUsd));
    this.chosen.set(new Set(a.userIds));
  }

  protected toggleUser(id: string): void {
    this.chosen.update(set => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  /** Admins may always use the assistant: their tick is shown, not chosen. */
  protected alwaysAllowed(id: string): boolean { return !!this.admin()?.adminIds?.includes(id); }

  protected spentBy(id: string): string | null {
    const u = this.admin()?.usageByUser?.[id];
    return u && Number(u.costUsd) > 0 ? this.money(u.costUsd) : null;
  }

  protected money(v: number | string): string { return `$${Number(v).toFixed(2)}`; }

  protected async saveAdmin(): Promise<void> {
    this.saving.set(true);
    try {
      this.apply(await firstValueFrom(this.http.put<AdminSettings>(this.settingsUrl(),
        { enabled: this.enabled(), monthlyBudgetUsd: this.budget(), userIds: [...this.chosen()] })));
      this.toast.show(this.i18n.t('nx.claude.settings.saved'));
      void this.claude.check();
    } catch {
      this.toast.show(this.i18n.t('nx.claude.admin.saveFailed'));
    } finally {
      this.saving.set(false);
    }
  }

  protected statusFigure = computed(() => this.claude.health() === 'ready' ? '✓' : '–');
  protected statusIcon = computed(() => {
    switch (this.claude.health()) {
      case 'ready': return 'check_circle';
      case 'checking': return 'progress_activity';
      case 'off': case 'notAllowed': return 'toggle_off';
      default: return 'error';
    }
  });

  private whisper = inject(WhisperService);
  protected talk = inject(TalkKeyService);
  protected reserved = signal<string | null>(null);
  private stopCapture: (() => void) | null = null;

  /** Waits for the next key, or middle / side mouse button, and makes it the push-to-talk key. */
  protected captureKey(): void {
    this.reserved.set(null);
    this.talk.capturing.set(true);
    const done = (): void => { this.stopCapture?.(); this.stopCapture = null; this.talk.capturing.set(false); };
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') { done(); return; }
      if (reservedKey(e.code)) { this.reserved.set(talkKeyName(e.code)); return; }
      this.talk.set(e.code);
      done();
    };
    const onMouse = (e: MouseEvent): void => {
      if (e.button === 0 || e.button === 2) return;
      e.preventDefault();
      e.stopPropagation();
      this.talk.set(mouseCode(e.button));
      done();
    };
    const block = (e: MouseEvent): void => { if (e.button !== 0 && e.button !== 2) e.preventDefault(); };
    // Listening starts after this click has finished, so the click on "Change" is not taken as the key.
    setTimeout(() => {
      addEventListener('keydown', onKey, true);
      addEventListener('mousedown', onMouse, true);
      addEventListener('mouseup', block, true);
      addEventListener('auxclick', block, true);
      this.stopCapture = () => {
        removeEventListener('keydown', onKey, true);
        removeEventListener('mousedown', onMouse, true);
        // The button's own release and auxclick come after: blocked a moment longer so "back" does not leave the page.
        setTimeout(() => { removeEventListener('mouseup', block, true); removeEventListener('auxclick', block, true); }, 300);
      };
    });
  }

  private endCapture = inject(DestroyRef).onDestroy(() => { this.stopCapture?.(); this.talk.capturing.set(false); });
  protected mics = signal<Microphone[]>([]);
  protected mic = signal(preferredMic());
  protected micNamed = computed(() => this.mics().length > 0 && this.mics().every(m => !!m.label));
  protected testing = signal(false);
  protected testLevel = signal(0);
  protected micError = signal(false);

  ngOnInit(): void {
    void this.claude.check();
    void this.loadAdmin();
    void this.refreshMics();
    navigator.mediaDevices?.addEventListener?.('devicechange', this.onDeviceChange);
  }

  private readonly onDeviceChange = (): void => { void this.refreshMics(); };
  private stopDeviceWatch = inject(DestroyRef).onDestroy(() => navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDeviceChange));

  private async refreshMics(): Promise<void> {
    try { this.mics.set(await listMics()); } catch { this.mics.set([]); }
  }

  /** Names of microphones are only given once the site may use one: asking once shows them. */
  protected async allowMic(): Promise<void> {
    try {
      const s = await openMic();
      s.getTracks().forEach(t => t.stop());
      this.micError.set(false);
    } catch { this.micError.set(true); }
    await this.refreshMics();
  }

  protected chooseMic(id: string): void {
    this.mic.set(id);
    setPreferredMic(id);
    this.whisper.dropMic();
  }

  /** Listens to the chosen microphone for a few seconds and shows its level. */
  protected async testMic(): Promise<void> {
    if (this.testing()) return;
    let stream: MediaStream;
    try { stream = await openMic(); } catch { this.micError.set(true); return; }
    this.micError.set(false);
    void this.refreshMics();
    this.testing.set(true);
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      this.testLevel.set(Math.min(1, peak * 2));
    }, 60);
    setTimeout(() => {
      clearInterval(timer);
      stream.getTracks().forEach(t => t.stop());
      void ctx.close();
      this.testLevel.set(0);
      this.testing.set(false);
    }, 6000);
  }

  protected async test(): Promise<void> {
    const h = await this.claude.check();
    this.toast.show(this.i18n.t('nx.claude.health.' + h));
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    // "Turn on the assistant": an admin switches it on for the organization.
    'settings.claude.enable': async on => {
      if (!this.isAdmin()) throw new VoiceError('nx.claude.err.adminOnly');
      if (!this.admin()) await this.loadAdmin();
      this.enabled.set(on === true);
      await this.saveAdmin();
    },
    'settings.claude.test': async () => { await this.test(); },
  }));
}

interface AdminSettings {
  configured: boolean;
  model: string;
  enabled: boolean;
  monthlyBudgetUsd: number;
  userIds: string[];
  adminIds?: string[];
  spentThisMonthUsd: number;
  usageByUser: Record<string, { costUsd: number }>;
}
