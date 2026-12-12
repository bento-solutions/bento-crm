import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CashForecastChartComponent } from './cash-forecast-chart.component';
import { ForecastBasisService } from './forecast-basis';
import { ForecastMonth } from '../../services/domains/cash-plan.service';

const month = (month: string, ri: number, ei: number, ro: number, eo: number): ForecastMonth =>
  ({ month, realisticIn: ri, estimatedIn: ei, realisticOut: ro, estimatedOut: eo, net: 0, balance: 0 });

const stopsOf = (el: HTMLElement) =>
  [...el.querySelectorAll('stop')].map(s => (s.getAttribute('stop-color') ?? '').replace('var(--color-flow-', '').replace(')', ''));

describe('cash forecast chart', () => {
  beforeEach(() => {
    try { localStorage.removeItem('bento_next_forecast_basis'); } catch { /* none */ }
    TestBed.inject(ForecastBasisService).reset();
  });

  function render() {
    const fixture = TestBed.createComponent(CashForecastChartComponent);
    fixture.componentRef.setInput('cash', 300);
    fixture.componentRef.setInput('months', [
      month('2026-12', 150, 0, 100, 50),   // starts with 300, pays 150: green; ends 300
      month('2027-01', 0, 400, 200, 200),  // starts with 300: covers the 200 due, not the 400: orange
      month('2027-02', 0, 0, 250, 0),      // invoiced only: starts with -100, short of 250: red
    ]);
    fixture.detectChanges();
    return fixture;
  }

  it('colours each month by whether its starting cash, from invoiced income, covers its own expenses', () => {
    const fixture = render();
    expect(stopsOf(fixture.nativeElement)).toEqual(['ok', 'tight', 'short']);
    // A smooth curve: Bézier segments, no straight corners.
    expect(fixture.nativeElement.querySelector('path[stroke^="url("]').getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+ C/);
  });

  it('counts estimated deals too when switched to invoiced + estimated', () => {
    const fixture = render();
    const tabs = [...fixture.nativeElement.querySelectorAll('[role=radio]')] as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();
    // January's 400 of deals lift February's starting cash to 300: it covers its 250.
    expect(stopsOf(fixture.nativeElement)).toEqual(['ok', 'tight', 'ok']);
  });
});
