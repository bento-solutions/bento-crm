import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/** How often a fixed charge comes back (bento-api RecurringInvoice.Frequency). */
export type FixedFrequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export const FIXED_FREQUENCIES: FixedFrequency[] = ['MONTHLY', 'QUARTERLY', 'YEARLY', 'WEEKLY'];

/** What a fixed supplier bill is, so the cash plan does not count it again from bank lines of that category. */
export const FIXED_CATEGORIES = ['RENT', 'UTILITIES', 'TELECOM', 'SOFTWARE', 'SALARIES', 'SOCIAL_CHARGES', 'LOAN', 'INSURANCE', 'OTHER'];

/** The fixed-charge fields of an expense or a supplier bill (bento-api V50). */
export interface FixedChargeFields {
  fixedCharge: boolean;
  fixedFrequency?: FixedFrequency | null;
  fixedUntil?: string | null;
  /** Supplier bills only: an expense has its own category. */
  fixedCategory?: string | null;
}

export type CashSource = 'RECEIVABLE' | 'PAYABLE' | 'RECURRING_INVOICE' | 'PIPELINE' | 'FIXED_CHARGE' | 'RECURRING_COST'
  | 'PURCHASE_ORDER' | 'VAT' | 'TAX' | 'PAYROLL';
export type Coverage = 'RED' | 'BLUE' | 'GREEN';

/** Sources in the order the chart stacks them: money in first, then money out. */
export const CASH_IN: CashSource[] = ['RECEIVABLE', 'RECURRING_INVOICE', 'PIPELINE'];
export const CASH_OUT: CashSource[] = ['PAYABLE', 'PAYROLL', 'FIXED_CHARGE', 'RECURRING_COST', 'PURCHASE_ORDER', 'VAT', 'TAX'];

export interface CashWeek {
  weekStart: string;
  inflow: Partial<Record<CashSource, number>>;
  outflow: Partial<Record<CashSource, number>>;
  totalIn: number;
  totalOut: number;
  balance: number;
  status: Coverage;
}

export interface CashItem {
  date: string;
  /** The day the flow is counted from: a deal's finish (its invoicing day), a charge's occurrence, a tax period's end. */
  basisDate: string | null;
  source: CashSource;
  label: string | null;
  /** Expense or bank category, the tax kind (TVA, IS_INSTALLMENT...), or for PAYROLL: NET_PAY, CNSS or IR_SALARIES (label is then the month, YYYY-MM). */
  category: string | null;
  amount: number;
  vat: number;
  refType: 'INVOICE' | 'EXPENSE' | 'DEAL' | 'PURCHASE_ORDER' | 'TAX_DEADLINE' | 'PAYROLL_RUN' | null;
  refId: string | null;
  estimated: boolean;
}

export interface CashGap {
  code: 'DEALS_WITHOUT_DATE' | 'OVERDUE_RECEIVABLES' | 'FIXED_CHARGES_FROM_BANK' | 'NO_TAX_PROFILE' | 'TAX_AMOUNT_UNKNOWN' | 'VAT_FROM_LEDGER_FAILED';
  count: number;
  amount: number | null;
  items: { id: string | null; label: string | null; amount: number | null; date: string | null }[];
}

/** GET /bank/cash-plan. */
export interface CashPlan {
  today: string;
  end: string;
  pipelineIncluded: boolean;
  band: number;
  cash: { bank: number; cashRegister: number | null; total: number };
  totals: {
    receivables: number; payables: number; netWorkingCapital: number; pipeline: number; recurringInvoices: number;
    fixedCharges: number; purchaseOrders: number; vat: number; otherTaxes: number; inflow: number; outflow: number; endBalance: number;
    /** Net pay, CNSS and IR of the employees (positive); absent from an older bento-api. */
    payroll?: number;
  };
  coverage: { status: Coverage; lowestBalance: number; lowestWeek: string | null; firstRedWeek: string | null; redWeeks: number; blueWeeks: number; greenWeeks: number };
  weeks: CashWeek[];
  items: CashItem[];
  gaps: CashGap[];
  assumptions: { defaultVatRate: number; customerTermsDays: number; supplierTermsDays: number; dealAmountsBeforeVat: boolean };
}

/** The cash plan (PAYMENTS_READ) and the fixed-charge switch of expenses and supplier bills. */
@Injectable({ providedIn: 'root' })
export class CashPlanApi extends BaseApiService {
  plan(months: number, band: number, pipeline: boolean): Observable<CashPlan> {
    return this.get<CashPlan>('/bank/cash-plan', { months, band, pipeline: String(pipeline) });
  }

  /** PAYMENTS_WRITE. */
  setExpenseFixed(id: string, body: FixedChargeFields): Observable<unknown> {
    return this.patch(`/expenses/${id}/fixed-charge`, body);
  }

  /** INVOICES_WRITE; supplier bills only. */
  setBillFixed(id: string, body: FixedChargeFields): Observable<unknown> {
    return this.patch(`/invoices/${id}/fixed-charge`, body);
  }
}

// ── Cash forecast (bento-api GET /bank/cash-forecast) ──

export type ForecastGroup = 'REALISTIC_IN' | 'ESTIMATED_IN' | 'REALISTIC_OUT' | 'ESTIMATED_OUT';
export const FORECAST_GROUPS: ForecastGroup[] = ['REALISTIC_IN', 'ESTIMATED_IN', 'REALISTIC_OUT', 'ESTIMATED_OUT'];

export interface ForecastSettings { provisionPercent: number; openDealProbability: number; projectDays: number; isRate: number }

export interface ForecastLine {
  date: string;
  group: ForecastGroup;
  /** A cash-plan source, or PROVISION / CORPORATE_TAX. */
  source: string;
  label: string | null;
  amount: number;
  /** Why this amount and date: DUE_DATE, DELAY:n, OPEN_DEAL:p, WON_DEAL, PROJECT_DAYS:n, PROVISION:p, IS_RETURN:r… */
  basis: string | null;
  refType: string | null;
  refId: string | null;
}

export interface ForecastMonth {
  month: string;
  realisticIn: number; estimatedIn: number; realisticOut: number; estimatedOut: number;
  net: number;
  balance: number;
}

export interface CashForecast {
  today: string;
  months: number;
  cash: number;
  settings: ForecastSettings;
  monthly: ForecastMonth[];
  groups: Record<ForecastGroup, { total: number; bySource: Record<string, number> }>;
  netWorkingCapital: number;
  endBalance: number;
  lowestBalance: number;
  lowestMonth: string | null;
  lines: ForecastLine[];
  taxDeadlines: ForecastLine[];
  notes: string[];
}

@Injectable({ providedIn: 'root' })
export class CashForecastApi extends BaseApiService {
  forecast(months: number): Observable<CashForecast> {
    return this.get<CashForecast>('/bank/cash-forecast', { months });
  }
  /** ADMIN_ACCESS to save. */
  saveSettings(s: ForecastSettings): Observable<ForecastSettings> {
    return this.put<ForecastSettings>('/bank/cash-forecast/settings', s);
  }
}
