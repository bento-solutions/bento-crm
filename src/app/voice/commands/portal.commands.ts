import { VoiceCommand } from '../voice-parser';

const ROUTE = '/checklists';
const EN_LIST = 'checklists|document checklists|document requests';
const FR_LIST = 'checklists|demandes de documents|listes de documents';
const EN_ONE = 'checklist|document checklist|document request';
const FR_ONE = 'checklist|demande de documents|liste de documents';
const FR_SHOW = 'affiche|afficher|affichez|montre|montrer|montrez|filtre|filtrer|liste|lister';

const STATUSES: [value: string, en: string, fr: string][] = [
  ['OPEN', 'open|pending|ongoing', 'ouvertes|en cours'],
  ['COMPLETE', 'complete|completed|finished|done', 'terminées|complètes|complétées'],
  ['CANCELLED', 'cancelled|canceled', 'annulées'],
];

const filterBy = ([value, en, fr]: (typeof STATUSES)[number]): VoiceCommand => ({
  id: `portal.filter.${value.toLowerCase()}`, module: 'portal', authority: 'PARTNERS_READ',
  phrases: {
    en: [`[show|filter|list|display] (me) (the|all|all the) [${en}] [${EN_LIST}]`, `[show|filter|list|display] (me) (the|all) [${EN_LIST}] (that are|with status|by status) [${en}]`],
    fr: [`[${FR_SHOW}] (moi) (les|toutes les) [${FR_LIST}] (au statut|en statut|qui sont) [${fr}]`],
  },
  run: async ctx => { await ctx.go(ROUTE); await ctx.call('portal.filter.status', value); },
});

/**
 * Client portal: the documents asked from each client (page /checklists), and who can sign in to
 * the portal (the "Client portal" block of a customer card).
 * "Open the client portal" and "open the checklists" are navigation commands already.
 */
export function portalCommands(): VoiceCommand[] {
  return [
    {
      id: 'portal.requests', module: 'portal', authority: 'PARTNERS_READ', target: { route: ROUTE },
      phrases: {
        en: ['[open|show|go to|display] (me) (the|my) [document requests|document checklists|requested documents|client documents]'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (moi) (les|mes) [demandes de documents|documents demandés|documents à fournir|listes de documents]'],
      },
      run: ctx => ctx.go(ROUTE),
    },
    {
      id: 'portal.new.titled', module: 'portal', authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`[create|add|new|start] (a|a new|new) [${EN_ONE}] [called|named] {title} for (the) (client|customer) {client}`],
        fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) [${FR_ONE}] [appelée|nommée|intitulée] {title} pour (le|la) (client|cliente) {client}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('portal.new', s['client'], s['title']); },
    },
    {
      id: 'portal.new', module: 'portal', authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`[create|add|new|start] (a|a new|new) [${EN_ONE}] for (the) (client|customer) {client}`, '[request|ask for] documents from (the) (client|customer) {client}', 'ask (the) (client|customer) {client} for documents'],
        fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) [${FR_ONE}] pour (le|la) (client|cliente) {client}`, '[demande|demander|demandez] des documents [à|au] (la) (client|cliente) {client}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('portal.new', s['client']); },
    },
    {
      id: 'portal.form', module: 'portal', authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`[create|add|new|start] (a|a new|new) [${EN_ONE}]`, `open (the) (new) [${EN_ONE}] form`],
        fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) [${FR_ONE}]`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('portal.form'); },
    },
    {
      id: 'portal.open', module: 'portal', authority: 'PARTNERS_READ',
      phrases: {
        en: [`[open|show|view] (me) (the) [${EN_ONE}] {name}`],
        fr: [`[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (moi) (la) [${FR_ONE}] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('portal.open', s['name']); },
    },
    ...STATUSES.map(filterBy),
    {
      id: 'portal.filter.client', module: 'portal', authority: 'PARTNERS_READ',
      phrases: {
        en: [`[show|filter|list|display] (me) (the|all the) [${EN_LIST}] [of|for] (the) (client|customer) {client}`],
        fr: [`[${FR_SHOW}] (moi) (les|toutes les) [${FR_LIST}] [du|de la|de|pour] (le|la) (client|cliente) {client}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('portal.filter.client', s['client']); },
    },
    {
      id: 'portal.filter.clear', module: 'portal', authority: 'PARTNERS_READ',
      phrases: {
        en: ['[clear|reset|remove] (the|all) [checklist|checklists|document request] filters', `[show|list] all (the) [${EN_LIST}]`],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les|tous les) filtres des [checklists|demandes|demandes de documents]', `[affiche|montre|liste] toutes les [${FR_LIST}]`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('portal.filter.clear'); },
    },
    {
      id: 'portal.close', module: 'portal', authority: 'PARTNERS_READ',
      phrases: {
        en: [`close (the|this) [${EN_ONE}] (panel)`],
        fr: [`[ferme|fermer|fermez] (la|cette) [${FR_ONE}]`],
      },
      run: ctx => ctx.call('portal.close'),
    },
    // The four below act on the checklist that is open in the side panel.
    {
      id: 'portal.remind', module: 'portal', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[send|trigger] (a|the) reminder (now) (to the client) (for this checklist)', 'remind (the|this) [client|customer] (now)'],
        fr: ['[envoie|envoyer|envoyez] (un|une|le|la) [rappel|relance] (maintenant) (au client) (pour cette checklist)', '[relance|relancer|relancez] (le|ce) client (maintenant)'],
      },
      run: ctx => ctx.call('portal.remind'),
    },
    {
      id: 'portal.item.add', module: 'portal', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[add|request] (a|the) document {label} [to|on|in] (this|the) [checklist|document request]'],
        fr: ['[ajoute|ajouter|ajoutez|demande|demander] (le|un) document {label} [à|dans|sur] (cette|la) [checklist|demande]'],
      },
      run: (ctx, s) => ctx.call('portal.item.add', s['label']),
    },
    {
      id: 'portal.cancel', module: 'portal', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`cancel (this|the) [${EN_ONE}]`],
        fr: [`[annule|annuler|annulez] (cette|la) [${FR_ONE}]`],
      },
      run: ctx => ctx.call('portal.cancel'),
    },
    {
      id: 'portal.reopen', module: 'portal', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`[reopen|re open] (this|the) [${EN_ONE}]`],
        fr: [`[rouvre|rouvrir|rouvrez|réouvre|réouvrir] (cette|la) [${FR_ONE}]`],
      },
      run: ctx => ctx.call('portal.reopen'),
    },
    // On a customer card: its "Document checklists" and "Client portal" blocks.
    {
      id: 'portal.client.checklists', module: 'portal', authority: 'PARTNERS_READ',
      phrases: {
        en: [`[open|show|view] (me) (the) [${EN_LIST}] [of|for] this [client|customer]`],
        fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (les) [${FR_LIST}] de ce client`],
      },
      run: ctx => ctx.call('portal.client.checklists'),
    },
    {
      id: 'portal.invite', module: 'portal', authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[invite|add] (a|someone|a user|a person|a contact|a portal user) to (the) (client|customer) portal', 'invite a portal user'],
        fr: ['[invite|inviter|invitez|ajoute|ajouter] (un utilisateur|quelqu un|une personne|un contact) [au|sur le|dans le] portail (client)'],
      },
      run: ctx => ctx.call('portal.invite.form'),
    },
    {
      id: 'portal.invite.email', module: 'portal', authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['invite {email} to (the) (client|customer) portal'],
        fr: ['[invite|inviter|invitez] {email} [au|sur le|dans le] portail (client)'],
      },
      run: (ctx, s) => ctx.call('portal.invite.form', s['email']),
    },
  ];
}
