import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { bankCommands } from './bank.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The bank commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'bank') ? listed : [...listed, ...bankCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('bank voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with bank.', () => expect(bankCommands().filter(c => !c.id.startsWith('bank.')).map(c => c.id)).toEqual([]));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'bank')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, c.id.endsWith('.period') ? (lang === 'fr' ? 'hier' : 'yesterday') : '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the unmatched bank transactions')).toEqual(['bank.tx.status.UNMATCHED']);
    expect(ids('show the lines to reconcile')).toEqual(['bank.tx.status.UNMATCHED']);
    expect(ids('list uncategorized transactions')).toEqual(['bank.tx.uncategorized']);
    expect(ids('show bank transactions for last month')).toEqual(['bank.tx.period']);
    expect(ids('search for Maroc Telecom in the bank transactions')).toEqual(['bank.tx.search']);
    expect(ids('match this line')).toEqual(['bank.tx.match']);
    expect(ids('match this line as an advance from Atlas Motors')).toEqual(['bank.tx.matchAdvance']);
    expect(ids('unmatch this transaction')).toEqual(['bank.tx.unmatch']);
    expect(ids('ignore this line')).toEqual(['bank.tx.ignore']);
    expect(ids('categorize this line as Rent')).toEqual(['bank.tx.setCategory']);
    expect(ids('validate the selected lines')).toEqual(['bank.journal.validateSelected']);
    expect(ids('add a bank account called Main account')).toEqual(['bank.accounts.add']);
    expect(ids('import a bank statement')).toEqual(['bank.accounts.import']);
    expect(ids('import a statement for the account Main account')).toEqual(['bank.accounts.import']);
    expect(ids('record a cash payment of 250 dirhams for office supplies')).toEqual(['bank.register.new.OUT']);
    expect(ids('create a rule for lines containing Maroc Telecom in the category Telecom')).toEqual(['bank.rules.add']);
    expect(ids('affiche les transactions bancaires non rapprochées', 'fr')).toEqual(['bank.tx.status.UNMATCHED']);
    expect(ids('affiche les lignes rapprochées', 'fr')).toEqual(['bank.tx.status.MATCHED']);
    expect(ids('ignore cette ligne', 'fr')).toEqual(['bank.tx.ignore']);
    expect(ids('annule le rapprochement de cette ligne', 'fr')).toEqual(['bank.tx.unmatch']);
    expect(ids('importe un relevé bancaire', 'fr')).toEqual(['bank.accounts.import']);
    expect(ids('ajoute un compte bancaire', 'fr')).toEqual(['bank.accounts.add']);
    expect(ids('enregistre une sortie de caisse de 250 dirhams pour fournitures', 'fr')).toEqual(['bank.register.new.OUT']);
    expect(ids('valide les lignes sélectionnées', 'fr')).toEqual(['bank.journal.validateSelected']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('bank.tx.search');
    expect(ids('open the bank journal')[0]).toMatch(/^nav\./);
    expect(ids('open the cash register')[0]).toMatch(/^nav\./);
    expect(ids('open bank')[0]).toMatch(/^nav\./);
    expect(ids('show the bank journal for last month')[0]).toMatch(/^nav\./);
  });
});
