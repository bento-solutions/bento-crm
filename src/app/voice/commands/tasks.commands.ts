import { VoiceCommand, VoiceContext } from '../voice-parser';

/** Opens the Tasks page, then runs one of the actions it provides. */
const onTasks = async (ctx: VoiceContext, action: string, ...args: unknown[]): Promise<void> => { await ctx.go('/tasks'); await ctx.call(action, ...args); };

const EN_SHOW = '[show|filter|list]';
const FR_SHOW = '[affiche|afficher|filtre|filtrer|montre|montrer]';
const FR_SET = '[mets|mettre|passe|passer|change|changer]';

/** Task statuses: the value the API stores, the id suffix, the adjectives and the verbs that mean the same. */
const STATUSES: [value: string, id: string, en: string, fr: string, enVerb: string, frVerb: string][] = [
  ['Completed', 'Completed', 'completed|done|finished', 'terminée|finie|faite', 'complete|finish', 'termine|terminer|terminez|finis|finir'],
  ['In Progress', 'InProgress', 'in progress|started', 'en cours|commencée', 'start|resume', 'démarre|démarrer|commence|commencer|reprends|reprendre'],
  ['Pending', 'Pending', 'pending|to do|not started', 'en attente|à faire', 'reopen', 'rouvre|rouvrir'],
];
const PRIORITIES: [value: string, en: string, fr: string, frPlural: string][] = [
  ['Urgent', 'urgent', 'urgente|urgent', 'urgentes|urgente'], ['Medium', 'medium|normal', 'moyenne|normale', 'moyennes|moyenne|normales'], ['Low', 'low', 'basse|faible', 'basses|basse|faibles'],
];
const VIEWS: [value: string, en: string[], fr: string[]][] = [
  ['tickets', ['[group|show|view] (the) tasks by ticket', '[switch to|show|use] (the) [task|tasks] by ticket view'], ['[groupe|grouper|regroupe|regrouper|affiche|afficher] (les) tâches par ticket']],
  ['list', ['[switch to|show|use] (the) [task|tasks] list view', '[show|view] (the) tasks as (a) list'], ['[passe|passer|affiche|afficher] (les) tâches en [liste|vue liste]']],
  ['kanban', ['[switch to|show|use] (the) [task|tasks] board view', '[show|view] (the) tasks as (a) board'], ['[passe|passer|affiche|afficher] (les) tâches en [tableau|vue tableau|colonnes]']],
];
const SCOPES: [value: string, en: string, fr: string][] = [
  ['open', 'open|unfinished', 'ouvertes|non terminées'], ['overdue', 'overdue|late', 'en retard'], ['completed', 'completed|done|finished', 'terminées|finies|faites'],
];
const SORTS: [value: string, en: string, fr: string][] = [
  ['smart', 'urgency|most urgent', 'urgence'], ['due', 'due date|deadline', "échéance|date d'échéance"], ['priority', 'priority', 'priorité'], ['newest', 'newest|most recent|creation date', 'date de création|plus récentes'],
];
const LINKS: [value: string, en: string, fr: string][] = [
  ['TICKET', 'ticket|tickets', 'ticket|tickets'], ['DEAL', 'deal|deals', 'affaire|affaires'], ['PARTNER', 'partner|partners|customer|customers', 'partenaire|partenaires|client|clients'],
];
const DUE: [id: string, days: number, en: string, fr: string][] = [['today', 0, 'today', "aujourd'hui"], ['tomorrow', 1, 'tomorrow', 'demain']];

/** Tasks (/tasks): the three views, their filters, and what can be done to one task named aloud. */
export function tasksCommands(): VoiceCommand[] {
  return [
    {
      id: 'tasks.form', module: 'tasks', authority: 'TASKS_CREATE',
      phrases: { en: ['[new|create|add] (a|a new) task', 'open (the) (new) task form'], fr: ['[nouvelle|crée|créer|créez|ajoute|ajouter] (une|une nouvelle) tâche'] },
      run: ctx => onTasks(ctx, 'tasks.form'),
    },
    {
      id: 'tasks.create', module: 'tasks', writes: true, authority: 'TASKS_CREATE',
      phrases: {
        en: ['[create|new|make] (a|a new) task {title}', 'add (a|a new) task [called|named|titled] {title}'],
        fr: ['[crée|créer|créez|nouvelle] (une|une nouvelle) tâche {title}', '[ajoute|ajouter|ajoutez] (une|une nouvelle) tâche [appelée|nommée|intitulée] {title}'],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.create', s['title']),
    },
    {
      id: 'tasks.addToTicket', module: 'tasks', writes: true, authority: 'TASKS_CREATE',
      phrases: {
        en: ['add (a|the) task {title} to (the) ticket {ticket}'],
        fr: ['[ajoute|ajouter|ajoutez] (une|la) tâche {title} [au|sur le|dans le] ticket {ticket}'],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.addToTicket', s['title'], s['ticket']),
    },
    {
      id: 'tasks.open', module: 'tasks', authority: 'TASKS_WRITE',
      phrases: { en: ['[open|edit|show] (the) task {title}'], fr: ['[ouvre|ouvrir|modifie|modifier|affiche|afficher] (la) tâche {title}'] },
      run: (ctx, s) => onTasks(ctx, 'tasks.open', s['title']),
    },
    ...STATUSES.map(([value, id, en, fr, enVerb, frVerb]): VoiceCommand => ({
      id: `tasks.status.${id}`, module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: [`[mark|set|move] (the) task {title} [as|to] [${en}]`, `[${enVerb}] (the) task {title}`],
        fr: [`[marque|marquer|passe|passer|mets|mettre] (la) tâche {title} [comme|en|à] [${fr}]`, `[${frVerb}] (la) tâche {title}`],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.status', s['title'], value),
    })),
    {
      id: 'tasks.assign', module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: { en: ['[assign|reassign] (the) task {title} to {user}'], fr: ['[assigne|assigner|attribue|attribuer|réassigne|réassigner] (la) tâche {title} à {user}'] },
      run: (ctx, s) => onTasks(ctx, 'tasks.assign', s['title'], s['user']),
    },
    ...PRIORITIES.map(([value, en, fr]): VoiceCommand => ({
      id: `tasks.priority.${value}`, module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: [`[set|change] (the) priority of (the) task {title} [to|as] [${en}]`, `[mark|flag] (the) task {title} as [${en}] (priority)`],
        fr: [`${FR_SET} la priorité de (la) tâche {title} [à|a|en|sur] [${fr}]`, `[marque|marquer] (la) tâche {title} comme [${fr}]`],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.priority', s['title'], value),
    })),
    ...DUE.map(([id, days, en, fr]): VoiceCommand => ({
      id: `tasks.due.${id}`, module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: [`[set|change|move] (the) [due date|deadline] of (the) task {title} [to|for] ${en}`, `(the) task {title} is due ${en}`],
        fr: [`[mets|mettre|fixe|fixer|change|changer] [l'échéance|la date limite] de (la) tâche {title} [à|a|pour] ${fr}`],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.due', s['title'], days),
    })),
    {
      id: 'tasks.due.days', module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: ['[set|change|move] (the) [due date|deadline] of (the) task {title} [to|for] (in) {n:number} [days|day]', '(the) task {title} is due in {n:number} [days|day]'],
        fr: ["[mets|mettre|fixe|fixer|change|changer] [l'échéance|la date limite] de (la) tâche {title} [à|a|pour] (dans) {n:number} [jours|jour]"],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.due', s['title'], s['n']),
    },
    {
      id: 'tasks.attach', module: 'tasks', writes: true, authority: 'TASKS_WRITE',
      phrases: {
        en: ['[attach|link|move] (the) task {title} to (the) ticket {ticket}'],
        fr: ['[attache|attacher|rattache|rattacher|lie|lier] (la) tâche {title} au ticket {ticket}'],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.attach', s['title'], s['ticket']),
    },
    {
      id: 'tasks.delete', module: 'tasks', writes: true, authority: 'TASKS_DELETE',
      phrases: { en: ['[delete|remove] (the) task {title}'], fr: ['[supprime|supprimer|supprimez|efface|effacer] (la) tâche {title}'] },
      run: (ctx, s) => onTasks(ctx, 'tasks.delete', s['title']),
    },

    // Views, tabs and filters.
    ...VIEWS.map(([value, en, fr]): VoiceCommand => ({
      id: `tasks.view.${value}`, module: 'tasks', phrases: { en, fr },
      run: ctx => onTasks(ctx, 'tasks.view', value),
    })),
    ...SCOPES.map(([value, en, fr]): VoiceCommand => ({
      id: `tasks.scope.${value}`, module: 'tasks',
      phrases: {
        en: [`[show|list|display] (me) (the|my|only the|only) [${en}] tasks (only)`],
        fr: [`[affiche|afficher|montre|montrer|liste|lister] (moi) (les|mes) tâches [${fr}] (seulement|uniquement)`],
      },
      run: ctx => onTasks(ctx, 'tasks.scope', value),
    })),
    {
      id: 'tasks.scope.all', module: 'tasks',
      phrases: { en: ['[show|list|display] (me) [all|all the|every] [tasks|task]'], fr: ['[affiche|afficher|montre|montrer|liste|lister] (moi) toutes les tâches'] },
      run: ctx => onTasks(ctx, 'tasks.scope', 'all'),
    },
    ...SORTS.map(([value, en, fr]): VoiceCommand => ({
      id: `tasks.sort.${value}`, module: 'tasks',
      phrases: { en: [`[sort|order] (the) tasks by [${en}]`], fr: [`[trie|trier|triez|classe|classer] (les) tâches par [${fr}]`] },
      run: ctx => onTasks(ctx, 'tasks.sort', value),
    })),
    {
      id: 'tasks.search', module: 'tasks',
      phrases: {
        en: ['[search|filter] (the) tasks for {query}', '[find|search for|look for] {query} [in|among] (the) tasks'],
        fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans|parmi] les tâches'],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.search', s['query']),
    },
    ...PRIORITIES.map(([value, en, , frPlural]): VoiceCommand => ({
      id: `tasks.filter.priority.${value}`, module: 'tasks',
      phrases: {
        en: [`[show|list|display|filter] (me) (the|my|only the|only) [${en}] (priority) tasks (only)`],
        fr: [`${FR_SHOW} (moi) (les|mes) tâches (de priorité|en priorité) [${frPlural}] (seulement|uniquement)`],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.priority', value),
    })),
    ...LINKS.map(([value, en, fr]): VoiceCommand => ({
      id: `tasks.filter.link.${value}`, module: 'tasks',
      phrases: {
        en: [`${EN_SHOW} (only) (the) tasks [linked to|on|for] (a|an) [${en}]`],
        fr: [`${FR_SHOW} (uniquement|seulement) (les) tâches [liées à|sur|pour] (un|une|des) [${fr}]`],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.link', value),
    })),
    {
      id: 'tasks.filter.link.NONE', module: 'tasks',
      phrases: {
        en: [`${EN_SHOW} (only) (the) [unlinked|standalone] tasks`, `${EN_SHOW} (only) (the) tasks [not linked|without a link|with no link]`],
        fr: [`${FR_SHOW} (uniquement|seulement) (les) tâches [non liées|sans lien|autonomes]`],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.link', 'NONE'),
    },
    {
      id: 'tasks.filter.mine', module: 'tasks',
      phrases: {
        en: [`${EN_SHOW} (the|only the) tasks assigned to me`, '[show|list] only my tasks', 'filter (the) tasks to mine'],
        fr: [`${FR_SHOW} (les) tâches [qui me sont assignées|assignées à moi|à moi]`],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.mine'),
    },
    {
      id: 'tasks.filter.unassigned', module: 'tasks',
      phrases: {
        en: [`${EN_SHOW} (the|only the) unassigned tasks`, `${EN_SHOW} (the) tasks [without|with no] [assignee|owner]`],
        fr: [`${FR_SHOW} (les) tâches [non assignées|sans responsable]`],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.unassigned'),
    },
    {
      id: 'tasks.filter.assignee', module: 'tasks',
      phrases: { en: [`${EN_SHOW} (the|only the) tasks [assigned to|of] {user}`], fr: [`${FR_SHOW} (les) tâches [assignées à|attribuées à|de] {user}`] },
      run: (ctx, s) => onTasks(ctx, 'tasks.filter.assignee', s['user']),
    },
    {
      id: 'tasks.filter.category', module: 'tasks',
      phrases: {
        en: [`${EN_SHOW} (the|only the) tasks [in|of|with] (the) category {name}`],
        fr: [`${FR_SHOW} (les) tâches de (la) catégorie {name}`],
      },
      run: (ctx, s) => onTasks(ctx, 'tasks.filter.category', s['name']),
    },
    {
      id: 'tasks.filter.clear', module: 'tasks',
      phrases: {
        en: ['[clear|reset|remove] (the|all) task [filters|filter]', '[clear|reset|remove] (the|all) [filters|filter] [on|of] (the) tasks'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres des tâches'],
      },
      run: ctx => onTasks(ctx, 'tasks.filter.clear'),
    },
    {
      id: 'tasks.expandAll', module: 'tasks',
      phrases: { en: ['expand all (the) [task groups|ticket groups]'], fr: ['[déplie|déplier|développe|développer] tous les groupes de tâches'] },
      run: ctx => onTasks(ctx, 'tasks.expandAll'),
    },
    {
      id: 'tasks.collapseAll', module: 'tasks',
      phrases: { en: ['collapse all (the) [task groups|ticket groups]'], fr: ['[replie|replier|réduis|réduire] tous les groupes de tâches'] },
      run: ctx => onTasks(ctx, 'tasks.collapseAll'),
    },
    {
      id: 'tasks.selectAll', module: 'tasks',
      phrases: { en: ['select all (the) (visible|filtered) tasks'], fr: ['[sélectionne|sélectionner|sélectionnez] toutes les tâches (visibles|filtrées)'] },
      run: ctx => onTasks(ctx, 'tasks.selectAll'),
    },
    {
      id: 'tasks.selection.clear', module: 'tasks',
      phrases: {
        en: ['[clear|cancel|drop] (the) task selection', '[deselect|unselect] all (the) tasks'],
        fr: ['[efface|effacer|annule|annuler] la sélection des tâches', '[désélectionne|désélectionner] toutes les tâches'],
      },
      run: ctx => onTasks(ctx, 'tasks.selection.clear'),
    },
    {
      id: 'tasks.export', module: 'tasks',
      phrases: { en: ['export (the) (selected) tasks (to csv|as csv)'], fr: ['[exporte|exporter|exportez] (les) tâches (sélectionnées) (en csv)'] },
      run: ctx => onTasks(ctx, 'tasks.export'),
    },
  ];
}
