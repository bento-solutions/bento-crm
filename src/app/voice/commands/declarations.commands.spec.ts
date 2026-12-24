import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const mine = commands.filter(c => c.module === 'declarations');

describe('Declarations voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('needs the payroll rights, the CNSS file the right to write, and never files or pays by itself', () => {
    expect(mine.length).toBeGreaterThan(40);
    for (const c of mine) {
      expect(c.authority, c.id).toBe(c.id.startsWith('declarations.cnss.download') ? 'PAYROLL_WRITE' : 'PAYROLL_READ');
      expect(!!c.writes, c.id).toBe(false);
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
    expect(ids('show the payroll declarations')).toEqual(['nav.hr.declarations']);
    expect(ids('show the declaration deadlines')).toEqual(['declarations.calendar.open']);
    expect(ids('quelles déclarations sont en retard', 'fr')).toEqual(['declarations.calendar.open']);
    expect(ids('show the cnss declaration')).toEqual(['declarations.cnss.open']);
    expect(ids('affiche la déclaration cnss de novembre', 'fr')).toEqual(['declarations.cnss.open.11']);
    expect(ids('download the damancom file for december')).toEqual(['declarations.cnss.download.12']);
    expect(ids('télécharge le bordereau ir du mois dernier', 'fr')).toEqual(['declarations.ir.pdf']);
    expect(ids('show the annual salary declaration')).toEqual(['declarations.dts.open']);
    expect(ids('affiche la déclaration annuelle des salaires', 'fr')).toEqual(['declarations.dts.open']);
  });
});
