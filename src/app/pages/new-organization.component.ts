import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthApiService } from '../core/services/auth-api.service';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { errorMessage } from '../shared/error-message.util';
import { PageComponent } from '../kit/page.component';

const INDUSTRIES = ['Technology', 'Finance', 'Consulting', 'Logistics', 'Retail', 'Education', 'Healthcare', 'Other'];
const CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP', 'CAD', 'AUD'];

/**
 * A signed-in person creates another organization with the same account. They become its admin
 * and the app reopens in it; their other organizations stay in the organization menu.
 * Logic and calls are bento-crm's (af1c5ff); only the template is new.
 */
@Component({
  selector: 'app-new-organization',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslatePipe, PageComponent],
  template: `
    <app-page [label]="'nx.id.org.label' | translate" [figure]="'nx.id.org.new' | translate">
      <p class="mb-2 text-[13px] text-secondary">{{ 'nx.id.org.subtitle' | translate }}</p>
      <section class="card max-w-[560px] p-5">
        @if (error()) { <p class="field-error mb-4" role="alert">{{ error() }}</p> }
        <form (ngSubmit)="create()" class="grid gap-4">
          <div><label for="org_name" class="field-label">{{ 'nx.id.org.name' | translate }}</label>
            <input id="org_name" class="field" [(ngModel)]="name" name="name" type="text" required maxlength="200" autocomplete="organization" /></div>
          <div class="grid grid-cols-1 gap-4 min-[640px]:grid-cols-2">
            <div><label for="org_industry" class="field-label">{{ 'nx.onb.industry' | translate }}</label>
              <select id="org_industry" class="field" [(ngModel)]="industry" name="industry">
                @for (i of industries; track i) { <option [value]="i">{{ 'nx.onb.industry.' + i | translate }}</option> }
              </select></div>
            <div><label for="org_currency" class="field-label">{{ 'nx.onb.currency' | translate }}</label>
              <select id="org_currency" class="field" [(ngModel)]="currency" name="currency">
                @for (c of currencies; track c) { <option [value]="c">{{ c }}</option> }
              </select></div>
          </div>
          <div class="flex justify-end">
            <button type="submit" class="btn btn-black" [disabled]="saving()">{{ (saving() ? 'nx.id.org.creating' : 'nx.id.org.create') | translate }}</button>
          </div>
        </form>
      </section>
    </app-page>
  `,
})
export class NewOrganizationComponent {
  private authApi = inject(AuthApiService);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);

  readonly industries = INDUSTRIES;
  readonly currencies = CURRENCIES;
  name = '';
  industry = 'Other';
  currency = CURRENCIES[0];
  saving = signal(false);
  error = signal('');

  create(): void {
    const name = this.name.trim();
    if (!name) {
      this.error.set(this.i18n.t('nx.id.org.nameRequired'));
      return;
    }
    this.error.set('');
    this.saving.set(true);
    this.authApi.createOrganization({
      name,
      industry: this.industry,
      default_currency: this.currency,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    }).subscribe({
      next: (session) => {
        this.state.startSession(session);
        // Everything loaded so far belongs to the previous organization: start over in the new one.
        window.location.href = '/';
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(errorMessage(err, this.i18n.t('nx.id.org.createFailed')));
      },
    });
  }
}
