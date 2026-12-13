import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent } from './icon.component';

/** Page header of every screen: small label, giant figure with a grey trailing part, action at the end. */
@Component({
  selector: 'app-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 min-[1024px]:flex-nowrap">
      <div class="min-w-0">
        <p class="text-[22px] font-medium leading-tight text-black">{{ label() }}</p>
        @if (loading()) {
          <div class="skeleton mt-1 w-[420px] max-w-full" [class]="compact() ? 'h-[84px]' : figureBox"></div>
        } @else {
          <!-- The figure sits in a box of fixed height, so the pills below stay put whatever the figure's length. -->
          <h1 class="num mt-1 font-medium tracking-[-0.035em] text-black"
            [class]="compact() ? 'text-[clamp(38px,9vw,56px)] leading-[1.02] min-[1024px]:text-[clamp(56px,5.4vw,80px)]'
              : 'flex items-end whitespace-nowrap leading-none text-[clamp(44px,11.5vw,56px)] min-[640px]:text-[72px] min-[1024px]:text-[calc(clamp(64px,6.6vw,96px)*var(--fit))] ' + figureBox"
            [style.--fit]="fit()">
            <!-- In the flex figure each span is a flex item, which drops the leading space callers put in trailing (" recipients"); pre keeps it. -->
            <span>{{ figure() }}</span>@if (trailing()) {<span class="text-muted" [class.whitespace-pre]="!compact()">{{ trailing() }}</span>}
          </h1>
        }
      </div>
      @if (action() || action2()) {
        <div class="mb-2 flex flex-wrap gap-2">
          @if (action()) {
            <button type="button" class="btn btn-black h-11 px-5" (click)="act.emit()" [disabled]="actionDisabled()">
              <app-icon name="add" [size]="18" /> {{ action() }}
            </button>
          }
          @if (action2()) {
            <button type="button" class="btn btn-white h-11 px-5" (click)="act2.emit()">
              <app-icon name="add" [size]="18" /> {{ action2() }}
            </button>
          }
        </div>
      }
      <ng-content select="[heroEnd]" />
    </div>
  `,
})
export class HeroComponent {
  label = input.required<string>();
  figure = input.required<string>();
  trailing = input('');
  action = input('');
  actionDisabled = input(false);
  loading = input(false);
  /** Wrapping, smaller figure for sentence-length titles (sign-in pages). */
  compact = input(false);
  act = output<void>();
  /** A second, equal-rank action beside the first (e.g. New lead / New prospect). */
  action2 = input('');
  act2 = output<void>();
  /** Height of the figure at its largest size, per screen width: a shrunk figure keeps the same box. */
  protected readonly figureBox = 'h-[clamp(44px,11.5vw,56px)] min-[640px]:h-[72px] min-[1024px]:h-[clamp(64px,6.6vw,96px)]';
  /** Long figures (amounts with a currency code) shrink so the action stays on the figure's line, as in the reference. */
  fit = computed(() => { const n = (this.figure() + this.trailing()).length + (this.action() ? 3 : 0) + (this.action2() ? 3 : 0); return n <= 12 ? 1 : Math.max(0.6, 12 / n); });
}
