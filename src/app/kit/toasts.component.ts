import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../services/toast.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './icon.component';

/** Toast stack. Messages are rendered with innerHTML, as before: stores send short markup such as a bold name. */
@Component({
  selector: 'app-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  template: `
    <div class="pointer-events-none fixed inset-x-0 bottom-[calc(20px+var(--voice-h,0px))] z-[80] flex flex-col items-center gap-2 px-4" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="popover pointer-events-auto flex max-w-[520px] items-center gap-3 py-2.5 pe-2.5 ps-4 text-[13px]" role="status"
          (mouseenter)="toasts.pauseDismiss(t.id)" (mouseleave)="toasts.resumeDismiss(t.id)">
          <span class="size-2 flex-none rounded-full" [class]="t.type === 'error' ? 'bg-alert' : t.type === 'warning' ? 'bg-conf-mid' : t.type === 'info' ? 'bg-bar-dark' : 'bg-primary'"></span>
          <span class="min-w-0 flex-1" [innerHTML]="t.message"></span>
          @if (t.undo) { <button type="button" class="btn btn-surface btn-sm" (click)="t.undo!(); toasts.dismiss(t.id)">{{ 'nx.common.undo' | translate }}</button> }
          @if (t.action) { <button type="button" class="btn btn-surface btn-sm" (click)="t.action!.onClick(); toasts.dismiss(t.id)">{{ t.action!.label }}</button> }
          <button type="button" class="btn btn-icon btn-sm w-8 bg-transparent text-secondary" (click)="toasts.dismiss(t.id)" [attr.aria-label]="'nx.common.dismiss' | translate"><app-icon name="close" [size]="16" /></button>
        </div>
      }
    </div>
  `,
})
export class ToastsComponent {
  protected toasts = inject(ToastService);
}
