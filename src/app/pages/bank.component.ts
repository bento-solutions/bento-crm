import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { CrmStateService } from '../services/crm-state.service';
import { TransactionFilter } from '../services/domains/bank.service';
import { PageComponent } from '../kit/page.component';
import { SegOption } from '../kit/segmented.component';
import { integer, moneyParts } from '../kit/money';
import { BankCashComponent } from './bank/bank-cash.component';
import { BankTransactionsComponent } from './bank/bank-transactions.component';
import { BankAccountsComponent } from './bank/bank-accounts.component';
import { BankRulesComponent } from './bank/bank-rules.component';
import { BankJournalComponent } from './bank/bank-journal.component';
import { BankRegisterComponent } from './bank/bank-register.component';

type Tab = 'cash' | 'transactions' | 'journal' | 'register' | 'accounts' | 'rules';
const TABS: Tab[] = ['cash', 'transactions', 'journal', 'register', 'accounts', 'rules'];

/**
 * Bank: cash position and forecast, statement lines and their reconciliation, the bank accounts
 * with their statement imports, the cash register (caisse) and the categorization rules.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-bank',
  imports: [TranslatePipe, PageComponent, BankCashComponent, BankTransactionsComponent, BankAccountsComponent, BankRulesComponent, BankJournalComponent, BankRegisterComponent],
  template: `
    <app-page [label]="heroLabel()" [figure]="hero().figure" [trailing]="hero().trailing" [loading]="hero().loading"
      [action]="heroAction()" (act)="heroAct()">
      <p class="mb-2 text-[13px] text-secondary">{{ 'bank.subtitle' | translate }}</p>
      <!-- The top bar pills open each tab (?tab=), as bento-crm's module bar does; the page keeps no tab bar of its own. -->

      <div class="mt-2 grid gap-2">
        @switch (tab()) {
          @case ('cash') { <app-bank-cash (openLines)="openLines($event)" /> }
          @case ('transactions') { <app-bank-transactions [initialFilter]="txFilter()" /> }
          @case ('journal') { <app-bank-journal /> }
          @case ('register') { <app-bank-register /> }
          @case ('accounts') { <app-bank-accounts /> }
          @case ('rules') { <app-bank-rules /> }
        }
      </div>
    </app-page>
  `,
})
export class BankComponent implements OnInit {
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'cash', label: 'bank.tab.cash', icon: 'savings' },
    { key: 'transactions', label: 'bank.tab.transactions', icon: 'receipt_long' },
    { key: 'journal', label: 'bank.tab.journal', icon: 'fact_check' },
    { key: 'register', label: 'bank.tab.register', icon: 'point_of_sale' },
    { key: 'accounts', label: 'bank.tab.accounts', icon: 'account_balance' },
    { key: 'rules', label: 'bank.tab.rules', icon: 'rule' },
  ];

  tab = signal<Tab>('cash');
  txFilter = signal<TransactionFilter | null>(null);

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('bank.title'));
  }

  constructor() {
    // The pills and voice commands open tabs through ?tab=, also while this page is already open.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const q = params.get('tab') as Tab | null;
      const t = q && TABS.includes(q) ? q : 'cash';
      if (t !== this.tab()) {
        this.txFilter.set(null);
        this.tab.set(t);
      }
    });
  }

  setTab(t: Tab): void {
    this.txFilter.set(null);
    this.tab.set(t);
    this.router.navigate([], { queryParams: { tab: t === 'cash' ? null : t }, replaceUrl: true });
  }

  /** From the Cash tab's counters: the Transactions tab, already filtered. */
  openLines(filter: TransactionFilter): void {
    this.setTab('transactions');
    this.txFilter.set(filter);
  }

  // ── New front end: presentation helpers (not in bento-crm); each tab provides its own voice actions ──
  private cashTab = viewChild(BankCashComponent);
  private transactionsTab = viewChild(BankTransactionsComponent);
  private journalTab = viewChild(BankJournalComponent);
  private registerTab = viewChild(BankRegisterComponent);
  private accountsTab = viewChild(BankAccountsComponent);
  private rulesTab = viewChild(BankRulesComponent);

  segments = computed<SegOption[]>(() => this.tabs.map(t => ({ value: t.key, label: this.i18n.t(t.label) })));
  heroLabel = computed(() => this.i18n.t(this.tabs.find(t => t.key === this.tab())?.label ?? 'bank.title'));

  /** The active tab's headline: the cash position, the lines listed, the lines waiting, the cash on hand, the accounts, the rules. */
  hero = computed<{ figure: string; trailing: string; loading: boolean }>(() => {
    const words = (n: number, key: string) => ({ figure: integer(n), trailing: ' ' + this.i18n.t(key), loading: false });
    switch (this.tab()) {
      case 'cash': {
        const tab = this.cashTab();
        const d = tab?.data();
        return { ...moneyParts(d?.totalBalance), loading: !d && (tab?.loading() ?? true) };
      }
      case 'transactions': {
        const tab = this.transactionsTab();
        const status = tab?.filter().status;
        return status
          ? { figure: integer(tab?.total() ?? 0), trailing: ' ' + this.i18n.t('bank.tx.statusName.' + status).toLowerCase(), loading: false }
          : words(tab?.total() ?? 0, 'nx.tbk.hero.lines');
      }
      case 'journal': return words(this.journalTab()?.summary()?.toValidate ?? 0, 'nx.tbk.hero.toValidate');
      case 'register': return { ...moneyParts(this.registerTab()?.register()?.balance), loading: false };
      case 'accounts': return words(this.accountsTab()?.accounts().length ?? 0, 'nx.tbk.hero.accounts');
      case 'rules': return words(this.rulesTab()?.rules().length ?? 0, 'nx.tbk.hero.rules');
    }
  });

  /** The tab's own "add" button, when the user may use it. */
  heroAction = computed(() => {
    if (this.tab() === 'accounts' && this.accountsTab()?.canWrite()) return this.i18n.t('bank.accounts.add');
    if (this.tab() === 'register' && this.registerTab()?.canWrite()) return this.i18n.t('cash.new');
    return '';
  });

  heroAct(): void {
    if (this.tab() === 'accounts') this.accountsTab()?.openForm();
    else if (this.tab() === 'register') this.registerTab()?.openNew();
  }

  pickTab(value: string): void {
    if (TABS.includes(value as Tab) && value !== this.tab()) this.setTab(value as Tab);
  }
}
