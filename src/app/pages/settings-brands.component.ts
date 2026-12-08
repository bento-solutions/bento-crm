import { TrashButtonComponent } from '../shared/trash/trash-button.component';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { CrmStateService, Brand } from '../services/crm-state.service';
import { ApiService } from '../services/api.service';
import { ApiClientError } from '../core/services/base-api.service';
import { IDENTITY_PALETTE } from '../shared/ui/identity-color';
import { PageComponent } from '../kit/page.component';
import { DialogComponent } from '../kit/dialog.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

interface BrandForm {
  name: string;
  code: string;
  description: string;
  colorHex: string;
  isDefault: boolean;
  isActive: boolean;
}

const EMPTY_FORM: BrandForm = { name: '', code: '', description: '', colorHex: IDENTITY_PALETTE[8], isDefault: false, isActive: true };

/**
 * Settings → Brands: the product-line referential (BentoCars, BentoTravel, CRMbento...) leads
 * and campaigns are attributed to. See backend BrandController for the CRUD this drives.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-brands',
  imports: [TrashButtonComponent, FormsModule, TranslatePipe, PageComponent, DialogComponent],
  template: `
    <app-page [label]="'brands.title' | translate" [figure]="'' + state.brands().length" [trailing]="heroTrailing()"
      [action]="editing() === null && canWrite() ? ('brands.new' | translate) : ''" (act)="startCreate()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'brands.subtitle' | translate }}</p>

      <div class="grid max-w-[860px] gap-2">
        @if (editing() !== null) {
          <section class="card px-5 py-4">
            <h2 class="card-title">{{ (editing() === 'new' ? 'brands.new' : 'brands.edit') | translate }}</h2>
            <div class="mt-3 grid gap-3">
              <div class="grid gap-3 min-[640px]:grid-cols-2">
                <label><span class="field-label">{{ 'brands.name' | translate }} *</span>
                  <input class="field" [placeholder]="'brands.namePlaceholder' | translate"
                    [ngModel]="form().name" (ngModelChange)="patchForm({ name: $event })" maxlength="100" /></label>
                <label><span class="field-label">{{ 'brands.code' | translate }}</span>
                  <input class="field" dir="ltr" [placeholder]="'brands.codePlaceholder' | translate"
                    [ngModel]="form().code" (ngModelChange)="patchForm({ code: $event })" maxlength="20" /></label>
              </div>
              <label><span class="field-label">{{ 'brands.description' | translate }}</span>
                <textarea class="field h-auto py-2.5" rows="2" [placeholder]="'brands.descriptionPlaceholder' | translate"
                  [ngModel]="form().description" (ngModelChange)="patchForm({ description: $event })"></textarea></label>
              <div class="flex flex-wrap items-end gap-x-4 gap-y-3">
                <div>
                  <label class="field-label" for="brand-color">{{ 'brands.color' | translate }}</label>
                  <div class="flex items-center gap-2">
                    <input id="brand-color" type="color" class="size-[42px] cursor-pointer rounded-[10px] border-0 bg-transparent p-0"
                      [ngModel]="form().colorHex" (ngModelChange)="patchForm({ colorHex: $event })" />
                    <input class="field num w-28" dir="ltr" maxlength="7" [attr.aria-label]="'nx.br.colorHex' | translate"
                      [ngModel]="form().colorHex" (ngModelChange)="patchForm({ colorHex: $event })" />
                  </div>
                </div>
                <label class="chip chip-white h-[42px] cursor-pointer gap-2 px-3 text-[13px] font-medium">
                  <input type="checkbox" class="accent-black" [ngModel]="form().isDefault" (ngModelChange)="patchForm({ isDefault: $event })" />{{ 'brands.isDefault' | translate }}
                </label>
                <label class="chip chip-white h-[42px] cursor-pointer gap-2 px-3 text-[13px] font-medium">
                  <input type="checkbox" class="accent-black" [ngModel]="form().isActive" (ngModelChange)="patchForm({ isActive: $event })" />{{ 'brands.isActive' | translate }}
                </label>
              </div>
              <div class="flex gap-1">
                <button type="button" class="btn btn-black" [disabled]="busy() || !form().name.trim()" (click)="save()">
                  {{ (editing() === 'new' ? 'brands.create' : 'brands.saveChanges') | translate }}
                </button>
                <button type="button" class="btn btn-white" (click)="cancelEdit()">{{ 'nx.common.cancel' | translate }}</button>
              </div>
            </div>
          </section>
        }

        <section class="card px-5 py-4">
          <div class="flex items-center justify-between gap-2">
            <h2 class="card-title">{{ 'brands.list' | translate }}</h2>
            <app-trash-button type="brands" (restored)="state.loadBrandsFromApi(true)" />
          </div>
          <div class="mt-2 divide-y divide-line">
            @for (b of state.brands(); track b.id) {
              <div class="flex flex-wrap items-center justify-between gap-3 py-3">
                <div class="flex min-w-0 items-center gap-3">
                  <!-- The dot is the brand's own colour (user data); grey when it has none. -->
                  <span class="size-6 flex-none rounded-full bg-faint" [style.background]="b.colorHex || null"></span>
                  <div class="min-w-0">
                    <p class="flex flex-wrap items-center gap-1.5 text-[14px] font-medium">
                      {{ b.name }}
                      @if (b.code) { <code class="chip chip-white font-mono" dir="ltr">{{ b.code }}</code> }
                      @if (b.isDefault) { <span class="chip chip-pos">{{ 'brands.default' | translate }}</span> }
                      @if (!b.isActive) { <span class="chip chip-neutral">{{ 'brands.inactive' | translate }}</span> }
                    </p>
                    @if (b.description) { <p class="truncate text-[12px] text-secondary">{{ b.description }}</p> }
                  </div>
                </div>
                @if (canWrite()) {
                  <div class="flex flex-none items-center gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="startEdit(b)">{{ 'brands.edit' | translate }}</button>
                    <button type="button" class="btn btn-sm bg-neg-bg text-neg" (click)="brandToDelete.set(b)">{{ 'brands.delete' | translate }}</button>
                  </div>
                }
              </div>
            } @empty {
              <p class="py-2 text-[13px] text-secondary">{{ 'brands.none' | translate }}</p>
            }
          </div>
        </section>
      </div>
    </app-page>

    <app-dialog [open]="!!brandToDelete()" [title]="'brands.delete' | translate" [width]="400" [closeLabel]="'nx.common.close' | translate" (closed)="brandToDelete.set(null)">
      @if (brandToDelete(); as target) {
        <p class="text-[13px] text-secondary">{{ 'brands.deleteConfirm' | translate: { name: target.name } }}</p>
        <div class="mt-6 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="brandToDelete.set(null)">{{ 'nx.common.cancel' | translate }}</button>
          <button type="button" class="btn bg-neg-bg text-neg" (click)="remove(target)">{{ 'brands.delete' | translate }}</button>
        </div>
      }
    </app-dialog>
  `,
})
export class SettingsBrandsComponent implements OnInit {
  protected state = inject(CrmStateService);
  private api = inject(ApiService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected editing = signal<string | null>(null); // brand id being edited, or 'new'
  protected brandToDelete = signal<Brand | null>(null);
  protected busy = signal(false);
  protected form = signal<BrandForm>({ ...EMPTY_FORM });

  protected canWrite = () => this.state.hasAuthority('PARTNERS_WRITE');

  ngOnInit(): void {
    this.state.loadBrandsFromApi(true);
  }

  patchForm(patch: Partial<BrandForm>): void {
    this.form.set({ ...this.form(), ...patch });
  }

  startCreate(): void {
    this.form.set({ ...EMPTY_FORM });
    this.editing.set('new');
  }

  startEdit(b: Brand): void {
    this.form.set({
      name: b.name,
      code: b.code || '',
      description: b.description || '',
      colorHex: b.colorHex || IDENTITY_PALETTE[8],
      isDefault: !!b.isDefault,
      isActive: b.isActive !== false
    });
    this.editing.set(b.id);
  }

  cancelEdit(): void {
    this.editing.set(null);
  }

  async save(): Promise<void> {
    const id = this.editing();
    if (id === null) return;
    const f = this.form();
    const payload = {
      name: f.name.trim(),
      code: f.code.trim() || null,
      description: f.description.trim() || null,
      color_hex: f.colorHex || null,
      is_default: f.isDefault,
      is_active: f.isActive
    };
    this.busy.set(true);
    try {
      if (id === 'new') {
        await firstValueFrom(this.api.createBrand(payload));
      } else {
        await firstValueFrom(this.api.updateBrand(id, payload));
      }
      this.editing.set(null);
      this.state.loadBrandsFromApi(true);
    } catch (e) {
      this.toast.show((e as ApiClientError)?.detail || this.i18n.t('waSettings.error'), { type: 'error' });
    } finally {
      this.busy.set(false);
    }
  }

  async remove(b: Brand): Promise<void> {
    this.brandToDelete.set(null);
    try {
      await firstValueFrom(this.api.deleteBrand(b.id));
      this.state.loadBrandsFromApi(true);
    } catch (e) {
      this.toast.show((e as ApiClientError)?.detail || this.i18n.t('brands.deleteBlocked'), { type: 'error' });
    }
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Grey part of the hero figure: how many of the brands are active. */
  protected heroTrailing(): string {
    const all = this.state.brands();
    return all.length ? ' ' + this.i18n.t('nx.br.activeN', { n: all.filter(b => b.isActive !== false).length }) : '';
  }

  // Voice commands of this page (voice/commands/brands.commands.ts) act through these.
  /** The page may have just been opened by the command: the brand list gets a moment to arrive. */
  private async brandNamed(spoken: unknown): Promise<Brand> {
    for (let waited = 0; !this.state.brands().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken));
    const list = this.state.brands();
    const hit = list.find(b => normalize(b.name) === wanted) ?? list.find(b => normalize(b.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** Opens the brand in the edit form, changes what was asked, and saves through the form's own save. */
  private async change(spoken: unknown, patch: Partial<BrandForm>): Promise<void> {
    this.startEdit(await this.brandNamed(spoken));
    this.patchForm(patch);
    await this.save();
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'brands.form': () => this.startCreate(),
    'brands.create': async name => { this.startCreate(); this.patchForm({ name: String(name) }); await this.save(); },
    'brands.edit': async name => this.startEdit(await this.brandNamed(name)),
    'brands.rename': (name, to) => this.change(name, { name: String(to) }),
    'brands.active': (name, active) => this.change(name, { isActive: active === true }),
    'brands.default': name => this.change(name, { isDefault: true }),
    'brands.delete': async name => this.brandToDelete.set(await this.brandNamed(name)),
  }));
}
