import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { InboundApi } from '../../services/domains/inbound.service';
import {
  BANK_CODES, BankAccount, BankApi, BankCode, BankImport, ImportResult,
} from '../../services/domains/bank.service';
import { formatMoney, maskAccountNumber, shortDate } from '../../shared/bank.util';
import { IconComponent } from '../../kit/icon.component';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { amountTone, bankLabel, errorDetail } from './bank-labels';

interface AccountForm {
  id?: string;
  name: string;
  bank: BankCode | null;
  accountNumber: string;
  currency: string;
  openingBalance: number | null;
  openingDate: string;
  active: boolean;
}

/**
 * Bank → Accounts: the company's bank accounts, statement imports (CSV, Excel, PDF or a picture)
 * and the history of what was imported into each.
 * Logic carried over from bento-crm. "Add account" is the page's action button.
 */
@Component({
  selector: 'app-bank-accounts',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, IconComponent, DialogComponent, EmptyStateComponent],
  template: `
    @if (statementsAddress()) {
      <p class="tile flex flex-wrap items-center gap-x-1.5 gap-y-1 px-4 py-3 text-[13px]" role="note">
        <app-icon name="alternate_email" [size]="18" />
        <span>{{ 'bank.accounts.inboxHint' | translate }}</span>
        <span class="break-all font-semibold">{{ statementsAddress() }}</span>
      </p>
    }

    <section class="card px-3 py-4">
      <h2 class="card-title px-2">{{ 'bank.accounts.title' | translate }}</h2>
      <div class="hscroll mt-1">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'bank.accounts.name' | translate }}</th>
            <th class="hidden min-[768px]:table-cell">{{ 'bank.accounts.number' | translate }}</th>
            <th class="text-end">{{ 'bank.accounts.balance' | translate }}</th>
            <th class="hidden min-[1024px]:table-cell">{{ 'bank.accounts.lastLine' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'bank.accounts.toReconcile' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (a of accounts(); track a.id) {
              <tr>
                <td><div class="font-medium">{{ a.name }}
                    @if (!a.active) { <span class="chip chip-neutral ms-1">{{ 'bank.accounts.inactive' | translate }}</span> }</div>
                  <div class="text-[12px] text-secondary">{{ bank(a.bank) }} · {{ a.currency || 'MAD' }}<span class="num min-[768px]:hidden"> · {{ mask(a.accountNumber) }}</span></div></td>
                <td class="t-muted num hidden whitespace-nowrap min-[768px]:table-cell">{{ mask(a.accountNumber) }}</td>
                <td class="t-num whitespace-nowrap" [class]="tone(a.balance)">{{ money(a.balance, a.currency) }}</td>
                <td class="t-muted num hidden whitespace-nowrap min-[1024px]:table-cell">{{ date(a.lastTransactionDate) }}</td>
                <td class="t-num hidden min-[768px]:table-cell">{{ a.unmatched ?? 0 }}</td>
                <td class="whitespace-nowrap text-end">
                  <div class="inline-flex flex-wrap items-center justify-end gap-1">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="showStatements(a.id)">{{ 'bank.accounts.statements' | translate }}</button>
                    @if (canWrite()) {
                      <button type="button" class="btn btn-black btn-sm" (click)="openImport(a)"><app-icon name="upload" [size]="16" />{{ 'bank.accounts.import' | translate }}</button>
                      <button type="button" class="btn btn-white btn-sm" (click)="openForm(a)">{{ 'bank.edit' | translate }}</button>
                      <button type="button" class="btn btn-white btn-sm text-danger" [disabled]="busy()" (click)="remove(a)">{{ 'bank.delete' | translate }}</button>
                    }
                  </div>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6">
                <app-empty-state icon="account_balance" [title]="'bank.cash.noAccountsTitle' | translate" [text]="'bank.cash.noAccountsText' | translate" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <!-- Statement history -->
    <section class="card px-3 py-4">
      <div class="flex flex-wrap items-center gap-3 px-2 pb-2">
        <h3 class="card-title me-auto">{{ 'bank.accounts.history' | translate }}</h3>
        <select class="field w-auto max-w-full" [ngModel]="historyAccount()" (ngModelChange)="showStatements($event)" [attr.aria-label]="'bank.tx.account' | translate">
          <option [ngValue]="null">{{ 'bank.tx.allAccounts' | translate }}</option>
          @for (a of accounts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }
        </select>
      </div>
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'bank.accounts.period' | translate }}</th>
            <th>{{ 'bank.tx.account' | translate }}</th>
            <th>{{ 'bank.accounts.format' | translate }}</th>
            <th class="text-end">{{ 'bank.accounts.imported' | translate }}</th>
            <th class="hidden text-end min-[768px]:table-cell">{{ 'bank.accounts.skipped' | translate }}</th>
            <th>{{ 'bank.accounts.check' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (s of statements(); track s.id) {
              <tr>
                <td class="whitespace-nowrap"><span class="num">{{ date(s.periodStart) }} → {{ date(s.periodEnd) }}</span>
                  <div class="text-[12px] text-secondary">{{ 'bank.accounts.importedOn' | translate: { date: date(s.createdAt) } }}<span class="min-[768px]:hidden"> · {{ accountName(s.bankAccountId) }}</span></div></td>
                <td class="t-muted">{{ accountName(s.bankAccountId) }}</td>
                <td class="t-muted hidden whitespace-nowrap min-[1024px]:table-cell">{{ (s.format || '—').toUpperCase() }}@if (s.parser) { · {{ s.parser }} }</td>
                <td class="t-num">{{ s.rowsImported }}</td>
                <td class="t-num t-muted">{{ s.rowsSkipped }}</td>
                <td>
                  @if (s.balanceMismatch) {
                    <span class="chip chip-neutral text-conf-mid"><app-icon name="warning" [size]="12" />{{ 'bank.accounts.mismatch' | translate }}</span>
                  } @else {
                    <span class="chip chip-pos">{{ 'bank.accounts.balanced' | translate }}</span>
                  }
                </td>
                <td class="text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-sm text-danger" [disabled]="busy()" (click)="removeStatement(s)">{{ 'bank.delete' | translate }}</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="t-muted text-center">{{ 'bank.accounts.noStatements' | translate }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    <!-- Create / edit -->
    <app-dialog [open]="!!form()" [title]="(form()?.id ? 'bank.accounts.editTitle' : 'bank.accounts.add') | translate" [width]="640" [closeLabel]="'bank.cancel' | translate" (closed)="form.set(null)">
      @if (form(); as f) {
        <div class="card p-4">
          <fieldset class="m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-0 min-[640px]:grid-cols-2" [disabled]="busy()">
            <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'bank.accounts.name' | translate }}</span>
              <input class="field" maxlength="120" [(ngModel)]="f.name" [placeholder]="'bank.accounts.namePlaceholder' | translate" /></label>
            <label><span class="field-label">{{ 'bank.accounts.bank' | translate }}</span>
              <select class="field" [(ngModel)]="f.bank">
                <option [ngValue]="null">—</option>
                @for (b of banks; track b) { <option [ngValue]="b">{{ bank(b) }}</option> }
              </select></label>
            <label><span class="field-label">{{ 'bank.accounts.currency' | translate }}</span>
              <input class="field uppercase" maxlength="3" [(ngModel)]="f.currency" /></label>
            <label class="min-[640px]:col-span-2"><span class="field-label">{{ 'bank.accounts.rib' | translate }}</span>
              <input class="field num" maxlength="40" inputmode="numeric" [(ngModel)]="f.accountNumber" />
              <span class="mt-1 block text-[12px] text-secondary">{{ 'bank.accounts.ribHint' | translate }}</span></label>
            <label><span class="field-label">{{ 'bank.accounts.openingBalance' | translate }}</span>
              <input type="number" step="0.01" class="field num" [(ngModel)]="f.openingBalance" /></label>
            <label><span class="field-label">{{ 'bank.accounts.openingDate' | translate }}</span>
              <input type="date" class="field num" [(ngModel)]="f.openingDate" /></label>
            <label class="flex items-center gap-2 text-[13px] min-[640px]:col-span-2">
              <input type="checkbox" class="accent-black" [(ngModel)]="f.active" />
              <span>{{ 'bank.accounts.active' | translate }}</span>
            </label>
          </fieldset>
        </div>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'bank.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim() || !f.accountNumber.trim()" (click)="save(f)">{{ 'bank.save' | translate }}</button>
        </div>
      }
    </app-dialog>

    <!-- Import a statement -->
    <app-dialog [open]="!!importFor()" [title]="'bank.accounts.importTitle' | translate" [subtitle]="importSubtitle()" [width]="520" [closeLabel]="'bank.close' | translate" (closed)="closeImport()">
      @if (importFor(); as a) {
        @if (importResult(); as r) {
          <div class="card grid gap-3 p-4">
            <p class="rounded-[12px] bg-primary-wash px-3 py-2.5 text-[13px]" role="status">{{ 'bank.accounts.importDone' | translate }}</p>
            <dl class="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
              <dt class="text-secondary">{{ 'bank.accounts.period' | translate }}</dt>
              <dd class="num m-0">{{ date(r.importSummary.periodStart) }} → {{ date(r.importSummary.periodEnd) }}</dd>
              <dt class="text-secondary">{{ 'bank.accounts.linesImported' | translate }}</dt><dd class="num m-0">{{ r.importSummary.rowsImported }}</dd>
              <dt class="text-secondary">{{ 'bank.accounts.linesSkipped' | translate }}</dt><dd class="num m-0">{{ r.importSummary.rowsSkipped }}</dd>
              <dt class="text-secondary">{{ 'bank.accounts.autoMatched' | translate }}</dt><dd class="num m-0">{{ r.autoMatched }}</dd>
            </dl>
            @if (r.importSummary.balanceMismatch) {
              <p class="flex items-start gap-2 rounded-[12px] bg-tile px-3 py-2.5 text-[13px] text-conf-mid" role="alert"><app-icon name="warning" [size]="16" /><span>{{ 'bank.accounts.mismatchWarning' | translate }}</span></p>
            }
          </div>
          <div class="mt-4 flex justify-end">
            <button type="button" class="btn btn-black" (click)="closeImport()">{{ 'bank.close' | translate }}</button>
          </div>
        } @else {
          <div class="card grid gap-2 p-4">
            <label><span class="field-label">{{ 'bank.accounts.file' | translate }}</span>
              <input type="file" class="field h-auto py-2.5" accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf,image/*"
                     (change)="onPick($event)" /></label>
            <p class="text-[12px] text-secondary">{{ 'bank.accounts.importHint' | translate }}</p>
          </div>
          <div class="mt-4 flex justify-end gap-1">
            <button type="button" class="btn btn-white" (click)="closeImport()">{{ 'bank.cancel' | translate }}</button>
            <button type="button" class="btn btn-black" [disabled]="busy() || !importFile()" (click)="upload(a)">{{ (busy() ? 'bank.accounts.reading' : 'bank.accounts.import') | translate }}</button>
          </div>
        }
      }
    </app-dialog>
  `,
})
export class BankAccountsComponent implements OnInit {
  private api = inject(BankApi);
  private inbound = inject(InboundApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly banks = BANK_CODES;

  accounts = signal<BankAccount[]>([]);
  statements = signal<BankImport[]>([]);
  historyAccount = signal<string | null>(null);
  statementsAddress = signal<string | null>(null);
  busy = signal(false);
  form = signal<AccountForm | null>(null);
  importFor = signal<BankAccount | null>(null);
  importFile = signal<File | null>(null);
  importResult = signal<ImportResult | null>(null);

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.load();
    this.loadStatements();
    // Only shown when this user may read the inbox settings; otherwise silently left out.
    this.inbound.settings().subscribe({
      next: s => {
        const box = (s?.mailboxes ?? []).find(m => m.kind === 'BANK_STATEMENTS' && m.active !== false);
        this.statementsAddress.set(box?.address ?? null);
      },
      error: () => this.statementsAddress.set(null),
    });
  }

  load(): void {
    this.api.accounts().subscribe({ next: a => this.accounts.set(a ?? []), error: e => this.fail(e) });
  }

  loadStatements(): void {
    this.api.statements(this.historyAccount()).subscribe({ next: s => this.statements.set(s ?? []), error: e => this.fail(e) });
  }

  showStatements(accountId: string | null): void {
    this.historyAccount.set(accountId);
    this.loadStatements();
  }

  // Account form
  openForm(a?: BankAccount): void {
    this.form.set(a ? {
      id: a.id, name: a.name, bank: a.bank ?? null, accountNumber: a.accountNumber, currency: a.currency || 'MAD',
      openingBalance: a.openingBalance ?? null, openingDate: a.openingDate ?? '', active: a.active,
    } : { name: '', bank: null, accountNumber: '', currency: 'MAD', openingBalance: null, openingDate: '', active: true });
  }

  save(f: AccountForm): void {
    this.busy.set(true);
    this.api.saveAccount({
      name: f.name.trim(), bank: f.bank, accountNumber: f.accountNumber.trim(),
      currency: (f.currency || 'MAD').trim().toUpperCase(), openingBalance: f.openingBalance,
      openingDate: f.openingDate || null, active: f.active,
    }, f.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t('bank.accounts.saved'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(a: BankAccount): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('bank.accounts.confirmDelete', { name: a.name }), danger: true }))) return;
    this.busy.set(true);
    this.api.deleteAccount(a.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('bank.accounts.deleted'), { type: 'success' });
        if (this.historyAccount() === a.id) this.historyAccount.set(null);
        this.load();
        this.loadStatements();
      },
      error: e => this.fail(e),
    });
  }

  // Import
  openImport(a: BankAccount): void {
    this.importFor.set(a);
    this.importFile.set(null);
    this.importResult.set(null);
  }

  closeImport(): void {
    this.importFor.set(null);
    this.importFile.set(null);
    this.importResult.set(null);
  }

  onPick(event: Event): void {
    this.importFile.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  upload(a: BankAccount): void {
    const file = this.importFile();
    if (!file) return;
    this.busy.set(true);
    this.api.uploadStatement(a.id, file).subscribe({
      next: r => {
        this.busy.set(false);
        this.importResult.set(r);
        this.load();
        this.historyAccount.set(a.id);
        this.loadStatements();
      },
      error: e => this.fail(e),
    });
  }

  async removeStatement(s: BankImport): Promise<void> {
    if (!(await this.confirm.ask({
      title: this.i18n.t('bank.accounts.confirmDeleteStatement'),
      message: this.i18n.t('bank.accounts.confirmDeleteStatementText', { n: s.rowsImported }),
      danger: true,
    }))) return;
    this.busy.set(true);
    this.api.deleteStatement(s.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('bank.accounts.statementDeleted'), { type: 'success' });
        this.load();
        this.loadStatements();
      },
      error: e => this.fail(e),
    });
  }

  // Display
  accountName(id: string): string {
    return this.accounts().find(a => a.id === id)?.name ?? '—';
  }

  money(v: number | null | undefined, currency?: string | null): string { return formatMoney(v, currency); }
  mask(n: string | null | undefined): string { return maskAccountNumber(n); }
  date(iso: string | null | undefined): string { return shortDate(iso); }
  bank(b: string | null | undefined): string { return bankLabel(this.i18n, b); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  tone(v: number | null | undefined): string { return amountTone(v); }
  importSubtitle(): string {
    const a = this.importFor();
    return a ? `${a.name} · ${this.mask(a.accountNumber)}` : '';
  }

  // Voice commands of this tab (voice/commands/bank.commands.ts) act through these.
  private async accountNamed(spoken: unknown): Promise<BankAccount> {
    for (let waited = 0; !this.accounts().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const wanted = normalize(String(spoken));
    const hit = this.accounts().find(a => normalize(a.name) === wanted) ?? this.accounts().find(a => normalize(a.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'bank.accounts.add': name => {
      this.openForm();
      if (name) this.form.update(f => (f ? { ...f, name: String(name) } : f));
    },
    'bank.accounts.edit': async name => this.openForm(await this.accountNamed(name)),
    'bank.accounts.delete': async name => this.remove(await this.accountNamed(name)),
    'bank.accounts.import': async name => {
      if (name) { this.openImport(await this.accountNamed(name)); return; }
      for (let waited = 0; !this.accounts().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
      const active = this.accounts().filter(a => a.active);
      if (active.length !== 1) throw new VoiceError('nx.tbk.voice.whichAccount');
      this.openImport(active[0]);
    },
    'bank.accounts.statements': async name => this.showStatements(name ? (await this.accountNamed(name)).id : null),
  }));
}
