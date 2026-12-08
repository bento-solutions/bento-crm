import { VoiceCommand } from '../voice-parser';

const ROUTE = '/inbox';
const READ = 'WHATSAPP_READ';
const SEND = 'WHATSAPP_SEND';

const EN_SHOW = '[show|list|display|filter] (me) (the|all|all the|only|only the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi) (les|toutes les|seulement les|uniquement les)';
const EN_CHATS = 'conversations|chats|whatsapp conversations|whatsapp chats';
const FR_CHATS = 'conversations|discussions|conversations whatsapp|discussions whatsapp';
const EN_CHAT = 'conversation|chat|whatsapp conversation|whatsapp chat|thread';
const FR_CHAT = 'conversation|discussion|conversation whatsapp|discussion whatsapp';

/** The list filters of the inbox, by the value the store filters on. */
const FILTERS: [value: string, en: string[], fr: string[]][] = [
  ['unread', [`${EN_SHOW} unread [${EN_CHATS}|whatsapp messages]`], [`${FR_SHOW} [${FR_CHATS}] non lues`, `${FR_SHOW} messages whatsapp non lus`]],
  ['unanswered',
    [`${EN_SHOW} [unanswered|pending] [${EN_CHATS}]`, `${EN_SHOW} [${EN_CHATS}] [awaiting|waiting for|without] (a) [reply|answer]`],
    [`${FR_SHOW} [${FR_CHATS}] [sans réponse|en attente de réponse|en attente d'une réponse]`]],
  ['mine',
    [`${EN_SHOW} [${EN_CHATS}] [assigned to me|that are mine|of mine]`, '[show|list|display|filter] (me) (only) my (own) [whatsapp conversations|whatsapp chats|chats]'],
    [`${FR_SHOW} [${FR_CHATS}] [qui me sont assignées|qui me sont attribuées|à moi]`, '[affiche|afficher|montre|montrer|liste|lister|filtre|filtrer] (moi) (seulement|uniquement) mes [discussions|conversations whatsapp|discussions whatsapp]']],
  ['all',
    [`[show|list|display] (me) [all|all the|every] [${EN_CHATS}]`, '[clear|reset|remove] (the) [conversation|conversations|chat|chats|whatsapp inbox] [filter|filters]'],
    [`[affiche|afficher|montre|montrer|liste|lister] (moi) toutes les [${FR_CHATS}]`, '[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (le|les) [filtre|filtres] [des conversations|des discussions|de la messagerie]']],
];

/**
 * WhatsApp inbox (/inbox): the conversation list, the open thread and what can be done about the contact.
 * "Open the inbox" is a navigation command already. Commands without a route act on the conversation that is open.
 */
export function inboxCommands(): VoiceCommand[] {
  return [
    {
      id: 'inbox.open', module: 'inbox', authority: READ,
      phrases: {
        en: [`[open|show|view] (me) (the) [${EN_CHAT}] [with|of|from] {name}`],
        fr: [`[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (moi) (la) [${FR_CHAT}] [avec|de] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('inbox.open', s['name']); },
    },
    {
      id: 'inbox.close', module: 'inbox', authority: READ,
      phrases: {
        en: [`[close|leave] (the|this) [${EN_CHAT}]`, '[back|go back|return] to (the) [conversation list|conversations list|list of conversations|chat list]'],
        fr: [`[ferme|fermer|fermez|quitte|quitter] (la|cette) [${FR_CHAT}]`, '[retour|reviens|revenir|retourne|retourner] à la liste des [conversations|discussions]'],
      },
      run: ctx => ctx.call('inbox.close'),
    },
    ...FILTERS.map(([value, en, fr]): VoiceCommand => ({
      id: `inbox.filter.${value}`, module: 'inbox', authority: READ,
      phrases: { en, fr },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbox.filter', value); },
    })),
    {
      id: 'inbox.search', module: 'inbox', authority: READ,
      phrases: {
        en: [`[search|find|look for] (for) {query} [in|among] (the) [${EN_CHATS}|whatsapp inbox|whatsapp]`, `[search|filter] (the) [${EN_CHATS}|whatsapp inbox] for {query}`],
        fr: [`[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] [les conversations|les discussions|la messagerie|whatsapp]`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('inbox.search', s['query']); },
    },
    {
      id: 'inbox.search.clear', module: 'inbox', authority: READ,
      phrases: {
        en: ['[clear|reset|empty] (the) [conversation|conversations|chat|chats|whatsapp inbox] search'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|vide|vider] la recherche [des conversations|des discussions|de la messagerie]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('inbox.search.clear'); },
    },
    {
      id: 'inbox.more', module: 'inbox', authority: READ,
      phrases: {
        en: [`[load|show|display] more [${EN_CHATS}]`],
        fr: [`[charge|charger|affiche|afficher|montre|montrer] plus de [${FR_CHATS}]`],
      },
      run: ctx => ctx.call('inbox.more'),
    },
    {
      id: 'inbox.older', module: 'inbox', authority: READ,
      phrases: {
        en: ['[load|show|display] (the) [earlier|older|previous] (whatsapp) messages'],
        fr: ['[charge|charger|affiche|afficher|montre|montrer] les messages (whatsapp) [précédents|plus anciens|antérieurs]'],
      },
      run: ctx => ctx.call('inbox.older'),
    },

    // Messages.
    {
      id: 'inbox.sendTo', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: [
          '[send|write] (a|the) (whatsapp) message to {name} [saying|that says|with the text] {text}',
          '[reply|answer|respond] to {name} (on whatsapp|by whatsapp) [saying|with|that] {text}',
        ],
        fr: [
          '[envoie|envoyer|envoyez|écris|écrire|écrivez] (un|le) message (whatsapp) à {name} [disant|pour dire|avec le texte] {text}',
          '[réponds|répondre|répondez] à {name} (sur whatsapp|par whatsapp) [en disant|que|avec] {text}',
        ],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('inbox.sendTo', s['name'], s['text']); },
    },
    {
      id: 'inbox.send', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: ['[reply|answer|respond] [with|saying] {text}', '[send|write] (the|a) (whatsapp) [message|reply] {text}'],
        fr: ['[réponds|répondre|répondez] [avec|en disant] {text}', '[envoie|envoyer|envoyez|écris|écrire|écrivez] (le|un|la) (message|réponse) whatsapp {text}', '[envoie|envoyer|envoyez] [le message|la réponse] {text}'],
      },
      run: (ctx, s) => ctx.call('inbox.send', s['text']),
    },
    {
      id: 'inbox.draft.approve', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: ['[approve|send|validate] (the|this) [draft message|draft reply|agent draft|ai draft|whatsapp draft]'],
        fr: ["[approuve|approuver|approuvez|valide|valider|envoie|envoyer] (le|ce) [brouillon de message|brouillon de réponse|brouillon de l'agent|brouillon whatsapp]"],
      },
      run: ctx => ctx.call('inbox.draft.approve'),
    },
    {
      id: 'inbox.draft.discard', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: ['[discard|reject|withdraw|drop] (the|this) [draft message|draft reply|agent draft|ai draft|whatsapp draft]'],
        fr: ["[rejette|rejeter|rejetez|abandonne|abandonner|retire|retirer] (le|ce) [brouillon de message|brouillon de réponse|brouillon de l'agent|brouillon whatsapp]"],
      },
      run: ctx => ctx.call('inbox.draft.discard'),
    },

    // The contact behind the conversation.
    {
      id: 'inbox.lead.create', module: 'inbox', writes: true, authority: 'PARTNERS_CREATE',
      phrases: {
        en: [`[create|add|make] (a|a new) lead from (this|the) [${EN_CHAT}|number|whatsapp number|whatsapp contact]`],
        fr: [`[crée|créer|créez|ajoute|ajouter] (un|un nouveau) lead [à partir de|depuis|avec] (cette|la|ce|le) [${FR_CHAT}|numéro|numéro whatsapp|contact whatsapp]`],
      },
      run: ctx => ctx.call('inbox.lead.create'),
    },
    {
      id: 'inbox.lead.open', module: 'inbox', authority: READ,
      phrases: {
        en: [`[open|show|view] (the) lead [of|behind|linked to] (this|the) [${EN_CHAT}]`],
        fr: [`[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (le) lead [de|lié à] (cette|la) [${FR_CHAT}]`],
      },
      run: ctx => ctx.call('inbox.lead.open'),
    },
    {
      id: 'inbox.link', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: [`link (this|the) [${EN_CHAT}|whatsapp number] [to|with] (the) (partner|contact|customer|client|lead) {name}`],
        fr: [`[lie|lier|liez|associe|associer|rattache|rattacher] (cette|la|ce|le) [${FR_CHAT}|numéro whatsapp] [à|au|avec] (le|la) (partenaire|contact|client|cliente|lead) {name}`],
      },
      run: (ctx, s) => ctx.call('inbox.link', s['name']),
    },
    {
      id: 'inbox.unlink', module: 'inbox', writes: true, authority: SEND,
      phrases: {
        en: [`unlink (this|the) [${EN_CHAT}|whatsapp number] (from its partner|from the partner|from its contact)`, `[remove|detach] the partner from (this|the) [${EN_CHAT}]`],
        fr: [`[délie|délier|dissocie|dissocier|détache|détacher] (cette|la|ce|le) [${FR_CHAT}|numéro whatsapp] (de son partenaire|du partenaire)`],
      },
      run: ctx => ctx.call('inbox.unlink'),
    },
    {
      id: 'inbox.ignore', module: 'inbox', writes: true, authority: 'WHATSAPP_READ_ALL',
      phrases: {
        en: [`[ignore|block] (this|the) [whatsapp number|number|${EN_CHAT}]`],
        fr: [`[ignore|ignorer|ignorez|bloque|bloquer|bloquez] (ce|le|cette|la) [numéro whatsapp|numéro|${FR_CHAT}]`],
      },
      run: ctx => ctx.call('inbox.ignore'),
    },
  ];
}
