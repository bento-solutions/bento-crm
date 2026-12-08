import { VoiceCommand } from '../voice-parser';
import { MAIN_TABS, MainKey } from '../../tabs';

/** Spoken names of the parent modules of the top bar, English then French. */
const MODULE_NAMES: Record<MainKey, [en: string, fr: string]> = {
  overview: ['overview', "vue d'ensemble"],
  crm: ['crm', 'crm'],
  work: ['work', 'travail'],
  receivables: ['accounts receivable|account receivables|receivables', 'comptes clients|créances clients'],
  payables: ['accounts payable|account payables|payables', 'comptes fournisseurs|dettes fournisseurs'],
  cash: ['cash and bank', 'trésorerie|caisse et banque'],
  gl: ['general ledger', 'grand livre|comptabilité générale'],
  inventory: ['inventory|stock', 'stock|inventaire'],
  hr: ['hr|human resources', 'rh|ressources humaines'],
};
const EN_BAR = 'the [top bar|menu bar|module bar]';
const FR_BAR = 'la barre [du haut|des modules|de menu]';

/** "Show accounts payable in the top bar" / "masque le CRM de la barre du haut". */
const moduleCommands = (): VoiceCommand[] => MAIN_TABS.flatMap(({ key }): VoiceCommand[] => {
  const [en, fr] = MODULE_NAMES[key];
  return [
    {
      id: `shell.modules.show.${key}`, module: 'shell',
      phrases: {
        en: [`[show|pin|add|put|keep] (the) [${en}] (module) [in|to|on|into] ${EN_BAR}`],
        fr: [`[affiche|afficher|affichez|ajoute|ajouter|ajoutez|épingle|épingler|mets|mettre|mettez] (le module) (le|la|les|l') [${fr}] [dans|sur] ${FR_BAR}`],
      },
      run: ctx => ctx.call('shell.modules.show', key),
    },
    {
      id: `shell.modules.hide.${key}`, module: 'shell',
      phrases: {
        en: [`[hide|remove|unpin|take] (the) [${en}] (module) [from|off|out of] ${EN_BAR}`],
        fr: [`[masque|masquer|masquez|cache|cacher|cachez|retire|retirer|retirez|enlève|enlever|enlevez] (le module) (le|la|les|l') [${fr}] de ${FR_BAR}`],
      },
      run: ctx => ctx.call('shell.modules.hide', key),
    },
  ];
});

const language = (code: string, en: string, fr: string): VoiceCommand => ({
  id: `shell.language.${code}`, module: 'shell',
  phrases: {
    en: [`[switch|change] (the) (language) [to|into] [${en}]`, `[speak|use|set] (the) (language) (to) [${en}]`],
    fr: [`[passe|passer|passez|mets|mettre|mettez|change|changer|changez] (la) (langue) [en|à|au] [${fr}]`],
  },
  run: ctx => ctx.call('shell.language', code),
});

/** Commands of the frame around every page: search, alerts, team, language, session, the voice bar itself. */
export function shellCommands(): VoiceCommand[] {
  return [
    {
      id: 'shell.search', module: 'shell',
      phrases: { en: ['[open|show] (the) [search|command palette|create menu]', '[search|find|look for] (for) {query}'], fr: ['[ouvre|ouvrir|ouvrez|affiche] (la) [recherche|palette]', '[cherche|chercher|cherchez|recherche|rechercher|trouve|trouver] {query}'] },
      run: (ctx, s) => ctx.call('shell.search', s['query'] ?? ''),
    },
    {
      id: 'shell.alerts', module: 'shell',
      phrases: { en: ['[open|show] (me) (the|my) [alerts popover|latest alerts|bell]', 'what is new'], fr: ['[ouvre|affiche|montre] (moi) (les|mes) [dernières alertes|cloche]', 'quoi de neuf'] },
      run: ctx => ctx.call('shell.alerts'),
    },
    {
      id: 'shell.invite', module: 'shell', authority: 'USERS_WRITE',
      phrases: { en: ['[add|invite] (a|a new) [manager|user|team member|colleague]'], fr: ['[ajoute|ajouter|ajoutez|invite|inviter|invitez] (un|un nouveau|une) [manager|utilisateur|membre|collègue]'] },
      run: ctx => ctx.call('shell.invite'),
    },
    {
      id: 'shell.modules', module: 'shell',
      phrases: { en: ['[open|show] (me) (the|all the|all) [modules|modules menu|module list|list of modules|more modules|other modules]'], fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la|le|les|tous les) [liste des modules|menu des modules|autres modules]'] },
      run: ctx => ctx.call('shell.modules'),
    },
    ...moduleCommands(),
    language('en', 'english', 'anglais'),
    language('fr', 'french', 'français'),
    language('ar', 'arabic', 'arabe'),
    {
      id: 'shell.signOut', module: 'shell', writes: true,
      phrases: { en: ['[sign out|log out|sign me out|log me out|disconnect]'], fr: ['[déconnecte moi|déconnexion|se déconnecter|me déconnecter|déconnecter]'] },
      run: ctx => ctx.call('shell.signOut'),
    },
    {
      id: 'shell.org.new', module: 'shell',
      phrases: {
        en: ['[create|add|start|new] (a|an) (new) [organization|organisation|company|workspace]'],
        fr: ['[crée|créer|créez|ajoute|ajouter|nouvelle] (une) (nouvelle) [organisation|entreprise|société]'],
      },
      run: ctx => ctx.call('shell.org.new'),
    },
    {
      id: 'shell.org.switch', module: 'shell',
      phrases: {
        en: ['[switch|change|move|go] to (the) [organization|organisation|company|workspace] {name}'],
        fr: ["[passe|passer|bascule|basculer|change|changer] (à|vers|sur|dans) (l') [organisation|entreprise|société] {name}"],
      },
      run: (ctx, s) => ctx.call('shell.org.switch', s['name']),
    },
    {
      id: 'shell.back', module: 'shell',
      phrases: { en: ['[go back|back|previous page]'], fr: ['[retour|reviens|revenir|page précédente|retour en arrière|reviens en arrière]'] },
      run: ctx => ctx.call('shell.back'),
    },
    {
      id: 'voice.help', module: 'shell',
      phrases: { en: ['[help|what can i say|what can you do|show commands|list commands]'], fr: ['[aide|que puis je dire|que peux tu faire|affiche les commandes|liste des commandes]'] },
      run: ctx => ctx.call('voice.help'),
    },
    {
      id: 'voice.minimize', module: 'shell',
      phrases: { en: ['[minimize|minimise|hide] (the) (voice) (bar|assistant|commands)'], fr: ['[réduis|réduire|masque|masquer|cache|cacher] (la) (barre) (vocale|de commande)'] },
      run: ctx => ctx.call('voice.minimize'),
    },
  ];
}
