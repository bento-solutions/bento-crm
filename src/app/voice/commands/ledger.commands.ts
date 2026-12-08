import { VoiceCommand } from '../voice-parser';

const ROUTE = '/ledger';
const READ = 'LEDGER_READ';
const WRITE = 'LEDGER_WRITE';
type Query = Record<string, string | null>;
const tab = (key: string): Query => ({ tab: key === 'accounts' ? null : key });
const ACCOUNTS = tab('accounts'), ENTRIES = tab('entries'), GL = tab('ledger'), TRIAL = tab('trial'), CC = tab('cost-centers');

const EN_NEW = '[create|add|new] (a|an|a new|new)';
const FR_NEW_M = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouveau] (un|un nouveau|nouveau)';
const FR_NEW_F = '[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle|saisis|saisir] (une|une nouvelle|nouvelle)';
const EN_SHOW = '[show|open|display|filter] (me) (the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|ouvre|ouvrir|filtre|filtrer] (moi)';
const EN_FIND = '[search|find|look for] (for)';
const FR_FIND = '[cherche|chercher|recherche|rechercher|trouve|trouver]';
const EN_SINCE = '[for|from|of|in|during|since]';
const FR_SINCE = '[pour|de|du|des|sur|depuis|pendant]';
const EN_ACCOUNT = '(ledger|general ledger|accounting) account (number|no)';
const FR_ACCOUNT = '(le) compte (comptable) (numéro|no)';
const EN_ENTRY = '[journal entry|ledger entry|accounting entry]';
const FR_ENTRY = '[écriture|écriture comptable|écriture manuelle]';
const EN_CC = 'cost [center|centre]';
const FR_CC = 'centre de [coût|coûts]';
const FR_BALANCE = '(la) [balance générale|balance]';

/** Tabs of /ledger the navigation commands do not open already (they open every other one). */
const TABS: [key: string, en: string, fr: string][] = [
  ['statements', 'financial statements|balance sheet|income statement|profit and loss', 'états financiers|états de synthèse|bilan|compte de produits et charges|cpc'],
];

/**
 * General Ledger (/ledger): the page's export, and the chart of accounts, journal entries, general
 * ledger, trial balance and cost centers tabs. The tabs themselves, and "show the general ledger /
 * the journal entries for last month", are navigation commands.
 */
export function ledgerCommands(): VoiceCommand[] {
  return [
    // ── The page ──
    {
      id: 'ledger.export', module: 'ledger', authority: READ,
      phrases: {
        en: ['[export|download] (the) (books|ledger|general ledger|accounting|accounts) for (the|my) accountant', 'open (the) [accountant export|export for the accountant|export for accountant]'],
        fr: ["[exporte|exporter|exportez|télécharge|télécharger] (la comptabilité|les livres|le grand livre) pour [le comptable|l'expert comptable|mon comptable]", "[ouvre|ouvrir] [l'export comptable|l'export pour le comptable]"],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('ledger.export'); },
    },
    ...TABS.map(([key, en, fr]): VoiceCommand => ({
      id: `ledger.tab.${key}`, module: 'ledger', authority: READ, target: { route: ROUTE, tab: key },
      phrases: {
        en: [`[open|show|go to|display|switch to] (me) (the) [${en}] (tab|page)`],
        fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur] (moi) (les|le|l'onglet) [${fr}]`],
      },
      run: ctx => ctx.go(ROUTE, tab(key)),
    })),

    // ── Chart of accounts ──
    {
      id: 'ledger.accounts.create', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`${EN_NEW} ${EN_ACCOUNT} {code:number} {name}`],
        fr: [`${FR_NEW_M} compte (comptable) (numéro|no) {code:number} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.create', String(s['code']), s['name']); },
    },
    {
      id: 'ledger.accounts.form', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`${EN_NEW} [ledger account|general ledger account|accounting account|account in the chart of accounts]`, 'open (the) (new) ledger account form'],
        fr: [`${FR_NEW_M} [compte comptable|compte au plan comptable|compte dans le plan comptable]`],
      },
      run: async ctx => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.form'); },
    },
    {
      id: 'ledger.accounts.rename', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`rename (the) ${EN_ACCOUNT} {code:number} (to|as) {name}`],
        fr: [`[renomme|renommer|renommez] ${FR_ACCOUNT} {code:number} (en) {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.rename', String(s['code']), s['name']); },
    },
    {
      id: 'ledger.accounts.deactivate', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[deactivate|disable] (the) ${EN_ACCOUNT} {code:number}`],
        fr: [`[désactive|désactiver|désactivez] ${FR_ACCOUNT} {code:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.active', String(s['code']), false); },
    },
    {
      id: 'ledger.accounts.reactivate', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[reactivate|activate|enable] (the) ${EN_ACCOUNT} {code:number}`],
        fr: [`[réactive|réactiver|réactivez|active|activer|activez] ${FR_ACCOUNT} {code:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.active', String(s['code']), true); },
    },
    {
      id: 'ledger.accounts.delete', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[delete|remove] (the) ${EN_ACCOUNT} {code:number}`],
        fr: [`[supprime|supprimer|supprimez|efface|effacer] ${FR_ACCOUNT} {code:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.delete', String(s['code'])); },
    },
    {
      id: 'ledger.accounts.search', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_FIND} {query} in (the) [chart of accounts|ledger accounts]`, `${EN_FIND} (the) ledger account {query}`],
        fr: [`${FR_FIND} {query} dans [le plan comptable|les comptes comptables]`, `${FR_FIND} le compte comptable {query}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.search', s['query']); },
    },
    {
      id: 'ledger.accounts.class', module: 'ledger', authority: READ,
      phrases: {
        en: [`[show|list|display|filter] (me) (the) [accounts|ledger accounts|chart of accounts] [of|in|for|to|by] class {n:number}`],
        fr: [`[affiche|afficher|montre|montrer|liste|lister|filtre|filtrer] (moi) [les comptes|le plan comptable] [de la classe|de classe|sur la classe|par classe] {n:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.class', s['n']); },
    },
    {
      id: 'ledger.accounts.inactive.show', module: 'ledger', authority: READ,
      phrases: {
        en: ['[show|include|display] (the) inactive (ledger) accounts'],
        fr: ['[affiche|afficher|montre|montrer|inclus|inclure] les comptes (comptables) inactifs'],
      },
      run: async ctx => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.inactive', true); },
    },
    {
      id: 'ledger.accounts.inactive.hide', module: 'ledger', authority: READ,
      phrases: {
        en: ['[hide|exclude] (the) inactive (ledger) accounts'],
        fr: ['[masque|masquer|cache|cacher|exclus|exclure] les comptes (comptables) inactifs'],
      },
      run: async ctx => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.inactive', false); },
    },
    {
      id: 'ledger.accounts.clear', module: 'ledger', authority: READ,
      phrases: {
        en: ['[reset|clear] (the) chart of accounts (filters|filter)', '[reset|clear] (the) ledger account [filters|filter]'],
        fr: ['[réinitialise|réinitialiser|efface|effacer] (les filtres du|le filtre du) plan comptable'],
      },
      run: async ctx => { await ctx.go(ROUTE, ACCOUNTS); await ctx.call('ledger.accounts.clear'); },
    },

    // ── Journal entries ──
    {
      id: 'ledger.entries.new.described', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`[create|add|new|start|record] (a|a new|new) (manual) ${EN_ENTRY} [for|described as|with description|with the description|labelled|labeled] {text}`],
        fr: [`${FR_NEW_F} ${FR_ENTRY} [pour|avec le libellé|avec la description|libellée|intitulée] {text}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.new', s['text']); },
    },
    {
      id: 'ledger.entries.new', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`[create|add|new|start|record] (a|a new|new) (manual) ${EN_ENTRY}`, 'open (the) (new) journal entry form'],
        fr: [`${FR_NEW_F} ${FR_ENTRY}`],
      },
      run: async ctx => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.new'); },
    },
    {
      id: 'ledger.entries.addLine', module: 'ledger', authority: WRITE,
      phrases: {
        en: ['add (a|another|a new) [entry line|line to the entry|line to the journal entry|line to this entry]'],
        fr: ["[ajoute|ajouter|ajoutez] (une|une autre|une nouvelle) [ligne d'écriture|ligne à l'écriture|ligne à cette écriture]"],
      },
      run: ctx => ctx.call('ledger.entries.addLine'),
    },
    {
      id: 'ledger.entries.post', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: ['post (the|this) (new|manual) (journal|ledger) entry'],
        fr: ["[comptabilise|comptabiliser|comptabilisez|valide|valider|validez|enregistre|enregistrer] [l'écriture|cette écriture|la nouvelle écriture]"],
      },
      run: ctx => ctx.call('ledger.entries.post'),
    },
    {
      id: 'ledger.entries.cancel', module: 'ledger', authority: WRITE,
      phrases: {
        en: ['[cancel|discard] (the|this) (new|manual) (journal|ledger) [entry|entry form|reversal]'],
        fr: ["[annule|annuler|annulez|abandonne|abandonner] [la saisie de l'écriture|la nouvelle écriture|l'extourne]"],
      },
      run: ctx => ctx.call('ledger.entries.cancel'),
    },
    {
      id: 'ledger.entries.open', module: 'ledger', authority: READ,
      phrases: {
        en: [`[open|show|view|find|display] (me) (the) ${EN_ENTRY} (number|no) {number}`],
        fr: ["[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer|trouve|trouver] (moi) [l'écriture|écriture] (comptable) (numéro|no) {number}"],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.open', s['number']); },
    },
    {
      id: 'ledger.entries.close', module: 'ledger', authority: READ,
      phrases: {
        en: ['close (the|this) (journal|ledger) entry (panel)'],
        fr: ["[ferme|fermer|fermez] [l'écriture|cette écriture|le panneau de l'écriture]"],
      },
      run: ctx => ctx.call('ledger.entries.close'),
    },
    {
      id: 'ledger.entries.linked', module: 'ledger', authority: READ,
      phrases: {
        en: ['[open|show] (the) [reversal entry|original entry|reversing entry|reversed entry]'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer] [l'écriture d'extourne|l'écriture d'origine|l'écriture originale|l'écriture extournée]"],
      },
      run: ctx => ctx.call('ledger.entries.openLinked'),
    },
    {
      id: 'ledger.entries.reverse', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`reverse (the) ${EN_ENTRY} (number|no) {number}`],
        fr: ["[extourne|extourner|extournez|contrepasse|contrepasser|contrepassez] [l'écriture|écriture] (comptable) (numéro|no) {number}"],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.reverse', s['number']); },
    },
    {
      id: 'ledger.entries.reverse.open', module: 'ledger', authority: WRITE,
      phrases: {
        en: ['reverse [this|the open|the current] (journal|ledger) entry'],
        fr: ["[extourne|extourner|extournez|contrepasse|contrepasser|contrepassez] [cette écriture|l'écriture ouverte|l'écriture affichée]"],
      },
      run: ctx => ctx.call('ledger.entries.reverse'),
    },
    {
      id: 'ledger.entries.reverse.confirm', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: ['[confirm|post|save] (the|this) reversal'],
        fr: ["[confirme|confirmer|confirmez|valide|valider|validez|comptabilise|comptabiliser] [l'extourne|la contrepassation]"],
      },
      run: ctx => ctx.call('ledger.entries.reverse.confirm'),
    },
    {
      id: 'ledger.entries.journal', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (journal) entries [of|in|for|from] (the) journal {name}`],
        fr: [`${FR_SHOW} (les) écritures (comptables) [du journal|de journal|dans le journal] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.journal', s['name']); },
    },
    {
      id: 'ledger.entries.account', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (journal) entries [of|on|for] (the) (ledger) account {account}`],
        fr: [`${FR_SHOW} (les) écritures (comptables) [du compte|sur le compte|pour le compte] {account}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.account', s['account']); },
    },
    {
      id: 'ledger.entries.search', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_FIND} {query} in (the) [journal entries|ledger entries|accounting entries]`],
        fr: [`${FR_FIND} {query} dans les écritures (comptables)`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.search', s['query']); },
    },
    {
      id: 'ledger.entries.reset', module: 'ledger', authority: READ,
      phrases: {
        en: ['[reset|clear] (the) [journal entries|journal entry|ledger entries] [filters|filter]'],
        fr: ['[réinitialise|réinitialiser|efface|effacer] [les filtres des écritures|le filtre des écritures]'],
      },
      run: async ctx => { await ctx.go(ROUTE, ENTRIES); await ctx.call('ledger.entries.reset'); },
    },

    // ── General ledger (grand livre) ──
    {
      id: 'ledger.gl.account.period', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (general) ledger [of|for|on] (the) account {account} ${EN_SINCE} {when:period}`],
        fr: [`${FR_SHOW} (le) grand livre [du compte|pour le compte|sur le compte] {account} ${FR_SINCE} {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.account', s['account'], s['when']); },
    },
    {
      id: 'ledger.gl.account', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (general) ledger [of|for|on] (the) account {account}`],
        fr: [`${FR_SHOW} (le) grand livre [du compte|pour le compte|sur le compte] {account}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.account', s['account']); },
    },
    {
      id: 'ledger.gl.range', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (general) ledger [of|for|from|on] accounts {from:number} [to|through|until] {to:number}`],
        fr: [`${FR_SHOW} (le) grand livre [des comptes|pour les comptes|sur les comptes] {from:number} [à|a|au|jusqu'à] {to:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.range', s['from'], s['to']); },
    },
    {
      id: 'ledger.gl.partner', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (general) ledger [of|for|by] (the) [partner|customer|client|supplier|vendor] {name}`],
        fr: [`${FR_SHOW} (le) grand livre [du|de la|pour le|par] [partenaire|client|fournisseur] {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.partner', s['name']); },
    },
    {
      id: 'ledger.gl.costCenter', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} (general) ledger [of|for|by] (the) ${EN_CC} {name}`],
        fr: [`${FR_SHOW} (le) grand livre [du|pour le|par] ${FR_CC} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.costCenter', s['name']); },
    },
    {
      id: 'ledger.gl.reset', module: 'ledger', authority: READ,
      phrases: {
        en: ['[reset|clear] (the) general ledger (filters|filter)'],
        fr: ['[réinitialise|réinitialiser|efface|effacer] (les filtres du|le filtre du|le) grand livre'],
      },
      run: async ctx => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.reset'); },
    },
    {
      id: 'ledger.gl.export', module: 'ledger', authority: READ,
      phrases: {
        en: ['[export|download] (the) general ledger (as|to|in) (a) (csv) (file)'],
        fr: ['[exporte|exporter|exportez|télécharge|télécharger] (le) grand livre (en|au format) (csv)'],
      },
      run: async ctx => { await ctx.go(ROUTE, GL); await ctx.call('ledger.gl.export'); },
    },

    // ── Trial balance (balance générale) ──
    {
      id: 'ledger.trial.period', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} trial balance ${EN_SINCE} {when:period}`],
        fr: [`${FR_SHOW} ${FR_BALANCE} ${FR_SINCE} {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, TRIAL); await ctx.call('ledger.trial.period', s['when']); },
    },
    {
      id: 'ledger.trial.class', module: 'ledger', authority: READ,
      phrases: {
        en: [`${EN_SHOW} trial balance [of|for|by|to|on] class {n:number}`],
        fr: [`${FR_SHOW} ${FR_BALANCE} [de la classe|de classe|par classe|sur la classe] {n:number}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, TRIAL); await ctx.call('ledger.trial.class', s['n']); },
    },
    {
      id: 'ledger.trial.reset', module: 'ledger', authority: READ,
      phrases: {
        en: ['[reset|clear] (the) trial balance (filters|filter)'],
        fr: [`[réinitialise|réinitialiser|efface|effacer] (les filtres de|le filtre de) ${FR_BALANCE}`],
      },
      run: async ctx => { await ctx.go(ROUTE, TRIAL); await ctx.call('ledger.trial.reset'); },
    },
    {
      id: 'ledger.trial.export', module: 'ledger', authority: READ,
      phrases: {
        en: ['[export|download] (the) trial balance (as|to|in) (a) (csv) (file)'],
        fr: [`[exporte|exporter|exportez|télécharge|télécharger] ${FR_BALANCE} (en|au format) (csv)`],
      },
      run: async ctx => { await ctx.go(ROUTE, TRIAL); await ctx.call('ledger.trial.export'); },
    },

    // ── Cost centers ──
    {
      id: 'ledger.cc.create', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`${EN_NEW} ${EN_CC} (with code|code|coded) {code} [called|named] {label}`],
        fr: [`${FR_NEW_M} ${FR_CC} (avec le code|code|de code) {code} [appelé|nommé|intitulé] {label}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.create', s['code'], s['label']); },
    },
    {
      id: 'ledger.cc.form', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`${EN_NEW} ${EN_CC}`, `open (the) (new) ${EN_CC} form`],
        fr: [`${FR_NEW_M} ${FR_CC}`],
      },
      run: async ctx => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.form'); },
    },
    {
      id: 'ledger.cc.rename', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`rename (the) ${EN_CC} {center} [to|as] {label}`],
        fr: [`[renomme|renommer|renommez] (le) ${FR_CC} {center} en {label}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.rename', s['center'], s['label']); },
    },
    {
      id: 'ledger.cc.edit', module: 'ledger', authority: WRITE,
      phrases: {
        en: [`[edit|modify] (the) ${EN_CC} {name}`],
        fr: [`[modifie|modifier|modifiez|édite|éditer] (le) ${FR_CC} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.edit', s['name']); },
    },
    {
      id: 'ledger.cc.deactivate', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[deactivate|disable] (the) ${EN_CC} {name}`],
        fr: [`[désactive|désactiver|désactivez] (le) ${FR_CC} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.active', s['name'], false); },
    },
    {
      id: 'ledger.cc.reactivate', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[reactivate|activate|enable] (the) ${EN_CC} {name}`],
        fr: [`[réactive|réactiver|réactivez|active|activer|activez] (le) ${FR_CC} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.active', s['name'], true); },
    },
    {
      id: 'ledger.cc.delete', module: 'ledger', writes: true, authority: WRITE,
      phrases: {
        en: [`[delete|remove] (the) ${EN_CC} {name}`],
        fr: [`[supprime|supprimer|supprimez|efface|effacer] (le) ${FR_CC} {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.delete', s['name']); },
    },
    {
      id: 'ledger.cc.inactive.show', module: 'ledger', authority: READ,
      phrases: {
        en: ['[show|include|display] (the) inactive cost [centers|centres]'],
        fr: ['[affiche|afficher|montre|montrer|inclus|inclure] les centres de [coût|coûts] inactifs'],
      },
      run: async ctx => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.inactive', true); },
    },
    {
      id: 'ledger.cc.inactive.hide', module: 'ledger', authority: READ,
      phrases: {
        en: ['[hide|exclude] (the) inactive cost [centers|centres]'],
        fr: ['[masque|masquer|cache|cacher|exclus|exclure] les centres de [coût|coûts] inactifs'],
      },
      run: async ctx => { await ctx.go(ROUTE, CC); await ctx.call('ledger.cc.inactive', false); },
    },
  ];
}
