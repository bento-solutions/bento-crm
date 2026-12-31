import { VoiceCommand, VoiceContext } from '../voice-parser';

// ── Data import (/import): its history, the kinds of records a file can hold, sample files, and running the import ──
const AUTH = 'DATA_IMPORT';
const ROUTE = '/import';

/** What a file can hold, as each is said. The key is the page's section. */
const KINDS: [section: string, en: string, fr: string][] = [
  ['contacts', 'contacts|people', 'contacts|personnes'],
  ['companies', 'companies', 'sociétés|entreprises'],
  ['tasks', 'tasks', 'tâches'],
  ['events', 'events|calendar events', 'événements'],
  ['products', 'products', 'produits'],
];

const EN_FILE = '[file|spreadsheet|csv|excel file]';
const FR_FILE = '[fichier|tableur|csv|fichier excel]';
const FR_IMPORT = '[importe|importer|importez]';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|ouvre|ouvrir|ouvrez]';

const on = async (ctx: VoiceContext, handler: string, ...args: unknown[]): Promise<void> => {
  await ctx.go(ROUTE);
  await ctx.call(handler, ...args);
};

/**
 * Data import by voice. Opening the page is a page command (navigation.commands.ts, "work.import").
 * A file is always chosen by hand; "run the import" imports the lines the check found ready, after the user confirms.
 */
export function dataImportCommands(): VoiceCommand[] {
  const cmd = (id: string, en: string[], fr: string[], handler: string, ...args: unknown[]): VoiceCommand => ({
    id, module: 'import', authority: AUTH, phrases: { en, fr }, run: ctx => on(ctx, handler, ...args),
  });
  return [
    cmd('import.history',
      ['[show|open|display] (me) (the) [import history|history of imports|list of imports|past imports]'],
      [`${FR_SHOW} (moi) [l'historique des imports|la liste des imports|les imports passés]`],
      'import.section', 'history'),
    cmd('import.owner.mine',
      ['[show|display] (me) (only) my imports', 'only my imports'],
      [`${FR_SHOW} (moi) (seulement|uniquement) mes imports`, '[seulement|uniquement] mes imports'],
      'import.owner', true),
    cmd('import.owner.all',
      ["[show|display] (me) [all imports|all the imports|everyone's imports]"],
      [`${FR_SHOW} (moi) [tous les imports|les imports de tout le monde]`],
      'import.owner', false),
    ...KINDS.flatMap(([section, en, fr]) => [
      cmd(`import.kind.${section}`,
        [`import (a|some|the|my) [${en}] (from a ${EN_FILE})`, `import (a) ${EN_FILE} of [${en}]`],
        [`${FR_IMPORT} (des|les|mes) [${fr}] (depuis un ${FR_FILE})`, `${FR_IMPORT} (un) ${FR_FILE} de [${fr}]`],
        'import.section', section),
      cmd(`import.sample.csv.${section}`,
        [`[download|get] (me) (the|a) [sample|example] csv (file) [for|of] (the) [${en}]`],
        [`[télécharge|télécharger|téléchargez] (le|un) [modèle|exemple] (de fichier) csv [pour les|des|de] [${fr}]`],
        'import.sample', section, 'csv'),
      cmd(`import.sample.xlsx.${section}`,
        [`[download|get] (me) (the|a) [sample|example] [excel|xlsx] (file) [for|of] (the) [${en}]`],
        [`[télécharge|télécharger|téléchargez] (le|un) [modèle|exemple] (de fichier) [excel|xlsx] [pour les|des|de] [${fr}]`],
        'import.sample', section, 'xlsx'),
      cmd(`import.help.${section}`,
        [`[how do i|how to] prepare (the|a|my) (import) file [for|of] (the) [${en}]`, `[which|what] columns [for|to import] (the) [${en}]`],
        [`comment préparer (le|un|mon) fichier (d'import) [des|pour les|de] [${fr}]`, `quelles colonnes pour (importer) (les) [${fr}]`],
        'import.help', section),
    ]),
    cmd('import.export',
      ['how [do i|to] export (my) (data)', '[show|open] (me) (the) export help'],
      ['comment exporter (mes) (données)', `${FR_SHOW} (moi) l'aide [à l'export|pour exporter]`],
      'import.section', 'export'),
    {
      id: 'import.run', module: 'import', authority: AUTH, writes: true,
      phrases: {
        en: ['[run|start|launch|confirm] the import', 'import the [ready lines|lines that are ready|checked file]'],
        fr: ["[lance|lancer|lancez|démarre|démarrer|confirme|confirmer] l'import", `${FR_IMPORT} les lignes prêtes`],
      },
      run: ctx => ctx.call('import.run'),
    },
    {
      id: 'import.cancel', module: 'import', authority: AUTH,
      phrases: {
        en: ['[cancel|abandon|discard] the import', '[remove|clear] the [chosen|import] file'],
        fr: ["[annule|annuler|annulez|abandonne|abandonner] l'import", "[retire|retirer|enlève|enlever] le fichier [choisi|d'import]"],
      },
      run: ctx => ctx.call('import.cancel'),
    },
  ];
}
