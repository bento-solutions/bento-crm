import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CrmStateService } from '../../services/crm-state.service';
import { EXPENSE_REPORT_STATUSES, ExpenseReport, ExpenseReportStatus, ExpenseReportsApi } from '../../services/domains/expense-reports.service';
import { formatMoney, shortDate } from '../../shared/bank.util';
import { errorDetail } from '../bank/bank-labels';
import { expenseReportBadge, periodText } from './expense-report-labels';
import { PageComponent } from '../../kit/page.component';
import { IconComponent } from '../../kit/icon.component';
import { PaginatorComponent } from '../../kit/paginator.component';
import { EmptyStateComponent } from '../../kit/empty-state.component';
import { VoiceRegistry } from '../../voice/voice-registry.service';
import { voiceDays, voiceLoaded, voicePick } from '../../voice/commands/documents.pick';

/**
 * Account Payables → Expense reports (notes de frais): what employees spent for the company, filtered
 * by status, employee and period. Each report opens on its own page.
 * Logic carried over from bento-crm.
 */
@Component({
  selector: 'app-expense-reports',
  imports: [FormsModule, RouterLink, TranslatePipe, PageComponent, IconComponent, PaginatorComponent, EmptyStateComponent],
  template: `
    <app-page [label]="'expenseReports.title' | translate" [figure]="'' + total()" [trailing]="heroTrailing()"
      [action]="canCreate() ? ('expenseReports.new' | translate) : ''" (act)="openNew()">
      <a routerLink="/finance" [queryParams]="{ tab: 'Expenses' }" class="btn btn-white btn-sm mb-2 self-start">
        <app-icon name="arrow_back" [size]="16" class="rtl:-scale-x-100" /> {{ 'expenseReports.backToExpenses' | translate }}</a>
      <p class="mb-2 text-[13px] text-secondary">{{ 'expenseReports.subtitle' | translate }}</p>

      <section class="card px-3 pb-4 pt-4">
        <div class="grid grid-cols-2 gap-2 px-2 pb-3 min-[768px]:flex min-[768px]:flex-wrap min-[768px]:items-end">
          <label class="block min-w-0 min-[768px]:w-[200px]"><span class="field-label">{{ 'expenseReports.status' | translate }}</span>
            <select class="field" [ngModel]="status()" (ngModelChange)="status.set($event); reload()">
              <option [ngValue]="null">{{ 'expenseReports.allStatuses' | translate }}</option>
              @for (s of statuses; track s) { <option [ngValue]="s">{{ ('expenseReports.statusName.' + s) | translate }}</option> }
            </select></label>
          <label class="block min-w-0 min-[768px]:w-[220px]"><span class="field-label">{{ 'expenseReports.employee' | translate }}</span>
            <input class="field" [ngModel]="employee()" (ngModelChange)="employee.set($event)" (keyup.enter)="reload()" (blur)="reload()"
                   [placeholder]="'expenseReports.employeeSearch' | translate" /></label>
          <label class="block min-w-0"><span class="field-label">{{ 'expenses.from' | translate }}</span>
            <input type="date" class="field num" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
          <label class="block min-w-0"><span class="field-label">{{ 'expenses.to' | translate }}</span>
            <input type="date" class="field num" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
        </div>

        <div class="hscroll">
          <table class="ptable">
            <thead><tr>
              <th>{{ 'expenseReports.number' | translate }}</th>
              <th>{{ 'expenseReports.employee' | translate }}</th>
              <th class="hidden min-[768px]:table-cell">{{ 'expenseReports.titleField' | translate }}</th>
              <th class="hidden min-[640px]:table-cell">{{ 'expenseReports.period' | translate }}</th>
              <th class="text-end">{{ 'expenseReports.totalTtc' | translate }}</th>
              <th>{{ 'expenseReports.status' | translate }}</th>
            </tr></thead>
            <tbody>
              @for (r of reports(); track r.id) {
                <tr class="is-link" (click)="open(r)">
                  <td><button type="button" class="num border-0 bg-transparent p-0 text-start font-medium hover:underline" (click)="$event.stopPropagation(); open(r)">{{ r.number || ('expenseReports.draftNumber' | translate) }}</button></td>
                  <td class="max-w-48 truncate">{{ r.employeeName || '—' }}</td>
                  <td class="hidden max-w-64 truncate min-[768px]:table-cell">{{ r.title || '—' }}</td>
                  <td class="t-muted num hidden whitespace-nowrap min-[640px]:table-cell">{{ period(r) }}</td>
                  <td class="t-num whitespace-nowrap">{{ money(r.totals.ttc) }}</td>
                  <td><span class="chip" [class]="badge(r.status)">{{ ('expenseReports.statusName.' + r.status) | translate }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="6">
                  <app-empty-state icon="receipt_long" [title]="'expenseReports.emptyTitle' | translate" [text]="'expenseReports.emptyText' | translate" />
                </td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (totalPages() > 1) {
          <app-paginator [total]="total()" [sizes]="[10, 20, 50]" [size]="size()" (sizeChange)="size.set(+$event); page.set(0); load()"
                         [page]="page()" (pageChange)="goPage($event)" />
        }
      </section>
    </app-page>
  `,
})
export class ExpenseReportsComponent implements OnInit {
  private api = inject(ExpenseReportsApi);
  private state = inject(CrmStateService);
  private toast = inject(ToastService);
  private i18n = inject(TranslationService);
  private router = inject(Router);

  readonly statuses = EXPENSE_REPORT_STATUSES;
  reports = signal<ExpenseReport[]>([]);
  status = signal<ExpenseReportStatus | null>(null);
  employee = signal('');
  from = signal('');
  to = signal('');
  page = signal(0);
  size = signal(20);
  totalPages = signal(0);
  /** The employee filter last sent, so blur after Enter does not ask twice. */
  private lastQuery = '';

  canCreate(): boolean { return this.state.hasAuthority('PAYMENTS_CREATE'); }

  ngOnInit(): void {
    this.state.breadcrumbLabel.set(this.i18n.t('expenseReports.title'));
    this.load();
  }

  reload(): void {
    this.page.set(0);
    this.load();
  }

  load(): void {
    const q = { status: this.status(), employee: this.employee(), from: this.from() || null, to: this.to() || null, page: this.page(), size: this.size() };
    const key = JSON.stringify(q);
    if (key === this.lastQuery) return;
    this.lastQuery = key;
    this.api.list(q).subscribe({
      next: p => {
        this.reports.set(p.content);
        this.totalPages.set(p.totalPages);
        this.total.set(p.totalElements);
      },
      error: e => {
        this.lastQuery = '';
        this.toast.show(errorDetail(e) || this.i18n.t('expenseReports.error'), { type: 'error' });
      },
    });
  }

  openNew(): void { this.router.navigate(['/finance/expense-reports', 'new']); }
  open(r: ExpenseReport): void { this.router.navigate(['/finance/expense-reports', r.id]); }

  period(r: ExpenseReport): string { return periodText(r.periodFrom, r.periodTo, shortDate); }
  badge(s: string): string { return expenseReportBadge(s); }
  money(v: number): string { return formatMoney(v); }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  /** How many reports the filters match on the server (the hero figure and the paginator's range). */
  protected total = signal(0);
  protected goPage(p: number): void { if (p !== this.page()) { this.page.set(p); this.load(); } }
  /** Grey part of the hero figure: the status the list is filtered on. */
  protected heroTrailing = computed(() => {
    const s = this.status();
    return s ? ' ' + this.i18n.t('expenseReports.statusName.' + s).toLowerCase() : '';
  });

  // Voice commands of this page (voice/commands/documents.commands.ts) act through these.
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'expenseReport.new': () => this.openNew(),
    'expenseReport.filter.status': s => { this.status.set(this.statuses.find(x => x === s) ?? null); this.reload(); },
    'expenseReport.filter.employee': name => { this.employee.set(String(name ?? '')); this.reload(); },
    'expenseReport.filter.period': when => {
      const { from, to } = voiceDays(when);
      this.from.set(from);
      this.to.set(to);
      this.reload();
    },
    'expenseReport.filter.clear': () => {
      this.status.set(null);
      this.employee.set('');
      this.from.set('');
      this.to.set('');
      this.reload();
    },
    'expenseReport.open': async name => {
      await voiceLoaded(this.reports);
      this.open(voicePick(this.reports(), r => `${r.number ?? ''} ${r.employeeName ?? ''} ${r.title ?? ''}`, name));
    },
  }));
}
