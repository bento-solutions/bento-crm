import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RoleId } from '../services/crm-state.service';
import { TranslatePipe } from '../pipes/translate.pipe';

/** Chip showing a user's system role. Ported from bento-crm (same selector and input). */
@Component({
  selector: 'app-role-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<span class="chip" [class]="badgeClass()">{{ 'roles.' + roleId() | translate }}</span>`,
})
export class RoleBadgeComponent {
  roleId = input<RoleId>('viewer');

  badgeClass = computed(() => {
    switch (this.roleId()) {
      case 'admin': return 'chip-neg';
      case 'manager': return 'chip-axis';
      case 'salesperson': return 'chip-white';
      case 'support': return 'chip-pos';
      case 'viewer':
      default: return 'chip-neutral';
    }
  });
}
