import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const parse = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps;
const ids = (said: string, lang: 'en' | 'fr' = 'en') => parse(said, lang).map(s => s.command.id);
const mine = commands.filter(c => c.module === 'recruitment');

describe('Recruitment voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('lets HR write, hiring managers read, and never moves or hires by itself', () => {
    expect(mine.length).toBe(9);
    for (const c of mine) {
      expect(!!c.writes, c.id).toBe(false);
      if (c.id === 'recruitment.opening.new' || c.id === 'recruitment.candidate.new') expect(c.authority, c.id).toBe('HR_WRITE');
      else if (c.id === 'recruitment.simulate') expect(c.authority).toBe('PAYROLL_READ');
      else if (c.id === 'recruitment.retention') expect(c.authority).toBe('HR_READ');
      else expect(c.authority, c.id).toEqual(['HR_READ', 'HIRING_MANAGER']);
    }
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of mine) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, 'commercial terrain');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 60000);

  it('reads natural sentences', () => {
    expect(ids('show recruitment')).toEqual(['nav.hr.recruitment']);
    expect(ids('affiche le recrutement', 'fr')).toEqual(['nav.hr.recruitment']);
    expect(ids('create a new job opening')).toEqual(['recruitment.opening.new']);
    expect(ids("crée une nouvelle offre d'emploi", 'fr')).toEqual(['recruitment.opening.new']);
    expect(ids('ajoute un candidat', 'fr')).toEqual(['recruitment.candidate.new']);
    expect(ids('show the open positions')).toEqual(['recruitment.openings.open']);
    expect(ids('affiche les postes à pourvoir', 'fr')).toEqual(['recruitment.openings.open']);
    expect(ids('affiche le tableau des candidats', 'fr')).toEqual(['recruitment.view.board']);
    expect(ids('show the list of candidates')).toEqual(['recruitment.view.list']);
    expect(ids('combien coûte ce poste', 'fr')).toEqual(['recruitment.simulate']);
    const show = parse('ouvre le poste commercial terrain', 'fr');
    expect(show.map(s => s.command.id)).toEqual(['recruitment.opening.show']);
    expect(String(show[0].slots['name'])).toBe('commercial terrain');
  });
});
