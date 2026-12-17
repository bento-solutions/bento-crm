import { Component, DestroyRef, OnInit, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { ExpenseAccountSuggestion, ExpenseAccountsApi } from '../services/domains/expense-accounts.service';
import { LedgerPickerComponent } from '../pages/ledger/ledger-picker.component';

/**
 * The expense account of a supplier bill: filled in from the supplier's usual account or the words
 * of the bill, until the person picks one. Empty when neither settles it, so the person chooses.
 */
@Component({
  selector: 'app-expense-account-field',
  host: { class: 'block min-w-0' },
  imports: [TranslatePipe, LedgerPickerComponent],
  template: `
    <span class="field-label">{{ 'nx.exa.label' | translate }}</span>
    <app-ledger-picker [items]="items()" [value]="value()" (valueChange)="pick($event)" [disabled]="disabled()"
      [placeholder]="'nx.exa.pick' | translate" [ariaLabel]="'nx.exa.label' | translate" [emptyLabel]="'ledger.noMatch' | translate" />
    @if (hint(); as h) { <p class="mt-1 text-[12px] text-secondary">{{ h | translate }}</p> }
    @if (value() && !isUsual()) {
      <label class="mt-1.5 flex cursor-pointer items-center gap-2 text-[12px]">
        <input type="checkbox" class="accent-black" [disabled]="disabled()" [checked]="remember()" (change)="touched = true; remember.set(!remember())" />
        {{ (usual() ? 'nx.exa.replaceUsual' : 'nx.exa.remember') | translate: { account: usual()?.code ?? '' } }}
      </label>
    }
  `,
})
export class ExpenseAccountFieldComponent implements OnInit {
  private api = inject(ExpenseAccountsApi);

  partnerId = input<string | null>(null);
  /** The words of the bill, to work the account out from. */
  text = input('');
  disabled = input(false);
  value = model<string | null>(null);
  /** Whether the supplier's next bills take this account too. */
  remember = model(false);

  private suggestion = signal<ExpenseAccountSuggestion | null>(null);
  private picked = signal(false);
  protected touched = false;

  protected items = computed(() => this.api.options().map(a => ({ id: a.id, code: a.code, label: a.name })));
  protected usual = computed(() => {
    const s = this.suggestion();
    return s?.source === 'SUPPLIER' ? s : null;
  });
  protected isUsual = computed(() => !!this.usual() && this.usual()!.id === this.value());
  protected hint = computed(() => {
    const s = this.suggestion();
    if (!this.value()) return 'nx.exa.choose';
    if (!s || s.id !== this.value()) return '';
    return s.source === 'SUPPLIER' ? 'nx.exa.fromSupplier' : 'nx.exa.fromText';
  });

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request = 0;
    inject(DestroyRef).onDestroy(() => { clearTimeout(timer); request = -1; });
    effect(() => {
      const partnerId = this.partnerId() || null;
      const text = this.text().trim();
      clearTimeout(timer);
      const mine = ++request;
      timer = setTimeout(() => {
        if (!partnerId && !text) { this.apply(null); return; }
        this.api.suggest(partnerId, text).subscribe({
          next: s => { if (mine === request) this.apply(s); },
          error: () => { /* no suggestion: the person chooses */ },
        });
      }, 350);
    });
  }

  ngOnInit(): void {
    this.api.load();
    // An account that was already there (a booked bill's) is never replaced by a suggestion.
    if (this.value()) this.picked.set(true);
  }

  protected pick(id: string | null): void {
    this.picked.set(true);
    this.value.set(id);
  }

  /** Voice: choose the account by its number. False when there is none. */
  pickCode(code: string): boolean {
    const account = this.api.options().find(a => a.code === code.replace(/\D/g, ''));
    if (account) this.pick(account.id);
    return !!account;
  }

  private apply(s: ExpenseAccountSuggestion | null): void {
    this.suggestion.set(s);
    untracked(() => {
      if (!this.picked()) this.value.set(s?.id ?? null);
      // A first account is kept for the supplier by default; replacing one it has is asked for.
      if (!this.touched) this.remember.set(s?.source !== 'SUPPLIER');
    });
  }
}
