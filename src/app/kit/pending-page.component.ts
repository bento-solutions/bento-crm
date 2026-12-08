import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TabsService } from '../tabs.service';
import { TranslationService } from '../services/translation.service';
import { PageComponent } from './page.component';
import { EmptyComponent } from './pending.component';

/** Stand-in for a screen that is rebuilt in Phase 2: the page frame with its real pill row and an empty state. */
@Component({
  selector: 'app-pending-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageComponent, EmptyComponent],
  template: `<app-page [label]="label()" [figure]="figure()"><app-empty /></app-page>`,
})
export class PendingPageComponent {
  private tabs = inject(TabsService);
  private i18n = inject(TranslationService);
  protected label = computed(() => { this.i18n.currentLang(); const m = this.tabs.activeMain(); return this.i18n.t(m ? m.label : this.tabs.inSettings() ? 'nx.top.settings' : 'nx.pending.label'); });
  protected figure = computed(() => { this.i18n.currentLang(); const p = this.tabs.activePill(); return this.i18n.t(p ? p.label : 'nx.pending.figure'); });
}
