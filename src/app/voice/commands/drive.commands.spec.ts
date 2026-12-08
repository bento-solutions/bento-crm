import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { driveCommands } from './drive.commands';
import { inboundCommands } from './inbound.commands';
import { inboxCommands } from './inbox.commands';
import { VOICE_LANGS, VoiceCommand, VoiceGrammar } from '../voice-parser';

/** The Activity commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const extra = (module: string, own: () => VoiceCommand[]): VoiceCommand[] => (listed.some(c => c.module === module) ? [] : own());
const commands = [...listed, ...extra('inbox', inboxCommands), ...extra('inbound', inboundCommands), ...extra('drive', driveCommands)];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('drive voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'drive')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('understands every phrasing of every command', () => {
    const lost: string[] = [];
    for (const lang of VOICE_LANGS) for (const s of grammar.samples(lang).filter(x => x.command.module === 'drive')) {
      const said = s.example.replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== s.command.id) lost.push(`${s.command.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create a folder called Contracts 2026')).toEqual(['drive.folder.create']);
    expect(ids('new folder')).toEqual(['drive.folder.form']);
    expect(ids('open the folder Contracts')).toEqual(['drive.folder.open']);
    expect(ids('rename this folder to Archive')).toEqual(['drive.folder.rename']);
    expect(ids('delete this folder')).toEqual(['drive.folder.delete']);
    expect(ids('search the files for lease')).toEqual(['drive.search']);
    expect(ids('upload files')).toEqual(['drive.upload']);
    expect(ids('share the file Lease agreement')).toEqual(['drive.file.share']);
    expect(ids('create a share link for 30 days')).toEqual(['drive.share.create.days']);
    expect(ids('rename the file Scan 12 to Lease agreement')).toEqual(['drive.file.rename']);
    expect(ids('move the file Lease agreement to the folder Contracts')).toEqual(['drive.file.move']);
    expect(ids('move the file Lease agreement to the root folder')).toEqual(['drive.file.move.root']);
    expect(ids('delete the file Lease agreement')).toEqual(['drive.file.delete']);
    expect(ids('Crée un dossier appelé Contrats 2026', 'fr')).toEqual(['drive.folder.create']);
    expect(ids('ouvre le dossier Contrats', 'fr')).toEqual(['drive.folder.open']);
    expect(ids('cherche bail dans les fichiers', 'fr')).toEqual(['drive.search']);
    expect(ids('partage le fichier Bail', 'fr')).toEqual(['drive.file.share']);
    expect(ids('supprime le fichier Bail', 'fr')).toEqual(['drive.file.delete']);
    expect(ids('crée un lien de partage pour 7 jours', 'fr')).toEqual(['drive.share.create.days']);
  });

  it('reads the folder name and the number of days', () => {
    expect(grammar.parse('Create a folder called Contracts 2026').steps[0].slots['name']).toBe('Contracts 2026');
    expect(grammar.parse('create a share link for thirty days').steps[0].slots['n']).toBe(30);
    const move = grammar.parse('move the file Lease agreement to the folder Contracts').steps[0];
    expect([move.slots['name'], move.slots['folder']]).toEqual(['Lease agreement', 'Contracts']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('drive.search');
    expect(ids('open the drive')[0]).toMatch(/^nav\./);
    expect(ids('show files')[0]).toMatch(/^nav\./);
  });
});
