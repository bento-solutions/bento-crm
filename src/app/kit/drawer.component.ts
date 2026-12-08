import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { IconComponent } from './icon.component';

/** Side panel over the page (a record opened from a list). Closes on Escape, the scrim or the close button. */
@Component({
  selector: 'app-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, IconComponent],
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    @if (open()) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
      <div class="scrim" (click)="onScrim($event)">
        <aside class="absolute inset-y-2 end-2 flex w-[min(680px,calc(100vw-1rem))] flex-col rounded-[20px] bg-surface shadow-pop" role="dialog" aria-modal="true" [attr.aria-label]="title()" cdkTrapFocus cdkTrapFocusAutoCapture>
          <header class="flex items-start gap-3 px-5 pb-3 pt-5">
            <div class="min-w-0 flex-1"><ng-content select="[head]" /></div>
            <button type="button" class="btn btn-white btn-icon btn-sm w-8 flex-none" (click)="closed.emit()" [attr.aria-label]="closeLabel()"><app-icon name="close" [size]="18" /></button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-5"><ng-content /></div>
        </aside>
      </div>
    }
  `,
})
export class DrawerComponent {
  open = input(false);
  title = input.required<string>();
  closeLabel = input('Close');
  closed = output<void>();
  protected onEscape(): void { if (this.open()) this.closed.emit(); }
  protected onScrim(e: Event): void { if (e.target === e.currentTarget) this.closed.emit(); }
}
