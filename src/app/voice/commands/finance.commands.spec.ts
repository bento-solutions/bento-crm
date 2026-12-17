import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { financeCommands } from './finance.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The finance commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'finance') ? listed : [...listed, ...financeCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const slots = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps[0]?.slots ?? {};

describe('finance voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'finance')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create an invoice for the customer Atlas Motors')).toEqual(['finance.invoice.new.customer.for']);
    expect(ids('new invoice')).toEqual(['finance.invoice.new.customer']);
    expect(ids('record a supplier bill from Sahara Logistics')).toEqual(['finance.invoice.new.vendor.for']);
    expect(ids('new bill')).toEqual(['finance.invoice.new.vendor']);
    expect(ids('open invoice FA-2026-0012')).toEqual(['finance.invoice.open']);
    expect(ids('download the invoice FA-2026-0012 as pdf')).toEqual(['finance.invoice.pdf']);
    expect(ids('mark invoice 12 as paid')).toEqual(['finance.invoice.markPaid']);
    expect(ids('record a payment of 500 dirhams on invoice 12')).toEqual(['finance.invoice.pay']);
    expect(ids('create a payment link for invoice 12')).toEqual(['finance.invoice.payLink']);
    expect(ids('make a credit note for invoice 12')).toEqual(['finance.invoice.creditNote']);
    expect(ids('schedule the payment of bill 12')).toEqual(['finance.invoice.schedule']);
    expect(ids('delete the invoice 12')).toEqual(['finance.invoice.delete']);
    expect(ids('show the paid invoices')).toEqual(['finance.filter.customer.Paid']);
    expect(ids('list the overdue supplier bills')).toEqual(['finance.filter.vendor.Overdue']);
    expect(ids('save and send the invoice')).toEqual(['finance.form.save.send']);
    expect(ids('save the invoice as a draft')).toEqual(['finance.form.save.draft']);
    expect(ids('send the payment reminders')).toEqual(['finance.recovery.send']);
    expect(ids('use whatsapp for the reminders')).toEqual(['finance.recovery.channel.WhatsApp']);
    expect(ids('add an expense')).toEqual(['finance.expense.new']);
    expect(ids('record an expense of 200 dirhams for fuel')).toEqual(['finance.expense.prefill']);
    expect(ids('show the expenses for the category travel')).toEqual(['finance.expense.category']);
    expect(ids('record a payment')).toEqual(['finance.payment.new']);
    expect(ids('Crée une facture pour le client Atlas Motors', 'fr')).toEqual(['finance.invoice.new.customer.for']);
    expect(ids('nouvelle facture fournisseur', 'fr')).toEqual(['finance.invoice.new.vendor']);
    expect(ids('ouvre la facture numéro 12', 'fr')).toEqual(['finance.invoice.open']);
    expect(ids('marque la facture 12 comme payée', 'fr')).toEqual(['finance.invoice.markPaid']);
    expect(ids('enregistre un paiement de 500 dirhams sur la facture 12', 'fr')).toEqual(['finance.invoice.pay']);
    expect(ids('crée un avoir pour la facture 12', 'fr')).toEqual(['finance.invoice.creditNote']);
    expect(ids('génère un lien de paiement pour la facture 12', 'fr')).toEqual(['finance.invoice.payLink']);
    expect(ids('filtre les factures payées', 'fr')).toEqual(['finance.filter.customer.Paid']);
    expect(ids('liste les factures fournisseurs en retard', 'fr')).toEqual(['finance.filter.vendor.Overdue']);
    expect(ids('envoie les relances de paiement', 'fr')).toEqual(['finance.recovery.send']);
    expect(ids('ajoute une dépense', 'fr')).toEqual(['finance.expense.new']);
    expect(ids('saisis une dépense de 200 dirhams pour carburant', 'fr')).toEqual(['finance.expense.prefill']);
  });

  it('changes the expense account of a bill', () => {
    expect(ids('change the expense account of bill 12 to 6136')).toEqual(['finance.invoice.account.to']);
    expect(slots('change the expense account of bill 12 to 6136')).toEqual({ number: '12', code: 6136 });
    expect(ids('change the account of bill 12')).toEqual(['finance.invoice.account']);
    expect(ids('mets la facture 12 au compte 6136', 'fr')).toEqual(['finance.invoice.account.to']);
    expect(ids('change le compte de charge de la facture 12', 'fr')).toEqual(['finance.invoice.account']);
    expect(ids('utilise le compte de charge 6136', 'fr')).toEqual(['finance.form.account']);
  });

  it('fills the blanks', () => {
    expect(slots('record a payment of 500 dirhams on invoice FA-2026-0012')).toEqual({ amount: 500, number: 'FA 2026 0012' });
    expect(slots('record an expense of 200 dirhams for fuel')).toEqual({ amount: 200, category: 'fuel' });
    expect(slots('Create an invoice for the customer Atlas Motors')).toEqual({ name: 'Atlas Motors' });
  });

  it('leaves the navigation phrases and the other modules to their own commands', () => {
    expect(ids('open invoices')[0]).toMatch(/^nav\./);
    expect(ids('show the invoices for last month')[0]).toMatch(/^nav\./);
    expect(ids('show expenses for last month')[0]).toMatch(/^nav\./);
    expect(ids('open the invoice template')[0]).toMatch(/^nav\./);
    expect(ids('show overdue invoices')).not.toContain('finance.filter.customer.Overdue');
    expect(ids('search for Atlas')[0] ?? '').not.toMatch(/^finance\./);
  });
});
