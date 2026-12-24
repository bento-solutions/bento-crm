import { describe, expect, it } from 'vitest';
import { Bracket, OrgUnit } from '../../services/domains/hr.service';
import { barPercent, bracketOn, bracketPosition, bracketStatus, depthBelow, flatTree, orgTree, possibleParents, promotionDate, raised, ribValid } from './hr-core';

const unit = (id: string, parentId: string | null, level: number, name = id, position = 0): OrgUnit => ({
  id, parentId, level, name, position, costCenterId: null, costCenterCode: null, costCenterName: null, postsToCode: null,
  postsToName: null, managerEmployeeId: null, managerName: null, headcount: 0,
});
// DG > (DC > Ventes > Export), (DF)
const units = [unit('export', 'ventes', 4), unit('dg', null, 1), unit('df', 'dg', 2, 'Finance', 2), unit('dc', 'dg', 2, 'Commerce', 1),
  unit('ventes', 'dc', 3)];
const cj: Bracket = { effectiveFrom: '2026-01-01', min: 9000, mid: 11000, max: 13000 };

describe('HR step 2 helpers', () => {
  it('builds the org chart parents first, siblings by position', () => {
    const flat = flatTree(orgTree(units));
    expect(flat.map(u => u.id)).toEqual(['dg', 'dc', 'ventes', 'export', 'df']);
    expect(flat.map(u => u.depth)).toEqual([0, 1, 2, 3, 1]);
  });

  it('keeps a moved unit out of its own units and the chart 4 levels deep', () => {
    expect(depthBelow(units, 'dc')).toBe(2);
    // DC (2 levels under it) can only sit under a level-1 unit; not under itself or its units.
    expect(possibleParents(units, 'dc').map(u => u.id)).toEqual(['dg']);
    expect(possibleParents(units, 'export').map(u => u.id).sort()).toEqual(['dc', 'df', 'dg', 'ventes']);
    // A new unit can go anywhere but under a level-4 unit.
    expect(possibleParents(units, null).map(u => u.id)).not.toContain('export');
  });

  it('applies a promotion on the 1st of the following month', () => {
    expect(promotionDate('2026-03-14')).toBe('2026-04-01');
    expect(promotionDate('2026-12-31')).toBe('2027-01-01');
    expect(raised(8000, 'PERCENT', 0.08)).toBe(8640);
    expect(raised(8000, 'AMOUNT', 1500)).toBe(9500);
  });

  it('places a salary in its bracket', () => {
    expect(bracketPosition(12000, cj)).toBe(75);
    expect(bracketPosition(8000, cj)).toBe(-25);
    expect(bracketPosition(8000, null)).toBeNull();
    expect(bracketStatus(8999, cj)).toBe('BELOW');
    expect(bracketStatus(13000, cj)).toBe('INSIDE');
    expect(bracketStatus(13001, cj)).toBe('ABOVE');
    expect(bracketStatus(null, cj)).toBe('NO_BRACKET');
    expect(barPercent(-25)).toBe(0);
    expect(barPercent(130)).toBe(100);
    const grade = { brackets: [{ ...cj, effectiveFrom: '2027-01-01', min: 9500 }, cj] };
    expect(bracketOn(grade, '2026-12-31')?.min).toBe(9000);
    expect(bracketOn(grade, '2027-01-01')?.min).toBe(9500);
    expect(bracketOn(grade, '2025-01-01')).toBeNull();
  });

  it('checks a RIB has 24 digits', () => {
    expect(ribValid('011 780 0000123456789012 34')).toBe(true);
    expect(ribValid('')).toBe(true);
    expect(ribValid('12345')).toBe(false);
    expect(ribValid('01178000001234567890123A')).toBe(false);
  });
});
