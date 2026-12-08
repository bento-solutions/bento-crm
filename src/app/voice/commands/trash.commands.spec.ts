import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { trashCommands } from './trash.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const listed = allCommands();
const commands = listed.some(c => c.module === 'trash') ? listed : [...listed, ...trashCommands()];
const grammar = new VoiceGrammar(commands);
const parse = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps;
const ids = (said: string, lang: 'en' | 'fr' = 'en') => parse(said, lang).map(s => s.command.id);

describe('trash voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'trash')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, 'Atlas Motors');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the deleted deals')).toEqual(['trash.deals.open']);
    expect(ids('open the trash of invoices')).toEqual(['trash.invoices.open']);
    expect(ids('affiche les factures supprimées', 'fr')).toEqual(['trash.invoices.open']);
    expect(ids('ouvre la corbeille des tâches', 'fr')).toEqual(['trash.tasks.open']);
    const restore = parse('restore the customer called Atlas Motors');
    expect(restore.map(s => s.command.id)).toEqual(['trash.partners.restore']);
    expect(restore[0].slots['name']).toBe('Atlas Motors');
    expect(ids('restaure la facture FA-2026-0002', 'fr')).toEqual(['trash.invoices.restore']);
  });

  it('asks before restoring, and needs the delete right of the type', () => {
    for (const c of commands.filter(x => x.module === 'trash')) {
      expect(c.authority, c.id).toBeTruthy();
      expect(!!c.writes, c.id).toBe(c.id.endsWith('.restore'));
    }
  });
});
