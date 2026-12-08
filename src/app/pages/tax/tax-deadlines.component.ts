import { Component, DestroyRef, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import {
  DEADLINE_STATUSES, DeadlineStatus, DeadlineUpdate, TaxApi, TaxDeadline, TaxKind, TaxProfile,
} from '../../services/domains/tax.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { RangePreset, daysLeft, deadlineRange, groupByMonth, isoDate, monthLabel } from '../../shared/practice.util';
import { errorDetail } from '../bank/bank-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

/** "" is everyone, COMPANY the organization's own deadlines, anything else a client's id. */
const COMPANY = 'COMPANY';

interface DoneForm {
  deadline: TaxDeadline;
  amount: number | null;
  note: string;
}

/**
 * Tax calendar → Deadlines: what is due, month by month, for the company and its clients, with
 * "done" (and what was paid), "not applicable" and "reopen".
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-tax-deadlines',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, IconComponent, EmptyStateComponent],
  template: `
    <section class="card grid grid-cols-2 gap-2 px-5 py-4 min-[640px]:flex min-[640px]:flex-wrap min-[640px]:items-end">
      <label class="block min-w-0 min-[640px]:w-[220px]"><span class="field-label">{{ 'tax.filter.who' | translate }}</span>
        <select class="field" [ngModel]="who()" (ngModelChange)="who.set($event); load()">
          <option value="">{{ 'tax.filter.everyone' | translate }}</option>
          <option [value]="company">{{ 'tax.ourCompany' | translate }}</option>
          @for (p of clientProfiles(); track p.id) { <option [value]="p.partnerId">{{ p.partnerName || '—' }}</option> }
        </select></label>
      <label class="block min-w-0 min-[640px]:w-[200px]"><span class="field-label">{{ 'tax.filter.status' | translate }}</span>
        <select class="field" [ngModel]="status()" (ngModelChange)="status.set($event); load()">
          <option value="">{{ 'tax.filter.allStatuses' | translate }}</option>
          @for (s of statuses; track s) { <option [value]="s">{{ ('tax.status.' + s) | translate }}</option> }
        </select></label>
      <label class="col-span-2 block min-w-0 min-[640px]:w-[240px]"><span class="field-label">{{ 'tax.filter.period' | translate }}</span>
        <select class="field" [ngModel]="range()" (ngModelChange)="range.set($event); load()">
          <option value="default">{{ 'tax.filter.rangeDefault' | translate }}</option>
          <option value="next12">{{ 'tax.filter.rangeNext12' | translate }}</option>
        </select></label>
      @if (overdueCount() > 0) {
        <span class="chip chip-neg col-span-2 justify-self-start min-[640px]:mb-[11px] min-[640px]:ms-auto"><app-icon name="warning" [size]="14" />{{ 'tax.overdueCount' | translate: { n: overdueCount() } }}</span>
      }
    </section>

    @if (loading() && !deadlines().length) {
      <section class="card px-5 py-4" role="status">
        <p class="text-[13px] text-secondary">{{ 'bank.loading' | translate }}</p>
        <div class="skeleton mt-3 h-24 w-full"></div>
      </section>
    } @else if (profilesLoaded() && !profiles().length) {
      <section class="card px-5 py-4">
        <app-empty-state icon="event" [title]="'tax.deadlines.noProfileTitle' | translate" [text]="'tax.deadlines.noProfileText' | translate">
          <button type="button" class="btn btn-black btn-sm" (click)="setup.emit()"><app-icon name="tune" [size]="16" />{{ 'tax.deadlines.setUp' | translate }}</button>
        </app-empty-state>
      </section>
    } @else {
      @for (g of groups(); track g.month) {
        <section class="card px-3 py-4">
          <h2 class="card-title px-2 pb-1">{{ month(g.month) }}</h2>
          <div class="hscroll">
            <table class="ptable min-[1024px]:table-fixed">
              <thead><tr>
                <th class="min-[1024px]:w-1/4">{{ 'tax.col.declaration' | translate }}</th>
                <th class="hidden min-[768px]:table-cell">{{ 'tax.col.for' | translate }}</th>
                <th class="min-[1024px]:w-40">{{ 'tax.col.due' | translate }}</th>
                <th class="hidden min-[640px]:table-cell min-[1024px]:w-32">{{ 'tax.col.status' | translate }}</th>
                <th class="hidden text-end min-[1024px]:table-cell min-[1024px]:w-36">{{ 'tax.col.amount' | translate }}</th>
                <th class="min-[1024px]:w-72"><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
              </tr></thead>
              <tbody>
                @for (d of g.items; track d.id) {
                  <tr [class.bg-neg-bg/30]="d.overdue">
                    <td class="min-w-0">
                      <div class="font-medium">{{ ('tax.kind.' + d.kind) | translate }}</div>
                      <div class="text-[12px] text-secondary">{{ d.periodLabel }}<span class="min-[768px]:hidden"> · {{ d.partnerName || ('tax.ourCompany' | translate) }}</span></div>
                      <div class="mt-1 min-[640px]:hidden"><span class="chip" [class]="statusBadge(d)">{{ statusLabel(d) | translate }}</span></div>
                      @if (d.note) { <div class="max-w-56 truncate text-[12px] text-secondary" [title]="d.note">{{ d.note }}</div> }
                    </td>
                    <td class="hidden max-w-48 truncate min-[768px]:table-cell">
                      @if (d.partnerId) { {{ d.partnerName || '—' }} } @else { <span class="text-secondary">{{ 'tax.ourCompany' | translate }}</span> }
                    </td>
                    <td class="whitespace-nowrap">
                      <div class="num">{{ date(d.dueDate) }}</div>
                      @if (d.status === 'TODO') {
                        <div class="text-[12px]" [class]="d.overdue ? 'font-medium text-danger' : 'text-secondary'">{{ left(d).key | translate: { n: left(d).n } }}</div>
                      } @else if (d.doneAt) {
                        <div class="text-[12px] text-secondary">{{ 'tax.doneOn' | translate: { date: date(d.doneAt) } }}</div>
                      }
                    </td>
                    <td class="hidden min-[640px]:table-cell"><span class="chip" [class]="statusBadge(d)">{{ statusLabel(d) | translate }}</span></td>
                    <td class="t-num hidden whitespace-nowrap min-[1024px]:table-cell">{{ d.amount !== null && d.amount !== undefined ? money(d.amount) : '—' }}</td>
                    <td class="whitespace-nowrap text-end">
                      @if (canWrite()) {
                        <span class="inline-flex gap-1">
                          @if (d.status === 'TODO') {
                            <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="openDone(d)" [attr.aria-label]="'tax.markDone' | translate">
                              <app-icon name="check" [size]="16" /><span class="hidden min-[640px]:inline">{{ 'tax.markDone' | translate }}</span></button>
                            <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="setStatus(d, 'NOT_APPLICABLE')" [attr.aria-label]="'tax.notApplicable' | translate" [title]="'tax.notApplicable' | translate">
                              <app-icon name="block" [size]="16" /><span class="hidden min-[1024px]:inline">{{ 'tax.notApplicable' | translate }}</span></button>
                          } @else {
                            <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="setStatus(d, 'TODO')" [attr.aria-label]="'tax.reopen' | translate">
                              <app-icon name="undo" [size]="16" /><span class="hidden min-[640px]:inline">{{ 'tax.reopen' | translate }}</span></button>
                          }
                        </span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @empty {
        <section class="card px-5 py-4">
          <app-empty-state icon="event_available" [title]="'tax.deadlines.emptyTitle' | translate" [text]="'tax.deadlines.emptyText' | translate" />
        </section>
      }
    }

    @if (doneForm(); as f) {
      <app-dialog [open]="true" [title]="'tax.doneTitle' | translate" [width]="520" [closeLabel]="'bank.cancel' | translate"
        [subtitle]="(('tax.kind.' + f.deadline.kind) | translate) + ' · ' + f.deadline.periodLabel + ' · ' + (f.deadline.partnerName || ('tax.ourCompany' | translate))"
        (closed)="doneForm.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'tax.amountPaid' | translate }}</span>
            <input type="number" min="0" step="0.01" class="field num" [(ngModel)]="f.amount" />
            <span class="mt-1 block text-[12px] text-secondary">{{ 'tax.amountHint' | translate }}</span></label>
          <label class="block"><span class="field-label">{{ 'tax.note' | translate }}</span>
            <textarea class="field" rows="3" maxlength="500" [(ngModel)]="f.note" [placeholder]="'tax.notePlaceholder' | translate"></textarea></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="doneForm.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || (f.amount !== null && f.amount < 0)" (click)="saveDone(f)"><app-icon name="check" [size]="18" />{{ 'tax.markDone' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class TaxDeadlinesComponent implements OnInit {
  private api = inject(TaxApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);

  /** Asks the page to open the Profiles tab (no profile yet). */
  setup = output<void>();

  readonly statuses = DEADLINE_STATUSES;
  readonly company = COMPANY;

  deadlines = signal<TaxDeadline[]>([]);
  profiles = signal<TaxProfile[]>([]);
  profilesLoaded = signal(false);
  loading = signal(false);
  busy = signal(false);
  who = signal('');
  status = signal<DeadlineStatus | ''>('');
  range = signal<RangePreset>('default');
  doneForm = signal<DoneForm | null>(null);

  private readonly today = isoDate(new Date());

  clientProfiles = computed(() => this.profiles().filter(p => !!p.partnerId)
    .sort((a, b) => (a.partnerName ?? '').localeCompare(b.partnerName ?? '')));
  groups = computed(() => groupByMonth(this.deadlines(), d => d.dueDate));
  overdueCount = computed(() => this.deadlines().filter(d => d.overdue).length);

  canWrite(): boolean { return this.state.hasAuthority('INVOICES_WRITE') || this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.api.profiles().subscribe({
      next: p => { this.profiles.set(p ?? []); this.profilesLoaded.set(true); },
      error: () => this.profilesLoaded.set(true),
    });
    this.load();
  }

  load(): void {
    const { from, to } = deadlineRange(this.range(), this.today);
    const who = this.who();
    this.loading.set(true);
    this.api.deadlines({
      from, to,
      companyOnly: who === COMPANY,
      partnerId: who && who !== COMPANY ? who : null,
      status: this.status() || null,
    }).subscribe({
      next: d => { this.deadlines.set(d ?? []); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  openDone(d: TaxDeadline): void {
    this.doneForm.set({ deadline: d, amount: d.amount ?? null, note: d.note ?? '' });
  }

  saveDone(f: DoneForm): void {
    const body: DeadlineUpdate = { status: 'DONE' };
    if (f.amount !== null && f.amount !== undefined && String(f.amount) !== '') body.amount = Number(f.amount);
    if (f.note.trim() || f.deadline.note) body.note = f.note.trim();
    this.update(f.deadline, body, 'tax.markedDone');
  }

  setStatus(d: TaxDeadline, status: DeadlineStatus): void {
    this.update(d, { status }, status === 'TODO' ? 'tax.reopened' : 'tax.markedNotApplicable');
  }

  private update(d: TaxDeadline, body: DeadlineUpdate, messageKey: string): void {
    this.busy.set(true);
    this.api.updateDeadline(d.id, body).subscribe({
      next: updated => {
        this.busy.set(false);
        this.doneForm.set(null);
        this.toast.show(this.i18n.t(messageKey), { type: 'success' });
        // Keep the row in place (unless a status filter now excludes it).
        const filter = this.status();
        this.deadlines.update(rows => rows
          .map(r => (r.id === updated.id ? updated : r))
          .filter(r => !filter || r.status === filter));
      },
      error: e => this.fail(e),
    });
  }

  // Display
  left(d: TaxDeadline) { return daysLeft(d.dueDate, this.today); }

  statusLabel(d: TaxDeadline): string {
    return d.status === 'TODO' && d.overdue ? 'tax.status.OVERDUE' : `tax.status.${d.status}`;
  }

  statusBadge(d: TaxDeadline): string {
    if (d.status === 'DONE') return 'chip-pos';
    if (d.status === 'NOT_APPLICABLE') return 'chip-neutral';
    return d.overdue ? 'chip-neg' : 'chip-neutral text-conf-mid';
  }

  month(m: string): string { return monthLabel(m, this.i18n.currentLang()); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  money(v: number | null | undefined): string { return formatMoney(v); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private async settled(): Promise<void> {
    await new Promise(r => setTimeout(r, 0));
    for (let waited = 0; (this.loading() || !this.profilesLoaded()) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private needWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tat.voice.notAllowed');
  }
  /**
   * The deadline a sentence means: the earliest one of that kind in the given state among those listed;
   * for a named client when a name is said, otherwise the company's own first.
   */
  private async pick(kind: unknown, open: boolean, name: unknown): Promise<TaxDeadline> {
    await this.settled();
    const wanted = name ? normalize(String(name)) : '';
    const rows = this.deadlines()
      .filter(d => d.kind === (kind as TaxKind) && (d.status === 'TODO') === open)
      .filter(d => !wanted || normalize(d.partnerName ?? '').includes(wanted))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const hit = wanted ? rows[0] : rows.find(d => !d.partnerId) ?? rows[0];
    if (!hit) throw new VoiceError(wanted ? 'nx.voice.notFound' : 'nx.tat.voice.noDeadline', { name: String(name ?? '') });
    return hit;
  }

  // Voice commands of this tab (voice/commands/assets.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Mark the VAT return as filed": saved as the dialog's own button does, keeping the amount and note it already has. */
    'tax.deadline.done': async (kind, name) => {
      this.needWrite();
      const d = await this.pick(kind, true, name);
      this.saveDone({ deadline: d, amount: d.amount ?? null, note: d.note ?? '' });
    },
    /** "Mark the VAT return as paid, 12000": done, with the amount paid. */
    'tax.deadline.paid': async (kind, amount, name) => {
      this.needWrite();
      const paid = Number(amount);
      if (!(paid >= 0)) throw new VoiceError('nx.tat.voice.badAmount');
      const d = await this.pick(kind, true, name);
      this.saveDone({ deadline: d, amount: paid, note: d.note ?? '' });
    },
    /** Opens the "done" dialog so the amount and note can be typed. */
    'tax.deadline.form': async (kind, name) => { this.needWrite(); this.openDone(await this.pick(kind, true, name)); },
    'tax.deadline.notApplicable': async (kind, name) => { this.needWrite(); this.setStatus(await this.pick(kind, true, name), 'NOT_APPLICABLE'); },
    'tax.deadline.reopen': async (kind, name) => { this.needWrite(); this.setStatus(await this.pick(kind, false, name), 'TODO'); },
    'tax.filter.status': status => {
      const s = String(status ?? '');
      this.status.set(this.statuses.includes(s as DeadlineStatus) ? (s as DeadlineStatus) : '');
      this.load();
    },
    /** "" everyone, COMPANY the company, otherwise a client's name. */
    'tax.filter.who': async who => {
      const said = String(who ?? '');
      if (said === '' || said === COMPANY) { this.who.set(said); this.load(); return; }
      await this.settled();
      const wanted = normalize(said);
      const list = this.clientProfiles();
      const hit = list.find(p => normalize(p.partnerName ?? '') === wanted) ?? list.find(p => normalize(p.partnerName ?? '').includes(wanted));
      if (!hit?.partnerId) throw new VoiceError('nx.voice.notFound', { name: said });
      this.who.set(hit.partnerId);
      this.load();
    },
    'tax.filter.range': range => { this.range.set(range === 'next12' ? 'next12' : 'default'); this.load(); },
    'tax.filter.clear': () => { this.who.set(''); this.status.set(''); this.range.set('default'); this.load(); },
  }));
}
