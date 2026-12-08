import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../pages/bank/bank-labels';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { HeroComponent } from '../../kit/hero.component';
import { IconComponent } from '../../kit/icon.component';
import { PortalApi, PortalHome } from '../portal-api.service';
import { PortalSessionStore } from '../portal-session';
import { PortalNoticeComponent, heroParts } from '../portal-ui';

/** Portal home: what the firm is waiting for from the client, and what the client owes or has coming. Logic carried over from bento-crm. */
@Component({
  selector: 'app-portal-home',
  imports: [RouterLink, TranslatePipe, HeroComponent, IconComponent, PortalNoticeComponent],
  template: `
    <div class="grid gap-5">
      <app-hero [label]="'portal.home.subtitle' | translate: { firm: me()?.firmName || '' }" [figure]="hello().figure" [trailing]="hello().trailing" [compact]="true" />

      @if (error()) { <app-portal-notice tone="danger">{{ error() }}</app-portal-notice> }

      @if (home(); as h) {
        <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2">
          <a routerLink="/portal/checklists" class="card flex items-start gap-3 px-5 py-4 text-black no-underline">
            <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="checklist" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-[13px] text-secondary">{{ 'portal.home.documents' | translate }}</span>
              <span class="num block text-kpi font-medium" [class.text-conf-mid]="h.documentsMissing > 0">{{ h.documentsMissing }}</span>
              <span class="block text-[12px] text-secondary">{{ (h.documentsMissing > 0 ? 'portal.home.documentsMissing' : 'portal.home.documentsNone') | translate }}</span>
            </span>
            <app-icon name="chevron_right" [size]="18" class="text-faint rtl:-scale-x-100" />
          </a>

          <a routerLink="/portal/invoices" class="card flex items-start gap-3 px-5 py-4 text-black no-underline">
            <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="receipt_long" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-[13px] text-secondary">{{ 'portal.home.amountDue' | translate }}</span>
              <span class="num block text-kpi font-medium">{{ money(h.amountDue) }}</span>
              <span class="block text-[12px] text-secondary">
                {{ 'portal.home.openInvoices' | translate: { n: h.openInvoices } }}
                @if (h.overdueInvoices > 0) { · <span class="text-danger">{{ 'portal.home.overdueInvoices' | translate: { n: h.overdueInvoices } }}</span> }
              </span>
            </span>
            <app-icon name="chevron_right" [size]="18" class="text-faint rtl:-scale-x-100" />
          </a>

          <a routerLink="/portal/tax" class="card flex items-start gap-3 px-5 py-4 text-black no-underline">
            <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="event_note" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-[13px] text-secondary">{{ 'portal.home.nextTax' | translate }}</span>
              @if (h.nextTaxDeadline) {
                <span class="num block text-kpi font-medium">{{ date(h.nextTaxDeadline) }}</span>
                <span class="block truncate text-[12px] text-secondary">{{ ('tax.kind.' + h.nextTaxDeadlineKind) | translate }}</span>
              } @else {
                <span class="block text-kpi font-medium">—</span>
                <span class="block text-[12px] text-secondary">{{ 'portal.home.noTax' | translate }}</span>
              }
            </span>
            <app-icon name="chevron_right" [size]="18" class="text-faint rtl:-scale-x-100" />
          </a>

          <a routerLink="/portal/missions" class="card flex items-start gap-3 px-5 py-4 text-black no-underline">
            <span class="grid size-9 flex-none place-items-center rounded-[10px] bg-white"><app-icon name="work" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-[13px] text-secondary">{{ 'portal.home.missions' | translate }}</span>
              <span class="num block text-kpi font-medium">{{ h.missionsInProgress }}</span>
              <span class="block text-[12px] text-secondary">{{ 'portal.home.missionsHint' | translate }}</span>
            </span>
            <app-icon name="chevron_right" [size]="18" class="text-faint rtl:-scale-x-100" />
          </a>
        </div>
      } @else if (!error()) {
        <div class="grid grid-cols-1 gap-3 min-[640px]:grid-cols-2" role="status" [attr.aria-label]="'nx.common.loading' | translate">
          @for (i of placeholders; track i) { <div class="skeleton h-[104px] rounded-card"></div> }
        </div>
      }
    </div>
  `,
})
export class PortalHomeComponent implements OnInit {
  private api = inject(PortalApi);
  private store = inject(PortalSessionStore);
  private i18n = inject(TranslationService);

  readonly me = this.store.me;
  home = signal<PortalHome | null>(null);
  error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.home().subscribe({
      next: h => {
        this.home.set(h);
        if (h.me) this.store.setMe(h.me);
      },
      error: e => this.error.set(errorDetail(e) || this.i18n.t('portal.error')),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  date(iso: string | null | undefined): string { return shortDate(iso); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  protected readonly placeholders = [0, 1, 2, 3];

  /** The greeting as the header's figure; recomputed when the language or the client's name changes. */
  protected hello = computed(() => {
    this.i18n.currentLang();
    return heroParts(this.i18n.t('portal.home.hello', { name: this.me()?.displayName || this.me()?.email || '' }));
  });
}
