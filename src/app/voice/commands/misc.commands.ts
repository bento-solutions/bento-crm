import { VoiceCommand } from '../voice-parser';

const EN_SHOW = '[open|show|display|bring up]';
const FR_SHOW = '[ouvre|ouvrir|ouvrez|affiche|afficher|affichez|montre|montrer]';
const EN_HIDE = '[close|hide|dismiss]';
const FR_HIDE = '[ferme|fermer|fermez|masque|masquer|cache|cacher]';

const HOME = '/';
const DAY = { tab: 'day' };
const ANALYTICS = '/analytics';

// ── Module hubs (/m/:key) ──

const hub = (key: string, en: string, fr: string): VoiceCommand => ({
  id: `hub.module.${key}`, module: 'hub', target: { route: `/m/${key}` },
  phrases: {
    en: [`[open|show|display|go to|take me to] (the) [${en}] [hub|module hub|module overview]`],
    fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur] (le) [hub|sommaire|portail] (du module) [${fr}]`],
  },
  run: ctx => ctx.go(`/m/${key}`),
});

// ── Sales performance (Analytics tab) ──

const currency = (code: string, en: string, fr: string): VoiceCommand => ({
  id: `analytics.currency.${code}`, module: 'analytics',
  phrases: {
    en: [`[show|display|convert|switch|put] (the) [sales performance|sales figures|sales] [in|to|into] [${en}]`],
    fr: [`[affiche|afficher|montre|montrer|convertis|convertir|passe|passer|mets|mettre] (la|les) [performance commerciale|chiffres de vente|ventes] en [${fr}]`],
  },
  run: async ctx => { await ctx.go(ANALYTICS, { tab: 'sales' }); await ctx.call('analytics.currency', code); },
});

// ── Overview board (Dashboard and My day tabs) ──

const queue = (which: 'tasks' | 'tickets', en: string, fr: string): VoiceCommand[] => {
  // Tasks and tickets do not spell their priorities the same way.
  const value = (p: string) => (which === 'tickets' ? p.toUpperCase() : p);
  const level = (p: string, enWord: string, frWord: string): VoiceCommand => ({
    id: `overview.queue.${which}.${p.toLowerCase()}`, module: 'overview',
    phrases: {
      en: [`${EN_SHOW} (the|my) [${enWord}] [${en}] queue`],
      fr: [`${FR_SHOW} (la|ma) file des [${fr}] [${frWord}]`],
    },
    run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.queue', which, value(p)); },
  });
  return [
    {
      id: `overview.queue.${which}`, module: 'overview',
      phrases: {
        en: [`${EN_SHOW} (the|my) (pending) [${en}] queue`],
        fr: [`${FR_SHOW} (la|ma) file des [${fr}] (en attente)`],
      },
      run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.queue', which); },
    },
    level('Urgent', 'urgent|high priority', 'urgentes|urgents|prioritaires'),
    level('Medium', 'medium|medium priority|normal', 'moyennes|moyens|normales|normaux'),
    level('Low', 'low|low priority', 'faibles|basses|bas|peu prioritaires'),
  ];
};

const calendar = (step: 'next' | 'prev' | 'today', en: string[], fr: string[]): VoiceCommand => ({
  id: `overview.calendar.${step}`, module: 'overview',
  phrases: { en, fr },
  run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.calendar', step); },
});

const EN_SCHEDULE = '[on|in|of] the (partner|team) [schedule|schedule calendar]';
const FR_SCHEDULE = "[du|dans le|sur le] planning (des partenaires|de l'équipe)";

/**
 * The public payment page, the module hubs, what the shell carries over from bento-crm (assistant panel, notification
 * drawer, support form), the sales performance and customer 360 tabs of Analytics, and the Overview board.
 */
export function miscCommands(): VoiceCommand[] {
  return [
    // ── Public payment page (/pay/:token) ──
    {
      id: 'pay.checkout', module: 'pay', writes: true,
      phrases: {
        en: ['[pay now|pay online|pay by card|proceed to payment|go to checkout]', 'pay this invoice (now|online|by card)'],
        fr: ['[payer maintenant|payer en ligne|payer par carte|procéder au paiement|passer au paiement]', '[payer|paye|payez] cette facture (maintenant|en ligne|par carte)'],
      },
      run: ctx => ctx.call('pay.checkout'),
    },
    {
      id: 'pay.pdf', module: 'pay',
      phrases: {
        en: ['[download|open|show] (the) [invoice pdf|pdf of this invoice|pdf of the invoice]'],
        fr: ['[télécharge|télécharger|ouvre|ouvrir|affiche|afficher] (le) [pdf de cette facture|pdf de la facture]'],
      },
      run: ctx => ctx.call('pay.pdf'),
    },

    // ── Module hubs ──
    hub('crm', 'crm', 'crm'),
    hub('work', 'work|work management', 'travail|gestion du travail'),
    hub('ar', 'receivables|accounts receivable|account receivables', 'créances|comptes clients'),
    hub('ap', 'payables|accounts payable|account payables', 'dettes|comptes fournisseurs'),
    hub('bank', 'cash and bank|bank|banking|treasury', 'trésorerie|banque'),
    hub('gl', 'general ledger|ledger|accounting', 'grand livre|comptabilité'),
    hub('inv', 'inventory|stock', 'stock|inventaire'),
    {
      id: 'hub.open', module: 'hub',
      phrases: {
        en: ['[open|show|go to] {name} [from|in] (the|this) [hub|module hub]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|va sur] {name} [dans|depuis] (le|ce) hub'],
      },
      run: (ctx, s) => ctx.call('hub.open', s['name']),
    },

    // ── Shell: assistant panel ──
    {
      id: 'shell.assistant.open', module: 'shell',
      phrases: {
        en: [`${EN_SHOW} (the) assistant [panel|window|chat]`],
        fr: [`${FR_SHOW} (le|la) [panneau de l'assistant|fenêtre de l'assistant|chat de l'assistant]`],
      },
      run: ctx => ctx.call('shell.assistant', true),
    },
    {
      id: 'shell.assistant.close', module: 'shell',
      phrases: {
        en: [`${EN_HIDE} (the) assistant (panel|window|chat)`],
        fr: [`${FR_HIDE} (le|la) [assistant|panneau de l'assistant|fenêtre de l'assistant|chat de l'assistant]`, `${FR_HIDE} l'assistant`],
      },
      run: ctx => ctx.call('shell.assistant', false),
    },
    {
      id: 'assistant.reset', module: 'shell',
      phrases: {
        en: ['[reset|clear|restart] (the) [assistant conversation|assistant chat|assistant]', '[start|open] a new [conversation|chat] with the assistant'],
        fr: ["[réinitialise|réinitialiser|efface|effacer|recommence|recommencer] (la) [conversation avec l'assistant|discussion avec l'assistant]", "nouvelle [conversation|discussion] avec l'assistant"],
      },
      run: ctx => ctx.call('assistant.reset'),
    },

    // ── Shell: notification and inbox drawer ──
    {
      id: 'shell.drawer.notifications', module: 'shell',
      phrases: {
        en: [`${EN_SHOW} (the|my) [notifications drawer|notification drawer|notifications panel|notification panel|notification center|notification centre]`],
        fr: [`${FR_SHOW} (le|mon) [panneau des notifications|volet des notifications|centre de notifications]`],
      },
      run: ctx => ctx.call('shell.drawer', 'notifications'),
    },
    {
      id: 'shell.drawer.inbox', module: 'shell',
      phrases: {
        en: [`${EN_SHOW} (the|my) [inbox drawer|inbox panel|messages drawer|messages panel|mail drawer|mail panel]`],
        fr: [`${FR_SHOW} (le|mon) [panneau des messages|volet des messages|panneau du courrier|volet du courrier]`],
      },
      run: ctx => ctx.call('shell.drawer', 'inbox'),
    },
    {
      id: 'shell.drawer.close', module: 'shell',
      phrases: {
        en: [`${EN_HIDE} (the) [notifications|notification|inbox|messages|mail] [drawer|panel|center|centre]`],
        fr: [`${FR_HIDE} (le) [panneau|volet|centre] [des notifications|de notifications|des messages|du courrier]`],
      },
      run: ctx => ctx.call('shell.drawer', 'close'),
    },
    {
      id: 'shell.notifications.readAll', module: 'shell', writes: true,
      phrases: {
        en: ['mark all (the|my) [notifications|alerts] as read', 'mark [everything|all] as read'],
        fr: ['[marque|marquer|marquez] toutes (les|mes) [notifications|alertes] comme lues', '[tout marquer|marque tout|marquez tout] comme lu'],
      },
      run: ctx => ctx.call('shell.notifications.readAll'),
    },

    // ── Shell: help and support form ──
    {
      id: 'shell.support.open', module: 'shell',
      phrases: {
        en: [`${EN_SHOW} (the) [help and support|support form|support request|help form]`, '[contact|message|write to] (the) support (team)', 'report [a|an] [problem|issue|bug]'],
        fr: [`${FR_SHOW} (le|la|l') [aide et support|formulaire de support|demande de support|formulaire d'aide]`, '[contacte|contacter|contactez] (le) support', '[signale|signaler|signalez] un [problème|bug]'],
      },
      run: ctx => ctx.call('shell.support', true),
    },
    {
      id: 'shell.support.close', module: 'shell',
      phrases: {
        en: [`[close|hide|dismiss|cancel] (the) [help and support|support form|support request|help form]`],
        fr: [`[ferme|fermer|fermez|masque|masquer|annule|annuler] (le|la|l') [aide et support|formulaire de support|demande de support|formulaire d'aide]`],
      },
      run: ctx => ctx.call('shell.support', false),
    },

    // ── Analytics: sales performance and customer 360 ──
    currency('MAD', 'dirhams|dirham|mad', 'dirhams|dirham|mad'),
    currency('USD', 'dollars|us dollars|usd', 'dollars|dollars américains|usd'),
    currency('EUR', 'euros|euro|eur', 'euros|euro|eur'),
    {
      id: 'analytics.customer360.select', module: 'analytics',
      phrases: {
        en: ['[open|show|display|select] (the) [customer 360|360 view|360 card|360] [of|for] (the) (customer) {name}'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer|sélectionne|sélectionner] (la|le) [client 360|vue 360|fiche 360] [de|du client|pour] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ANALYTICS, { tab: 'customers360' }); await ctx.call('analytics.customer360.select', s['name']); },
    },

    // ── Overview board ──
    {
      id: 'overview.customize.on', module: 'overview',
      phrases: {
        en: ['[customize|customise|rearrange|edit] (the|my) [dashboard|dashboard tiles|board|home board|overview]'],
        fr: ['[personnalise|personnaliser|personnalisez|réorganise|réorganiser|modifie|modifier] (le|mon|les) [tableau de bord|tuiles du tableau de bord|tuiles]'],
      },
      run: async ctx => { await ctx.go(HOME); await ctx.call('overview.customize', true); },
    },
    {
      id: 'overview.customize.day', module: 'overview',
      phrases: {
        en: ['[customize|customise|rearrange|edit] (the) my day (board|tiles)'],
        fr: ['[personnalise|personnaliser|personnalisez|réorganise|réorganiser|modifie|modifier] (le tableau de) ma journée'],
      },
      run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.customize', true); },
    },
    {
      id: 'overview.customize.off', module: 'overview',
      phrases: {
        en: ['[stop|finish|exit|leave|done] [customizing|customising|rearranging|editing] (the|my) (dashboard|board|tiles)'],
        fr: ['[termine|terminer|arrête|arrêter|quitte|quitter] la personnalisation (du tableau de bord)'],
      },
      run: ctx => ctx.call('overview.customize', false),
    },
    {
      id: 'overview.layout.reset', module: 'overview', writes: true,
      phrases: {
        en: ['[reset|restore] (the|my) [dashboard layout|board layout|dashboard tiles|dashboard]', '[reset|restore] (the) default [dashboard|board] (layout)'],
        fr: ['[réinitialise|réinitialiser|réinitialisez|restaure|restaurer] (la|le) [disposition du tableau de bord|tableau de bord|tuiles du tableau de bord]'],
      },
      run: async ctx => { await ctx.go(HOME); await ctx.call('overview.layout.reset'); },
    },
    {
      id: 'overview.tile.show', module: 'overview', writes: true,
      phrases: {
        en: ['[add|show|pin] (the) tile {name} [to|on] (the|my) [dashboard|board]', '[add|show|pin] (the) {name} tile [to|on] (the|my) [dashboard|board]'],
        fr: ['[ajoute|ajouter|ajoutez|affiche|afficher|épingle|épingler] (la) tuile {name} [au|sur le|dans le] tableau de bord'],
      },
      run: async (ctx, s) => { await ctx.go(HOME); await ctx.call('overview.tile', s['name'], true); },
    },
    {
      id: 'overview.tile.hide', module: 'overview', writes: true,
      phrases: {
        en: ['[remove|hide|unpin] (the) tile {name} from (the|my) [dashboard|board]', '[remove|hide|unpin] (the) {name} tile from (the|my) [dashboard|board]'],
        fr: ['[retire|retirer|retirez|enlève|enlever|masque|masquer] (la) tuile {name} du tableau de bord'],
      },
      run: async (ctx, s) => { await ctx.go(HOME); await ctx.call('overview.tile', s['name'], false); },
    },
    {
      id: 'overview.focus.next', module: 'overview', writes: true,
      phrases: {
        en: ['[do|handle|start|run] (the|my) [first|next|top] [focus item|focus of the day|priority of the day]'],
        fr: ['[traite|traiter|traitez|lance|lancer|fais|faire] (la|ma) [première|prochaine] priorité du jour'],
      },
      run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.focus.run'); },
    },
    {
      id: 'overview.focus.run', module: 'overview', writes: true,
      phrases: {
        en: ['[do|handle|start|run] (the) focus item {title}'],
        fr: ['[traite|traiter|traitez|lance|lancer] la priorité du jour {title}'],
      },
      run: async (ctx, s) => { await ctx.go(HOME, DAY); await ctx.call('overview.focus.run', s['title']); },
    },
    ...queue('tasks', 'task|tasks', 'tâches'),
    ...queue('tickets', 'ticket|tickets', 'tickets'),
    {
      id: 'overview.deal.top', module: 'overview',
      phrases: {
        en: [`${EN_SHOW} (the|my) [top|biggest|largest] (open) deal`],
        fr: [`${FR_SHOW} (la|ma) [plus grosse|plus grande|meilleure] affaire (en cours)`],
      },
      run: async ctx => { await ctx.go(HOME); await ctx.call('overview.deal.top'); },
    },
    {
      id: 'overview.mine.tasks', module: 'overview',
      phrases: {
        en: ['[open|show|display|list] my (open) tasks from my day'],
        fr: [`${FR_SHOW} mes tâches (ouvertes) depuis ma journée`],
      },
      run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.mine', 'tasks'); },
    },
    {
      id: 'overview.mine.tickets', module: 'overview',
      phrases: {
        en: ['[open|show|display|list] my (open) tickets from my day'],
        fr: [`${FR_SHOW} mes tickets (ouverts) depuis ma journée`],
      },
      run: async ctx => { await ctx.go(HOME, DAY); await ctx.call('overview.mine', 'tickets'); },
    },
    calendar('next',
      [`[next|following] month ${EN_SCHEDULE}`, `[show|go to|display] (the) [next|following] month ${EN_SCHEDULE}`],
      [`mois [suivant|prochain] ${FR_SCHEDULE}`, `[affiche|afficher|montre|montrer|va au|aller au] (le) mois [suivant|prochain] ${FR_SCHEDULE}`]),
    calendar('prev',
      [`[previous|last] month ${EN_SCHEDULE}`, `[show|go to|display] (the) [previous|last] month ${EN_SCHEDULE}`],
      [`mois [précédent|dernier] ${FR_SCHEDULE}`, `[affiche|afficher|montre|montrer|va au|aller au] (le) mois [précédent|dernier] ${FR_SCHEDULE}`]),
    calendar('today',
      [`[back to|go to|show|display] [today|this month|the current month] ${EN_SCHEDULE}`],
      [`[reviens à|revenir à|retour à|affiche|afficher|montre|montrer] [aujourd'hui|ce mois|le mois en cours] ${FR_SCHEDULE}`]),
  ];
}
