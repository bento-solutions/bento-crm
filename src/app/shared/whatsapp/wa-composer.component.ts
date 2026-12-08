import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent } from '../../kit/icon.component';

/** Message box: Enter sends, Shift+Enter adds a line. Shows why sending is blocked when it is. Logic carried over from bento-crm. */
@Component({
  selector: 'app-wa-composer',
  imports: [FormsModule, TranslatePipe, IconComponent],
  host: { class: 'block border-t border-line bg-white' },
  template: `
    @if (blockedReason(); as reason) {
      <p class="flex items-center gap-2 bg-tile px-4 py-2 text-[12px] text-secondary"><app-icon name="info" [size]="16" class="flex-none" />{{ reason | translate }}</p>
    }
    @if (canSend()) {
      <div class="flex items-end gap-2 p-3">
        <textarea #box rows="1" dir="auto" class="field h-auto max-h-40 min-h-10 flex-1 resize-none bg-surface py-2.5"
          [placeholder]="'inbox.composer.placeholder' | translate" [attr.aria-label]="'inbox.composer.placeholder' | translate"
          [ngModel]="text()" (ngModelChange)="text.set($event); grow()" (keydown.enter)="onEnter($any($event))" [disabled]="sending()"></textarea>
        <button type="button" class="btn btn-black btn-icon w-10 flex-none" [disabled]="!text().trim() || sending()" [attr.aria-label]="'inbox.composer.send' | translate" [title]="'inbox.composer.send' | translate" (click)="submit()">
          <app-icon name="send" [size]="18" class="rtl:-scale-x-100" />
        </button>
      </div>
    } @else if (!blockedReason()) {
      <p class="px-4 py-3 text-[12px] text-secondary">{{ 'inbox.composer.readOnly' | translate }}</p>
    }
  `,
})
export class WaComposerComponent {
  canSend = input(true);
  sending = input(false);
  /** i18n key explaining why a reply is impossible or restricted, or null. */
  blockedReason = input<string | null>(null);
  send = output<string>();

  protected text = signal('');
  private box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  onEnter(event: KeyboardEvent): void {
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.submit();
  }

  submit(): void {
    const value = this.text().trim();
    if (!value || this.sending()) return;
    this.send.emit(value);
    this.text.set('');
    queueMicrotask(() => this.grow());
  }

  grow(): void {
    const el = this.box()?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }
}
