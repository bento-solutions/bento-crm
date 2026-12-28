import { describe, expect, it } from 'vitest';
import { readContributions } from './contributions-core';

describe('contributions-core', () => {
  const now = new Date(2026, 11, 27);
  const read = (t: string, d = now) => readContributions(t, d);

  it('reads the contributions and the period of a sentence', () => {
    expect(read('AMO details for January')).toEqual({ period: '2026-01', contributions: ['AMO'], family: false });
    expect(read('AMO and CIMR details for 2026')).toEqual({ period: '2026', contributions: ['AMO', 'CIMR'], family: false });
    expect(read('la CNSS et la CIMR de 2026').contributions).toEqual(['CNSS', 'CIMR']);
    expect(read("l'IR de février 2025")).toEqual({ period: '2025-02', contributions: ['IR'], family: false });
    expect(read('taxe de formation et prestations familiales de cette année')).toEqual({ period: '2026', contributions: ['FAMILY_ALLOWANCE', 'TRAINING_TAX'], family: false });
    expect(read('contributions for march with the family members')).toEqual({ period: '2026-03', contributions: [], family: true });
  });

  it('takes a month without a year as the latest one, and counts back over the new year', () => {
    const january = new Date(2027, 0, 5);
    expect(read('cnss for december', january).period).toBe('2026-12');
    expect(read('cnss for january', january).period).toBe('2027-01');
    expect(read('cnss du mois dernier', january).period).toBe('2026-12');
    expect(read('cnss of last year', january).period).toBe('2026');
  });

  it('does not guess a period it was not given', () => expect(read('cnss details').period).toBeNull());
});
