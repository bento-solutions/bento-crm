import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { dataImportCommands } from './data-import.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const own = new Set(dataImportCommands().map(c => c.id));
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('data import voice commands', () => {
  it('are part of the product list, with unique ids', () => {
    expect([...own].filter(id => !commands.some(c => c.id === id))).toEqual([]);
    expect(new Set(commands.map(c => c.id)).size).toBe(commands.length);
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  });

  it('opens the page, its history and the kind of record to import', () => {
    expect(ids('open the data import').length).toBe(1);
    expect(ids('show the import history')).toEqual(['import.history']);
    expect(ids('show only my imports')).toEqual(['import.owner.mine']);
    expect(ids('import companies')).toEqual(['import.kind.companies']);
    expect(ids('import a file of contacts')).toEqual(['import.kind.contacts']);
    expect(ids('importe des tâches', 'fr')).toEqual(['import.kind.tasks']);
    expect(ids('importer un fichier de produits', 'fr')).toEqual(['import.kind.products']);
    expect(ids('affiche tous les imports', 'fr')).toEqual(['import.owner.all']);
  });

  it('downloads a sample, explains the columns, and runs or cancels the import', () => {
    expect(ids('download the sample csv for companies')).toEqual(['import.sample.csv.companies']);
    expect(ids('télécharge le modèle excel des événements', 'fr')).toEqual(['import.sample.xlsx.events']);
    expect(ids('which columns for the tasks')).toEqual(['import.help.tasks']);
    expect(ids('how do i export my data')).toEqual(['import.export']);
    expect(ids('run the import')).toEqual(['import.run']);
    expect(ids("annule l'import", 'fr')).toEqual(['import.cancel']);
    expect(commands.find(c => c.id === 'import.run')?.writes).toBe(true);
  });

  it('leaves leads, bank statements and drive files to their own imports', () => {
    expect(ids('import leads')).toEqual(['partners.leads.import']);
    expect(ids('import a bank statement')).toEqual(['bank.accounts.import']);
    expect(ids('importe un relevé', 'fr')).toEqual(['bank.accounts.import']);
    expect(ids('import a file').some(id => own.has(id))).toBe(false);
  });
});
