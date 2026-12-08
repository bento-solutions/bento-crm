import { VoiceCommand } from '../voice-parser';

const ROUTE = '/ledger';
const MODULE = 'ledgerClose';
const READ = 'LEDGER_READ';
const WRITE = 'LEDGER_WRITE';
const CLOSE = 'LEDGER_CLOSE';
type Query = Record<string, string | null>;
const tab = (key: string): Query => ({ tab: key });
const STATEMENTS = tab('statements'), SETUP = tab('setup'), CLOSING = tab('closing'), VAT = tab('vat'), CUTOFF = tab('cutoff');

const EN_SHOW = '[show|display|open] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|ouvre|ouvrir]';
const EN_SET = '[set|change|switch]';
const FR_SET = '[définis|définir|change|changer|mets|mettre|passe|passer]';
const EN_YEAR = '[for|of] (the) (year|fiscal year) {n:number}';
const FR_YEAR = "[de|pour] (l'année|l'exercice) {n:number}";
const EN_BILAN = '[balance sheet|bilan]';
const EN_CPC = '[income statement|profit and loss|profit and loss statement|cpc]';
const FR_CPC = '[cpc|compte de produits et charges|compte de résultat]';
const EN_UNDO = '[cancel|undo|reverse]';
const FR_UNDO = '[annule|annuler|annulez]';
const EN_VAT = `[show|compute|calculate|display] (me) (the) vat (return|declaration|summary) [for|of]`;
const FR_VAT = '[affiche|afficher|calcule|calculer|montre|montrer] (moi) (la) (déclaration de) tva [pour|de|du|d]';
const EN_BOOKS = '[books|ledger|period|accounting period]';
const FR_BOOKS = '[la période|les écritures|la comptabilité|la période comptable]';

/** Sections of the posting setup (a segmented control inside the tab, not in the URL). */
const SECTIONS: [key: string, en: string, fr: string][] = [
  ['groups', 'posting groups|partner posting groups', 'groupes comptables|groupes de comptabilisation'],
  ['general', "sales and purchase accounts|sales and purchases accounts|general posting setup", "comptes de ventes et d'achats|comptes de ventes et achats"],
  ['vat', 'vat accounts|vat posting accounts', 'comptes de tva'],
  ['bank', 'bank and cash accounts|bank posting accounts', 'comptes de banque et de caisse|comptes de banque et caisse'],
  ['categories', 'category accounts|category posting accounts', 'comptes des catégories|comptes par catégorie'],
];

/** Posting groups: partner groups by side, then business and product groups. */
const GROUPS: [key: string, kind: string, side: string | null, en: string, fr: string][] = [
  ['customer', 'partner', 'CUSTOMER', 'customer posting group', 'groupe comptable client|groupe de comptabilisation client'],
  ['supplier', 'partner', 'SUPPLIER', 'supplier posting group|vendor posting group', 'groupe comptable fournisseur|groupe de comptabilisation fournisseur'],
  ['business', 'business-groups', null, 'business posting group|business group', "groupe comptable d'activité|groupe d'activité"],
  ['product', 'product-groups', null, 'product posting group|product group', 'groupe comptable de produits|groupe de produits'],
];

const BANK_MODES: [value: string, en: string, fr: string][] = [
  ['ON_VALIDATION', 'on validation|when validated|after validation', 'à la validation|après validation'],
  ['ON_IMPORT', 'on import|when imported|at import|automatically', "à l'import|à l'importation|automatiquement"],
];

const REGIMES: [value: string, en: string, fr: string][] = [
  ['ENCAISSEMENT', 'cash basis|cash|encaissement', "à l'encaissement|sur encaissement|en encaissement|sur les encaissements"],
  ['DEBIT', 'accrual|accrual basis|invoice basis|debit', 'au débit|sur les débits|en débit'],
];

const VAT_PERIODS: [value: string, en: string, fr: string][] = [
  ['MONTHLY', 'monthly', 'en mensuel|au mensuel|en mensuelle'],
  ['QUARTERLY', 'quarterly', 'en trimestriel|au trimestriel|en trimestrielle'],
];

/** Closing steps with a button in the checklist. */
const STEPS: [key: string, writes: boolean, authority: string, en: string[], fr: string[]][] = [
  ['bank', false, READ, ['open (the) bank journal [for|from] (the) closing'], ['[ouvre|ouvrir] le journal de banque [pour|depuis] la clôture']],
  ['depreciation', true, WRITE, ['[run|post] (the) closing depreciation', '[run|post] (the) depreciation [for|of] (the) closing'],
    ['[lance|lancer|passe|passer|comptabilise|comptabiliser] les [amortissements|dotations] de (la) clôture']],
  ['stock', true, CLOSE, ['[post|record] (the) stock [change|variation]'], ['[comptabilise|comptabiliser|passe|passer] la variation de [stock|stocks]']],
  ['cutoff', false, READ, ['open (the) [cut off|cutoff] [for|of|at] (the) closing date'], ['[ouvre|ouvrir] [le cut off|les régularisations] [à|de|pour] la date de clôture']],
  ['vat', false, READ, ['open (the) vat [for|of|at] (the) closing date'], ['[ouvre|ouvrir] la tva [à|de|pour] la date de clôture']],
  ['export', false, READ, ['[export|download] (the) [closing|closing period|closed period] for (the|my) accountant'],
    ["[exporte|exporter|exportez] la clôture pour [le comptable|l'expert comptable|mon comptable]"]],
];

const MONTHS: [en: string, fr: string][] = [
  ['january', 'janvier'], ['february', 'février'], ['march', 'mars'], ['april', 'avril'], ['may', 'mai'], ['june', 'juin'],
  ['july', 'juillet'], ['august', 'août'], ['september', 'septembre'], ['october', 'octobre'], ['november', 'novembre'], ['december', 'décembre'],
];

const CUTOFF_LINES: [type: string, en: string, fr: string][] = [
  ['CCA', 'prepaid expense|cca', "charge constatée d'avance|cca"],
  ['PCA', 'deferred revenue|revenue billed in advance|prepaid revenue|pca', "produit constaté d'avance|pca"],
];

/**
 * General Ledger (/ledger), closing side: the financial statements, the posting setup, the closing
 * tab, VAT and cut-off. Opening the tabs themselves is done by the navigation and ledger commands.
 */
export function ledgerClosingCommands(): VoiceCommand[] {
  return [
    // ── Financial statements ──
    {
      id: 'ledgerClose.statements.bilan', module: MODULE, authority: READ,
      phrases: {
        en: ['[show|display|switch to] (me) (the) [bilan|assets and liabilities|actif and passif]'],
        fr: ['[passe|passer|bascule|basculer|reviens|revenir] [au|sur le] bilan'],
      },
      run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.show', 'bilan'); },
    },
    {
      id: 'ledgerClose.statements.cpc', module: MODULE, authority: READ,
      phrases: {
        en: ['[show|display|switch to] (me) (the) [cpc|cpc statement]'],
        fr: [`[passe|passer|bascule|basculer] [au|sur le] ${FR_CPC}`],
      },
      run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.show', 'cpc'); },
    },
    {
      id: 'ledgerClose.statements.bilan.year', module: MODULE, authority: READ,
      phrases: { en: [`${EN_SHOW} ${EN_BILAN} ${EN_YEAR}`], fr: [`${FR_SHOW} (moi) (le) bilan ${FR_YEAR}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.show', 'bilan', s['n']); },
    },
    {
      id: 'ledgerClose.statements.cpc.year', module: MODULE, authority: READ,
      phrases: { en: [`${EN_SHOW} ${EN_CPC} ${EN_YEAR}`], fr: [`${FR_SHOW} (moi) (le) ${FR_CPC} ${FR_YEAR}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.show', 'cpc', s['n']); },
    },
    {
      id: 'ledgerClose.statements.bilan.period', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} ${EN_BILAN} [as of|as at|at the end of] {when:period}`],
        fr: [`${FR_SHOW} (moi) (le) bilan [à fin|à la fin de|à la fin du|à la fin d|arrêté à|arrêté à fin] {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.period', 'bilan', s['when']); },
    },
    {
      id: 'ledgerClose.statements.cpc.period', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} ${EN_CPC} [for|of|over] {when:period}`],
        fr: [`${FR_SHOW} (moi) (le) ${FR_CPC} [pour|de|du|d|sur] {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.period', 'cpc', s['when']); },
    },
    {
      id: 'ledgerClose.statements.year', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} (financial) [statements|statement] ${EN_YEAR}`],
        fr: [`${FR_SHOW} (moi) (les) [états financiers|états de synthèse] ${FR_YEAR}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.year', s['n']); },
    },
    {
      id: 'ledgerClose.statements.compare.on', module: MODULE, authority: READ,
      phrases: {
        en: ['[compare|show the comparison] with (the) [prior|previous|last] year'],
        fr: ["[compare|comparer|comparez] [avec l'exercice précédent|avec l'année précédente|à l'exercice précédent|à l'année précédente]"],
      },
      run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.compare', true); },
    },
    {
      id: 'ledgerClose.statements.compare.off', module: MODULE, authority: READ,
      phrases: {
        en: ['[hide|remove|stop] (the) [comparison with the prior year|comparison with the previous year|prior year comparison|previous year comparison|prior year column|previous year column]'],
        fr: ["[masque|masquer|enlève|enlever|retire|retirer] [la comparaison avec l'exercice précédent|la comparaison|la colonne de l'exercice précédent]"],
      },
      run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.compare', false); },
    },
    ...([['bilan', EN_BILAN, 'bilan'], ['cpc', EN_CPC, FR_CPC], ['', 'financial [statements|statement]', '[états financiers|états de synthèse|état financier]']] as const)
      .flatMap(([kind, en, fr]): VoiceCommand[] => [
        {
          id: `ledgerClose.statements.excel${kind ? '.' + kind : ''}`, module: MODULE, authority: READ,
          phrases: {
            en: [`[export|download] (the) ${en} (to|as|in) (excel|xlsx)`],
            fr: [`[exporte|exporter|exportez|télécharge|télécharger] (le|les) ${fr} (en|sous|au format) (excel|xlsx)`],
          },
          run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.excel', kind || null); },
        },
        {
          id: `ledgerClose.statements.print${kind ? '.' + kind : ''}`, module: MODULE, authority: READ,
          phrases: { en: [`print (the) ${en}`], fr: [`[imprime|imprimer|imprimez] (le|les) ${fr}`] },
          run: async ctx => { await ctx.go(ROUTE, STATEMENTS); await ctx.call('ledgerClose.statements.print', kind || null); },
        },
      ]),

    // ── Posting setup ──
    ...SECTIONS.map(([key, en, fr]): VoiceCommand => ({
      id: `ledgerClose.setup.section.${key}`, module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} [${en}] (of the posting setup|in the posting setup)`],
        fr: [`${FR_SHOW} (moi) (les) [${fr}] (du paramétrage comptable)`],
      },
      run: async ctx => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.section', key); },
    })),
    {
      id: 'ledgerClose.setup.repost', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: ['[repost|re-post|post again] (the) [documents|history|past documents] (to the ledger|in the ledger)'],
        fr: ["[recomptabilise|recomptabiliser|repasse|repasser] [les documents|l'historique] (en comptabilité)"],
      },
      run: async ctx => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.repost'); },
    },
    ...BANK_MODES.map(([value, en, fr]): VoiceCommand => ({
      id: `ledgerClose.setup.bankMode.${value}`, module: MODULE, writes: true, authority: WRITE,
      phrases: {
        en: [`[post|book] (the) bank [lines|transactions] [${en}]`],
        fr: [`[comptabilise|comptabiliser|passe|passer] les [lignes|transactions|opérations] bancaires [${fr}]`],
      },
      run: async ctx => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.bankMode', value); },
    })),
    {
      id: 'ledgerClose.setup.cashAccount', module: MODULE, writes: true, authority: WRITE,
      phrases: {
        en: [`${EN_SET} (the) cash (register) (ledger|posting) account to {account}`],
        fr: [`${FR_SET} le compte (comptable) de (la) caisse [à|sur|en] {account}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.cashAccount', s['account']); },
    },
    {
      id: 'ledgerClose.setup.bankAccount', module: MODULE, writes: true, authority: WRITE,
      phrases: {
        en: [`${EN_SET} (the) (ledger|posting) account of (the) bank (account) {name} to {account}`],
        fr: [`${FR_SET} le compte comptable de la banque {name} [à|sur|en] {account}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.bankAccount', s['name'], s['account']); },
    },
    ...GROUPS.flatMap(([key, kind, side, en, fr]): VoiceCommand[] => [
      {
        id: `ledgerClose.setup.groupForm.${key}`, module: MODULE, authority: WRITE,
        phrases: {
          en: [`[create|add|new] (a|a new|new) [${en}]`],
          fr: [`[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau|nouveau) [${fr}]`],
        },
        run: async ctx => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.groupForm', kind, side); },
      },
      {
        id: `ledgerClose.setup.groupEdit.${key}`, module: MODULE, authority: WRITE,
        phrases: {
          en: [`[rename|edit] (the) [${en}] {name}`],
          fr: [`[renomme|renommer|renommez|modifie|modifier] le [${fr}] {name}`],
        },
        run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.groupEdit', kind, side, s['name']); },
      },
      {
        id: `ledgerClose.setup.groupDefault.${key}`, module: MODULE, writes: true, authority: WRITE,
        phrases: {
          en: [`[make|set] (the) [${en}] {name} (as) (the) default`],
          fr: [`${FR_SET} le [${fr}] {name} par défaut`],
        },
        run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.groupDefault', kind, side, s['name']); },
      },
      {
        id: `ledgerClose.setup.groupDelete.${key}`, module: MODULE, writes: true, authority: WRITE,
        phrases: {
          en: [`[delete|remove] (the) [${en}] {name}`],
          fr: [`[supprime|supprimer|supprimez] le [${fr}] {name}`],
        },
        run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.groupDelete', kind, side, s['name']); },
      },
    ]),
    ...GROUPS.filter(g => g[1] === 'partner').map(([key, , side, en, fr]): VoiceCommand => ({
      id: `ledgerClose.setup.groupAccount.${key}`, module: MODULE, writes: true, authority: WRITE,
      phrases: {
        en: [`${EN_SET} (the) (ledger|posting|receivable|payable) account of (the) [${en}] {name} to {account}`],
        fr: [`${FR_SET} le compte (comptable|collectif) du [${fr}] {name} [à|sur|en] {account}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, SETUP); await ctx.call('ledgerClose.setup.partnerGroupAccount', side, s['name'], s['account']); },
    })),

    // ── Closing ──
    {
      id: 'ledgerClose.closing.lock.closingDate', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`lock (the) ${EN_BOOKS} [until|up to|through|at] (the) closing date`],
        fr: [`[verrouille|verrouiller|bloque|bloquer] ${FR_BOOKS} [jusqu'à la date de clôture|à la date de clôture]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.lock', 'closingDate'); },
    },
    {
      id: 'ledgerClose.closing.lock.lastMonth', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`lock (the) ${EN_BOOKS} [until|up to|through] (the) (end of) last month`],
        fr: [`[verrouille|verrouiller|bloque|bloquer] ${FR_BOOKS} [jusqu'à la fin du mois dernier|jusqu'au mois dernier|jusqu'à fin du mois dernier]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.lock', 'lastMonth'); },
    },
    {
      id: 'ledgerClose.closing.unlock', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`unlock (the) ${EN_BOOKS}`, '[remove|clear] (the) lock date'],
        fr: [`[déverrouille|déverrouiller|débloque|débloquer] ${FR_BOOKS}`, '[enlève|enlever|supprime|supprimer] la date de verrouillage'],
      },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.unlock'); },
    },
    ...REGIMES.map(([value, en, fr]): VoiceCommand => ({
      id: `ledgerClose.closing.regime.${value}`, module: MODULE, writes: true, authority: CLOSE,
      phrases: { en: [`${EN_SET} (the) vat regime to [${en}]`], fr: [`${FR_SET} le régime de tva [${fr}]`] },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.regime', value); },
    })),
    ...VAT_PERIODS.map(([value, en, fr]): VoiceCommand => ({
      id: `ledgerClose.closing.vatPeriod.${value}`, module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`${EN_SET} (the) vat [period|declaration|return|filing] to [${en}]`],
        fr: [`${FR_SET} la [période|déclaration] de tva [${fr}]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.vatPeriod', value); },
    })),
    {
      id: 'ledgerClose.closing.period', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_SHOW} closing [checklist|steps] [for|of|at] {when:period}`],
        fr: [`${FR_SHOW} (moi) (la|les) [checklist de clôture|liste de clôture|étapes de clôture] [pour|de|du|d] {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.date', s['when']); },
    },
    ...STEPS.map(([key, writes, authority, en, fr]): VoiceCommand => ({
      id: `ledgerClose.closing.step.${key}`, module: MODULE, ...(writes ? { writes: true } : {}), authority,
      phrases: { en, fr },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.step', key); },
    })),
    {
      id: 'ledgerClose.closing.cancelStock', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`${EN_UNDO} (the) stock [change|variation] (posting|entry)`],
        fr: [`${FR_UNDO} (la comptabilisation de) la variation de [stock|stocks]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.cancelStock'); },
    },
    {
      id: 'ledgerClose.closing.closeYear', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: ['close (the) (fiscal|financial) year {n:number}'],
        fr: ["[clôture|clôturer|clôturez|ferme|fermer] [l'exercice|l'année|exercice|année] {n:number}"],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.closeYear', s['n']); },
    },
    {
      id: 'ledgerClose.closing.reopenYear', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: ['[reopen|re-open] (the) (fiscal|financial) year {n:number}'],
        fr: ["[rouvre|rouvrir|réouvre|réouvrir] [l'exercice|l'année|exercice|année] {n:number}"],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CLOSING); await ctx.call('ledgerClose.closing.reopenYear', s['n']); },
    },

    // ── VAT ──
    {
      id: 'ledgerClose.vat.period', module: MODULE, authority: READ,
      phrases: { en: [`${EN_VAT} {when:period}`], fr: [`${FR_VAT} {when:period}`] },
      run: async (ctx, s) => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.when', s['when']); },
    },
    ...MONTHS.map(([en, fr], i): VoiceCommand => ({
      id: `ledgerClose.vat.month.${i + 1}`, module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_VAT} ${en}`, `${EN_VAT} ${en} {n:number}`],
        fr: [`${FR_VAT} (mois de|mois d) ${fr}`, `${FR_VAT} (mois de|mois d) ${fr} {n:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.month', i + 1, s['n'] ?? null); },
    })),
    {
      id: 'ledgerClose.vat.quarter', module: MODULE, authority: READ,
      phrases: {
        en: [`${EN_VAT} (the) quarter {q:number}`, `${EN_VAT} (the) quarter {q:number} (of) {n:number}`],
        fr: [`${FR_VAT} (le) trimestre {q:number}`, `${FR_VAT} (le) trimestre {q:number} (de) {n:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.quarter', s['q'], s['n'] ?? null); },
    },
    {
      id: 'ledgerClose.vat.settle', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: ['[post|record|declare|settle] (the) vat (settlement|return|declaration)'],
        fr: ['[déclare|déclarer|déclarez|comptabilise|comptabiliser|liquide|liquider] (la) (liquidation de la|liquidation de|déclaration de) tva'],
      },
      run: async ctx => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.settle'); },
    },
    {
      id: 'ledgerClose.vat.cancel', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`${EN_UNDO} (the) vat [settlement|return|declaration]`],
        fr: [`${FR_UNDO} la [liquidation|déclaration] de (la) tva`],
      },
      run: async ctx => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.cancel'); },
    },
    {
      id: 'ledgerClose.vat.entry', module: MODULE, authority: READ,
      phrases: {
        en: ['[open|show|view] (me) (the) vat settlement (journal) entry'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) l'écriture de [liquidation de tva|liquidation de la tva|tva]"],
      },
      run: async ctx => { await ctx.go(ROUTE, VAT); await ctx.call('ledgerClose.vat.entry'); },
    },

    // ── Cut-off ──
    {
      id: 'ledgerClose.cutoff.period', module: MODULE, authority: READ,
      phrases: {
        en: ['[show|open|prepare|display] (me) (the) [cut off|cutoff] (proposals|entries|assistant) [for|of|at] {when:period}'],
        fr: ['[affiche|afficher|ouvre|ouvrir|prépare|préparer|montre|montrer] (moi) (les|le) [régularisations|écritures de cut off|cut off] [pour|de|du|d|à] {when:period}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CUTOFF); await ctx.call('ledgerClose.cutoff.date', s['when']); },
    },
    ...CUTOFF_LINES.map(([type, en, fr]): VoiceCommand => ({
      id: `ledgerClose.cutoff.addLine.${type}`, module: MODULE, authority: READ,
      phrases: {
        en: [`[add|new] (a|an) [${en}] (cut off|cutoff) line`],
        fr: [`[ajoute|ajouter|ajoutez] [une ligne de|une|un] [${fr}]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CUTOFF); await ctx.call('ledgerClose.cutoff.addLine', type); },
    })),
    {
      id: 'ledgerClose.cutoff.post', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: ['[post|record] (the) [cut off|cutoff] (entry|entries)'],
        fr: ['[comptabilise|comptabiliser|passe|passer] (les|le) [régularisations|écritures de cut off|cut off]'],
      },
      run: async ctx => { await ctx.go(ROUTE, CUTOFF); await ctx.call('ledgerClose.cutoff.post'); },
    },
    {
      id: 'ledgerClose.cutoff.cancel', module: MODULE, writes: true, authority: CLOSE,
      phrases: {
        en: [`${EN_UNDO} (the) (posted) [cut off|cutoff] (entry|entries)`],
        fr: [`${FR_UNDO} (les|le) [régularisations|écritures de cut off|cut off]`],
      },
      run: async ctx => { await ctx.go(ROUTE, CUTOFF); await ctx.call('ledgerClose.cutoff.cancel'); },
    },
  ];
}
