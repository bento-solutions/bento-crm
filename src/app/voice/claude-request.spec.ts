import { describe, expect, it } from 'vitest';
import { claudeRequest } from './voice-claude';

describe('claudeRequest', () => {
  it('takes the request after the "Bento" wake word, as it was said', () => {
    expect(claudeRequest('Bento, which supplier bills are unpaid?')).toBe('which supplier bills are unpaid?');
    expect(claudeRequest('Ask Bento to book Atlas’s bill F-1001')).toBe('book Atlas’s bill F-1001');
    expect(claudeRequest('Hey Bento what is overdue')).toBe('what is overdue');
    expect(claudeRequest('Ben to, open the CRM.')).toBe('open the CRM.');
    expect(claudeRequest('Demande à Bento de créer une tâche')).toBe('créer une tâche');
  });
  it('leaves every other sentence to the command list', () => {
    expect(claudeRequest('open invoices')).toBeNull();
    expect(claudeRequest('turn on claude')).toBeNull();
    expect(claudeRequest('Claude, open the CRM')).toBeNull();
    expect(claudeRequest('bentonite invoices')).toBeNull();
  });
  it('is empty when nothing follows', () => expect(claudeRequest('Bento')).toBe(''));
});
