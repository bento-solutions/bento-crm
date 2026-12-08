import { Component, OnInit, computed, inject, input } from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { DimensionValues } from '../services/domains/dimensions';
import { DimensionsStore } from '../services/domains/dimensions.store';
import { IconComponent } from '../kit/icon.component';

/**
 * The dimensions of a line as small chips: mission and deal, and with `all` also customer and vendor.
 * Renders nothing when the line has none. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-dimension-chips',
  imports: [IconComponent],
  host: { class: 'inline-flex flex-wrap gap-1 align-middle' },
  template: `
    @for (c of chips(); track c.key) {
      <span class="chip chip-neutral max-w-48 gap-1" [attr.title]="c.title">
        <app-icon [name]="c.icon" [size]="13" class="shrink-0" /><span class="truncate">{{ c.label }}</span>
      </span>
    }
  `,
})
export class DimensionChipsComponent implements OnInit {
  private store = inject(DimensionsStore);
  private i18n = inject(TranslationService);

  value = input<Partial<DimensionValues> | null | undefined>(null);
  all = input(false);

  chips = computed(() => {
    const d = this.value();
    if (!d) return [];
    const out: { key: string; icon: string; label: string; title: string }[] = [];
    const add = (key: string, icon: string, label: string | null, i18nKey: string) => {
      if (label) out.push({ key, icon, label, title: `${this.i18n.t(i18nKey)}: ${label}` });
    };
    add('m', 'work_outline', this.store.missionLabel(d), 'dimensions.mission');
    add('d', 'handshake', this.store.dealLabel(d), 'dimensions.deal');
    if (this.all()) {
      add('c', 'person_outline', this.store.customerLabel(d), 'dimensions.customer');
      add('v', 'storefront', this.store.vendorLabel(d), 'dimensions.vendor');
    }
    return out;
  });

  ngOnInit(): void {
    this.store.ensure();
  }
}
