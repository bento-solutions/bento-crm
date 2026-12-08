import { Component, OnInit, computed, inject, input, model, signal } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { LedgerPickerComponent } from '../pages/ledger/ledger-picker.component';
import { DimensionKey, Dimensions, DimensionValues } from '../services/domains/dimensions';
import { DimensionOption, DimensionsStore } from '../services/domains/dimensions.store';
import { IconComponent } from '../kit/icon.component';

/**
 * The "Dimensions" group of a form: Mission, Deal, Customer and Vendor, four optional searchable
 * pickers. Picking a mission fills the deal and the customer; picking a deal fills the customer.
 * `compact` folds the group behind a small toggle (one per supplier bill line). Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-dimension-fields',
  imports: [TranslatePipe, LedgerPickerComponent, IconComponent],
  host: { class: 'block min-w-0' },
  template: `
    @if (compact()) {
      <button type="button" class="btn btn-ghost btn-sm" [attr.aria-expanded]="open()" (click)="open.set(!open())">
        <app-icon [name]="open() ? 'expand_less' : 'expand_more'" [size]="16" />{{ 'dimensions.title' | translate }}
        @if (count()) { <span class="chip chip-neutral num">{{ count() }}</span> }
      </button>
    }
    @if (!compact() || open()) {
      <fieldset class="m-0 min-w-0 border-0 p-0" [class.mt-2]="compact()" [disabled]="disabled()">
        @if (!compact()) {
          <legend class="field-label p-0 font-semibold text-black">{{ 'dimensions.title' | translate }}</legend>
          <p class="mb-2 text-[12px] text-secondary">{{ 'dimensions.hint' | translate }}</p>
        }
        <div [class]="compact() ? 'grid gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4' : 'grid gap-3 min-[640px]:grid-cols-2'">
          @for (f of fields; track f.key) {
            <div class="block min-w-0"><span class="field-label">{{ f.label | translate }}</span>
              <app-ledger-picker [items]="options(f.key)" [value]="value()[f.key]" (valueChange)="set(f.key, $event)"
                                 [allowClear]="true" [clearLabel]="'dimensions.none' | translate"
                                 [placeholder]="(f.key === 'vendorId' && vendorPlaceholder() ? vendorPlaceholder() : ('dimensions.none' | translate))"
                                 [emptyLabel]="'dimensions.noMatch' | translate" [ariaLabel]="f.label | translate" [disabled]="disabled()" /></div>
          }
        </div>
      </fieldset>
    }
  `,
})
export class DimensionFieldsComponent implements OnInit {
  private store = inject(DimensionsStore);
  private i18n = inject(TranslationService);

  value = model<Dimensions>({ missionId: null, dealId: null, customerId: null, vendorId: null });
  /** Names the API sent with the values, for an id the loaded lists do not have. */
  names = input<Partial<DimensionValues> | null>(null);
  compact = input(false);
  disabled = input(false);
  /** The empty Vendor choice, e.g. "The bill's supplier". */
  vendorPlaceholder = input('');

  open = signal(false);
  count = computed(() => Object.values(this.value()).filter(v => !!v).length);

  readonly fields: { key: DimensionKey; label: string }[] = [
    { key: 'missionId', label: 'dimensions.mission' },
    { key: 'dealId', label: 'dimensions.deal' },
    { key: 'customerId', label: 'dimensions.customer' },
    { key: 'vendorId', label: 'dimensions.vendor' },
  ];

  private lists = computed<Record<DimensionKey, DimensionOption[]>>(() => ({
    missionId: this.store.missionOptions(),
    dealId: this.store.dealOptions(),
    customerId: this.store.customerOptions(),
    vendorId: this.store.vendorOptions(),
  }));

  ngOnInit(): void {
    this.store.ensure();
    if (this.compact() && this.count()) this.open.set(true);
  }

  /** The list, plus the current value when the list does not have it (a name the API sent). */
  options(key: DimensionKey): DimensionOption[] {
    const list = this.lists()[key];
    const id = this.value()[key];
    if (!id || list.some(o => o.id === id)) return list;
    const n = this.names();
    const name = key === 'missionId' ? n?.missionName : key === 'dealId' ? n?.dealName : key === 'customerId' ? n?.customerName : n?.vendorName;
    return [{ id, label: name || this.i18n.t('dimensions.' + key.replace('Id', '')) }, ...list];
  }

  set(key: DimensionKey, id: string | null): void {
    this.value.set(this.store.apply(this.value(), key, id));
  }
}
