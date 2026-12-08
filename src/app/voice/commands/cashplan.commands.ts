import { VoiceCommand } from '../voice-parser';

const READ = 'PAYMENTS_READ';
const ROUTE = '/cash-plan';
const MODULE = 'cashplan';

const EN_SHOW = '[show|open|display] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|ouvre|ouvrir|ouvrez] (moi) (le)';
const EN_PLAN = '[cash plan|treasury plan]';
const FR_PLAN = 'plan de trésorerie';

const MONTHS: [en: string, fr: string][] = [
  ['january', 'janvier'], ['february', 'février'], ['march', 'mars'], ['april', 'avril'], ['may', 'mai'], ['june', 'juin'],
  ['july', 'juillet'], ['august', 'août'], ['september', 'septembre'], ['october', 'octobre'], ['november', 'novembre'], ['december', 'décembre'],
];

/**
 * Cash plan (/cash-plan, new front end): the horizon, the pipeline switch, the "barely covered"
 * band, and questions about coverage, answered in a toast. Opening the page is a navigation command.
 */
export function cashPlanCommands(): VoiceCommand[] {
  const on = (handler: string, ...args: unknown[]) => async (ctx: Parameters<VoiceCommand['run']>[0]) => {
    await ctx.go(ROUTE);
    await ctx.call(handler, ...args);
  };
  return [
    {
      id: 'cashplan.months', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} ${EN_PLAN} [for|over|on] {n:number} months`, `${EN_PLAN} [for|over|on] (the next) {n:number} months`],
        fr: [`${FR_SHOW} ${FR_PLAN} sur {n:number} mois`, `${FR_PLAN} sur (les) {n:number} (prochains) mois`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('cashplan.months', s['n']); },
    },
    {
      id: 'cashplan.pipeline.on', module: MODULE, authority: READ,
      phrases: {
        en: ['[include|count|add] (the) pipeline (in the cash plan)', `${EN_PLAN} with (the) pipeline`],
        fr: ['[inclure|inclus|inclue|incluez|compte|compter|comptez|ajoute|ajouter|ajoutez] le pipeline (dans le plan de trésorerie)', `${FR_PLAN} avec (le) pipeline`],
      },
      run: on('cashplan.pipeline', true),
    },
    {
      id: 'cashplan.pipeline.off', module: MODULE, authority: READ,
      phrases: {
        en: ['[exclude|remove|leave out|hide] (the) pipeline (from the cash plan)', `${EN_PLAN} without (the) pipeline`],
        fr: ['[exclure|exclus|excluez|retire|retirer|retirez|enlève|enlever|enlevez] le pipeline (du plan de trésorerie)', `${FR_PLAN} sans (le) pipeline`],
      },
      run: on('cashplan.pipeline', false),
    },
    {
      id: 'cashplan.band', module: MODULE, authority: READ,
      phrases: {
        en: ['set (the) [band|margin|safety margin|coverage margin] to {amount:number} (dirhams|dh)'],
        fr: ['[mets|mettre|mettez|règle|régler|réglez|fixe|fixer|fixez] la marge (de sécurité) à {amount:number} (dirhams|dh)'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('cashplan.band', s['amount']); },
    },
    {
      id: 'cashplan.red', module: MODULE, authority: READ,
      phrases: {
        en: ['when [are|will] we [short|be short|run short|not covered|not be covered] (of cash)', 'when do we run out of cash', '[show|which are] (me) (the) red weeks'],
        fr: ['quand [sommes nous|serons nous|est ce qu on est|est ce qu on sera] à découvert', 'quand [manquons nous|manquerons nous] de trésorerie', `${FR_SHOW.replace('(le)', '(les)')} semaines (en) rouge`],
      },
      run: on('cashplan.red'),
    },
    {
      id: 'cashplan.lowest', module: MODULE, authority: READ,
      phrases: {
        en: ['[what|when] is (our|the) lowest [cash|point|balance|cash point]'],
        fr: ['[quel est|quand est] (notre|le) point (de trésorerie) le plus bas'],
      },
      run: on('cashplan.lowest'),
    },
    {
      id: 'cashplan.payroll', module: MODULE, authority: READ,
      phrases: {
        en: ['how much [payroll|salary|salaries] is in the cash plan', 'how much will we pay in [salaries|payroll] (over the plan)'],
        fr: ['combien de [paie|salaires] dans le plan de trésorerie', 'combien allons nous payer en [salaires|paie]'],
      },
      run: on('cashplan.payroll'),
    },
    ...MONTHS.map(([en, fr], i): VoiceCommand => ({
      id: `cashplan.month.${i + 1}`, module: MODULE, authority: READ,
      phrases: {
        en: [`[are|will] we (be) covered in ${en}`, `[how|what] about (the) cash in ${en}`],
        fr: [`[sommes nous|serons nous|est ce qu on est|est ce qu on sera] [couverts|couvert] en ${fr}`, `(et) la trésorerie en ${fr}`],
      },
      run: on('cashplan.month', i + 1),
    })),
  ];
}
