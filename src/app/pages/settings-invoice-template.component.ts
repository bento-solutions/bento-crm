import { DEFAULT_INVOICE_ACCENT } from '../shared/ui/identity-color';
import { Component, DestroyRef, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { ToastService } from '../services/toast.service';
import { Brand, CrmStateService } from '../services/crm-state.service';
import { InvoiceTemplate, PayablesApi } from '../services/domains/payables.service';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

type TextField = Exclude<keyof InvoiceTemplate, 'logoFileId'>;

const COMPANY: { key: TextField; label: string; placeholder?: string; wide?: boolean }[] = [
  { key: 'legalName', label: 'template.legalName', placeholder: 'Atlas Services SARL' },
  { key: 'capital', label: 'template.capital', placeholder: '100 000 MAD' },
  { key: 'address', label: 'template.address', placeholder: '12 bd Zerktouni, 20000 Casablanca', wide: true },
  { key: 'phone', label: 'template.phone', placeholder: '+212 5 22 00 00 00' },
  { key: 'email', label: 'template.email', placeholder: 'facturation@exemple.ma' },
  { key: 'website', label: 'template.website', placeholder: 'www.exemple.ma' },
];

const LEGAL: { key: TextField; label: string; placeholder?: string }[] = [
  { key: 'ice', label: 'template.ice', placeholder: '001525874000045' },
  { key: 'ifNumber', label: 'template.if', placeholder: '40123456' },
  { key: 'rc', label: 'template.rc', placeholder: 'Casablanca 412345' },
  { key: 'patente', label: 'template.patente', placeholder: '34567890' },
  { key: 'cnss', label: 'template.cnss', placeholder: '1234567' },
];

/**
 * Settings → Invoices: what is printed on every invoice PDF. The Moroccan legal identifiers,
 * bank details, logo, colour and footer, with a logo and footer per brand.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-settings-invoice-template',
  imports: [TranslatePipe, PageComponent, IconComponent],
  template: `
    <app-page [label]="'template.title' | translate" [figure]="legalFilled() + '/' + legal.length" [trailing]="' ' + ('nx.stb.tpl.heroLegal' | translate)">
      <div class="mb-2 flex max-w-[860px] flex-wrap items-center justify-between gap-2">
        <p class="text-[13px] text-secondary">{{ 'template.subtitle' | translate }}</p>
        <button type="button" class="btn btn-white" [disabled]="busy()" (click)="preview(null)">
          <app-icon name="visibility" [size]="18" />{{ 'template.preview' | translate }}
        </button>
      </div>

      <div class="grid max-w-[860px] gap-2">
        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'template.company' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[640px]:grid-cols-2">
            @for (f of company; track f.key) {
              <label class="block" [class]="f.wide ? 'min-[640px]:col-span-2' : ''">
                <span class="field-label">{{ f.label | translate }}</span>
                <input #box class="field" [disabled]="!canWrite()" [placeholder]="f.placeholder ?? ''"
                  [value]="value(f.key)" (input)="set(f.key, box.value)" />
              </label>
            }
          </div>
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'template.legal' | translate }}</h2>
          <p class="card-desc mt-0.5">{{ 'template.legalHint' | translate }}</p>
          <div class="mt-3 grid gap-3 min-[640px]:grid-cols-3">
            @for (f of legal; track f.key) {
              <label class="block">
                <span class="field-label">{{ f.label | translate }}</span>
                <input #box class="field num" dir="ltr" [disabled]="!canWrite()" [placeholder]="f.placeholder ?? ''"
                  [class.border-danger]="f.key === 'ice' && !iceValid()"
                  [attr.aria-invalid]="f.key === 'ice' && !iceValid()"
                  [value]="value(f.key)" (input)="set(f.key, box.value)" />
              </label>
            }
          </div>
          @if (!iceValid()) {
            <p class="field-error mt-2" role="alert">{{ 'template.iceInvalid' | translate }}</p>
          }
        </section>

        <section class="card px-5 py-4">
          <h2 class="card-title">{{ 'template.payment' | translate }}</h2>
          <div class="mt-3 grid gap-3 min-[640px]:grid-cols-2">
            <label class="block">
              <span class="field-label">{{ 'template.bank' | translate }}</span>
              <input #bank class="field" [disabled]="!canWrite()" [placeholder]="bankPlaceholder"
                [value]="value('bankName')" (input)="set('bankName', bank.value)" />
            </label>
            <label class="block">
              <span class="field-label">{{ 'template.rib' | translate }}</span>
              <input #rib class="field num" dir="ltr" [disabled]="!canWrite()" [placeholder]="ribPlaceholder"
                [class.border-danger]="!ribValid()" [attr.aria-invalid]="!ribValid()"
                [value]="value('rib')" (input)="set('rib', rib.value)" />
            </label>
            <label class="block min-[640px]:col-span-2">
              <span class="field-label">{{ 'template.terms' | translate }}</span>
              <textarea #terms rows="2" class="field" [disabled]="!canWrite()" [placeholder]="'template.termsPlaceholder' | translate"
                [value]="value('paymentTermsText')" (input)="set('paymentTermsText', terms.value)"></textarea>
            </label>
          </div>
          @if (!ribValid()) {
            <p class="field-error mt-2" role="alert">{{ 'template.ribInvalid' | translate }}</p>
          }
        </section>

        <section class="card grid gap-4 px-5 py-4">
          <h2 class="card-title">{{ 'template.look' | translate }}</h2>
          <div class="flex flex-wrap items-end gap-6">
            <div>
              <span class="field-label">{{ 'template.logo' | translate }}</span>
              <div class="flex items-center gap-3">
                <div class="tile-white grid h-16 w-40 place-items-center overflow-hidden">
                  @if (template().logoFileId; as logoId) {
                    <img class="max-h-full max-w-full object-contain" [src]="api.logoUrl(logoId)" [alt]="'template.logo' | translate" />
                  } @else {
                    <app-icon name="image" class="text-faint" />
                  }
                </div>
                @if (canWrite()) {
                  <div class="flex flex-col items-start gap-1">
                    <label class="btn btn-white btn-sm cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-black">
                      <app-icon name="upload" [size]="16" />{{ 'template.upload' | translate }}
                      <input type="file" accept="image/png,image/jpeg" class="sr-only" (change)="uploadLogo($event, null)" />
                    </label>
                    @if (template().logoFileId) {
                      <button type="button" class="btn btn-ghost btn-sm" (click)="setLogo(null)">{{ 'template.removeLogo' | translate }}</button>
                    }
                  </div>
                }
              </div>
            </div>
            <div>
              <label class="field-label" for="template-accent">{{ 'template.accent' | translate }}</label>
              <span class="flex items-center gap-2">
                <!-- The accent is the organization's own colour (user data), picked with the browser's colour control. -->
                <input #accent id="template-accent" type="color" class="size-[42px] cursor-pointer rounded-[10px] border-0 bg-transparent p-0" [disabled]="!canWrite()"
                  [value]="template().accentColor || defaultAccent" (input)="set('accentColor', accent.value)" />
                <span class="text-[12px] text-secondary">{{ 'template.accentHint' | translate }}</span>
              </span>
            </div>
          </div>
          <label class="block">
            <span class="field-label">{{ 'template.footer' | translate }}</span>
            <textarea #footer rows="2" maxlength="2000" class="field" [disabled]="!canWrite()" [placeholder]="'template.footerPlaceholder' | translate"
              [value]="value('footerText')" (input)="set('footerText', footer.value)"></textarea>
          </label>
          @if (canWrite()) {
            <div class="flex justify-end">
              <button type="button" class="btn btn-black" [disabled]="busy() || !iceValid() || !ribValid()" (click)="save()">
                {{ 'template.save' | translate }}
              </button>
            </div>
          }
        </section>

        @if (brands().length) {
          <section class="card px-5 py-4">
            <h2 class="card-title">{{ 'template.brands' | translate }}</h2>
            <p class="card-desc mt-0.5">{{ 'template.brandsHint' | translate }}</p>
            <div class="mt-1 divide-y divide-line">
              @for (b of brands(); track b.id) {
                <div class="flex flex-wrap items-start gap-4 py-4">
                  <div class="tile-white grid h-16 w-40 place-items-center overflow-hidden px-2 text-center">
                    @if (b.invoiceLogoFileId; as logoId) {
                      <img class="max-h-full max-w-full object-contain" [src]="api.logoUrl(logoId)" [alt]="b.name" />
                    } @else {
                      <span class="text-[12px] text-secondary">{{ 'template.usesDefault' | translate }}</span>
                    }
                  </div>
                  <div class="grid min-w-[200px] flex-1 gap-2">
                    <div class="flex items-center gap-2 text-[13px] font-medium">
                      <!-- The dot is the brand's own colour (user data); grey when it has none. -->
                      <span class="inline-block size-2.5 rounded-full bg-faint" [style.background]="b.colorHex || null"></span>
                      {{ b.name }}
                    </div>
                    <textarea #brandFooter rows="2" maxlength="2000" class="field" [disabled]="!canWrite()" [placeholder]="'template.brandFooter' | translate"
                      [attr.aria-label]="('template.brandFooter' | translate) + ' · ' + b.name"
                      [value]="b.invoiceFooter ?? ''" (input)="patchBrand(b.id, { invoiceFooter: brandFooter.value })"></textarea>
                    @if (canWrite()) {
                      <div class="flex flex-wrap gap-1">
                        <label class="btn btn-white btn-sm cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-black">
                          <app-icon name="upload" [size]="16" />{{ 'template.upload' | translate }}
                          <input type="file" accept="image/png,image/jpeg" class="sr-only" (change)="uploadLogo($event, b.id)" />
                        </label>
                        @if (b.invoiceLogoFileId) {
                          <button type="button" class="btn btn-ghost btn-sm" (click)="patchBrand(b.id, { invoiceLogoFileId: null })">{{ 'template.removeLogo' | translate }}</button>
                        }
                        <button type="button" class="btn btn-ghost btn-sm" (click)="preview(b.id)">{{ 'template.preview' | translate }}</button>
                        <button type="button" class="btn btn-black btn-sm" [disabled]="busy()" (click)="saveBrand(b)">{{ 'template.saveBrand' | translate }}</button>
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        }
      </div>
    </app-page>
  `
})
export class SettingsInvoiceTemplateComponent implements OnInit {
  /** Matches the backend's default PDF accent (dark slate). */
  readonly defaultAccent = DEFAULT_INVOICE_ACCENT;
  protected api = inject(PayablesApi);
  private state = inject(CrmStateService);
  private i18n = inject(TranslationService);
  private toast = inject(ToastService);

  protected readonly company = COMPANY;
  protected readonly legal = LEGAL;
  protected template = signal<InvoiceTemplate>({});
  protected brands = signal<Brand[]>([]);
  protected busy = signal(false);
  private brandsEdited = false;

  constructor() {
    // Copy the brands as they load, so edits stay on this page until each brand is saved.
    effect(() => {
      const loaded = this.state.brands();
      untracked(() => {
        if (!this.brandsEdited) {
          this.brands.set(loaded.filter(b => b.isActive !== false).map(b => ({ ...b })));
        }
      });
    });
  }

  ngOnInit(): void {
    this.api.template().subscribe({ next: t => { this.template.set(t ?? {}); this.loaded.set(true); }, error: e => { this.loaded.set(true); this.fail(e); } });
    this.state.loadBrandsFromApi(true);
  }

  protected canWrite(): boolean {
    return this.state.hasAuthority('INVOICES_WRITE');
  }

  protected value(key: TextField): string {
    return (this.template()[key] as string | null | undefined) ?? '';
  }

  protected set(key: TextField, value: string): void {
    this.template.update(t => ({ ...t, [key]: value }));
  }

  protected iceValid(): boolean {
    const ice = this.value('ice').trim();
    return !ice || /^\d{15}$/.test(ice);
  }

  protected ribValid(): boolean {
    const rib = this.value('rib').trim();
    return !rib || /^[\d ]{24,30}$/.test(rib);
  }

  setLogo(id: string | null): void {
    this.template.update(t => ({ ...t, logoFileId: id }));
  }

  patchBrand(id: string, change: Partial<Brand>): void {
    this.brandsEdited = true;
    this.brands.update(list => list.map(b => (b.id === id ? { ...b, ...change } : b)));
  }

  async uploadLogo(event: Event, brandId: string | null): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      this.toast.show(this.i18n.t('template.logoType'), { type: 'error' });
      return;
    }
    this.busy.set(true);
    try {
      const stored = await firstValueFrom(this.api.uploadLogo(file, this.state.organization().id));
      if (brandId) {
        this.patchBrand(brandId, { invoiceLogoFileId: stored.id });
      } else {
        this.setLogo(stored.id);
      }
      this.toast.show(this.i18n.t('template.logoUploaded'), { type: 'success' });
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async save(): Promise<void> {
    this.busy.set(true);
    try {
      this.template.set(await firstValueFrom(this.api.saveTemplate(this.template())));
      this.toast.show(this.i18n.t('template.saved'), { type: 'success' });
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async saveBrand(b: Brand): Promise<void> {
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.saveBrandStyle(b.id, b.invoiceLogoFileId ?? null, b.invoiceFooter?.trim() || null));
      this.toast.show(this.i18n.t('template.brandSaved', { name: b.name }), { type: 'success' });
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }

  async preview(brandId: string | null): Promise<void> {
    // Open the tab now, while the click still counts as a user gesture, then point it at the PDF.
    const tab = window.open('', '_blank');
    try {
      // The preview prints what is saved, so save the page's edits first.
      if (this.canWrite() && this.iceValid() && this.ribValid()) {
        this.template.set(await firstValueFrom(this.api.saveTemplate(this.template())));
        if (brandId) {
          const b = this.brands().find(x => x.id === brandId);
          if (b) await firstValueFrom(this.api.saveBrandStyle(b.id, b.invoiceLogoFileId ?? null, b.invoiceFooter?.trim() || null));
        }
      }
      const blob = await firstValueFrom(this.api.preview(brandId));
      const url = URL.createObjectURL(blob);
      if (tab) {
        tab.location.href = url;
      } else {
        window.open(url, '_blank');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      this.fail(e);
    }
  }

  private fail(e: unknown): void {
    const err = e as { detail?: string; message?: string };
    this.toast.show(err?.detail || err?.message || this.i18n.t('template.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** Examples of the expected format, as in bento-crm; not sentences, so not translated. */
  protected readonly bankPlaceholder = 'Attijariwafa bank';
  protected readonly ribPlaceholder = '007 780 0001234567890123 45';
  /** The saved template has arrived (or failed to): a voice command waits for it before changing anything. */
  private loaded = signal(false);

  /** Hero figure: how many of the legal identifiers an invoice must carry are filled in. */
  protected legalFilled(): number {
    return LEGAL.filter(f => this.value(f.key).trim()).length;
  }

  // Voice commands of this page (voice/commands/settings.commands.ts) act through these.
  private async ready(): Promise<void> {
    for (let waited = 0; !this.loaded() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private async brandNamed(spoken: unknown): Promise<Brand> {
    await this.ready();
    for (let waited = 0; !this.brands().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken));
    const list = this.brands();
    const hit = list.find(b => normalize(b.name) === wanted) ?? list.find(b => normalize(b.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  /** What the Save button refuses, a spoken save refuses too. */
  private checked(): void {
    if (!this.iceValid()) throw new VoiceError('template.iceInvalid');
    if (!this.ribValid()) throw new VoiceError('template.ribInvalid');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'settings.template.save': async () => { await this.ready(); this.checked(); await this.save(); },
    'settings.template.preview': async () => { await this.ready(); await this.preview(null); },
    // A field is only filled in: the page is saved with its Save button or the save command.
    'settings.template.field': async (key, value, digits) => {
      await this.ready();
      this.set(key as TextField, digits === true ? String(value).replace(/\s+/g, '') : String(value));
    },
    'settings.template.logo.remove': async () => { await this.ready(); this.setLogo(null); },
    'settings.template.brand.save': async name => this.saveBrand(await this.brandNamed(name)),
    'settings.template.brand.preview': async name => this.preview((await this.brandNamed(name)).id),
    'settings.template.brand.footer': async (name, text) => this.patchBrand((await this.brandNamed(name)).id, { invoiceFooter: String(text) }),
    'settings.template.brand.logo.remove': async name => this.patchBrand((await this.brandNamed(name)).id, { invoiceLogoFileId: null }),
  }));
}
