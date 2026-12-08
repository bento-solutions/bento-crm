import { VoiceCommand } from '../voice-parser';

const ORG = '/settings/organization';
const USERS = '/settings/users';
const TEAMS = '/settings/teams';
const PROFILE = '/profile';

const EN_OPEN = '[open|show|go to|display|switch to] (me)';
const FR_OPEN = '[ouvre|ouvrir|ouvrez|affiche|afficher|affichez|montre|montrer|montrez] (moi)';
const EN_SHOW = '[show|list|display|filter] (me)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi)';
const FR_SET = '[mets|mettre|mettez|définis|définir|change|changer|changez|modifie|modifier]';
const FR_EDIT = '[modifie|modifier|modifiez|édite|éditer]';

/** The system roles (RoleId), as they are said. */
const ROLES: [id: string, en: string, fr: string, enPlural: string, frPlural: string][] = [
  ['admin', 'admin|administrator', 'administrateur|admin', 'admins|administrators', 'administrateurs|admins'],
  ['manager', 'manager', 'manager|responsable|gestionnaire', 'managers', 'managers|responsables|gestionnaires'],
  ['salesperson', 'salesperson|sales person|sales rep|sales', 'commercial|vendeur', 'salespeople|sales people|sales reps|sales users', 'commerciaux|vendeurs'],
  ['support', 'support agent|support', 'agent de support|support', 'support agents|support users', 'agents de support|utilisateurs support'],
  ['viewer', 'viewer|read only', 'lecteur|observateur|lecture seule', 'viewers|read only users', 'lecteurs|observateurs'],
];

// ── Organization (/settings/organization) ──
const ORG_ADMIN = 'ADMIN_ACCESS';
const EN_ORG = '[organization|organisation|company|workspace]';
const FR_ORG = "[l'organisation|la société|l'entreprise]";
const FR_OF_ORG = "[de l'organisation|de la société|de l'entreprise]";

const ORG_TABS: [tab: string, en: string, fr: string, authority?: string][] = [
  ['profile', 'organization profile|organisation profile|company profile|workspace profile',
    "le profil de l'organisation|le profil de la société|le profil de l'entreprise"],
  ['metrics', 'organization metrics|organisation metrics|company metrics|workspace metrics',
    "les indicateurs de l'organisation|les indicateurs de la société|les métriques de l'organisation"],
  ['danger', 'organization danger zone|organisation danger zone|company danger zone|workspace danger zone',
    "la zone de danger de l'organisation|la zone de danger de la société|la zone dangereuse de l'organisation", ORG_ADMIN],
];
/** Industry values the organization form offers (stored in English). */
const INDUSTRIES: [value: string, en: string, fr: string][] = [
  ['Technology', 'technology|tech', 'technologie|la technologie'],
  ['Finance', 'finance', 'finance|la finance'],
  ['Consulting', 'consulting', 'conseil|le conseil|consulting'],
  ['Logistics', 'logistics', 'logistique|la logistique'],
  ['Retail', 'retail', 'commerce de détail|le commerce de détail|distribution'],
  ['Education', 'education', "éducation|l'éducation|enseignement"],
];

function orgCommands(): VoiceCommand[] {
  return [
    ...ORG_TABS.map(([tab, en, fr, authority]): VoiceCommand => ({
      id: `org.tab.${tab}`, module: 'org', authority,
      phrases: { en: [`${EN_OPEN} (the) [${en}] (tab|section)`], fr: [`${FR_OPEN} (l'onglet|la section) [${fr}]`] },
      run: async ctx => { await ctx.go(ORG); await ctx.call('org.tab', tab); },
    })),
    {
      id: 'org.edit', module: 'org', authority: ORG_ADMIN,
      phrases: {
        en: [`[edit|modify] (the) ${EN_ORG} [profile|details|settings]`],
        fr: [`${FR_EDIT} [le profil|les détails|les paramètres] ${FR_OF_ORG}`],
      },
      run: async ctx => { await ctx.go(ORG); await ctx.call('org.edit'); },
    },
    {
      id: 'org.rename', module: 'org', writes: true, authority: ORG_ADMIN,
      phrases: {
        en: [`rename (the) ${EN_ORG} [to|as|into] {to}`, `[change|set] (the) ${EN_ORG} name to {to}`],
        fr: [`[renomme|renommer|renommez] ${FR_ORG} en {to}`, `${FR_SET} le nom ${FR_OF_ORG} [en|à] {to}`],
      },
      run: async (ctx, s) => { await ctx.go(ORG); await ctx.call('org.rename', s['to']); },
    },
    ...INDUSTRIES.map(([value, en, fr]): VoiceCommand => ({
      id: `org.industry.${value}`, module: 'org', writes: true, authority: ORG_ADMIN,
      phrases: {
        en: [`[set|change] (the) (organization|organisation|company|workspace) [industry|sector] to [${en}]`],
        fr: [`${FR_SET} le secteur (d'activité) (de l'organisation|de la société|de l'entreprise) [à|sur|en] [${fr}]`],
      },
      run: async ctx => { await ctx.go(ORG); await ctx.call('org.industry', value); },
    })),
    {
      id: 'org.timezone', module: 'org', writes: true, authority: ORG_ADMIN,
      phrases: {
        en: ['[set|change] (the) (organization|organisation|company|workspace) [timezone|time zone] to {zone}'],
        fr: [`${FR_SET} le fuseau horaire (de l'organisation|de la société|de l'entreprise) [à|sur|en] {zone}`],
      },
      run: async (ctx, s) => { await ctx.go(ORG); await ctx.call('org.timezone', s['zone']); },
    },
    {
      id: 'org.fiscal', module: 'org', writes: true, authority: ORG_ADMIN,
      phrases: {
        en: ['[set|change] (the) fiscal year start (month) [to|in|on] {month}', 'start (the) fiscal year in {month}'],
        fr: [`${FR_SET} le début [de l'exercice|de l'exercice fiscal|de l'année fiscale] [à|sur|en] {month}`,
          "[commence|commencer|commencez] [l'exercice|l'exercice fiscal|l'année fiscale] en {month}"],
      },
      run: async (ctx, s) => { await ctx.go(ORG); await ctx.call('org.fiscal', s['month']); },
    },
    {
      id: 'org.save', module: 'org', writes: true, authority: ORG_ADMIN,
      phrases: {
        en: [`save (the) ${EN_ORG} (profile|details|settings|changes)`],
        fr: [`[enregistre|enregistrer|enregistrez|sauvegarde|sauvegarder] (le profil de|les modifications de|les paramètres de) ${FR_ORG}`],
      },
      run: ctx => ctx.call('org.save'),
    },
    {
      id: 'org.cancel', module: 'org', authority: ORG_ADMIN,
      phrases: {
        en: [`[cancel|discard] (the) ${EN_ORG} [edit|editing|changes]`],
        fr: [`[annule|annuler|annulez] [la modification|les modifications] ${FR_OF_ORG}`],
      },
      run: ctx => ctx.call('org.cancel'),
    },
    {
      // Opens the page's confirmation; the logo goes when the user confirms there.
      id: 'org.logo.remove', module: 'org', authority: ORG_ADMIN,
      phrases: {
        en: [`[remove|delete] (the) ${EN_ORG} logo`],
        fr: [`[supprime|supprimer|supprimez|retire|retirer|enlève|enlever] le logo ${FR_OF_ORG}`],
      },
      run: async ctx => { await ctx.go(ORG); await ctx.call('org.logo.remove'); },
    },
  ];
}

// ── Users (/settings/users) ──
const USERS_READ = 'USERS_READ';
const USERS_WRITE = 'USERS_WRITE';
const EN_INVITEE = '[user|teammate|team member|colleague]';
const FR_INVITEE = '[utilisateur|collègue|membre]';
const EN_INVITATION = '[invitation|invite]';
const EN_INV_FOR = '[to|for|of]';
const FR_INV_FOR = "[de|d'|à|pour]";
// "Inactive accounts" alone is the chart of accounts' (ledger.accounts.inactive.*).
const EN_INACTIVE = '[inactive users|inactive user accounts|deactivated users|deactivated user accounts]';
const FR_INACTIVE = '[utilisateurs inactifs|utilisateurs désactivés|comptes utilisateurs inactifs|comptes utilisateurs désactivés]';
const EN_RESOLVED = '[accepted and revoked invitations|resolved invitations|past invitations]';
const FR_RESOLVED = '[invitations acceptées et révoquées|invitations traitées|anciennes invitations]';

function usersCommands(): VoiceCommand[] {
  const onInvitation = (id: string, extra: Partial<VoiceCommand>, en: string, fr: string): VoiceCommand => ({
    id: `users.invitation.${id}`, module: 'users', authority: USERS_WRITE, ...extra,
    phrases: { en: [`${en} ${EN_INV_FOR} {name}`], fr: [`${fr} ${FR_INV_FOR} {name}`] },
    run: async (ctx, s) => { await ctx.go(USERS); await ctx.call(`users.invitation.${id}`, s['name']); },
  });
  return [
    // Invitation form: it opens; the address is typed, then "send the invitation".
    // The bare "invite a user" belongs to the shell (shell.invite, its own dialog) and is not repeated here.
    {
      id: 'users.invite.form', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: ['[open|show] (the) [invitation|invite] form', '[invite|add] (a|a new|new) [user|teammate|team member|colleague] [by email|from the users page|from the user list]'],
        fr: ["[ouvre|ouvrir|affiche|afficher] le formulaire d'invitation", '[invite|inviter|invitez] (un|un nouvel|un nouveau) [utilisateur|collègue|membre] par [email|e mail|mail|courriel]'],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.invite.form'); },
    },
    {
      id: 'users.invite.named', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: [`[invite|add] (a|a new|new) ${EN_INVITEE} {name}`],
        fr: [`[invite|inviter|invitez|ajoute|ajouter|ajoutez] (un|un nouvel|un nouveau) ${FR_INVITEE} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.invite.form', s['name']); },
    },
    ...ROLES.map(([role, en, fr]): VoiceCommand => ({
      id: `users.form.role.${role}`, module: 'users', authority: USERS_WRITE,
      phrases: {
        en: [`[set|change] (the) (invitation|form|new user) role to [${en}]`],
        fr: [`${FR_SET} le rôle (de l'invitation|du formulaire) [à|en|sur] [${fr}]`],
      },
      run: ctx => ctx.call('users.form.role', role),
    })),
    {
      id: 'users.form.team', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: ['[set|change] (the) (invitation|form|new user) team to {name}', 'assign (the) [invitation|invitee|new user] to (the) team {name}'],
        fr: [`${FR_SET} l'équipe (de l'invitation|du formulaire) [à|en|sur] {name}`, "[affecte|affecter|affectez] [l'invitation|l'invité] à l'équipe {name}"],
      },
      run: (ctx, s) => ctx.call('users.form.team', s['name']),
    },
    {
      id: 'users.form.save', module: 'users', writes: true, authority: USERS_WRITE,
      phrases: {
        en: ['send (the) invitation', 'save (the) [user|invitation]'],
        fr: ["[envoie|envoyer|envoyez] l'invitation", "[enregistre|enregistrer|enregistrez] [l'utilisateur|l'invitation]"],
      },
      run: ctx => ctx.call('users.form.save'),
    },
    {
      id: 'users.form.cancel', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: ['[cancel|close|discard] (the) [invitation form|user form]'],
        fr: ["[annule|annuler|annulez|ferme|fermer] le formulaire [d'invitation|utilisateur|de l'utilisateur]"],
      },
      run: ctx => ctx.call('users.form.cancel'),
    },

    // One user.
    {
      id: 'users.open', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`[open|show|view|display] (me) (the) [profile of|user profile of|profile for] (the) (user) {name}`, '[open|show|view|display] (me) (the) user {name}'],
        fr: [`${FR_OPEN} [le profil de|le profil d'|la fiche de|la fiche d'] (l'utilisateur) {name}`, `${FR_OPEN} l'utilisateur {name}`],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.open', s['name']); },
    },
    {
      id: 'users.edit', module: 'users', authority: USERS_WRITE,
      phrases: { en: ['[edit|modify] (the) user {name}'], fr: [`${FR_EDIT} l'utilisateur {name}`] },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.edit', s['name']); },
    },
    ...ROLES.map(([role, en, fr]): VoiceCommand => ({
      id: `users.role.${role}`, module: 'users', writes: true, authority: USERS_WRITE,
      phrases: {
        en: [`[change|set|switch] (the) role of (the) (user) {name} to [${en}]`, `make (the) (user) {name} [a|an] [${en}]`],
        fr: [`[change|changer|changez|mets|mettre|passe|passer] le rôle [de|d'] (l'utilisateur) {name} [en|à] [${fr}]`, `[nomme|nommer|nommez] (l'utilisateur) {name} [${fr}]`],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.role', s['name'], role); },
    })),
    {
      // Opens the row's own confirmation ("this cannot be undone"); "confirm the deactivation" then does it.
      id: 'users.deactivate', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: ['[deactivate|disable|suspend] (the) [user|account of|user account of|account of the user] {name}'],
        fr: ["[désactive|désactiver|désactivez|suspends|suspendre] [l'utilisateur|le compte de|le compte d'|le compte de l'utilisateur] {name}"],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.deactivate', s['name']); },
    },
    {
      // Also answers the confirmation of a user profile's danger zone.
      id: 'users.deactivate.confirm', module: 'users', writes: true, authority: USERS_WRITE,
      phrases: {
        en: ['confirm (the) (user|account) deactivation'],
        fr: ["[confirme|confirmer|confirmez] la désactivation (de l'utilisateur|du compte)"],
      },
      run: ctx => ctx.call('users.deactivate.confirm'),
    },
    {
      id: 'users.deactivate.cancel', module: 'users', authority: USERS_WRITE,
      phrases: {
        en: ['cancel (the) (user|account) deactivation'],
        fr: ["[annule|annuler|annulez] la désactivation (de l'utilisateur|du compte)"],
      },
      run: ctx => ctx.call('users.deactivate.cancel'),
    },

    // The list: search and filters.
    {
      id: 'users.search', module: 'users', authority: USERS_READ,
      phrases: {
        en: ['[search|find|look for] (for) {query} [in|among] (the) users', '[search|filter] (the) users for {query}', '[find|search for|look for] (the) user {query}'],
        fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans les utilisateurs|parmi les utilisateurs]',
          "[cherche|chercher|recherche|rechercher|trouve|trouver] l'utilisateur {query}"],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.search', s['query']); },
    },
    ...ROLES.map(([role, , , en, fr]): VoiceCommand => ({
      id: `users.filter.role.${role}`, module: 'users', authority: USERS_READ,
      phrases: {
        en: [`${EN_SHOW} (the|only|only the|all the) [${en}] (only)`],
        fr: [`${FR_SHOW} (les|seulement les|uniquement les|tous les) [${fr}] (seulement|uniquement)`],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.filter.role', role); },
    })),
    {
      id: 'users.filter.team', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`${EN_SHOW} (the) users [of|in|from] (the) team {name}`],
        fr: [`${FR_SHOW} (les) utilisateurs [de l'équipe|dans l'équipe] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(USERS); await ctx.call('users.filter.team', s['name']); },
    },
    {
      id: 'users.filter.unassigned', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`${EN_SHOW} (the) [unassigned users|users without a team|users with no team]`],
        fr: [`${FR_SHOW} (les) [utilisateurs sans équipe|utilisateurs non affectés]`],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.filter.team', 'unassigned'); },
    },
    {
      id: 'users.inactive.show', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`[show|include|display] (me) (the) ${EN_INACTIVE}`],
        fr: [`[affiche|afficher|montre|montrer|inclus|inclure] (moi) (les) ${FR_INACTIVE}`],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.inactive', true); },
    },
    {
      id: 'users.inactive.hide', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`hide (the) ${EN_INACTIVE}`, '[show|list|display] (me) (only) (the) active users (only)'],
        fr: [`[masque|masquer|cache|cacher] (les) ${FR_INACTIVE}`, '[affiche|afficher|montre|montrer] (moi) (seulement|uniquement) les utilisateurs actifs'],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.inactive', false); },
    },
    {
      id: 'users.filter.clear', module: 'users', authority: USERS_READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all) user [filters|filter]', '[show|list|display] (me) all (the) users'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres des utilisateurs', '[affiche|afficher|montre|montrer|liste|lister] (moi) tous les utilisateurs'],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.filter.clear'); },
    },

    // Invitations.
    onInvitation('edit', {}, `[edit|modify|change] (the) ${EN_INVITATION}`, `${FR_EDIT} l'invitation`),
    onInvitation('resend', { writes: true }, `[resend|re send|send again] (the) ${EN_INVITATION}`, "[renvoie|renvoyer|renvoyez|relance|relancer] l'invitation"),
    onInvitation('revoke', { writes: true }, `[revoke|cancel|withdraw] (the) ${EN_INVITATION}`, "[révoque|révoquer|révoquez|annule|annuler|retire|retirer] l'invitation"),
    onInvitation('copy', {}, 'copy (the) [invitation link|invite link]', "[copie|copier|copiez] le lien d'invitation"),
    {
      id: 'users.invitations.resolved.show', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`[show|include|display] (me) (the) ${EN_RESOLVED}`, '[show|display] (me) all (the) invitations'],
        fr: [`[affiche|afficher|montre|montrer|inclus|inclure] (moi) (les) ${FR_RESOLVED}`, '[affiche|afficher|montre|montrer] (moi) toutes les invitations'],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.invitations.resolved', true); },
    },
    {
      id: 'users.invitations.resolved.hide', module: 'users', authority: USERS_READ,
      phrases: {
        en: [`hide (the) ${EN_RESOLVED}`, '[show|display] (me) (only) (the) pending invitations (only)'],
        fr: [`[masque|masquer|cache|cacher] (les) ${FR_RESOLVED}`, '[affiche|afficher|montre|montrer] (moi) (seulement|uniquement) les invitations en attente'],
      },
      run: async ctx => { await ctx.go(USERS); await ctx.call('users.invitations.resolved', false); },
    },
  ];
}

// ── Teams (/settings/teams) ──
const TEAMS_CREATE = 'TEAMS_CREATE';
const TEAMS_WRITE = 'TEAMS_WRITE';
const TEAMS_DELETE = 'TEAMS_DELETE';
const EN_NEW_TEAM = '[create|add|new] (a|a new|new) team';
const FR_NEW_TEAM = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) équipe';

function teamsCommands(): VoiceCommand[] {
  return [
    {
      id: 'teams.form', module: 'teams', authority: TEAMS_CREATE,
      phrases: { en: [EN_NEW_TEAM], fr: [FR_NEW_TEAM] },
      run: async ctx => { await ctx.go(TEAMS); await ctx.call('teams.form'); },
    },
    {
      // The lead is required: the form opens with the name, the user picks the lead and saves.
      id: 'teams.form.named', module: 'teams', authority: TEAMS_CREATE,
      phrases: { en: [`${EN_NEW_TEAM} {name}`], fr: [`${FR_NEW_TEAM} {name}`] },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.form', s['name']); },
    },
    {
      id: 'teams.create', module: 'teams', writes: true, authority: TEAMS_CREATE,
      phrases: {
        en: [`${EN_NEW_TEAM} {name} [led by|with lead|with team lead|managed by|with the lead] {lead}`],
        fr: [`${FR_NEW_TEAM} {name} [dirigée par|menée par|avec comme responsable|avec pour responsable] {lead}`],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.create', s['name'], s['lead']); },
    },
    {
      id: 'teams.form.save', module: 'teams', writes: true, authority: TEAMS_CREATE,
      phrases: {
        en: ['[save|create] the (new) team'],
        fr: ["[enregistre|enregistrer|enregistrez|crée|créer|créez] l'équipe"],
      },
      run: ctx => ctx.call('teams.form.save'),
    },
    {
      id: 'teams.form.cancel', module: 'teams', authority: TEAMS_CREATE,
      phrases: {
        en: ['[cancel|close|discard] (the) (new) team [form|creation]'],
        fr: ["[annule|annuler|annulez|ferme|fermer] [le formulaire d'équipe|la création de l'équipe|la création d'équipe]"],
      },
      run: ctx => ctx.call('teams.form.cancel'),
    },
    {
      id: 'teams.members.show', module: 'teams',
      phrases: {
        en: ['[show|view|open|list|display] (me) (the) members of (the) (team) {name}'],
        fr: ["[affiche|afficher|montre|montrer|ouvre|ouvrir|liste|lister] (moi) les membres de l'équipe {name}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.members', s['name'], true); },
    },
    {
      id: 'teams.members.hide', module: 'teams',
      phrases: {
        en: ['[hide|close|collapse] (the) members of (the) (team) {name}'],
        fr: ["[masque|masquer|cache|cacher|ferme|fermer|replie|replier] les membres de l'équipe {name}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.members', s['name'], false); },
    },
    {
      id: 'teams.member.add', module: 'teams', writes: true, authority: TEAMS_WRITE,
      phrases: {
        en: ['[add|assign] {user} to (the) team {name}'],
        fr: ["[ajoute|ajouter|ajoutez|affecte|affecter|affectez] {user} [à l'équipe|dans l'équipe] {name}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.member.add', s['user'], s['name']); },
    },
    {
      id: 'teams.member.remove', module: 'teams', writes: true, authority: TEAMS_WRITE,
      phrases: {
        en: ['[remove|take] {user} [from|out of] (the) team {name}'],
        fr: ["[retire|retirer|retirez|enlève|enlever|enlevez] {user} de l'équipe {name}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.member.remove', s['user'], s['name']); },
    },
    {
      id: 'teams.lead', module: 'teams', writes: true, authority: TEAMS_WRITE,
      phrases: {
        en: ['make {user} (the) [lead|leader|team lead|head] of (the) (team) {name}', 'transfer (the) lead of (the) (team) {name} to {user}'],
        fr: ["[nomme|nommer|nommez] {user} [responsable|chef|lead] de l'équipe {name}",
          "[transfère|transférer|transférez] [la direction|le lead|la responsabilité] de l'équipe {name} à {user}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.lead', s['name'], s['user']); },
    },
    {
      // Opens the confirmation dialog; "confirm the team deletion" then deletes.
      id: 'teams.delete', module: 'teams', authority: TEAMS_DELETE,
      phrases: {
        en: ['[delete|remove] (the) team {name}'],
        fr: ["[supprime|supprimer|supprimez|efface|effacer] l'équipe {name}"],
      },
      run: async (ctx, s) => { await ctx.go(TEAMS); await ctx.call('teams.delete', s['name']); },
    },
    {
      id: 'teams.delete.confirm', module: 'teams', writes: true, authority: TEAMS_DELETE,
      phrases: {
        en: ['confirm (the) team deletion', 'confirm deleting the team'],
        fr: ["[confirme|confirmer|confirmez] la suppression de l'équipe"],
      },
      run: ctx => ctx.call('teams.delete.confirm'),
    },
    {
      id: 'teams.delete.cancel', module: 'teams', authority: TEAMS_DELETE,
      phrases: {
        en: ['cancel (the) team deletion'],
        fr: ["[annule|annuler|annulez] la suppression de l'équipe"],
      },
      run: ctx => ctx.call('teams.delete.cancel'),
    },
  ];
}

// ── Profile (/profile for oneself, /settings/users/:userId for someone else) ──
// The old page checks the signed-in user's role, not an authority: the handlers refuse what the page would not show.
const PROFILE_TABS: [tab: string, en: string, fr: string, enThis: string, frThis: string][] = [
  ['profile', 'my role and team|my profile details', 'mon rôle et mon équipe|les détails de mon profil',
    "this user's role and team|the role and team of this user", "le rôle et l'équipe de cet utilisateur"],
  ['preferences', 'my preferences|my notification preferences|my profile preferences', 'mes préférences|mes préférences de notification',
    "this user's preferences|the preferences of this user|the preferences of this profile", 'les préférences de cet utilisateur|les préférences de ce profil'],
  ['groups', 'my collaboration groups|my profile groups', 'mes groupes de collaboration|les groupes de mon profil',
    "this user's groups|the groups of this user|the groups of this profile", 'les groupes de cet utilisateur|les groupes de ce profil'],
  ['activity', 'my profile activity|my account activity', "l'activité de mon profil|l'activité de mon compte",
    "this user's activity|the activity of this user|the activity of this profile", "l'activité de cet utilisateur|l'activité de ce profil"],
  // Only on one's own profile: the page refuses it on someone else's.
  ['security', 'my security|security|my account security|my password and sessions', 'sécurité|ma sécurité|la sécurité de mon compte|mon mot de passe et mes sessions',
    'the security of this profile', 'la sécurité de ce profil'],
];
/** Name, job title, phone: the three fields edited in place on the profile. */
const PROFILE_FIELDS: [id: string, en: string, fr: string, frOf: string][] = [
  ['name', 'name|display name', 'nom|nom affiché', 'le nom|le nom affiché'],
  ['jobTitle', 'job title|title|position', 'poste|titre|intitulé de poste', "le poste|le titre|l'intitulé de poste"],
  ['phone', 'phone number|phone|telephone number', 'numéro de téléphone|téléphone|numéro', 'le numéro de téléphone|le téléphone|le numéro'],
];
const NOTIFICATIONS: [key: string, id: string, en: string, fr: string][] = [
  ['notifyOnLeadAssign', 'lead', 'lead assignment notifications|lead notifications|notifications on lead assignment',
    "notifications d'attribution de prospects|notifications de prospects|notifications d'affectation de prospects"],
  ['notifyOnDealUpdate', 'deal', 'deal update notifications|deal notifications|notifications on deal updates',
    "notifications de mise à jour des affaires|notifications d'affaires|notifications des affaires"],
  ['notifyOnMention', 'mention', 'mention notifications|mentions notifications|notifications on mentions',
    'notifications de mention|notifications de mentions|notifications des mentions'],
];
const THEMES: [value: string, en: string, enThe: string, fr: string, frThe: string][] = [
  ['light', 'light|light mode', 'light theme|light mode|light appearance', 'clair|mode clair', 'thème clair|mode clair'],
  ['dark', 'dark|dark mode', 'dark theme|dark mode|dark appearance', 'sombre|mode sombre', 'thème sombre|mode sombre'],
  ['system', 'system|automatic|auto', 'system theme|automatic theme|system appearance', 'système|automatique', 'thème système|thème du système|thème automatique'],
];

function profileCommands(): VoiceCommand[] {
  return [
    ...PROFILE_TABS.flatMap(([tab, en, fr, enThis, frThis]): VoiceCommand[] => [
      {
        id: `profile.tab.${tab}`, module: 'profile',
        phrases: { en: [`${EN_OPEN} [${en}] (tab|section)`], fr: [`${FR_OPEN} (l'onglet|la section) [${fr}]`] },
        run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.tab', tab); },
      },
      {
        id: `profile.tab.${tab}.current`, module: 'profile',
        phrases: { en: [`${EN_OPEN} [${enThis}] (tab|section)`], fr: [`${FR_OPEN} (l'onglet|la section) [${frThis}]`] },
        run: ctx => ctx.call('profile.tab', tab),
      },
    ]),
    ...PROFILE_FIELDS.flatMap(([id, en, fr, frOf]): VoiceCommand[] => [
      {
        id: `profile.${id}`, module: 'profile', writes: true,
        phrases: {
          en: [`[change|set|update] my [${en}] to {to}`],
          fr: [`[change|changer|changez|modifie|modifier|mets|mettre] mon [${fr}] [en|à|au] {to}`],
        },
        run: async (ctx, s) => { await ctx.go(PROFILE); await ctx.call(`profile.${id}`, s['to']); },
      },
      {
        // On the profile of someone else (administrators).
        id: `profile.${id}.current`, module: 'profile', writes: true,
        phrases: {
          en: [`[change|set|update] [this user's|their|his|her] [${en}] to {to}`, `[change|set|update] (the) [${en}] of this user to {to}`],
          fr: [`[change|changer|changez|modifie|modifier|mets|mettre] [${frOf}] de cet utilisateur [en|à|au] {to}`],
        },
        run: (ctx, s) => ctx.call(`profile.${id}`, s['to']),
      },
    ]),
    ...NOTIFICATIONS.flatMap(([key, id, en, fr]): VoiceCommand[] => [
      {
        id: `profile.notify.${id}.on`, module: 'profile', writes: true,
        phrases: {
          en: [`[enable|turn on|activate|switch on] (my|the) [${en}]`],
          fr: [`[active|activer|activez] (mes|les) [${fr}]`],
        },
        run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.notify', key, true); },
      },
      {
        id: `profile.notify.${id}.off`, module: 'profile', writes: true,
        phrases: {
          en: [`[disable|turn off|deactivate|switch off|mute] (my|the) [${en}]`],
          fr: [`[désactive|désactiver|désactivez|coupe|couper|coupez] (mes|les) [${fr}]`],
        },
        run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.notify', key, false); },
      },
    ]),
    ...THEMES.map(([value, en, enThe, fr, frThe]): VoiceCommand => ({
      id: `profile.theme.${value}`, module: 'profile', writes: true,
      phrases: {
        en: [`[set|change|switch] (my|the) [appearance|theme] to [${en}]`, `[use|enable|turn on] (the) [${enThe}]`],
        fr: [`[mets|mettre|mettez|passe|passer|passez|change|changer] [mon apparence|l'apparence|mon thème|le thème] [en|à|au|sur] [${fr}]`,
          `[utilise|utiliser|utilisez|active|activer|activez] le [${frThe}]`],
      },
      run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.theme', value); },
    })),
    // The profile of someone else, on screen.
    ...ROLES.map(([role, en, fr]): VoiceCommand => ({
      id: `profile.role.${role}`, module: 'profile', writes: true,
      phrases: {
        en: [`[change|set|switch] [this user's role|the role of this user|their role|his role|her role] to [${en}]`, `make this user [a|an] [${en}]`],
        fr: [`[change|changer|changez|mets|mettre|passe|passer] le rôle de cet utilisateur [en|à] [${fr}]`, `[nomme|nommer|nommez] cet utilisateur [${fr}]`],
      },
      run: ctx => ctx.call('profile.role', role),
    })),
    {
      id: 'profile.password', module: 'profile',
      phrases: {
        en: ['[change|update|reset|set] my password'],
        fr: ['[change|changer|changez|modifie|modifier|réinitialise|réinitialiser] mon mot de passe'],
      },
      run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.security', 'password'); },
    },
    {
      // Opens the Security tab's confirmation; the button there does it.
      id: 'profile.signOutAll', module: 'profile',
      phrases: {
        en: ['[sign|log] (me) out [everywhere|of all devices|of every device|on all devices|of all sessions]'],
        fr: ['[déconnecte|déconnecter|déconnectez] (moi) [partout|de tous les appareils|de toutes les sessions]'],
      },
      run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.security', 'signOutAll'); },
    },
    {
      // Opens the Security tab's confirmation; the button there does it.
      id: 'profile.leaveOrg', module: 'profile',
      phrases: {
        en: ['leave [this|the|my] [organization|organisation|company|workspace]'],
        fr: ["[quitte|quitter|quittez] [cette|l'|mon] [organisation|entreprise|société]"],
      },
      run: async ctx => { await ctx.go(PROFILE); await ctx.call('profile.security', 'leave'); },
    },
    {
      // Opens the danger zone's confirmation; "confirm the deactivation" then does it.
      id: 'profile.deactivate', module: 'profile',
      phrases: {
        en: ['[deactivate|disable|suspend] [this user|this account|this user account]'],
        fr: ['[désactive|désactiver|désactivez|suspends|suspendre] [cet utilisateur|ce compte]'],
      },
      run: ctx => ctx.call('profile.deactivate'),
    },
  ];
}

/** Settings → Organization, Users and Teams, and the user profile (/profile, /settings/users/:userId). */
export function adminCommands(): VoiceCommand[] {
  return [...orgCommands(), ...usersCommands(), ...teamsCommands(), ...profileCommands()];
}
