import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { dealCommands } from './deals.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The deal page's commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'deal') ? listed : [...listed, ...dealCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('deal voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'deal')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the calls of this deal')).toEqual(['deal.tab.calls']);
    expect(ids('open the deal calendar')).toEqual(['deal.tab.calendar']);
    expect(ids('confirm this deal')).toEqual(['deal.confirm']);
    expect(ids('delete this deal')).toEqual(['deal.delete']);
    expect(ids('add a note on this deal')).toEqual(['deal.log.form.notes']);
    expect(ids('add a note on this deal saying the client wants a discount')).toEqual(['deal.log.notes']);
    expect(ids('log a call on the deal about pricing')).toEqual(['deal.log.calls']);
    expect(ids('mark the follow up send quotation as done')).toEqual(['deal.followup.done']);
    expect(ids('reopen the follow up send quotation')).toEqual(['deal.followup.pending']);
    expect(ids('select day 12 of the deal calendar')).toEqual(['deal.calendar.day']);
    expect(ids('create a purchase order for this deal')).toEqual(['deal.po.form']);
    expect(ids('save the deal purchase order as a draft')).toEqual(['deal.po.draft']);
    expect(ids('assign a task on this deal')).toEqual(['deal.task.form']);
    expect(ids('create a task review deal terms for this deal')).toEqual(['deal.task.titled']);
    expect(ids('create an advance invoice for this deal')).toEqual(['deal.advance.form']);
    expect(ids('create a delivery note for this deal')).toEqual(['deal.deliveryNote.create']);
    expect(ids('create a mission for this deal')).toEqual(['deal.mission.create']);
    expect(ids("affiche les relances de l'affaire", 'fr')).toEqual(['deal.tab.followups']);
    expect(ids('confirme cette affaire', 'fr')).toEqual(['deal.confirm']);
    expect(ids('ajoute une note sur cette affaire disant le client veut une remise', 'fr')).toEqual(['deal.log.notes']);
    expect(ids('crée un bon de commande pour cette affaire', 'fr')).toEqual(['deal.po.form']);
    expect(ids("crée une facture d'acompte pour cette affaire", 'fr')).toEqual(['deal.advance.form']);
    expect(ids('crée un bon de livraison pour cette affaire', 'fr')).toEqual(['deal.deliveryNote.create']);
    expect(ids('marque la relance envoyer le devis comme faite', 'fr')).toEqual(['deal.followup.done']);
  });

  it('leaves the lead page, the generic search and the navigation phrases to their own commands', () => {
    expect(ids('add a note saying call back tomorrow')).toEqual(['lead.log.Note']);
    expect(ids('search for Atlas').some(id => id.startsWith('deal.'))).toBe(false);
    expect(ids('open deals')[0]).toMatch(/^nav\./);
  });
});
