import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { missionsCommands } from './missions.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The missions commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(missionsCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...missionsCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('missions voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its module', () =>
    expect(missionsCommands().filter(c => !c.id.startsWith('missions.') || c.module !== 'missions').map(c => c.id)).toEqual([]));

  it('asks for confirmation before changing data, with the authorities the page checks', () => {
    const by = new Map(missionsCommands().map(c => [c.id, c]));
    for (const id of ['missions.delete', 'missions.delete.current', 'missions.status.DONE', 'missions.deliverable.add', 'missions.deliverable.status.DELIVERED',
      'missions.deliverable.delete', 'missions.deliverable.show', 'missions.deliverable.hide', 'missions.deliverable.removeFile', 'missions.cost.delete', 'missions.bill.confirm']) expect(by.get(id)?.writes, id).toBe(true);
    expect(by.get('missions.delete')?.authority).toBe('PARTNERS_WRITE');
    expect(by.get('missions.bill.confirm')?.authority).toBe('INVOICES_CREATE');
    expect(by.get('missions.open')?.authority).toBe('PARTNERS_READ');
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('create a mission')).toEqual(['missions.new']);
    expect(ids('create a mission called Annual accounts 2026')).toEqual(['missions.newNamed']);
    expect(ids('open the mission Annual accounts')).toEqual(['missions.open']);
    expect(ids('close the mission')).toEqual(['missions.close']);
    expect(ids('edit the mission Annual accounts')).toEqual(['missions.edit']);
    expect(ids('edit this mission')).toEqual(['missions.edit.current']);
    expect(ids('delete the mission Annual accounts')).toEqual(['missions.delete']);
    expect(ids('mark the mission Annual accounts as done')).toEqual(['missions.status.DONE']);
    expect(ids('mark this mission as in progress')).toEqual(['missions.status.IN_PROGRESS.current']);
    expect(ids('show the planned missions')).toEqual(['missions.filter.status.PLANNED']);
    expect(ids('show the missions of Atlas Motors')).toEqual(['missions.filter.client']);
    expect(ids('show all the missions')).toEqual(['missions.filter.clear']);
    expect(ids('add a deliverable Liasse fiscale')).toEqual(['missions.deliverable.add']);
    expect(ids('mark the deliverable Liasse fiscale as delivered')).toEqual(['missions.deliverable.status.DELIVERED']);
    expect(ids('delete the deliverable Liasse fiscale')).toEqual(['missions.deliverable.delete']);
    expect(ids('hide the deliverable Liasse fiscale from the client')).toEqual(['missions.deliverable.hide']);
    expect(ids('download the deliverable Liasse fiscale')).toEqual(['missions.deliverable.download']);
    expect(ids('show the mission costs')).toEqual(['missions.tab.costs']);
    expect(ids('show the costs of the mission Annual accounts')).toEqual(['missions.costs.of']);
    expect(ids('manage the costs of this mission')).toEqual(['missions.costs.current']);
    expect(ids('add a mission cost')).toEqual(['missions.cost.new']);
    expect(ids('add a disbursement of 250 dirhams for Atlas Motors')).toEqual(['missions.cost.newFor']);
    expect(ids('delete the disbursement Stamp duty')).toEqual(['missions.cost.delete']);
    expect(ids('show the unbilled costs')).toEqual(['missions.cost.unbilled']);
    expect(ids('show the disbursements of Atlas Motors')).toEqual(['missions.cost.filter.client']);
    expect(ids('bill the costs')).toEqual(['missions.bill.open']);
    expect(ids('bill the costs to Atlas Motors')).toEqual(['missions.bill.openFor']);
    expect(ids('create the cost invoice')).toEqual(['missions.bill.confirm']);
    expect(ids('crée une mission', 'fr')).toEqual(['missions.new']);
    expect(ids('ouvre la mission Bilan 2026', 'fr')).toEqual(['missions.open']);
    expect(ids('marque la mission Bilan 2026 comme terminée', 'fr')).toEqual(['missions.status.DONE']);
    expect(ids('affiche les missions en cours', 'fr')).toEqual(['missions.filter.status.IN_PROGRESS']);
    expect(ids('ajoute un livrable Liasse fiscale', 'fr')).toEqual(['missions.deliverable.add']);
    expect(ids('marque le livrable Liasse fiscale comme livré', 'fr')).toEqual(['missions.deliverable.status.DELIVERED']);
    expect(ids('ajoute un débours', 'fr')).toEqual(['missions.cost.new']);
    expect(ids('affiche les débours non facturés', 'fr')).toEqual(['missions.cost.unbilled']);
    expect(ids('facture les débours à Atlas Motors', 'fr')).toEqual(['missions.bill.openFor']);
    expect(ids('crée la facture des débours', 'fr')).toEqual(['missions.bill.confirm']);
  });

  it('leaves the page and the generic search to their own commands', () => {
    expect(ids('search for Atlas').some(id => own.has(id))).toBe(false);
    expect(ids('open missions').some(id => own.has(id))).toBe(false);
    expect(ids('ouvre les missions', 'fr').some(id => own.has(id))).toBe(false);
  });
});
