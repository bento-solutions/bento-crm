import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { bankCommands } from './bank.commands';
import { ledgerCommands } from './ledger.commands';
import { ledgerClosingCommands } from './ledger-closing.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The closing-side ledger commands next to every other command of the product, whether or not index.ts already lists them. */
const own = new Set(ledgerClosingCommands().map(c => c.id));
const commands = [ledgerCommands(), bankCommands(), ledgerClosingCommands()].reduce(
  (all, extra) => (all.some(c => c.id === extra[0]?.id) ? all : [...all, ...extra]), allCommands());
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('ledger closing voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with ledgerClose.', () => expect(ledgerClosingCommands().filter(c => !c.id.startsWith('ledgerClose.')).map(c => c.id)).toEqual([]));

  it('gives every command English and French phrasings', () => {
    expect(ledgerClosingCommands().filter(c => VOICE_LANGS.some(l => !c.phrases[l]?.length)).map(c => c.id)).toEqual([]);
  });

  it('asks for confirmation and an authority on every command that changes data', () => {
    const writes = ledgerClosingCommands().filter(c => c.writes);
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.filter(c => c.authority !== 'LEDGER_WRITE' && c.authority !== 'LEDGER_CLOSE').map(c => c.id)).toEqual([]);
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, /\.period(\.|$)/.test(c.id) ? (lang === 'fr' ? 'hier' : 'yesterday') : '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the balance sheet for 2025')).toEqual(['ledgerClose.statements.bilan.year']);
    expect(ids('show the income statement for the year 2025')).toEqual(['ledgerClose.statements.cpc.year']);
    expect(ids('switch to the CPC')).toEqual(['ledgerClose.statements.cpc']);
    expect(ids('compare with the previous year')).toEqual(['ledgerClose.statements.compare.on']);
    expect(ids('export the balance sheet to Excel')).toEqual(['ledgerClose.statements.excel.bilan']);
    expect(ids('print the income statement')).toEqual(['ledgerClose.statements.print.cpc']);
    expect(ids('show the balance sheet as of last month')).toEqual(['ledgerClose.statements.bilan.period']);
    expect(ids('show the income statement for last month')).toEqual(['ledgerClose.statements.cpc.period']);
    expect(ids('export the financial statements to Excel')).toEqual(['ledgerClose.statements.excel']);
    expect(ids('rename the customer posting group Export')).toEqual(['ledgerClose.setup.groupEdit.customer']);
    expect(ids('affiche le bilan à fin mois dernier', 'fr')).toEqual(['ledgerClose.statements.bilan.period']);
    expect(ids('affiche le cpc du mois dernier', 'fr')).toEqual(['ledgerClose.statements.cpc.period']);
    expect(ids('renomme le groupe comptable client Export', 'fr')).toEqual(['ledgerClose.setup.groupEdit.customer']);
    expect(ids('show the VAT accounts of the posting setup')).toEqual(['ledgerClose.setup.section.vat']);
    expect(ids('repost the documents')).toEqual(['ledgerClose.setup.repost']);
    expect(ids('post bank lines on import')).toEqual(['ledgerClose.setup.bankMode.ON_IMPORT']);
    expect(ids('set the cash account to 5161')).toEqual(['ledgerClose.setup.cashAccount']);
    expect(ids('set the account of the bank Attijari to 5141')).toEqual(['ledgerClose.setup.bankAccount']);
    expect(ids('change the account of the customer posting group Export to 3421')).toEqual(['ledgerClose.setup.groupAccount.customer']);
    expect(ids('new supplier posting group')).toEqual(['ledgerClose.setup.groupForm.supplier']);
    expect(ids('make the product group Services the default')).toEqual(['ledgerClose.setup.groupDefault.product']);
    expect(ids('delete the business group Export')).toEqual(['ledgerClose.setup.groupDelete.business']);
    expect(ids('lock the books until the end of last month')).toEqual(['ledgerClose.closing.lock.lastMonth']);
    expect(ids('lock the period at the closing date')).toEqual(['ledgerClose.closing.lock.closingDate']);
    expect(ids('unlock the books')).toEqual(['ledgerClose.closing.unlock']);
    expect(ids('set the VAT regime to accrual')).toEqual(['ledgerClose.closing.regime.DEBIT']);
    expect(ids('switch the VAT declaration to quarterly')).toEqual(['ledgerClose.closing.vatPeriod.QUARTERLY']);
    expect(ids('show the closing checklist for last month')).toEqual(['ledgerClose.closing.period']);
    expect(ids('run the closing depreciation')).toEqual(['ledgerClose.closing.step.depreciation']);
    expect(ids('post the stock change')).toEqual(['ledgerClose.closing.step.stock']);
    expect(ids('export the closing for my accountant')).toEqual(['ledgerClose.closing.step.export']);
    expect(ids('close the fiscal year 2025')).toEqual(['ledgerClose.closing.closeYear']);
    expect(ids('reopen the year 2025')).toEqual(['ledgerClose.closing.reopenYear']);
    expect(ids('compute the VAT for last month')).toEqual(['ledgerClose.vat.period']);
    expect(ids('show the VAT return for March 2026')).toEqual(['ledgerClose.vat.month.3']);
    expect(ids('show the VAT for quarter 2 of 2026')).toEqual(['ledgerClose.vat.quarter']);
    expect(ids('declare the VAT')).toEqual(['ledgerClose.vat.settle']);
    expect(ids('cancel the VAT settlement')).toEqual(['ledgerClose.vat.cancel']);
    expect(ids('prepare the cut off for last month')).toEqual(['ledgerClose.cutoff.period']);
    expect(ids('add a prepaid expense line')).toEqual(['ledgerClose.cutoff.addLine.CCA']);
    expect(ids('post the cut off entry')).toEqual(['ledgerClose.cutoff.post']);
    expect(ids('cancel the cut off')).toEqual(['ledgerClose.cutoff.cancel']);
    expect(ids("affiche le bilan de l'exercice 2025", 'fr')).toEqual(['ledgerClose.statements.bilan.year']);
    expect(ids('passe au compte de produits et charges', 'fr')).toEqual(['ledgerClose.statements.cpc']);
    expect(ids('exporte le bilan en excel', 'fr')).toEqual(['ledgerClose.statements.excel.bilan']);
    expect(ids('imprime le cpc', 'fr')).toEqual(['ledgerClose.statements.print.cpc']);
    expect(ids('mets le compte de caisse sur 5161', 'fr')).toEqual(['ledgerClose.setup.cashAccount']);
    expect(ids("comptabilise les lignes bancaires à l'import", 'fr')).toEqual(['ledgerClose.setup.bankMode.ON_IMPORT']);
    expect(ids("verrouille la période jusqu'à la fin du mois dernier", 'fr')).toEqual(['ledgerClose.closing.lock.lastMonth']);
    expect(ids("clôture l'exercice 2025", 'fr')).toEqual(['ledgerClose.closing.closeYear']);
    expect(ids("rouvre l'exercice 2025", 'fr')).toEqual(['ledgerClose.closing.reopenYear']);
    expect(ids('comptabilise la variation de stock', 'fr')).toEqual(['ledgerClose.closing.step.stock']);
    expect(ids('calcule la tva du mois dernier', 'fr')).toEqual(['ledgerClose.vat.period']);
    expect(ids('affiche la tva de mars 2026', 'fr')).toEqual(['ledgerClose.vat.month.3']);
    expect(ids("affiche la tva d'août", 'fr')).toEqual(['ledgerClose.vat.month.8']);
    expect(ids('déclare la tva', 'fr')).toEqual(['ledgerClose.vat.settle']);
    expect(ids('annule la déclaration de tva', 'fr')).toEqual(['ledgerClose.vat.cancel']);
    expect(ids('prépare les régularisations pour le mois dernier', 'fr')).toEqual(['ledgerClose.cutoff.period']);
    expect(ids('comptabilise les régularisations', 'fr')).toEqual(['ledgerClose.cutoff.post']);
  });

  it('leaves the tabs to the navigation and ledger commands', () => {
    for (const said of ['open the closing', 'show the vat', 'open the cut off', 'open the posting setup', 'show the balance sheet', 'open the financial statements']) {
      expect(ids(said).some(id => id.startsWith('ledgerClose.'))).toBe(false);
    }
    for (const said of ['ouvre la clôture', 'affiche la tva', 'ouvre le bilan', 'ouvre le paramétrage comptable']) {
      expect(ids(said, 'fr').some(id => id.startsWith('ledgerClose.'))).toBe(false);
    }
  });
});
