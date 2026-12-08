import { VoiceCommand, VoiceContext } from '../voice-parser';

// ── Missions (/missions): the Missions tab, a mission's deliverables, and the Costs (débours) tab ──
const READ = 'PARTNERS_READ';
const WRITE = 'PARTNERS_WRITE';
/** Billing costs needs PARTNERS_WRITE and INVOICES_CREATE; the page checks both. */
const BILL = 'INVOICES_CREATE';
const EN_SHOW = '[show|list|display|filter] (me)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi)';
const EN_THIS = '[this|the open|the current] mission';
const FR_THIS = '[cette mission|la mission ouverte|la mission en cours]';
const EN_COST = '[mission cost|client cost|disbursement|rebillable cost]';
const EN_COSTS = '[mission costs|client costs|disbursements|rebillable costs]';
const FR_COST = '[débours|frais de mission|frais refacturable]';
const FR_COSTS = '[débours|frais de mission|frais refacturables]';
const EN_MONEY = '{amount:number} (dirhams|dh|mad)';
const EN_CLIENT = '(the) (client|customer) {name}';
const FR_CLIENT = '(client|le client) {name}';

const MISSION_STATUSES: [value: string, en: string, fr: string, frPlural: string][] = [
  ['PLANNED', 'planned|scheduled', 'planifiée|prévue', 'planifiées|prévues'],
  ['IN_PROGRESS', 'in progress|ongoing|started', 'en cours|démarrée', 'en cours|démarrées'],
  ['DONE', 'done|completed|finished', 'terminée|finie|achevée', 'terminées|finies|achevées'],
  ['CANCELLED', 'cancelled|canceled', 'annulée', 'annulées'],
];
const DELIVERABLE_STATUSES: [value: string, en: string, fr: string][] = [
  ['TODO', 'to do|not started', 'à faire|non commencé'],
  ['IN_PROGRESS', 'in progress|started', 'en cours|commencé'],
  ['DELIVERED', 'delivered|done', 'livré|terminé'],
];

const toMissions = async (ctx: VoiceContext): Promise<void> => { await ctx.go('/missions'); await ctx.call('missions.tab', 'missions'); };
const toCosts = async (ctx: VoiceContext): Promise<void> => { await ctx.go('/missions', { tab: 'costs' }); await ctx.call('missions.tab', 'costs'); };

function missionCommands(): VoiceCommand[] {
  /** The same action on a mission that is named, and on the one that is open. */
  const onMission = (id: string, extra: Partial<VoiceCommand>, en: string, fr: string): VoiceCommand[] => [
    {
      id: `missions.${id}`, module: 'missions', authority: WRITE, ...extra,
      phrases: { en: [`[${en}] (the) mission {name}`], fr: [`[${fr}] (la) mission {name}`] },
      run: async (ctx, s) => { await toMissions(ctx); await ctx.call(`missions.${id}`, s['name']); },
    },
    {
      id: `missions.${id}.current`, module: 'missions', authority: WRITE, ...extra,
      phrases: { en: [`[${en}] ${EN_THIS}`], fr: [`[${fr}] ${FR_THIS}`] },
      run: ctx => ctx.call(`missions.${id}`),
    },
  ];
  return [
    {
      id: 'missions.tab.missions', module: 'missions', authority: READ,
      phrases: {
        en: ['[open|show|go to|display|switch to|back to] (me) (the) [mission list|list of missions|missions tab]'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur|reviens à|revenir à] (moi) (la|l') [liste des missions|onglet missions|onglet des missions]"],
      },
      run: toMissions,
    },
    {
      id: 'missions.tab.costs', module: 'missions', authority: READ,
      phrases: {
        en: [`[open|show|go to|display|switch to] (me) (the) ${EN_COSTS} (tab|list|page)`],
        fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur] (moi) (l'onglet) (les|des) ${FR_COSTS}`],
      },
      run: toCosts,
    },

    // Missions. Creating and editing open the form; the user completes it and saves.
    {
      id: 'missions.new', module: 'missions', authority: WRITE,
      phrases: {
        en: ['[create|add|new] (a|a new|new) (client) mission'],
        fr: ['[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) mission (client)'],
      },
      run: async ctx => { await toMissions(ctx); await ctx.call('missions.new'); },
    },
    {
      id: 'missions.newNamed', module: 'missions', authority: WRITE,
      phrases: {
        en: ['[create|add|new] (a|a new|new) mission {name}'],
        fr: ['[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) mission {name}'],
      },
      run: async (ctx, s) => { await toMissions(ctx); await ctx.call('missions.new', s['name']); },
    },
    {
      id: 'missions.open', module: 'missions', authority: READ,
      phrases: {
        en: ['[open|show|view|display] (me) (the) mission {name}'],
        fr: ['[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (moi) (la) mission {name}'],
      },
      run: async (ctx, s) => { await toMissions(ctx); await ctx.call('missions.open', s['name']); },
    },
    {
      id: 'missions.close', module: 'missions', authority: READ,
      phrases: {
        en: ['close (the) mission (panel|drawer|details)'],
        fr: ['[ferme|fermer|fermez] (la|le) (fiche de la|panneau de la) mission'],
      },
      run: ctx => ctx.call('missions.close'),
    },
    ...onMission('edit', {}, 'edit|modify|change', 'modifie|modifier|modifiez|édite|éditer'),
    ...onMission('delete', { writes: true }, 'delete|remove', 'supprime|supprimer|supprimez|efface|effacer'),
    ...MISSION_STATUSES.flatMap(([value, en, fr]): VoiceCommand[] => [
      {
        id: `missions.status.${value}`, module: 'missions', writes: true, authority: WRITE,
        phrases: {
          en: [`[mark|set|move] (the) mission {name} [as|to] [${en}]`],
          fr: [`[marque|marquer|marquez|passe|passer|passez|mets|mettre] (la) mission {name} [comme|en statut|au statut|à l'état] [${fr}]`],
        },
        run: async (ctx, s) => { await toMissions(ctx); await ctx.call('missions.status', s['name'], value); },
      },
      {
        id: `missions.status.${value}.current`, module: 'missions', writes: true, authority: WRITE,
        phrases: {
          en: [`[mark|set|move] ${EN_THIS} [as|to] [${en}]`],
          fr: [`[marque|marquer|marquez|passe|passer|passez|mets|mettre] ${FR_THIS} [comme|en statut|au statut|à l'état] [${fr}]`],
        },
        run: ctx => ctx.call('missions.status', undefined, value),
      },
    ]),

    // Filters of the Missions tab.
    ...MISSION_STATUSES.map(([value, en, , fr]): VoiceCommand => ({
      id: `missions.filter.status.${value}`, module: 'missions', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (the|all|all the) [${en}] missions (only)`],
        fr: [`${FR_SHOW} (les|toutes les) missions [${fr}] (seulement|uniquement)`],
      },
      run: async ctx => { await toMissions(ctx); await ctx.call('missions.filter.status', value); },
    })),
    {
      id: 'missions.filter.client', module: 'missions', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (the|all the) missions [of|for] ${EN_CLIENT}`],
        fr: [`${FR_SHOW} (les) missions [de|du|pour] ${FR_CLIENT}`],
      },
      run: async (ctx, s) => { await toMissions(ctx); await ctx.call('missions.filter.client', s['name']); },
    },
    {
      id: 'missions.filter.clear', module: 'missions', authority: READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all) mission [filters|filter]', '[show|list|display] (me) all (the) missions'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres des missions', '[affiche|afficher|montre|montrer|liste|lister] (moi) toutes les missions'],
      },
      run: async ctx => { await toMissions(ctx); await ctx.call('missions.filter.clear'); },
    },
  ];
}

/** Deliverables of the mission that is open: said after "open the mission X". */
function deliverableCommands(): VoiceCommand[] {
  return [
    {
      id: 'missions.deliverable.add', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: ['[add|create|new] (a|the|a new|new) deliverable {title}'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|nouveau] (un|le|un nouveau) livrable {title}'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.add', s['title']),
    },
    ...DELIVERABLE_STATUSES.map(([value, en, fr]): VoiceCommand => ({
      id: `missions.deliverable.status.${value}`, module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: [`[mark|set] (the) deliverable {title} [as|to] [${en}]`],
        fr: [`[marque|marquer|marquez|passe|passer|mets|mettre] (le) livrable {title} [comme|en statut|au statut|à l'état] [${fr}]`],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.status', s['title'], value),
    })),
    {
      id: 'missions.deliverable.edit', module: 'missions', authority: WRITE,
      phrases: {
        en: ['[edit|modify|rename|change] (the) deliverable {title}'],
        fr: ['[modifie|modifier|modifiez|renomme|renommer|édite|éditer] (le) livrable {title}'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.edit', s['title']),
    },
    {
      id: 'missions.deliverable.delete', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: ['[delete|remove] (the) deliverable {title}'],
        fr: ['[supprime|supprimer|supprimez|efface|effacer] (le) livrable {title}'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.delete', s['title']),
    },
    {
      id: 'missions.deliverable.show', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: ['[share|show|make visible] (the) deliverable {title} [with the client|to the client]'],
        fr: ['[partage|partager|partagez|rends visible|rendre visible] (le) livrable {title} [avec le client|au client]'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.visible', s['title'], true),
    },
    {
      id: 'missions.deliverable.hide', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: ['hide (the) deliverable {title} from the client'],
        fr: ['[masque|masquer|masquez|cache|cacher|cachez] (le) livrable {title} [au client|du client]'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.visible', s['title'], false),
    },
    {
      id: 'missions.deliverable.removeFile', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: ['[remove|detach|delete] (the) file [of|from] (the) deliverable {title}'],
        fr: ['[retire|retirer|retirez|supprime|supprimer|détache|détacher] le fichier du livrable {title}'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.removeFile', s['title']),
    },
    {
      id: 'missions.deliverable.download', module: 'missions', authority: READ,
      phrases: {
        en: ['download (the) file of (the) deliverable {title}', 'download (the) deliverable {title}'],
        fr: ['[télécharge|télécharger|téléchargez] (le fichier du|le) livrable {title}'],
      },
      run: (ctx, s) => ctx.call('missions.deliverable.download', s['title']),
    },
  ];
}

function costCommands(): VoiceCommand[] {
  return [
    // The Costs tab filtered to a mission: by name, or from the mission that is open.
    {
      id: 'missions.costs.of', module: 'missions', authority: READ,
      phrases: {
        en: ['[manage|show|open|list|display] (me) (the) [costs|disbursements] [of|for] (the) mission {name}'],
        fr: ['[gère|gérer|gérez|affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (les) [frais|débours|coûts] [de|pour] (la) mission {name}'],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.cost.filter.mission', s['name']); },
    },
    {
      id: 'missions.costs.current', module: 'missions', authority: READ,
      phrases: {
        en: [`[manage|show|open|list|display] (me) (the) [costs|disbursements] [of|for] ${EN_THIS}`],
        fr: ['[gère|gérer|gérez|affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) (les) [frais|débours|coûts] [de cette mission|de la mission ouverte|de la mission en cours]'],
      },
      run: ctx => ctx.call('missions.costs'),
    },

    // Costs. Adding and editing open the form; the user completes it and saves.
    {
      id: 'missions.cost.new', module: 'missions', authority: WRITE,
      phrases: {
        en: [`[add|record|new|create] (a|a new|new) ${EN_COST}`],
        fr: [`[ajoute|ajouter|ajoutez|enregistre|enregistrer|nouveau|crée|créer] (un|un nouveau|des) ${FR_COST}`],
      },
      run: async ctx => { await toCosts(ctx); await ctx.call('missions.cost.new'); },
    },
    {
      id: 'missions.cost.newFor', module: 'missions', authority: WRITE,
      phrases: {
        en: [`[add|record|new|create] (a|a new|new) ${EN_COST} of ${EN_MONEY} for ${EN_CLIENT}`],
        fr: [`[ajoute|ajouter|ajoutez|enregistre|enregistrer|nouveau|crée|créer] (un|un nouveau|des) ${FR_COST} de ${EN_MONEY} pour ${FR_CLIENT}`],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.cost.new', undefined, s['amount'], s['name']); },
    },
    {
      id: 'missions.cost.edit', module: 'missions', authority: WRITE,
      phrases: {
        en: [`[edit|modify|change] (the) ${EN_COST} {name}`],
        fr: [`[modifie|modifier|modifiez|édite|éditer] (le|les) ${FR_COST} {name}`],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.cost.edit', s['name']); },
    },
    {
      id: 'missions.cost.delete', module: 'missions', writes: true, authority: WRITE,
      phrases: {
        en: [`[delete|remove] (the) ${EN_COST} {name}`],
        fr: [`[supprime|supprimer|supprimez|efface|effacer] (le|les) ${FR_COST} {name}`],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.cost.delete', s['name']); },
    },
    {
      id: 'missions.cost.form.close', module: 'missions', authority: READ,
      phrases: {
        en: ['[close|cancel] (the) [mission cost form|client cost form|disbursement form]'],
        fr: ['[ferme|fermer|fermez|annule|annuler] (le) [formulaire de débours|formulaire du débours|formulaire de frais de mission]'],
      },
      run: ctx => ctx.call('missions.cost.form.close'),
    },

    // Filters of the Costs tab.
    {
      id: 'missions.cost.filter.client', module: 'missions', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (the|all the) ${EN_COSTS} [of|for] ${EN_CLIENT}`],
        fr: [`${FR_SHOW} (les) ${FR_COSTS} [de|du|pour] ${FR_CLIENT}`],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.cost.filter.client', s['name']); },
    },
    {
      id: 'missions.cost.unbilled', module: 'missions', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (the|only|only the) [unbilled costs|unbilled mission costs|unbilled disbursements|costs to bill|disbursements to bill] (only)`],
        fr: [`${FR_SHOW} (les|seulement les|uniquement les) [débours non facturés|frais non facturés|débours à facturer|frais à facturer] (seulement|uniquement)`],
      },
      run: async ctx => { await toCosts(ctx); await ctx.call('missions.cost.unbilled', true); },
    },
    {
      id: 'missions.cost.unbilled.off', module: 'missions', authority: READ,
      phrases: {
        en: ['[stop|remove|clear] (the) [unbilled only filter|unbilled filter|unbilled costs filter]'],
        fr: ['[enlève|enlever|retire|retirer] le filtre [non facturés|non facturé|des débours non facturés]'],
      },
      run: async ctx => { await toCosts(ctx); await ctx.call('missions.cost.unbilled', false); },
    },
    {
      id: 'missions.cost.filter.clear', module: 'missions', authority: READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all) [mission cost|client cost|disbursement|cost] [filters|filter]', `[show|list|display] (me) all (the) ${EN_COSTS}`],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres [des débours|des frais de mission|des frais]', '[affiche|afficher|montre|montrer|liste|lister] (moi) tous les [débours|frais de mission]'],
      },
      run: async ctx => { await toCosts(ctx); await ctx.call('missions.cost.filter.clear'); },
    },

    // Bill to client: the dialog opens with every unbilled cost ticked; "create the cost invoice" confirms it.
    {
      id: 'missions.bill.open', module: 'missions', authority: BILL,
      phrases: {
        en: ['[bill|invoice|rebill] (the) (mission|client|unbilled|rebillable) [costs|disbursements]'],
        fr: ['[facture|facturer|facturez|refacture|refacturer|refacturez] (les) [débours|frais de mission|frais refacturables]'],
      },
      run: async ctx => { await toCosts(ctx); await ctx.call('missions.bill.open'); },
    },
    {
      id: 'missions.bill.openFor', module: 'missions', authority: BILL,
      phrases: {
        en: [`[bill|invoice|rebill] (the) (mission|client|unbilled|rebillable) [costs|disbursements] [to|of|for] ${EN_CLIENT}`],
        fr: [`[facture|facturer|facturez|refacture|refacturer|refacturez] (les) [débours|frais de mission|frais refacturables] [à|au|de|du|pour] ${FR_CLIENT}`],
      },
      run: async (ctx, s) => { await toCosts(ctx); await ctx.call('missions.bill.open', s['name']); },
    },
    {
      id: 'missions.bill.confirm', module: 'missions', writes: true, authority: BILL,
      phrases: {
        en: ['[create|confirm] (the) [cost invoice|costs invoice|disbursement invoice|invoice for the costs|invoice for the disbursements]'],
        fr: ['[crée|créer|créez|confirme|confirmer|confirmez] (la) [facture des débours|facture de débours|facture des frais de mission]'],
      },
      run: ctx => ctx.call('missions.bill.confirm'),
    },
    {
      id: 'missions.bill.close', module: 'missions', authority: BILL,
      phrases: {
        en: ['[close|cancel] (the) [cost billing|billing of the costs|billing of costs|bill to client dialog]'],
        fr: ['[ferme|fermer|fermez|annule|annuler] (la) [facturation des débours|facturation des frais de mission]'],
      },
      run: ctx => ctx.call('missions.bill.close'),
    },
  ];
}

/** Missions (/missions): missions and their deliverables, and the costs paid on a client's behalf. */
export function missionsCommands(): VoiceCommand[] {
  return [...missionCommands(), ...deliverableCommands(), ...costCommands()];
}
