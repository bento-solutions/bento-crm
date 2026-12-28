import { describe, expect, it } from 'vitest';
import { Lead } from '../../services/crm-state.service';
import { buildLeadFacts } from './lead-facts';

function basicRows(lead: Partial<Lead>) {
  const rows = buildLeadFacts({ name: 'Nihad', ...lead } as Lead, 'Unassigned', '', '')[0].rows;
  const row = (label: string) => rows.find(r => r.label === label);
  return { email: row('nx.col.email'), phone: row('nx.p.phone') };
}

describe('Lead facts: email and phone', () => {
  it('shows the lead\'s own email and phone when a reload left it without contacts', () => {
    const { email, phone } = basicRows({ email: 'a@example.com', phone: '+212600000000', contacts: [] });
    expect(email?.value).toBe('a@example.com');
    expect(email?.href).toBe('mailto:a@example.com');
    expect(phone?.value).toBe('+212600000000');
  });

  it('prefers the first contact when there is one', () => {
    const { email, phone } = basicRows({
      email: 'old@example.com', phone: '1',
      contacts: [{ id: 'c', name: 'N', email: 'contact@example.com', phone: '2' }] as Lead['contacts'],
    });
    expect(email?.value).toBe('contact@example.com');
    expect(phone?.value).toBe('2');
  });

  it('leaves both empty, with no mail link, when neither has them', () => {
    const { email, phone } = basicRows({ contacts: [] });
    expect(email?.value).toBe('');
    expect(email?.href).toBeUndefined();
    expect(phone?.value).toBe('');
  });
});
