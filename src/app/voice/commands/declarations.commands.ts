import { VoiceCommand } from '../voice-parser';

const PAY_READ = 'PAYROLL_READ';
const PAY_WRITE = 'PAYROLL_WRITE';
const ROUTE = '/payroll';
const MODULE = 'declarations';

const EN_SHOW = '[show|open|display] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|ouvre|ouvrir|ouvrez|montre|montrer|montrez] (moi) (la|le|les)';
const EN_GET = '[download|get|export] (the)';
const FR_GET = '[télécharge|télécharger|téléchargez|exporte|exporter|exportez] (la|le|les)';

const MONTHS: [en: string, fr: string][] = [
  ['january', 'janvier'], ['february', 'février'], ['march', 'mars'], ['april', 'avril'], ['may', 'mai'], ['june', 'juin'],
  ['july', 'juillet'], ['august', 'août'], ['september', 'septembre'], ['october', 'octobre'], ['november', 'novembre'], ['december', 'décembre'],
];

const EN_CNSS = '[cnss declaration|cnss file|bds|damancom file|social security declaration]';
const FR_CNSS = '[déclaration cnss|fichier cnss|bds|fichier damancom|déclaration de salaires cnss]';
const EN_IR = '[income tax summary|ir summary|withholding tax summary|ir payment slip]';
const FR_IR = "[bordereau ir|bordereau de versement de l'ir|récapitulatif ir|retenue à la source]";

/**
 * HR step 5 by voice: Payroll → Declarations. Opening the year, a month's CNSS or IR, the annual DTS (ex 9421), and
 * downloading a month's CNSS file or IR summary. Filing and payments are recorded on screen only, never by voice.
 */
export function declarationsCommands(): VoiceCommand[] {
  const cmd = (id: string, authority: string, en: string[], fr: string[], call: string, arg?: number): VoiceCommand => ({
    id, module: MODULE, authority, phrases: { en, fr },
    run: async ctx => {
      await ctx.go(ROUTE, { tab: 'declarations' });
      await ctx.call(call, ...(arg == null ? [] : [arg]));
    },
  });
  /** One command for last month, and one per month named. */
  const monthly = (id: string, authority: string, en: string[], fr: string[]): VoiceCommand[] => [
    cmd(id, authority, en.map(p => `${p} (of last month|for last month)`), fr.map(p => `${p} (du mois dernier)`), id, 0),
    ...MONTHS.map(([m, f], i) => cmd(`${id}.${i + 1}`, authority, en.map(p => `${p} [of|for] ${m}`), fr.map(p => `${p} [de|d] ${f}`), id, i + 1)),
  ];
  return [
    cmd('declarations.calendar.open', PAY_READ,
      [`${EN_SHOW} [declarations calendar|declarations to file|declaration deadlines]`, 'which declarations are [due|late]'],
      [`${FR_SHOW} [calendrier des déclarations|déclarations à faire|échéances des déclarations]`, 'quelles déclarations sont [à faire|en retard]'],
      'declarations.calendar.open'),
    ...monthly('declarations.cnss.open', PAY_READ, [`${EN_SHOW} ${EN_CNSS}`], [`${FR_SHOW} ${FR_CNSS}`]),
    ...monthly('declarations.ir.open', PAY_READ, [`${EN_SHOW} ${EN_IR}`], [`${FR_SHOW} ${FR_IR}`]),
    cmd('declarations.dts.open', PAY_READ,
      [`${EN_SHOW} [annual salary declaration|dts|annual declaration of salaries|nine four two one]`],
      [`${FR_SHOW} [déclaration annuelle des salaires|dts|déclaration des traitements et salaires|état neuf quatre deux un]`],
      'declarations.dts.open'),
    ...monthly('declarations.cnss.download', PAY_WRITE, [`${EN_GET} ${EN_CNSS}`], [`${FR_GET} ${FR_CNSS}`]),
    ...monthly('declarations.ir.pdf', PAY_READ, [`${EN_GET} ${EN_IR}`], [`${FR_GET} ${FR_IR}`]),
  ];
}
