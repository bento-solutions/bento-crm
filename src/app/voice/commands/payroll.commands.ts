import { VoiceCommand } from '../voice-parser';

const READ = 'LEDGER_READ';
const WRITE = 'LEDGER_WRITE';
const ROUTE = '/payroll';
const MODULE = 'payroll';

const EN_SHOW = '[show|list|display] (me) (the|all the|all)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister] (moi) (les|tous les|toutes les)';
const EN_STAFF = '[employees|staff|people]';
const FR_STAFF = '[salariés|employés|collaborateurs]';

const MONTHS: [en: string, fr: string][] = [
  ['january', 'janvier'], ['february', 'février'], ['march', 'mars'], ['april', 'avril'], ['may', 'mai'], ['june', 'juin'],
  ['july', 'juillet'], ['august', 'août'], ['september', 'septembre'], ['october', 'octobre'], ['november', 'novembre'], ['december', 'décembre'],
];
const EN_COMPUTE = '[compute|calculate|work out|prepare]';
const FR_COMPUTE = '[calcule|calculer|calculez|prépare|préparer|préparez]';

const FILTERS: [value: string, en: string[], fr: string[]][] = [
  ['active', [`${EN_SHOW} [current|active] ${EN_STAFF}`], [`${FR_SHOW} ${FR_STAFF} [actifs|en poste]`]],
  ['left', [`${EN_SHOW} ${EN_STAFF} who [left|have left]`, `${EN_SHOW} former ${EN_STAFF}`], [`${FR_SHOW} ${FR_STAFF} [partis|sortis]`, `${FR_SHOW} anciens ${FR_STAFF}`]],
  ['all', [`${EN_SHOW} ${EN_STAFF} including those who left`], [`${FR_SHOW} ${FR_STAFF} y compris les sortis`]],
];

/**
 * Payroll (/payroll, new front end): employees and payroll runs. Opening the page is a navigation
 * command; opening a form only shows it, the person saves it.
 */
export function payrollCommands(): VoiceCommand[] {
  return [
    {
      id: 'payroll.employee.new', module: MODULE, authority: WRITE,
      phrases: {
        en: ['[add|new|create] (a|an) [employee|staff member]', '[hire|onboard] (a|an) [employee|new employee|new staff member]'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau|nouvel] (un|une) [salarié|salariée|employé|employée|collaborateur|collaboratrice]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.employee.new'); },
    },
    {
      id: 'payroll.employee.find', module: MODULE, authority: READ,
      phrases: {
        en: ['[find|open|show] (the) [employee|staff member] {name}'],
        fr: ['[cherche|chercher|cherchez|trouve|trouver|ouvre|ouvrir|affiche|afficher] (le|la) [salarié|salariée|employé|employée|collaborateur|collaboratrice] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('payroll.employee.find', s['name']); },
    },
    ...FILTERS.map(([value, en, fr]): VoiceCommand => ({
      id: `payroll.employees.${value}`, module: MODULE, authority: READ,
      phrases: { en, fr },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.employees.filter', value); },
    })),
    {
      id: 'payroll.total', module: MODULE, authority: READ,
      phrases: {
        en: ['[what is|how much is] (our|the) [monthly payroll|payroll|salary bill|wage bill]', 'how much do we pay in salaries'],
        fr: ['[quelle est|combien fait|combien coûte] (notre|la) [masse salariale|paie mensuelle]', 'combien payons nous en salaires'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.total'); },
    },
    {
      id: 'payroll.tab.runs', module: MODULE, authority: READ, target: { route: ROUTE, tab: 'runs' },
      phrases: {
        en: ['[open|show|display|go to] (me) (the) payroll runs'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur] (moi) (les) [écritures de paie|paies mensuelles|bulletins de paie mensuels]'],
      },
      run: ctx => ctx.go(ROUTE, { tab: 'runs' }),
    },
    {
      id: 'payroll.run.new', module: MODULE, authority: WRITE,
      phrases: {
        en: ['[add|new|record|enter] (a|the) [payroll run|month s payroll|monthly payroll]'],
        fr: ['[saisis|saisir|saisissez|enregistre|enregistrer|nouvelle] (la) [paie du mois|paie mensuelle|écriture de paie]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.new'); },
    },
    {
      id: 'payroll.run.compute', module: MODULE, authority: WRITE,
      phrases: {
        en: [`${EN_COMPUTE} (the) [payroll|payslips|salaries] (for this month|of this month)`],
        fr: [`${FR_COMPUTE} [la paie|les salaires|les bulletins] (du mois|de ce mois)`],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.compute', 0); },
    },
    ...MONTHS.map(([en, fr], i): VoiceCommand => ({
      id: `payroll.run.compute.${i + 1}`, module: MODULE, authority: WRITE,
      phrases: {
        en: [`${EN_COMPUTE} (the) [payroll|payslips|salaries] [for|of] ${en}`, `${EN_COMPUTE} (the) ${en} [payroll|payslips|salaries]`],
        fr: [`${FR_COMPUTE} [la paie|les salaires|les bulletins] [de|d] ${fr}`],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.compute', i + 1); },
    })),
  ];
}
