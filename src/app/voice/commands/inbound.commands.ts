import { VoiceCommand } from '../voice-parser';

const ROUTE = '/inbox-documents';
const READ = ['INVOICES_READ', 'PAYMENTS_READ'];
/** Setting a document aside or reading it again needs the write right of its kind; the page checks which. */
const CHANGE = ['INVOICES_WRITE', 'PAYMENTS_WRITE', 'FILES_WRITE'];

const EN_SHOW = '[show|list|display|filter] (me) (the|all|all the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi) (les|tous les)';
const EN_DOCS = 'incoming documents|inbound documents|received documents|inbox documents';
const FR_DOCS = 'documents reçus|documents entrants';
const EN_DOC = '(incoming|inbound|received) document';
const FR_DOC = 'document (reçu|entrant)';

/** The status tabs of the documents inbox: words said before the noun, and words said after it. */
const STATUSES: [value: string, enBefore: string, enAfter: string, fr: string][] = [
  ['NEEDS_REVIEW', 'unchecked|unreviewed', 'to check|to review|to verify|needing review|that need review', 'à vérifier|à contrôler|à revoir'],
  ['BOOKED', 'booked', 'booked|that are booked|already booked', 'comptabilisés|déjà comptabilisés'],
  ['QUEUED', 'queued', 'queued|in the queue|waiting to be read', "en file d'attente|en attente de lecture"],
  ['FILED', 'filed', 'filed|that are filed', 'classés'],
  ['DUPLICATE', 'duplicate|duplicated', 'duplicates|that are duplicates|in double', 'en double|en doublon'],
  ['IGNORED', 'ignored', 'ignored|that are ignored|set aside', 'ignorés|écartés'],
  ['FAILED', 'failed', 'failed|in error|that failed', 'en échec|en erreur|échoués'],
];

/** What can be uploaded to be read. */
const KINDS: [value: string, en: string, fr: string][] = [
  ['VENDOR_INVOICE', 'supplier invoice|vendor invoice|supplier bill|purchase invoice', "facture fournisseur|facture d'achat"],
  ['BANK_STATEMENT', 'bank statement', 'relevé bancaire|relevé de banque'],
];

/**
 * Documents inbox (/inbox-documents): supplier invoices and bank statements received by email, WhatsApp or upload,
 * and their review. "Open the documents inbox" is a navigation command already.
 * Commands without a route act on the document open in the review dialog.
 */
export function inboundCommands(): VoiceCommand[] {
  return [
    ...STATUSES.map(([value, enBefore, enAfter, fr]): VoiceCommand => ({
      id: `inbound.status.${value}`, module: 'inbound', authority: READ,
      phrases: {
        en: [`${EN_SHOW} [${EN_DOCS}] [${enAfter}]`, `${EN_SHOW} [${enBefore}] [${EN_DOCS}]`],
        fr: [`${FR_SHOW} [${FR_DOCS}] [${fr}]`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbound.status', value); },
    })),
    {
      id: 'inbound.open', module: 'inbound', authority: READ,
      phrases: {
        en: ['[open|show|view|review|check] (me) (the) [incoming|inbound|received] document {name}'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer|vérifie|vérifier] (moi) (le) document [reçu|entrant] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('inbound.open', s['name']); },
    },
    {
      id: 'inbound.refresh', module: 'inbound', authority: READ,
      phrases: {
        en: [`[refresh|reload|update] (the) (list of) [${EN_DOCS}|documents inbox|document inbox]`],
        fr: [`[actualise|actualiser|actualisez|rafraîchis|rafraîchir|recharge|recharger] (la liste des|les) [${FR_DOCS}]`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbound.refresh'); },
    },
    {
      id: 'inbound.upload', module: 'inbound', authority: 'FILES_WRITE',
      phrases: {
        en: ['[upload|add|drop|send] (a|an|a new) [incoming document|inbound document|document to read|document to the inbox|document to the documents inbox]'],
        fr: ['[téléverse|téléverser|dépose|déposer|déposez|ajoute|ajouter] (un|un nouveau) [document reçu|document entrant|document à lire|document dans la boîte de réception]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbound.upload'); },
    },
    ...KINDS.map(([value, en, fr]): VoiceCommand => ({
      id: `inbound.upload.${value}`, module: 'inbound', authority: 'FILES_WRITE',
      phrases: {
        // "Upload a bank statement" alone belongs to the bank page's own import.
        en: [value === 'BANK_STATEMENT' ? `[upload|drop|scan] (a|an|a new|the) [${en}] [to read|to be read|to the inbox|to the documents inbox]` : `[upload|drop|scan] (a|an|a new|the) [${en}] (to read|to be read|to the inbox)`],
        fr: [`[téléverse|téléverser|dépose|déposer|déposez|scanne|scanner] (un|une|le|la) [${fr}] (à lire|dans la boîte de réception)`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbound.upload', value); },
    })),
    {
      id: 'inbound.photo', module: 'inbound', authority: 'FILES_WRITE',
      phrases: {
        en: ['[take|snap] (a) [photo|picture] of (a|an|the) [invoice|supplier invoice|vendor invoice|document|receipt]', 'photograph (a|an|the) [invoice|supplier invoice|vendor invoice|receipt]'],
        fr: ["[prends|prendre|prenez] (une) photo [d'une facture|de la facture|d'une facture fournisseur|d'un document|du document]", '[photographie|photographier|photographiez] [une facture|la facture|une facture fournisseur|un document]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbound.photo'); },
    },
    {
      id: 'inbound.close', module: 'inbound', authority: READ,
      phrases: {
        en: [`close (the|this) [incoming document|inbound document|received document|document review|document upload]`],
        fr: ['[ferme|fermer|fermez] (le|ce|la) [document reçu|document entrant|vérification du document|dépôt de document]'],
      },
      run: ctx => ctx.call('inbound.close'),
    },

    // Review of a supplier invoice.
    {
      id: 'inbound.supplier', module: 'inbound', authority: 'INVOICES_CREATE',
      phrases: {
        en: [
          '[set|change|choose|select] (the) [document supplier|document vendor|supplier of the document|supplier of this document|vendor of the document|vendor of this document] [to|as] {name}',
          '(the) [supplier|vendor] of (this|the) document is {name}',
        ],
        fr: [
          '[mets|mettre|définis|définir|change|changer|choisis|choisir] le fournisseur [du document|de ce document] [à|sur|en|comme] {name}',
          'le fournisseur [du document|de ce document] est {name}',
        ],
      },
      run: (ctx, s) => ctx.call('inbound.supplier', s['name']),
    },
    {
      id: 'inbound.supplier.new', module: 'inbound', authority: 'INVOICES_CREATE',
      phrases: {
        en: ['[create|add|use] (a|the) new [supplier|vendor] {name} [for|from|on] (this|the) document'],
        fr: ['[crée|créer|créez|ajoute|ajouter|utilise|utiliser] (un|le) nouveau fournisseur {name} [pour|depuis|à partir de|sur] (ce|le) document'],
      },
      run: (ctx, s) => ctx.call('inbound.supplier.new', s['name']),
    },
    {
      id: 'inbound.book', module: 'inbound', writes: true, authority: 'INVOICES_CREATE',
      phrases: {
        en: [`[book|approve|validate] (this|the) ${EN_DOC}`, `[convert|turn] (this|the) ${EN_DOC} [into|to] (an|a) (supplier|vendor) invoice`, `book (this|the) ${EN_DOC} as (an|a) (supplier|vendor) invoice`],
        fr: [`[comptabilise|comptabiliser|comptabilisez|valide|valider|approuve|approuver] (ce|le) ${FR_DOC}`, `[convertis|convertir|transforme|transformer] (ce|le) ${FR_DOC} en facture (fournisseur)`],
      },
      run: ctx => ctx.call('inbound.book'),
    },
    {
      id: 'inbound.ignore', module: 'inbound', writes: true, authority: CHANGE,
      phrases: {
        en: [`[ignore|reject|dismiss|set aside] (this|the) ${EN_DOC}`],
        fr: [`[ignore|ignorer|ignorez|rejette|rejeter|écarte|écarter] (ce|le) ${FR_DOC}`],
      },
      run: ctx => ctx.call('inbound.ignore'),
    },
    {
      id: 'inbound.retry', module: 'inbound', writes: true, authority: CHANGE,
      phrases: {
        en: [`[read|scan|process] (this|the) ${EN_DOC} again`, `[retry|reread|re read] (this|the) ${EN_DOC}`],
        fr: [`[relis|relire|relisez|relance|relancer] (ce|le) ${FR_DOC}`, `[lis|lire|lisez] (ce|le) ${FR_DOC} [à nouveau|de nouveau|encore]`],
      },
      run: ctx => ctx.call('inbound.retry'),
    },
    {
      id: 'inbound.invoice', module: 'inbound', authority: READ,
      phrases: {
        en: ['[open|show|view] (the) [invoice of this document|invoice of the document|invoice booked from this document|booked invoice] (in finance)'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (la) [facture de ce document|facture du document|facture comptabilisée] (dans finance)'],
      },
      run: ctx => ctx.call('inbound.invoice'),
    },

    // Review of a bank statement.
    {
      id: 'inbound.account', module: 'inbound', authority: 'PAYMENTS_WRITE',
      phrases: {
        en: ['[choose|select|pick|use] (the) (bank) account {name} for (this|the) (bank) statement'],
        fr: ['[choisis|choisir|choisissez|sélectionne|sélectionner|utilise|utiliser] le compte (bancaire) {name} pour (ce|le) relevé (bancaire)'],
      },
      run: (ctx, s) => ctx.call('inbound.account', s['name']),
    },
    {
      id: 'inbound.import', module: 'inbound', writes: true, authority: 'PAYMENTS_WRITE',
      phrases: {
        en: ['import [this|the received|the incoming] (bank) statement (into this account|into the account|into the chosen account)'],
        fr: ['[importe|importer|importez] [ce|le] relevé [reçu|entrant] (dans ce compte|dans le compte|dans le compte choisi)', '[importe|importer|importez] ce relevé (bancaire) (dans ce compte|dans le compte|dans le compte choisi)'],
      },
      run: ctx => ctx.call('inbound.import'),
    },
  ];
}
