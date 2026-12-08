import { VoiceCommand } from '../voice-parser';

type Channel = 'Email' | 'WhatsApp' | 'SMS';
const tabOf = (channel: Channel): Record<string, string | null> => ({ tab: channel === 'Email' ? null : channel });

const EN_NEW = '[create|add|new|start] (a|an|a new|new)';
const FR_NEW = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle|nouvelle)';
const CHANNELS: [channel: Channel, en: string, fr: string][] = [
  ['Email', 'email|e mail|mail', 'email|e mail|mail|courriel'], ['WhatsApp', 'whatsapp', 'whatsapp'], ['SMS', 'sms|text|text message', 'sms|texto'],
];

/**
 * "Create an email campaign called X". Email and SMS save a draft, as the form's own button does;
 * WhatsApp opens its composer with the title filled in, because recipients and a template are still needed.
 */
const create = ([channel, en, fr]: (typeof CHANNELS)[number]): VoiceCommand => ({
  id: `marketing.create.${channel.toLowerCase()}`, module: 'marketing', ...(channel === 'WhatsApp' ? {} : { writes: true }),
  phrases: {
    en: [`${EN_NEW} [${en}] campaign (called|named|titled) {title}`],
    fr: [`${FR_NEW} campagne [${fr}] (appelée|nommée|intitulée) {title}`],
  },
  run: async (ctx, s) => { await ctx.go('/marketing', tabOf(channel)); await ctx.call('marketing.create', channel, s['title']); },
});

/** The same form, opened empty. */
const form = ([channel, en, fr]: (typeof CHANNELS)[number]): VoiceCommand => ({
  id: `marketing.form.${channel.toLowerCase()}`, module: 'marketing',
  phrases: {
    en: [`${EN_NEW} [${en}] campaign`, `open (the) (new) [${en}] campaign [form|composer]`],
    fr: [`${FR_NEW} campagne [${fr}]`],
  },
  run: async ctx => { await ctx.go('/marketing', tabOf(channel)); await ctx.call('marketing.form', channel); },
});

const STATUSES: [value: string, en: string, fr: string][] = [
  ['Draft', 'draft|a draft', 'brouillon'], ['Scheduled', 'scheduled|planned', 'planifiée|programmée'], ['Sending', 'sending', "en cours d'envoi|envoi en cours"],
  ['Active', 'active', 'active'], ['Completed', 'completed|done|finished', 'terminée|finie'],
];
const TYPES: [value: string, en: string, fr: string][] = [
  ['Lead', 'leads|lead', 'leads|lead|pistes'], ['Prospect', 'prospects|prospect', 'prospects|prospect'],
  ['Customer', 'customers|customer|clients', 'clients|client'], ['Vendor', 'suppliers|supplier|vendors', 'fournisseurs|fournisseur'],
];
/** The smart groups of the campaign page's audience builder, by the key the page filters on. */
const GROUPS: [key: string, en: string, fr: string][] = [
  ['valid-leads', 'valid leads', 'leads valides'], ['qualified-leads', 'qualified leads', 'leads qualifiés'], ['new-leads', 'new leads', 'nouveaux leads'],
  ['lost-leads', 'lost leads', 'leads perdus'], ['active-prospects', 'active prospects', 'prospects actifs'],
  ['proposal-sent-prospects', 'proposal sent|proposal sent prospects', 'proposition envoyée|prospects avec proposition envoyée'],
  ['lost-prospects', 'lost prospects', 'prospects perdus'], ['all-customers', 'all customers', 'tous les clients'],
];
const EN_NARROW = '[filter|narrow|limit] (the) [audience|contacts|contact list] [to|by|on]';
const FR_NARROW = "[filtre|filtrer|filtrez|limite|limiter] [l'audience|les contacts|la liste des contacts] [aux|sur|par|à]";

/** Campaigns: the campaign lists (/marketing) and one campaign's page (/campaigns/:id). */
export function marketingCommands(): VoiceCommand[] {
  return [
    ...CHANNELS.map(create),
    ...CHANNELS.map(form),
    {
      id: 'marketing.open', module: 'marketing',
      phrases: { en: ['[open|show|view] (me) (the) campaign {title}'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la) campagne {title}'] },
      run: async (ctx, s) => { await ctx.go('/marketing'); await ctx.call('marketing.open', s['title']); },
    },
    {
      id: 'marketing.edit', module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: { en: ['[edit|modify] (the) campaign {title}'], fr: ['[modifie|modifier|modifiez|édite|éditer] (la) campagne {title}'] },
      run: async (ctx, s) => { await ctx.go('/marketing'); await ctx.call('marketing.edit', s['title']); },
    },
    {
      id: 'marketing.delete', module: 'marketing', writes: true, authority: 'CAMPAIGNS_DELETE',
      phrases: { en: ['[delete|remove] (the) campaign {title}'], fr: ['[supprime|supprimer|supprimez|efface|effacer] (la) campagne {title}'] },
      run: async (ctx, s) => { await ctx.go('/marketing'); await ctx.call('marketing.delete', s['title']); },
    },
    {
      id: 'marketing.wa.connect', module: 'marketing', writes: true,
      phrases: { en: ['connect (a|the) [simulated|test] (whatsapp) number'], fr: ['[connecte|connecter|connectez] (un|le) numéro (whatsapp) [simulé|de test]'] },
      run: async ctx => { await ctx.go('/marketing', tabOf('WhatsApp')); await ctx.call('marketing.wa.connect'); },
    },

    // One campaign's page: these act on the campaign that is open.
    {
      id: 'campaign.rename', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: { en: ['rename (this|the) campaign (to|as) {title}'], fr: ['[renomme|renommer|renommez] (cette|la) campagne (en) {title}'] },
      run: (ctx, s) => ctx.call('campaign.rename', s['title']),
    },
    ...STATUSES.map(([value, en, fr]): VoiceCommand => ({
      id: `campaign.status.${value}`, module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: [`[set|change|mark|move] (this|the) campaign (status) [to|as] [${en}]`],
        fr: [`[passe|passer|mets|mettre|change|changer|marque|marquer] (cette|la) campagne (en|à|comme) (statut) [${fr}]`],
      },
      run: ctx => ctx.call('campaign.status', value),
    })),
    {
      id: 'campaign.audience', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['[set|change] (the) target audience (label) [to|as] {text}'],
        fr: ["[mets|mettre|définis|définir|change|changer] [l'audience cible|la cible|l'audience] [à|a|en|sur] {text}"],
      },
      run: (ctx, s) => ctx.call('campaign.audience', s['text']),
    },
    {
      id: 'campaign.launch', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: { en: ['[launch|send|start sending] (this|the) campaign (now)'], fr: ['[lance|lancer|lancez|envoie|envoyer|envoyez] (cette|la) campagne (maintenant)'] },
      run: ctx => ctx.call('campaign.launch'),
    },
    {
      id: 'campaign.delete', module: 'marketing', writes: true, authority: 'CAMPAIGNS_DELETE',
      phrases: { en: ['[delete|remove] [this|the current] campaign'], fr: ['[supprime|supprimer|supprimez|efface|effacer] [cette|la présente] campagne'] },
      run: ctx => ctx.call('campaign.delete'),
    },
    {
      id: 'campaign.followups.cancel', module: 'marketing', writes: true,
      phrases: {
        en: ['cancel (all) (the) (pending) [relances|follow ups|followups|reminders]'],
        fr: ['[annule|annuler|annulez] (toutes) (les) [relances] (en attente)'],
      },
      run: ctx => ctx.call('campaign.followups.cancel'),
    },
    {
      id: 'campaign.template', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['[use|select|choose|apply] (the) (message) template {name}'],
        fr: ['[utilise|utiliser|utilisez|choisis|choisir|applique|appliquer] (le) modèle (de message) {name}'],
      },
      run: (ctx, s) => ctx.call('campaign.template', s['name']),
    },
    {
      id: 'campaign.template.new', module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: { en: ['[new|create|add] (a|a new) (message) template'], fr: ['[nouveau|crée|créer|créez|ajoute|ajouter] (un|un nouveau) modèle (de message)'] },
      run: ctx => ctx.call('campaign.template.new'),
    },
    {
      id: 'campaign.search', module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['[search|find|look for] (for) {query} [in|among] (the) [contacts|audience]', '[search|filter] (the) [contacts|audience] for {query}'],
        fr: ["[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] [les contacts|l'audience]"],
      },
      run: (ctx, s) => ctx.call('campaign.search', s['query']),
    },
    ...TYPES.map(([value, en, fr]): VoiceCommand => ({
      id: `campaign.filter.type.${value}`, module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: { en: [`${EN_NARROW} (the) (type) [${en}] (only)`], fr: [`${FR_NARROW} (les) (type) [${fr}] (seulement|uniquement)`] },
      run: ctx => ctx.call('campaign.filter.type', value),
    })),
    ...GROUPS.map(([key, en, fr]): VoiceCommand => ({
      id: `campaign.filter.group.${key}`, module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: { en: [`${EN_NARROW} (the) (group) [${en}] (group) (only)`], fr: [`${FR_NARROW} (les) (le groupe|groupe) [${fr}] (seulement|uniquement)`] },
      run: ctx => ctx.call('campaign.filter.group', key),
    })),
    {
      id: 'campaign.filter.clear', module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['[clear|reset|remove] (the|all) [audience|contact|contacts] [filters|filter]'],
        fr: ["[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres [de l'audience|des contacts]"],
      },
      run: ctx => ctx.call('campaign.filter.clear'),
    },
    {
      id: 'campaign.selectAll', module: 'marketing', authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['select all (the) (filtered) [contacts|partners]'],
        fr: ['[sélectionne|sélectionner|sélectionnez] tous les contacts (filtrés)'],
      },
      run: ctx => ctx.call('campaign.selectAll'),
    },
    {
      id: 'campaign.addSelected', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['add (the) [selected contacts|selected|selection] (to the campaign|to this campaign|as recipients)'],
        fr: ['[ajoute|ajouter|ajoutez] [les contacts sélectionnés|la sélection] (à la campagne|à cette campagne|comme destinataires)'],
      },
      run: ctx => ctx.call('campaign.addSelected'),
    },
    {
      id: 'campaign.recipient.add', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['add {name} [to|as] (the|this|a) [campaign|recipients|recipient]'],
        fr: ['[ajoute|ajouter|ajoutez] {name} [à la campagne|à cette campagne|aux destinataires|comme destinataire]'],
      },
      run: (ctx, s) => ctx.call('campaign.recipient.add', s['name']),
    },
    {
      id: 'campaign.recipient.remove', module: 'marketing', writes: true, authority: 'CAMPAIGNS_WRITE',
      phrases: {
        en: ['[remove|drop] {name} from (the|this) [campaign|recipients]'],
        fr: ['[retire|retirer|retirez|enlève|enlever] {name} [de la campagne|de cette campagne|des destinataires]'],
      },
      run: (ctx, s) => ctx.call('campaign.recipient.remove', s['name']),
    },
  ];
}
