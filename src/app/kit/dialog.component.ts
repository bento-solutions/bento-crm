import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { IconComponent } from './icon.component';

/** Dialog in the popover style: white, 16px radius, soft shadow, over a scrim. Escape and scrim click close it. */
@Component({
  selector: 'app-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, IconComponent],
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    @if (open()) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
      <div class="scrim grid place-items-center overflow-y-auto p-4" (click)="onScrim($event)">
        <div class="popover w-full p-6" [style.max-width.px]="width()" role="dialog" aria-modal="true" [attr.aria-label]="title()" cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
          <div class="mb-4 flex items-start justify-between gap-4">
            <div class="min-w-0">
              <h2 class="card-title">{{ title() }}</h2>
              @if (subtitle()) { <p class="card-desc mt-1">{{ subtitle() }}</p> }
            </div>
            <button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="closed.emit()" [attr.aria-label]="closeLabel()"><app-icon name="close" [size]="18" /></button>
          </div>
          <ng-content />
        </div>
      </div>
    }
  `,
})
export class DialogComponent {
  /** Returns nothing on purpose: a handler that returns false would cancel the click, and with it a form submit inside. */
  protected onEscape(): void { if (this.open()) this.closed.emit(); }
  protected onScrim(e: Event): void { if (e.target === e.currentTarget) this.closed.emit(); }

  open = input(false);
  title = input.required<string>();
  subtitle = input('');
  width = input(480);
  closeLabel = input('Close');
  closed = output<void>();
}
