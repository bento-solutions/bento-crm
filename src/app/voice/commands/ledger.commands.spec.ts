import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { ledgerCommands } from './ledger.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The ledger commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(ledgerCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...ledgerCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('ledger voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with ledger.', () => expect(ledgerCommands().filter(c => !c.id.startsWith('ledger.')).map(c => c.id)).toEqual([]));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const period = lang === 'fr' ? 'hier' : 'yesterday';
      // A period command ends with its period blank; the blanks before it take a plain value.
      const said = c.id.endsWith('.period')
        ? grammar.example(c, lang).replace(/…$/, period).replace(/…/g, '12')
        : grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('export the books for my accountant')).toEqual(['ledger.export']);
    expect(ids('open the financial statements')).toEqual(['ledger.tab.statements']);
    expect(ids('create account 6125 called Fuel')).toEqual(['ledger.accounts.create']);
    expect(ids('add a ledger account')).toEqual(['ledger.accounts.form']);
    expect(ids('rename account 6125 to Fuel and oil')).toEqual(['ledger.accounts.rename']);
    expect(ids('deactivate account 6125')).toEqual(['ledger.accounts.deactivate']);
    expect(ids('delete ledger account 6125')).toEqual(['ledger.accounts.delete']);
    expect(ids('show the accounts of class 6')).toEqual(['ledger.accounts.class']);
    expect(ids('new journal entry')).toEqual(['ledger.entries.new']);
    expect(ids('create a journal entry for Bank charges of March')).toEqual(['ledger.entries.new.described']);
    expect(ids('post the entry')).toEqual(['ledger.entries.post']);
    expect(ids('open journal entry OD-2026-0012')).toEqual(['ledger.entries.open']);
    expect(ids('reverse journal entry number 12')).toEqual(['ledger.entries.reverse']);
    expect(ids('reverse this entry')).toEqual(['ledger.entries.reverse.open']);
    expect(ids('confirm the reversal')).toEqual(['ledger.entries.reverse.confirm']);
    expect(ids('show the general ledger for account 4411 for last month')).toEqual(['ledger.gl.account.period']);
    expect(ids('show the general ledger of account 4411')).toEqual(['ledger.gl.account']);
    expect(ids('show the general ledger for accounts 6 to 7')).toEqual(['ledger.gl.range']);
    expect(ids('export the general ledger')).toEqual(['ledger.gl.export']);
    expect(ids('show the trial balance for this year')).toEqual(['ledger.trial.period']);
    expect(ids('export the trial balance as csv')).toEqual(['ledger.trial.export']);
    expect(ids('create a cost center ADM called Administration')).toEqual(['ledger.cc.create']);
    expect(ids('add a cost center')).toEqual(['ledger.cc.form']);
    expect(ids('delete the cost center Administration')).toEqual(['ledger.cc.delete']);
    expect(ids('exporte la comptabilité pour le comptable', 'fr')).toEqual(['ledger.export']);
    expect(ids('ouvre le bilan', 'fr')).toEqual(['ledger.tab.statements']);
    expect(ids('crée un compte 6125 appelé Carburant', 'fr')).toEqual(['ledger.accounts.create']);
    expect(ids('nouvelle écriture comptable', 'fr')).toEqual(['ledger.entries.new']);
    expect(ids("comptabilise l'écriture", 'fr')).toEqual(['ledger.entries.post']);
    expect(ids("extourne l'écriture numéro 12", 'fr')).toEqual(['ledger.entries.reverse']);
    expect(ids('affiche le grand livre du compte 4411 pour le mois dernier', 'fr')).toEqual(['ledger.gl.account.period']);
    expect(ids('affiche la balance générale pour cette année', 'fr')).toEqual(['ledger.trial.period']);
    expect(ids('exporte la balance en csv', 'fr')).toEqual(['ledger.trial.export']);
    expect(ids('crée un centre de coût ADM appelé Administration', 'fr')).toEqual(['ledger.cc.create']);
  });

  it('leaves the tabs, the dated tabs and the other modules to their own commands', () => {
    expect(ids('open the general ledger')[0]).toMatch(/^nav\./);
    expect(ids('open the trial balance')[0]).toMatch(/^nav\./);
    expect(ids('show the general ledger for last month')[0]).toMatch(/^nav\./);
    expect(ids('show the journal entries for last month')[0]).toMatch(/^nav\./);
    expect(ids('open cost centers')[0]).toMatch(/^nav\./);
    expect(ids('search for Atlas').some(id => id.startsWith('ledger.'))).toBe(false);
    expect(ids('add a bank account').some(id => id.startsWith('ledger.'))).toBe(false);
  });
});
