import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { integer } from '../kit/money';
import { NAV_SECTIONS, NavItem } from '../nav';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** A module's own page (/m/<key>): every page of the module, as cards that open it. Logic carried over from bento-crm. */
@Component({
  selector: 'app-module-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, PageComponent, IconComponent, EmptyStateComponent],
  template: `
    <app-page [label]="hero().label" [figure]="hero().figure" [trailing]="hero().trailing">
      @if (section(); as s) {
        @if (s.module?.subtitle) { <p class="mb-2 text-[13px] text-secondary">{{ subtitle() }}</p> }
        @if (items().length) {
          <div class="grid grid-cols-1 gap-2 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1440px]:grid-cols-4">
            @for (item of items(); track item.label) {
              <a class="card flex min-w-0 items-center gap-3 px-5 py-4 text-black no-underline" [routerLink]="item.route"
                [queryParams]="item.tab && !item.defaultTab ? { tab: item.tab } : null">
                <span class="grid size-10 flex-none place-items-center rounded-[12px] bg-white"><app-icon [name]="item.icon" /></span>
                <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span class="truncate text-[14px] font-medium">{{ label(item) }}</span>
                  @if (item.hint) { <span class="text-[12px] leading-snug text-secondary">{{ hint(item) }}</span> }
                </span>
                <app-icon name="chevron_right" [size]="18" class="flex-none text-faint rtl:-scale-x-100" />
              </a>
            }
          </div>
        } @else {
          <section class="card px-5 py-4">
            <app-empty-state icon="lock" [title]="'nx.msc.hub.noAccess.title' | translate" [text]="'nx.msc.hub.noAccess.text' | translate" />
          </section>
        }
      } @else {
        <section class="card px-5 py-4">
          <app-empty-state icon="search_off" [title]="'nx.msc.hub.notFound.title' | translate" [text]="'nx.msc.hub.notFound.text' | translate" />
        </section>
      }
    </app-page>
  `,
})
export class ModuleHubComponent {
  private route = inject(ActivatedRoute);
  private state = inject(CrmStateService);

  private key = toSignal(this.route.paramMap.pipe(map(p => p.get('key'))), { initialValue: null });

  section = computed(() => NAV_SECTIONS.find(s => s.module?.key === this.key()) ?? null);

  items = computed(() => (this.section()?.items ?? []).filter(i => this.canSee(i)));

  private canSee(item: NavItem): boolean {
    if (!item.authority) return true;
    const needed = Array.isArray(item.authority) ? item.authority : [item.authority];
    return needed.some(a => this.state.hasAuthority(a));
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private router = inject(Router);

  /** nav.ts holds English labels; each has a translation under a key built from the label. */
  private tr(prefix: string, text: string): string {
    this.i18n.currentLang();
    const key = `nx.msc.${prefix}.${text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    const out = this.i18n.t(key);
    return out === key ? text : out;
  }
  protected label(item: NavItem): string { return this.tr('nav', item.label); }
  protected hint(item: NavItem): string { return this.tr('navHint', item.label); }
  protected subtitle = computed(() => {
    const m = this.section()?.module;
    if (!m) return '';
    const out = this.tr('navSub', m.key);
    return out === m.key ? m.subtitle ?? '' : out;
  });

  protected hero = computed(() => {
    this.i18n.currentLang();
    const s = this.section();
    if (!s) return { label: this.i18n.t('nx.msc.hub.label'), figure: this.i18n.t('nx.msc.hub.notFound.title'), trailing: '' };
    const n = this.items().length;
    return { label: this.tr('navSection', s.label), figure: integer(n), trailing: ' ' + this.i18n.t(n === 1 ? 'nx.msc.hub.page' : 'nx.msc.hub.pages') };
  });

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'hub.open': name => {
      const wanted = normalize(String(name ?? ''));
      const names = (i: NavItem) => [normalize(i.label), normalize(this.label(i))];
      const item = this.items().find(i => names(i).includes(wanted)) ?? this.items().find(i => names(i).some(n => n.includes(wanted)));
      if (!wanted || !item) throw new VoiceError('nx.voice.notFound', { name: String(name ?? '') });
      void this.router.navigate([item.route], { queryParams: item.tab && !item.defaultTab ? { tab: item.tab } : {} });
    },
  }));
}
