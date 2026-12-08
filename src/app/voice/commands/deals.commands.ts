import { VoiceCommand } from '../voice-parser';

/** "this deal" in both languages; every command of the deal page names the deal, so none takes over a phrase of another page. */
const EN_DEAL = '[this deal|the deal|this sale|the current deal]';
const FR_DEAL = "[cette affaire|l'affaire|ce deal|le deal|cette vente]";
const EN_ON = '[on|to|for|in|of|from]';
const FR_ON = '[sur|à|a|pour|dans|de|depuis]';
const EN_NEW = '[create|add|new|make|start] (a|an|a new|new)';
const FR_NEW = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau|nouvelle|fais|faire] (un|une|un nouveau|une nouvelle)';
const EN_LOG = '[log|record|add|new] (a|an|a new)';
const FR_LOG = '[note|noter|enregistre|enregistrer|ajoute|ajouter|nouveau|nouvelle] (un|une|un nouveau|une nouvelle)';

/** The seven tabs of the deal's activity hub. */
const TABS: [value: string, en: string, fr: string][] = [
  ['calls', 'calls|phone calls|call history', 'appels|appels téléphoniques'], ['emails', 'emails|e mails|mails', 'emails|e mails|mails|courriels'],
  ['meetings', 'meetings', 'réunions|rendez vous'], ['recordings', 'recordings|records', 'enregistrements'], ['notes', 'notes', 'notes'],
  ['followups', 'follow ups|followups|reminders', 'relances|suivis|rappels'], ['calendar', 'calendar', 'calendrier|agenda'],
];
/** What can be logged on a deal, by the key of its tab. */
const KINDS: [value: string, en: string, fr: string][] = [
  ['calls', 'call|phone call', 'appel'], ['emails', 'email|e mail|mail', 'email|e mail|mail|courriel'], ['meetings', 'meeting', 'réunion|rendez vous'],
  ['recordings', 'recording|recording link', "enregistrement|lien d'enregistrement"], ['notes', 'note', 'note'], ['followups', 'follow up|followup|reminder', 'relance|rappel|suivi'],
];
/** The kinds a dictated sentence is enough to save: the others need links or addresses, their form opens instead. */
const DICTATED = new Set(['calls', 'meetings', 'notes', 'followups']);

/** One deal's page (/sales/deals/:dealId): every command acts on the deal that is open. */
export function dealCommands(): VoiceCommand[] {
  return [
    ...TABS.map(([value, en, fr]): VoiceCommand => ({
      id: `deal.tab.${value}`, module: 'deal',
      phrases: {
        en: [`[show|open|go to|view] (me) (the) [${en}] (tab) ${EN_ON} ${EN_DEAL}`, `[show|open|go to|view] (me) (the) deal [${en}] (tab)`],
        fr: [`[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (l'onglet) (les|la|le|l) [${fr}] [de|du|sur] ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.tab', value),
    })),
    {
      id: 'deal.confirm', module: 'deal', writes: true, authority: 'DEALS_WRITE',
      phrases: {
        en: [`confirm ${EN_DEAL}`, `[mark|set|move|change] ${EN_DEAL} (stage) [as|to] confirmed`],
        fr: [`[confirme|confirmer|confirmez] ${FR_DEAL}`, `[passe|passer|mets|mettre|marque|marquer] ${FR_DEAL} [en|à|a|comme] [confirmée|confirmé]`],
      },
      run: ctx => ctx.call('deal.confirm'),
    },
    {
      id: 'deal.delete', module: 'deal', writes: true, authority: 'DEALS_DELETE',
      phrases: { en: ['[delete|remove] [this deal|the current deal|this sale]'], fr: ['[supprime|supprimer|supprimez|efface|effacer] [cette affaire|ce deal|cette vente]'] },
      run: ctx => ctx.call('deal.delete'),
    },
    ...KINDS.map(([value, en, fr]): VoiceCommand => ({
      id: `deal.log.form.${value}`, module: 'deal', authority: 'DEAL_ACTIVITIES_CREATE',
      phrases: { en: [`${EN_LOG} [${en}] ${EN_ON} ${EN_DEAL}`], fr: [`${FR_LOG} [${fr}] ${FR_ON} ${FR_DEAL}`] },
      run: ctx => ctx.call('deal.log.form', value),
    })),
    ...KINDS.map(([value, en, fr]): VoiceCommand => ({
      id: `deal.log.${value}`, module: 'deal', authority: 'DEAL_ACTIVITIES_CREATE', ...(DICTATED.has(value) ? { writes: true } : {}),
      phrases: {
        en: [`${EN_LOG} [${en}] ${EN_ON} ${EN_DEAL} [saying|about|that says|titled|called] {text}`],
        fr: [`${FR_LOG} [${fr}] ${FR_ON} ${FR_DEAL} [disant|à propos de|qui dit|intitulé|intitulée|appelé|appelée] {text}`],
      },
      run: (ctx, s) => ctx.call('deal.log', value, s['text']),
    })),
    {
      id: 'deal.followup.done', module: 'deal', writes: true, authority: 'DEAL_ACTIVITIES_WRITE',
      phrases: {
        en: ['[mark|set|tick] (the) [follow up|followup|reminder] {title} (as) [done|completed|complete]', '[complete|finish] (the) [follow up|followup|reminder] {title}'],
        fr: ['[marque|marquer|passe|passer|coche|cocher] (la|le) [relance|rappel|suivi] {title} (comme) [faite|fait|terminée|terminé]', '[termine|terminer] (la|le) [relance|rappel|suivi] {title}'],
      },
      run: (ctx, s) => ctx.call('deal.followup.toggle', s['title'], true),
    },
    {
      id: 'deal.followup.pending', module: 'deal', writes: true, authority: 'DEAL_ACTIVITIES_WRITE',
      phrases: {
        en: ['[mark|set] (the) [follow up|followup|reminder] {title} (as) [pending|not done|to do]', '[reopen|untick] (the) [follow up|followup|reminder] {title}'],
        fr: ['[marque|marquer|passe|passer] (la|le) [relance|rappel|suivi] {title} (comme) [en attente|à faire|non faite|non fait]', '[rouvre|rouvrir|décoche|décocher] (la|le) [relance|rappel|suivi] {title}'],
      },
      run: (ctx, s) => ctx.call('deal.followup.toggle', s['title'], false),
    },
    {
      id: 'deal.calendar.day', module: 'deal',
      phrases: {
        en: [`[show|select|open|pick] day {n:number} ${EN_ON} (the) [deal calendar|calendar of this deal|calendar of the deal]`],
        fr: [`[affiche|afficher|sélectionne|sélectionner|ouvre|ouvrir|choisis|choisir] (le) jour {n:number} [du|dans le|sur le] [calendrier de l'affaire|calendrier de cette affaire|calendrier du deal]`],
      },
      run: (ctx, s) => ctx.call('deal.calendar.day', s['n']),
    },
    {
      id: 'deal.po.form', module: 'deal', authority: 'PURCHASE_ORDERS_CREATE',
      phrases: {
        en: [`${EN_NEW} [purchase order|po] ${EN_ON} ${EN_DEAL}`],
        fr: [`${FR_NEW} [bon de commande|commande fournisseur] ${FR_ON} ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.po.form'),
    },
    {
      id: 'deal.po.line', module: 'deal', authority: 'PURCHASE_ORDERS_CREATE',
      phrases: {
        en: ["[add|new] (a|another) line (item) [to|on|in] (the) [deal purchase order|deal po|deal's purchase order]"],
        fr: ["[ajoute|ajouter|ajoutez|nouvelle] (une) (autre) ligne [au|sur le|dans le] [bon de commande de l'affaire|bon de commande du deal]"],
      },
      run: ctx => ctx.call('deal.po.line'),
    },
    {
      id: 'deal.po.draft', module: 'deal', writes: true, authority: 'PURCHASE_ORDERS_CREATE',
      phrases: {
        en: ["save (the) [deal purchase order|deal po|deal's purchase order] [as|as a] draft"],
        fr: ["[enregistre|enregistrer|sauvegarde|sauvegarder] (le) [bon de commande de l'affaire|bon de commande du deal] [en|comme] brouillon"],
      },
      run: ctx => ctx.call('deal.po.save', 'draft'),
    },
    {
      id: 'deal.po.send', module: 'deal', writes: true, authority: 'PURCHASE_ORDERS_CREATE',
      phrases: {
        en: ["[create and send|send] (the) [deal purchase order|deal po|deal's purchase order]"],
        fr: ["[crée et envoie|créer et envoyer|envoie|envoyer|envoyez] (le) [bon de commande de l'affaire|bon de commande du deal]"],
      },
      run: ctx => ctx.call('deal.po.save', 'send'),
    },
    {
      id: 'deal.task.form', module: 'deal', authority: 'TASKS_CREATE',
      phrases: {
        en: [`[assign|create|add|new] (a|a new) task ${EN_ON} ${EN_DEAL}`],
        fr: [`[assigne|assigner|attribue|attribuer|crée|créer|ajoute|ajouter|nouvelle] (une|une nouvelle) tâche ${FR_ON} ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.task.form'),
    },
    {
      id: 'deal.task.titled', module: 'deal', authority: 'TASKS_CREATE',
      phrases: {
        en: [`[assign|create|add|new] (a|a new) task {title} ${EN_ON} ${EN_DEAL}`],
        fr: [`[assigne|assigner|attribue|attribuer|crée|créer|ajoute|ajouter|nouvelle] (une|une nouvelle) tâche {title} ${FR_ON} ${FR_DEAL}`],
      },
      run: (ctx, s) => ctx.call('deal.task.form', s['title']),
    },
    {
      id: 'deal.advance.form', module: 'deal', authority: 'INVOICES_CREATE',
      phrases: {
        en: [`${EN_NEW} [advance invoice|advance|deposit invoice|down payment invoice] ${EN_ON} ${EN_DEAL}`],
        fr: [`${FR_NEW} [facture d'acompte|acompte] ${FR_ON} ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.advance.form'),
    },
    {
      id: 'deal.deliveryNote.create', module: 'deal', writes: true, authority: 'INVOICES_CREATE',
      phrases: {
        en: [`${EN_NEW} [delivery note|delivery slip] ${EN_ON} ${EN_DEAL}`],
        fr: [`${FR_NEW} [bon de livraison|bl] ${FR_ON} ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.deliveryNote.create'),
    },
    {
      id: 'deal.mission.create', module: 'deal', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: [`${EN_NEW} mission ${EN_ON} ${EN_DEAL}`],
        fr: [`${FR_NEW} mission ${FR_ON} ${FR_DEAL}`],
      },
      run: ctx => ctx.call('deal.mission.create'),
    },
  ];
}
