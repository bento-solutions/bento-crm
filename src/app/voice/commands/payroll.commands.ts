import { VoiceCommand } from '../voice-parser';

// Employee records and HR need the HR rights; the monthly payroll needs the payroll rights (access roles HR and Payroll).
const HR_READ = 'HR_READ';
const HR_WRITE = 'HR_WRITE';
const PAY_READ = 'PAYROLL_READ';
const PAY_WRITE = 'PAYROLL_WRITE';
const ROUTE = '/payroll';
const MODULE = 'payroll';

const EN_SHOW = '[show|list|display] (me) (the|all the|all)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister] (moi) (les|tous les|toutes les)';
const EN_STAFF = '[employees|staff|people]';
const FR_STAFF = '[salariés|employés|collaborateurs]';
const EN_EXPORT = '[export|download]';
const FR_EXPORT = '[exporte|exporter|exportez|télécharge|télécharger]';
const EN_EXCEL = '(to excel|as excel|in excel|to a spreadsheet)';
const FR_EXCEL = '(en excel|vers excel|sous excel)';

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
      id: 'payroll.employee.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['[add|new|create] (a|an) [employee|staff member]', '[hire|onboard] (a|an) [employee|new employee|new staff member]'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau|nouvel] (un|une) [salarié|salariée|employé|employée|collaborateur|collaboratrice]'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.employee.new'); },
    },
    {
      id: 'payroll.employee.find', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[find|open|show] (the) [employee|staff member] {name}'],
        fr: ['[cherche|chercher|cherchez|trouve|trouver|ouvre|ouvrir|affiche|afficher] (le|la) [salarié|salariée|employé|employée|collaborateur|collaboratrice] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('payroll.employee.find', s['name']); },
    },
    ...FILTERS.map(([value, en, fr]): VoiceCommand => ({
      id: `payroll.employees.${value}`, module: MODULE, authority: HR_READ,
      phrases: { en, fr },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.employees.filter', value); },
    })),
    {
      id: 'payroll.employees.export', module: MODULE, authority: HR_READ,
      phrases: {
        en: [`${EN_EXPORT} (the|all|all the) ${EN_STAFF} (list) ${EN_EXCEL}`, `${EN_EXPORT} the list of ${EN_STAFF} ${EN_EXCEL}`],
        fr: [`${FR_EXPORT} (les|tous les) ${FR_STAFF} ${FR_EXCEL}`, `${FR_EXPORT} la liste des ${FR_STAFF} ${FR_EXCEL}`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.employees.export'); },
    },
    {
      id: 'payroll.total', module: MODULE, authority: PAY_READ,
      phrases: {
        en: ['[what is|how much is] (our|the) [monthly payroll|payroll|salary bill|wage bill]', 'how much do we pay in salaries'],
        fr: ['[quelle est|combien fait|combien coûte] (notre|la) [masse salariale|paie mensuelle]', 'combien payons nous en salaires'],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('payroll.total'); },
    },
    {
      id: 'payroll.tab.runs', module: MODULE, authority: PAY_READ, target: { route: ROUTE, tab: 'runs' },
      phrases: {
        en: ['[open|show|display|go to] (me) (the) payroll runs'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur] (moi) (les) [écritures de paie|paies mensuelles|bulletins de paie mensuels]'],
      },
      run: ctx => ctx.go(ROUTE, { tab: 'runs' }),
    },
    {
      id: 'payroll.run.new', module: MODULE, authority: PAY_WRITE,
      phrases: {
        en: ['[add|new|record|enter] (a|the) [payroll run|month s payroll|monthly payroll]'],
        fr: ['[saisis|saisir|saisissez|enregistre|enregistrer|nouvelle] (la) [paie du mois|paie mensuelle|écriture de paie]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.new'); },
    },
    {
      id: 'payroll.run.compute', module: MODULE, authority: PAY_WRITE,
      phrases: {
        en: [`${EN_COMPUTE} (the) [payroll|payslips|salaries] (for this month|of this month)`],
        fr: [`${FR_COMPUTE} [la paie|les salaires|les bulletins] (du mois|de ce mois)`],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.compute', 0); },
    },
    ...MONTHS.map(([en, fr], i): VoiceCommand => ({
      id: `payroll.run.compute.${i + 1}`, module: MODULE, authority: PAY_WRITE,
      phrases: {
        en: [`${EN_COMPUTE} (the) [payroll|payslips|salaries] [for|of] ${en}`, `${EN_COMPUTE} (the) ${en} [payroll|payslips|salaries]`],
        fr: [`${FR_COMPUTE} [la paie|les salaires|les bulletins] [de|d] ${fr}`],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.compute', i + 1); },
    })),
    {
      id: 'payroll.settings.open', module: MODULE, authority: PAY_READ,
      phrases: {
        en: ['[open|show|display] (me) (the) payroll [settings|parameters|rates]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (les) [paramètres|réglages|taux] de (la) paie'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.settings.open'); },
    },
    {
      id: 'payroll.elements.open', module: MODULE, authority: PAY_READ,
      phrases: {
        en: ['[open|show|display|list] (me) (the) [pay elements|payroll elements|allowances and bonuses]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer|liste] (moi) (les) [éléments de paie|rubriques de paie|primes et indemnités]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.elements.open'); },
    },
    {
      id: 'payroll.simulation.open', module: MODULE, authority: PAY_READ,
      phrases: {
        en: ['[simulate|estimate] (a) [salary|pay|payroll cost]', '[open|show] (the) [salary|payroll] simulator', 'how much does a salary cost'],
        fr: ['[simule|simuler|simulez|estime|estimer] (un|le) [salaire|coût salarial]', '[ouvre|ouvrir|affiche] (le) simulateur de [salaire|paie]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.simulation.open'); },
    },
    {
      id: 'payroll.breakdown.open', module: MODULE, authority: PAY_READ,
      phrases: {
        en: ['[open|show|display] (me) (the) payroll breakdown', '[break down|split] (the) payroll [by element|by cost center]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la) [ventilation|répartition] de (la) paie'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.breakdown.open'); },
    },
    {
      id: 'payroll.run.export', module: MODULE, authority: PAY_READ,
      phrases: {
        en: [`${EN_EXPORT} (the|our|this) [payroll|monthly payroll|month s payroll] ${EN_EXCEL}`],
        fr: [`${FR_EXPORT} (la|notre|cette) [paie|paie du mois|paie mensuelle] ${FR_EXCEL}`],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.run.export'); },
    },
    {
      id: 'payroll.variables.new', module: MODULE, authority: PAY_WRITE,
      phrases: {
        en: ['[enter|add|record|import] (the) [payroll variables|month s variables|commissions and bonuses]'],
        fr: ['[saisis|saisir|saisissez|ajoute|ajouter|importe|importer] (les) [variables de paie|variables du mois|commissions et primes]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'runs' }); await ctx.call('payroll.variables.new'); },
    },
    // ── HR step 2: hierarchies and the employee profile ──
    {
      id: 'hr.orgchart.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[open|show|display] (me) (the) [org chart|organization chart|organisation chart]'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (l) organigramme"],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hierarchies' }); await ctx.call('hr.orgchart.open'); },
    },
    {
      id: 'hr.grades.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[open|show|display] (me) (the) [grades|salary grades|salary brackets|pay grades]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (les) [grades|fourchettes de salaire|grilles de salaire]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hierarchies' }); await ctx.call('hr.grades.open'); },
    },
    {
      id: 'hr.grid.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[open|show|display] (me) (the) promotion [grid|rules|steps]'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la) grille de promotion'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hierarchies' }); await ctx.call('hr.grid.open'); },
    },
    {
      id: 'hr.brackets.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['who is [outside|out of] (their) [bracket|salary bracket|pay bracket]', '[open|show] (me) (the) [pay bracket|salary bracket] report'],
        fr: ['qui est hors (de sa|de leur) [fourchette|grille]', '[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (le) rapport des fourchettes'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hierarchies' }); await ctx.call('hr.brackets.open'); },
    },
    {
      id: 'hr.promotion.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['promote {name}', '[propose|prepare|record] a promotion for {name}'],
        fr: ['[promeus|promouvoir|promouvez] {name}', '[prépare|préparer|préparez|propose|proposer|proposez] une promotion pour {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, { tab: 'hierarchies' }); await ctx.call('hr.promotion.new', s['name']); },
    },
    {
      id: 'hr.profile.history', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open] (the) [career|career history|payroll history|pay history] of {name}'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) (la|l) [carrière|historique de carrière|historique de paie] de {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('hr.profile.open', s['name'], 'history'); },
    },
    // ── The employee record's family and qualifications ──
    {
      id: 'hr.family.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open|display] (me) (the) [family|family tab|relatives] of {name}'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) (la|l) (onglet) [famille|situation familiale] de {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('hr.profile.open', s['name'], 'family'); },
    },
    {
      id: 'hr.family.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['[add|create] (a|new) (new) [relative|family member] [for|to] {name}'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer] (un) (nouveau) [proche|membre de la famille] [à|pour] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('hr.profile.open', s['name'], 'family', 'new'); },
    },
    {
      id: 'hr.qualifications.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open|display] (me) (the) [qualifications|diplomas] of {name}'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) (les) [qualifications|diplômes] de {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('hr.profile.open', s['name'], 'qualifications'); },
    },
    {
      id: 'hr.qualifications.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['[add|create] (a|new) (new) [qualification|diploma|certification] [for|to] {name}'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer] (une|un) (nouvelle|nouveau) [qualification|diplôme|certification] [à|pour] {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('hr.profile.open', s['name'], 'qualifications', 'new'); },
    },
    // ── HR step 3: leave, balances, sick leave, documents ──
    {
      id: 'hr.leave.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open|list] (me) (the) [leave requests|time off requests|holiday requests]', 'who [asked for|requested] (some) leave'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer|liste] (moi) (les) demandes de [congé|congés]', 'qui a demandé (un|des) [congé|congés]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.leave.open'); },
    },
    {
      id: 'hr.leave.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['[record|add|enter|book] (a) [leave|time off|holiday] for {name}', '{name} [takes|is taking|is on] [leave|holiday|time off]'],
        fr: ['[saisis|saisir|saisissez|ajoute|ajouter|enregistre|enregistrer|pose|poser] (un) congé pour {name}', '{name} [part|prend] en congé'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.leave.new', s['name']); },
    },
    {
      id: 'hr.leave.calendar', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open] (me) the [team calendar|leave calendar|absence calendar|holiday calendar]', 'who is [away|off|absent] this month'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) le [calendrier des congés|calendrier d équipe|calendrier des absences]', 'qui est absent ce mois'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.leave.calendar'); },
    },
    {
      id: 'hr.balances.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open] (me) the [leave balances|holiday balances|paid leave balances]', 'how many days of leave [are left|remain]'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) les soldes de congés', 'combien de jours de congé [reste-t-il|restent]'],
      },
      run: async ctx => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.balances.open'); },
    },
    {
      id: 'hr.sick.new', module: MODULE, authority: HR_WRITE,
      phrases: {
        en: ['[record|add|enter] (a) sick leave for {name}', '{name} is (off) sick'],
        fr: ['[saisis|saisir|saisissez|ajoute|ajouter|enregistre|enregistrer] (un) arrêt maladie pour {name}', '{name} est en arrêt maladie'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.sick.new', s['name']); },
    },
    {
      id: 'hr.documents.open', module: MODULE, authority: HR_READ,
      phrases: {
        en: ['[show|open] (me) the [documents|hr documents|employee file] of {name}', '[show|open] (me) the [hr documents|employee documents]'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) (les) documents de {name}', '[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) le dossier de {name}',
          '[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) les documents rh'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, { tab: 'hr' }); await ctx.call('hr.documents.open', s['name'] ?? null); },
    },
  ];
}
