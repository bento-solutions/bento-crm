import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { BankApi, BankRule, RuleDirection } from '../../services/domains/bank.service';
import { IconComponent } from '../../kit/icon.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { VoiceError } from '../../voice/voice.service';
import { normalize } from '../../voice/voice-parser';
import { categoryLabel, errorDetail } from './bank-labels';

/** Bank → Rules: "lines containing this text get this category", applied on every import. Logic carried over from bento-crm. */
@Component({
  selector: 'app-bank-rules',
  host: { class: 'grid gap-2' },
  imports: [FormsModule, TranslatePipe, IconComponent, EmptyStateComponent],
  template: `
    <p class="text-[13px] text-secondary">{{ 'bank.rules.intro' | translate }}</p>

    @if (canWrite()) {
      <section class="card px-5 py-4">
        <fieldset class="m-0 grid min-w-0 items-end gap-2 border-0 p-0 min-[768px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]" [disabled]="busy()">
          <label class="min-w-0"><span class="field-label">{{ 'bank.rules.contains' | translate }}</span>
            <input class="field" maxlength="120" [(ngModel)]="text" [placeholder]="'bank.rules.containsPlaceholder' | translate" /></label>
          <label class="min-w-0"><span class="field-label">{{ 'bank.tx.direction' | translate }}</span>
            <select class="field" [(ngModel)]="direction">
              @for (d of directions; track d) { <option [value]="d">{{ ('bank.dir.' + d) | translate }}</option> }
            </select></label>
          <label class="min-w-0"><span class="field-label">{{ 'bank.tx.category' | translate }}</span>
            <select class="field" [(ngModel)]="category">
              <option value="">{{ 'bank.rules.pickCategory' | translate }}</option>
              @for (c of categories(); track c) { <option [value]="c">{{ label(c) }}</option> }
            </select></label>
          <button type="button" class="btn btn-black h-[42px]" [disabled]="busy() || text.trim().length < 2 || !category" (click)="add()"><app-icon name="add" [size]="18" />{{ 'bank.rules.add' | translate }}</button>
        </fieldset>
      </section>
    }

    <section class="card px-3 py-4">
      <div class="hscroll">
        <table class="ptable">
          <thead><tr>
            <th>{{ 'bank.rules.contains' | translate }}</th>
            <th>{{ 'bank.tx.direction' | translate }}</th>
            <th>{{ 'bank.tx.category' | translate }}</th>
            <th><span class="sr-only">{{ 'nx.p.col.actions' | translate }}</span></th>
          </tr></thead>
          <tbody>
            @for (r of rules(); track r.id) {
              <tr>
                <td class="break-words font-medium">“{{ r.containsText }}”</td>
                <td class="t-muted whitespace-nowrap">{{ ('bank.dir.' + r.direction) | translate }}</td>
                <td><span class="chip chip-white">{{ label(r.category) }}</span></td>
                <td class="text-end">
                  @if (canWrite()) {
                    <button type="button" class="btn btn-white btn-sm" [disabled]="busy()" (click)="remove(r)">{{ 'bank.delete' | translate }}</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="4"><app-empty-state icon="rule" [title]="'bank.rules.emptyTitle' | translate" [text]="'bank.rules.emptyText' | translate" /></td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class BankRulesComponent implements OnInit {
  private api = inject(BankApi);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private state = inject(CrmStateService);
  private confirm = inject(ConfirmService);

  readonly directions: RuleDirection[] = ['ANY', 'IN', 'OUT'];

  rules = signal<BankRule[]>([]);
  categories = signal<string[]>([]);
  busy = signal(false);

  text = '';
  direction: RuleDirection = 'ANY';
  category = '';

  canWrite(): boolean { return this.state.hasAuthority('PAYMENTS_WRITE'); }

  ngOnInit(): void {
    this.load();
    this.api.categories().subscribe({ next: c => this.categories.set(c ?? []), error: e => this.fail(e) });
  }

  load(): void {
    this.api.rules().subscribe({ next: r => this.rules.set(r ?? []), error: e => this.fail(e) });
  }

  add(): void {
    this.busy.set(true);
    this.api.createRule({ containsText: this.text.trim(), direction: this.direction, category: this.category }).subscribe({
      next: () => {
        this.busy.set(false);
        this.text = '';
        this.category = '';
        this.direction = 'ANY';
        this.toast.show(this.i18n.t('bank.rules.added'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  async remove(r: BankRule): Promise<void> {
    if (!(await this.confirm.ask({ title: this.i18n.t('bank.rules.confirmDelete', { text: r.containsText }), danger: true }))) return;
    this.busy.set(true);
    this.api.deleteRule(r.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(this.i18n.t('bank.rules.deleted'), { type: 'success' });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  label(c: string | null | undefined): string { return categoryLabel(this.i18n, c); }

  private fail(e: unknown): void {
    this.busy.set(false);
    this.toast.show(errorDetail(e) || this.i18n.t('bank.error'), { type: 'error' });
  }

  // ── New front end: voice actions (not in bento-crm) ──
  // Voice commands of this tab (voice/commands/bank.commands.ts) act through these.
  private async loaded(list: () => unknown[]): Promise<void> {
    for (let waited = 0; !list().length && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
  }
  private named<T>(list: T[], name: (x: T) => string, spoken: unknown): T {
    const wanted = normalize(String(spoken));
    const hit = list.find(x => normalize(name(x)) === wanted) ?? list.find(x => normalize(name(x)).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    /** "Create a rule: lines containing X go to category Y". Saved as the form's own button does. */
    'bank.rules.add': async (text, category, direction) => {
      await this.loaded(this.categories);
      const picked = this.named(this.categories(), c => this.label(c), category);
      if (String(text).trim().length < 2) throw new VoiceError('nx.tbk.voice.ruleTextShort');
      this.text = String(text);
      this.category = picked;
      this.direction = direction === 'IN' || direction === 'OUT' ? direction : 'ANY';
      this.add();
    },
    'bank.rules.delete': async text => {
      await this.loaded(this.rules);
      await this.remove(this.named(this.rules(), r => r.containsText, text));
    },
  }));
}
