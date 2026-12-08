import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../kit/icon.component';

/**
 * Presentation helpers of the client portal in the new front end (not in bento-crm).
 * portal.util.ts is carried over unchanged and still names the old badge classes; this maps them to kit chips.
 */
export function chipOf(badge: string): string {
  switch (badge) {
    case 'badge-success': return 'chip-pos';
    case 'badge-info': return 'chip-axis';
    case 'badge-danger': return 'chip-neg';
    case 'badge-neutral': return 'chip-neutral';
    default: return 'chip-neutral text-conf-mid';
  }
}

/** Splits a sentence-length title for the hero: the last word is the grey trailing part. */
export function heroParts(title: string): { figure: string; trailing: string } {
  const t = title.trim();
  const i = t.lastIndexOf(' ');
  return i < 0 ? { figure: t, trailing: '' } : { figure: t.slice(0, i), trailing: t.slice(i) };
}

/** Inline message of the portal (the old `alert alert-danger|alert-success`). The host carries the role. */
@Component({
  selector: 'app-portal-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: {
    class: 'flex items-start gap-2 rounded-[14px] px-4 py-3 text-[13px]',
    '[class]': 'tone() === "danger" ? "bg-neg-bg text-neg" : "bg-primary-wash text-black"',
    '[attr.role]': 'tone() === "danger" ? "alert" : "status"',
  },
  template: `
    <app-icon [name]="tone() === 'danger' ? 'error' : 'check_circle'" [size]="18" class="flex-none" />
    <span class="min-w-0 break-words"><ng-content /></span>
  `,
})
export class PortalNoticeComponent {
  tone = input<'danger' | 'success'>('danger');
}
