import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface Step { label: string; value: number; tone: 'white' | 'mint' | 'grey'; tag?: string }

/** Step chart of the survey card (screenshots 1 and 4): flat-topped blocks, the mint one carries a tag. */
@Component({
  selector: 'app-step-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex h-[120px] items-end" role="img" [attr.aria-label]="ariaLabel()">
      @for (s of shaped(); track s.label) {
        <div class="relative min-w-0 flex-1" [style.height.%]="s.h">
          @if (s.tone === 'mint') {
            <div class="absolute inset-0 border-t-[5px] border-primary bg-linear-to-b from-primary-soft to-transparent"></div>
            @if (s.tag) { <span class="chip chip-pos num absolute start-1/2 top-0 h-6 -translate-x-1/2 -translate-y-1/2 px-3 text-[12px] rtl:translate-x-1/2">{{ s.tag }}</span> }
          } @else if (s.tone === 'white') {
            <div class="absolute inset-0 border-t-[4px] border-white bg-linear-to-b from-white/70 to-transparent"></div>
          } @else {
            <div class="absolute inset-0 border-t-[4px] border-bar-dark bg-linear-to-b from-tile to-transparent"></div>
          }
        </div>
      }
    </div>
    <ul class="m-0 mt-3 flex list-none justify-between gap-2 p-0 text-[11px] text-black">
      @for (s of steps(); track s.label) {
        <li class="flex min-w-0 items-center gap-1.5">
          <span class="size-[7px] flex-none rounded-full" [class]="s.tone === 'mint' ? 'bg-primary' : s.tone === 'grey' ? 'bg-bar-dark' : 'bg-white'"></span>
          <span class="truncate">{{ s.label }}</span>
        </li>
      }
    </ul>
  `,
})
export class StepChartComponent {
  steps = input.required<Step[]>();
  ariaLabel = input('');
  shaped = computed(() => {
    const max = Math.max(1e-9, ...this.steps().map(s => s.value));
    return this.steps().map(s => ({ ...s, h: 16 + 72 * (s.value / max) }));
  });
}
