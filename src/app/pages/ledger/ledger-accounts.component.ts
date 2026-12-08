import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LedgerAccount, LedgerApi } from '../../services/domains/ledger.service';
import { isValidAccountCode, matchesAccount } from '../../shared/ledger.util';
import { ACCOUNT_CLASSES, balanceText, errorDetail } from './ledger-labels';
import { DialogComponent } from '../../kit/dialog.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { IconComponent } from '../../kit/icon.component';
import { ToggleComponent } from '../../kit/toggle.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';

interface AccountForm {
  id?: string;
  code: string;
  name: string;
}

interface ClassGroup {
  cls: number;
  accounts: LedgerAccount[];
}

/**
 * General Ledger → Chart of accounts: the PCGE accounts by class, with their all-time balance.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-ledger-accounts',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, DialogComponent, EmptyStateComponent, IconComponent, ToggleComponent],
  template: `
    <section class="card px-3 pb-4 pt-4">
      <div class="flex flex-wrap items-end gap-2 px-2 pb-3">
        <label class="w-full min-w-0 min-[640px]:w-64"><span class="field-label">{{ 'ledger.search' | translate }}</span>
          <input class="field" type="search" [placeholder]="'ledger.accounts.searchHint' | translate"
                 [ngModel]="q()" (ngModelChange)="q.set($event)" /></label>
        <label class="w-full min-w-0 min-[640px]:w-64"><span class="field-label">{{ 'ledger.class' | translate }}</span>
          <select class="field" [ngModel]="cls()" (ngModelChange)="cls.set($event)">
            <option [ngValue]="null">{{ 'ledger.allClasses' | translate }}</option>
            @for (c of classes; track c) { <option [ngValue]="c">{{ c }} · {{ ('ledger.className.' + c) | translate }}</option> }
          </select></label>
        <div class="flex h-[42px] items-center gap-2 text-[13px]">
          <app-toggle [checked]="showInactive()" (checkedChange)="showInactive.set($event)" [label]="'ledger.showInactive' | translate" />
          <span aria-hidden="true">{{ 'ledger.showInactive' | translate }}</span>
        </div>
        @if (canWrite()) {
          <button type="button" class="btn btn-black ms-auto" (click)="openForm()"><app-icon name="add" [size]="18" />{{ 'ledger.accounts.add' | translate }}</button>
        }
      </div>

      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'ledger.code' | translate }}</th>
            <th>{{ 'ledger.accounts.name' | translate }}</th>
            <th>{{ 'ledger.accounts.kind' | translate }}</th>
            <th class="text-end">{{ 'ledger.balance' | translate }}</th>
            <th>{{ 'ledger.status' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (g of groups(); track g.cls) {
              <tr>
                <td colspan="6" class="bg-tile text-[12px] font-medium text-secondary">{{ 'ledger.classN' | translate: { n: g.cls } }} · {{ ('ledger.className.' + g.cls) | translate }}</td>
              </tr>
              @for (a of g.accounts; track a.id) {
                <tr>
                  <td class="num whitespace-nowrap font-medium">{{ a.code }}</td>
                  <td class="min-w-48">
                    <div>{{ a.name }}</div>
                    @if (a.system) { <div class="text-[12px] text-secondary">{{ 'ledger.accounts.system' | translate }}</div> }
                  </td>
                  <td class="t-muted hidden whitespace-nowrap min-[768px]:table-cell">{{ ('ledger.kind.' + a.kind) | translate }}</td>
                  <td class="t-num whitespace-nowrap">{{ balance(a.balance) }}</td>
                  <td>
                    @if (a.active) { <span class="chip chip-pos">{{ 'ledger.active' | translate }}</span> }
                    @else { <span class="chip chip-neutral">{{ 'ledger.inactive' | translate }}</span> }
                  </td>
                  <td class="whitespace-nowrap text-end">
                    @if (canWrite()) {
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="openForm(a)">{{ 'ledger.rename' | translate }}</button>
                      <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="toggleActive(a)">{{ (a.active ? 'ledger.deactivate' : 'ledger.reactivate') | translate }}</button>
                      @if (!a.system) {
                        <button type="button" class="btn btn-ghost btn-sm text-danger" [disabled]="busy()" (click)="remove(a)">{{ 'ledger.delete' | translate }}</button>
                      }
                    }
                  </td>
                </tr>
              }
            } @empty {
              <tr><td colspan="6">
                <app-empty-state icon="account_tree" [title]="(loading() ? 'ledger.loading' : 'ledger.accounts.emptyTitle') | translate"
                                 [text]="loading() ? '' : ('ledger.accounts.emptyText' | translate)" />
              </td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>

    @if (form(); as f) {
      <app-dialog [open]="true" [title]="(f.id ? 'ledger.accounts.renameTitle' : 'ledger.accounts.add') | translate"
        [closeLabel]="'ledger.cancel' | translate" (closed)="form.set(null)">
        <fieldset class="card m-0 grid min-w-0 gap-3 border-0 p-4" [disabled]="busy()">
          <label class="block"><span class="field-label">{{ 'ledger.code' | translate }}</span>
            <input class="field num" name="ledger-account-code" inputmode="numeric" maxlength="10" [disabled]="!!f.id" [(ngModel)]="f.code" />
            <span class="mt-1.5 block text-[12px] text-secondary">{{ 'ledger.accounts.codeHint' | translate }}</span></label>
          <label class="block"><span class="field-label">{{ 'ledger.accounts.name' | translate }}</span>
            <input class="field" name="ledger-account-name" maxlength="200" [(ngModel)]="f.name" /></label>
        </fieldset>
        <div class="mt-4 flex justify-end gap-1">
          <button type="button" class="btn btn-white" (click)="form.set(null)">{{ 'ledger.cancel' | translate }}</button>
          <button type="button" class="btn btn-black" [disabled]="busy() || !f.name.trim() || (!f.id && !validCode(f.code))" (click)="save(f)">{{ 'ledger.save' | translate }}</button>
        </div>
      </app-dialog>
    }
  `,
})
export class LedgerAccountsComponent implements OnInit {
  private api = inject(LedgerApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly classes = ACCOUNT_CLASSES;

  accounts = signal<LedgerAccount[]>([]);
  loading = signal(true);
  busy = signal(false);
  q = signal('');
  cls = signal<number | null>(null);
  showInactive = signal(false);
  form = signal<AccountForm | null>(null);

  /** The accounts that pass the filters, grouped by class in code order. */
  groups = computed<ClassGroup[]>(() => {
    const q = this.q();
    const cls = this.cls();
    const inactive = this.showInactive();
    const list = this.accounts()
      .filter(a => (inactive || a.active) && (cls === null || a.accountClass === cls) && matchesAccount(a, q))
      .sort((a, b) => a.code.localeCompare(b.code));
    const out: ClassGroup[] = [];
    for (const a of list) {
      const last = out[out.length - 1];
      if (last && last.cls === a.accountClass) last.accounts.push(a);
      else out.push({ cls: a.accountClass, accounts: [a] });
    }
    return out;
  });

  canWrite(): boolean { return this.state.hasAuthority('LEDGER_WRITE'); }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.accounts(true).subscribe({
      next: a => { this.accounts.set(a ?? []); this.loading.set(false); },
      error: e => { this.loading.set(false); this.fail(e); },
    });
  }

  openForm(a?: LedgerAccount): void {
    this.form.set(a ? { id: a.id, code: a.code, name: a.name } : { code: '', name: '' });
  }

  validCode(code: string): boolean { return isValidAccountCode(code); }

  save(f: AccountForm): void {
    this.busy.set(true);
    const call = f.id
      ? this.api.updateAccount(f.id, { name: f.name.trim() })
      : this.api.createAccount({ code: f.code.trim(), name: f.name.trim() });
    call.subscribe({
      next: saved => {
        this.busy.set(false);
        this.form.set(null);
        this.toast.show(this.i18n.t(f.id ? 'ledger.accounts.renamed' : 'ledger.accounts.created'), { type: 'success' });
        this.upsert(saved);
      },
      error: e => this.fail(e),
    });
  }

  toggleActive(a: LedgerAccount): void {
    this.busy.set(true);
    this.api.updateAccount(a.id, { active: !a.active }).subscribe({
      next: saved => {
        this.busy.set(false);
        this.toast.show(this.i18n.t(saved.active ? 'ledger.accounts.reactivated' : 'ledger.accounts.deactivated'), { type: 'success' });
        this.upsert(saved);
      },
      error: e => this.fail(e),
    });
  }

  async remove(a: LedgerAccount): Promise<void> {
    const ok = await this.confirm.ask({
      title: this.i18n.t('ledger.accounts.confirmDelete', { code: a.code, name: a.name }),
      confirmLabel: this.i18n.t('ledger.delete'),
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.api.deleteAccount(a.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('ledger.accounts.deleted'), { type: 'success' });
        this.accounts.update(list => list.filter(x => x.id !== a.id));
      },
      error: e => this.fail(e),
    });
  }

  balance(v: number | null | undefined): string { return balanceText(this.i18n, v); }

  private upsert(saved: LedgerAccount): void {
    this.accounts.update(list => (list.some(x => x.id === saved.id) ? list.map(x => (x.id === saved.id ? saved : x)) : [...list, saved]));
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('ledger.error'), { type: 'error' });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** The accounts listed under the filters: the page's headline figure. */
  shownCount = computed(() => this.groups().reduce((n, g) => n + g.accounts.length, 0));

  /** The tab may have just been opened by the command: the accounts get a moment to arrive. */
  private async loaded(): Promise<void> {
    for (let waited = 0; this.loading() && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  /** An account by its spoken code ("61 25" reads 6125) or name. */
  private async find(spoken: unknown): Promise<LedgerAccount> {
    await this.loaded();
    const wanted = normalize(String(spoken));
    const code = wanted.replace(/\s/g, '');
    const list = this.accounts();
    const hit = list.find(a => a.code === code) ?? list.find(a => normalize(a.name) === wanted) ?? list.find(a => normalize(a.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private mayWrite(): void {
    if (!this.canWrite()) throw new VoiceError('nx.tgl.voice.readOnly');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'ledger.accounts.search': q => this.q.set(String(q)),
    'ledger.accounts.class': n => this.cls.set(this.classes.includes(Number(n)) ? Number(n) : null),
    'ledger.accounts.inactive': on => this.showInactive.set(on !== false),
    'ledger.accounts.clear': () => { this.q.set(''); this.cls.set(null); this.showInactive.set(false); },
    'ledger.accounts.form': () => { this.mayWrite(); this.openForm(); },
    /** "Create account 6125 called Fuel": saved as the form's own button would; an invalid code leaves the form open. */
    'ledger.accounts.create': (code, name) => {
      this.mayWrite();
      const f: AccountForm = { code: String(code ?? '').replace(/\s/g, ''), name: String(name ?? '').trim() };
      this.form.set(f);
      if (!f.name || !this.validCode(f.code)) throw new VoiceError('nx.tgl.voice.badAccountCode');
      this.save(f);
    },
    'ledger.accounts.rename': async (account, name) => {
      this.mayWrite();
      const a = await this.find(account);
      const f: AccountForm = { id: a.id, code: a.code, name: String(name ?? '').trim() || a.name };
      this.form.set(f);
      if (name) this.save(f);
    },
    'ledger.accounts.active': async (account, active) => {
      this.mayWrite();
      const a = await this.find(account);
      this.showInactive.set(true);
      if (a.active !== (active !== false)) this.toggleActive(a);
    },
    'ledger.accounts.delete': async account => {
      this.mayWrite();
      const a = await this.find(account);
      if (a.system) throw new VoiceError('nx.tgl.voice.systemAccount', { code: a.code });
      await this.remove(a);
    },
  }));
}
