import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService, Invoice } from '../../services/crm-state.service';
import { PaymentLink, PaymentsApi } from '../../services/domains/payments.service';
import { remainingAmount } from '../../services/domains/invoice.mapper';
import { DialogComponent } from '../../kit/dialog.component';
import { IconComponent } from '../../kit/icon.component';

/**
 * Payment link of a customer invoice: opening it creates (or fetches) the link, which can be copied,
 * sent on WhatsApp, opened or deactivated. The host mounts it while it is open.
 * Logic carried over from bento-crm (finance.component.ts).
 */
@Component({
  selector: 'app-pay-link-dialog',
  imports: [RouterLink, TranslatePipe, DialogComponent, IconComponent],
  template: `
    <app-dialog [open]="true" [title]="'payLink.title' | translate: { number: invoice().invoiceNumber || invoice().id.slice(0, 8) }" [width]="540"
      [closeLabel]="'inbox.cancel' | translate" (closed)="closed.emit()">
      @if (payLinkError(); as err) {
        <p class="tile flex items-start gap-2 px-4 py-3 text-[13px] text-conf-mid" role="alert"><app-icon name="warning" [size]="18" /><span>{{ err }}</span></p>
        @if (state.hasAuthority('ADMIN_ACCESS')) {
          <a routerLink="/settings/payments" class="btn btn-surface btn-sm mt-3" (click)="closed.emit()">{{ 'payLink.openSettings' | translate }}</a>
        }
      } @else if (payLink(); as link) {
        <p class="card-desc">{{ 'payLink.hint' | translate: { amount: formatCurrency(remaining(invoice())) } }}</p>
        <div class="card mt-3 flex gap-2 p-3">
          <input class="field num min-w-0 flex-1" dir="ltr" readonly [value]="link.url" [attr.aria-label]="'payLink.title' | translate: { number: '' }" (focus)="selectAll($event)" />
          <button type="button" class="btn btn-black shrink-0" (click)="copyPayLink(link.url)"><app-icon name="content_copy" [size]="18" />{{ 'payLink.copy' | translate }}</button>
        </div>
        <div class="mt-4 flex flex-wrap justify-end gap-1">
          <button type="button" class="btn btn-ghost me-auto" (click)="cancelPayLink(invoice())">{{ 'payLink.deactivate' | translate }}</button>
          <a class="btn btn-white" [href]="whatsAppShare(invoice(), link.url)" target="_blank" rel="noopener"><app-icon name="chat" [size]="18" />{{ 'payLink.whatsapp' | translate }}</a>
          <a class="btn btn-white" [href]="link.url" target="_blank" rel="noopener"><app-icon name="open_in_new" [size]="18" />{{ 'payLink.open' | translate }}</a>
        </div>
      } @else {
        <div class="grid gap-2" aria-busy="true"><div class="skeleton h-4 w-2/3"></div><div class="skeleton h-[42px]"></div></div>
      }
    </app-dialog>
  `,
})
export class PayLinkDialogComponent implements OnInit {
  state = inject(CrmStateService);
  private payments = inject(PaymentsApi);
  private toast = inject(ToastService);
  private translation = inject(TranslationService);

  invoice = input.required<Invoice>();
  closed = output<void>();

  payLink = signal<PaymentLink | null>(null);
  payLinkError = signal<string | null>(null);
  remaining = remainingAmount;

  ngOnInit(): void {
    this.payLink.set(null);
    this.payLinkError.set(null);
    this.payments.link(this.invoice().id).subscribe({
      next: link => this.payLink.set(link),
      error: e => this.payLinkError.set((e as { error?: { detail?: string } })?.error?.detail || this.translation.t('payLink.error')),
    });
  }

  copyPayLink(url: string): void {
    navigator.clipboard?.writeText(url).then(
      () => this.toast.show(this.translation.t('payLink.copied'), { type: 'success' }),
      () => this.toast.show(this.translation.t('payLink.copyFailed'), { type: 'error' }),
    );
  }

  whatsAppShare(invoice: Invoice, url: string): string {
    // wa.me wants the international number without "+"; Moroccan numbers are often saved as 06…
    const digits = (this.getPartnerPhone(invoice.partnerId) || '').replace(/[^\d]/g, '');
    const phone = digits.startsWith('00') ? digits.slice(2) : digits.startsWith('0') ? '212' + digits.slice(1) : digits;
    const text = this.translation.t('payLink.whatsappText', {
      number: invoice.invoiceNumber || '', amount: this.formatCurrency(this.remaining(invoice)), url,
    });
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  cancelPayLink(invoice: Invoice): void {
    this.payments.cancelLink(invoice.id).subscribe({
      next: () => {
        this.closed.emit();
        this.toast.show(this.translation.t('payLink.deactivated'), { type: 'success' });
      },
      error: () => this.toast.show(this.translation.t('payLink.error'), { type: 'error' }),
    });
  }

  getPartnerPhone(id: string) {
    return this.state.partners().find(p => p.id === id)?.phone ?? 'N/A';
  }

  formatCurrency(value: number) {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(value);
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  selectAll(e: Event): void { (e.target as HTMLInputElement).select(); }
}
