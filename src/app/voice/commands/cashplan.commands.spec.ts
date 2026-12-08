import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const parse = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps;
const ids = (said: string, lang: 'en' | 'fr' = 'en') => parse(said, lang).map(s => s.command.id);

describe('cash plan voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'cashplan')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '6');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('opens the page by name', () => {
    expect(ids('open the cash plan')).toEqual(['nav.cash.cashPlan']);
    expect(ids('how much payroll is in the cash plan')).toEqual(['cashplan.payroll']);
    expect(ids('combien de salaires dans le plan de trésorerie', 'fr')).toEqual(['cashplan.payroll']);
    expect(ids('ouvre le plan de trésorerie', 'fr')).toEqual(['nav.cash.cashPlan']);
  });

  it('reads natural sentences and their numbers', () => {
    const months = parse('show the cash plan over six months');
    expect(months.map(s => s.command.id)).toEqual(['cashplan.months']);
    expect(months[0].slots['n']).toBe(6);
    expect(parse('plan de trésorerie sur vingt quatre mois', 'fr')[0].slots['n']).toBe(24);
    expect(ids('include the pipeline')).toEqual(['cashplan.pipeline.on']);
    expect(ids('cash plan without the pipeline')).toEqual(['cashplan.pipeline.off']);
    expect(ids('retire le pipeline', 'fr')).toEqual(['cashplan.pipeline.off']);
    const band = parse('set the safety margin to 2000 dirhams');
    expect(band.map(s => s.command.id)).toEqual(['cashplan.band']);
    expect(band[0].slots['amount']).toBe(2000);
    expect(ids('when are we short of cash')).toEqual(['cashplan.red']);
    expect(ids('quand sommes-nous à découvert ?', 'fr')).toEqual(['cashplan.red']);
    expect(ids('what is our lowest point')).toEqual(['cashplan.lowest']);
    expect(ids('are we covered in march')).toEqual(['cashplan.month.3']);
    expect(ids('sommes-nous couverts en août', 'fr')).toEqual(['cashplan.month.8']);
  });

  it('only reads: nothing to confirm, and needs the payments right', () => {
    for (const c of commands.filter(x => x.module === 'cashplan')) {
      expect(c.authority, c.id).toBe('PAYMENTS_READ');
      expect(!!c.writes, c.id).toBe(false);
    }
  });
});
