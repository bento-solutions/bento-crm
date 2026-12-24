import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const mine = commands.filter(c => c.module === 'compliance');

describe('Compliance voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('reads only, for HR and payroll people', () => {
    expect(mine.length).toBe(5);
    for (const c of mine) {
      expect(!!c.writes, c.id).toBe(false);
      expect(c.authority, c.id).toEqual(['HR_READ', 'PAYROLL_READ']);
    }
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of mine) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang);
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 60000);

  it('reads natural sentences', () => {
    expect(ids('show compliance')).toEqual(['nav.hr.compliance']);
    expect(ids('ouvre la conformité', 'fr')).toEqual(['nav.hr.compliance']);
    expect(ids('who is below the smig')).toEqual(['compliance.errors']);
    expect(ids('qui est sous le smig', 'fr')).toEqual(['compliance.errors']);
    expect(ids('qui fait trop d heures supplémentaires', 'fr')).toEqual(['compliance.errors']);
    expect(ids('affiche les références légales', 'fr')).toEqual(['compliance.references']);
    expect(ids('affiche la conformité du mois dernier', 'fr')).toEqual(['compliance.previous']);
  });
});
