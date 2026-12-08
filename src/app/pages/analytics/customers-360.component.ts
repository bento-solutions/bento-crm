import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { CrmStateService } from '../../services/crm-state.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { Customer360Component } from './customer-360-card.component';

/** Analytics › Customer 360: pick a customer, see the unified profile. Logic carried over from bento-crm's analytics.component.ts. */
@Component({
  selector: 'app-customers-360',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, EmptyStateComponent, Customer360Component],
  host: { class: 'block' },
  template: `
    <section class="card mb-2 flex flex-col justify-between gap-3 px-5 py-4 min-[640px]:flex-row min-[640px]:items-center">
      <div class="min-w-0">
        <h2 class="card-title">{{ 'nx.msc.c360.title' | translate }}</h2>
        <p class="card-desc mt-1">{{ 'nx.msc.c360.pick' | translate }}</p>
      </div>
      <label class="w-full flex-none min-[640px]:w-64">
        <span class="sr-only">{{ 'nx.e.type.Customer' | translate }}</span>
        <select id="customer-selector" class="field" [value]="selectedCustomerId() || ''" (change)="onCustomerChange($event)">
          @for (p of getCustomers(); track p.id) {
            <option [value]="p.id" [selected]="p.id === selectedCustomerId()">{{ p.name }}</option>
          }
        </select>
      </label>
    </section>

    @if (selectedCustomer360(); as view) {
      <app-customer-360 [view]="view" />
    } @else {
      <section class="card px-5 py-4">
        <app-empty-state icon="contact_page" [title]="'nx.msc.c360.none.title' | translate" [text]="'nx.msc.c360.none.text' | translate" />
      </section>
    }
  `,
})
export class Customers360Component {
  state = inject(CrmStateService);

  // ── Customer 360 state ─────────────────────────────────────
  selectedCustomerId = signal<string | null>(null);

  selectedCustomer360 = computed(() => {
    const id = this.selectedCustomerId();
    return id ? this.state.getCustomer360(id) : null;
  });

  constructor() {
    // Auto-select first customer for immediate richness
    const first = this.state.partners().find(p => p.type === 'Customer');
    if (first) this.selectedCustomerId.set(first.id);
    // New front end: the same choice once the partners arrive, when this tab is the first page opened.
    effect(() => {
      const list = this.getCustomers();
      if (list.length && !list.some(p => p.id === this.selectedCustomerId())) this.selectedCustomerId.set(list[0].id);
    });
  }

  // ── Helpers ────────────────────────────────────────────────
  getCustomers() {
    return this.state.partners().filter(p => p.type === 'Customer');
  }

  onCustomerChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.selectedCustomerId.set(val || null);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'analytics.customer360.select': name => {
      const wanted = normalize(String(name ?? ''));
      const list = this.getCustomers();
      const hit = list.find(p => normalize(p.name) === wanted) ?? list.find(p => normalize(p.name).includes(wanted));
      if (!wanted || !hit) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      this.selectedCustomerId.set(hit.id);
    },
  }));
}
