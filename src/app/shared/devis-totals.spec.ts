import { describe, expect, it } from 'vitest';
import { devisLineTotal, devisTotals } from './devis-totals';

describe('devis totals', () => {
  it('adds 20 % VAT to the summed lines, like the PDF', () => {
    const lines = [
      { product: 'Audit', qty: 2, unitPrice: 4500 },
      { product: 'Formation', qty: 1, unitPrice: 12000 },
    ];
    expect(devisTotals(lines)).toEqual({ ht: 21000, vat: 4200, ttc: 25200 });
  });

  it('reads numbers sent as text and a missing quantity as one', () => {
    expect(devisLineTotal({ qty: '3', unitPrice: '19.99' })).toBe(59.97);
    expect(devisLineTotal({ unitPrice: 250 })).toBe(250);
    expect(devisLineTotal({ qty: 2, unitPrice: undefined })).toBe(0);
  });

  it('takes VAT per rate, whether the rate is written 0.1 or 10', () => {
    const lines = [
      { product: 'A', qty: 1, unitPrice: 1000 },
      { product: 'B', qty: 1, unitPrice: 1000, vatRate: 10 },
      { product: 'C', qty: 1, unitPrice: 500, taxRate: 0.1 },
    ];
    expect(devisTotals(lines)).toEqual({ ht: 2500, vat: 350, ttc: 2850 });
  });

  it('skips blank lines and falls back to the opportunity value without lines', () => {
    expect(devisTotals([{ product: '', description: '', qty: 1, unitPrice: 0 }], 1000)).toEqual({ ht: 1000, vat: 200, ttc: 1200 });
    expect(devisTotals(undefined)).toEqual({ ht: 0, vat: 0, ttc: 0 });
  });

  it('adds no VAT to a devis without VAT, even on a line with its own rate', () => {
    const lines = [
      { product: 'A', qty: 1, unitPrice: 1000 },
      { product: 'B', qty: 2, unitPrice: 500, vatRate: 0.1 },
    ];
    expect(devisTotals(lines, 0, false)).toEqual({ ht: 2000, vat: 0, ttc: 2000 });
    expect(devisTotals([], 1000, false)).toEqual({ ht: 1000, vat: 0, ttc: 1000 });
  });

  it('rounds each line to the centime before summing', () => {
    expect(devisTotals([{ product: 'x', qty: 3, unitPrice: 0.335 }])).toEqual({ ht: 1.01, vat: 0.2, ttc: 1.21 });
  });
});
