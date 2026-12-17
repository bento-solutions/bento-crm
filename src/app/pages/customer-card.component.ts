import { Component, DestroyRef, inject, signal, computed, effect, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../services/api.service';
import { LedgerPartnerGroupsComponent } from './ledger/ledger-partner-groups.component';
import { ClientChecklistsComponent } from './checklists/client-checklists.component';
import { ClientPortalAccessComponent } from './checklists/client-portal-access.component';
import { OpenAdvancesComponent } from './advances/open-advances.component';
import { PartnerStatementComponent } from './partner-balances/partner-statement.component';
import { LedgerGroupsStore } from '../services/domains/ledger-groups.store';
import type { PartnerSide } from '../services/domains/statements.service';
import { CrmStateService, CustomerCard, VatStatus } from '../services/crm-state.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { TranslationService } from '../services/translation.service';

const MOROCCAN_CITIES = [
  'Casablanca', 'Rabat', 'Marrakech', 'Tangier', 'Fès', 'Agadir',
  'Meknès', 'Oujda', 'Kenitra', 'Tétouan', 'Safi', 'El Jadida',
  'Béni Mellal', 'Nador', 'Taza', 'Settat', 'Mohammedia', 'Laâyoune',
  'Khouribga', 'Témara', 'Salé', 'Berkane', 'Chefchaouen', 'Essaouira',
];

const JOB_TITLES = [
  'Purchasing Manager', 'DAF', 'IT Manager', 'Logistics', 'CEO',
  'Operations Manager', 'Sales Manager', 'Administrative Assistant',
];

/** The customer record: legal and fiscal identity, hierarchy, addresses, contacts. Converts a prospect on Convert; Save draft keeps a prospect's partial details. Logic carried over from bento-crm. */
@Component({
  selector: 'app-customer-card',
  imports: [FormsModule, TranslatePipe, PageComponent, IconComponent, LedgerPartnerGroupsComponent, ClientChecklistsComponent, ClientPortalAccessComponent, OpenAdvancesComponent, PartnerStatementComponent],
  template: `
    <app-page [label]="(isCustomer() ? 'nx.cc.title' : 'nx.cc.convertTitle') | translate" [figure]="form().accountId || '—'" [trailing]="form().name ? ' ' + form().name : ''">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="text-[13px] text-secondary">{{ (isCustomer() ? 'nx.cc.sub' : 'nx.cc.convertSub') | translate }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-white btn-sm" (click)="goBack()">{{ 'nx.common.cancel' | translate }}</button>
          @if (!isCustomer()) {
            <button type="button" class="btn btn-white btn-sm" data-testid="save-draft" (click)="saveDraft()" [disabled]="!form().name.trim()">{{ 'nx.cc.saveDraft' | translate }}</button>
          }
          <button type="button" class="btn btn-black btn-sm" data-testid="save-card" (click)="saveCard()">{{ (isCustomer() ? 'nx.cc.update' : 'nx.cc.convert') | translate }}</button>
        </div>
      </div>
      @if (showErrors() && missing().length) {
        <p class="field-error mb-2 text-right" role="alert" data-testid="missing">{{ (isCustomer() ? 'nx.cc.missingSave' : 'nx.cc.missingConvert') | translate: { fields: missingLabels() } }}</p>
      }

      <div class="grid gap-2">
        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.cc.s1' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[768px]:grid-cols-2 min-[1024px]:grid-cols-4">
            <label><span class="field-label">{{ 'nx.cc.accountId' | translate }}</span><input class="field num" [value]="form().accountId" disabled /></label>
            <label><span class="field-label">{{ 'nx.cc.recordType' | translate }}</span>
              <select class="field" name="recordType" [(ngModel)]="form().recordType">@for (o of ['Organization', 'Individual']; track o) { <option [value]="o">{{ 'nx.e.rec.' + o | translate }}</option> }</select></label>
            <label class="min-[1024px]:col-span-2"><span class="field-label">{{ 'nx.cc.name' | translate }} *</span><input class="field" name="name" [class.field-invalid]="invalid('name')" [(ngModel)]="form().name" required [placeholder]="'nx.cc.name.ph' | translate" /></label>
            <label class="min-[1024px]:col-span-2"><span class="field-label">{{ 'nx.cc.searchName' | translate }}</span><input class="field" name="searchName" [(ngModel)]="form().searchName" [placeholder]="'nx.cc.searchName.ph' | translate" /></label>
            <label class="min-[1024px]:col-span-2"><span class="field-label">{{ 'nx.cc.erp' | translate }}</span><input class="field" name="erpAccount" [(ngModel)]="form().erpAccount" [placeholder]="'nx.cc.erp.ph' | translate" /></label>
          </div>
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.cc.s2' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[768px]:grid-cols-2 min-[1024px]:grid-cols-4">
            <label><span class="field-label">ICE *</span><input class="field num" name="ice" [class.field-invalid]="invalid('ice')" [(ngModel)]="form().ice" maxlength="15" inputmode="numeric" [placeholder]="'nx.cc.ice.ph' | translate" (input)="onIceInput($event)" />
              @if (iceError(); as err) { <span class="field-error" role="alert">{{ err | translate }}</span> }</label>
            <label><span class="field-label">{{ 'nx.cc.if' | translate }} *</span><input class="field" name="ifField" [class.field-invalid]="invalid('if')" [(ngModel)]="form().ifField" placeholder="IF" /></label>
            <label><span class="field-label">{{ 'nx.cc.rc' | translate }} *</span><input class="field" name="rc" [class.field-invalid]="invalid('rc')" [(ngModel)]="form().rc" [placeholder]="'nx.cc.rc.ph' | translate" /></label>
            <label><span class="field-label">{{ 'nx.cc.rcCity' | translate }}</span>
              <select class="field" name="rcCity" [(ngModel)]="form().rcCity"><option value="">{{ 'nx.cc.selectCity' | translate }}</option>@for (city of cities; track city) { <option [value]="city">{{ city }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.cc.tp' | translate }}</span><input class="field" name="tp" [(ngModel)]="form().tp" [placeholder]="'nx.cc.tp.ph' | translate" /></label>
            <fieldset class="m-0 border-0 p-0 min-[1024px]:col-span-3"><legend class="field-label p-0">{{ 'nx.cc.vat' | translate }}</legend>
              <div class="flex flex-wrap gap-1.5">
                @for (option of vatOptions; track option) {
                  <label class="chip chip-white h-9 cursor-pointer gap-2 px-3"><input type="checkbox" class="accent-black" [checked]="form().vatStatus.includes(option)" (change)="toggleVat(option)" />{{ en('vat', option) | translate }}</label>
                }
              </div></fieldset>
          </div>
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.cc.s3' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[768px]:grid-cols-2">
            <label><span class="field-label">{{ 'nx.cc.orgType' | translate }}</span>
              <select class="field" name="orgType" [(ngModel)]="form().orgType">@for (o of ['Headquarter', 'Subsidiary', 'Branch']; track o) { <option [value]="o">{{ 'nx.e.org.' + o | translate }}</option> }</select></label>
            <label><span class="field-label">{{ 'nx.cc.parent' | translate }}</span>
              <select class="field" name="parentAccountId" [(ngModel)]="form().parentAccountId"><option [ngValue]="null">{{ 'nx.cc.parent.none' | translate }}</option>
                @for (card of existingCards(); track card.id) { @if (card.id !== form().id) { <option [ngValue]="card.id">{{ card.name }} ({{ card.accountId }})</option> } }</select></label>
          </div>
        </section>

        @if (groupsStore.enabled()) {
          <section class="card px-5 py-4">
            <app-ledger-partner-groups side="BOTH" [(expenseAccountId)]="groups().expenseAccountId" [(customerGroupId)]="groups().customerGroupId" [(supplierGroupId)]="groups().supplierGroupId" [(businessGroupId)]="groups().businessGroupId" />
          </section>
        }

        <section class="card px-5 py-4">
          <div class="flex items-center justify-between gap-2"><h2 class="card-title">{{ 'nx.cc.s4' | translate }}</h2>
            <button type="button" class="btn btn-white btn-sm" (click)="addAddress()"><app-icon name="add" [size]="16" /> {{ 'nx.cc.addAddress' | translate }}</button></div>
          <div class="hscroll mt-2">
            <table class="ptable">
              <thead><tr><th>{{ 'nx.col.type' | translate }}</th><th>{{ 'nx.cc.street' | translate }}</th><th>{{ 'nx.cc.zone' | translate }}</th><th>{{ 'nx.cc.postal' | translate }}</th><th>{{ 'nx.cc.city' | translate }}</th><th class="text-center">{{ 'nx.cc.primary' | translate }}</th><th class="w-10"><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th></tr></thead>
              <tbody>
                @for (addr of form().addresses; track addr.id; let i = $index) {
                  <tr>
                    <td><select class="field min-w-44 bg-white" [name]="'addrType' + i" [(ngModel)]="addr.addressType" [attr.aria-label]="'nx.col.type' | translate">@for (o of addressTypes; track o) { <option [value]="o">{{ en('addr', o) | translate }}</option> }</select></td>
                    <td><input class="field min-w-52 bg-white" [name]="'addrStreet' + i" [(ngModel)]="addr.streetAddress" [placeholder]="'nx.cc.street.ph' | translate" [attr.aria-label]="'nx.cc.street' | translate" /></td>
                    <td><input class="field min-w-36 bg-white" [name]="'addrZone' + i" [(ngModel)]="addr.industrialZone" [placeholder]="'nx.cc.zone.ph' | translate" [attr.aria-label]="'nx.cc.zone' | translate" /></td>
                    <td><input class="field num min-w-24 bg-white" [name]="'addrPostal' + i" [(ngModel)]="addr.postalCode" maxlength="5" placeholder="20000" [attr.aria-label]="'nx.cc.postal' | translate" /></td>
                    <td><select class="field min-w-36 bg-white" [name]="'addrCity' + i" [(ngModel)]="addr.city" [attr.aria-label]="'nx.cc.city' | translate">@for (city of cities; track city) { <option [value]="city">{{ city }}</option> }</select></td>
                    <td class="text-center"><input type="radio" class="accent-black" name="primaryAddr" [checked]="addr.isPrimary" (change)="setPrimaryAddress(i)" [attr.aria-label]="'nx.cc.primary' | translate" /></td>
                    <td><button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="removeAddress(i)" [attr.aria-label]="'nx.cc.removeAddress' | translate" [title]="'nx.cc.removeAddress' | translate"><app-icon name="remove_circle" [size]="16" /></button></td>
                  </tr>
                } @empty { <tr><td colspan="7" class="py-5 text-center text-[12px] text-secondary">{{ 'nx.cc.noAddress' | translate }}</td></tr> }
              </tbody>
            </table>
          </div>
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'nx.cc.s5' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[768px]:grid-cols-3">
            <label><span class="field-label">{{ 'nx.cc.mainPhone' | translate }}</span><input class="field num" name="mainPhone" [(ngModel)]="form().mainPhone" placeholder="+212 5XX XX XX XX" (input)="onPhoneInput($event)" dir="ltr" />
              <span class="mt-1 block text-[11px] text-secondary">{{ 'nx.cc.phoneHint' | translate }}</span></label>
            <label><span class="field-label">{{ 'nx.cc.email' | translate }}</span><input class="field" type="email" name="corporateEmail" [(ngModel)]="form().corporateEmail" placeholder="contact@client.ma" /></label>
            <label><span class="field-label">{{ 'nx.cc.website' | translate }}</span><input class="field" type="url" name="websiteUrl" [(ngModel)]="form().websiteUrl" placeholder="https://www.client.ma" /></label>
          </div>
        </section>

        <section class="card px-5 py-4">
          <div class="flex items-center justify-between gap-2"><h2 class="card-title">{{ 'nx.cc.s6' | translate }}</h2>
            <button type="button" class="btn btn-white btn-sm" (click)="addPersonnel()"><app-icon name="person_add" [size]="16" /> {{ 'nx.cc.addPerson' | translate }}</button></div>
          <div class="hscroll mt-2">
            <table class="ptable">
              <thead><tr><th>{{ 'nx.cc.fullName' | translate }}</th><th>{{ 'nx.cc.jobTitle' | translate }}</th><th>{{ 'nx.cc.mobile' | translate }}</th><th>{{ 'nx.cc.directEmail' | translate }}</th><th class="text-center">{{ 'nx.cc.primary' | translate }}</th><th class="w-10"><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th></tr></thead>
              <tbody>
                @for (person of form().personnel; track person.id; let i = $index) {
                  <tr>
                    <td><input class="field min-w-48 bg-white" [name]="'personName' + i" [(ngModel)]="person.fullName" [placeholder]="'nx.cc.fullName.ph' | translate" [attr.aria-label]="'nx.cc.fullName' | translate" /></td>
                    <td><select class="field min-w-48 bg-white" [name]="'personTitle' + i" [(ngModel)]="person.jobTitle" [attr.aria-label]="'nx.cc.jobTitle' | translate">@for (title of jobTitles; track title) { <option [value]="title">{{ en('job', title) | translate }}</option> }</select></td>
                    <td><input class="field num min-w-44 bg-white" [name]="'personMobile' + i" [(ngModel)]="person.directMobile" placeholder="+212 6XX XX XX XX" dir="ltr" [attr.aria-label]="'nx.cc.mobile' | translate" /></td>
                    <td><input class="field min-w-48 bg-white" type="email" [name]="'personEmail' + i" [(ngModel)]="person.directEmail" placeholder="name@client.ma" [attr.aria-label]="'nx.cc.directEmail' | translate" /></td>
                    <td class="text-center"><input type="radio" class="accent-black" name="primaryPerson" [checked]="person.isPrimary" (change)="setPrimaryPerson(i)" [attr.aria-label]="'nx.cc.primary' | translate" /></td>
                    <td><button type="button" class="btn btn-surface btn-icon btn-sm w-8" (click)="removePersonnel(i)" [attr.aria-label]="'nx.cc.removePerson' | translate" [title]="'nx.cc.removePerson' | translate"><app-icon name="remove_circle" [size]="16" /></button></td>
                  </tr>
                } @empty { <tr><td colspan="6" class="py-5 text-center text-[12px] text-secondary">{{ 'nx.cc.noPerson' | translate }}</td></tr> }
              </tbody>
            </table>
          </div>
        </section>

        <!-- General ledger: advance invoices and advance payments not used yet. -->
        @if (clientId() && isExisting()) {
          <app-open-advances [partnerId]="clientId()" />
        }

        <!-- General ledger: the partner's statement (customer or supplier, from the partner type). -->
        @if (statementSide(); as side) {
          @if (clientId() && isExisting() && state.hasAuthority('LEDGER_READ')) {
            <section class="card px-5 py-4">
              <app-partner-statement [partnerId]="clientId()" [type]="side" [heading]="true" />
            </section>
          }
        }

        <!-- Practice: documents asked from this client, and who can sign in to the client portal. -->
        @if (clientId() && (isExisting() || isCustomer()) && state.hasAuthority('PARTNERS_READ')) {
          <app-client-checklists [partnerId]="clientId()" />
          <app-client-portal-access [partnerId]="clientId()" />
        }
      </div>
    </app-page>
  `,
})
export class CustomerCardComponent implements OnInit {
  state = inject(CrmStateService);
  route = inject(ActivatedRoute);
  router = inject(Router);
  private api = inject(ApiService);

  cities = MOROCCAN_CITIES;
  jobTitles = JOB_TITLES;
  vatOptions: VatStatus[] = ['Standard', 'No VAT', 'Export Trade'];

  partnerId = '';
  /** The client shown, as a signal for the checklist and portal-access sections. */
  clientId = signal('');
  isExisting = signal(false);

  form = signal<CustomerCard>(this.emptyCard());

  iceError = signal<string | null>(null);

  partner = computed(() => this.state.partners().find(p => p.id === this.partnerId));
  /** Fetched by id: after a reload the shared partner list only holds leads. */
  private fetchedType = signal<string | null>(null);
  isCustomer = computed(() => (this.fetchedType() ?? this.partner()?.type ?? '').toString().toUpperCase() === 'CUSTOMER');

  /** The statement's side: a customer's receivable, or a supplier's payable; none for leads and prospects. */
  statementSide = computed<PartnerSide | null>(() => {
    const t = (this.fetchedType() ?? this.partner()?.type ?? '').toString().toUpperCase();
    return t === 'CUSTOMER' ? 'CUSTOMER' : t === 'VENDOR' || t === 'SUPPLIER' ? 'SUPPLIER' : null;
  });

  existingCards = computed(() => this.state.customerCards());

  groupsStore = inject(LedgerGroupsStore);
  /** The partner's posting groups, edited in place by the accounting section. */
  groups = signal<{ customerGroupId: string | null; supplierGroupId: string | null; businessGroupId: string | null; expenseAccountId: string | null }>(
    { customerGroupId: null, supplierGroupId: null, businessGroupId: null, expenseAccountId: null });
  private loadedGroups = JSON.stringify(this.groups());

  constructor() {
    // Applies the card once it arrives from the backend, covering the case where
    // loadCustomerCard() (fired from ngOnInit) resolves after the form has already
    // been initialized with defaults.
    effect(() => {
      const existing = this.state.customerCards().find(c => c.partnerId === this.partnerId);
      if (existing && !this.isExisting()) {
        this.form.set({ ...existing, addresses: [...existing.addresses], personnel: [...existing.personnel] });
        this.isExisting.set(true);
      }
    });
  }

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      this.partnerId = params.get('id') || '';
      this.clientId.set(this.partnerId);
      this.fetchedType.set(null);
      if (this.partnerId) {
        this.api.getPartner(this.partnerId).subscribe({
          next: p => {
            this.fetchedType.set(String(p?.type ?? ''));
            const raw = (p ?? {}) as unknown as Record<string, string | null | undefined>;
            const g = {
              customerGroupId: raw['customerGroupId'] ?? raw['customer_group_id'] ?? null,
              supplierGroupId: raw['supplierGroupId'] ?? raw['supplier_group_id'] ?? null,
              businessGroupId: raw['businessGroupId'] ?? raw['business_group_id'] ?? null,
              expenseAccountId: raw['expenseAccountId'] ?? null,
            };
            this.groups.set(g);
            this.loadedGroups = JSON.stringify(g);
          },
          error: () => this.fetchedType.set(null),
        });
      }
      this.state.loadCustomerCard(this.partnerId);
      const existing = this.state.getCustomerCard(this.partnerId);
      if (existing) {
        this.form.set({ ...existing, addresses: [...existing.addresses], personnel: [...existing.personnel] });
        this.isExisting.set(true);
      } else {
        const p = this.partner();
        const accountId = this.state.generateAccountId();
        this.form.set({
          id: 'cc-' + this.partnerId,
          partnerId: this.partnerId,
          accountId,
          recordType: 'Organization',
          name: p?.name || '',
          searchName: '',
          erpAccount: '',
          ice: '',
          ifField: '',
          rc: '',
          rcCity: '',
          tp: '',
          vatStatus: ['Standard'],
          orgType: 'Headquarter',
          parentAccountId: null,
          addresses: [],
          mainPhone: p?.phone || '',
          corporateEmail: p?.email || '',
          websiteUrl: '',
          personnel: [],
          createdBy: '',
          createdAt: '',
        });
      }
    });
  }

  emptyCard(): CustomerCard {
    return {
      id: '',
      partnerId: '',
      accountId: '',
      recordType: 'Organization',
      name: '',
      searchName: '',
      erpAccount: '',
      ice: '',
      ifField: '',
      rc: '',
      rcCity: '',
      tp: '',
      vatStatus: ['Standard'],
      orgType: 'Headquarter',
      parentAccountId: null,
      addresses: [],
      mainPhone: '',
      corporateEmail: '',
      websiteUrl: '',
      personnel: [],
      createdBy: '',
      createdAt: '',
    };
  }

  onIceInput(event: Event) {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 15) val = val.slice(0, 15);
    input.value = val;
    this.form().ice = val;
    if (val.length > 0 && val.length !== 15) {
      this.iceError.set('nx.cc.iceError');
    } else {
      this.iceError.set(null);
    }
  }

  onPhoneInput(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.value && !input.value.startsWith('+212')) {
      input.value = '+212 ' + input.value.replace(/^\+212\s*/, '');
    }
  }

  toggleVat(option: VatStatus) {
    const current = this.form().vatStatus;
    if (current.includes(option)) {
      this.form().vatStatus = current.filter(v => v !== option);
    } else {
      this.form().vatStatus = [...current, option];
    }
  }

  addAddress() {
    this.form().addresses = [
      ...this.form().addresses,
      {
        id: 'addr-' + Date.now(),
        addressType: 'Siège Social / Fiscal',
        streetAddress: '',
        industrialZone: '',
        postalCode: '',
        city: 'Casablanca',
        isPrimary: this.form().addresses.length === 0,
      },
    ];
  }

  removeAddress(index: number) {
    this.form().addresses = this.form().addresses.filter((_, i) => i !== index);
    if (this.form().addresses.length > 0 && !this.form().addresses.some(a => a.isPrimary)) {
      this.form().addresses[0].isPrimary = true;
    }
  }

  setPrimaryAddress(index: number) {
    this.form().addresses = this.form().addresses.map((a, i) => ({ ...a, isPrimary: i === index }));
  }

  addPersonnel() {
    this.form().personnel = [
      ...this.form().personnel,
      {
        id: 'per-' + Date.now(),
        fullName: '',
        jobTitle: 'Purchasing Manager',
        directMobile: '',
        directEmail: '',
        isPrimary: this.form().personnel.length === 0,
      },
    ];
  }

  removePersonnel(index: number) {
    this.form().personnel = this.form().personnel.filter((_, i) => i !== index);
    if (this.form().personnel.length > 0 && !this.form().personnel.some(p => p.isPrimary)) {
      this.form().personnel[0].isPrimary = true;
    }
  }

  setPrimaryPerson(index: number) {
    this.form().personnel = this.form().personnel.map((p, i) => ({ ...p, isPrimary: i === index }));
  }

  isValid(): boolean {
    const f = this.form();
    if (!f.name.trim()) return false;
    if (!f.ice || f.ice.length !== 15) return false;
    if (!f.ifField || !f.ifField.trim()) return false;
    if (!f.rc || !f.rc.trim()) return false;
    return true;
  }

  /** Turned on by a save attempt with required fields missing: outlines them and names them. */
  showErrors = signal(false);
  private translation = inject(TranslationService);

  /** The required fields still empty (ICE must have its 15 digits). */
  missing(): Array<'name' | 'ice' | 'if' | 'rc'> {
    const f = this.form();
    const out: Array<'name' | 'ice' | 'if' | 'rc'> = [];
    if (!f.name.trim()) out.push('name');
    if (!f.ice || f.ice.length !== 15) out.push('ice');
    if (!f.ifField?.trim()) out.push('if');
    if (!f.rc?.trim()) out.push('rc');
    return out;
  }
  missingLabels(): string {
    const label = { name: 'nx.cc.name', ice: 'ICE', if: 'IF', rc: 'RC' } as const;
    return this.missing().map(k => k === 'name' ? this.translation.t(label.name) : label[k]).join(', ');
  }
  invalid(field: 'name' | 'ice' | 'if' | 'rc'): boolean { return this.showErrors() && this.missing().includes(field); }

  /** Keeps what is filled in on the prospect without converting it; only the name is needed. */
  saveDraft() {
    if (!this.form().name.trim()) { this.showErrors.set(true); return; }
    this.state.saveCustomerCard(this.form(), { draft: true });
    this.isExisting.set(true);
  }

  saveCard() {
    if (!this.isValid()) { this.showErrors.set(true); return; }

    if (!this.isExisting()) {
      this.state.convertToCustomer(this.partnerId);
    }
    this.state.saveCustomerCard(this.form());
    if (this.groupsStore.enabled() && JSON.stringify(this.groups()) !== this.loadedGroups) {
      this.state.updatePartner(this.partnerId, { ...this.groups() });
    }
    this.goBack();
  }

  goBack() {
    this.router.navigateByUrl('/partners');
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  addressTypes = ['Siège Social / Fiscal', 'Delivery', 'Warehouse', 'Billing'];
  en(group: string, value: string): string { return `nx.e.${group}.${String(value).replace(/[^A-Za-z0-9]/g, '')}`; }

  // Voice commands of this page (voice/commands/partners.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'card.save': () => this.saveCard(),
    'card.draft': () => this.saveDraft(),
    'card.cancel': () => this.goBack(),
    'card.address.add': () => this.addAddress(),
    'card.person.add': name => { this.addPersonnel(); if (name) this.form().personnel[this.form().personnel.length - 1].fullName = String(name); },
    'card.set': (field, value) => {
      const f = this.form() as unknown as Record<string, unknown>;
      f[String(field)] = field === 'ice' ? String(value).replace(/\D/g, '').slice(0, 15) : String(value);
      this.form.set({ ...this.form() });
    },
  }));
}
