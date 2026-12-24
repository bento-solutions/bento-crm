import { describe, expect, it } from 'vitest';
import { ComplianceCheck, ComplianceReference } from '../../services/domains/compliance.service';
import { confirmedCount, gap, groupByKind, referenceTone, severityTone, worstByKind } from './compliance-core';

const c = (kind: ComplianceCheck['kind'], severity: ComplianceCheck['severity'], extra: Partial<ComplianceCheck> = {}): ComplianceCheck =>
  ({ kind, severity, code: 'BELOW', ...extra });

describe('compliance core', () => {
  const checks = [c('PAYSLIP_EMPLOYEE', 'WARNING'), c('SMIG', 'ERROR', { value: 3000, limit: 3416.75 }), c('OVERTIME_YEAR', 'WARNING'),
    c('SMIG', 'ERROR'), c('OVERTIME_YEAR', 'ERROR')];

  it('groups in the report order and leaves empty kinds out', () => {
    expect(groupByKind(checks).map(g => [g.kind, g.checks.length])).toEqual([['SMIG', 2], ['OVERTIME_YEAR', 2], ['PAYSLIP_EMPLOYEE', 1]]);
    expect(groupByKind(checks, 'WARNING').map(g => g.kind)).toEqual(['OVERTIME_YEAR', 'PAYSLIP_EMPLOYEE']);
    expect(groupByKind(checks, 'INFO')).toEqual([]);
  });

  it('keeps the worst severity of each kind', () => {
    const w = worstByKind(checks);
    expect(w.get('OVERTIME_YEAR')).toBe('ERROR');
    expect(w.get('PAYSLIP_EMPLOYEE')).toBe('WARNING');
    expect(w.has('WORK_DAY')).toBe(false);
  });

  it('measures the gap to the limit', () => {
    expect(gap(checks[1])).toBe(416.75);
    expect(gap(c('OVERTIME_YEAR', 'ERROR', { value: 105, limit: 100 }))).toBe(5);
    expect(gap(checks[0])).toBeNull();
  });

  it('tones severities and references', () => {
    expect(severityTone('ERROR')).toBe('neg');
    expect(severityTone('WARNING')).toBe('axis');
    expect(severityTone('INFO')).toBe('neutral');
    const refs: ComplianceReference[] = [{ code: 'A', unit: 'MAD', status: 'CONFIRMED' }, { code: 'B', unit: 'MAD', status: 'A_VERIFIER' },
      { code: 'C', unit: 'MAD', status: 'OVERRIDE' }, { code: 'D', unit: 'MAD', status: 'CONVENTION' }];
    expect(refs.map(referenceTone)).toEqual(['pos', 'neg', 'neutral', 'neutral']);
    expect(confirmedCount(refs)).toBe(2);
  });
});
