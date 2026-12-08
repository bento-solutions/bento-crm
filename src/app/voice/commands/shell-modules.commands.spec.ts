import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VoiceGrammar } from '../voice-parser';

const grammar = new VoiceGrammar(allCommands());
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('top bar module voice commands', () => {
  it('shows and hides a parent module in the top bar', () => {
    expect(ids('show accounts payable in the top bar')).toEqual(['shell.modules.show.payables']);
    expect(ids('hide the general ledger from the top bar')).toEqual(['shell.modules.hide.gl']);
    expect(ids('add hr to the top bar')).toEqual(['shell.modules.show.hr']);
    expect(ids('ajoute les ressources humaines dans la barre du haut', 'fr')).toEqual(['shell.modules.show.hr']);
    expect(ids('retire la trésorerie de la barre du haut', 'fr')).toEqual(['shell.modules.hide.cash']);
  });

  it('opens the modules menu', () => {
    expect(ids('show all modules')).toEqual(['shell.modules']);
    expect(ids('affiche la liste des modules', 'fr')).toEqual(['shell.modules']);
  });

  it('still opens the pages themselves', () => {
    expect(ids('open the general ledger')).toEqual(['nav.ledger.ledger']);
    expect(ids('open supplier invoices')).toEqual(['nav.payables.bills']);
    expect(ids('open payroll')).toEqual(['nav.hr.employees']);
  });
});
