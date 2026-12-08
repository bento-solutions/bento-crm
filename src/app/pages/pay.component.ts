import { Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TranslationService } from '../services/translation.service';
import { PaymentsApi, PublicInvoice } from '../services/domains/payments.service';
import { HeroComponent } from '../kit/hero.component';
import { IconComponent } from '../kit/icon.component';
import { EmptyStateComponent } from '../kit/empty-state.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';

/**
 * The customer's side of Pay-by-Link: the invoice summary, a "pay by card" button that hands off
 * to the organization's gateway, and the outcome when the customer comes back. Reached from an
 * emailed or WhatsApp'd link with no session, so it renders without the app shell.
 *
 * In test mode the gateway sends the customer back here with `?mock=<session>`, and the page
 * shows a test card form whose button settles the invoice the way Stripe's webhook would.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-pay',
  standalone: true,
  imports: [TranslatePipe, HeroComponent, IconComponent, EmptyStateComponent],
  template: `
    <div class="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 py-8 min-[640px]:justify-center">
      @if (loading()) {
        <div class="card grid gap-3 p-6" role="status" [attr.aria-label]="'nx.common.loading' | translate">
          <div class="skeleton h-5 w-40"></div>
          <div class="skeleton h-[72px] w-full"></div>
          <div class="skeleton h-11 w-full"></div>
        </div>
      } @else if (notFound()) {
        <div class="card px-6">
          <app-empty-state icon="link_off" [title]="'pay.notFound' | translate" [text]="'pay.notFoundHint' | translate" />
        </div>
      } @else if (invoice(); as inv) {
        <div class="h-1 w-full rounded-full bg-primary" [style.background]="inv.accentColor || null"></div>
        <div class="mt-5 flex items-center gap-3">
          @if (inv.logoFileId) {
            <img [src]="api.logoUrl(inv.logoFileId)" alt="" class="h-10 w-auto max-w-[140px] object-contain" />
          }
          <div class="min-w-0">
            <p class="truncate text-[14px] font-semibold">{{ inv.organizationName }}</p>
            <p class="text-[12px] text-secondary">{{ 'pay.invoice' | translate: { number: inv.invoiceNumber } }}</p>
          </div>
        </div>

        <app-hero class="mt-5" [label]="heroLabel() | translate: { org: inv.organizationName }" [figure]="hero().figure" [trailing]="hero().trailing" />

        @if (inv.testMode) {
          <p class="tile mt-4 flex items-center gap-2 px-4 py-3 text-[13px]"><app-icon name="science" [size]="18" />{{ 'pay.testMode' | translate }}</p>
        }

        <section class="card mt-3 px-5 py-5">
          @if (inv.status === 'PAID' || justPaid()) {
            <div class="grid place-items-center gap-2 py-4 text-center">
              <span class="grid size-12 place-items-center rounded-full bg-primary"><app-icon name="check" /></span>
              <h1 class="card-title">{{ 'pay.paidTitle' | translate }}</h1>
              <p class="card-desc">{{ 'pay.paidHint' | translate: { org: inv.organizationName } }}</p>
            </div>
          } @else if (confirming()) {
            <div class="grid place-items-center gap-2 py-4 text-center" role="status">
              <span class="skeleton size-8 rounded-full"></span>
              <h1 class="card-title">{{ 'pay.confirming' | translate }}</h1>
              <p class="card-desc">{{ 'pay.confirmingHint' | translate }}</p>
            </div>
          } @else if (inv.status === 'CANCELLED') {
            <div class="grid place-items-center gap-2 py-4 text-center">
              <h1 class="card-title">{{ 'pay.cancelled' | translate }}</h1>
              <p class="card-desc">{{ 'pay.cancelledHint' | translate: { org: inv.organizationName } }}</p>
            </div>
          } @else {
            <div class="text-[13px] text-secondary">
              @if (inv.dueDate) { <p>{{ 'pay.dueOn' | translate: { date: date(inv.dueDate) } }}</p> }
              @if (inv.paid > 0) {
                <p class="num">{{ 'pay.alreadyPaid' | translate: { paid: money(inv.paid, inv.currency), total: money(inv.total, inv.currency) } }}</p>
              }
            </div>

            @if (testSession()) {
              <div class="tile mt-3 grid gap-3 p-4">
                <p class="field-label mb-0">{{ 'pay.testCard' | translate }}</p>
                <input class="field num" value="4242 4242 4242 4242" readonly [attr.aria-label]="'nx.msc.pay.cardNumber' | translate" />
                <div class="grid grid-cols-2 gap-3">
                  <input class="field num" value="12 / 34" readonly [attr.aria-label]="'nx.msc.pay.expiry' | translate" />
                  <input class="field num" value="123" readonly [attr.aria-label]="'nx.msc.pay.cvc' | translate" />
                </div>
                <button type="button" class="btn btn-black h-11 w-full" [disabled]="busy()" (click)="payTest()">
                  {{ 'pay.payNow' | translate: { amount: money(inv.remaining, inv.currency) } }}
                </button>
              </div>
            } @else {
              <button type="button" class="btn btn-black mt-3 h-11 w-full" [disabled]="busy()" (click)="pay()">
                <app-icon name="credit_card" [size]="18" />
                {{ 'pay.payByCard' | translate: { amount: money(inv.remaining, inv.currency) } }}
              </button>
            }
            @if (error()) {
              <p class="field-error mt-2" role="alert">{{ error() }}</p>
            }
          }

          @if (inv.lines.length) {
            <div class="mt-5 grid gap-2 border-t border-line pt-4">
              @for (line of inv.lines; track $index) {
                <div class="flex items-baseline justify-between gap-3 text-[13px]">
                  <span class="min-w-0">
                    {{ line.description }}
                    @if (line.quantity && line.quantity !== 1) { <span class="num text-faint">× {{ line.quantity }}</span> }
                  </span>
                  @if (line.amount !== null && line.amount !== undefined) {
                    <span class="num flex-none">{{ money(line.amount, inv.currency) }}</span>
                  }
                </div>
              }
              <div class="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-[13px] font-semibold">
                <span>{{ 'pay.totalTtc' | translate }}</span>
                <span class="num">{{ money(inv.total, inv.currency) }}</span>
              </div>
            </div>
          }

          <a class="btn btn-white btn-sm mt-5" [href]="api.pdfUrl(token)" target="_blank" rel="noopener">
            <app-icon name="picture_as_pdf" [size]="16" />{{ 'pay.downloadPdf' | translate }}
          </a>
        </section>
        <p class="mt-3 text-center text-[12px] text-secondary">{{ 'pay.securedBy' | translate }}</p>
      }
    </div>
  `,
})
export class PayComponent implements OnInit, OnDestroy {
  protected api = inject(PaymentsApi);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private i18n = inject(TranslationService);

  token = '';
  loading = signal(true);
  notFound = signal(false);
  invoice = signal<PublicInvoice | null>(null);
  busy = signal(false);
  error = signal<string | null>(null);
  testSession = signal<string | null>(null);
  justPaid = signal(false);
  /** Back from the gateway with ?status=success, waiting for its confirmation to land. */
  private returnedFromCheckout = signal(false);
  confirming = computed(() => this.returnedFromCheckout() && this.invoice()?.status === 'OPEN' && !this.justPaid());
  private poll?: ReturnType<typeof setTimeout>;
  private polls = 0;

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    const query = this.route.snapshot.queryParamMap;
    this.testSession.set(query.get('mock'));
    this.returnedFromCheckout.set(query.get('status') === 'success');
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.poll);
  }

  private load(): void {
    this.api.publicInvoice(this.token).subscribe({
      next: inv => {
        this.invoice.set(inv);
        this.loading.set(false);
        // The webhook usually lands within seconds of the redirect; check a few times.
        if (this.confirming() && this.polls < 10) {
          this.polls++;
          this.poll = setTimeout(() => this.load(), 2000);
        }
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  pay(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.checkout(this.token).subscribe({
      next: ({ url }) => {
        if (url.startsWith(window.location.origin)) {
          // Test gateway: it returns to this page; navigate in-app so the form appears at once.
          const target = new URL(url);
          this.router.navigateByUrl(target.pathname + target.search).then(() => {
            this.testSession.set(target.searchParams.get('mock'));
            this.busy.set(false);
          });
        } else {
          window.location.assign(url);
        }
      },
      error: e => this.fail(e),
    });
  }

  payTest(): void {
    const session = this.testSession();
    if (!session) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.completeTestPayment(this.token, session).subscribe({
      next: () => {
        this.justPaid.set(true);
        this.busy.set(false);
        this.router.navigate([], { queryParams: {}, replaceUrl: true });
        this.load();
      },
      error: e => this.fail(e),
    });
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const err = e as { error?: { detail?: string } };
    this.error.set(err?.error?.detail || this.i18n.t('pay.error'));
  }

  money(amount: number | null | undefined, currency: string): string {
    return new Intl.NumberFormat('fr-MA', { style: 'currency', currency: currency || 'MAD' }).format(Number(amount) || 0);
  }

  date(iso: string): string {
    return new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR');
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──

  /** Payable while the invoice is open, the customer is not waiting for a confirmation and nothing was just paid. */
  private payable = computed(() => this.invoice()?.status === 'OPEN' && !this.justPaid() && !this.confirming());

  protected heroLabel = computed(() => {
    const inv = this.invoice();
    if (inv?.status === 'PAID' || this.justPaid()) return 'pay.paidTitle';
    if (inv?.status === 'CANCELLED') return 'pay.cancelled';
    return 'pay.amountDue';
  });

  /** The figure of the header: what is left to pay, or the invoice total once it is settled or cancelled. */
  protected hero = computed(() => {
    const inv = this.invoice();
    if (!inv) return { figure: '', trailing: '' };
    const amount = this.payable() || this.confirming() ? inv.remaining : inv.total;
    const parts = new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).formatToParts(Number(amount) || 0);
    const cut = parts.findIndex(p => p.type === 'decimal');
    const text = (from: number, to?: number) => parts.slice(from, to).map(p => p.value).join('');
    return cut < 0 ? { figure: text(0), trailing: ` ${inv.currency || 'MAD'}` } : { figure: text(0, cut), trailing: `${text(cut)} ${inv.currency || 'MAD'}` };
  });

  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'pay.checkout': () => {
      if (!this.payable()) throw new VoiceError('nx.msc.pay.voice.notPayable');
      if (this.testSession()) this.payTest(); else this.pay();
    },
    'pay.pdf': () => { window.open(this.api.pdfUrl(this.token), '_blank', 'noopener'); },
  }));
}
