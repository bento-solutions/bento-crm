import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Frame of the /settings pages. bento-crm drew a tab strip here; in this front end that strip is the pill row every page shows (tabs.ts). */
@Component({
  selector: 'app-settings-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class SettingsShellComponent {}
