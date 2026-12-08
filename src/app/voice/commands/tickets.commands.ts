import { VoiceCommand, VoiceContext } from '../voice-parser';

/** Opens the ticket list, then runs one of the actions it provides. */
const onList = async (ctx: VoiceContext, action: string, ...args: unknown[]): Promise<void> => { await ctx.go('/tickets'); await ctx.call(action, ...args); };

const EN_SHOW = '[show|list|display|filter]';
const FR_SHOW = '[affiche|afficher|montre|montrer|liste|lister|filtre|filtrer]';
const EN_THIS = '[this|the|the current]';
const FR_THIS = '[ce|le]';
const FR_SET = '[mets|mettre|passe|passer|change|changer]';
/** A task of the ticket on screen. "Task" alone belongs to the Tasks page, which finds it by name anywhere. */
const EN_SUB = '[subtask|sub task|step]';
const FR_SUB = '[sous tâche|étape]';

/** Ticket statuses: the API value, the adjectives (singular), the French plural for filters, and a verb that means the same. */
const STATUSES: [value: string, en: string, fr: string, frPlural: string, enVerb: string, frVerb: string][] = [
  ['OPEN', 'open|reopened', 'ouvert|rouvert', 'ouverts', 'reopen', 'rouvre|rouvrir'],
  ['IN_PROGRESS', 'in progress|started', 'en cours', 'en cours', 'start', 'démarre|démarrer|commence|commencer'],
  ['RESOLVED', 'resolved|solved|fixed', 'résolu', 'résolus', 'resolve', 'résous|résoudre'],
  ['CLOSED', 'closed', 'fermé|clôturé', 'fermés|clôturés', 'close', 'ferme|fermer|clôture|clôturer'],
];
const PRIORITIES: [value: string, en: string, fr: string, frPlural: string][] = [
  ['URGENT', 'urgent', 'urgente|urgent', 'urgents|urgentes|urgent'], ['HIGH', 'high', 'haute|élevée', 'hauts|haute|élevée'],
  ['MEDIUM', 'medium|normal', 'moyenne|normale', 'moyens|moyenne|normale'], ['LOW', 'low', 'basse|faible', 'bas|basse|faible'],
];
const TASK_STATUSES: [value: string, id: string, en: string, fr: string, enVerb: string, frVerb: string][] = [
  ['Completed', 'Completed', 'completed|done|finished', 'terminée|finie|faite', 'complete|finish', 'termine|terminer|terminez|finis|finir'],
  ['In Progress', 'InProgress', 'in progress|started', 'en cours|commencée', 'start|resume', 'démarre|démarrer|commence|commencer|reprends|reprendre'],
  ['Pending', 'Pending', 'pending|to do|not started', 'en attente|à faire', 'reopen', 'rouvre|rouvrir'],
];
const DUE: [id: string, days: number, en: string, fr: string][] = [['today', 0, 'today', "aujourd'hui"], ['tomorrow', 1, 'tomorrow', 'demain']];

/** Tickets: the list (/tickets, ids "tickets.…") and the page of one ticket (/tickets/:id, ids "ticket.…", acting on the ticket on screen). */
export function ticketsCommands(): VoiceCommand[] {
  return [
    // The list.
    {
      id: 'tickets.form', module: 'tickets', authority: 'TICKETS_CREATE',
      phrases: { en: ['[new|create|add|raise] (a|a new) (support) ticket', 'open (the) new ticket form'], fr: ['[nouveau|crée|créer|créez|ajoute|ajouter] (un|un nouveau) ticket (de support)'] },
      run: ctx => onList(ctx, 'tickets.form'),
    },
    {
      id: 'tickets.create', module: 'tickets', writes: true, authority: 'TICKETS_CREATE',
      phrases: {
        en: ['[create|new|add|raise|log] (a|a new) (support) ticket {title}'],
        fr: ['[crée|créer|créez|ajoute|ajouter|nouveau] (un|un nouveau) ticket (de support) {title}'],
      },
      run: (ctx, s) => onList(ctx, 'tickets.create', s['title']),
    },
    {
      id: 'tickets.open', module: 'tickets',
      phrases: { en: ['[open|show|view] (me) (the) ticket {title}'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (le) ticket {title}'] },
      run: (ctx, s) => onList(ctx, 'tickets.open', s['title']),
    },
    {
      id: 'tickets.edit', module: 'tickets', authority: 'TICKETS_WRITE',
      phrases: { en: ['[edit|modify] (the) ticket {title}'], fr: ['[modifie|modifier|modifiez|édite|éditer] (le) ticket {title}'] },
      run: (ctx, s) => onList(ctx, 'tickets.edit', s['title']),
    },
    {
      id: 'tickets.delete', module: 'tickets', writes: true, authority: 'TICKETS_DELETE',
      phrases: { en: ['[delete|remove] (the) ticket {title}'], fr: ['[supprime|supprimer|supprimez|efface|effacer] (le) ticket {title}'] },
      run: (ctx, s) => onList(ctx, 'tickets.delete', s['title']),
    },
    ...STATUSES.map(([value, en, fr, , enVerb, frVerb]): VoiceCommand => ({
      id: `tickets.status.${value}`, module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: [`[set|change|mark|move] (the) ticket {title} [to|as] [${en}]`, `[${enVerb}] (the) ticket {title}`],
        fr: [`[passe|passer|mets|mettre|marque|marquer] (le) ticket {title} [en|à|comme] [${fr}]`, `[${frVerb}] (le) ticket {title}`],
      },
      run: (ctx, s) => onList(ctx, 'tickets.status', s['title'], value),
    })),
    ...PRIORITIES.map(([value, en, fr]): VoiceCommand => ({
      id: `tickets.priority.${value}`, module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: [`[set|change] (the) priority of (the) ticket {title} [to|as] [${en}]`],
        fr: [`${FR_SET} la priorité du ticket {title} [à|a|en|sur] [${fr}]`],
      },
      run: (ctx, s) => onList(ctx, 'tickets.priority', s['title'], value),
    })),
    {
      id: 'tickets.assign', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: { en: ['[assign|reassign] (the) ticket {title} to {user}'], fr: ['[assigne|assigner|attribue|attribuer|réassigne|réassigner] (le) ticket {title} à {user}'] },
      run: (ctx, s) => onList(ctx, 'tickets.assign', s['title'], s['user']),
    },
    {
      id: 'tickets.search', module: 'tickets',
      phrases: {
        en: ['[search|filter] (the) tickets for {query}', '[find|search for|look for] {query} [in|among] (the) tickets'],
        fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] les tickets'],
      },
      run: (ctx, s) => onList(ctx, 'tickets.search', s['query']),
    },
    ...STATUSES.map(([value, en, , frPlural]): VoiceCommand => ({
      id: `tickets.filter.status.${value}`, module: 'tickets',
      phrases: {
        en: [`${EN_SHOW} (me) (the|only the|only) [${en}] tickets (only)`],
        fr: [`${FR_SHOW} (moi) (les) tickets [${frPlural}] (seulement|uniquement)`],
      },
      run: ctx => onList(ctx, 'tickets.filter.status', value),
    })),
    ...PRIORITIES.map(([value, en, , frPlural]): VoiceCommand => ({
      id: `tickets.filter.priority.${value}`, module: 'tickets',
      phrases: {
        en: [`${EN_SHOW} (me) (the|only the|only) [${en}] (priority) tickets (only)`],
        fr: [`${FR_SHOW} (moi) (les) tickets (de priorité|en priorité) [${frPlural}] (seulement|uniquement)`],
      },
      run: ctx => onList(ctx, 'tickets.filter.priority', value),
    })),
    {
      id: 'tickets.filter.type', module: 'tickets',
      phrases: { en: [`${EN_SHOW} (the|only the) tickets of type {name}`], fr: [`${FR_SHOW} (les) tickets de type {name}`] },
      run: (ctx, s) => onList(ctx, 'tickets.filter.type', s['name']),
    },
    {
      id: 'tickets.filter.category', module: 'tickets',
      phrases: { en: [`${EN_SHOW} (the|only the) tickets [in|of|with] (the) category {name}`], fr: [`${FR_SHOW} (les) tickets de (la) catégorie {name}`] },
      run: (ctx, s) => onList(ctx, 'tickets.filter.category', s['name']),
    },
    {
      id: 'tickets.filter.mine', module: 'tickets',
      phrases: {
        en: [`${EN_SHOW} (the|only the) tickets assigned to me`, '[show|list] only my tickets', 'filter (the) tickets to mine'],
        fr: [`${FR_SHOW} (les) tickets [qui me sont assignés|assignés à moi|à moi]`],
      },
      run: ctx => onList(ctx, 'tickets.filter.mine'),
    },
    {
      id: 'tickets.filter.unassigned', module: 'tickets',
      phrases: {
        en: [`${EN_SHOW} (the|only the) unassigned tickets`, `${EN_SHOW} (the) tickets [without|with no] [assignee|owner]`],
        fr: [`${FR_SHOW} (les) tickets [non assignés|sans responsable]`],
      },
      run: ctx => onList(ctx, 'tickets.filter.unassigned'),
    },
    {
      id: 'tickets.filter.assignee', module: 'tickets',
      phrases: { en: [`${EN_SHOW} (the|only the) tickets [assigned to|of] {user}`], fr: [`${FR_SHOW} (les) tickets [assignés à|attribués à|de] {user}`] },
      run: (ctx, s) => onList(ctx, 'tickets.filter.assignee', s['user']),
    },
    {
      id: 'tickets.filter.clear', module: 'tickets',
      phrases: {
        en: ['[clear|reset|remove] (the|all) ticket [filters|filter]', '[clear|reset|remove] (the|all) [filters|filter] [on|of] (the) tickets'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres des tickets'],
      },
      run: ctx => onList(ctx, 'tickets.filter.clear'),
    },
    {
      id: 'tickets.selectAll', module: 'tickets',
      phrases: { en: ['select all (the) (visible|filtered) tickets'], fr: ['[sélectionne|sélectionner|sélectionnez] tous les tickets (visibles|filtrés)'] },
      run: ctx => onList(ctx, 'tickets.selectAll'),
    },
    {
      id: 'tickets.selection.clear', module: 'tickets',
      phrases: {
        en: ['[clear|cancel|drop] (the) ticket selection', '[deselect|unselect] all (the) tickets'],
        fr: ['[efface|effacer|annule|annuler] la sélection des tickets', '[désélectionne|désélectionner] tous les tickets'],
      },
      run: ctx => onList(ctx, 'tickets.selection.clear'),
    },
    {
      id: 'tickets.export', module: 'tickets',
      phrases: { en: ['export (the) (selected) tickets (to csv|as csv)'], fr: ['[exporte|exporter|exportez] (les) tickets (sélectionnés) (en csv)'] },
      run: ctx => onList(ctx, 'tickets.export'),
    },

    // One ticket's page: these act on the ticket that is open.
    ...STATUSES.map(([value, en, fr, , enVerb, frVerb]): VoiceCommand => ({
      id: `ticket.status.${value}`, module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: [`[set|change|mark|move] (this|the) ticket (status) [to|as] [${en}]`, `[${enVerb}] ${EN_THIS} ticket`],
        fr: [`[passe|passer|mets|mettre|marque|marquer|change|changer] (ce|le) ticket (en|à|comme) (statut) [${fr}]`, `[${frVerb}] ${FR_THIS} ticket`],
      },
      run: ctx => ctx.call('ticket.status', value),
    })),
    ...PRIORITIES.map(([value, en, fr]): VoiceCommand => ({
      id: `ticket.priority.${value}`, module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: [`[set|change] (this|the) ticket priority [to|as] [${en}]`, `[set|change] (the) priority of (this|the) ticket [to|as] [${en}]`, `[mark|flag] (this|the) ticket as [${en}] (priority)`],
        fr: [`${FR_SET} la priorité (de ce ticket|du ticket) [à|a|en|sur] [${fr}]`],
      },
      run: ctx => ctx.call('ticket.priority', value),
    })),
    {
      id: 'ticket.assign', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: { en: [`[assign|reassign] ${EN_THIS} ticket to {user}`], fr: [`[assigne|assigner|attribue|attribuer|réassigne|réassigner] ${FR_THIS} ticket à {user}`] },
      run: (ctx, s) => ctx.call('ticket.assign', s['user']),
    },
    {
      id: 'ticket.unassign', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: { en: [`unassign ${EN_THIS} ticket`], fr: [`[désassigne|désassigner] ${FR_THIS} ticket`, 'retire le responsable (de ce ticket|du ticket)'] },
      run: ctx => ctx.call('ticket.unassign'),
    },
    {
      id: 'ticket.rename', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: { en: [`rename ${EN_THIS} ticket (to|as) {title}`], fr: [`[renomme|renommer|renommez] ${FR_THIS} ticket (en) {title}`] },
      run: (ctx, s) => ctx.call('ticket.rename', s['title']),
    },
    ...DUE.map(([id, days, en, fr]): VoiceCommand => ({
      id: `ticket.deadline.${id}`, module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: [`[set|change|move] (the) [deadline|due date] (of this ticket|of the ticket) [to|for] ${en}`],
        fr: [`[mets|mettre|fixe|fixer|change|changer] [l'échéance|la date limite] (de ce ticket|du ticket) [à|a|pour] ${fr}`],
      },
      run: ctx => ctx.call('ticket.deadline', days),
    })),
    {
      id: 'ticket.deadline.days', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: ['[set|change|move] (the) [deadline|due date] (of this ticket|of the ticket) [to|for] (in) {n:number} [days|day]'],
        fr: ["[mets|mettre|fixe|fixer|change|changer] [l'échéance|la date limite] (de ce ticket|du ticket) [à|a|pour] (dans) {n:number} [jours|jour]"],
      },
      run: (ctx, s) => ctx.call('ticket.deadline', s['n']),
    },
    {
      id: 'ticket.reply', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: ['[reply|answer|respond] [to this ticket|to the ticket|on this ticket] (with|saying|that) {text}', 'post (a) reply [to this ticket|to the ticket|on this ticket] (saying|that says) {text}'],
        fr: ['[réponds|répondre|répondez] [à ce ticket|au ticket|sur ce ticket] (avec|que|en disant) {text}'],
      },
      run: (ctx, s) => ctx.call('ticket.reply', s['text']),
    },
    {
      id: 'ticket.note', module: 'tickets', writes: true, authority: 'TICKETS_WRITE',
      phrases: {
        en: ['[add|post|write|leave] (an) internal note (on this ticket|to this ticket) (saying|that says|that) {text}'],
        fr: ['[ajoute|ajouter|écris|écrire|laisse|laisser] une note interne (sur ce ticket) (disant|qui dit|que) {text}'],
      },
      run: (ctx, s) => ctx.call('ticket.note', s['text']),
    },
    {
      id: 'ticket.copy', module: 'tickets',
      phrases: { en: [`copy ${EN_THIS} ticket (to the clipboard)`], fr: [`[copie|copier|copiez] ${FR_THIS} ticket (dans le presse papiers)`] },
      run: ctx => ctx.call('ticket.copy'),
    },
    {
      id: 'ticket.delete', module: 'tickets', writes: true, authority: 'TICKETS_DELETE',
      phrases: { en: ['[delete|remove] [this|the current] ticket'], fr: ['[supprime|supprimer|supprimez|efface|effacer] [ce|le présent] ticket'] },
      run: ctx => ctx.call('ticket.delete'),
    },
    {
      id: 'ticket.back', module: 'tickets',
      phrases: { en: ['[back|go back|return] to (the) [ticket list|tickets list|list of tickets]'], fr: ['[retour|retourne|retourner|reviens|revenir] à la liste des tickets'] },
      run: ctx => ctx.call('ticket.back'),
    },
    {
      id: 'ticket.task.add', module: 'tickets', writes: true, authority: 'TASKS_CREATE',
      phrases: {
        en: [`add (a|the) ${EN_SUB} {title}`, 'add (a|the) task {title} [to this ticket|on this ticket|here]'],
        fr: [`[ajoute|ajouter|ajoutez] (une|la) ${FR_SUB} {title}`, '[ajoute|ajouter|ajoutez] (une|la) tâche {title} [à ce ticket|sur ce ticket|ici]'],
      },
      run: (ctx, s) => ctx.call('ticket.task.add', s['title']),
    },
    {
      id: 'ticket.task.open', module: 'tickets',
      phrases: { en: [`[open|show|edit] (the) ${EN_SUB} {title}`], fr: [`[ouvre|ouvrir|affiche|afficher|modifie|modifier] (la|l) ${FR_SUB} {title}`] },
      run: (ctx, s) => ctx.call('ticket.task.open', s['title']),
    },
    ...TASK_STATUSES.map(([value, id, en, fr, enVerb, frVerb]): VoiceCommand => ({
      id: `ticket.task.status.${id}`, module: 'tickets', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: [`[mark|set|move] (the) ${EN_SUB} {title} [as|to] [${en}]`, `[${enVerb}] (the) ${EN_SUB} {title}`],
        fr: [`[marque|marquer|passe|passer|mets|mettre] (la|l) ${FR_SUB} {title} [comme|en|à] [${fr}]`, `[${frVerb}] (la|l) ${FR_SUB} {title}`],
      },
      run: (ctx, s) => ctx.call('ticket.task.status', s['title'], value),
    })),
    {
      id: 'ticket.task.unlink', module: 'tickets', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: ['[unlink|detach] (the) [subtask|sub task|step|task] {title} (from this ticket|from the ticket)'],
        fr: ['[détache|détacher|délie|délier] (la|l) [sous tâche|étape|tâche] {title} (de ce ticket|du ticket)'],
      },
      run: (ctx, s) => ctx.call('ticket.task.unlink', s['title']),
    },
    {
      id: 'ticket.task.delete', module: 'tickets', writes: true, authority: 'TASKS_DELETE',
      phrases: { en: [`[delete|remove] (the) ${EN_SUB} {title}`], fr: [`[supprime|supprimer|supprimez|efface|effacer] (la|l) ${FR_SUB} {title}`] },
      run: (ctx, s) => ctx.call('ticket.task.delete', s['title']),
    },
  ];
}
