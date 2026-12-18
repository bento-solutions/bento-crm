import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { documentsCommands } from './documents.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The document commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'documents') ? listed : [...listed, ...documentsCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('documents voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'documents')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, c.id.includes('.period') ? (lang === 'fr' ? 'hier' : 'yesterday') : '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create a recurring invoice called Monthly maintenance for the customer Atlas Motors')).toEqual(['recurring.new.partner.customer']);
    expect(ids('new recurring bill called Office rent')).toEqual(['recurring.new.vendor']);
    expect(ids('new recurring invoice')).toEqual(['recurring.form.customer']);
    expect(ids('pause the recurring invoice Monthly maintenance')).toEqual(['recurring.pause.customer']);
    expect(ids('resume the recurring bill Office rent')).toEqual(['recurring.resume.vendor']);
    expect(ids('run the recurring invoice Monthly maintenance')).toEqual(['recurring.run.customer']);
    expect(ids('create a delivery note')).toEqual(['delivery.new']);
    expect(ids('show delivered delivery notes')).toEqual(['delivery.filter.DELIVERED']);
    expect(ids('new expense report')).toEqual(['expenseReport.new']);
    expect(ids('show posted expense reports')).toEqual(['expenseReport.filter.POSTED']);
    expect(ids('show expense reports for last month')).toEqual(['expenseReport.filter.period']);
    expect(ids('show expense reports of Karim')).toEqual(['expenseReport.filter.employee']);
    expect(ids('add an expense of 120 dirhams')).toEqual(['expenseReport.line.amount']);
    expect(ids('add an expense to the report')).toEqual(['expenseReport.line.add']);
    expect(ids('submit this expense report')).toEqual(['expenseReport.post']);
    expect(ids('reject the expense report')).toEqual(['expenseReport.cancel']);
    expect(ids('delete this expense report')).toEqual(['expenseReport.delete']);
    expect(ids('reimburse the employee')).toEqual(['expenseReport.reimburse']);
    expect(ids('open the statement of the customer Atlas Motors')).toEqual(['balances.open.customer']);
    expect(ids('show the supplier account statement for Maroc Telecom')).toEqual(['balances.open.supplier']);
    expect(ids('export the supplier balances to excel')).toEqual(['balances.export.supplier']);
    expect(ids('download the statement as pdf')).toEqual(['balances.statement.pdf']);
    expect(ids('Crée une facture récurrente appelée Maintenance mensuelle', 'fr')).toEqual(['recurring.new.customer']);
    expect(ids('suspends la facture fournisseur récurrente Loyer', 'fr')).toEqual(['recurring.pause.vendor']);
    expect(ids('nouveau bon de livraison', 'fr')).toEqual(['delivery.new']);
    expect(ids('affiche les bons de livraison livrés', 'fr')).toEqual(['delivery.filter.DELIVERED']);
    expect(ids('crée une note de frais', 'fr')).toEqual(['expenseReport.new']);
    expect(ids('affiche les notes de frais remboursées', 'fr')).toEqual(['expenseReport.filter.REIMBURSED']);
    expect(ids('comptabilise la note de frais', 'fr')).toEqual(['expenseReport.post']);
    expect(ids('supprime cette note de frais', 'fr')).toEqual(['expenseReport.delete']);
    expect(ids('rembourse cette note de frais', 'fr')).toEqual(['expenseReport.reimburse']);
    expect(ids('ouvre le relevé de compte du client Atlas Motors', 'fr')).toEqual(['balances.open.customer']);
    expect(ids('exporte les soldes fournisseurs en excel', 'fr')).toEqual(['balances.export.supplier']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('balances.search.customer');
    expect(ids('show the supplier statement for Maroc Telecom')).toEqual(['partners.open']);
    expect(ids('open recurring invoices')[0]).toMatch(/^nav\./);
    expect(ids('open delivery notes')[0]).toMatch(/^nav\./);
    expect(ids('open expense reports')[0]).toMatch(/^nav\./);
    expect(ids('open supplier balances')[0]).toMatch(/^nav\./);
    expect(ids('show customer balances')[0]).toMatch(/^nav\./);
  });
});
