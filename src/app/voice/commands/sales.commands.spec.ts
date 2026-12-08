import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { salesCommands } from './sales.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The sales commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'sales') ? listed : [...listed, ...salesCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('sales voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'sales')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create a deal called Atlas cloud migration')).toEqual(['sales.deal.create']);
    expect(ids('new deal')).toEqual(['sales.deal.form']);
    expect(ids('open the deal Atlas cloud migration')).toEqual(['sales.deal.open']);
    expect(ids('move the deal Atlas cloud migration to confirmed')).toEqual(['sales.deal.stage.Confirmed']);
    expect(ids('mark the deal Atlas cloud migration as won')).toEqual(['sales.deal.stage.ClosedWon']);
    expect(ids('log a call on the deal Atlas cloud migration')).toEqual(['sales.deal.log.calls']);
    expect(ids('create a purchase order for the deal Atlas cloud migration')).toEqual(['sales.deal.po']);
    expect(ids('show the deals board')).toEqual(['sales.view.board']);
    expect(ids('create a quote called Datacenter refresh')).toEqual(['sales.proposal.create']);
    expect(ids('send the proposal Datacenter refresh')).toEqual(['sales.proposal.send']);
    expect(ids('convert the quote Datacenter refresh into a deal')).toEqual(['sales.proposal.convert']);
    expect(ids('receive the purchase order BC 4027')).toEqual(['sales.po.receive']);
    expect(ids('bill the purchase order BC 4027')).toEqual(['sales.po.bill']);
    expect(ids('Crée une affaire appelée Migration Atlas', 'fr')).toEqual(['sales.deal.create']);
    expect(ids("passe l'affaire Migration Atlas en gagnée", 'fr')).toEqual(['sales.deal.stage.ClosedWon']);
    expect(ids('envoie le devis Refonte datacenter', 'fr')).toEqual(['sales.proposal.send']);
    expect(ids('ouvre le bon de commande BC 4027', 'fr')).toEqual(['sales.po.open']);
  });

  it('leaves the navigation phrases to their own commands', () => {
    expect(ids('open deals')[0]).toMatch(/^nav\./);
    expect(ids('show proposals')[0]).toMatch(/^nav\./);
    expect(ids('open purchase orders')[0]).toMatch(/^nav\./);
  });
});
