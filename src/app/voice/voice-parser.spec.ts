import { describe, expect, it } from 'vitest';
import { allCommands } from './commands';
import { VoiceGrammar, VoicePeriod, normalize, parsePeriod } from './voice-parser';

const grammar = new VoiceGrammar(allCommands());
const ids = (text: string, lang: 'en' | 'fr' = 'en') => { const p = grammar.parse(text, lang); return p.unmatched === null ? p.steps.map(s => s.command.id) : [`unmatched: ${p.unmatched}`]; };
const NOW = new Date(2026, 11, 6, 15, 0, 0);

describe('normalize', () => {
  it('removes accents, punctuation and case', () => expect(normalize("Ouvre l'Écran des Tâches, s'il te plaît !")).toBe('ouvre l ecran des taches , s il te plait'));
  it('writes spoken percentages as digits', () => {
    expect(normalize('a discount of fifteen percent')).toBe('a discount of 15 %');
    expect(normalize('une remise de quatre-vingt-dix pour cent')).toBe('une remise de 90 %');
    expect(normalize('12,5%')).toBe('12.5 %');
  });
  it('leaves number words alone inside names', () => expect(normalize('open scenario Un monde')).toBe('open scenario un monde'));
});

describe('parsePeriod', () => {
  const span = (t: string): [string, string] => { const p = parsePeriod(normalize(t), NOW)!; return [p.from.toISOString(), p.to.toISOString()]; };
  it('reads the last 24 hours in both languages', () => {
    const want: [string, string] = [new Date(2026, 11, 5, 15).toISOString(), NOW.toISOString()];
    expect(span('the last 24 hours')).toEqual(want);
    expect(span('les dernières 24 heures')).toEqual(want);
    expect(span('les 24 dernières heures')).toEqual(want);
  });
  it('reads calendar spans', () => {
    expect(span('yesterday')).toEqual([new Date(2026, 11, 5).toISOString(), new Date(2026, 11, 6).toISOString()]);
    expect(span('le mois dernier')).toEqual([new Date(2026, 10, 1).toISOString(), new Date(2026, 11, 1).toISOString()]);
    expect(span('this week')[0]).toBe(new Date(2026, 10, 30).toISOString());
  });
  it('refuses what is not a period', () => expect(parsePeriod('the big customers', NOW)).toBeNull());
});

describe('navigation', () => {
  it('opens pages in English', () => {
    expect(ids('Open the customers page.')).toEqual(['nav.receivables.partners']);
    expect(ids('show me the general ledger')).toEqual(['nav.ledger.ledger']);
    expect(ids('Go to supplier bills')).toEqual(['nav.payables.bills']);
    expect(ids('take me to my profile please')).toEqual(['nav.profile']);
  });
  it('opens pages in French', () => {
    expect(ids('Ouvre la page des clients', 'fr')).toEqual(['nav.receivables.partners']);
    expect(ids('Affiche le grand livre.', 'fr')).toEqual(['nav.ledger.ledger']);
    expect(ids("Montre-moi les factures fournisseurs s'il te plaît", 'fr')).toEqual(['nav.payables.bills']);
    expect(ids('va sur les tâches', 'fr')).toEqual(['nav.work.tasks']);
  });
  it('understands French whatever the interface language', () => expect(ids('ouvre la banque', 'en')).toEqual(['nav.cash.position']));
  it('prefers the longer page name', () => {
    expect(ids('open the balance âgée fournisseurs', 'fr')).toEqual(['unmatched: open the balance agee fournisseurs']);
    expect(ids('ouvre la balance âgée fournisseurs', 'fr')).toEqual(['nav.finance.supplierAging']);
    expect(ids('ouvre la balance', 'fr')).toEqual(['nav.ledger.trial']);
  });
  it('filters a page by period', () => {
    const p = grammar.parse('Show me all the general ledger transactions for the last 24 hours', 'en', NOW);
    expect(p.steps.map(s => s.command.id)).toEqual(['nav.ledger.ledger.period']);
    const when = p.steps[0].slots['when'] as VoicePeriod;
    expect(when.to.getTime() - when.from.getTime()).toBe(24 * 3600_000);
    expect(grammar.parse('affiche les écritures du grand livre des dernières 24 heures', 'fr', NOW).steps.map(s => s.command.id)).toEqual(['nav.ledger.ledger.period']);
  });
});

describe('chains', () => {
  it('splits on then / puis', () => {
    expect(ids('open the customers page then show the general ledger')).toEqual(['nav.receivables.partners', 'nav.ledger.ledger']);
    expect(ids('ouvre les clients puis affiche le grand livre', 'fr')).toEqual(['nav.receivables.partners', 'nav.ledger.ledger']);
  });
  it('splits on "and" only when both sides are commands', () => {
    expect(ids('open analytics and show 6 months')).toEqual(['nav.crm.planner', 'analytics.range.6m']);
    const p = grammar.parse('select scenario Research and development');
    expect(p.steps.map(s => [s.command.id, s.slots['name']])).toEqual([['analytics.scenario.select', 'Research and development']]);
  });
  it('runs nothing when a part is not understood', () => expect(grammar.parse('open customers then make me a coffee').unmatched).toBe('make me a coffee'));
});

describe('analytics and shell', () => {
  it('reads slots', () => {
    const p = grammar.parse('Create a scenario called Hiring plan with a floor of 450000');
    expect(p.steps[0].command.id).toBe('analytics.scenario.new');
    expect(p.steps[0].slots).toEqual({ name: 'Hiring plan', floor: 450000 });
    expect(p.steps[0].command.writes).toBe(true);
  });
  it('matches the rest', () => {
    expect(ids('show the forecast over 6 months')).toEqual(['analytics.range.6m']);
    expect(ids('affiche la prévision sur trois mois', 'fr')).toEqual(['analytics.range.3m']);
    expect(ids('what is my cash ratio')).toEqual(['analytics.kpi.ratio']);
    expect(ids('apply this scenario to the forecast')).toEqual(['analytics.scenario.apply']);
    expect(ids('switch to French')).toEqual(['shell.language.fr']);
    expect(ids('passe en anglais', 'fr')).toEqual(['shell.language.en']);
    expect(grammar.parse('search for Atlas Textiles').steps[0].slots).toEqual({ query: 'Atlas Textiles' });
    expect(ids('find Atlas Textiles')).toEqual(['shell.search']);
    expect(ids('add a manager')).toEqual(['shell.invite']);
    expect(ids('déconnecte-moi', 'fr')).toEqual(['shell.signOut']);
  });
  it('creates partners with the name as spoken', () => {
    const p = grammar.parse('Create a new customer, ABC consulting.');
    expect([p.steps[0].command.id, p.steps[0].slots['name'], p.steps[0].command.writes]).toEqual(['partners.create.customer', 'ABC consulting', true]);
    const f = grammar.parse('Ajoute un nouveau fournisseur appelé Société Générale des Eaux', 'fr');
    expect([f.steps[0].command.id, f.steps[0].slots['name']]).toEqual(['partners.create.vendor', 'Société Générale des Eaux']);
  });
  it('suggests the nearest commands', () => expect(grammar.suggest('ledger general', 'en', 3).map(s => s.command.id)).toContain('nav.ledger.ledger'));
  it('chains "invoice the quote, discount it, preview" as three steps', () => {
    const p = grammar.parse('Invoice the quote ABC and give it a discount of fifteen percent then open it for preview before I confirm');
    expect(p.steps.map(x => x.command.id)).toEqual(['sales.proposal.invoice', 'sales.form.discount', 'sales.form.preview']);
    expect([p.steps[0].slots['title'], p.steps[1].slots['p']]).toEqual(['ABC', 15]);
    const f = grammar.parse('Facture le devis ABC et applique une remise de 15% puis ouvre l aperçu avant de confirmer', 'fr');
    expect(f.steps.map(x => x.command.id)).toEqual(['sales.proposal.invoice', 'sales.form.discount', 'sales.form.preview']);
  });
});
