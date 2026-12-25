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
    expect(mine.length).toBe(14);
    for (const c of mine) {
      expect(!!c.writes, c.id).toBe(false);
      if (['recruitment.opening.new', 'recruitment.candidate.new', 'recruitment.application.form', 'recruitment.cv.read', 'recruitment.candidate.hire'].includes(c.id)) expect(c.authority, c.id).toBe('HR_WRITE');
      else if (c.id === 'recruitment.simulate') expect(c.authority).toBe('PAYROLL_READ');
      else if (c.id === 'recruitment.retention' || c.id === 'recruitment.application.link') expect(c.authority).toBe('HR_READ');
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

  it('reads the application form sentences (V75)', () => {
    const said: [string, 'en' | 'fr', string, string | null][] = [
      ['show the applications for accountant', 'en', 'recruitment.applications.show', 'accountant'],
      ['affiche les candidatures du poste comptable', 'fr', 'recruitment.applications.show', 'comptable'],
      ['show the new applications', 'en', 'recruitment.applications.show', null],
      ['copy the application link', 'en', 'recruitment.application.link', null],
      ['copie le lien de candidature du poste comptable', 'fr', 'recruitment.application.link', 'comptable'],
      ['set up the application form', 'en', 'recruitment.application.form', null],
      ['configure le formulaire de candidature', 'fr', 'recruitment.application.form', null],
      ['read the cv of sara alami', 'en', 'recruitment.cv.read', 'sara alami'],
      ['lis ce cv', 'fr', 'recruitment.cv.read', null],
      ['hire this candidate', 'en', 'recruitment.candidate.hire', null],
      ['hire the candidate sara alami', 'en', 'recruitment.candidate.hire', 'sara alami'],
      ['embauche le candidat sara alami', 'fr', 'recruitment.candidate.hire', 'sara alami'],
      ['ajoute une candidature', 'fr', 'recruitment.candidate.new', null],
    ];
    for (const [text, lang, id, name] of said) {
      const got = parse(text, lang);
      expect(got.map(x => x.command.id), text).toEqual([id]);
      expect(got[0].slots['name'] ?? null, text).toBe(name);
    }
  });
});
