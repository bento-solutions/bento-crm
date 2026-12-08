import { VoiceCommand } from '../voice-parser';

// ── Fixed assets (/assets) ──
const ASSET_READ = 'LEDGER_READ';
const ASSET_WRITE = 'LEDGER_WRITE';
const EN_ASSET = '(fixed) asset';
const FR_ASSET = "[l'immobilisation|immobilisation]";
const EN_THIS_ASSET = '[this|the open|the current] (fixed) asset';
const FR_THIS_ASSET = '[cette|la présente] immobilisation';
const EN_REGISTER = '[fixed asset register|asset register|assets register|depreciation table]';
const FR_REGISTER = '[registre des immobilisations|tableau des immobilisations|tableau des amortissements]';
const EN_SHOW = '[show|list|display|filter] (me)';
const FR_SHOW = '[affiche|afficher|affichez|montre|montrer|montrez|liste|lister|filtre|filtrer] (moi)';
const FR_OPEN = '[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer] (moi)';

const ASSET_STATUSES: [value: string, en: string, fr: string][] = [
  ['ACTIVE', 'active|in use', 'actives|en service'],
  ['FULLY_DEPRECIATED', 'fully depreciated|fully amortized|fully amortised', 'totalement amorties|entièrement amorties|complètement amorties'],
  ['DISPOSED', 'disposed|sold|retired', 'cédées|sorties|vendues'],
];

function assetCommands(): VoiceCommand[] {
  const onAsset = (id: string, extra: Partial<VoiceCommand>, en: string, fr: string): VoiceCommand[] => [
    {
      id: `assets.${id}`, module: 'assets', authority: ASSET_WRITE, ...extra,
      phrases: { en: [`[${en}] (the) ${EN_ASSET} {name}`], fr: [`[${fr}] ${FR_ASSET} {name}`] },
      run: async (ctx, s) => { await ctx.go('/assets'); await ctx.call(`assets.${id}`, s['name']); },
    },
    {
      id: `assets.${id}.current`, module: 'assets', authority: ASSET_WRITE, ...extra,
      phrases: { en: [`[${en}] ${EN_THIS_ASSET}`], fr: [`[${fr}] ${FR_THIS_ASSET}`] },
      run: ctx => ctx.call(`assets.${id}`),
    },
  ];
  return [
    {
      id: 'assets.new', module: 'assets', authority: ASSET_WRITE,
      phrases: {
        en: ['[add|create|new|record] (a|an|a new|new) (fixed) asset'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouvelle] (une|une nouvelle|nouvelle) immobilisation'],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.new'); },
    },
    {
      id: 'assets.open', module: 'assets', authority: ASSET_READ,
      phrases: { en: [`[open|show|view|display] (me) (the) ${EN_ASSET} {name}`], fr: [`${FR_OPEN} ${FR_ASSET} {name}`] },
      run: async (ctx, s) => { await ctx.go('/assets'); await ctx.call('assets.open', s['name']); },
    },
    {
      id: 'assets.close', module: 'assets', authority: ASSET_READ,
      phrases: {
        en: ['close (the) (fixed) asset (panel|drawer|details)'],
        fr: ["[ferme|fermer|fermez] (la fiche de|le panneau de) [l'immobilisation|immobilisation]"],
      },
      run: ctx => ctx.call('assets.close'),
    },
    ...ASSET_STATUSES.map(([value, en, fr]): VoiceCommand => ({
      id: `assets.status.${value}`, module: 'assets', authority: ASSET_READ,
      phrases: {
        en: [`${EN_SHOW} (the|all|all the) [${en}] (fixed) assets (only)`],
        fr: [`${FR_SHOW} (les|toutes les) immobilisations [${fr}] (seulement|uniquement)`],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.status', value); },
    })),
    {
      id: 'assets.status.ALL', module: 'assets', authority: ASSET_READ,
      phrases: {
        en: ['[show|list|display] (me) all (the) (fixed) assets', '[clear|reset|remove] (the) (fixed) asset (status) [filter|filters]'],
        fr: ['[affiche|afficher|montre|montrer|liste|lister] (moi) toutes les immobilisations', '[efface|effacer|réinitialise|réinitialiser|enlève|enlever] le filtre des immobilisations'],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.status', 'ALL'); },
    },
    {
      id: 'assets.view.register', module: 'assets', authority: ASSET_READ,
      phrases: {
        en: [`[open|show|display|go to|switch to] (me) (the) ${EN_REGISTER}`],
        fr: [`${FR_OPEN} (le) ${FR_REGISTER}`],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.view', 'register'); },
    },
    {
      id: 'assets.view.list', module: 'assets', authority: ASSET_READ,
      phrases: {
        en: ['[show|open|display|back to|go back to] (me) (the) [asset list|list of assets|list of fixed assets]'],
        fr: ['[reviens à|revenir à|retour à|retourne à] la liste des immobilisations'],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.view', 'list'); },
    },
    {
      id: 'assets.register.year', module: 'assets', authority: ASSET_READ,
      phrases: {
        en: [`[open|show|display] (me) (the) ${EN_REGISTER} [for|of|in] (the) (year|fiscal year) {year:number}`],
        fr: [`${FR_OPEN} (le) ${FR_REGISTER} [de|pour|en] (l'année|l'exercice) {year:number}`],
      },
      run: async (ctx, s) => { await ctx.go('/assets'); await ctx.call('assets.register.year', s['year']); },
    },
    {
      id: 'assets.register.print', module: 'assets', authority: ASSET_READ,
      phrases: { en: [`print (the) ${EN_REGISTER}`], fr: [`[imprime|imprimer|imprimez] (le) ${FR_REGISTER}`] },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.register.print'); },
    },
    {
      id: 'assets.depreciate.open', module: 'assets', authority: ASSET_WRITE,
      phrases: {
        en: ['[open|prepare|start] (the|a) depreciation [run|form|dialog]'],
        fr: ['[ouvre|ouvrir|prépare|préparer] [le calcul des amortissements|les dotations aux amortissements]'],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.depreciate.open'); },
    },
    {
      id: 'assets.depreciate.run', module: 'assets', writes: true, authority: ASSET_WRITE,
      phrases: {
        en: ['[run|post|book|record] (the) (monthly) depreciation (now)', 'depreciate (the|all|all the) (fixed) assets'],
        fr: ['[lance|lancer|lancez|passe|passer|comptabilise|comptabiliser|enregistre|enregistrer] [les amortissements|les dotations|les dotations aux amortissements]',
          '[amortis|amortir] les immobilisations'],
      },
      run: async ctx => { await ctx.go('/assets'); await ctx.call('assets.depreciate.run'); },
    },
    ...onAsset('dispose', {}, 'dispose of|dispose|sell|scrap|retire', 'cède|céder|cédez|sors|sortir|vends|vendre'),
    ...onAsset('edit', {}, 'edit|modify|change', 'modifie|modifier|modifiez|édite|éditer'),
    ...onAsset('delete', { writes: true }, 'delete|remove', 'supprime|supprimer|supprimez|efface|effacer'),
  ];
}

// ── Tax calendar (/tax-calendar) ──
const TAX_READ = ['INVOICES_READ', 'PAYMENTS_READ'];
const TAX_WRITE = ['INVOICES_WRITE', 'PAYMENTS_WRITE'];
const deadlinesTab: Record<string, string | null> = { tab: null };
const profilesTab: Record<string, string | null> = { tab: 'profiles' };

/** The declarations of the calendar (TaxKind), as they are said. */
const TAX_KINDS: [kind: string, en: string, fr: string][] = [
  ['TVA', 'vat return|vat declaration|vat|tva return|tva declaration|tva', 'déclaration de tva|déclaration tva|tva'],
  ['IS_INSTALLMENT', 'corporate tax instalment|corporate tax installment|is instalment|is installment', "acompte d'is|acompte is|acompte de l'is"],
  ['IS_RETURN', 'corporate tax return|is return|liasse fiscale', "déclaration d'is|déclaration is|liasse fiscale"],
  ['IR_SALARIES', 'ir on salaries|salary ir|payroll tax|ir withheld on salaries', 'ir sur salaires|ir salaires|ir sur les salaires'],
  ['CNSS', 'cnss declaration|cnss|social security declaration', 'déclaration cnss|cnss|déclaration de cnss'],
  ['IR_ANNUAL_SALARIES', 'annual salary declaration|annual salary return|9421 declaration', 'déclaration annuelle des salaires|état 9421'],
];
const EN_MARK = 'mark (the) (next)';
const FR_MARK = "[marque|marquer|marquez] (la|le|l') (prochaine|prochain)";
const EN_DONE = '[filed|done|submitted|declared|paid]';
const FR_DONE = '[déposée|déposé|faite|fait|déclarée|déclaré|terminée|payée|payé|réglée|réglé]';
const EN_PAID = 'paid (with|at) (an amount of) {amount:number} (dirhams|dh|mad)';
const FR_PAID = '[payée|payé|réglée|réglé] (pour|avec) (un montant de) {amount:number} (dirhams|dh|mad)';
const EN_NA = '[not applicable|not due|without object]';
const FR_NA = '[non applicable|sans objet]';
const EN_FOR = '[for|of] (the) (client|customer) {name}';
const FR_FOR = '[de|du|pour] (client|le client) {name}';

const TAX_STATUSES: [value: string, en: string, fr: string][] = [
  ['TODO', 'pending|open|to do|outstanding', 'à faire|en attente|ouvertes'],
  ['DONE', 'done|filed|completed', 'faites|déposées|terminées'],
  ['NOT_APPLICABLE', 'not applicable', 'non applicables|sans objet'],
];

function taxKindCommands([kind, en, fr]: (typeof TAX_KINDS)[number]): VoiceCommand[] {
  const go = async (ctx: Parameters<VoiceCommand['run']>[0]) => ctx.go('/tax-calendar', deadlinesTab);
  return [
    {
      id: `tax.done.${kind}`, module: 'tax', writes: true, authority: TAX_WRITE,
      phrases: {
        en: [`${EN_MARK} [${en}] (deadline) (as) ${EN_DONE}`, `${EN_MARK} [${en}] (deadline) ${EN_FOR} (as) ${EN_DONE}`],
        fr: [`${FR_MARK} [${fr}] (comme) ${FR_DONE}`, `${FR_MARK} [${fr}] ${FR_FOR} (comme) ${FR_DONE}`],
      },
      run: async (ctx, s) => { await go(ctx); await ctx.call('tax.deadline.done', kind, s['name']); },
    },
    {
      id: `tax.paid.${kind}`, module: 'tax', writes: true, authority: TAX_WRITE,
      phrases: {
        en: [`${EN_MARK} [${en}] (deadline) (as) ${EN_PAID}`, `${EN_MARK} [${en}] (deadline) ${EN_FOR} (as) ${EN_PAID}`],
        fr: [`${FR_MARK} [${fr}] (comme) ${FR_PAID}`, `${FR_MARK} [${fr}] ${FR_FOR} (comme) ${FR_PAID}`],
      },
      run: async (ctx, s) => { await go(ctx); await ctx.call('tax.deadline.paid', kind, s['amount'], s['name']); },
    },
    {
      id: `tax.notApplicable.${kind}`, module: 'tax', writes: true, authority: TAX_WRITE,
      phrases: {
        en: [`${EN_MARK} [${en}] (deadline) (as) ${EN_NA}`, `${EN_MARK} [${en}] (deadline) ${EN_FOR} (as) ${EN_NA}`],
        fr: [`${FR_MARK} [${fr}] (comme) ${FR_NA}`, `${FR_MARK} [${fr}] ${FR_FOR} (comme) ${FR_NA}`],
      },
      run: async (ctx, s) => { await go(ctx); await ctx.call('tax.deadline.notApplicable', kind, s['name']); },
    },
    {
      id: `tax.reopen.${kind}`, module: 'tax', writes: true, authority: TAX_WRITE,
      phrases: {
        en: [`[reopen|re open] (the) (last) [${en}] (deadline)`, `[reopen|re open] (the) (last) [${en}] (deadline) ${EN_FOR}`],
        fr: [`[rouvre|rouvrir|rouvrez|réouvre|réouvrir] (la|le|l') [${fr}]`, `[rouvre|rouvrir|rouvrez|réouvre|réouvrir] (la|le|l') [${fr}] ${FR_FOR}`],
      },
      run: async (ctx, s) => { await go(ctx); await ctx.call('tax.deadline.reopen', kind, s['name']); },
    },
    {
      // Opens the "done" dialog, where the amount paid and a note are typed.
      id: `tax.form.${kind}`, module: 'tax', authority: TAX_WRITE,
      phrases: {
        en: [`[file|complete] (the) (next) [${en}] (deadline)`, `[file|complete] (the) (next) [${en}] (deadline) ${EN_FOR}`],
        fr: [`[dépose|déposer|déposez] (la|le|l') (prochaine|prochain) [${fr}]`, `[dépose|déposer|déposez] (la|le|l') (prochaine|prochain) [${fr}] ${FR_FOR}`],
      },
      run: async (ctx, s) => { await go(ctx); await ctx.call('tax.deadline.form', kind, s['name']); },
    },
  ];
}

function taxCommands(): VoiceCommand[] {
  return [
    {
      id: 'tax.tab.profiles', module: 'tax', authority: TAX_READ, target: { route: '/tax-calendar', tab: 'profiles' },
      phrases: {
        en: ['[open|show|go to|display|switch to] (me) (the) [tax profiles|tax profile list|profiles] (tab|page)'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur|passe aux|passer aux] (moi) (l'onglet) (les|des) [profils fiscaux|profils]"],
      },
      run: ctx => ctx.go('/tax-calendar', profilesTab),
    },
    {
      id: 'tax.tab.deadlines', module: 'tax', authority: TAX_READ, target: { route: '/tax-calendar' },
      phrases: {
        en: ['[open|show|go to|display|switch to|back to] (me) (the) [tax deadlines|deadlines] (tab|page)'],
        fr: ["[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur|reviens aux|revenir aux] (moi) (l'onglet) (les|des) [échéances|échéances du calendrier fiscal]"],
      },
      run: ctx => ctx.go('/tax-calendar', deadlinesTab),
    },
    ...TAX_KINDS.flatMap(taxKindCommands),
    ...TAX_STATUSES.map(([value, en, fr]): VoiceCommand => ({
      id: `tax.filter.status.${value}`, module: 'tax', authority: TAX_READ,
      phrases: {
        en: [`${EN_SHOW} (the|all|all the) [${en}] tax [deadlines|declarations]`],
        fr: [`${FR_SHOW} (les|toutes les) [échéances fiscales|déclarations fiscales] [${fr}]`],
      },
      run: async ctx => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.status', value); },
    })),
    {
      id: 'tax.filter.company', module: 'tax', authority: TAX_READ,
      phrases: {
        en: [`${EN_SHOW} (the|all the) tax deadlines [of|for] [our company|the company|my company] (only)`],
        fr: [`${FR_SHOW} (les) échéances fiscales [de notre société|de la société|de l'entreprise] (seulement|uniquement)`],
      },
      run: async ctx => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.who', 'COMPANY'); },
    },
    {
      id: 'tax.filter.client', module: 'tax', authority: TAX_READ,
      phrases: {
        en: [`${EN_SHOW} (the|all the) tax deadlines ${EN_FOR}`],
        fr: [`${FR_SHOW} (les) échéances fiscales ${FR_FOR}`],
      },
      run: async (ctx, s) => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.who', s['name']); },
    },
    {
      id: 'tax.filter.next12', module: 'tax', authority: TAX_READ,
      phrases: {
        en: ['[show|list|display] (me) (the|all the) tax deadlines [for|of|over] the next [12 months|year]'],
        fr: ["[affiche|afficher|montre|montrer|liste|lister] (moi) (les) échéances fiscales [des 12 prochains mois|sur 12 mois|de l'année à venir]"],
      },
      run: async ctx => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.range', 'next12'); },
    },
    {
      id: 'tax.filter.upcoming', module: 'tax', authority: TAX_READ,
      phrases: {
        en: ['[show|list|display] (me) (the) [upcoming|coming|current] tax deadlines'],
        fr: ['[affiche|afficher|montre|montrer|liste|lister] (moi) (les) [prochaines échéances fiscales|échéances fiscales à venir]'],
      },
      run: async ctx => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.range', 'default'); },
    },
    {
      id: 'tax.filter.clear', module: 'tax', authority: TAX_READ,
      phrases: {
        en: ['[clear|reset|remove] (the|all) tax (deadline|calendar) [filters|filter]', '[show|list|display] (me) all (the) tax deadlines'],
        fr: ['[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres [des échéances fiscales|du calendrier fiscal]',
          '[affiche|afficher|montre|montrer|liste|lister] (moi) toutes les échéances fiscales'],
      },
      run: async ctx => { await ctx.go('/tax-calendar', deadlinesTab); await ctx.call('tax.filter.clear'); },
    },

    // Profiles: these open the form; the user checks it and saves.
    {
      id: 'tax.profile.add', module: 'tax', authority: TAX_WRITE,
      phrases: {
        en: ['[add|create|new] (a|a new|new) (client) tax profile'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) profil fiscal (client)'],
      },
      run: async ctx => { await ctx.go('/tax-calendar', profilesTab); await ctx.call('tax.profile.add'); },
    },
    {
      id: 'tax.profile.addFor', module: 'tax', authority: TAX_WRITE,
      phrases: {
        en: [`[add|create|new] (a|a new|new) (client) tax profile ${EN_FOR}`],
        fr: [`[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) profil fiscal ${FR_FOR}`],
      },
      run: async (ctx, s) => { await ctx.go('/tax-calendar', profilesTab); await ctx.call('tax.profile.add', s['name']); },
    },
    {
      id: 'tax.profile.company', module: 'tax', authority: TAX_WRITE,
      phrases: {
        en: ['[edit|modify|open|set up|create|add] (the|a) [company tax profile|tax profile of our company|tax profile of the company|tax profile for our company|tax profile for the company]'],
        fr: ["[modifie|modifier|ouvre|ouvrir|crée|créer|configure|configurer|ajoute|ajouter] (le|un) [profil fiscal de la société|profil fiscal de notre société|profil fiscal de l'entreprise]"],
      },
      run: async ctx => { await ctx.go('/tax-calendar', profilesTab); await ctx.call('tax.profile.company'); },
    },
    {
      id: 'tax.profile.edit', module: 'tax', authority: TAX_WRITE,
      phrases: {
        en: [`[edit|modify|change] (the) tax profile ${EN_FOR}`],
        fr: [`[modifie|modifier|modifiez|édite|éditer] (le) profil fiscal ${FR_FOR}`],
      },
      run: async (ctx, s) => { await ctx.go('/tax-calendar', profilesTab); await ctx.call('tax.profile.edit', s['name']); },
    },
    {
      id: 'tax.profile.delete', module: 'tax', writes: true, authority: TAX_WRITE,
      phrases: {
        en: [`[delete|remove] (the) tax profile ${EN_FOR}`],
        fr: [`[supprime|supprimer|supprimez|efface|effacer] (le) profil fiscal ${FR_FOR}`],
      },
      run: async (ctx, s) => { await ctx.go('/tax-calendar', profilesTab); await ctx.call('tax.profile.delete', s['name']); },
    },
  ];
}

// ── Inventory (/inventory) ──
const STOCK_MOVE = 'PURCHASE_ORDERS_WRITE';
const PRODUCT_EDIT = ['PARTNERS_WRITE', 'DEALS_WRITE'];
const EN_UNITS = '(units|unit|pieces|items)';
const FR_UNITS = '(unités|unité|pièces)';
const EN_OF_PRODUCT = '(of) (the) (product)';
const FR_OF_PRODUCT = "(de|du|d') (produit)";

const INVENTORY_TABS: [key: string, en: string, fr: string][] = [
  ['stock', 'stock levels|stock on hand|on hand stock', 'niveaux de stock|stock disponible'],
  ['products', 'product catalogue|product catalog|product list|catalogue', 'catalogue produits|catalogue de produits|catalogue des produits|fiches produits'],
  ['movements', 'stock movements|inventory movements|movement history|stock history', 'mouvements de stock|historique des mouvements|historique du stock'],
  ['value', 'stock value|inventory value|stock valuation|inventory valuation', 'valeur du stock|valorisation du stock'],
];
const EN_RECORD = '[record|new|create|add] (a|a new|new)';
const MOVE_FORMS: [kind: string, en: string[], fr: string[]][] = [
  ['receive',
    [`${EN_RECORD} stock [receipt|reception|entry|movement]`, 'receive stock'],
    ['[enregistre|enregistrer|nouvelle|crée|créer|ajoute|ajouter] (une|une nouvelle) [entrée de stock|réception de stock]',
      '[enregistre|enregistrer|nouveau|crée|créer|ajoute|ajouter] (un|un nouveau) mouvement de stock']],
  ['issue',
    [`${EN_RECORD} stock [issue|exit|withdrawal]`, 'issue stock'],
    ['[enregistre|enregistrer|nouvelle|crée|créer|ajoute|ajouter] (une|une nouvelle) sortie de stock']],
  ['transfer',
    [`${EN_RECORD} stock transfer`, 'transfer stock'],
    ['[enregistre|enregistrer|nouveau|crée|créer|ajoute|ajouter] (un|un nouveau) transfert de stock']],
];
const ADJUSTMENTS: [mode: string, en: string, fr: string][] = [
  ['to', `[adjust|set|correct] (the) stock of (the) (product) {name} to {n:number} ${EN_UNITS}`,
    `[ajuste|ajuster|ajustez|corrige|corriger|mets|mettre] le stock [de|du|d'] (produit) {name} à {n:number} ${FR_UNITS}`],
  ['add', `[adjust|increase|raise] (the) stock of (the) (product) {name} by {n:number} ${EN_UNITS}`,
    `[ajuste|ajuster|ajustez|augmente|augmenter] le stock [de|du|d'] (produit) {name} de {n:number} ${FR_UNITS}`],
  ['subtract', `[reduce|decrease|lower] (the) stock of (the) (product) {name} by {n:number} ${EN_UNITS}`,
    `[réduis|réduire|diminue|diminuer|baisse|baisser] le stock [de|du|d'] (produit) {name} de {n:number} ${FR_UNITS}`],
];

function inventoryCommands(): VoiceCommand[] {
  const tab = (key: string): Record<string, string | null> => ({ tab: key === 'stock' ? null : key });
  return [
    ...INVENTORY_TABS.map(([key, en, fr]): VoiceCommand => ({
      id: `inventory.tab.${key}`, module: 'inventory', target: { route: '/inventory', tab: key },
      phrases: {
        en: [`[open|show|go to|display|switch to] (me) (the) [${en}] (tab|page)`],
        fr: [`[ouvre|ouvrir|affiche|afficher|montre|montrer|va sur|aller sur] (moi) (l'onglet) (le|la|les) [${fr}]`],
      },
      run: ctx => ctx.go('/inventory', tab(key)),
    })),

    // Products: the form opens; the user completes it and saves.
    {
      id: 'inventory.product.new', module: 'inventory', authority: PRODUCT_EDIT,
      phrases: {
        en: ['[add|create|new] (a|a new|new) product'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) produit'],
      },
      run: async ctx => { await ctx.go('/inventory', tab('products')); await ctx.call('inventory.product.new'); },
    },
    {
      id: 'inventory.product.newNamed', module: 'inventory', authority: PRODUCT_EDIT,
      phrases: {
        en: ['[add|create|new] (a|a new|new) product {name}'],
        fr: ['[ajoute|ajouter|ajoutez|crée|créer|créez|nouveau] (un|un nouveau) produit {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/inventory', tab('products')); await ctx.call('inventory.product.new', s['name']); },
    },
    {
      id: 'inventory.product.open', module: 'inventory',
      phrases: {
        en: ['[open|show|view] (me) (the) product {name}'],
        fr: ['[ouvre|ouvrir|affiche|afficher|montre|montrer] (moi) (le|la fiche du) produit {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/inventory', tab('products')); await ctx.call('inventory.product.open', s['name']); },
    },
    {
      id: 'inventory.product.edit', module: 'inventory', authority: PRODUCT_EDIT,
      phrases: {
        en: ['[edit|modify|change] (the) product {name}'],
        fr: ['[modifie|modifier|modifiez|édite|éditer] (le) produit {name}'],
      },
      run: async (ctx, s) => { await ctx.go('/inventory', tab('products')); await ctx.call('inventory.product.edit', s['name']); },
    },

    // Movements.
    {
      id: 'inventory.history', module: 'inventory',
      phrases: {
        en: ['[show|open|display] (me) (the) (stock) [history|movements] [of|for] (the) (product) {name}'],
        fr: ["[affiche|afficher|montre|montrer|ouvre|ouvrir] (moi) [l'historique|les mouvements] (de stock) [de|du|pour] (produit|le produit) {name}"],
      },
      run: async (ctx, s) => { await ctx.go('/inventory', tab('movements')); await ctx.call('inventory.history', s['name']); },
    },
    {
      id: 'inventory.history.all', module: 'inventory',
      phrases: {
        en: ['[show|list|display] (me) all (the) stock movements'],
        fr: ['[affiche|afficher|montre|montrer|liste|lister] (moi) tous les mouvements de stock'],
      },
      run: async ctx => { await ctx.go('/inventory', tab('movements')); await ctx.call('inventory.history.all'); },
    },
    ...MOVE_FORMS.map(([kind, en, fr]): VoiceCommand => ({
      id: `inventory.move.${kind}`, module: 'inventory', authority: STOCK_MOVE,
      phrases: { en, fr },
      run: async ctx => { await ctx.go('/inventory'); await ctx.call('inventory.move.open', kind); },
    })),
    {
      id: 'inventory.receive', module: 'inventory', writes: true, authority: STOCK_MOVE,
      phrases: {
        en: [`receive {n:number} ${EN_UNITS} ${EN_OF_PRODUCT} {name}`],
        fr: [`[réceptionne|réceptionner|réceptionnez|reçois|recevoir] {n:number} ${FR_UNITS} ${FR_OF_PRODUCT} {name}`],
      },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.move.save', 'receive', s['n'], s['name']); },
    },
    {
      id: 'inventory.issue', module: 'inventory', writes: true, authority: STOCK_MOVE,
      phrases: {
        en: [`[issue|take out|withdraw] {n:number} ${EN_UNITS} ${EN_OF_PRODUCT} {name} (from stock|from the stock)`],
        fr: [`[sors|sortir|sortez|retire|retirer] {n:number} ${FR_UNITS} ${FR_OF_PRODUCT} {name} (du stock)`],
      },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.move.save', 'issue', s['n'], s['name']); },
    },
    {
      // A transfer needs its two warehouses checked: the form opens filled in, the user saves.
      id: 'inventory.transfer', module: 'inventory', authority: STOCK_MOVE,
      phrases: {
        en: [`transfer {n:number} ${EN_UNITS} ${EN_OF_PRODUCT} {name}`],
        fr: [`[transfère|transférer|transférez] {n:number} ${FR_UNITS} ${FR_OF_PRODUCT} {name}`],
      },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.move.open', 'transfer', s['n'], s['name']); },
    },
    ...ADJUSTMENTS.map(([mode, en, fr]): VoiceCommand => ({
      id: `inventory.adjust.${mode}`, module: 'inventory', writes: true, authority: STOCK_MOVE,
      phrases: { en: [en], fr: [fr] },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.adjust', s['name'], s['n'], mode); },
    })),
    {
      id: 'inventory.count', module: 'inventory', authority: STOCK_MOVE,
      phrases: {
        en: ['[start|open|new|do] (a|an|the|a new) [inventory count|stock count|stock take|stocktake|physical inventory]'],
        fr: ["[lance|lancer|ouvre|ouvrir|démarre|démarrer|nouvel] (un|l'|le) [inventaire physique|comptage de stock|comptage du stock]"],
      },
      run: async ctx => { await ctx.go('/inventory'); await ctx.call('inventory.count.open'); },
    },

    // Stock tab: filters.
    {
      id: 'inventory.low', module: 'inventory',
      phrases: {
        en: ['[show|list|display|filter] (me) (the|only|only the) [low stock|low stock products|low stock items|products low in stock|products to reorder] (only)'],
        fr: ['[affiche|afficher|montre|montrer|liste|lister|filtre|filtrer] (moi) (les|seulement les|uniquement les) [stocks bas|stocks faibles|produits en stock bas|produits en rupture|produits à réapprovisionner]'],
      },
      run: async ctx => { await ctx.go('/inventory'); await ctx.call('inventory.low', true); },
    },
    {
      id: 'inventory.low.off', module: 'inventory',
      phrases: {
        en: ['[stop|remove|clear] (the) low stock filter', '[show|list|display] (me) all (the) stock (levels)'],
        fr: ['[enlève|enlever|retire|retirer] le filtre [stock bas|stocks bas]', '[affiche|afficher|montre|montrer] (moi) tout le stock'],
      },
      run: async ctx => { await ctx.go('/inventory'); await ctx.call('inventory.low', false); },
    },
    {
      id: 'inventory.search', module: 'inventory',
      phrases: {
        en: ['[search|find|look for] (for) {query} [in|among] (the) [stock|inventory|stock levels]'],
        fr: ["[cherche|chercher|recherche|rechercher|trouve|trouver] {query} [dans le stock|dans l'inventaire|parmi le stock]"],
      },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.search', s['query']); },
    },
    {
      id: 'inventory.warehouse', module: 'inventory',
      phrases: {
        en: ['[show|list|display|filter] (me) (the) stock [of|in|for|at] (the) warehouse {name}'],
        fr: ["[affiche|afficher|montre|montrer|filtre|filtrer] (moi) le stock [de l'entrepôt|dans l'entrepôt|du dépôt|au dépôt] {name}"],
      },
      run: async (ctx, s) => { await ctx.go('/inventory'); await ctx.call('inventory.warehouse', s['name']); },
    },
    {
      id: 'inventory.filter.clear', module: 'inventory',
      phrases: {
        en: ['[clear|reset|remove] (the|all) [stock|inventory] [filters|filter]'],
        fr: ["[efface|effacer|réinitialise|réinitialiser|enlève|enlever] (les) filtres [du stock|de l'inventaire]"],
      },
      run: async ctx => { await ctx.go('/inventory'); await ctx.call('inventory.filter.clear'); },
    },
  ];
}

/** Fixed assets (/assets), the tax calendar (/tax-calendar) and inventory (/inventory). */
export function assetsCommands(): VoiceCommand[] {
  return [...assetCommands(), ...taxCommands(), ...inventoryCommands()];
}
