import { VoiceCommand } from '../voice-parser';

const ROUTE = '/finance';
type Query = Record<string, string | null>;
const INVOICES: Query = { tab: null };
const BILLS: Query = { tab: 'Vendor' };
const RECOVERY: Query = { tab: 'Recovery' };
const EXPENSES: Query = { tab: 'Expenses' };
const PAYMENTS: Query = { tab: 'Payments' };

const EN_NEW = '[create|add|new|start] (a|an|a new|new)';
const FR_NEW = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle|saisis|saisir] (une|une nouvelle|nouvelle)';
const EN_BILL = 'supplier bill|bill|vendor bill|supplier invoice|purchase invoice';
const FR_BILL = "facture fournisseur|facture d'achat";
/** "invoice FA-2026-0012", "bill number 12": one document of the list, by its number. */
const EN_DOC = '(the) [invoice|bill|credit note] (number|no)';
const FR_DOC = "(la|le|l') [facture|avoir] (fournisseur) (numéro|no)";
const FR_OPEN = '[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer|trouve|trouver]';
const EN_MONEY = '(mad|dirhams|dirham|dh)';

type Side = 'Customer' | 'Vendor';
const SIDES: [side: Side, query: Query, en: string, fr: string][] = [
  ['Customer', INVOICES, '(customer|sales) invoices', 'factures (clients|de vente)'],
  ['Vendor', BILLS, '[bills|supplier bills|supplier invoices|vendor bills]', "[factures fournisseurs|factures d'achat]"],
];
/** The statuses of the invoice list's filter. "Overdue" keeps "show" for the planner's overdue KPI (analytics.kpi.overdue). */
const STATUSES: [value: string, en: string, fr: string, enVerbs: string, frVerbs: string][] = [
  ['Draft', 'draft', 'brouillon|brouillons|en brouillon', 'filter|list|show|display', 'filtre|filtrer|liste|lister|affiche|afficher|montre|montrer'],
  ['Pending', 'pending|open|sent', 'en attente|ouvertes|envoyées', 'filter|list|show|display', 'filtre|filtrer|liste|lister|affiche|afficher|montre|montrer'],
  ['Overdue', 'overdue|late', 'en retard|échues', 'filter|list|show only|display only', 'filtre|filtrer|liste|lister'],
  ['Paid', 'paid|settled', 'payées|réglées|soldées', 'filter|list|show|display', 'filtre|filtrer|liste|lister|affiche|afficher|montre|montrer'],
  ['Credited', 'credited', 'créditées|avec avoir', 'filter|list|show|display', 'filtre|filtrer|liste|lister|affiche|afficher|montre|montrer'],
];
const CHANNELS: [value: 'WhatsApp' | 'SMS' | 'Email', en: string, fr: string][] = [
  ['WhatsApp', 'whatsapp', 'whatsapp'], ['SMS', 'sms|text|text message', 'sms|texto'], ['Email', 'email|e mail|mail', 'email|e mail|mail|courriel'],
];
const LANGUAGES: [value: 'ar' | 'fr', en: string, fr: string][] = [['ar', 'arabic|darija', 'arabe|darija'], ['fr', 'french', 'français']];

/** One command per status and side: "filter the paid invoices", "liste les factures fournisseurs en retard". */
const filters = (): VoiceCommand[] => SIDES.flatMap(([side, query, enSide, frSide]) => STATUSES.map(([value, en, fr, enVerbs, frVerbs]): VoiceCommand => ({
  id: `finance.filter.${side.toLowerCase()}.${value}`, module: 'finance',
  phrases: {
    en: [`[${enVerbs}] (me) (only) (the|all|all the) [${en}] ${enSide}`],
    fr: [`[${frVerbs}] (moi) (seulement|uniquement) (les|toutes les) ${frSide} [${fr}]`],
  },
  run: async ctx => { await ctx.go(ROUTE, query); await ctx.call('finance.filter.status', value); },
})));

/**
 * Finance (/finance): customer invoices, supplier bills, recovery, expenses and payments.
 * The tabs themselves, and "show the invoices of last month", are navigation commands.
 */
export function financeCommands(): VoiceCommand[] {
  return [
    // ── Create an invoice or a bill ──
    {
      id: 'finance.invoice.new.customer.for', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`${EN_NEW} (customer|sales) invoice [for|to] (the) (customer|client) {name}`],
        fr: [`${FR_NEW} facture (client|de vente) [pour|à|au] (le|la) (client|cliente) {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.new', 'Customer', s['name']); },
    },
    {
      id: 'finance.invoice.new.customer', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`${EN_NEW} (customer|sales) invoice`, 'open (the) (new) invoice form'],
        fr: [`${FR_NEW} facture (client|de vente)`],
      },
      run: async ctx => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.new', 'Customer'); },
    },
    {
      id: 'finance.invoice.new.vendor.for', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`[create|add|new|record|book] (a|a new|new) [${EN_BILL}] [for|from] (the) (supplier|vendor) {name}`],
        fr: [`${FR_NEW} [${FR_BILL}] [pour|de|du] (le) (fournisseur) {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.new', 'Vendor', s['name']); },
    },
    {
      id: 'finance.invoice.new.vendor', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`[create|add|new|record|book] (a|a new|new) [${EN_BILL}]`, 'open (the) (new) bill form'],
        fr: [`${FR_NEW} [${FR_BILL}]`],
      },
      run: async ctx => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.new', 'Vendor'); },
    },
    // The create dialog, while it is open.
    {
      id: 'finance.form.addLine', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`add (a|an|one) (invoice|bill) line {item} [quantity|qty] {qty:number} [at|price|unit price] {price:number} ${EN_MONEY}`],
        fr: [`[ajoute|ajouter|ajoutez] (une) ligne (de facture) {item} quantité {qty:number} [à|au prix de|prix] {price:number} ${EN_MONEY}`],
      },
      run: (ctx, s) => ctx.call('finance.form.addLine', s['item'], s['qty'], s['price']),
    },
    {
      id: 'finance.form.save.draft', module: 'finance', writes: true, authority: 'INVOICES_CREATE',
      phrases: {
        en: ['save (the|this) [invoice|bill] as (a) draft', 'save (the|this) draft [invoice|bill]'],
        fr: ['[enregistre|enregistrer|enregistrez|sauvegarde|sauvegarder] (la|cette) facture (fournisseur) [en brouillon|comme brouillon]'],
      },
      run: ctx => ctx.call('finance.form.save', 'Draft'),
    },
    {
      id: 'finance.form.save.send', module: 'finance', writes: true, authority: 'INVOICES_CREATE',
      phrases: {
        en: ['[save and send|send|save] (the|this) [invoice|bill]'],
        fr: ['[enregistre et envoie|enregistrer et envoyer|envoie|envoyer|envoyez|enregistre|enregistrer] (la|cette) facture (fournisseur)'],
      },
      run: ctx => ctx.call('finance.form.save', 'Pending'),
    },

    // ── One invoice or bill of the list, by its number ──
    {
      id: 'finance.invoice.open', module: 'finance',
      phrases: { en: [`[open|show|find|go to] (me) ${EN_DOC} {number}`], fr: [`${FR_OPEN} (moi) ${FR_DOC} {number}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.open', s['number']); },
    },
    {
      id: 'finance.invoice.pdf', module: 'finance',
      phrases: {
        en: [`[download|export|print] (the pdf of|the pdf for) ${EN_DOC} {number} (as pdf|as a pdf|pdf)`],
        fr: [`[télécharge|télécharger|téléchargez|exporte|exporter|imprime|imprimer] (le pdf de) ${FR_DOC} {number} (en pdf)`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.pdf', s['number']); },
    },
    {
      id: 'finance.invoice.attachments', module: 'finance',
      phrases: {
        en: [`[open|show] (me) (the) [attachments|files|documents] [of|for|on] ${EN_DOC} {number}`],
        fr: [`${FR_OPEN} (moi) (les) [pièces jointes|fichiers|documents] [de|pour] ${FR_DOC} {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.attachments', s['number']); },
    },
    {
      id: 'finance.invoice.markPaid', module: 'finance', writes: true, authority: 'INVOICES_WRITE',
      phrases: {
        en: [`mark ${EN_DOC} {number} [as paid|paid|as settled]`, `[settle|pay] ${EN_DOC} {number} (in full|fully)`],
        fr: [`[marque|marquer|marquez|passe|passer] ${FR_DOC} {number} [comme payée|payée|comme réglée|réglée|en payée]`, `[solde|solder|soldez|règle|régler|réglez] ${FR_DOC} {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.markPaid', s['number']); },
    },
    {
      // Opens the payment form with the amount filled in; the user checks date and method, then records it.
      id: 'finance.invoice.pay', module: 'finance', authority: 'INVOICES_WRITE',
      phrases: {
        en: [`[record|add|register|enter] (a) payment of {amount:number} ${EN_MONEY} [on|for|against|to] ${EN_DOC} {number}`,
          `[record|add|register|enter] (a) payment [on|for|against|to] ${EN_DOC} {number}`],
        fr: [`[enregistre|enregistrer|enregistrez|saisis|saisir|ajoute|ajouter] (un) [paiement|règlement] de {amount:number} ${EN_MONEY} [sur|pour] ${FR_DOC} {number}`,
          `[enregistre|enregistrer|enregistrez|saisis|saisir|ajoute|ajouter] (un) [paiement|règlement] [sur|pour] ${FR_DOC} {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.pay', s['number'], s['amount']); },
    },
    {
      // Opening the dialog creates the link on the server, as the row button does.
      id: 'finance.invoice.payLink', module: 'finance', writes: true, authority: 'INVOICES_WRITE',
      phrases: {
        en: [`[create|generate|get|open|make] (a|the) [payment link|pay link] [for|of|on] (the) invoice (number|no) {number}`],
        fr: [`[crée|créer|créez|génère|générer|ouvre|ouvrir] (un|le) lien de paiement [pour|de|sur] (la) facture (numéro|no) {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.payLink', s['number']); },
    },
    {
      id: 'finance.invoice.schedule', module: 'finance', authority: 'INVOICES_WRITE',
      phrases: {
        en: [`schedule (the payment of|the payment for|payment of|payment for) (the) [bill|supplier bill|invoice] (number|no) {number}`],
        fr: [`[planifie|planifier|planifiez|programme|programmer] (le paiement de) (la) facture (fournisseur) (numéro|no) {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.schedule', s['number']); },
    },
    {
      id: 'finance.invoice.account.to', module: 'finance', authority: 'INVOICES_WRITE',
      phrases: {
        en: ['[change|set|move] (the) (expense) account [of|for] (the) [bill|supplier bill] (number|no) {number} to (account) {code:number}', '[move|put|book] (the) [bill|supplier bill] (number|no) {number} [to|on] account {code:number}'],
        fr: ['[change|changer|changez|mets|mettre|modifie|modifier] le compte (de charge) [de|sur] la facture (fournisseur) (numéro|no) {number} [en|à|au|vers le] (compte) {code:number}', '[mets|mettre|passe|passer|impute|imputer] la facture (fournisseur) (numéro|no) {number} [au|sur le|en] compte {code:number}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.account', s['number'], s['code']); },
    },
    {
      id: 'finance.invoice.account', module: 'finance', authority: 'INVOICES_WRITE',
      phrases: {
        en: ['[change|set] (the) (expense) account [of|for] (the) [bill|supplier bill] (number|no) {number}'],
        fr: ['[change|changer|changez|modifie|modifier] le compte (de charge) [de|sur] la facture (fournisseur) (numéro|no) {number}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.account', s['number']); },
    },
    {
      id: 'finance.form.account', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: ['[use|choose|pick|select] (the) expense account {code:number}'],
        fr: ['[utilise|utiliser|choisis|choisir|prends|prendre] le compte de charge {code:number}'],
      },
      run: (ctx, s) => ctx.call('finance.form.account', s['code']),
    },
    {
      id: 'finance.invoice.creditNote', module: 'finance', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`[make|create|issue|new] (a|the) credit note [for|on|against] (the) [invoice|bill] (number|no) {number}`, 'credit (the) [invoice|bill] (number|no) {number}'],
        fr: [`[crée|créer|créez|émets|émettre|fais|faire] (un) avoir [pour|sur] (la) facture (fournisseur) (numéro|no) {number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.creditNote', s['number']); },
    },
    {
      id: 'finance.invoice.asset', module: 'finance', authority: 'LEDGER_WRITE',
      phrases: {
        en: ['[create|make] (a) fixed asset from (the) [bill|supplier bill] (number|no) {number}'],
        fr: ['[crée|créer|créez] (une) immobilisation [à partir de|depuis] la facture (fournisseur) (numéro|no) {number}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, BILLS); await ctx.call('finance.invoice.asset', s['number']); },
    },
    {
      id: 'finance.invoice.delete', module: 'finance', writes: true, authority: 'INVOICES_DELETE',
      phrases: {
        en: ['[delete|remove] (the) [invoice|bill] (number|no) {number}'],
        fr: ['[supprime|supprimer|supprimez|efface|effacer] (la) facture (fournisseur) (numéro|no) {number}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, INVOICES); await ctx.call('finance.invoice.delete', s['number']); },
    },

    // ── Filters of the invoice list ──
    ...filters(),
    {
      id: 'finance.filter.clear', module: 'finance',
      phrases: {
        en: ['[clear|reset|remove] (the|all) [invoice|invoices|bill|bills] [filters|filter]', '[show|list|display] (me) all (the) [invoices|bills]'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les|le) [filtres|filtre] [des factures|de factures]', '[affiche|afficher|montre|montrer] (moi) toutes les factures'],
      },
      run: ctx => ctx.call('finance.filter.clear'),
    },

    // ── Recovery: reminders to late payers ──
    {
      id: 'finance.recovery.selectAll', module: 'finance',
      phrases: {
        en: ['select all (the) [overdue invoices|late invoices|late payers|overdue customers]'],
        fr: ['[sélectionne|sélectionner|sélectionnez] [toutes les factures en retard|toutes les factures échues|tous les retardataires]'],
      },
      run: async ctx => { await ctx.go(ROUTE, RECOVERY); await ctx.call('finance.recovery.selectAll', true); },
    },
    ...CHANNELS.map(([value, en, fr]): VoiceCommand => ({
      id: `finance.recovery.channel.${value}`, module: 'finance',
      phrases: {
        en: [`[use|choose|select|set] [${en}] for (the) (payment) [reminders|reminder]`],
        fr: [`[utilise|utiliser|choisis|choisir|sélectionne] [${fr}] pour [les relances|les rappels|la relance] (de paiement)`],
      },
      run: async ctx => { await ctx.go(ROUTE, RECOVERY); await ctx.call('finance.recovery.channel', value); },
    })),
    ...LANGUAGES.map(([value, en, fr]): VoiceCommand => ({
      id: `finance.recovery.language.${value}`, module: 'finance',
      phrases: {
        en: [`[write|set|put] (the) (payment) reminder (message) in [${en}]`],
        fr: [`[rédige|rédiger|mets|mettre|écris|écrire] [la relance|le rappel|le message de relance] (de paiement) en [${fr}]`],
      },
      run: async ctx => { await ctx.go(ROUTE, RECOVERY); await ctx.call('finance.recovery.language', value); },
    })),
    {
      id: 'finance.recovery.send', module: 'finance', writes: true,
      phrases: {
        en: ['send (the) [payment reminders|invoice reminders|overdue reminders|reminders to the late payers] (now)'],
        fr: ['[envoie|envoyer|envoyez] (les) [relances de paiement|rappels de paiement|relances des factures|relances aux retardataires] (maintenant)'],
      },
      run: async ctx => { await ctx.go(ROUTE, RECOVERY); await ctx.call('finance.recovery.send'); },
    },

    // ── Expenses ──
    {
      id: 'finance.expense.new', module: 'finance', authority: 'PAYMENTS_CREATE',
      phrases: {
        en: ['[add|create|new|record|enter] (a|an|a new|new) expense', 'open (the) (new) expense form'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|nouvelle|saisis|saisir|enregistre|enregistrer] (une|une nouvelle|nouvelle) dépense'],
      },
      run: async ctx => { await ctx.go(ROUTE, EXPENSES); await ctx.call('finance.expense.new'); },
    },
    {
      // The form opens with the amount and the category filled in; a cost center and a receipt may still be needed, so nothing is saved.
      id: 'finance.expense.prefill', module: 'finance', authority: 'PAYMENTS_CREATE',
      phrases: {
        en: [`[record|create|enter|log] (a|an|a new|new) expense of {amount:number} ${EN_MONEY} [for|in|as] {category}`,
          `[record|create|enter|log] (a|an|a new|new) expense of {amount:number} ${EN_MONEY}`],
        fr: [`[enregistre|enregistrer|saisis|saisir|crée|créer|note|noter] (une|une nouvelle) dépense de {amount:number} ${EN_MONEY} [pour|en|comme] {category}`,
          `[enregistre|enregistrer|saisis|saisir|crée|créer|note|noter] (une|une nouvelle) dépense de {amount:number} ${EN_MONEY}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, EXPENSES); await ctx.call('finance.expense.prefill', s['amount'], s['category']); },
    },
    {
      id: 'finance.expense.category', module: 'finance', authority: 'PAYMENTS_READ',
      phrases: {
        en: ['[show|filter|list] (me) (the) expenses [for|in|of|by] (the) category {category}', 'filter (the) expenses [by|on|to] {category}'],
        fr: ['[affiche|afficher|montre|montrer|filtre|filtrer] (moi) (les) dépenses [de|pour|par] (la) catégorie {category}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, EXPENSES); await ctx.call('finance.expense.category', s['category']); },
    },
    {
      id: 'finance.expense.category.all', module: 'finance', authority: 'PAYMENTS_READ',
      phrases: {
        en: ['[show|list|display] (me) (the) expenses [of|for|in] all (the) categories'],
        fr: ['[affiche|afficher|montre|montrer] (moi) (les) dépenses de toutes les catégories'],
      },
      run: async ctx => { await ctx.go(ROUTE, EXPENSES); await ctx.call('finance.expense.category', ''); },
    },

    // ── Payments ──
    {
      id: 'finance.payment.new', module: 'finance', authority: 'PAYMENTS_CREATE',
      phrases: {
        en: ['[record|add|new|register|enter] (a|a new|new) payment', 'open (the) (new) payment form'],
        fr: ['[enregistre|enregistrer|enregistrez|ajoute|ajouter|nouveau|saisis|saisir] (un|un nouveau|nouveau) [paiement|règlement]'],
      },
      run: async ctx => { await ctx.go(ROUTE, PAYMENTS); await ctx.call('finance.payment.new'); },
    },
  ];
}
