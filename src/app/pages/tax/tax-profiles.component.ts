import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ContactOption, DriveApi } from '../../services/domains/drive.service';
import { TaxApi, TaxProfile, VAT_REGIMES, VatRegime } from '../../services/domains/tax.service';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

interface ProfileForm {
  id?: string;
  /** null for the company's own profile. */
  partnerId: string | null;
  forCompany: boolean;
  vatRegime: VatRegime;
  corporateTax: boolean;
  fiscalYearEndMonth: number;
  hasEmployees: boolean;
  active: boolean;
}

/**
 * Tax calendar → Profiles: which declarations the company and each client file (TVA regime,
 * IS, financial year end, employees), from which the deadlines are generated.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-tax-profiles',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, EmptyStateComponent],
  template: `
    <!-- The company itself -->
    <section class="card px-5 py-4">
      <h2 class="card-title">{{ 'tax.ourCompany' | translate }}</h2>
      @if (!loaded()) {
        <p class="mt-2 text-[13px] text-secondary" role="status">{{ 'bank.loading' | translate }}</p>
      } @else if (companyProfile(); as p) {
        <div class="mt-3 flex flex-wrap items-start gap-4">
          <dl class="m-0 grid w-full min-w-0 grid-cols-2 gap-x-6 gap-y-2 text-[13px] min-[640px]:w-auto min-[640px]:flex-1 min-[640px]:grid-cols-4">
            <div><dt class="text-[12px] text-secondary">{{ 'tax.profile.vat' | translate }}</dt><dd class="m-0 font-medium">{{ ('tax.vat.' + p.vatRegime) | translate }}</dd></div>
            <div><dt class="text-[12px] text-secondary">{{ 'tax.profile.is' | translate }}</dt><dd class="m-0 font-medium">{{ (p.corporateTax ? 'tax.yes' : 'tax.no') | translate }}</dd></div>
            <div><dt class="text-[12px] text-secondary">{{ 'tax.profile.fyEnd' | translate }}</dt><dd class="m-0 font-medium">{{ monthName(p.fiscalYearEndMonth) }}</dd></div>
            <div><dt class="text-[12px] text-secondary">{{ 'tax.profile.employees' | translate }}</dt><dd class="m-0 font-medium">{{ (p.hasEmployees ? 'tax.yes' : 'tax.no') | translate }}</dd></div>
          </dl>
          <div class="flex items-center gap-1.5">
            @if (!p.active) { <span class="chip chip-neutral">{{ 'tax.profile.paused' | translate }}</span> }
            @if (canWrite()) {
              <button type="button" class="btn btn-white btn-sm" (click)="openForm(p)">{{ 'bank.edit' | translate }}</button>
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="remove(p)">{{ 'bank.delete' | translate }}</button>
            }
          </div>
        </div>
      } @else {
        <app-empty-state icon="business" [title]="'tax.profile.noCompanyTitle' | translate" [text]="'tax.profile.noCompanyText' | translate">
          @if (canWrite()) {
            <button type="button" class="btn btn-black btn-sm" (click)="openForm(null, true)"><app-icon name="add" [size]="16" />{{ 'tax.profile.createCompany' | translate }}</button>
          }
        </app-empty-state>
      }
    </section>

    <!-- Clients -->
    <section class="card px-3 py-4">
      <div class="flex flex-wrap items-center gap-2 px-2 pb-1">
        <h2 class="card-title me-auto">{{ 'tax.profile.clients' | translate }}</h2>
        @if (canWrite()) {
          <button type="button" class="btn btn-black btn-sm" (click)="openForm(null, false)"><app-icon name="add" [size]="16" />{{ 'tax.profile.addClient' | translate }}</button>
        }
      </div>
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'tax.profile.client' | translate }}</th>
            <th class="hidden min-[640px]:table-cell">{{ 'tax.profile.vat' | translate }}</th>
            <th class="hidden min-[640px]:table-cell">{{ 'tax.profile.is' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'tax.profile.fyEnd' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'tax.profile.employees' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (p of clientProfiles(); track p.id) {
              <tr>
                <td class="max-w-48">
                  <div class="truncate font-medium">{{ p.partnerName || '—' }}
                    @if (!p.active) { <span class="chip chip-neutral ms-1">{{ 'tax.profile.paused' | translate }}</span> }</div>
                  <div class="text-[12px] text-secondary min-[768px]:hidden"><span class="min-[640px]:hidden">{{ ('tax.vat.' + p.vatRegime) | translate }} · </span>{{ summary(p) }}</div>
                </td>
                <td class="hidden whitespace-nowrap min-[640px]:table-cell">{{ ('tax.vat.' + p.vatRegime) | translate }}</td>
                <td class="hidden min-[640px]:table-cell">{{ (p.corporateTax ? 'tax.yes' : 'tax.no') | translate }}</td>
                <td class="hidden whitespace-nowrap min-[768px]:table-cell">{{ monthName(p.fiscalYearEndMonth) }}</td>
                <td class="hidden min-[768px]:table-cell">{{ (p.hasEmployees ? 'tax.yes' : 'tax.no') | translate }}</td>
                <td class="whitespace-nowrap text-end">
                  @if (canWrite()) {
                    <span class="inline-flex gap-1">
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="openForm(p)" [attr.aria-label]="'bank.edit' | translate" [title]="'bank.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" [disabled]="busy()" (click)="remove(p)" [attr.aria-label]="'bank.delete' | translate" [title]="'bank.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                    </span>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6">
                <app-empty-state icon="groups" [title]="'tax.profile.noClientsTitle' | translate" [text]="'tax.profile.noClientsText' | translate" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'tax.profile.editTitle' : 'tax.profile.newTitle') | translate" [width]="560" [closeLabel]="'bank.cancel' | translate"
        [subtitle]="f.forCompany ? ('tax.ourCompany' | translate) : f.id ? clientName(f.partnerId) : ''" (closed)="form.set(null)">
        <fieldset class="card m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-4 min-[640px]:grid-cols-2" [disabled]="busy()">
          @if (!f.forCompany && !f.id) {
            <label class="block min-[640px]:col-span-2"><span class="field-label">{{ 'tax.profile.client' | translate }}</span>
              <select class="field" [(ngModel)]="f.partnerId">
                <option [ngValue]="null">{{ 'tax.profile.pickClient' | translate }}</option>
                @for (c of availableClients(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
              </select>
              @if (!availableClients().length) { <span class="mt-1 block text-[12px] text-secondary">{{ 'tax.profile.noMoreClients' | translate }}</span> }
            </label>
          }
          <label class="block"><span class="field-label">{{ 'tax.profile.vat' | translate }}</span>
            <select class="field" [(ngModel)]="f.vatRegime">
              @for (v of regimes; track v) { <option [ngValue]="v">{{ ('tax.vat.' + v) | translate }}</option> }
            </select></label>
          <label class="block"><span class="field-label">{{ 'tax.profile.fyEnd' | translate }}</span>
            <select class="field" [(ngModel)]="f.fiscalYearEndMonth">
              @for (m of months; track m) { <option [ngValue]="m">{{ monthName(m) }}</option> }
            </select></label>
          <label class="tile-white flex cursor-pointer items-center gap-2.5 px-3 py-2.5 min-[640px]:col-span-2">
            <input type="checkbox" class="size-4 accent-black" [(ngModel)]="f.corporateTax" />
            <span class="text-[13px]">{{ 'tax.profile.isLong' | translate }}</span>
          </label>
          <label class="tile-white flex cursor-pointer items-center gap-2.5 px-3 py-2.5 min-[640px]:col-span-2">
            <input type="checkbox" class="size-4 accent-black" [(ngModel)]="f.hasEmployees" />
            <span class="text-[13px]">{{ 'tax.profile.employeesLong' | translate }}</span>
          </label>
          <label class="tile-white flex cursor-pointer items-center gap-2.5 px-3 py-2.5 min-[640px]:col-span-2">
            <input type="checkbox" class="size-4 accent-black" [(ngModel)]="f.active" />
            <span class="text-[13px]">{{ 'tax.profile.activeLong' | translate }}</span>
          </label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || (!f.forCompany && !f.partnerId)" (click)="save(f)">{{ 'bank.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class TaxProfilesComponent implements OnInit {
  private api = inject(TaxApi);
  private drive = inject(DriveApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly regimes = VAT_REGIMES;
  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  profiles = signal<TaxProfile[]>([]);
  clients = signal<ContactOption[]>([]);
  loaded = signal(false);
  busy = signal(false);
  form = signal<ProfileForm | null>(null);

  companyProfile = computed(() => this.profiles().find(p => !p.partnerId) ?? null);
  clientProfiles = computed(() => this.profiles().filter(p => !!p.partnerId)
    .sort((a, b) => (a.partnerName ?? '').localeCompare(b.partnerName ?? '')));
  /** Clients that have no profile yet. */
  availableClients = computed(() => {
    const taken = new Set(this.profiles().map(p => p.partnerId).filter(Boolean));
    return this.clients().filter(c => !taken.has(c.id));
  });

  canWrite(): boolean { return this.state.hasAuthority('INVOICES_WRITE') || this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.load();
    this.drive.contacts('CUSTOMER').subscribe({
      next: c => { this.clients.set(c); this.clientsLoaded = true; },
      error: () => { this.clientsLoaded = true; /* the picker stays empty */ },
    });
  }

  load(): void {
    this.api.profiles().subscribe({
      next: p => { this.profiles.set(p ?? []); this.loaded.set(true); },
      error: e => { this.loaded.set(true); this.fail(e); },
    });
  }

  openForm(p: TaxProfile | null, forCompany = false): void {
    this.form.set(p ? {
      id: p.id, partnerId: p.partnerId ?? null, forCompany: !p.partnerId, vatRegime: p.vatRegime,
      corporateTax: p.corporateTax, fiscalYearEndMonth: p.fiscalYearEndMonth, hasEmployees: p.hasEmployees, active: p.active,
    } : {
      partnerId: null, forCompany, vatRegime: 'MONTHLY', corporateTax: true, fiscalYearEndMonth: 12,
      hasEmployees: forCompany, active: true,
    });
  }

  save(f: ProfileForm): void {
    this.busy.set(true);
    this.api.saveProfile({
      partnerId: f.id || f.forCompany ? undefined : f.partnerId,
      vatRegime: f.vatRegime, corporateTax: f.corporateTax, fiscalYearEndMonth: Number(f.fiscalYearEndMonth),
      hasEmployees: f.hasEmployees, active: f.active,
    }, f.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('tax.profile.saved'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(p: TaxProfile): Promise<void> {
    const name = p.partnerId ? (p.partnerName || '—') : this.i18n.t('tax.ourCompany');
    if (!(await this.confirm.ask({
      title: this.i18n.t('tax.profile.confirmDelete', { name }),
      message: this.i18n.t('tax.profile.confirmDeleteText'),
      danger: true,
    }))) return;
    this.busy.set(true);
    this.api.deleteProfile(p.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('tax.profile.deleted'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  // Display
  monthName(m: number): string {
    const name = new Intl.DateTimeFormat(this.i18n.currentLang(), { month: 'long' }).format(new Date(2026, m - 1, 1));
    return name.charAt(0).toLocaleUpperCase() + name.slice(1);
  }

  summary(p: TaxProfile): string {
    const parts = [this.i18n.t(p.corporateTax ? 'tax.profile.isShort' : 'tax.profile.noIsShort')];
    parts.push(this.i18n.t('tax.profile.fyEndShort', { month: this.monthName(p.fiscalYearEndMonth) }));
    if (p.hasEmployees) parts.push(this.i18n.t('tax.profile.employeesShort'));
    return parts.join(' · ');
  }

  clientName(id: string | null): string {
    return this.profiles().find(p => p.partnerId === id)?.partnerName ?? this.clients().find(c => c.id === id)?.name ?? '—';
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private clientsLoaded = false;

  private async ready(clients = false): Promise<void> {
    for (let waited = 0; (!this.loaded() || (clients && !this.clientsLoaded)) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private needWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  private named<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }

  // Voice commands of this tab (voice/commands/assets.commands.ts) act through these. They open the form; the user saves.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Add a tax profile for Atlas Motors": the new-client form with the client picked; without a name, the empty form. */
    'tax.profile.add': async name => {
      this.needWrite();
      if (!name) { this.openForm(null, false); return; }
      await this.ready(true);
      const client = this.named(this.availableClients(), c => c.name, name);
      this.openForm(null, false);
      this.form.update(f => (f ? { ...f, partnerId: client.id } : f));
    },
    /** The company's own profile: its edit form, or the create form when there is none yet. */
    'tax.profile.company': async () => {
      this.needWrite();
      await this.ready();
      const p = this.companyProfile();
      if (p) this.openForm(p); else this.openForm(null, true);
    },
    'tax.profile.edit': async name => {
      this.needWrite();
      await this.ready();
      this.openForm(this.named(this.clientProfiles(), p => p.partnerName ?? '', name));
    },
    'tax.profile.delete': async name => {
      this.needWrite();
      await this.ready();
      await this.remove(this.named(this.clientProfiles(), p => p.partnerName ?? '', name));
    },
  }));
}
