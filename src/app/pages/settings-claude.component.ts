import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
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
 * Settings → Claude assistant: switches free-form voice requests to Claude on or off for this
 * browser, pairs it with the Bento Claude helper on this PC, and checks the connection.
 * The pairing code is pasted, never dictated, and stays in this browser.
 */
@Component({
  selector: 'app-settings-claude',
  imports: [FormsModule, TranslatePipe, PageComponent, ToggleComponent, IconComponent],
  template: `
    <app-page [label]="'nx.claude.settings.title' | translate" [figure]="statusFigure()" [trailing]="''">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.claude.settings.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        <section class="card grid gap-5 px-5 py-4">
          <div class="flex items-start gap-3">
            <app-toggle class="mt-0.5" [checked]="claude.enabled()" (checkedChange)="claude.setEnabled($event)" [label]="'nx.claude.settings.enable' | translate" />
            <span>
              <span class="block text-[13px] font-medium">{{ 'nx.claude.settings.enable' | translate }}</span>
              <span class="text-[12px] text-secondary">{{ 'nx.claude.settings.enableHint' | translate }}</span>
            </span>
          </div>

          <div class="grid gap-3 min-[640px]:grid-cols-[1fr_140px]">
            <label class="block">
              <span class="field-label">{{ 'nx.claude.settings.code' | translate }}</span>
              <input class="field font-mono" type="password" autocomplete="off" spellcheck="false" dir="ltr"
                [placeholder]="claude.paired() ? ('nx.claude.settings.codeSaved' | translate) : ('nx.claude.settings.codePlaceholder' | translate)"
                [ngModel]="code()" (ngModelChange)="code.set($event)" />
            </label>
            <label class="block">
              <span class="field-label">{{ 'nx.claude.settings.port' | translate }}</span>
              <input class="field" type="number" min="1025" max="65535" dir="ltr" [ngModel]="port()" (ngModelChange)="port.set(+$event)" />
            </label>
          </div>

          <div class="tile-white flex items-center gap-3 px-4 py-3" aria-live="polite">
            <app-icon [name]="statusIcon()" [size]="18" [class]="claude.health() === 'ready' ? 'text-conf-high' : 'text-secondary'" />
            <span class="min-w-0 flex-1 text-[13px]">{{ ('nx.claude.health.' + claude.health()) | translate }}</span>
          </div>

          <div class="flex flex-wrap justify-end gap-1">
            @if (claude.paired()) {
              <button type="button" class="btn btn-surface" (click)="forget()">{{ 'nx.claude.settings.forget' | translate }}</button>
            }
            <button type="button" class="btn btn-surface" [disabled]="!claude.enabled()" (click)="test()">{{ 'nx.claude.settings.test' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="!code().trim() && port() === claude.port()" (click)="save()">{{ 'nx.claude.settings.save' | translate }}</button>
          </div>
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


        <section class="card px-5 py-4">
          <h2 class="card-title mb-3">{{ 'nx.claude.settings.setup' | translate }}</h2>
          <ol class="grid gap-2 ps-5 text-[13px]">
            @for (step of steps; track step.key) {
              <li class="list-decimal">
                <span class="block">{{ ('nx.claude.settings.step.' + step.key) | translate: { key: talk.name() } }}</span>
                @if (step.command) {
                  <div class="mt-1 flex items-start gap-1">
                    <code class="tile min-w-0 flex-1 break-all px-3 py-2 font-mono text-[12px]" dir="ltr">{{ step.command }}</code>
                    <button type="button" class="btn btn-surface btn-icon btn-sm w-8 shrink-0" (click)="copy(step.command)" [attr.aria-label]="'tokens.copy' | translate">
                      <app-icon [name]="copied() === step.command ? 'check' : 'content_copy'" [size]="16" />
                    </button>
                  </div>
                }
              </li>
            }
          </ol>
          <p class="mt-3 text-[12px] text-secondary">{{ 'nx.claude.settings.privacy' | translate }}</p>
        </section>
      </div>
    </app-page>
  `,
})
export class SettingsClaudeComponent implements OnInit {
  protected claude = inject(ClaudeAssistantService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected code = signal('');
  protected port = signal(this.claude.port());
  protected copied = signal<string | null>(null);

  protected readonly steps: { key: string; command?: string }[] = [
    { key: 'install', command: 'npm install -g @anthropic-ai/claude-code' },
    { key: 'login', command: 'claude auth login' },
    { key: 'token', command: 'setx BENTO_API_TOKEN "<token>"' },
    { key: 'helper', command: 'node "%USERPROFILE%\\Desktop\\bento-claude-bridge\\src\\main.js" install-startup' },
    { key: 'pair', command: 'node "%USERPROFILE%\\Desktop\\bento-claude-bridge\\src\\main.js" pair' },
    { key: 'use' },
  ];

  protected statusFigure = computed(() => this.claude.health() === 'ready' ? '✓' : '–');
  protected statusIcon = computed(() => {
    switch (this.claude.health()) {
      case 'ready': return 'check_circle';
      case 'checking': return 'progress_activity';
      case 'off': return 'toggle_off';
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

  protected save(): void {
    if (this.port() !== this.claude.port()) this.claude.setPort(this.port());
    if (this.code().trim()) {
      this.claude.setCode(this.code());
      this.code.set('');
      if (!this.claude.enabled()) this.claude.setEnabled(true);
    }
    this.toast.show(this.i18n.t('nx.claude.settings.saved'));
  }

  protected async test(): Promise<void> {
    const h = await this.claude.check();
    this.toast.show(this.i18n.t('nx.claude.health.' + h));
  }

  protected forget(): void {
    this.claude.forget();
    this.code.set('');
  }

  protected copy(text: string): void {
    navigator.clipboard.writeText(text).then(() => {
      this.copied.set(text);
      setTimeout(() => { if (this.copied() === text) this.copied.set(null); }, 2000);
    }).catch(() => undefined);
  }

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.claude.enable': async on => { this.claude.setEnabled(on === true); },
    'settings.claude.test': async () => { await this.test(); },
  }));
}
