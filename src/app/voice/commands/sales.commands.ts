import { VoiceCommand } from '../voice-parser';

const DEALS = { tab: null } as Record<string, string | null>;
const PROPOSALS = { tab: 'proposals' };
const POS = { tab: 'pos' };

const OPEN_FR = '[ouvre|ouvrir|affiche|afficher|montre|montrer]';
const CREATE_FR = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau|nouvelle]';
const QUOTE = '[proposal|quote|quotation]';
const QUOTE_FR = '[devis|proposition]';
const PO = '[purchase order|po]';
const PO_FR = 'bon de commande';
const slug = (s: string): string => s.replace(/[^A-Za-z]/g, '');

/** Stages a deal can be moved to: the six columns of the board plus "Proposal sent" from the bulk bar. */
const STAGES: [value: string, en: string, fr: string][] = [
  ['New', 'new', 'nouveau|nouvelle'], ['Proposal sent', 'proposal sent|quote sent', 'devis envoyé|proposition envoyée'], ['Confirmed', 'confirmed', 'confirmé|confirmée'],
  ['Awaiting Invoicing', 'awaiting invoicing|to invoice', 'en attente de facturation|à facturer'], ['Invoiced', 'invoiced', 'facturé|facturée'],
  ['Closed Won', 'closed won|won', 'gagné|gagnée'], ['Closed Lost', 'closed lost|lost', 'perdu|perdue'],
];
/** Entries of the deal activity hub. */
const ACTIVITIES: [type: string, en: string, fr: string, frArticle: string][] = [
  ['calls', 'call|phone call', 'appel', 'un'], ['emails', 'email|mail', 'email|mail|courriel', 'un'], ['meetings', 'meeting', 'réunion|rendez vous', 'une|un'],
  ['recordings', 'recording', 'enregistrement', 'un'], ['notes', 'note', 'note', 'une'], ['followups', 'follow up|reminder', 'relance|rappel', 'une|un'],
];

const moveTo = ([value, en, fr]: (typeof STAGES)[number]): VoiceCommand => ({
  id: `sales.deal.stage.${slug(value)}`, module: 'sales', writes: true, authority: 'DEALS_WRITE',
  phrases: {
    en: [`[move|set|change|mark|put] (the) deal {title} [to|as|in] (stage|the stage) [${en}]`],
    fr: [`[passe|passer|mets|mettre|déplace|déplacer|marque|marquer] (l) affaire {title} [en|à|au|comme] (étape|statut) [${fr}]`],
  },
  run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.stage', s['title'], value); },
});

const log = ([type, en, fr, frArticle]: (typeof ACTIVITIES)[number]): VoiceCommand => ({
  id: `sales.deal.log.${type}`, module: 'sales', authority: 'DEAL_ACTIVITIES_CREATE',
  phrases: {
    en: [`[log|record|add] (a|an|a new) [${en}] [on|for|to] (the) deal {title}`],
    fr: [`[enregistre|enregistrer|consigne|consigner|ajoute|ajouter] (${frArticle}) [${fr}] [sur|pour|à] (l) affaire {title}`],
  },
  run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.log', s['title'], type); },
});

/** Deals tab (/sales): the deal pipeline, quotes ("proposals") and purchase orders. */
export function salesCommands(): VoiceCommand[] {
  return [
    // ── Deals ──
    {
      id: 'sales.deal.create', module: 'sales', writes: true, authority: 'DEALS_CREATE',
      phrases: { en: ['[create|add|new|register] (a|a new|new) deal (called|named) {title}'], fr: [`${CREATE_FR} (une|une nouvelle|nouvelle) affaire (appelée|nommée) {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.new', s['title']); },
    },
    {
      id: 'sales.deal.form', module: 'sales', authority: 'DEALS_CREATE',
      phrases: { en: ['[create|add|new|register] (a|a new|new) deal', 'open (the) (new) deal form'], fr: [`${CREATE_FR} (une|une nouvelle|nouvelle) affaire`, `${OPEN_FR} le formulaire (de) (d) (nouvelle) affaire`] },
      run: async ctx => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.form'); },
    },
    {
      id: 'sales.deal.open', module: 'sales',
      phrases: { en: ['[open|show|view] (me) (the) deal {title}'], fr: [`${OPEN_FR} (moi) (l) affaire {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.open', s['title']); },
    },
    {
      id: 'sales.deal.page', module: 'sales',
      phrases: { en: ['[open|show|view] (me) (the) (full) [page|file|record] [of|for] (the) deal {title}'], fr: [`${OPEN_FR} (moi) la [page|fiche] (complète) (de) (l) affaire {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.page', s['title']); },
    },
    ...STAGES.map(moveTo),
    ...ACTIVITIES.map(log),
    {
      id: 'sales.deal.task', module: 'sales', authority: 'TASKS_CREATE',
      phrases: { en: ['[assign|create|add] (a|a new) task [on|for|to] (the) deal {title}'], fr: ['[assigne|assigner|crée|créer|ajoute|ajouter] (une|une nouvelle) tâche [sur|pour|à] (l) affaire {title}'] },
      run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.task', s['title']); },
    },
    {
      id: 'sales.deal.po', module: 'sales', authority: 'PURCHASE_ORDERS_CREATE',
      phrases: {
        en: [`[create|add|new|prepare|raise] (a|a new|new) ${PO} for (the) deal {title}`],
        fr: [`${CREATE_FR} (un|un nouveau) ${PO_FR} pour (l) affaire {title}`, `[prépare|préparer] (un|un nouveau) ${PO_FR} pour (l) affaire {title}`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', DEALS); await ctx.call('sales.deal.po', s['title']); },
    },
    {
      id: 'sales.view.board', module: 'sales',
      phrases: {
        en: ['[show|switch to|use|display] (the) [deals|deal|pipeline] [board|kanban] (view)', '[show|display] (the) deals [as|in|on] (a|the) [board|kanban]'],
        fr: ['[affiche|afficher|montre|passe en|utilise] (la) vue [kanban|tableau de bord] des affaires', '[affiche|afficher|montre] (les) affaires en [kanban|colonnes]'],
      },
      run: async ctx => { await ctx.go('/sales', DEALS); await ctx.call('sales.view', 'board'); },
    },
    {
      id: 'sales.view.table', module: 'sales',
      phrases: {
        en: ['[show|switch to|use|display] (the) [deals|deal|pipeline] table (view)', '[show|display] (the) deals [as|in] (a) table'],
        fr: ['[affiche|afficher|montre|passe en|utilise] (la) vue tableau des affaires', '[affiche|afficher|montre] (les) affaires en tableau'],
      },
      run: async ctx => { await ctx.go('/sales', DEALS); await ctx.call('sales.view', 'table'); },
    },
    {
      id: 'sales.deals.export', module: 'sales',
      phrases: { en: ['export (the) (selected) deals (to csv|as csv|in csv)'], fr: ['[exporte|exporter|exportez] (les) affaires (sélectionnées) (en csv)'] },
      run: async ctx => { await ctx.go('/sales', DEALS); await ctx.call('sales.deals.export'); },
    },

    // ── Proposals (quotes) ──
    {
      id: 'sales.proposal.create', module: 'sales', writes: true, authority: 'PROPOSALS_CREATE',
      phrases: { en: [`[create|add|new|draft|register] (a|a new|new) ${QUOTE} (called|named) {title}`], fr: [`${CREATE_FR} (un|une|un nouveau|une nouvelle) ${QUOTE_FR} (appelé|appelée|nommé|nommée) {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.new', s['title']); },
    },
    {
      id: 'sales.proposal.form', module: 'sales', authority: 'PROPOSALS_CREATE',
      phrases: { en: [`[create|add|new|draft|register] (a|a new|new) ${QUOTE}`], fr: [`${CREATE_FR} (un|une|un nouveau|une nouvelle) ${QUOTE_FR}`] },
      run: async ctx => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.form'); },
    },
    {
      id: 'sales.proposal.open', module: 'sales',
      phrases: { en: [`[open|show|view] (me) (the) ${QUOTE} {title}`], fr: [`${OPEN_FR} (moi) (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.open', s['title']); },
    },
    {
      id: 'sales.proposal.edit', module: 'sales', authority: 'PROPOSALS_WRITE',
      phrases: { en: [`[edit|modify] (the) ${QUOTE} {title}`], fr: [`[modifie|modifier|modifiez|édite|éditer] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.edit', s['title']); },
    },
    {
      id: 'sales.proposal.send', module: 'sales', authority: 'PROPOSALS_WRITE',
      phrases: { en: [`send (the) ${QUOTE} {title}`], fr: [`[envoie|envoyer|envoyez] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.send', s['title']); },
    },
    {
      id: 'sales.proposal.confirm', module: 'sales', authority: 'PROPOSALS_WRITE',
      phrases: { en: [`[confirm|validate] (the) ${QUOTE} {title}`], fr: [`[confirme|confirmer|confirmez|valide|valider] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.confirm', s['title']); },
    },
    {
      id: 'sales.proposal.convert', module: 'sales', authority: 'PROPOSALS_WRITE',
      phrases: { en: [`[convert|turn] (the) ${QUOTE} {title} [to|into] (a) deal`, `convert (the) ${QUOTE} {title}`], fr: [`[convertis|convertir|convertissez|transforme|transformer] (le|la) ${QUOTE_FR} {title} en affaire`, `[convertis|convertir|convertissez] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.convert', s['title']); },
    },
    {
      // "Invoice the quote X": a quote becomes a deal (then its invoice); the form opens filled in, nothing is saved yet.
      id: 'sales.proposal.invoice', module: 'sales', authority: 'PROPOSALS_WRITE',
      phrases: { en: [`[invoice|bill] (the) ${QUOTE} {title}`], fr: [`[facture|facturer|facturez] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.convert', s['title']); },
    },
    {
      id: 'sales.form.discount', module: 'sales',
      phrases: {
        en: ['[give|apply|set|add|put] (it|to it|on it) (a|the) discount [of|to|at] {p:percent}', '[give|apply|set|add|put] (it) (a) {p:percent} discount', 'with (a) discount of {p:percent}'],
        fr: ['[applique|appliquer|appliquez|mets|mettre|ajoute|ajouter|donne|donner] (lui) (une|la) remise [de|à] {p:percent}', 'avec (une) remise de {p:percent}'],
      },
      run: (ctx, s) => ctx.call('sales.form.discount', s['p']),
    },
    // On the open devis form: whether VAT is added to it.
    {
      id: 'sales.form.withVat', module: 'sales',
      phrases: {
        en: ['[make|send|do|put] (it|this|the) (quote|proposal|quotation) with (the) vat', '[add|include|apply] (the) vat (to|on|in) (it|this|the) (quote|proposal|quotation)'],
        fr: ['[mets|mettre|fais|faire|passe|passer] (le|ce) (devis) avec (la) tva', '[ajoute|ajouter|ajoutez|applique|appliquer|inclus|inclure] la tva (au|à|sur|dans) (le|ce) (devis)'],
      },
      run: ctx => ctx.call('sales.proposal.vat', 'on'),
    },
    {
      id: 'sales.form.withoutVat', module: 'sales',
      phrases: {
        en: ['[make|send|do|put] (it|this|the) (quote|proposal|quotation) without (the|any) vat', '[remove|drop|exclude] (the) vat (from|on|in) (it|this|the) (quote|proposal|quotation)'],
        fr: ['[mets|mettre|fais|faire|passe|passer] (le|ce) (devis) sans (la) tva', '[enlève|enlever|retire|retirer|supprime|supprimer] la tva (du|de|sur) (le|ce) (devis)'],
      },
      run: ctx => ctx.call('sales.proposal.vat', 'off'),
    },
    {
      id: 'sales.form.preview', module: 'sales',
      phrases: {
        en: ['[open|show] (it|the form) (for|in|as) (a) preview (before i confirm|before confirming|first)', 'let me [preview|review|check] (it) (before i confirm|before confirming|first)'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (le|la|moi) (l) aperçu (avant de confirmer|avant confirmation)', 'laisse moi [vérifier|voir|relire] (avant de confirmer)'],
      },
      run: ctx => ctx.call('sales.form.preview'),
    },
    {
      id: 'sales.proposal.pdf', module: 'sales',
      phrases: {
        en: [`[download|export|print] (the) pdf [of|for] (the) ${QUOTE} {title}`, `[download|print] (the) ${QUOTE} {title}`],
        fr: [`[télécharge|télécharger|exporte|exporter|imprime|imprimer] le pdf [du|de la] ${QUOTE_FR} {title}`, `[télécharge|télécharger|imprime|imprimer] (le|la) ${QUOTE_FR} {title}`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.pdf', s['title']); },
    },
    {
      id: 'sales.proposal.delete', module: 'sales', authority: 'PROPOSALS_DELETE',
      phrases: { en: [`[delete|remove] (the) ${QUOTE} {title}`], fr: [`[supprime|supprimer|supprimez|efface|effacer] (le|la) ${QUOTE_FR} {title}`] },
      run: async (ctx, s) => { await ctx.go('/sales', PROPOSALS); await ctx.call('sales.proposal.delete', s['title']); },
    },

    // ── Purchase orders ──
    {
      id: 'sales.po.open', module: 'sales',
      phrases: { en: [`[open|show|view] (me) (the) ${PO} {ref}`], fr: [`${OPEN_FR} (moi) (le) ${PO_FR} {ref}`] },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.open', s['ref']); },
    },
    {
      id: 'sales.po.pdf', module: 'sales',
      phrases: {
        en: [`[download|export|print] (the) pdf [of|for] (the) ${PO} {ref}`, `[download|print] (the) ${PO} {ref}`],
        fr: [`[télécharge|télécharger|exporte|exporter|imprime|imprimer] le pdf du ${PO_FR} {ref}`, `[télécharge|télécharger|imprime|imprimer] (le) ${PO_FR} {ref}`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.pdf', s['ref']); },
    },
    {
      id: 'sales.po.receive', module: 'sales', writes: true, authority: 'PURCHASE_ORDERS_WRITE',
      phrases: {
        en: [`receive (the) goods [of|for|from] (the) ${PO} {ref}`, `receive (the) ${PO} {ref}`, `mark (the) ${PO} {ref} as [delivered|received]`],
        fr: [`[réceptionne|réceptionner|réceptionnez] (les marchandises du|la marchandise du) (le) ${PO_FR} {ref}`, `[marque|marquer] (le) ${PO_FR} {ref} comme [livré|reçu]`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.receive', s['ref']); },
    },
    {
      id: 'sales.po.bill', module: 'sales', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`[bill|invoice] (the) ${PO} {ref}`, `[create|book|add] (a|the) (supplier) bill [for|from] (the) ${PO} {ref}`],
        fr: [`[facture|facturer|facturez] (le) ${PO_FR} {ref}`, `[crée|créer|saisis|saisir] (la|une) facture (fournisseur) [du|pour le] ${PO_FR} {ref}`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.bill', s['ref']); },
    },
    {
      id: 'sales.po.deliveryDate', module: 'sales', authority: 'PURCHASE_ORDERS_WRITE',
      phrases: {
        en: [`[set|log|change] (the) (expected) delivery date [of|for] (the) ${PO} {ref}`],
        fr: [`[définis|définir|saisis|saisir|modifie|modifier] la date de livraison (prévue) du ${PO_FR} {ref}`],
      },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.deliveryDate', s['ref']); },
    },
    {
      id: 'sales.po.delete', module: 'sales',
      phrases: { en: [`[delete|remove] (the) ${PO} {ref}`], fr: [`[supprime|supprimer|supprimez|efface|effacer] (le) ${PO_FR} {ref}`] },
      run: async (ctx, s) => { await ctx.go('/sales', POS); await ctx.call('sales.po.delete', s['ref']); },
    },
  ];
}
