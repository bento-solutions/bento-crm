import { Injectable, computed, inject, signal } from '@angular/core';
import { TranslationService } from '../../services/translation.service';

export type ForecastBasis = 'invoiced' | 'all';
const KEY = 'bento_next_forecast_basis';

/**
 * What the cash curve counts as income: invoiced income only (cautious, the default) or invoiced
 * income and estimated deals. Shared, so a switch can sit anywhere near its chart. Kept in this browser.
 */
@Injectable({ providedIn: 'root' })
export class ForecastBasisService {
  private i18n = inject(TranslationService);
  readonly basis = signal<ForecastBasis>(this.read());
  readonly options = computed(() => [
    { value: 'invoiced' as ForecastBasis, label: this.i18n.t('nx.fc.basis.invoiced') },
    { value: 'all' as ForecastBasis, label: this.i18n.t('nx.fc.basis.all') },
  ]);

  private read(): ForecastBasis {
    try { return localStorage.getItem(KEY) === 'all' ? 'all' : 'invoiced'; } catch { return 'invoiced'; }
  }

  set(v: string): void {
    const b: ForecastBasis = v === 'all' ? 'all' : 'invoiced';
    this.basis.set(b);
    try { localStorage.setItem(KEY, b); } catch { /* private mode */ }
  }

  /** Back to the default (tests). */
  reset(): void { this.basis.set('invoiced'); }
}
