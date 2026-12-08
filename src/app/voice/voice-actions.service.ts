import { Injectable, inject } from '@angular/core';
import { CrmStateService, Partner } from '../services/crm-state.service';
import { VoiceRegistry } from './voice-registry.service';

/**
 * Actions that work from any page because they only need a carried-over service.
 * Each one makes the same call, with the same payload, as the screen that owns the function.
 */
@Injectable({ providedIn: 'root' })
export class VoiceActions {
  private state = inject(CrmStateService);

  constructor() {
    inject(VoiceRegistry).provide({
      // Same call as the "New partner" form: only the name is filled; the rest is completed on the partner's page.
      'partners.create': (type, name) => {
        this.state.addPartner({ type: type as Partner['type'], name: String(name), email: '', phone: '', city: '', comments: '', status: 'active' } as Omit<Partner, 'id' | 'createdAt' | 'createdBy'>);
      },
    }, true);
  }
}
