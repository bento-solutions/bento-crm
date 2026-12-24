import { VoiceCommand } from '../voice-parser';

const MANAGE = 'ACCESS_MANAGE';
const ROUTE = '/settings/access';
const MODULE = 'access';

const EN_SHOW = '[show|open|display] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez] (moi) (les|le|la)';

/**
 * Settings → Access management (/settings/access): each user's job role and access roles, the job roles, the access
 * roles and the log. Opening a form only shows it; the person saves it.
 */
export function accessCommands(): VoiceCommand[] {
  const cmd = (id: string, en: string[], fr: string[], call: (name?: string) => [string, ...unknown[]]): VoiceCommand => ({
    id, module: MODULE, authority: MANAGE, phrases: { en, fr },
    run: async (ctx, s) => { await ctx.go(ROUTE); const name = s['name']; const [handler, ...args] = call(name == null ? undefined : String(name)); await ctx.call(handler, ...args); },
  });
  return [
    cmd('access.user.edit',
      ['[change|edit|manage|set] (the) [access|access rights|rights|job role] of {name}'],
      ["[modifie|modifier|modifiez|gère|gérer|gérez|change|changer|changez] (les) [accès|droits|droits d'accès|rôle métier] de {name}"],
      name => ['access.user.edit', name ?? null]),
    cmd('access.jobRoles.open',
      [`${EN_SHOW} job roles`, `${EN_SHOW} [list of job roles|job role list]`],
      [`${FR_SHOW} rôles métier`, `${FR_SHOW} liste des rôles métier`],
      () => ['access.jobRoles.open']),
    cmd('access.jobRole.new',
      ['[add|create|new] (a|a new) job role', '[add|create] (a) custom job role'],
      ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) rôle métier'],
      () => ['access.jobRole.new']),
    cmd('access.roles.open',
      [`${EN_SHOW} access roles`, '[what|which] access roles (are there|exist)'],
      [`${FR_SHOW} rôles d'accès`, "quels sont les rôles d'accès"],
      () => ['access.roles.open']),
    cmd('access.log.open',
      [`${EN_SHOW} [access log|access history|log of access changes]`, 'who changed (the) access'],
      [`${FR_SHOW} [journal des accès|historique des accès]`, "qui a modifié les accès"],
      () => ['access.log.open']),
  ];
}
