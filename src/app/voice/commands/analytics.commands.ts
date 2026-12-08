import { VoiceCommand } from '../voice-parser';

const ROUTE = '/analytics';
const PLANNER = { tab: 'planner' };

const range = (value: string, en: string, fr: string): VoiceCommand => ({
  id: `analytics.range.${value}`, module: 'analytics',
  phrases: {
    en: [`[show|display|set] (the) (forecast|chart|projection|range) (to|for|over) (the) (next) [${en}]`],
    fr: [`[affiche|afficher|montre|montrer|mets] (la) (prévision|projection|période) (le graphique) (sur|à|pour) (les|le) (prochains|prochain) [${fr}]`],
  },
  run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.range', value); },
});

const kpi = (key: string, en: string, fr: string): VoiceCommand => ({
  id: `analytics.kpi.${key}`, module: 'analytics',
  phrases: {
    en: [`[show|display|select|what is|what are] (me) (the|my) [${en}]`],
    fr: [`[affiche|afficher|montre|montrer|sélectionne|quel est|quelle est|quels sont|quelles sont] (moi) (le|la|les|l'|mon|ma|mes) [${fr}]`],
  },
  run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.kpi', key); },
});

/** Scenario planner (Analytics tab). */
export function analyticsCommands(): VoiceCommand[] {
  return [
    range('1m', '1 month|one month|30 days', '1 mois|un mois|30 jours'),
    range('3m', '3 months|three months|quarter|90 days', '3 mois|trois mois|trimestre|90 jours'),
    range('6m', '6 months|six months|half year', '6 mois|six mois|semestre'),
    range('1y', '1 year|one year|12 months|twelve months', '1 an|un an|12 mois|douze mois'),
    range('All', 'all time|everything|full range', 'tout|toute la période'),
    kpi('runway', 'runway|days of runway', 'autonomie|jours de trésorerie|jours d autonomie'),
    kpi('receivables', 'receivables', 'créances|créances clients'),
    kpi('overdue', 'overdue invoices|late invoices', 'factures en retard|factures échues|retards'),
    kpi('ratio', 'cash ratio', 'ratio de liquidité|ratio de trésorerie'),
    {
      id: 'analytics.scenario.new', module: 'analytics', writes: true,
      phrases: {
        en: ['[create|add|new] (a|a new) scenario [called|named] {name}', '[create|add|new] (a|a new) scenario [called|named] {name} with (a) floor (of|at) {floor:number}'],
        fr: ['[crée|créer|créez|ajoute|ajouter|nouveau] (un|un nouveau) scénario [appelé|nommé|intitulé] {name}', '[crée|créer|créez|ajoute|ajouter|nouveau] (un|un nouveau) scénario [appelé|nommé|intitulé] {name} avec (un) [plancher|seuil] (de|à) {floor:number}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.scenario.create', s['name'], s['floor'] ?? 0); },
    },
    {
      id: 'analytics.scenario.open', module: 'analytics',
      phrases: { en: ['[create|add|new] (a|a new) scenario'], fr: ['[crée|créer|créez|ajoute|ajouter|nouveau] (un|un nouveau) scénario'] },
      run: ctx => ctx.go(ROUTE, { ...PLANNER, new: '1' }),
    },
    {
      id: 'analytics.scenario.select', module: 'analytics',
      phrases: { en: ['[select|open|show|switch to|compare with] (the) scenario {name}'], fr: ['[sélectionne|sélectionner|ouvre|ouvrir|affiche|afficher|compare avec] (le) scénario {name}'] },
      run: async (ctx, s) => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.scenario.select', s['name']); },
    },
    {
      id: 'analytics.scenario.base', module: 'analytics',
      phrases: { en: ['[select|open|show|switch to|back to] (the) base case'], fr: ['[sélectionne|ouvre|affiche|reviens au|retour au] (le) [cas de base|scénario de base]'] },
      run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.scenario.select', ''); },
    },
    {
      id: 'analytics.assumption.open', module: 'analytics',
      phrases: { en: ['[add|create|new] (a|an|a new) assumption'], fr: ['[ajoute|ajouter|ajoutez|crée|créer|nouvelle] (une|une nouvelle) hypothèse'] },
      run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.assumption.open'); },
    },
    {
      id: 'analytics.assumption.toggle.on', module: 'analytics', writes: true,
      phrases: { en: ['[enable|turn on|activate|switch on] (the) (assumption) {label}'], fr: ["[active|activer|activez] (l'|la) (hypothèse) {label}"] },
      run: async (ctx, s) => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.assumption.toggle', s['label'], true); },
    },
    {
      id: 'analytics.assumption.toggle.off', module: 'analytics', writes: true,
      phrases: { en: ['[disable|turn off|deactivate|switch off] (the) (assumption) {label}'], fr: ["[désactive|désactiver|désactivez] (l'|la) (hypothèse) {label}"] },
      run: async (ctx, s) => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.assumption.toggle', s['label'], false); },
    },
    {
      id: 'analytics.scenario.save', module: 'analytics', writes: true,
      phrases: { en: ['save (the|this) scenario'], fr: ['[enregistre|enregistrer|enregistrez|sauvegarde|sauvegarder] (le|ce) scénario'] },
      run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.scenario.save'); },
    },
    {
      id: 'analytics.scenario.apply', module: 'analytics', writes: true,
      phrases: { en: ['apply (the|this) (scenario) to (the) forecast', 'apply (the|this) scenario'], fr: ['[applique|appliquer|appliquez] (le|ce) (scénario) [à la prévision|aux prévisions]', '[applique|appliquer|appliquez] (le|ce) scénario'] },
      run: async ctx => { await ctx.go(ROUTE, PLANNER); await ctx.call('analytics.scenario.apply'); },
    },
  ];
}
