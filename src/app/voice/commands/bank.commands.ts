import { VoiceCommand } from '../voice-parser';

const WRITE = 'PAYMENTS_WRITE';
const READ = 'PAYMENTS_READ';
const tab = (key: string): Record<string, string | null> => ({ tab: key === 'cash' ? null : key });

const EN_SHOW = '[show|list|display|filter] (me) (the|all|all the)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi) (les|toutes les)';
const EN_LINES = '(bank) [transactions|lines]';
const FR_LINES = '[transactions|lignes|opérations] (bancaires)';
const EN_SINCE = '[for|from|of|in|during|since]';
const FR_SINCE = '[pour|de|du|des|sur|depuis|pendant]';

/** Tabs of /bank the navigation commands do not open already (they open the journal and the cash register). */
const TABS: [key: string, en: string, fr: string][] = [
  ['cash', 'cash position|cash forecast|bank cash position', 'position de trésorerie|prévision de trésorerie|trésorerie bancaire'],
  ['transactions', 'bank transactions|bank lines|statement lines', 'transactions bancaires|lignes bancaires|lignes de relevé|opérations bancaires'],
  ['accounts', 'bank account list|list of bank accounts|statement history|bank statements', 'liste des comptes bancaires|historique des relevés|relevés bancaires'],
  ['rules', 'bank rules|matching rules|categorization rules|categorisation rules', 'règles bancaires|règles de rapprochement|règles de catégorisation'],
];

const STATUSES: [value: string, en: string[], fr: string][] = [
  ['UNMATCHED', [`${EN_SHOW} [unmatched|unreconciled] ${EN_LINES}`, `${EN_SHOW} ${EN_LINES} to [reconcile|match]`], 'non rapprochées|à rapprocher'],
  ['MATCHED', [`${EN_SHOW} [matched|reconciled] ${EN_LINES}`], 'rapprochées'],
  ['IGNORED', [`${EN_SHOW} ignored ${EN_LINES}`], 'ignorées'],
];
const DIRECTIONS: [value: 'IN' | 'OUT', en: string, fr: string][] = [
  ['IN', 'incoming|money in|inflow', 'entrantes|en entrée|créditrices'],
  ['OUT', 'outgoing|money out|outflow', 'sortantes|en sortie|débitrices'],
];
const JOURNAL: [value: string, en: string, fr: string][] = [
  ['TO_VALIDATE', `[show|list|display] (me) (the) [bank lines|lines|bank journal lines] [to validate|waiting for validation|awaiting validation]`,
    `[affiche|afficher|montre|montrer|liste|lister] (moi) (les) [lignes|lignes bancaires|lignes du journal de banque] [à valider|en attente de validation]`],
  ['VALIDATED', `[show|list|display] (me) (the) validated [bank lines|lines|bank journal lines]`,
    `[affiche|afficher|montre|montrer|liste|lister] (moi) (les) [lignes|lignes bancaires|lignes du journal de banque] validées`],
];
const CASH_KINDS: [value: 'IN' | 'OUT', en: string, fr: string][] = [
  ['IN', 'cash receipt|cash in', 'entrée de caisse|recette de caisse'],
  ['OUT', 'cash payment|cash out|cash expense', 'sortie de caisse|dépense de caisse'],
];

/** Bank (/bank): cash position, statement lines and their reconciliation, bank journal, cash register, accounts, rules. */
export function bankCommands(): VoiceCommand[] {
  return [
    ...TABS.map(([key, en, fr]): VoiceCommand => ({
      id: `bank.tab.${key}`, module: 'bank', authority: READ, target: { route: '/bank', tab: key },
      phrases: {
        en: [`[open|show|go to|display|switch to] (me) (the) [${en}] (tab|page)`],
        fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur|va à|aller à] (moi) (l'onglet) (la|le|les) [${fr}]`],
      },
      run: ctx => ctx.go('/bank', tab(key)),
    })),

    // Transactions: filters.
    ...STATUSES.map(([value, en, fr]): VoiceCommand => ({
      id: `bank.tx.status.${value}`, module: 'bank', authority: READ,
      phrases: { en, fr: [`${FR_SHOW} ${FR_LINES} [${fr}]`] },
      run: async ctx => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.status', value); },
    })),
    {
      id: 'bank.tx.uncategorized', module: 'bank', authority: READ,
      phrases: {
        en: [`${EN_SHOW} [uncategorized|uncategorised] ${EN_LINES}`, `${EN_SHOW} ${EN_LINES} [without a category|without category|with no category]`],
        fr: [`${FR_SHOW} ${FR_LINES} [sans catégorie|non catégorisées]`],
      },
      run: async ctx => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.uncategorized'); },
    },
    {
      id: 'bank.tx.category', module: 'bank', authority: READ,
      phrases: {
        en: [`${EN_SHOW} ${EN_LINES} [in|of|with] (the) category {name}`],
        fr: [`${FR_SHOW} ${FR_LINES} [de la catégorie|de catégorie|dans la catégorie] {name}`],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.category', s['name']); },
    },
    ...DIRECTIONS.map(([value, en, fr]): VoiceCommand => ({
      id: `bank.tx.direction.${value}`, module: 'bank', authority: READ,
      phrases: { en: [`${EN_SHOW} [${en}] ${EN_LINES}`], fr: [`${FR_SHOW} ${FR_LINES} [${fr}]`] },
      run: async ctx => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.direction', value); },
    })),
    {
      id: 'bank.tx.period', module: 'bank', authority: READ,
      phrases: {
        en: [`${EN_SHOW} [bank transactions|bank lines|statement lines] ${EN_SINCE} {when:period}`],
        fr: [`${FR_SHOW} [transactions bancaires|lignes bancaires|lignes de relevé|opérations bancaires] ${FR_SINCE} {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.period', s['when']); },
    },
    {
      id: 'bank.tx.account', module: 'bank', authority: READ,
      phrases: {
        en: [`${EN_SHOW} ${EN_LINES} [of|for|on] (the) (bank) account {name}`],
        fr: [`${FR_SHOW} ${FR_LINES} [du compte|sur le compte|pour le compte] {name}`],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.account', s['name']); },
    },
    {
      id: 'bank.tx.search', module: 'bank', authority: READ,
      phrases: {
        en: ['[search|find|look for] (for) {query} in (the) [bank transactions|bank lines|statement lines]'],
        fr: ['[cherche|chercher|recherche|rechercher|trouve|trouver] {query} dans les [transactions bancaires|lignes bancaires|lignes de relevé|opérations bancaires]'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.search', s['query']); },
    },
    {
      id: 'bank.tx.clear', module: 'bank', authority: READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all|all the) [bank|bank line|bank transaction] [filters|filter]'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les|tous les) filtres [bancaires|des transactions bancaires|des lignes bancaires]'],
      },
      run: async ctx => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.clear'); },
    },
    {
      id: 'bank.tx.categorizeAll', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[categorize|categorise] (all) (the) (uncategorized|uncategorised) (bank) [lines|transactions]'],
        fr: ['[catégorise|catégoriser|catégorisez] (toutes) (les) [lignes|transactions|opérations] (bancaires) (sans catégorie)'],
      },
      run: async ctx => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.categorizeAll'); },
    },

    // Transactions: one line and its side panel.
    {
      id: 'bank.tx.open', module: 'bank', authority: READ,
      phrases: {
        en: ['[open|show|view] (me) (the) [bank line|bank transaction|statement line] {title}'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (la) [ligne bancaire|transaction bancaire|ligne de relevé|opération bancaire] {title}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('transactions')); await ctx.call('bank.tx.open', s['title']); },
    },
    {
      id: 'bank.tx.close', module: 'bank', authority: READ,
      phrases: {
        en: ['close (the) [bank line|bank transaction|statement line|line panel]'],
        fr: ['[ferme|fermer|fermez] (la|le) [ligne bancaire|transaction bancaire|ligne de relevé|panneau de la ligne]'],
      },
      run: ctx => ctx.call('bank.tx.close'),
    },
    {
      id: 'bank.tx.match', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[match|reconcile] [this|the open|the current] (bank) [line|transaction] (with|to) (the) (first|best|suggested) (suggestion|match|candidate)'],
        fr: ['[rapproche|rapprocher|rapprochez] [cette|la] [ligne|transaction|opération] (bancaire) (avec) (la) (première|meilleure) (suggestion|proposition)'],
      },
      run: ctx => ctx.call('bank.tx.match'),
    },
    {
      id: 'bank.tx.matchAdvance', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[match|record|reconcile] [this|the open|the current] (bank) [line|transaction] as (an) advance [from|to|for] {name}'],
        fr: ['[rapproche|rapprocher|rapprochez|enregistre|enregistrer] [cette|la] [ligne|transaction|opération] (bancaire) [comme|en] (une) avance [de|du|à|au|pour] {name}'],
      },
      run: (ctx, s) => ctx.call('bank.tx.matchAdvance', s['name']),
    },
    {
      id: 'bank.tx.unmatch', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[unmatch|unreconcile] [this|the open|the current] (bank) [line|transaction]', '[remove|undo|cancel] (the) [match|reconciliation] [of|on] [this|the] (bank) [line|transaction]'],
        fr: ['[annule|annuler|annulez|supprime|supprimer|retire|retirer] le rapprochement (de) (cette|la) (ligne|transaction|opération) (bancaire)'],
      },
      run: ctx => ctx.call('bank.tx.unmatch'),
    },
    {
      id: 'bank.tx.ignore', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['ignore [this|the open|the current] (bank) [line|transaction]'],
        fr: ['[ignore|ignorer|ignorez] [cette|la] [ligne|transaction|opération] (bancaire)'],
      },
      run: ctx => ctx.call('bank.tx.ignore'),
    },
    {
      id: 'bank.tx.restore', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['restore [this|the open|the current] (bank|ignored) [line|transaction]'],
        fr: ['[restaure|restaurer|restaurez|rétablis|rétablir] [cette|la] [ligne|transaction|opération] (bancaire|ignorée)'],
      },
      run: ctx => ctx.call('bank.tx.restore'),
    },
    {
      id: 'bank.tx.setCategory', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[categorize|categorise|classify] [this|the open|the current] (bank) [line|transaction] [as|in|under] (the) (category) {name}',
          '[set|change] (the) category of [this|the open|the current] (bank) [line|transaction] to {name}'],
        fr: ['[catégorise|catégoriser|catégorisez|classe|classer|classez] [cette|la] [ligne|transaction|opération] (bancaire) [en|dans|comme|dans la catégorie|en catégorie] {name}'],
      },
      run: (ctx, s) => ctx.call('bank.tx.setCategory', s['name']),
    },

    // Bank journal: validation.
    ...JOURNAL.map(([value, en, fr]): VoiceCommand => ({
      id: `bank.journal.status.${value}`, module: 'bank', authority: READ,
      phrases: { en: [en], fr: [fr] },
      run: async ctx => { await ctx.go('/bank', tab('journal')); await ctx.call('bank.journal.status', value); },
    })),
    {
      id: 'bank.journal.account', module: 'bank', authority: READ,
      phrases: {
        en: ['[show|open|display] (me) (the) bank journal [of|for|on] (the) (bank) account {name}'],
        fr: ['[affiche|afficher|ouvre|ouvrir|montre|montrer] (moi) le journal de banque [du compte|pour le compte|sur le compte] {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('journal')); await ctx.call('bank.journal.account', s['name']); },
    },
    {
      id: 'bank.journal.selectAll', module: 'bank', authority: WRITE,
      phrases: {
        en: ['select all (the) (bank) (journal) lines (to validate)'],
        fr: ['[sélectionne|sélectionner|sélectionnez] toutes les lignes (bancaires) (du journal) (à valider)'],
      },
      run: async ctx => { await ctx.go('/bank', tab('journal')); await ctx.call('bank.journal.selectAll'); },
    },
    {
      id: 'bank.journal.validateSelected', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['validate (the) [selected lines|selected bank lines|selection]'],
        fr: ['[valide|valider|validez] [les lignes sélectionnées|les lignes bancaires sélectionnées|la sélection]'],
      },
      run: ctx => ctx.call('bank.journal.validateSelected'),
    },
    {
      id: 'bank.journal.validateUpTo', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['validate [all|every] (the) (bank) [lines|line] (up to|until) (today|date|the date)'],
        fr: ["[valide|valider|validez] toutes les lignes (bancaires) (jusqu'à aujourd'hui|jusqu'à la date|à ce jour)"],
      },
      run: async ctx => { await ctx.go('/bank', tab('journal')); await ctx.call('bank.journal.validateUpTo'); },
    },

    // Cash register.
    {
      id: 'bank.register.new', module: 'bank', authority: WRITE,
      phrases: {
        en: ['[new|add|create|record] (a|a new) [cash movement|cash register entry|cash entry|cash register movement]'],
        fr: ['[nouveau|nouvelle|ajoute|ajouter|crée|créer|enregistre|enregistrer] (un|une|un nouveau|une nouvelle) [mouvement de caisse|écriture de caisse|opération de caisse]'],
      },
      run: async ctx => { await ctx.go('/bank', tab('register')); await ctx.call('bank.register.new'); },
    },
    ...CASH_KINDS.map(([value, en, fr]): VoiceCommand => ({
      // Opens the form filled in; the user checks it and posts the movement.
      id: `bank.register.new.${value}`, module: 'bank', authority: WRITE,
      phrases: {
        en: [`[record|add|enter|new] (a) [${en}] of {n:number} (dirhams|dirham|mad|dh) for {text}`],
        fr: [`[enregistre|enregistrer|ajoute|ajouter|saisis|saisir|nouvelle] (une) [${fr}] de {n:number} (dirhams|dirham|mad|dh) pour {text}`],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('register')); await ctx.call('bank.register.new', value, s['n'], s['text']); },
    })),
    {
      id: 'bank.register.period', module: 'bank', authority: READ,
      phrases: {
        en: [`[show|list|display] (me) (the|all the) [cash movements|cash register movements|cash register entries] ${EN_SINCE} {when:period}`],
        fr: [`[affiche|afficher|montre|montrer|liste|lister] (moi) (les|tous les) [mouvements de caisse|écritures de caisse] ${FR_SINCE} {when:period}`],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('register')); await ctx.call('bank.register.period', s['when']); },
    },

    // Bank accounts and statements.
    {
      id: 'bank.accounts.add', module: 'bank', authority: WRITE,
      phrases: {
        en: ['[add|create|new] (a|a new) bank account', '[add|create|new] (a|a new) bank account {name}'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) compte bancaire', '[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) compte bancaire {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('accounts')); await ctx.call('bank.accounts.add', s['name']); },
    },
    {
      id: 'bank.accounts.edit', module: 'bank', authority: WRITE,
      phrases: {
        en: ['[edit|modify] (the) bank account {name}'],
        fr: ['[modifie|modifier|modifiez|édite|éditer] (le) compte bancaire {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('accounts')); await ctx.call('bank.accounts.edit', s['name']); },
    },
    {
      id: 'bank.accounts.delete', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[delete|remove] (the) bank account {name}'],
        fr: ['[supprime|supprimer|supprimez|efface|effacer] (le) compte bancaire {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('accounts')); await ctx.call('bank.accounts.delete', s['name']); },
    },
    {
      // Opens the import dialog; the user picks the file.
      id: 'bank.accounts.import', module: 'bank', authority: WRITE,
      phrases: {
        en: ['[import|upload] (a|the) (bank) statement (file)', '[import|upload] (a|the) (bank) statement [for|into|to|on] (the) (bank) (account) {name}'],
        fr: ['[importe|importer|importez] (un|le) relevé (bancaire)', '[importe|importer|importez] (un|le) relevé (bancaire) [pour|sur|dans] (le compte) {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('accounts')); await ctx.call('bank.accounts.import', s['name']); },
    },
    {
      id: 'bank.accounts.statements', module: 'bank', authority: READ,
      phrases: {
        en: ['[show|list|display] (me) (the) (imported) (bank) statements [of|for] (the) (bank) account {name}'],
        fr: ['[affiche|afficher|montre|montrer|liste|lister] (moi) (les) relevés (bancaires) (importés) [du compte|pour le compte] {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('accounts')); await ctx.call('bank.accounts.statements', s['name']); },
    },

    // Categorization rules.
    {
      id: 'bank.rules.add', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[create|add|new] (a) (bank|matching|categorization|categorisation) rule (for|when) (lines|labels|the label) [containing|contains|with] {text} [in|to|as|with] (the) category {name}'],
        fr: ['[crée|créer|créez|ajoute|ajouter|nouvelle] (une) règle (bancaire|de rapprochement|de catégorisation) (pour) (les lignes|les libellés) [contenant|qui contiennent|avec] {text} [en|dans la|vers la|avec la] catégorie {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('rules')); await ctx.call('bank.rules.add', s['text'], s['name']); },
    },
    {
      id: 'bank.rules.delete', module: 'bank', writes: true, authority: WRITE,
      phrases: {
        en: ['[delete|remove] (the) [bank|matching|categorization|categorisation] rule {text}'],
        fr: ['[supprime|supprimer|supprimez|efface|effacer] (la) règle [bancaire|de rapprochement|de catégorisation] {text}'],
      },
      run: async (ctx, s) => { await ctx.go('/bank', tab('rules')); await ctx.call('bank.rules.delete', s['text']); },
    },
  ];
}
