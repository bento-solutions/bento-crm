import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { CrmStateService } from '../services/crm-state.service';
import { DealsService } from '../services/domains/deals.service';
import { PartnersService } from '../services/domains/partners.service';
import { InvoicesService } from '../services/domains/invoices.service';
import { TicketsService } from '../services/domains/tickets.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from '../kit/icon.component';
import { QUICK_ACTIONS, SEARCH_ITEMS, SearchResult } from './search-items';

/** The old top bar's "Create" menu; shown here while the search box is empty. */
const CREATE_ITEMS: SearchResult[] = [
  { kind: 'action', groupLabel: 'Create', icon: 'monetization_on', breadcrumb: '+', title: 'New Deal', description: '', route: '/sales', tab: 'deals', actionId: 'new-deal' },
  { kind: 'action', groupLabel: 'Create', icon: 'person_add', breadcrumb: '+', title: 'New Partner', description: '', route: '/partners', tab: 'Customer', actionId: 'new-partner' },
  { kind: 'action', groupLabel: 'Create', icon: 'support_agent', breadcrumb: '+', title: 'New Ticket', description: '', route: '/tickets', actionId: 'new-ticket' },
  { kind: 'action', groupLabel: 'Create', icon: 'task_alt', breadcrumb: '+', title: 'New Task', description: '', route: '/tasks' },
  { kind: 'action', groupLabel: 'Create', icon: 'campaign', breadcrumb: '+', title: 'New Campaign', description: '', route: '/marketing' },
];

/** Global search and create (Ctrl/Cmd+K), in the popover style. Same sources and navigation as bento-crm's top-bar search. */
@Component({
  selector: 'app-search-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, IconComponent, TranslatePipe],
  template: `
    @if (open()) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events,@angular-eslint/template/interactive-supports-focus -->
      <div class="scrim flex items-start justify-center p-4 pt-[12vh]" (click)="onScrim($event)">
        <div class="popover flex max-h-[70vh] w-full max-w-[560px] flex-col p-3" role="dialog" aria-modal="true" [attr.aria-label]="'nx.search.title' | translate" cdkTrapFocus>
          <label class="flex items-center gap-3 rounded-[10px] bg-surface px-4">
            <app-icon name="search" />
            <input #box class="h-11 min-w-0 flex-1 border-0 bg-transparent text-[14px] outline-none" [placeholder]="'nx.search.placeholder' | translate" [attr.aria-label]="'nx.search.title' | translate"
              [value]="query()" (input)="onInput(box.value)" (keydown)="onKey($event)" />
            <span class="chip chip-white">Esc</span>
          </label>
          <div class="mt-2 min-h-0 flex-1 overflow-y-auto" role="listbox">
            @for (item of results(); track $index) {
              @if ($first || results()[$index - 1].groupLabel !== item.groupLabel) {
                <p class="px-3 pb-1 pt-3 text-th font-semibold uppercase tracking-[0.06em] text-secondary">{{ item.groupLabel }}</p>
              }
              <button type="button" role="option" [attr.aria-selected]="$index === index()" class="arow w-full border-0 bg-transparent text-start" [class.is-open]="$index === index()"
                (click)="go(item)" (mouseenter)="index.set($index)">
                <span class="arow-icon"><app-icon [name]="item.icon" /></span>
                <span class="min-w-0 flex-1">
                  <span class="arow-title block truncate">{{ item.title }}</span>
                  @if (item.description) { <span class="arow-sub block truncate">{{ item.description }}</span> }
                </span>
                <span class="arow-age">{{ item.breadcrumb }}</span>
              </button>
            } @empty {
              <p class="px-3 py-8 text-center text-[13px] text-secondary">{{ 'nx.search.empty' | translate }}</p>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class SearchPaletteComponent {
  /** Returns nothing on purpose: a handler that returns false would cancel the click, and with it a form submit inside. */
  protected onScrim(e: Event): void { if (e.target === e.currentTarget) this.closed.emit(); }

  private state = inject(CrmStateService);
  private router = inject(Router);
  private dealsService = inject(DealsService);
  private partnersService = inject(PartnersService);
  private invoicesService = inject(InvoicesService);
  private ticketsService = inject(TicketsService);

  open = input(false);
  /** Text the palette opens with (a voice search, for example). */
  seed = input('');
  closed = output<void>();
  private box = viewChild<ElementRef<HTMLInputElement>>('box');
  protected query = signal('');
  protected index = signal(0);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.query.set(this.seed());
      this.index.set(0);
      this.dealsService.load();
      this.partnersService.load();
      this.ticketsService.load();
      this.invoicesService.load();
      setTimeout(() => this.box()?.nativeElement.focus(), 50);
    });
  }

  protected results = computed<SearchResult[]>(() => {
    const q = this.query().toLowerCase().trim();
    if (!q) return CREATE_ITEMS;

    const pages: SearchResult[] = SEARCH_ITEMS.filter(item =>
      item.mainMenu.toLowerCase().includes(q) || item.action.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q) ||
      (item.submenu && item.submenu.toLowerCase().includes(q))
    ).slice(0, 6).map(item => ({
      kind: 'page' as const, groupLabel: 'Pages', icon: item.subIcon || item.mainIcon, breadcrumb: item.mainMenu,
      title: item.submenu || item.mainMenu, description: item.action, route: item.mainRoute, tab: item.tab,
    }));
    const actions: SearchResult[] = QUICK_ACTIONS.filter(a => a.label.toLowerCase().includes(q) || a.keywords.toLowerCase().includes(q)).slice(0, 4).map(a => ({
      kind: 'action' as const, groupLabel: 'Actions', icon: a.icon, breadcrumb: '>', title: a.label, description: a.description, route: a.route, tab: a.tab, actionId: a.actionId,
    }));
    const deals: SearchResult[] = this.dealsService.allDeals()
      .filter(d => d.title?.toLowerCase().includes(q) || d.dealNumber?.toLowerCase().includes(q)).slice(0, 5)
      .map(d => ({ kind: 'deal' as const, groupLabel: 'Deals', icon: 'monetization_on', breadcrumb: 'Sales', title: d.title, description: `${this.money(d.amount)} · ${d.stage}`, entityId: d.id }));
    const partners: SearchResult[] = this.partnersService.allPartners()
      .filter(p => p.name?.toLowerCase().includes(q)).slice(0, 5)
      .map(p => ({
        kind: 'partner' as const, groupLabel: 'Partners', icon: p.type === 'Vendor' ? 'store' : p.type === 'Prospect' ? 'person_search' : 'people',
        breadcrumb: p.type === 'Vendor' ? 'Supplier' : (p.type || 'Partner'), title: p.name, description: p.email || p.phone || 'No contact info', tab: p.type, entityId: p.id,
      }));
    const leads: SearchResult[] = this.state.leadsData()
      .filter(l => l.name?.toLowerCase().includes(q) || l.companyName?.toLowerCase().includes(q)).slice(0, 5)
      .map(l => ({ kind: 'lead' as const, groupLabel: 'Leads', icon: 'filter_alt', breadcrumb: l.companyName || 'Lead', title: l.name, description: `${l.status} · Score ${l.score}`, entityId: l.id }));
    const tickets: SearchResult[] = this.ticketsService.allTickets()
      .filter(t => t.title?.toLowerCase().includes(q)).slice(0, 5)
      .map(t => ({ kind: 'ticket' as const, groupLabel: 'Tickets', icon: 'support_agent', breadcrumb: t.priority, title: t.title, description: t.status, entityId: t.id }));
    const invoices: SearchResult[] = this.invoicesService.allInvoices()
      .filter(i => i.invoiceNumber?.toLowerCase().includes(q) || i.customerName?.toLowerCase().includes(q)).slice(0, 5)
      .map(i => ({
        kind: 'invoice' as const, groupLabel: 'Invoices', icon: 'receipt', breadcrumb: i.type, title: i.invoiceNumber || i.customerName || 'Invoice',
        description: `${this.money(i.amount)} · ${i.status}`, tab: i.type, entityId: i.id,
      }));
    return [...pages, ...actions, ...deals, ...partners, ...leads, ...tickets, ...invoices].slice(0, 24);
  });

  private money(amount: number): string {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount || 0) + ' MAD';
  }

  protected onInput(v: string): void { this.query.set(v); this.index.set(0); }

  protected onKey(e: KeyboardEvent): void {
    const items = this.results();
    if (e.key === 'Escape') { this.closed.emit(); return; }
    if (!items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.index.update(i => (i + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.index.update(i => (i - 1 + items.length) % items.length); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = items[this.index()]; if (it) this.go(it); }
  }

  protected go(item: SearchResult): void {
    this.closed.emit();
    switch (item.kind) {
      case 'page':
        if (item.tab) this.state.navigateTab.set(item.tab);
        void this.router.navigate([item.route], { queryParams: item.tab ? { tab: item.tab } : {} });
        return;
      case 'action':
        if (item.tab) this.state.navigateTab.set(item.tab);
        if (item.actionId) this.state.pendingQuickAction.set({ id: item.actionId });
        void this.router.navigate([item.route]);
        return;
      case 'deal': void this.router.navigate(['/sales/deals', item.entityId]); return;
      case 'lead': void this.router.navigate(['/partners/lead', item.entityId]); return;
      case 'partner':
        if (item.tab) this.state.partnersSubTab.set(item.tab as 'Customer' | 'Prospect' | 'Vendor' | 'Lead');
        void this.router.navigate(['/partners'], { queryParams: item.tab && item.tab !== 'Lead' ? { tab: item.tab } : {} });
        return;
      case 'ticket': void this.router.navigate(['/tickets', item.entityId]); return;
      case 'invoice':
        if (item.tab) this.state.financeSubTab.set(item.tab as 'Customer' | 'Vendor' | 'Recovery');
        void this.router.navigate(['/finance'], { queryParams: item.tab === 'Vendor' ? { tab: 'Vendor' } : {} });
        return;
    }
  }
}
