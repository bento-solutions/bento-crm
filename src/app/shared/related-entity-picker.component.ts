import { Component, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RelatedEntityService } from '../services/related-entity.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { EntityLink, findKind, isLinked } from './related-entity.model';

/**
 * Optional "what is this about?" picker: choose a kind of record (deal, proposal, customer,
 * prospect, …) and then the record itself. Leaving either empty means no link, which is a valid
 * state: nothing here is mandatory.
 *
 * Two-way bound via the `link` model, so the same control serves the create and the edit flows
 * of both tasks and tickets. Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-related-entity-picker',
  imports: [FormsModule, TranslatePipe],
  host: { class: 'block' },
  template: `
    <div class="grid gap-3">
      <label>
        <span class="field-label">{{ label() || ('nx.atk.rel.label' | translate) }} <span class="font-normal text-faint">{{ 'nx.atk.optional' | translate }}</span></span>
        <select class="field" [ngModel]="selectedKind()" (ngModelChange)="onKindChange($event)">
          <option value="">{{ 'nx.atk.rel.notLinked' | translate }}</option>
          @for (kind of kinds(); track kind.key) {
            <option [value]="kind.key">{{ kindLabel(kind.key) }}</option>
          }
        </select>
      </label>

      @if (selectedKind()) {
        <label>
          <span class="field-label">{{ selectedKindLabel() }}</span>
          <select class="field" [ngModel]="selectedId()" (ngModelChange)="onEntityChange($event)">
            <option value="">{{ 'nx.atk.rel.select' | translate }}</option>
            @for (option of options(); track option.id) {
              <option [value]="option.id">{{ option.label }}</option>
            }
          </select>
          @if (options().length === 0) {
            <span class="mt-1 block text-[12px] text-secondary">{{ 'nx.atk.rel.noRecords' | translate: { kind: selectedKindLabel().toLowerCase() } }}</span>
          }
        </label>
      }
    </div>
  `,
})
export class RelatedEntityPickerComponent {
  private related = inject(RelatedEntityService);
  private i18n = inject(TranslationService);

  /** Two-way bound link. An empty object (or a half-filled one) means "not linked". */
  link = model<EntityLink>({});

  /** Already translated; empty shows "Related to". */
  label = input('');

  /** Restricts the offered kinds; defaults to every kind. */
  kindKeys = input<readonly string[] | undefined>(undefined);

  kinds = computed(() => this.related.kindsFor(this.kindKeys()));

  /**
   * Holds the kind while no record has been picked yet: at that point the link is empty and so
   * carries no kind of its own. Once a record is chosen the link is authoritative, which also
   * keeps the two in step when the parent swaps in a different task's link.
   */
  private pendingKind = signal('');

  selectedKind = computed(() => {
    if (!isLinked(this.link())) return this.pendingKind();
    const kind = this.related.kindOfLink(this.link());
    return kind && this.kinds().some(k => k.key === kind.key) ? kind.key : '';
  });

  selectedKindLabel = computed(() => findKind(this.selectedKind()) ? this.kindLabel(this.selectedKind()) : this.i18n.t('nx.atk.rel.record'));
  selectedId = computed(() => (isLinked(this.link()) ? this.link().relatedEntityId! : ''));
  options = computed(() => this.related.optionsFor(this.selectedKind()));

  onKindChange(key: string): void {
    this.pendingKind.set(key);
    // Switching kind invalidates the chosen record: a type without an id is rejected by the API,
    // so the link is cleared until a record of the new kind is picked.
    this.link.set({});
  }

  onEntityChange(id: string): void {
    const kind = findKind(this.selectedKind());
    this.link.set(kind && id ? { relatedEntityType: kind.type, relatedEntityId: id } : {});
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  kindLabel(key: string): string { return this.i18n.t('nx.e.relKind.' + key); }
}
