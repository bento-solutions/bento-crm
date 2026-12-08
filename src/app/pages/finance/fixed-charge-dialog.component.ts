import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { Invoice } from '../../services/crm-state.service';
import { InvoicesService } from '../../services/domains/invoices.service';
import { CashPlanApi, FIXED_CATEGORIES, FIXED_FREQUENCIES, FixedFrequency } from '../../services/domains/cash-plan.service';
import { errorMessage } from '../../shared/error-message.util';
import { DialogComponent } from '../../kit/dialog.component';
import { ToggleComponent } from '../../kit/toggle.component';

/**
 * "Fixed charge" on a supplier bill (new front end, bento-api V50): a bill that comes back (rent,
 * electricity, internet...) is repeated by the cash plan at its frequency. Saved on its own, so a
 * paid bill can be marked too. The host mounts it while it is open.
 */
@Component({
  selector: 'app-fixed-charge-dialog',
  imports: [FormsModule, TranslatePipe, DialogComponent, ToggleComponent],
  template: `
    <app-dialog [open]="true" [title]="'nx.fixed.title' | translate" [width]="460" [closeLabel]="'nx.fixed.cancel' | translate" (closed)="closed.emit()"
      [subtitle]="'nx.fixed.billHint' | translate: { number: bill().invoiceNumber || bill().id.slice(0, 8), date: bill().invoiceDate || '—' }">
      <div class="card grid gap-3 p-4">
        <div class="flex items-center gap-3">
          <app-toggle [checked]="fixed()" (checkedChange)="fixed.set($event)" [label]="'nx.fixed.switch' | translate" />
          <div><div class="text-[13px] font-medium">{{ 'nx.fixed.switch' | translate }}</div>
            <div class="text-[12px] text-secondary">{{ 'nx.fixed.help' | translate }}</div></div>
        </div>
        @if (fixed()) {
          <label class="block"><span class="field-label">{{ 'nx.fixed.category' | translate }}</span>
            <select class="field" [ngModel]="category()" (ngModelChange)="category.set($event)">
              <option [ngValue]="null">—</option>
              @for (c of categories; track c) { <option [ngValue]="c">{{ ('nx.fixed.cat.' + c) | translate }}</option> }
            </select></label>
          <div class="grid grid-cols-2 gap-3">
            <label class="block"><span class="field-label">{{ 'nx.fixed.frequency' | translate }}</span>
              <select class="field" [ngModel]="frequency()" (ngModelChange)="frequency.set($event)">
                @for (f of frequencies; track f) { <option [ngValue]="f">{{ ('nx.fixed.f.' + f) | translate }}</option> }
              </select></label>
            <label class="block"><span class="field-label">{{ 'nx.fixed.until' | translate }}</span>
              <input type="date" class="field num" [min]="bill().invoiceDate || ''" [ngModel]="until()" (ngModelChange)="until.set($event || '')" />
              @if (tooEarly()) { <span class="field-error mt-1 block">{{ 'nx.fixed.untilTooEarly' | translate }}</span> }</label>
          </div>
        }
      </div>
      <div class="mt-4 flex flex-wrap justify-end gap-1">
        <button type="button" class="btn btn-white" (click)="closed.emit()">{{ 'nx.fixed.cancel' | translate }}</button>
        <button type="button" class="btn btn-black" [disabled]="busy() || tooEarly()" (click)="save()">{{ 'nx.fixed.save' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class FixedChargeDialogComponent implements OnInit {
  private api = inject(CashPlanApi);
  private invoicesService = inject(InvoicesService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);

  bill = input.required<Invoice>();
  closed = output<void>();

  protected readonly frequencies = FIXED_FREQUENCIES;
  protected readonly categories = FIXED_CATEGORIES;
  protected fixed = signal(false);
  protected frequency = signal<FixedFrequency>('MONTHLY');
  protected until = signal('');
  protected category = signal<string | null>(null);
  protected busy = signal(false);

  ngOnInit(): void {
    const b = this.bill();
    this.fixed.set(!!b.fixedCharge);
    this.frequency.set(b.fixedFrequency ?? 'MONTHLY');
    this.until.set(b.fixedUntil ?? '');
    this.category.set(b.fixedCategory ?? null);
  }

  protected tooEarly(): boolean {
    const from = this.bill().invoiceDate;
    return this.fixed() && !!this.until() && !!from && this.until() < from;
  }

  protected save(): void {
    const b = this.bill();
    const fixed = this.fixed();
    const body = fixed
      ? { fixedCharge: true, fixedFrequency: this.frequency(), fixedUntil: this.until() || null, fixedCategory: this.category() }
      : { fixedCharge: false };
    this.busy.set(true);
    this.api.setBillFixed(b.id, body).subscribe({
      next: () => {
        this.invoicesService.invoices.update(list => list.map(i => i.id !== b.id ? i : {
          ...i, fixedCharge: fixed, fixedFrequency: fixed ? this.frequency() : undefined,
          fixedUntil: fixed ? this.until() || undefined : undefined, fixedCategory: fixed ? this.category() ?? undefined : undefined,
        }));
        this.busy.set(false);
        this.toast.show(this.i18n.t(fixed ? 'nx.fixed.saved' : 'nx.fixed.removed'), { type: 'success' });
        this.closed.emit();
      },
      error: e => {
        this.busy.set(false);
        this.toast.show(errorMessage(e, this.i18n.t('nx.fixed.failed')), { type: 'error' });
      },
    });
  }
}
