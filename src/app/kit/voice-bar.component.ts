import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { VoiceService } from '../voice/voice.service';
import { IconComponent } from './icon.component';

/** The floating voice command bar: hold Caps Lock (or the mic) and speak. Sits over every page until minimised. */
@Component({
  selector: 'app-voice-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  host: {
    '(document:keydown)': 'onKeyDown($event)',
    '(document:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'onBlur()',
  },
  template: `
    @if (voice.minimized()) {
      <button type="button" class="fixed bottom-5 end-5 z-[70] grid size-11 place-items-center rounded-full border-0 bg-black text-white shadow-pop"
        (click)="voice.setMinimized(false)" [attr.aria-label]="'nx.voice.restore' | translate" [title]="'nx.voice.restore' | translate">
        <app-icon name="mic" [size]="20" />
      </button>
    } @else {
      <div class="pointer-events-none fixed inset-x-0 bottom-5 z-[70] flex flex-col items-center gap-2 px-4">
        @if (voice.panel()) {
          <div class="popover pointer-events-auto flex max-h-[min(420px,calc(100dvh-180px))] w-[min(560px,100%)] flex-col p-3" role="dialog" [attr.aria-label]="'nx.voice.title' | translate">
            @if (voice.steps().length) {
              <h2 class="px-2 pb-1 pt-1 text-[15px] font-medium">{{ 'nx.voice.plan' | translate }}</h2>
              <ol class="min-h-0 flex-1 overflow-y-auto">
                @for (s of voice.steps(); track $index) {
                  <li class="arow items-center py-2.5">
                    <span class="arow-icon num text-[13px] font-semibold">{{ $index + 1 }}</span>
                    <span class="min-w-0 flex-1"><span class="arow-title block truncate">{{ s.text }}</span></span>
                    @if (s.command.writes) { <span class="chip chip-neg">{{ 'nx.voice.writes' | translate }}</span> }
                  </li>
                }
              </ol>
              <div class="flex justify-end gap-1 px-1 pt-2">
                <button type="button" class="btn btn-surface" (click)="voice.cancel()">{{ 'nx.common.cancel' | translate }}</button>
                <button type="button" class="btn btn-black" (click)="voice.confirm()">{{ 'nx.common.confirm' | translate }}</button>
              </div>
            } @else {
              <h2 class="px-2 pb-1 pt-1 text-[15px] font-medium">{{ 'nx.voice.try' | translate }}</h2>
              <ul class="min-h-0 flex-1 overflow-y-auto">
                @for (s of voice.suggestions(); track s.command.id) {
                  <li><button type="button" class="arow w-full items-center border-0 bg-transparent py-2 text-start" (click)="voice.pick(s)">
                    <app-icon name="graphic_eq" class="text-secondary" /><span class="arow-title min-w-0 flex-1 truncate">“{{ s.example }}”</span>
                    @if (s.command.writes) { <span class="chip chip-neutral">{{ 'nx.voice.writes' | translate }}</span> }
                  </button></li>
                }
              </ul>
            }
          </div>
        }
        <div class="pointer-events-auto flex h-[52px] max-w-full items-center gap-1.5 rounded-full bg-black p-1.5 pe-1.5 text-white shadow-pop" role="region" [attr.aria-label]="'nx.voice.title' | translate">
          <button type="button" class="grid size-10 flex-none touch-none select-none place-items-center rounded-full border-0 transition-colors"
            [class]="voice.phase() === 'listening' ? 'bg-primary text-black' : 'bg-dark-2 text-white'"
            (pointerdown)="$event.preventDefault(); voice.press()" (pointerup)="voice.release()" (pointercancel)="voice.release()" (pointerleave)="voice.release()"
            (contextmenu)="$event.preventDefault()" [title]="hint()" [attr.aria-label]="hint()" [attr.aria-pressed]="voice.phase() === 'listening'">
            <app-icon name="mic" [size]="20" />
          </button>
          <!-- Idle, the bar is only the mic and the chip; it opens out while there is something to show. -->
          <div class="flex min-w-0 items-center gap-4 overflow-hidden transition-[max-width,opacity,margin] duration-200 ease-out motion-reduce:transition-none"
            [class]="open() ? 'mx-2 max-w-[520px] opacity-100' : 'mx-0 max-w-0 opacity-0'" [attr.aria-hidden]="open() ? null : 'true'">
            <div class="w-[min(320px,calc(100vw-230px))] min-w-0 flex-none" aria-live="polite">
              <p class="truncate text-[9px] font-semibold uppercase leading-tight tracking-[0.08em] text-faint">{{ status() }}</p>
              <p class="truncate text-[13px] font-medium leading-snug">{{ line() }}</p>
            </div>
            <div class="hidden h-7 flex-none items-center gap-[2px] min-[760px]:flex" aria-hidden="true">
              @for (l of voice.levels(); track $index) { <span class="w-[2px] rounded-full bg-white/55" [style.height.px]="2 + l * 24"></span> }
            </div>
          </div>
          <button type="button" class="flex h-10 flex-none items-center gap-2 rounded-full border-0 bg-dark-2 px-3.5 text-[12px] font-medium text-white" (click)="toggle()" [attr.aria-expanded]="voice.panel()">
            <span class="size-1.5 rounded-full bg-alert"></span>{{ chip() }}
          </button>
          <button type="button" class="hidden size-8 flex-none place-items-center rounded-full border-0 bg-transparent text-faint min-[480px]:grid" (click)="voice.setMinimized(true)" [attr.aria-label]="'nx.voice.minimize' | translate" [title]="'nx.voice.minimize' | translate">
            <app-icon name="remove" />
          </button>
        </div>
      </div>
    }
  `,
})
export class VoiceBarComponent {
  protected voice = inject(VoiceService);
  private i18n = inject(TranslationService);
  private readonly touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  constructor() {
    // Toasts sit above the bar while it is open.
    effect(() => document.documentElement.style.setProperty('--voice-h', this.voice.minimized() ? '0px' : '60px'));
    inject(DestroyRef).onDestroy(() => document.documentElement.style.removeProperty('--voice-h'));
  }

  private t(key: string, params?: Record<string, string | number>): string { this.i18n.currentLang(); return this.i18n.t(key, params); }

  protected open = computed(() => this.voice.phase() !== 'idle');
  protected hint = computed(() => this.t(this.touch ? 'nx.voice.holdMic' : 'nx.voice.hold'));

  protected status = computed(() => {
    const v = this.voice;
    switch (v.phase()) {
      case 'listening': return this.t('nx.voice.listening');
      case 'transcribing': return v.model() === 'loading' ? this.t('nx.voice.loading', { pct: Math.round(v.progress() * 100) }) : this.t('nx.voice.transcribing');
      case 'review': return this.t('nx.voice.review');
      case 'running': return this.t('nx.voice.running');
      case 'done': return this.t('nx.voice.done');
      case 'nomatch': return this.t('nx.voice.nomatch');
      case 'error': return this.t('nx.voice.error');
      default: return this.t('nx.voice.title');
    }
  });

  protected line = computed(() => {
    const v = this.voice, said = v.transcript();
    if (v.phase() === 'error') { const n = v.note(); return n ? this.t(n.key, n.params) : ''; }
    if (v.phase() === 'listening') return this.t(v.recording() ? 'nx.voice.speak' : 'nx.voice.opening');
    if (v.phase() === 'transcribing') return '…';
    const as = v.understood();
    if (said && as) return this.t('nx.voice.understood', { said, as });
    if (said) return `“${said}”`;
    return this.hint();
  });

  protected chip = computed(() => {
    const v = this.voice;
    if (v.steps().length) return this.t('nx.voice.steps', { n: v.steps().length });
    if (v.phase() === 'nomatch') return this.t('nx.voice.suggestions', { n: v.suggestions().length });
    return this.t('nx.voice.commands');
  });

  protected toggle(): void {
    if (this.voice.panel()) { this.voice.panel.set(false); return; }
    if (this.voice.steps().length || (this.voice.phase() === 'nomatch' && this.voice.suggestions().length)) this.voice.panel.set(true); else this.voice.help();
  }

  protected onKeyDown(e: KeyboardEvent): void {
    if (e.code === 'CapsLock' && !e.repeat) void this.voice.press();
    else if (e.key === 'Escape' && this.voice.panel()) { if (this.voice.steps().length) this.voice.cancel(); else this.voice.panel.set(false); }
  }
  protected onKeyUp(e: KeyboardEvent): void { if (e.code === 'CapsLock') void this.voice.release(); }
  protected onBlur(): void { void this.voice.release(); }
}
