import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ConfirmService } from '../shared/ui/confirm.service';
import { TranslatePipe } from '../pipes/translate.pipe';

/** Mounted once in the shell; shows whatever ConfirmService.ask() is waiting on, in the popover style. */
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { '(document:keydown.escape)': 'cancel()' },
  template: `
    @if (confirm.request(); as req) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
      <div class="scrim z-[70] grid place-items-center p-4" (click)="$event.target === $event.currentTarget && cancel()">
        <div class="popover w-full max-w-[400px] p-6" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" [attr.aria-describedby]="req.message ? 'confirm-message' : null">
          <h2 class="card-title" id="confirm-title">{{ req.title }}</h2>
          @if (req.message) { <p class="card-desc mt-2" id="confirm-message">{{ req.message }}</p> }
          <div class="mt-6 flex justify-end gap-2">
            <button type="button" class="btn btn-ghost" (click)="cancel()">{{ req.cancelLabel || ('nx.common.cancel' | translate) }}</button>
            <button #confirmButton type="button" class="btn btn-black" (click)="confirm.answer(true)">
              {{ req.confirmLabel || ((req.danger ? 'nx.common.delete' : 'nx.common.confirm') | translate) }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  protected confirm = inject(ConfirmService);
  private confirmButton = viewChild<ElementRef<HTMLButtonElement>>('confirmButton');

  constructor() {
    effect(() => {
      const button = this.confirmButton();
      if (button) queueMicrotask(() => button.nativeElement.focus());
    });
  }

  protected cancel(): void {
    if (this.confirm.request()) this.confirm.answer(false);
  }
}
