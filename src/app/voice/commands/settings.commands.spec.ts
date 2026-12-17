import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { settingsCommands } from './settings.commands';
import { VOICE_LANGS, VoiceCommand, VoiceGrammar } from '../voice-parser';

/** The settings commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(settingsCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...settingsCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const slots = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps[0]?.slots;

/** The authority strings bento-crm checks for these pages (route guards and hasAuthority calls). */
const KNOWN = new Set(['WHATSAPP_ADMIN', 'INVOICES_WRITE', 'ADMIN_ACCESS', 'INVOICES_READ', 'PAYMENTS_READ', 'API_TOKENS_MANAGE', 'TICKETS_WRITE', 'TASKS_WRITE']);
const authorities = (c: VoiceCommand): string[] => (c.authority === undefined ? [] : Array.isArray(c.authority) ? c.authority : [c.authority]);

describe('settings voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its module', () =>
    expect(settingsCommands().filter(c => c.module !== 'settings' || !/^settings\.(whatsapp|billing|payments|inboxes|stock|template|tokens|claude|categories)\./.test(c.id)).map(c => c.id)).toEqual([]));

  it('uses only authorities the pages check', () =>
    expect(settingsCommands().filter(c => authorities(c).some(a => !KNOWN.has(a))).map(c => c.id)).toEqual([]));

  it('gives every command English and French phrasings', () =>
    expect(settingsCommands().filter(c => VOICE_LANGS.some(l => !c.phrases[l]?.length)).map(c => c.id)).toEqual([]));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('asks for confirmation before anything that saves', () => {
    const writes = new Set(settingsCommands().filter(c => c.writes).map(c => c.id));
    for (const id of ['settings.whatsapp.unlink', 'settings.billing.enable', 'settings.billing.run', 'settings.payments.provider.STRIPE', 'settings.inboxes.rotate.VENDOR_INVOICES',
      'settings.stock.warehouse.create', 'settings.template.save', 'settings.tokens.create', 'settings.tokens.revoke', 'settings.categories.delete']) expect(writes.has(id), id).toBe(true);
    // Forms that are only opened or filled in change nothing yet.
    for (const id of ['settings.tokens.form', 'settings.categories.form', 'settings.stock.warehouse.form', 'settings.template.field.legalName', 'settings.inboxes.sender.fill.VENDOR_INVOICES']) expect(writes.has(id), id).toBe(false);
  });

  it('never takes a secret by voice', () => {
    // No command has a blank for a token value, a key or a password; tokens are named, and their value is only copied.
    const blanks = settingsCommands().flatMap(c => VOICE_LANGS.flatMap(l => c.phrases[l]).flatMap(p => p.match(/\{[^}]+\}/g) ?? []));
    expect(blanks.filter(b => /token|key|secret|password|rib/i.test(b))).toEqual([]);
    expect(settingsCommands().filter(c => /^settings\.template\.field\.(rib|email)$/.test(c.id))).toEqual([]);
  });

  it('reads natural sentences', () => {
    expect(ids('get a whatsapp pairing code')).toEqual(['settings.whatsapp.link']);
    expect(ids('reconnect whatsapp')).toEqual(['settings.whatsapp.reconnect']);
    expect(ids('unlink the whatsapp account')).toEqual(['settings.whatsapp.unlink']);
    expect(ids('create a lead when someone writes first on whatsapp')).toEqual(['settings.whatsapp.autoLeads.INBOUND']);
    expect(ids('everyone sees all the whatsapp conversations')).toEqual(['settings.whatsapp.visibility.ALL']);
    expect(ids('assign the new whatsapp leads to Salma Idrissi')).toEqual(['settings.whatsapp.assignee']);
    expect(ids('set the whatsapp reply gap to 5 seconds')).toEqual(['settings.whatsapp.limit.replyMinGapSeconds']);
    expect(ids('limit whatsapp to 20 new chats per day')).toEqual(['settings.whatsapp.limit.newChatsPerDay']);
    expect(ids('save the whatsapp settings')).toEqual(['settings.whatsapp.save']);
    expect(ids('turn on the automatic payment reminders')).toEqual(['settings.billing.enable']);
    expect(ids('add a reminder 3 days before the due date')).toEqual(['settings.billing.day.add.before']);
    expect(ids('add a reminder seven days after the due date')).toEqual(['settings.billing.day.add.after']);
    expect(slots('add a reminder seven days after the due date')).toEqual({ n: 7 });
    expect(ids('remove the reminder on the due date')).toEqual(['settings.billing.day.remove.due']);
    expect(ids("send today's reminders now")).toEqual(['settings.billing.run']);
    expect(ids('use stripe for online payments')).toEqual(['settings.payments.provider.STRIPE']);
    expect(ids('turn off online payments')).toEqual(['settings.payments.provider.NONE']);
    expect(ids('add the pay online button to the invoice emails')).toEqual(['settings.payments.emails.on']);
    expect(ids('copy the supplier invoices address')).toEqual(['settings.inboxes.copy.VENDOR_INVOICES']);
    expect(ids('pause the bank statements inbox')).toEqual(['settings.inboxes.pause.BANK_STATEMENTS']);
    expect(ids('add a trusted sender to the supplier invoices inbox')).toEqual(['settings.inboxes.sender.form.VENDOR_INVOICES']);
    expect(ids('trust the domain acme.com for the supplier invoices inbox')).toEqual(['settings.inboxes.sender.fill.VENDOR_INVOICES']);
    expect(ids('replace the bank statements address')).toEqual(['settings.inboxes.rotate.BANK_STATEMENTS']);
    expect(ids('turn on automatic booking')).toEqual(['settings.inboxes.autoBook.on']);
    expect(ids('turn off the whatsapp documents')).toEqual(['settings.inboxes.whatsapp.off']);
    expect(ids('deduct the stock when the deal is won')).toEqual(['settings.stock.trigger.DEAL_WON']);
    expect(ids('add the delivered purchase orders to stock')).toEqual(['settings.stock.receive.on']);
    expect(ids('add a warehouse')).toEqual(['settings.stock.warehouse.form']);
    expect(ids('add a warehouse called Tangier')).toEqual(['settings.stock.warehouse.create']);
    expect(ids('make the warehouse Tangier the default')).toEqual(['settings.stock.warehouse.default']);
    expect(ids('archive the warehouse Tangier')).toEqual(['settings.stock.warehouse.archive']);
    expect(ids('save the invoice template')).toEqual(['settings.template.save']);
    expect(ids('preview the invoice template')).toEqual(['settings.template.preview']);
    expect(ids('set the legal name on the invoice template to Atlas Services')).toEqual(['settings.template.field.legalName']);
    expect(ids('save the invoice footer of the brand BentoCars')).toEqual(['settings.template.brand.save']);
    expect(ids('create an api token')).toEqual(['settings.tokens.form']);
    expect(ids('create an api token called Claude desktop')).toEqual(['settings.tokens.create']);
    expect(ids('add the send permission to the token')).toEqual(['settings.tokens.scope.add.whatsappSend']);
    expect(ids('add the invoices write permission to the token')).toEqual(['settings.tokens.scope.add.invoicesWrite']);
    expect(ids('add the payroll permission to the token')).toEqual(['settings.tokens.scope.add.payrollRead']);
    expect(ids('remove the cash plan permission from the token')).toEqual(['settings.tokens.scope.remove.cashplanRead']);
    expect(ids('add the ledger write permission to the token')).toEqual(['settings.tokens.scope.add.ledgerWrite']);
    expect(ids('add the bank permission to the token')).toEqual(['settings.tokens.scope.add.bankRead']);
    expect(ids('add the record payments permission to the token')).toEqual(['settings.tokens.scope.add.paymentsWrite']);
    expect(ids('give the token financial manager access')).toEqual(['settings.tokens.preset.add.financial']);
    expect(ids('grant the hr manager permissions to the token')).toEqual(['settings.tokens.preset.add.hr']);
    expect(ids('remove the financial manager access from the token')).toEqual(['settings.tokens.preset.remove.financial']);
    expect(ids("donne au jeton l'accès responsable financier", 'fr')).toEqual(['settings.tokens.preset.add.financial']);
    expect(ids("accorde les permissions responsable rh au jeton", 'fr')).toEqual(['settings.tokens.preset.add.hr']);
    expect(ids('set the token expiry to ninety days')).toEqual(['settings.tokens.expiry']);
    expect(ids('copy the token')).toEqual(['settings.tokens.copy']);
    expect(ids('revoke the token Claude desktop')).toEqual(['settings.tokens.revoke']);
    expect(ids('add a category')).toEqual(['settings.categories.form']);
    expect(ids('add a category called Orthoflow')).toEqual(['settings.categories.create']);
    expect(ids('rename the category Orthoflow to Ortho')).toEqual(['settings.categories.rename']);
    expect(ids('make the category Orthoflow sky blue')).toEqual(['settings.categories.color.sky']);
    expect(ids('delete the category Orthoflow')).toEqual(['settings.categories.delete']);

    expect(ids('demande un code de jumelage whatsapp', 'fr')).toEqual(['settings.whatsapp.link']);
    expect(ids("ajoute la permission d'écriture des factures au jeton", 'fr')).toEqual(['settings.tokens.scope.add.invoicesWrite']);
    expect(ids('coche la permission de grand livre', 'fr')).toEqual(['settings.tokens.scope.add.ledgerRead']);
    expect(ids('enregistre les paramètres whatsapp', 'fr')).toEqual(['settings.whatsapp.save']);
    expect(ids('active les relances automatiques', 'fr')).toEqual(['settings.billing.enable']);
    expect(ids("ajoute une relance 3 jours avant l'échéance", 'fr')).toEqual(['settings.billing.day.add.before']);
    expect(ids('désactive les paiements en ligne', 'fr')).toEqual(['settings.payments.provider.NONE']);
    expect(ids("copie l'adresse des factures fournisseurs", 'fr')).toEqual(['settings.inboxes.copy.VENDOR_INVOICES']);
    expect(ids('ajoute un expéditeur à la boîte des relevés bancaires', 'fr')).toEqual(['settings.inboxes.sender.form.BANK_STATEMENTS']);
    expect(ids('ajoute un entrepôt appelé Tanger', 'fr')).toEqual(['settings.stock.warehouse.create']);
    expect(ids("archive l'entrepôt Tanger", 'fr')).toEqual(['settings.stock.warehouse.archive']);
    expect(ids('enregistre le modèle de facture', 'fr')).toEqual(['settings.template.save']);
    expect(ids('mets la raison sociale du modèle de facture à Atlas Services', 'fr')).toEqual(['settings.template.field.legalName']);
    expect(ids("crée un jeton d'api appelé Claude", 'fr')).toEqual(['settings.tokens.create']);
    expect(ids('révoque le jeton Claude', 'fr')).toEqual(['settings.tokens.revoke']);
    expect(ids('crée une catégorie appelée Orthoflow', 'fr')).toEqual(['settings.categories.create']);
    expect(ids('mets la catégorie Orthoflow en bleu ciel', 'fr')).toEqual(['settings.categories.color.sky']);
    expect(ids('supprime la catégorie Orthoflow', 'fr')).toEqual(['settings.categories.delete']);
  });

  it('leaves the pages and the generic commands to their own', () => {
    for (const said of ['search for Atlas', 'open whatsapp settings', 'open billing', 'open payment settings', 'open inboxes', 'open stock settings', 'open the invoice template',
      'open api tokens', 'open categories', 'send the payment reminders', 'add a brand', 'delete the brand Bento', 'issue stock', 'sign out'])
      expect(ids(said).some(id => own.has(id)), said).toBe(false);
    for (const said of ['ouvre les paramètres whatsapp', 'ouvre le modèle de facture', 'ouvre les catégories', 'envoie les relances de paiement'])
      expect(ids(said, 'fr').some(id => own.has(id)), said).toBe(false);
  });
});
