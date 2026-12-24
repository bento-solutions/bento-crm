import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerApi } from '../../services/domains/ledger.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { round2, vatCodeForRate, vatFraction } from '../../services/domains/vat';
import {
  ClosingApi, CutoffItem, CutoffLineRequest, CutoffType, PostedCutoff, isoDay, lastMonthEnd, nextDay,
} from '../../services/domains/closing.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { LedgerPickerComponent, PickerOption } from './ledger-picker.component';
import { errorDetail, sourceLabel } from './ledger-labels';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import type { VoicePeriod } from '../../voice/voice-parser';

interface Row {
  uid: number;
  type: CutoffType;
  accountId: string | null;
  partnerId?: string | null;
  partnerName?: string | null;
  label: string;
  base: number;
  vatCode: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
}

const TYPES: CutoffType[] = ['FNP', 'FAE', 'CCA', 'PCA', 'PAY', 'SOC'];
/** FNP and FAE carry VAT (3458 / 4458); CCA and PCA do not. */
const WITH_VAT = new Set<CutoffType>(['FNP', 'FAE']);
let nextUid = 0;

/**
 * General Ledger → Cut-off: the cut-off assistant. For a date it proposes FNP (goods received, bill
 * not yet received) and FAE (revenue earned, not yet invoiced); the user edits amounts and accounts,
 * removes lines, adds prepaid expenses (CCA) and revenue billed in advance (PCA), then posts one OD
 * entry and its reversal on the next day.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-cutoff',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, RouterLink, TranslatePipe, EmptyStateComponent, IconComponent, LedgerPickerComponent],
  template: `
    <section class="card flex flex-wrap items-end gap-3 px-5 py-4">
      <label class="w-full min-w-0 min-[640px]:w-48"><span class="field-label">{{ 'ledger.cutoff.date' | translate }}</span>
        <input type="date" class="field num" [ngModel]="date()" (ngModelChange)="setDate($event)" /></label>
      <p class="max-w-[560px] pb-1 text-[12px] text-secondary">{{ 'ledger.cutoff.hint' | translate }}</p>
    </section>

    @if (posted()?.entryId; as entryId) {
      <div class="flex flex-wrap items-center gap-2 rounded-[14px] bg-primary-wash px-4 py-3 text-[13px]" role="status">
        <app-icon name="task_alt" [size]="18" />
        <span class="me-auto">{{ 'ledger.cutoff.postedText' | translate: { date: fmt(date()), reversal: fmt(posted()?.reversalDate || next()) } }}</span>
        <a class="btn btn-white btn-sm" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: entryId }">{{ 'ledger.cutoff.entry' | translate }}</a>
        @if (posted()?.reversalEntryId; as rid) {
          <a class="btn btn-white btn-sm" routerLink="/ledger" [queryParams]="{ tab: 'entries', entry: rid }">{{ 'ledger.cutoff.reversal' | translate }}</a>
        }
        @if (canClose()) {
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="cancelPosted()"><app-icon name="undo" [size]="16" />{{ 'ledger.cutoff.cancel' | translate }}</button>
        }
      </div>
    }

    @for (t of types; track t) {
      <section class="card px-3 pb-4 pt-4">
        <div class="flex flex-wrap items-center gap-2 px-2 pb-3">
          <div class="me-auto min-w-0">
            <h3 class="card-title">{{ t }} · {{ ('ledger.cutoff.type.' + t) | translate }}</h3>
            <p class="card-desc">{{ ('ledger.cutoff.typeHint.' + t) | translate }}</p>
          </div>
          <span class="num text-[14px] font-semibold">{{ money(groupTotal(t)) }}</span>
          @if ((t === 'CCA' || t === 'PCA') && editable()) {
            <button type="button" class="btn btn-white btn-sm" (click)="addLine(t)"><app-icon name="add" [size]="16" />{{ 'ledger.cutoff.addLine' | translate }}</button>
          }
        </div>
        <div class="hscroll">
          <table class="ptable [&_td]:py-2.5">
            <thead><tr>
              <th>{{ 'ledger.cutoff.label' | translate }}</th>
              <th>{{ 'ledger.account' | translate }}</th>
              <th class="text-end">{{ 'ledger.cutoff.base' | translate }}</th>
              @if (withVat(t)) {
                <th>{{ 'ledger.vat.code' | translate }}</th>
                <th class="text-end">{{ 'ledger.vat.vat' | translate }}</th>
              }
              <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
            </tr></thead>
            <tbody>
              @for (r of rowsOf(t); track r.uid) {
                <tr>
                  <td class="min-w-56">
                    <input class="field" maxlength="255" [disabled]="!editable()" [ngModel]="r.label" (ngModelChange)="patch(r, { label: $event })"
                           [attr.aria-label]="'ledger.cutoff.label' | translate" />
                    @if (r.partnerName || r.sourceType) {
                      <div class="mt-1 text-[12px] text-secondary">@if (r.sourceType) { <span class="chip chip-neutral me-1">{{ source(r.sourceType) }}</span> }{{ r.partnerName || '' }}</div>
                    }
                  </td>
                  <td class="min-w-56">
                    <app-ledger-picker [items]="accountOptions()" [value]="r.accountId" (valueChange)="patch(r, { accountId: $event })"
                                       [disabled]="!editable()" [placeholder]="'ledger.cutoff.pickAccount' | translate" [ariaLabel]="'ledger.account' | translate" />
                  </td>
                  <td class="min-w-32">
                    <input type="number" step="0.01" min="0" class="field num text-end" [disabled]="!editable()"
                           [ngModel]="r.base" (ngModelChange)="patch(r, { base: +$event || 0 })" [attr.aria-label]="'ledger.cutoff.base' | translate" />
                  </td>
                  @if (withVat(t)) {
                    <td class="min-w-32">
                      <select class="field" [disabled]="!editable()" [ngModel]="r.vatCode ?? ''" (ngModelChange)="patch(r, { vatCode: $event || null })"
                              [attr.aria-label]="'ledger.vat.code' | translate">
                        <option value="">—</option>
                        @for (c of groups.vatCodes(); track c.code) { <option [value]="c.code">{{ groups.vatLabel(c.code) }}</option> }
                      </select>
                    </td>
                    <td class="t-num whitespace-nowrap">{{ money(vatOf(r)) }}</td>
                  }
                  <td class="text-end">
                    @if (editable()) {
                      <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="remove(r)" [attr.aria-label]="'ledger.cutoff.remove' | translate"><app-icon name="delete" [size]="16" /></button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td [attr.colspan]="withVat(t) ? 6 : 4" class="t-muted text-center">{{ 'ledger.cutoff.noLine' | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (!rows().length && !loading()) {
      <section class="card px-5 py-4">
        <app-empty-state icon="content_cut" [title]="'ledger.cutoff.emptyTitle' | translate" [text]="'ledger.cutoff.emptyText' | translate" />
      </section>
    }

    @if (editable() && canClose()) {
      <section class="card flex flex-wrap items-center gap-3 px-5 py-4">
        <div class="me-auto text-[13px]">
          {{ 'ledger.cutoff.summary' | translate: { n: validRows().length, date: fmt(date()) } }}
          <div class="text-[12px] text-secondary">{{ 'ledger.cutoff.reversalNote' | translate: { date: fmt(next()) } }}</div>
          @if (invalidCount()) { <div class="text-[12px] text-danger" role="alert">{{ 'ledger.cutoff.missingAccount' | translate: { n: invalidCount() } }}</div> }
        </div>
        <button type="button" class="btn btn-black" [disabled]="busy() || !validRows().length || invalidCount() > 0" (click)="post()">
          <app-icon name="task_alt" [size]="18" />{{ 'ledger.cutoff.post' | translate }}</button>
      </section>
    }
  `,
})
export class LedgerCutoffComponent implements OnInit {
  private api = inject(ClosingApi);
  private ledger = inject(LedgerApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  groups = inject(LedgerGroupsStore);

  readonly types = TYPES;

  date = signal(lastMonthEnd());
  rows = signal<Row[]>([]);
  posted = signal<PostedCutoff | null>(null);
  accountOptions = signal<PickerOption[]>([]);
  loading = signal(false);
  busy = signal(false);

  next = computed(() => nextDay(this.date()));
  /** Lines can be edited until the cut-off of the date is posted. */
  editable = computed(() => !this.posted()?.entryId);
  validRows = computed(() => this.rows().filter(r => r.base > 0));
  invalidCount = computed(() => this.validRows().filter(r => !r.accountId).length);

  canClose(): boolean { return this.state.hasAuthority('LEDGER_CLOSE'); }

  ngOnInit(): void {
    this.groups.ensure();
    const d = this.route.snapshot.queryParamMap.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) this.date.set(d);
    this.ledger.accounts().subscribe({
      next: list => this.accountOptions.set((list ?? []).filter(a => a.active).map(a => ({ id: a.id, code: a.code, label: a.name }))),
      error: () => undefined,
    });
    this.load();
  }

  setDate(d: string): void {
    if (!d) return;
    this.date.set(d);
    this.load();
  }

  load(): void {
    const date = this.date();
    this.loading.set(true);
    forkJoin({
      proposals: this.api.cutoffProposals(date).pipe(catchError(e => { this.fail(e); return of(null); })),
      posted: this.api.cutoff(date).pipe(catchError(() => of(null))),
    }).subscribe(r => {
      this.loading.set(false);
      this.posted.set(r.posted);
      const p = r.proposals;
      const codes = this.groups.vatCodes();
      const toRows = (type: CutoffType, list: CutoffItem[] | null | undefined): Row[] => (list ?? []).map(i => {
        const base = Number(i.base) || 0;
        const vat = Number(i.vat) || 0;
        const vatCode = i.vatCode || (WITH_VAT.has(type) && base && vat ? vatCodeForRate(codes, vat / base) : null);
        return {
          uid: ++nextUid, type, accountId: i.accountId ?? null, partnerId: i.partnerId, partnerName: i.partnerName,
          label: i.label ?? '', base, vatCode, sourceType: i.sourceType, sourceId: i.sourceId,
        };
      });
      this.rows.set(p ? [...toRows('FNP', p.fnp), ...toRows('FAE', p.fae), ...toRows('CCA', p.cca), ...toRows('PCA', p.pca),
        ...toRows('PAY', p.pay), ...toRows('SOC', p.soc)] : []);
    });
  }

  withVat(t: CutoffType): boolean { return WITH_VAT.has(t); }
  rowsOf(t: CutoffType): Row[] { return this.rows().filter(r => r.type === t); }

  vatOf(r: Row): number {
    return WITH_VAT.has(r.type) ? round2(r.base * vatFraction(this.groups.vatCodes(), r.vatCode)) : 0;
  }

  groupTotal(t: CutoffType): number {
    return round2(this.rowsOf(t).reduce((s, r) => s + r.base + this.vatOf(r), 0));
  }

  patch(r: Row, change: Partial<Row>): void {
    this.rows.update(list => list.map(x => (x.uid === r.uid ? { ...x, ...change } : x)));
  }

  remove(r: Row): void {
    this.rows.update(list => list.filter(x => x.uid !== r.uid));
  }

  addLine(type: CutoffType): void {
    this.rows.update(list => [...list, { uid: ++nextUid, type, accountId: null, label: '', base: 0, vatCode: null }]);
  }

  async post(): Promise<void> {
    const rows = this.validRows();
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.cutoff.postTitle', { date: this.fmt(this.date()) }),
      message: this.i18n.t('ledger.cutoff.postText', { n: rows.length, date: this.fmt(this.date()), reversal: this.fmt(this.next()) }),
      confirmLabel: this.i18n.t('ledger.cutoff.post'),
    });
    if (!ok) return;
    const lines: CutoffLineRequest[] = rows.map(r => {
      const l: CutoffLineRequest = { type: r.type, accountId: r.accountId!, base: round2(r.base), label: r.label.trim() || this.i18n.t('ledger.cutoff.type.' + r.type) };
      if (r.partnerId) l.partnerId = r.partnerId;
      if (WITH_VAT.has(r.type) && r.vatCode) l.vatCode = r.vatCode;
      if (r.sourceType) l.sourceType = r.sourceType;
      if (r.sourceId) l.sourceId = r.sourceId;
      return l;
    });
    this.busy.set(true);
    this.api.postCutoff(this.date(), lines).subscribe({
      next: () => { this.busy.set(false); this.toast.show(this.i18n.t('ledger.cutoff.posted'), { type: 'success' }); this.load(); },
      error: e => this.fail(e),
    });
  }

  async cancelPosted(): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.cutoff.cancelTitle'),
      message: this.i18n.t('ledger.closing.reverseText'),
      confirmLabel: this.i18n.t('ledger.cutoff.cancel'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.deleteCutoff(this.date()).subscribe({
      next: () => { this.busy.set(false); this.load(); },
      error: e => this.fail(e),
    });
  }

  money(v: number | null | undefined): string { return formatMoney(v); }
  source(s: string | null | undefined): string { return sourceLabel(this.i18n, s); }
  fmt(iso: string | null | undefined): string { return iso ? shortDate(iso) : '—'; }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.closing.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The proposals and the posted state of the date are read, nothing is being saved. */
  private async settled(): Promise<void> {
    for (let waited = 0; (this.loading() || this.busy()) && waited < 6000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private mayClose(): void {
    if (!this.canClose()) throw new VoiceError('nx.tgc.voice.readOnly');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Cut-off for last month": the cut-off date becomes the period's last day. */
    'ledgerClose.cutoff.date': when => {
      const p = when as VoicePeriod;
      const end = new Date(p.to);
      // A period that ends at midnight ends the day before ("last month" stops on the 1st at 00:00).
      if (end.getHours() + end.getMinutes() + end.getSeconds() + end.getMilliseconds() === 0 && end > p.from) end.setDate(end.getDate() - 1);
      this.setDate(isoDay(end));
    },
    /** "Add a prepaid expense line": a blank CCA or PCA line; the label, the account and the amount are typed. */
    'ledgerClose.cutoff.addLine': async type => {
      await this.settled();
      if (!this.editable()) throw new VoiceError('nx.tgc.voice.cutoffPosted');
      this.addLine(type === 'PCA' ? 'PCA' : 'CCA');
    },
    'ledgerClose.cutoff.post': async () => {
      await this.settled();
      this.mayClose();
      if (!this.editable()) throw new VoiceError('nx.tgc.voice.cutoffPosted');
      if (!this.validRows().length) throw new VoiceError('nx.tgc.voice.cutoffEmpty');
      if (this.invalidCount() > 0) throw new VoiceError('ledger.cutoff.missingAccount', { n: this.invalidCount() });
      await this.post();
    },
    'ledgerClose.cutoff.cancel': async () => {
      await this.settled();
      this.mayClose();
      if (this.editable()) throw new VoiceError('nx.tgc.voice.cutoffNotPosted');
      await this.cancelPosted();
    },
  }));
}
