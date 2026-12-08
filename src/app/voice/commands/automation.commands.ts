import { VoiceCommand } from '../voice-parser';

// ── Automation (/automation) ──
const CREATE = 'AUTOMATION_RULES_CREATE';
const WRITE = 'AUTOMATION_RULES_WRITE';
const DELETE = 'AUTOMATION_RULES_DELETE';
const EN_RULE = '[automation rule|workflow rule|automation]';
const FR_RULE = "[règle d'automatisation|règle automatique|automatisation]";
const EN_OPEN = '[open|show|go to|display|switch to] (me) (the)';
const FR_OPEN = "[ouvre|ouvrir|ouvrez|affiche|afficher|montre|montrer|va sur|aller sur] (moi) (l'onglet) (le|la|les|des)";
const EN_SANDBOX = '[test sandbox|automation sandbox|rule sandbox|sandbox]';
const FR_SANDBOX = '[bac à sable de test|bac à sable des automatisations|bac à sable|sandbox]';

const TABS: [key: string, en: string, fr: string][] = [
  ['rules', 'automation rules|automation rule list|rules list|list of automation rules', "règles d'automatisation|liste des règles|règles automatiques"],
  ['templates', 'automation templates|rule templates|pre built templates|prebuilt templates', "modèles d'automatisation|modèles de règles|modèles prédéfinis"],
  ['logs', 'execution logs|automation logs|execution log|automation history', "journaux d'exécution|journal d'exécution|historique des automatisations"],
];
const ENTITIES: [type: string, en: string, fr: string][] = [
  ['Lead', 'lead|leads', 'lead|leads'],
  ['Deal', 'deal|deals', 'affaire|affaires'],
  ['Ticket', 'ticket|tickets', 'ticket|tickets'],
];

/** Automation rules, their templates, the execution log, the rule builder and the test sandbox (/automation). */
export function automationCommands(): VoiceCommand[] {
  /** A command on a rule that is named: opens the page, then acts on that rule. */
  const onRule = (id: string, extra: Partial<VoiceCommand>, en: string, fr: string, ...args: unknown[]): VoiceCommand => ({
    id: `automation.rule.${id}`, module: 'automation', ...extra,
    phrases: { en: [`[${en}] (the) ${EN_RULE} {name}`], fr: [`[${fr}] (la|l') ${FR_RULE} {name}`] },
    run: async (ctx, s) => { await ctx.go('/automation'); await ctx.call(`automation.rule.${args.length ? 'active' : id}`, s['name'], ...args); },
  });
  return [
    ...TABS.map(([key, en, fr]): VoiceCommand => ({
      id: `automation.tab.${key}`, module: 'automation',
      phrases: { en: [`${EN_OPEN} [${en}] (tab|list|page)`], fr: [`${FR_OPEN} [${fr}]`] },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.tab', key); },
    })),

    // Rules. Creating and editing open the builder; the user completes it and saves.
    {
      id: 'automation.rule.new', module: 'automation', authority: CREATE,
      phrases: {
        en: ['[create|add|new|build] (a|an|a new|new) [automation rule|workflow rule|custom rule|custom automation rule]'],
        fr: ["[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) [règle d'automatisation|règle automatique|règle personnalisée]"],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.rule.new'); },
    },
    {
      id: 'automation.rule.newNamed', module: 'automation', authority: CREATE,
      phrases: {
        en: ['[create|add|new|build] (a|an|a new|new) [automation rule|workflow rule|custom rule|custom automation rule] {name}'],
        fr: ["[crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle] (une|une nouvelle) [règle d'automatisation|règle automatique|règle personnalisée] {name}"],
      },
      run: async (ctx, s) => { await ctx.go('/automation'); await ctx.call('automation.rule.new', s['name']); },
    },
    onRule('edit', { authority: WRITE }, 'edit|modify|change', 'modifie|modifier|modifiez|édite|éditer'),
    onRule('duplicate', { writes: true, authority: CREATE }, 'duplicate|copy', 'duplique|dupliquer|dupliquez|copie|copier'),
    onRule('delete', { writes: true, authority: DELETE }, 'delete|remove', 'supprime|supprimer|supprimez|efface|effacer'),
    onRule('enable', { writes: true, authority: WRITE }, 'enable|activate|turn on|switch on|resume', 'active|activer|activez|réactive|réactiver', true),
    onRule('disable', { writes: true, authority: WRITE }, 'disable|deactivate|turn off|switch off|pause', 'désactive|désactiver|désactivez|suspends|suspendre', false),
    {
      id: 'automation.rule.test', module: 'automation',
      phrases: {
        en: [`[test|simulate|try] (the) ${EN_RULE} {name}`],
        fr: [`[teste|tester|testez|simule|simuler|simulez] (la|l') ${FR_RULE} {name}`],
      },
      run: async (ctx, s) => { await ctx.go('/automation'); await ctx.call('automation.rule.test', s['name']); },
    },

    // The rule builder, once it is open.
    {
      id: 'automation.rule.save', module: 'automation', writes: true, authority: [CREATE, WRITE],
      phrases: {
        en: ['save (the|this) [automation rule|workflow rule]'],
        fr: ["[enregistre|enregistrer|enregistrez|sauvegarde|sauvegarder] (la|cette) [règle d'automatisation|règle automatique]"],
      },
      run: ctx => ctx.call('automation.rule.save'),
    },
    {
      id: 'automation.builder.close', module: 'automation',
      phrases: {
        en: ['[close|cancel|leave] (the) [rule builder|automation rule builder|automation builder]'],
        fr: ['[ferme|fermer|fermez|annule|annuler|quitte|quitter] (le|la) [constructeur de règle|constructeur de règles|éditeur de règle|création de la règle]'],
      },
      run: ctx => ctx.call('automation.builder.close'),
    },
    {
      id: 'automation.builder.addCondition', module: 'automation', authority: [CREATE, WRITE],
      phrases: {
        en: ['add (a|a new|another) condition (to the rule|to the automation rule)'],
        fr: ['[ajoute|ajouter|ajoutez] (une|une nouvelle|une autre) condition (à la règle)'],
      },
      run: ctx => ctx.call('automation.builder.addCondition'),
    },
    {
      id: 'automation.builder.addGroup', module: 'automation', authority: [CREATE, WRITE],
      phrases: {
        en: ['add (a|a new|another) [condition group|group of conditions|or group]'],
        fr: ['[ajoute|ajouter|ajoutez] (un|un nouveau|un autre) [groupe de conditions|groupe ou]'],
      },
      run: ctx => ctx.call('automation.builder.addGroup'),
    },
    {
      id: 'automation.builder.addAction', module: 'automation', authority: [CREATE, WRITE],
      phrases: {
        en: ['add (a|an|a new|another) [automated action|rule action|automation action]'],
        fr: ["[ajoute|ajouter|ajoutez] (une|une nouvelle|une autre) [action automatique|action à la règle|action d'automatisation]"],
      },
      run: ctx => ctx.call('automation.builder.addAction'),
    },

    // Templates: the builder opens filled from the template.
    {
      id: 'automation.template.clone', module: 'automation', authority: CREATE,
      phrases: {
        en: ['[use|clone|customize|customise] (the) [automation template|rule template] {name}'],
        fr: ["[utilise|utiliser|utilisez|clone|cloner|personnalise|personnaliser] (le) [modèle d'automatisation|modèle de règle] {name}"],
      },
      run: async (ctx, s) => { await ctx.go('/automation'); await ctx.call('automation.template.clone', s['name']); },
    },

    // Sandbox.
    {
      id: 'automation.sandbox.open', module: 'automation',
      phrases: {
        en: [`[open|show|launch] (the) ${EN_SANDBOX}`],
        fr: [`[ouvre|ouvrir|ouvrez|affiche|afficher] (le|la) ${FR_SANDBOX}`],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.sandbox.open'); },
    },
    {
      id: 'automation.sandbox.close', module: 'automation',
      phrases: {
        en: [`[close|leave] (the) ${EN_SANDBOX}`],
        fr: [`[ferme|fermer|fermez|quitte|quitter] (le|la) ${FR_SANDBOX}`],
      },
      run: ctx => ctx.call('automation.sandbox.close'),
    },
    ...ENTITIES.map(([type, en, fr]): VoiceCommand => ({
      id: `automation.sandbox.entity.${type}`, module: 'automation',
      phrases: {
        en: [`[test|simulate|try] (the) [automations|automation rules|workflow rules] [on|with|against] (a|an|the) [${en}]`],
        fr: [`[teste|tester|testez|simule|simuler|simulez] (les) [automatisations|règles d'automatisation|règles automatiques] [sur|avec] (un|une|le|la|les|des) [${fr}]`],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.sandbox.entity', type); },
    })),
    {
      // May write: a dry run without a chosen rule, and every live run, apply the matching rules.
      id: 'automation.sandbox.run', module: 'automation', writes: true,
      phrases: {
        en: ['[run|execute] (the) [sandbox simulation|automation simulation|dry run trace|dry run|sandbox]'],
        fr: ["[lance|lancer|lancez|exécute|exécuter|exécutez] (la|le|l') [simulation du bac à sable|simulation des automatisations|essai à blanc|test à blanc]"],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.sandbox.run'); },
    },
    {
      id: 'automation.sandbox.live.on', module: 'automation',
      phrases: {
        en: ['[enable|turn on|switch on|activate] (the) [live run|live simulation|live mode of the sandbox]'],
        fr: ["[active|activer|activez] (le|la|l') [exécution réelle|simulation réelle|mode réel du bac à sable]"],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.sandbox.live', true); },
    },
    {
      id: 'automation.sandbox.live.off', module: 'automation',
      phrases: {
        en: ['[disable|turn off|switch off|deactivate] (the) [live run|live simulation|live mode of the sandbox]'],
        fr: ["[désactive|désactiver|désactivez] (le|la|l') [exécution réelle|simulation réelle|mode réel du bac à sable]"],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.sandbox.live', false); },
    },

    // Execution log.
    {
      id: 'automation.log.rule', module: 'automation',
      phrases: {
        en: ['[show|open|expand] (me) (the) [execution log|execution trace|automation log] [of|for] (the) (rule|automation rule) {name}'],
        fr: ["[affiche|afficher|montre|montrer|ouvre|ouvrir|déplie|déplier] (moi) (le|la) [journal d'exécution|trace d'exécution] [de|pour] (la) (règle) {name}"],
      },
      run: async (ctx, s) => { await ctx.go('/automation'); await ctx.call('automation.log.toggle', s['name']); },
    },
    {
      id: 'automation.log.last', module: 'automation',
      phrases: {
        en: ['[show|open|expand] (me) (the) [last|latest] [execution log|execution trace|automation run|automation execution]'],
        fr: ["[affiche|afficher|montre|montrer|ouvre|ouvrir|déplie|déplier] (moi) (la|le) [dernière exécution des automatisations|dernier journal d'exécution|dernière trace d'exécution]"],
      },
      run: async ctx => { await ctx.go('/automation'); await ctx.call('automation.log.toggle'); },
    },
  ];
}
