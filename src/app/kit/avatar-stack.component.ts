import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AvatarComponent } from './avatar.component';

/** Overlapping avatars with a dark "+N" for the rest (reference top bar). */
@Component({
  selector: 'app-avatar-stack',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarComponent],
  host: { class: 'inline-flex items-center' },
  template: `
    @for (n of shown(); track $index) {
      <app-avatar [name]="n" [size]="size()" class="ring-2 ring-page" [class.-ms-2.5]="$index > 0" />
    }
    @if (rest() > 0) {
      <app-avatar [text]="'+' + rest()" [size]="size()" tone="dark" class="ring-2 ring-page -ms-2.5" />
    }
  `,
})
export class AvatarStackComponent {
  names = input<string[]>([]);
  max = input(3);
  size = input(34);
  shown = computed(() => this.names().slice(0, this.max()));
  rest = computed(() => Math.max(0, this.names().length - this.max()));
}
