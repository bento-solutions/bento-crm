import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ForecastBasisService } from './forecast-basis';

/** The Cash switch: Invoiced / Invoiced + estimated, the chosen one in black. */
@Component({
  selector: 'app-forecast-basis-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'flex flex-none flex-col gap-1.5' },
  template: `
    <span class="text-[12px] text-secondary">{{ 'nx.fc.cash' | translate }}</span>
    <div role="radiogroup" [attr.aria-label]="'nx.fc.cash' | translate" class="flex flex-col gap-1 rounded-[14px] bg-tile p-1">
      @for (o of b.options(); track o.value) {
        <button type="button" role="radio" [attr.aria-checked]="b.basis() === o.value" (click)="b.set(o.value)" data-no-drag
          class="h-7 whitespace-nowrap rounded-[10px] border-0 px-3 text-start text-[12px] transition-colors"
          [class]="b.basis() === o.value ? 'bg-black font-semibold text-white' : 'bg-transparent font-medium text-secondary hover:text-black'">{{ o.label }}</button>
      }
    </div>
  `,
})
export class ForecastBasisSwitchComponent {
  protected b = inject(ForecastBasisService);
}
