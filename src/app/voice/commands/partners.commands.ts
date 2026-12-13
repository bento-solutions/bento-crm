import { VoiceCommand } from '../voice-parser';

type Type = 'Customer' | 'Vendor' | 'Lead' | 'Prospect';
const LEADS = { tab: null } as Record<string, string | null>;
const tabOf = (type: Type): Record<string, string | null> => (type === 'Lead' ? LEADS : { tab: type });

/** "Create a customer called X": the partner form's own call, with only the name filled in. */
const create = (type: Exclude<Type, 'Lead'>, en: string, fr: string, frArticle: string): VoiceCommand => ({
  id: `partners.create.${type.toLowerCase()}`, module: 'partners', writes: true, authority: 'PARTNERS_CREATE',
  phrases: {
    en: [`[create|add|new|register] (a|an|a new|new) [${en}] (called|named) {name}`],
    fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau|nouvelle|enregistre|enregistrer] (${frArticle}) [${fr}] (appelé|appelée|nommé|nommée) {name}`],
  },
  run: async (ctx, s) => { await ctx.call('partners.create', type, s['name']); await ctx.go('/partners', tabOf(type)); },
});

/** The same form, opened empty. */
const form = (type: Exclude<Type, 'Lead'>, en: string, fr: string, frArticle: string): VoiceCommand => ({
  id: `partners.form.${type.toLowerCase()}`, module: 'partners', authority: 'PARTNERS_CREATE',
  phrases: {
    en: [`[create|add|new|register] (a|an|a new|new) [${en}]`, `open (the) (new) [${en}] form`],
    fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau|nouvelle] (${frArticle}) [${fr}]`],
  },
  run: async ctx => { await ctx.go('/partners', tabOf(type)); await ctx.call('partners.form'); },
});

const STATUSES: [value: string, en: string, fr: string][] = [
  ['New', 'new', 'nouveau|nouveaux'], ['Contacted', 'contacted', 'contacté|contactés'], ['Attempted Contact', 'attempted contact', 'tentative de contact'],
  ['Meeting Scheduled', 'meeting scheduled', 'rendez vous planifié|rendez vous pris'], ['Qualified', 'qualified', 'qualifié|qualifiés'],
  ['Proposal Requested', 'proposal requested', 'proposition demandée'], ['Converted', 'converted', 'converti|convertis'], ['Lost', 'lost', 'perdu|perdus'],
  ['Disqualified', 'disqualified', 'disqualifié|disqualifiés'],
];
const LEAD_TABS: [value: string, en: string, fr: string][] = [
  ['info', 'info|information|details', 'infos|informations|détails'], ['activities', 'activities|notes|activity', 'activités|notes'],
  ['attachments', 'attachments|files|documents', 'pièces jointes|fichiers|documents'], ['history', 'status history|history', 'historique|historique des statuts'], ['whatsapp', 'whatsapp', 'whatsapp'],
];
const ACTIVITIES: [value: string, en: string, fr: string][] = [
  ['Call', 'call|phone call', 'appel'], ['Email', 'email|mail', 'email|mail|courriel'], ['Meeting', 'meeting', 'réunion|rendez vous'], ['Note', 'note', 'note'], ['Task', 'task', 'tâche'],
];
const CARD_FIELDS: [field: string, en: string, fr: string][] = [
  ['ice', 'ice', 'ice'], ['ifField', 'tax id|tax identifier|fiscal id', 'identifiant fiscal'], ['rc', 'trade register|rc|trade register number', 'registre de commerce|rc'],
  ['tp', 'business tax|tp', 'taxe professionnelle|tp'], ['name', 'company name|official name', 'raison sociale|nom de la société'], ['searchName', 'search name|short name', 'nom de recherche|nom court'],
  ['mainPhone', 'main phone|phone|phone number', 'téléphone|téléphone principal|numéro de téléphone'], ['corporateEmail', 'corporate email|email', 'email|e mail|courriel'], ['websiteUrl', 'website', 'site web|site'],
];
const slug = (s: string): string => s.replace(/ /g, '');

const filterBy = ([value, en, fr]: (typeof STATUSES)[number]): VoiceCommand => ({
  id: `partners.leads.filter.${slug(value)}`, module: 'partners',
  phrases: {
    en: [`[show|filter|list|display] (me) (the|all|all the) [${en}] leads`, `[show|filter|list|display] (me) (the|all) leads (that are|with status|by status) [${en}]`],
    fr: [`[affiche|afficher|montre|montrer|filtre|filtrer|liste|lister] (moi) (les|tous les) leads (au statut|en statut|qui sont) [${fr}]`],
  },
  run: async ctx => { await ctx.go('/partners', LEADS); await ctx.call('partners.filter.status', value); },
});

const setStatus = ([value, en, fr]: (typeof STATUSES)[number]): VoiceCommand => ({
  id: `partners.lead.status.${slug(value)}`, module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
  phrases: {
    en: [`[set|change|move|mark] (the) (lead) {name} (status) [to|as] [${en}]`],
    fr: [`[passe|passer|mets|mettre|change|changer|marque|marquer] (le) (lead) {name} [en|à|au|comme] (statut) [${fr}]`],
  },
  run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.status', s['name'], value); },
});

/** Customers tab: the partner directory (customers, leads, prospects, suppliers). */
export function partnersCommands(): VoiceCommand[] {
  return [
    create('Customer', 'customer|client', 'client|cliente', 'un|une|un nouveau|une nouvelle|nouveau|nouvelle'),
    create('Vendor', 'supplier|vendor', 'fournisseur', 'un|un nouveau|nouveau'),
    create('Prospect', 'prospect', 'prospect', 'un|un nouveau|nouveau'),
    form('Customer', 'customer|client', 'client|cliente', 'un|une|un nouveau|une nouvelle|nouveau|nouvelle'),
    form('Vendor', 'supplier|vendor', 'fournisseur', 'un|un nouveau|nouveau'),
    form('Prospect', 'prospect', 'prospect', 'un|un nouveau|nouveau'),
    {
      id: 'partners.lead.new', module: 'partners', writes: true, authority: 'PARTNERS_CREATE',
      phrases: {
        en: ['[create|add|new|register] (a|a new|new) lead (called|named) {name} [at|from|of|for|with] (the) (company) {company}'],
        fr: ['[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau) lead (appelé|nommé) {name} [de|chez|pour] (la) (société|entreprise) {company}'],
      },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.new', s['name'], s['company']); },
    },
    {
      id: 'partners.lead.form', module: 'partners', authority: 'PARTNERS_CREATE',
      phrases: { en: ['[create|add|new|register] (a|a new|new) lead'], fr: ['[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau) lead'] },
      run: async ctx => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.form'); },
    },
    {
      id: 'partners.lead.open', module: 'partners',
      phrases: { en: ['[open|show|view] (me) (the) lead {name}'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (le) lead {name}'] },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.open', s['name']); },
    },
    {
      id: 'partners.lead.convert', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['convert (the) (lead) {name} [to|into] (a) prospect'], fr: ['[convertis|convertir|convertissez] (le) (lead) {name} en prospect'] },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.convert', s['name']); },
    },
    {
      id: 'partners.lead.assign', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['[assign|give] (the) lead {name} to {owner}'], fr: ['[attribue|attribuer|assigne|assigner|donne|donner] (le) lead {name} à {owner}'] },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.assign', s['name'], s['owner']); },
    },
    ...STATUSES.map(setStatus),
    ...STATUSES.map(filterBy),
    {
      id: 'partners.leads.search', module: 'partners',
      phrases: { en: ['[search|find|look for] (for) {query} [in|among] (the) leads', '[search|filter] (the) leads [for|by] {query}'], fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] les leads'] },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.search', s['query']); },
    },
    {
      id: 'partners.leads.reset', module: 'partners',
      phrases: { en: ['[clear|reset|remove] (the|all) (lead) filters', '[show|list] all (the) leads'], fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les|tous les) filtres', '[affiche|montre|liste] tous les leads'] },
      run: async ctx => { await ctx.go('/partners', LEADS); await ctx.call('partners.filter.clear'); },
    },
    {
      id: 'partners.leads.import', module: 'partners', authority: 'PARTNERS_CREATE',
      phrases: { en: ['import (the|some) leads', 'import (a) (lead|leads) [file|spreadsheet|csv]'], fr: ['[importe|importer|importez] (des|les) leads', '[importe|importer|importez] (un) fichier (de) (leads)'] },
      run: async ctx => { await ctx.go('/partners', LEADS); await ctx.call('partners.import'); },
    },
    {
      id: 'partners.view.table', module: 'partners',
      phrases: { en: ['[show|switch to|use] (the) [table|list] view', '[show|display] (the) (customers|suppliers|prospects) as (a) [table|list]'], fr: ['[affiche|passe en|utilise] (la) vue [tableau|liste]', '[affiche|montre] (les) (clients|fournisseurs|prospects) en [tableau|liste]'] },
      run: ctx => ctx.call('partners.view', 'table'),
    },
    {
      id: 'partners.view.cards', module: 'partners',
      phrases: { en: ['[show|switch to|use] (the) [cards|card] view', '[show|display] (the) (customers|suppliers|prospects) as cards'], fr: ['[affiche|passe en|utilise] (la) vue [cartes|carte]', '[affiche|montre] (les) (clients|fournisseurs|prospects) en cartes'] },
      run: ctx => ctx.call('partners.view', 'cards'),
    },
    {
      id: 'partners.export', module: 'partners',
      phrases: { en: ['export (the) (selected|selection) (leads|customers|suppliers|prospects|partners) (to|as) (csv)'], fr: ['[exporte|exporter|exportez] (la|les) (sélection) (leads|clients|fournisseurs|prospects|partenaires) (sélectionnés) (en) (csv)'] },
      run: ctx => ctx.call('partners.export'),
    },
    {
      id: 'partners.lead.page', module: 'partners',
      phrases: { en: ['[open|show|view] (me) (the) (full) [page|file|record] [of|for] (the) lead {name}', '[open|show|view] (the) lead page [of|for] {name}'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) la [page|fiche] (complète) du lead {name}'] },
      run: async (ctx, s) => { await ctx.go('/partners', LEADS); await ctx.call('partners.lead.page', s['name']); },
    },
    ...LEAD_TABS.map(([value, en, fr]): VoiceCommand => ({
      id: `lead.tab.${value}`, module: 'partners',
      phrases: { en: [`[show|open|go to] (me) (the) (lead) [${en}] (tab) (of this lead)`], fr: [`[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (l onglet) (les|la|le|l) [${fr}] (de ce lead)`] },
      run: ctx => ctx.call('lead.tab', value),
    })),
    {
      id: 'lead.lost', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['mark (this|the) lead (as) lost', '(this|the) lead is lost'], fr: ['[marque|marquer] (ce|le) lead (comme) perdu', '(ce|le) lead est perdu'] },
      run: ctx => ctx.call('lead.lost'),
    },
    {
      id: 'lead.convert', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['convert (this|the) lead (to|into) (a) (prospect)'], fr: ['[convertis|convertir|convertissez] (ce|le) lead (en prospect)'] },
      run: ctx => ctx.call('lead.convert'),
    },
    ...ACTIVITIES.map(([value, en, fr]): VoiceCommand => ({
      id: `lead.log.${value}`, module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: [`[log|record|add] (a|an) [${en}] (on this lead) (saying|about|that says) {summary}`], fr: [`[note|noter|enregistre|enregistrer|ajoute|ajouter] (un|une) [${fr}] (sur ce lead) (disant|à propos de|sur) {summary}`] },
      run: (ctx, s) => ctx.call('lead.log', value, s['summary']),
    })),
    {
      id: 'card.save', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['[save|update] (the|this) (customer) [card|record]', 'convert (this|the) (prospect) (to|into) (a) customer'], fr: ['[enregistre|enregistrer|sauvegarde|sauvegarder|mets à jour] (la|cette) fiche (client)', '[convertis|convertir] (ce|le) (prospect) en client'] },
      run: ctx => ctx.call('card.save'),
    },
    {
      id: 'card.draft', module: 'partners', writes: true, authority: 'PARTNERS_WRITE',
      phrases: { en: ['save (it|this|the card) as (a) draft', 'save (the) draft'], fr: ['[enregistre|enregistrer|sauvegarde|sauvegarder] (en|comme) brouillon', '[enregistre|enregistrer] le brouillon'] },
      run: ctx => ctx.call('card.draft'),
    },
    {
      id: 'card.address.add', module: 'partners',
      phrases: { en: ['[add|new] (a|an|another) address'], fr: ['[ajoute|ajouter|nouvelle] (une) (autre) adresse'] },
      run: ctx => ctx.call('card.address.add'),
    },
    {
      id: 'card.person.add', module: 'partners',
      phrases: { en: ['[add|new] (a|another) [contact|person] (called|named) {name}', '[add|new] (a|another) [contact|person]'], fr: ['[ajoute|ajouter] (un|une) (autre) [contact|personne] (appelé|appelée|nommé|nommée) {name}', '[ajoute|ajouter] (un|une) (autre) [contact|personne]'] },
      run: (ctx, s) => ctx.call('card.person.add', s['name'] ?? ''),
    },
    ...CARD_FIELDS.map(([field, en, fr]): VoiceCommand => ({
      id: `card.set.${field}`, module: 'partners',
      phrases: { en: [`[set|change|put] (the) [${en}] [to|as|is] {value}`], fr: [`[mets|mettre|définis|définir|change|changer] (le|la|l) [${fr}] [à|a|en|sur] {value}`] },
      run: (ctx, s) => ctx.call('card.set', field, s['value']),
    })),
    {
      id: 'partners.open', module: 'partners',
      phrases: { en: ['[open|show|view] (me) (the) [customer|client|supplier|vendor|prospect|partner] (card|statement|file) (of|for) {name}'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la fiche|le relevé) (du|de la|de) (le|la) [client|cliente|fournisseur|prospect|partenaire] {name}'] },
      run: async (ctx, s) => { await ctx.go('/partners', { tab: 'Customer' }); await ctx.call('partners.open', s['name']); },
    },
    {
      id: 'partners.delete', module: 'partners', writes: true, authority: 'PARTNERS_DELETE',
      phrases: { en: ['[delete|remove] (the) [customer|client|supplier|vendor|prospect|partner] {name}'], fr: ['[supprime|supprimer|supprimez|efface|effacer] (le|la) [client|cliente|fournisseur|prospect|partenaire] {name}'] },
      run: async (ctx, s) => { await ctx.go('/partners', { tab: 'Customer' }); await ctx.call('partners.delete', s['name']); },
    },
  ];
}
