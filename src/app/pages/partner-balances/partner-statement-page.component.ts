import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { CrmStateService } from '../../services/crm-state.service';
import { PartnerSide, PartnerStatement } from '../../services/domains/statements.service';
import { formatMoney } from '../../shared/bank.util';
import { PartnerStatementComponent } from './partner-statement.component';
import { PageComponent } from '../../kit/page.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { voiceDays } from '../../voice/commands/documents.pick';

/** /receivables/balances/:partnerId and /payables/balances/:partnerId: one partner's statement as a page. Logic carried over from bento-crm. */
@Component({
  selector: 'app-partner-statement-page',
  imports: [RouterLink, TranslatePipe, PageComponent, IconComponent, PartnerStatementComponent],
  template: `
    <app-page [label]="title()" [figure]="heroFigure()" [trailing]="heroTrailing()">
      <a [routerLink]="isCustomer() ? '/receivables/balances' : '/payables/balances'" class="btn btn-white btn-sm mb-2 self-start">
        <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ (isCustomer() ? 'partnerBalances.customersTitle' : 'partnerBalances.suppliersTitle') | translate }}</a>
      <p class="mb-2 text-[13px] text-secondary">{{ subtitle() }}</p>
      @if (partnerId(); as id) {
        <section class="card px-5 py-4">
          <app-partner-statement [partnerId]="id" [type]="type" [initialFrom]="from()" [initialTo]="to()" (loaded)="onLoaded($event)" />
        </section>
      }
    </app-page>
  `,
})
export class PartnerStatementPageComponent {
  private route = inject(ActivatedRoute);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  readonly type: PartnerSide = this.route.snapshot.data['type'] === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER';
  partnerId = toSignal(this.route.paramMap.pipe(map(p => p.get('partnerId'))), { initialValue: null });
  from = toSignal(this.route.queryParamMap.pipe(map(p => p.get('from'))), { initialValue: null });
  to = toSignal(this.route.queryParamMap.pipe(map(p => p.get('to'))), { initialValue: null });

  private partner = signal<PartnerStatement['partner'] | null>(null);
  isCustomer = computed(() => this.type === 'CUSTOMER');
  title = computed(() => this.partner()?.name || this.i18n.t('partnerStatement.title'));
  subtitle = computed(() => {
    const p = this.partner();
    const kind = this.i18n.t(this.isCustomer() ? 'partnerStatement.customerStatement' : 'partnerStatement.supplierStatement');
    return [kind, p?.ice ? `ICE ${p.ice}` : '', p?.address ?? ''].filter(Boolean).join(' · ');
  });

  onLoaded(s: PartnerStatement): void {
    this.partner.set(s.partner ?? null);
    this.closing.set(s.closing ?? null);
    if (s.partner?.name) this.state.breadcrumbLabel.set(s.partner.name);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The statement's closing balance, for the hero figure. */
  private closing = signal<number | null>(null);
  protected heroFigure = computed(() => { const c = this.closing(); return c === null ? '—' : formatMoney(c); });
  protected heroTrailing = computed(() => (this.closing() === null ? '' : ' · ' + this.i18n.t('partnerStatement.closing').toLowerCase()));

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  private statement = viewChild(PartnerStatementComponent);
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'balances.statement.pdf': () => {
      const s = this.statement();
      if (!s?.statement()) throw new VoiceError('partnerStatement.unavailable');
      s.downloadPdf();
    },
    'balances.statement.period': when => {
      const s = this.statement();
      if (!s) throw new VoiceError('partnerStatement.unavailable');
      const { from, to } = voiceDays(when);
      s.setPeriod(from, to);
    },
  }));
}
