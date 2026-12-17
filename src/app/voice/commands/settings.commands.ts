import { Slots, VoiceCommand, VoiceContext } from '../voice-parser';

/**
 * Settings: WhatsApp, Billing (payment reminders), Payments, Inboxes, Stock, Invoice template, API tokens, Claude assistant, Categories.
 * Opening each page is a navigation command (navigation.commands.ts); these act inside the pages.
 * A secret is never dictated: an API token is named by the name it was given, and its value is only copied.
 */
type Extra = Partial<Pick<VoiceCommand, 'writes' | 'authority'>>;
type Call = (ctx: VoiceContext, s: Slots) => Promise<void>;

/** A command of one settings page: it opens the page, then acts through the page's handlers. */
const on = (route: string) => (id: string, extra: Extra, en: string[], fr: string[], call: Call): VoiceCommand => ({
  id: `settings.${id}`, module: 'settings', ...extra, phrases: { en, fr },
  run: async (ctx, s) => { await ctx.go(route); await call(ctx, s); },
});

const EN_ON = '[turn on|enable|activate|switch on]';
const EN_OFF = '[turn off|disable|deactivate|switch off]';
const FR_ON = '[active|activer|activez]';
const FR_OFF = '[désactive|désactiver|désactivez]';
const EN_SET = '[set|change|put]';
const FR_SET = '[mets|mettre|mettez|règle|régler|définis|définir]';
const EN_SAVE = '[save|apply]';
const FR_SAVE = '[enregistre|enregistrer|enregistrez|sauvegarde|sauvegarder|applique|appliquer]';
const FR_REMOVE = '[retire|retirer|enlève|enlever|supprime|supprimer]';

// ── WhatsApp (/settings/whatsapp) ──
const WA = 'WHATSAPP_ADMIN';
const WA_LIMITS: [key: string, en: string[], fr: string[]][] = [
  ['replyMinGapSeconds',
    [`${EN_SET} (the) whatsapp [reply gap|gap between replies|delay between replies] to {n:number} (seconds|second)`],
    [`${FR_SET} [le délai entre les réponses|l'intervalle entre les réponses] whatsapp à {n:number} (secondes|seconde)`]],
  ['outreachMinGapSeconds',
    [`${EN_SET} (the) whatsapp [first message gap|gap between first messages|delay between first messages|outreach gap] to {n:number} (seconds|second)`],
    [`${FR_SET} [le délai entre les premiers messages|l'intervalle entre les premiers messages] whatsapp à {n:number} (secondes|seconde)`]],
  ['outreachPerHour',
    [`${EN_SET} (the) whatsapp first messages per hour to {n:number}`, 'limit (the) whatsapp (outreach) to {n:number} first messages [per hour|an hour]'],
    [`${FR_SET} les premiers messages whatsapp par heure à {n:number}`, '[limite|limiter|limitez] whatsapp à {n:number} premiers messages par heure']],
  ['newChatsPerDay',
    [`${EN_SET} (the) new whatsapp chats per day to {n:number}`, 'limit (the) whatsapp to {n:number} new chats [per day|a day]'],
    [`${FR_SET} les nouvelles conversations whatsapp par jour à {n:number}`, '[limite|limiter|limitez] whatsapp à {n:number} nouvelles conversations par jour']],
];

function whatsappCommands(): VoiceCommand[] {
  const c = on('/settings/whatsapp');
  const write: Extra = { writes: true, authority: WA };
  return [
    c('whatsapp.link', write,
      ['[get|request|generate] (a|the|a new) (whatsapp) pairing code', '[link|pair|connect] (the|our) whatsapp (number|account)'],
      ["[demande|demander|génère|générer|obtiens|obtenir] (un|le|un nouveau) code [de jumelage|d'appairage|de liaison] (whatsapp)", '[lie|lier|connecte|connecter|associe|associer] (le|notre) (numéro|compte) whatsapp'],
      ctx => ctx.call('settings.whatsapp.link')),
    c('whatsapp.reconnect', write,
      ['[reconnect|restart] (the|our) whatsapp (number|session|account)'],
      ['[reconnecte|reconnecter|reconnectez|relance|relancer] (le|la|notre) (numéro|session|compte) whatsapp'],
      ctx => ctx.call('settings.whatsapp.reconnect')),
    c('whatsapp.unlink', write,
      // "unlink the whatsapp number" alone belongs to the inbox (a conversation and its partner): here the account or device is named.
      ['[unlink|disconnect|unpair] (the|our) whatsapp [account|device|session|linked number]', '[unlink|disconnect|unpair] (the|our) whatsapp number from [bento|the crm|the organization|the organisation]'],
      ["[dissocie|dissocier|déconnecte|déconnecter|délie|délier] (le|la|notre) [compte|appareil|session] whatsapp", "[dissocie|dissocier|déconnecte|déconnecter|délie|délier] (le|notre) numéro whatsapp [de bento|du crm|de l'organisation]"],
      ctx => ctx.call('settings.whatsapp.unlink')),
    c('whatsapp.autoLeads.OFF', write,
      ['[stop creating|never create|do not create] (automatic) leads from whatsapp', 'keep (the) (new|unknown) whatsapp numbers in the inbox (only)'],
      ['[ne crée plus|ne plus créer|arrête de créer] (de|des) leads (automatiques) depuis whatsapp', 'garde les (nouveaux) numéros whatsapp dans la messagerie (seulement|uniquement)'],
      ctx => ctx.call('settings.whatsapp.autoLeads', 'OFF')),
    c('whatsapp.autoLeads.INBOUND', write,
      ['create (a) [lead|leads] when [someone writes|a new number writes|they write] (first) on whatsapp'],
      ["[crée|créer|créez] (un|des) [lead|leads] quand [quelqu'un écrit|un nouveau numéro écrit] (en premier) sur whatsapp"],
      ctx => ctx.call('settings.whatsapp.autoLeads', 'INBOUND')),
    c('whatsapp.autoLeads.INBOUND_AND_PHONE', write,
      ['create (a) [lead|leads] for every new whatsapp [chat|conversation|number]'],
      ['[crée|créer|créez] (un|des) [lead|leads] pour [chaque nouvelle conversation|toute nouvelle conversation|chaque nouveau numéro] whatsapp'],
      ctx => ctx.call('settings.whatsapp.autoLeads', 'INBOUND_AND_PHONE')),
    c('whatsapp.visibility.ASSIGNED', write,
      ['[restrict|limit] (the) whatsapp conversations to (their|the) [assignees|assigned users|owners]', 'each person sees their own whatsapp [contacts|conversations]'],
      ['[restreins|restreindre|limite|limiter] les conversations whatsapp [aux personnes assignées|à leurs responsables]', 'chacun voit ses propres [contacts|conversations] whatsapp'],
      ctx => ctx.call('settings.whatsapp.visibility', 'ASSIGNED')),
    c('whatsapp.visibility.ALL', write,
      ['[show|share|open] (all) (the) whatsapp conversations [to|with] [everyone|the whole team|all users]', 'everyone sees all (the) whatsapp conversations'],
      ["[montre|montrer|partage|partager|ouvre|ouvrir] (toutes) les conversations whatsapp à [tout le monde|toute l'équipe|tous les utilisateurs]", 'tout le monde voit toutes les conversations whatsapp'],
      ctx => ctx.call('settings.whatsapp.visibility', 'ALL')),
    c('whatsapp.assignee', write,
      ['[assign|give] (the) new whatsapp leads to {name}', `${EN_SET} (the) default whatsapp assignee to {name}`],
      ['[assigne|assigner|attribue|attribuer|affecte|affecter] les nouveaux leads whatsapp à {name}', `${FR_SET} le responsable par défaut (des leads) whatsapp [à|sur] {name}`],
      (ctx, s) => ctx.call('settings.whatsapp.assignee', s['name'])),
    c('whatsapp.assignee.clear', write,
      ['[clear|remove|unset] (the) default whatsapp assignee', 'leave (the) new whatsapp leads unassigned'],
      [`${FR_REMOVE} le responsable par défaut (des leads) whatsapp`, 'laisse les nouveaux leads whatsapp [non assignés|sans responsable]'],
      ctx => ctx.call('settings.whatsapp.assignee.clear')),
    ...WA_LIMITS.map(([key, en, fr]) => c(`whatsapp.limit.${key}`, write, en, fr, (ctx, s) => ctx.call('settings.whatsapp.limit', key, s['n']))),
    c('whatsapp.save', write,
      [`${EN_SAVE} (the) whatsapp settings`],
      [`${FR_SAVE} les [paramètres|réglages] whatsapp`],
      ctx => ctx.call('settings.whatsapp.save')),
    c('whatsapp.unblock', write,
      ['[stop ignoring|unblock|unignore] (the) (whatsapp) number {phone}'],
      ["[ne plus ignorer|arrête d'ignorer|n'ignore plus|débloque|débloquer] le numéro (whatsapp) {phone}"],
      (ctx, s) => ctx.call('settings.whatsapp.unblock', s['phone'])),
  ];
}

// ── Billing: automatic payment reminders (/settings/billing) ──
const BILLING = 'INVOICES_WRITE';
const EN_AUTO = 'automatic (payment|invoice) [reminders|reminder]';
const FR_AUTO = '[relances automatiques|rappels automatiques] (de paiement|de factures|des factures)';
const EN_ONE = '(a|an|the) (automatic) (payment) reminder';
const FR_ONE = '(une|un|la|le) [relance|rappel] (automatique)';
const EN_DUE = '(the) [due date|deadline]';
const FR_DUE = "[l'échéance|la date d'échéance]";

function billingCommands(): VoiceCommand[] {
  const c = on('/settings/billing');
  const write: Extra = { writes: true, authority: BILLING };
  /** Adding or removing one reminder day: before the due date (negative), on it, or after it. */
  const day = (id: string, onOff: boolean, en: string, fr: string): VoiceCommand[] => [
    c(`billing.day.${id}.before`, write,
      [`[${en}] ${EN_ONE} {n:number} [days|day] before ${EN_DUE}`], [`[${fr}] ${FR_ONE} {n:number} [jours|jour] avant ${FR_DUE}`],
      (ctx, s) => ctx.call('settings.billing.day', -Number(s['n']), onOff)),
    c(`billing.day.${id}.after`, write,
      [`[${en}] ${EN_ONE} {n:number} [days|day] after ${EN_DUE}`], [`[${fr}] ${FR_ONE} {n:number} [jours|jour] après ${FR_DUE}`],
      (ctx, s) => ctx.call('settings.billing.day', Number(s['n']), onOff)),
    c(`billing.day.${id}.due`, write,
      [`[${en}] ${EN_ONE} on ${EN_DUE}`], [`[${fr}] ${FR_ONE} [le jour de l'échéance|à l'échéance]`],
      ctx => ctx.call('settings.billing.day', 0, onOff)),
  ];
  return [
    c('billing.enable', write, [`${EN_ON} (the) ${EN_AUTO}`], [`${FR_ON} les ${FR_AUTO}`], ctx => ctx.call('settings.billing.enabled', true)),
    c('billing.disable', write, [`${EN_OFF} (the) ${EN_AUTO}`], [`${FR_OFF} les ${FR_AUTO}`], ctx => ctx.call('settings.billing.enabled', false)),
    ...day('add', true, 'add|schedule|plan', 'ajoute|ajouter|ajoutez|programme|programmer|planifie|planifier'),
    ...day('remove', false, 'remove|delete|unschedule', 'retire|retirer|enlève|enlever|supprime|supprimer'),
    c('billing.message', write,
      [`${EN_SET} (the) automatic reminder [message|note|text] to {text}`],
      [`${FR_SET} le [message|texte] des [relances automatiques|rappels automatiques] [à|en|par] {text}`],
      (ctx, s) => ctx.call('settings.billing.message', s['text'])),
    c('billing.save', write,
      [`${EN_SAVE} (the) [reminder settings|reminder schedule|reminder policy|billing settings]`],
      [`${FR_SAVE} les [paramètres de relance|paramètres des relances|paramètres de facturation]`],
      ctx => ctx.call('settings.billing.save')),
    c('billing.run', write,
      [`[run|launch|trigger] (the) ${EN_AUTO} (now)`, "send [today's reminders|the reminders of today|the automatic reminders] (now)"],
      ['[lance|lancer|lancez|déclenche|déclencher] les [relances automatiques|rappels automatiques] (maintenant)', '[envoie|envoyer|envoyez] les [relances du jour|rappels du jour|relances automatiques] (maintenant)'],
      ctx => ctx.call('settings.billing.run')),
  ];
}

// ── Online payments (/settings/payments) ──
const ADMIN = 'ADMIN_ACCESS';
const EN_PAY_BUTTON = '(the|a) [pay online button|payment button|payment link]';
const FR_PAY_BUTTON = '(le|un) [bouton payer en ligne|bouton de paiement|lien de paiement]';
const FR_MAILS = '[e-mails|emails|mails|courriels] (de facture|de factures)';

function paymentsCommands(): VoiceCommand[] {
  const c = on('/settings/payments');
  const write: Extra = { writes: true, authority: ADMIN };
  return [
    c('payments.provider.STRIPE', write,
      ['[use|enable|choose|select|activate] stripe (for|as) (the) (online) (payments|payment provider)'],
      ['[utilise|utiliser|active|activer|choisis|choisir] stripe (pour|comme) (les|le) (paiements en ligne|fournisseur de paiement)'],
      ctx => ctx.call('settings.payments.provider', 'STRIPE')),
    c('payments.provider.MOCK', write,
      ['[use|enable|choose|select|activate] (the) [payment test mode|test mode|test payments] (for) (the) (online) (payments)'],
      ['[utilise|utiliser|active|activer|choisis|choisir] le mode test (pour|des) (les) (paiements en ligne|paiements)'],
      ctx => ctx.call('settings.payments.provider', 'MOCK')),
    c('payments.provider.NONE', write,
      [`${EN_OFF} (the) [online payments|online payment|card payments|payment links]`],
      [`${FR_OFF} (les|le) [paiements en ligne|paiement en ligne|paiements par carte|liens de paiement]`],
      ctx => ctx.call('settings.payments.provider', 'NONE')),
    c('payments.emails.on', write,
      [`[add|show|put|include] ${EN_PAY_BUTTON} [in|to] (the) (invoice) emails`],
      [`[ajoute|ajouter|affiche|afficher|mets|mettre|inclus|inclure] ${FR_PAY_BUTTON} dans les ${FR_MAILS}`],
      ctx => ctx.call('settings.payments.emails', true)),
    c('payments.emails.off', write,
      [`[remove|hide|drop] ${EN_PAY_BUTTON} from (the) (invoice) emails`],
      [`[retire|retirer|enlève|enlever|masque|masquer] ${FR_PAY_BUTTON} des ${FR_MAILS}`],
      ctx => ctx.call('settings.payments.emails', false)),
    c('payments.save', write,
      [`${EN_SAVE} (the) [payment settings|online payment settings]`],
      [`${FR_SAVE} les [paramètres de paiement|paramètres des paiements en ligne]`],
      ctx => ctx.call('settings.payments.save')),
  ];
}

// ── Document inboxes (/settings/inboxes) ──
const INBOX_READ = ['INVOICES_READ', 'PAYMENTS_READ', 'ADMIN_ACCESS'];
const MAILBOXES: [kind: string, en: string, fr: string][] = [
  ['VENDOR_INVOICES', 'supplier invoices|supplier invoice|vendor invoices|invoices|bills', 'factures fournisseurs|factures fournisseur|factures'],
  ['BANK_STATEMENTS', 'bank statements|bank statement|statements', 'relevés bancaires|relevés de banque|relevés'],
];
const EN_AUTOBOOK = '(the) [automatic booking|auto booking|auto book] (of) (the) (supplier) (invoices)';
const FR_AUTOBOOK = "[la comptabilisation automatique|l'enregistrement automatique] (des factures) (fournisseurs)";

function inboxCommands(): VoiceCommand[] {
  const c = on('/settings/inboxes');
  const write: Extra = { writes: true, authority: ADMIN };
  return [
    ...MAILBOXES.flatMap(([kind, en, fr]): VoiceCommand[] => {
      const enBox = `(the) [${en}] [inbox|mailbox|address|inbox address|email address]`;
      const frBox = `[la boîte|la boîte de réception|la boîte mail|l'adresse] (des|de|du) [${fr}]`;
      return [
        c(`inboxes.copy.${kind}`, { authority: INBOX_READ },
          [`copy ${enBox}`], [`[copie|copier|copiez] ${frBox}`],
          ctx => ctx.call('settings.inboxes.copy', kind)),
        c(`inboxes.pause.${kind}`, write,
          [`[pause|stop|deactivate|disable|suspend] ${enBox}`], [`[mets en pause|suspends|suspendre|désactive|désactiver|arrête|arrêter] ${frBox}`],
          ctx => ctx.call('settings.inboxes.active', kind, false)),
        c(`inboxes.resume.${kind}`, write,
          [`[resume|activate|enable|reactivate|restart] ${enBox}`], [`[réactive|réactiver|active|activer|relance|relancer|reprends|reprendre] ${frBox}`],
          ctx => ctx.call('settings.inboxes.active', kind, true)),
        c(`inboxes.rotate.${kind}`, write,
          [`[rotate|replace|renew|regenerate] ${enBox}`, `[create|generate|get] a new address for (the) [${en}] (inbox|mailbox)`],
          [`[remplace|remplacer|renouvelle|renouveler|régénère|régénérer] ${frBox}`, `[crée|créer|génère|générer] une nouvelle adresse pour (les|la boîte des) [${fr}]`],
          ctx => ctx.call('settings.inboxes.rotate', kind)),
        // Trusted senders: the form is focused, or filled in for the user to check and add.
        c(`inboxes.sender.form.${kind}`, { authority: ADMIN },
          [`[add|new] (a|a new) [trusted sender|allowed sender|sender] [to|for|on] ${enBox}`],
          [`[ajoute|ajouter|ajoutez|nouvel] (un|un nouvel) [expéditeur de confiance|expéditeur autorisé|expéditeur] [à|pour|sur] ${frBox}`],
          ctx => ctx.call('settings.inboxes.sender.form', kind)),
        c(`inboxes.sender.fill.${kind}`, { authority: ADMIN },
          [`[add|trust|allow] (the) [sender|domain|address] {sender} [to|for|on] ${enBox}`],
          [`[ajoute|ajouter|ajoutez|autorise|autoriser] [l'expéditeur|le domaine|l'adresse] {sender} [à|pour|sur] ${frBox}`],
          (ctx, s) => ctx.call('settings.inboxes.sender.fill', kind, s['sender'])),
        c(`inboxes.sender.remove.${kind}`, write,
          [`[remove|delete|untrust] (the) [trusted sender|sender|domain|address] {sender} from ${enBox}`],
          [`${FR_REMOVE} [l'expéditeur|le domaine|l'adresse] {sender} de ${frBox}`],
          (ctx, s) => ctx.call('settings.inboxes.sender.remove', kind, s['sender'])),
      ];
    }),
    c('inboxes.autoBook.on', write,
      [`${EN_ON} ${EN_AUTOBOOK}`, 'book (the) (received) supplier invoices automatically'],
      [`${FR_ON} ${FR_AUTOBOOK}`, '[comptabilise|comptabiliser] automatiquement les factures (fournisseurs) (reçues)'],
      ctx => ctx.call('settings.inboxes.autoBook', true)),
    c('inboxes.autoBook.off', write,
      [`${EN_OFF} ${EN_AUTOBOOK}`], [`${FR_OFF} ${FR_AUTOBOOK}`],
      ctx => ctx.call('settings.inboxes.autoBook', false)),
    c('inboxes.whatsapp.on', write,
      [`${EN_ON} (the) whatsapp documents`, '[send|route|file|add] (the) whatsapp documents to (the) [documents inbox|document inbox|inbox]'],
      [`${FR_ON} les documents whatsapp`, '[envoie|envoyer|range|ranger|ajoute|ajouter] les documents whatsapp dans [la boîte des documents|les documents reçus]'],
      ctx => ctx.call('settings.inboxes.whatsapp', true)),
    c('inboxes.whatsapp.off', write,
      [`${EN_OFF} (the) whatsapp documents`], [`${FR_OFF} les documents whatsapp`],
      ctx => ctx.call('settings.inboxes.whatsapp', false)),
  ];
}

// ── Stock rules and warehouses (/settings/stock) ──
const EN_DEDUCT = '[deduct|decrease|take out] (the) (sold) [stock|goods]';
const FR_DEDUCT = '[déduis|déduire|décrémente|décrémenter|sors|sortir] le stock';
const EN_WAREHOUSE = '(the) warehouse';
const FR_WAREHOUSE = "[l'entrepôt|le dépôt]";
const EN_PO = '(the) delivered purchase orders [to|into|in] (the) stock';
const FR_PO = 'les bons de commande livrés [au|en|dans le] stock';
const EN_RECEIPT = '(the) (automatic) [receipt on delivery|stock receipt on delivery|reception on delivery]';
const FR_RECEIPT = 'la réception (automatique) à la livraison';

function stockCommands(): VoiceCommand[] {
  const c = on('/settings/stock');
  const write: Extra = { writes: true, authority: ADMIN };
  const named = (id: string, extra: Extra, en: string, fr: string, handler: string, ...args: unknown[]): VoiceCommand =>
    c(`stock.warehouse.${id}`, extra, [`[${en}] ${EN_WAREHOUSE} {name}`], [`[${fr}] ${FR_WAREHOUSE} {name}`], (ctx, s) => ctx.call(handler, s['name'], ...args));
  return [
    c('stock.trigger.INVOICE_SENT', write,
      [`${EN_DEDUCT} when (the|an) invoice is sent`], [`${FR_DEDUCT} [à l'envoi de la facture|quand la facture est envoyée]`],
      ctx => ctx.call('settings.stock.trigger', 'INVOICE_SENT')),
    c('stock.trigger.DEAL_WON', write,
      [`${EN_DEDUCT} when (the|a) deal is won`], [`${FR_DEDUCT} [quand l'affaire est gagnée|à l'affaire gagnée]`],
      ctx => ctx.call('settings.stock.trigger', 'DEAL_WON')),
    c('stock.trigger.MANUAL', write,
      [`${EN_DEDUCT} [only manually|manually|only by hand|by hand]`, 'never [deduct|decrease] (the) stock automatically'],
      [`${FR_DEDUCT} [manuellement|uniquement manuellement|à la main|seulement à la main|uniquement à la main]`],
      ctx => ctx.call('settings.stock.trigger', 'MANUAL')),
    c('stock.receive.on', write,
      [`[add|receive|put] ${EN_PO} (automatically)`, `${EN_ON} ${EN_RECEIPT}`],
      [`[ajoute|ajouter|réceptionne|réceptionner|entre|entrer] ${FR_PO} (automatiquement)`, `${FR_ON} ${FR_RECEIPT}`],
      ctx => ctx.call('settings.stock.receive', true)),
    c('stock.receive.off', write,
      [`[stop adding|do not add|never add] ${EN_PO}`, `${EN_OFF} ${EN_RECEIPT}`],
      [`[n'ajoute plus|ne plus ajouter|arrête d'ajouter] ${FR_PO}`, `${FR_OFF} ${FR_RECEIPT}`],
      ctx => ctx.call('settings.stock.receive', false)),
    c('stock.save', write,
      [`${EN_SAVE} (the) [stock settings|warehouse settings|inventory settings]`],
      [`${FR_SAVE} les [paramètres de stock|paramètres du stock]`],
      ctx => ctx.call('settings.stock.save')),
    c('stock.warehouse.create', write,
      ['[add|create|new|register] (a|a new|new) warehouse (called|named) {name}'],
      ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouvel|nouveau] (un|un nouvel|un nouveau) [entrepôt|dépôt] (appelé|nommé) {name}'],
      (ctx, s) => ctx.call('settings.stock.warehouse.create', s['name'])),
    c('stock.warehouse.form', { authority: ADMIN },
      ['[add|create|new|register] (a|a new|new) warehouse', 'open (the) (new) warehouse form'],
      ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouvel|nouveau] (un|un nouvel|un nouveau) [entrepôt|dépôt]'],
      ctx => ctx.call('settings.stock.warehouse.form')),
    c('stock.warehouse.rename', write,
      [`rename ${EN_WAREHOUSE} {name} [to|as|into] {to}`], [`[renomme|renommer|renommez] ${FR_WAREHOUSE} {name} en {to}`],
      (ctx, s) => ctx.call('settings.stock.warehouse.rename', s['name'], s['to'])),
    named('edit', { authority: ADMIN }, 'edit|modify|change', 'modifie|modifier|modifiez|édite|éditer', 'settings.stock.warehouse.edit'),
    c('stock.warehouse.default', write,
      [`[make|set|use] ${EN_WAREHOUSE} {name} (as) (the) default (warehouse)`],
      [`[définis|définir|mets|mettre|utilise|utiliser] ${FR_WAREHOUSE} {name} [par défaut|comme entrepôt par défaut|comme dépôt par défaut]`],
      (ctx, s) => ctx.call('settings.stock.warehouse.default', s['name'])),
    named('archive', write, 'archive|deactivate|disable|close', 'archive|archiver|archivez|désactive|désactiver|ferme|fermer', 'settings.stock.warehouse.active', false),
    named('restore', write, 'restore|unarchive|reactivate|reopen', 'restaure|restaurer|réactive|réactiver|désarchive|désarchiver|rouvre|rouvrir', 'settings.stock.warehouse.active', true),
  ];
}

// ── Invoice template (/settings/invoice-template) ──
const TEMPLATE = 'INVOICES_WRITE';
/** The text fields of the template that can be dictated. The bank account number (RIB) is typed, not spoken. */
const TEMPLATE_FIELDS: [key: string, en: string, fr: string, digits?: boolean][] = [
  ['legalName', 'legal name|company name', 'raison sociale|dénomination sociale|nom de la société'],
  ['capital', 'share capital|capital', 'capital social|capital'],
  ['address', 'company address|address', 'adresse de la société|adresse'],
  ['phone', 'company phone|phone number|phone', 'téléphone de la société|numéro de téléphone|téléphone'],
  ['ice', 'ice number|ice', 'numéro ice|ice', true],
  ['ifNumber', 'tax identifier|tax id|if number', 'identifiant fiscal|numéro if', true],
  ['rc', 'trade register number|trade register|rc number', 'registre de commerce|numéro rc|rc'],
  ['patente', 'patente number|business tax number|patente', 'numéro de patente|patente', true],
  ['cnss', 'cnss number|cnss', 'numéro cnss|numéro de cnss|cnss', true],
  ['bankName', 'bank name|bank', 'nom de la banque|banque'],
  ['paymentTermsText', 'payment terms|payment conditions', 'conditions de paiement|modalités de paiement'],
  ['footerText', 'footer text|footer', 'pied de page|texte de pied de page'],
];
const EN_TEMPLATE = '(the) invoice template';
const FR_TEMPLATE = 'du modèle de facture';
const EN_OF_BRAND = '[of|for] (the) brand {name}';
const FR_OF_BRAND = 'de la marque {name}';

function templateCommands(): VoiceCommand[] {
  const c = on('/settings/invoice-template');
  const write: Extra = { writes: true, authority: TEMPLATE };
  const edit: Extra = { authority: TEMPLATE };
  return [
    c('template.save', write, [`${EN_SAVE} ${EN_TEMPLATE}`], [`${FR_SAVE} le modèle de facture`], ctx => ctx.call('settings.template.save')),
    // The preview prints what is saved, so it saves the page first: it asks for confirmation like any other change.
    c('template.preview', { writes: true },
      [`preview ${EN_TEMPLATE}`, '[show|open|display] (me) (the|a) [invoice preview|sample invoice|preview of the invoice template]'],
      ['[prévisualise|prévisualiser|prévisualisez] le modèle de facture', "[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) [l'aperçu de la facture|l'aperçu du modèle de facture|un exemple de facture]"],
      ctx => ctx.call('settings.template.preview')),
    ...TEMPLATE_FIELDS.map(([key, en, fr, digits]) => c(`template.field.${key}`, edit,
      [`[set|change|put|write] (the) [${en}] [on|of|in] ${EN_TEMPLATE} to {value}`, `[set|change|put|write] ${EN_TEMPLATE} [${en}] to {value}`],
      [`[mets|mettre|définis|définir|change|changer|écris|écrire] (le|la|l') [${fr}] ${FR_TEMPLATE} [à|en|par] {value}`],
      (ctx, s) => ctx.call('settings.template.field', key, s['value'], digits === true))),
    c('template.logo.remove', edit,
      ['[remove|delete|clear] (the) invoice [template logo|logo]'],
      [`${FR_REMOVE} le logo [du modèle de facture|des factures|de la facture]`],
      ctx => ctx.call('settings.template.logo.remove')),
    c('template.brand.save', write,
      [`${EN_SAVE} (the) invoice [style|branding|footer|logo] ${EN_OF_BRAND}`],
      [`${FR_SAVE} [le style|l'habillage|le pied de page|le logo] de facture ${FR_OF_BRAND}`],
      (ctx, s) => ctx.call('settings.template.brand.save', s['name'])),
    c('template.brand.preview', { writes: true },
      [`[preview|show|open|display] (me) (the|an|a) [invoice preview|sample invoice|invoice template] ${EN_OF_BRAND}`],
      [`[prévisualise|prévisualiser|affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) [l'aperçu de facture|l'aperçu de la facture|un exemple de facture|le modèle de facture] ${FR_OF_BRAND}`],
      (ctx, s) => ctx.call('settings.template.brand.preview', s['name'])),
    c('template.brand.footer', edit,
      [`[set|change|put|write] (the) invoice footer ${EN_OF_BRAND} to {text}`],
      [`[mets|mettre|définis|définir|change|changer|écris|écrire] le pied de page de facture ${FR_OF_BRAND} [à|en|par] {text}`],
      (ctx, s) => ctx.call('settings.template.brand.footer', s['name'], s['text'])),
    c('template.brand.logo.remove', edit,
      [`[remove|delete|clear] (the) invoice logo ${EN_OF_BRAND}`],
      [`${FR_REMOVE} le logo de facture ${FR_OF_BRAND}`],
      (ctx, s) => ctx.call('settings.template.brand.logo.remove', s['name'])),
  ];
}

// ── API tokens (/settings/api-tokens) ──
const TOKENS = 'API_TOKENS_MANAGE';
const EN_TOKEN = '[api token|token|access token|api key]';
const FR_TOKEN = "[jeton d'api|jeton api|jeton|clé d'api|clé api]";
const FR_NEW_TOKEN = '[crée|créer|créez|génère|générer|ajoute|ajouter|nouveau|nouvelle] (un|un nouveau|une|une nouvelle)';
const TOKEN_SCOPES: [id: string, scope: string, en: string, fr: string][] = [
  ['whatsappRead', 'whatsapp:read', 'whatsapp read|read whatsapp|read', 'lecture whatsapp|lecture'],
  ['whatsappDraft', 'whatsapp:draft', 'whatsapp draft|draft', 'brouillon whatsapp|brouillon'],
  ['whatsappSend', 'whatsapp:send', 'whatsapp send|send', 'envoi whatsapp|envoi'],
  ['partnersRead', 'partners:read', 'partners read|partner read|customers read|partners', 'lecture des partenaires|lecture partenaires|partenaires'],
  ['partnersWrite', 'partners:write', 'partners write|write partners|edit partners|vendors write', 'écriture des partenaires|écriture partenaires|modification des partenaires'],
  ['invoicesRead', 'invoices:read', 'invoices read|read invoices|invoices', 'lecture des factures|lecture factures|factures'],
  ['invoicesWrite', 'invoices:write', 'invoices write|write invoices|create invoices|bills write', 'écriture des factures|écriture factures|création de factures'],
  ['filesRead', 'files:read', 'files read|read files|files', 'lecture des fichiers|lecture fichiers|fichiers'],
  ['filesWrite', 'files:write', 'files upload|upload files|files write', 'téléversement de fichiers|écriture des fichiers|écriture fichiers'],
  ['tasksRead', 'tasks:read', 'tasks read|read tasks|tasks', 'lecture des tâches|lecture tâches|tâches'],
  ['tasksWrite', 'tasks:write', 'tasks write|write tasks|create tasks', 'écriture des tâches|écriture tâches|création de tâches'],
  ['payrollRead', 'payroll:read', 'payroll read|read payroll|payroll', 'lecture de la paie|lecture paie|paie'],
  ['payrollWrite', 'payroll:write', 'payroll write|save payroll|run payroll', 'écriture de la paie|écriture paie|enregistrement de la paie'],
  ['ledgerRead', 'ledger:read', 'ledger read|read ledger|ledger|reports', 'lecture du grand livre|grand livre|rapports comptables'],
  ['ledgerWrite', 'ledger:write', 'ledger write|write ledger|post entries|journal entries', 'écriture du grand livre|écriture comptable|saisie des écritures'],
  ['bankRead', 'bank:read', 'bank read|read bank|bank', 'lecture de la banque|lecture banque|banque'],
  ['bankWrite', 'bank:write', 'bank write|write bank|bank matching|bank reconciliation', 'écriture de la banque|écriture banque|rapprochement bancaire'],
  ['paymentsRead', 'payments:read', 'payments read|read payments|payments', 'lecture des paiements|lecture paiements|paiements'],
  ['paymentsWrite', 'payments:write', 'payments write|write payments|record payments', 'écriture des paiements|écriture paiements|enregistrement des paiements'],
  ['purchasesRead', 'purchases:read', 'purchases read|read purchases|purchase orders read|purchases', 'lecture des achats|lecture achats|achats'],
  ['purchasesWrite', 'purchases:write', 'purchases write|write purchases|purchase orders write|create purchase orders', 'écriture des achats|écriture achats|création de bons de commande'],
  ['cashplanRead', 'cashplan:read', 'cash plan read|cash plan|treasury', 'lecture de la trésorerie|plan de trésorerie|trésorerie'],
];
const TOKEN_PRESETS: [id: string, en: string, fr: string][] = [
  ['financial', 'financial manager|finance manager|finance', 'responsable financier|directeur financier|finance'],
  ['hr', 'hr manager|human resources manager|hr', 'responsable rh|responsable des ressources humaines|rh'],
];
const EN_SCOPE = '[scope|permission|right]';
const FR_SCOPE = "[la permission|le droit|la portée|l'autorisation] (de|d')";

function tokenCommands(): VoiceCommand[] {
  const c = on('/settings/api-tokens');
  const write: Extra = { writes: true, authority: TOKENS };
  const form: Extra = { authority: TOKENS };
  return [
    c('tokens.create', write,
      [`[create|generate|add|new] (a|an|a new|new) ${EN_TOKEN} (called|named) {name}`],
      [`${FR_NEW_TOKEN} ${FR_TOKEN} (appelé|nommé|appelée|nommée) {name}`],
      (ctx, s) => ctx.call('settings.tokens.create', s['name'])),
    c('tokens.form', form,
      [`[create|generate|add|new] (a|an|a new|new) ${EN_TOKEN}`, 'open (the) (new) [api token|token] form'],
      [`${FR_NEW_TOKEN} ${FR_TOKEN}`],
      ctx => ctx.call('settings.tokens.form')),
    ...TOKEN_SCOPES.flatMap(([id, scope, en, fr]): VoiceCommand[] => [
      c(`tokens.scope.add.${id}`, form,
        [`[add|grant|allow|tick|check] (the) [${en}] ${EN_SCOPE} (to|on|for) (the) (new) (api) (token)`],
        [`[ajoute|ajouter|accorde|accorder|coche|cocher|autorise|autoriser] ${FR_SCOPE} [${fr}] (au|sur le) (nouveau) (jeton)`],
        ctx => ctx.call('settings.tokens.scope', scope, true)),
      c(`tokens.scope.remove.${id}`, form,
        [`[remove|untick|uncheck|drop] (the) [${en}] ${EN_SCOPE} (from|on) (the) (new) (api) (token)`],
        [`[retire|retirer|enlève|enlever|décoche|décocher] ${FR_SCOPE} [${fr}] (du|sur le) (nouveau) (jeton)`],
        ctx => ctx.call('settings.tokens.scope', scope, false)),
    ]),
    ...TOKEN_PRESETS.flatMap(([id, en, fr]): VoiceCommand[] => [
      c(`tokens.preset.add.${id}`, form,
        [`[give|grant|add|allow] (the) (new) (api) (token) (the) [${en}] [access|permissions|rights] (to|on|for) (the) (new) (api) (token)`],
        [`[donne|donner|accorde|accorder|ajoute|ajouter] (au|sur le) (nouveau) (jeton) [l'accès|les permissions|les droits] [${fr}] (au|sur le) (nouveau) (jeton)`],
        ctx => ctx.call('settings.tokens.preset', id, true)),
      c(`tokens.preset.remove.${id}`, form,
        [`[remove|drop|untick|uncheck] (the) [${en}] [access|permissions|rights] (from|on) (the) (new) (api) (token)`],
        [`[retire|retirer|enlève|enlever|décoche|décocher] [l'accès|les permissions|les droits] [${fr}] (du|sur le) (nouveau) (jeton)`],
        ctx => ctx.call('settings.tokens.preset', id, false)),
    ]),
    c('tokens.expiry', form,
      [`${EN_SET} (the) (api) token [expiry|expiration|validity|lifetime] to {n:number} (days|day)`],
      [`${FR_SET} [l'expiration|la validité|la durée] du jeton à {n:number} (jours|jour)`],
      (ctx, s) => ctx.call('settings.tokens.expiry', s['n'])),
    c('tokens.cap', form,
      [`${EN_SET} (the) (api) token (send) [cap|limit|rate] to {n:number} (messages) (per hour|an hour)`, 'limit (the) (api) token to {n:number} messages [per hour|an hour]'],
      [`${FR_SET} [le plafond|la limite] du jeton à {n:number} (messages) (par heure)`, '[limite|limiter|limitez] le jeton à {n:number} messages par heure'],
      (ctx, s) => ctx.call('settings.tokens.cap', s['n'])),
    c('tokens.submit', write,
      ['[create|generate|confirm] [the token|this token|the api token|this api token] (now)'],
      ['[crée|créer|créez|génère|générer|valide|valider] [le jeton|ce jeton] (maintenant)'],
      ctx => ctx.call('settings.tokens.submit')),
    c('tokens.cancel', form,
      ['[cancel|close|discard] (the) (new) [api token|token] [form|creation]'],
      ['[annule|annuler|ferme|fermer] [la création du jeton|le formulaire du jeton]'],
      ctx => ctx.call('settings.tokens.cancel')),
    // The value itself goes to the clipboard: it is never read out or dictated.
    { id: 'settings.tokens.copy', module: 'settings', authority: TOKENS,
      phrases: { en: ['copy (the) (new) [api token|token|access token]'], fr: ["[copie|copier|copiez] le (nouveau) [jeton d'api|jeton api|jeton]"] },
      run: ctx => ctx.call('settings.tokens.copy') },
    { id: 'settings.tokens.done', module: 'settings', authority: TOKENS,
      phrases: { en: ['[i have copied|i copied] (the) (new) [api token|token]', '[hide|dismiss] (the) (new) [api token|token]'], fr: ["[j'ai copié|c'est copié] (le) (nouveau) (jeton)", '[masque|masquer|cache|cacher] le (nouveau) jeton'] },
      run: ctx => ctx.call('settings.tokens.done') },
    c('tokens.revoke', write,
      [`[revoke|delete|remove|disable] (the) ${EN_TOKEN} {name}`],
      [`[révoque|révoquer|révoquez|supprime|supprimer|désactive|désactiver] (le|la) ${FR_TOKEN} {name}`],
      (ctx, s) => ctx.call('settings.tokens.revoke', s['name'])),
  ];
}

// ── Claude assistant (/settings/claude-assistant) ──
// The pairing code is pasted on the page, never dictated.
function claudeCommands(): VoiceCommand[] {
  const c = on('/settings/claude-assistant');
  return [
    c('claude.on', { writes: true },
      [`${EN_ON} (the) claude assistant`, `${EN_ON} claude`],
      [`${FR_ON} [l'assistant claude|claude]`],
      ctx => ctx.call('settings.claude.enable', true)),
    c('claude.off', { writes: true },
      [`${EN_OFF} (the) claude assistant`, `${EN_OFF} claude`],
      [`${FR_OFF} [l'assistant claude|claude]`],
      ctx => ctx.call('settings.claude.enable', false)),
    c('claude.test', {},
      ['[test|check] (the) [claude connection|claude assistant|connection to claude]', 'is claude connected'],
      ["[teste|tester|vérifie|vérifier] [la connexion à claude|la connexion claude|l'assistant claude]"],
      ctx => ctx.call('settings.claude.test')),
  ];
}

// ── Categories of tickets and tasks (/settings/categories) ──
const CATEGORIES = ['TICKETS_WRITE', 'TASKS_WRITE'];
const FR_NEW_CATEGORY = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle)';
const CATEGORY_COLORS: [color: string, en: string, fr: string][] = [
  ['blue', 'blue', 'bleu'],
  ['sky', 'sky blue|light blue|sky', 'bleu ciel|bleu clair|ciel'],
  ['emerald', 'emerald|green', 'émeraude|vert'],
  ['amber', 'amber|orange|yellow', 'ambre|orange|jaune'],
  ['rose', 'rose|pink|red', 'rose|rouge'],
  ['violet', 'violet|purple', 'violet|mauve'],
  ['slate', 'slate|grey|gray', 'ardoise|gris'],
];

function categoryCommands(): VoiceCommand[] {
  const c = on('/settings/categories');
  const write: Extra = { writes: true, authority: CATEGORIES };
  const form: Extra = { authority: CATEGORIES };
  return [
    c('categories.create', write,
      ['[create|add|new|register] (a|a new|new) (ticket|task) category (called|named) {name}'],
      [`${FR_NEW_CATEGORY} catégorie (appelée|nommée) {name}`],
      (ctx, s) => ctx.call('settings.categories.create', s['name'])),
    c('categories.form', form,
      ['[create|add|new|register] (a|a new|new) (ticket|task) category', 'open (the) (new) category form'],
      [`${FR_NEW_CATEGORY} catégorie`],
      ctx => ctx.call('settings.categories.form')),
    c('categories.rename', write,
      ['rename (the) category {name} [to|as|into] {to}'], ['[renomme|renommer|renommez] (la) catégorie {name} en {to}'],
      (ctx, s) => ctx.call('settings.categories.rename', s['name'], s['to'])),
    c('categories.edit', form,
      ['[edit|modify|change] (the) category {name}'], ['[modifie|modifier|modifiez|édite|éditer] (la) catégorie {name}'],
      (ctx, s) => ctx.call('settings.categories.edit', s['name'])),
    ...CATEGORY_COLORS.map(([color, en, fr]) => c(`categories.color.${color}`, write,
      [`[make|color|colour|paint|turn] (the) category {name} [${en}]`, `[set|change] (the) [color|colour] of (the) category {name} to [${en}]`],
      [`[mets|mettre|passe|passer|colore|colorer] (la) catégorie {name} en [${fr}]`, `[change|changer|mets|mettre] la couleur de la catégorie {name} en [${fr}]`],
      (ctx, s) => ctx.call('settings.categories.color', s['name'], color))),
    c('categories.delete', write,
      ['[delete|remove] (the) category {name}'], ['[supprime|supprimer|supprimez|efface|effacer] (la) catégorie {name}'],
      (ctx, s) => ctx.call('settings.categories.delete', s['name'])),
  ];
}

/** The eight settings pages that have actions of their own. */
export function settingsCommands(): VoiceCommand[] {
  return [...whatsappCommands(), ...billingCommands(), ...paymentsCommands(), ...inboxCommands(), ...stockCommands(), ...templateCommands(), ...tokenCommands(), ...claudeCommands(), ...categoryCommands()];
}
