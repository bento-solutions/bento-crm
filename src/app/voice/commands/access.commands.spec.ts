import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const slots = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps[0]?.slots;

describe('access management voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('needs the access management right and never saves by itself', () => {
    for (const c of commands.filter(x => x.module === 'access')) {
      expect(c.authority, c.id).toBe('ACCESS_MANAGE');
      expect(!!c.writes, c.id).toBe(false);
    }
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'access')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, 'Salma Bennani');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('change the access of Salma Bennani')).toEqual(['access.user.edit']);
    expect(slots('change the access of Salma Bennani')?.['name']).toBe('Salma Bennani');
    expect(ids('modifie les accès de Salma Bennani', 'fr')).toEqual(['access.user.edit']);
    expect(ids('show the job roles')).toEqual(['access.jobRoles.open']);
    expect(ids('affiche les rôles métier', 'fr')).toEqual(['access.jobRoles.open']);
    expect(ids('create a job role')).toEqual(['access.jobRole.new']);
    expect(ids("affiche les rôles d'accès", 'fr')).toEqual(['access.roles.open']);
    expect(ids('show the access log')).toEqual(['access.log.open']);
    expect(ids('ouvre la gestion des accès', 'fr')).toEqual(['nav.settings.access']);
  });
});
