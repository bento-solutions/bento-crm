import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { EMPTY, of, throwError } from 'rxjs';
import { TranslationLoader } from '../../core/i18n/translation-loader';
import { ApiService } from '../../services/api.service';
import { CrmStateService } from '../../services/crm-state.service';
import { BankApi } from '../../services/domains/bank.service';
import { ExpenseReport, ExpenseReportsApi } from '../../services/domains/expense-reports.service';
import { ExpensesApi } from '../../services/domains/expenses.service';
import { LedgerGroupsStore } from '../../services/domains/ledger-groups.store';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ExpenseReportComponent } from './expense-report.component';

function setup(over: Partial<ExpenseReport>, { write = true, confirmed = true, refused = false } = {}) {
  const report = {
    id: 'r1', number: null, employeeName: 'Karim', title: 'Tanger', status: 'CANCELLED', lines: [], lineCount: 0,
    totals: { ht: 0, vat: 0, ttc: 0 }, attachments: 0, ...over,
  } as unknown as ExpenseReport;
  const api = {
    getOne: vi.fn(() => of(report)),
    remove: vi.fn(() => (refused ? throwError(() => ({ error: { detail: 'no' } })) : of(undefined))),
  };
  const confirm = { ask: vi.fn(async () => confirmed) };
  TestBed.configureTestingModule({
    imports: [ExpenseReportComponent],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'r1' })) } },
      { provide: ExpenseReportsApi, useValue: api },
      { provide: ExpensesApi, useValue: { summary: () => EMPTY } },
      { provide: BankApi, useValue: {} },
      { provide: ApiService, useValue: { getFilesForOwner: () => of([]) } },
      { provide: LedgerGroupsStore, useValue: { ensure: vi.fn(), enabled: signal(false), costCenters: signal([]) } },
      { provide: ConfirmService, useValue: confirm },
      { provide: CrmStateService, useValue: { users: signal([]), breadcrumbLabel: signal(''), hasAuthority: () => write } },
      { provide: TranslationLoader, useValue: { load: () => of({}) } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ExpenseReportComponent);
  fixture.detectChanges();
  const button = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="delete-report"]');
  return { api, confirm, navigate, fixture, button };
}

describe('ExpenseReportComponent: deleting a report', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('offers it on a cancelled report that never got a number, and goes back to the list', async () => {
    const { api, confirm, navigate, fixture, button } = setup({});
    button()!.click();
    await fixture.whenStable();
    expect(confirm.ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(api.remove).toHaveBeenCalledWith('r1');
    expect(navigate).toHaveBeenCalledWith(['/finance/expense-reports'], { replaceUrl: true });
  });

  it('keeps the report when the person declines', async () => {
    const { api, fixture, button } = setup({}, { confirmed: false });
    button()!.click();
    await fixture.whenStable();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('stays on the page when the server refuses', async () => {
    const { navigate, fixture, button } = setup({}, { refused: true });
    button()!.click();
    await fixture.whenStable();
    expect(navigate).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(button()!.disabled).toBe(false);
  });

  it('hides it on numbered or live reports, and from people who cannot write', () => {
    for (const [over, write] of [
      [{ number: 'NF-2026-0001' }, true], [{ status: 'POSTED', number: 'NF-2026-0001' }, true],
      [{ status: 'REIMBURSED', number: 'NF-2026-0001' }, true], [{}, false],
    ] as [Partial<ExpenseReport>, boolean][]) {
      TestBed.resetTestingModule();
      const { fixture, button } = setup(over, { write });
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('expenseReports.statusName');
      expect(button(), JSON.stringify(over)).toBeNull();
    }
  });
});
