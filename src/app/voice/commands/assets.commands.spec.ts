import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { assetsCommands } from './assets.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The assets, tax and inventory commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(assetsCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...assetsCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('assets, tax calendar and inventory voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its module', () =>
    expect(assetsCommands().filter(c => !/^(assets|tax|inventory)\./.test(c.id)).map(c => c.id)).toEqual([]));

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
    expect(ids('add a fixed asset')).toEqual(['assets.new']);
    expect(ids('open the asset Dell server')).toEqual(['assets.open']);
    expect(ids('show the disposed assets')).toEqual(['assets.status.DISPOSED']);
    expect(ids('show the asset register for 2025')).toEqual(['assets.register.year']);
    expect(ids('print the asset register')).toEqual(['assets.register.print']);
    expect(ids('run the monthly depreciation')).toEqual(['assets.depreciate.run']);
    expect(ids('dispose of the asset Dell server')).toEqual(['assets.dispose']);
    expect(ids('delete this asset')).toEqual(['assets.delete.current']);
    expect(ids('mark the vat return as filed')).toEqual(['tax.done.TVA']);
    expect(ids('mark the vat return as paid with 12000 dirhams')).toEqual(['tax.paid.TVA']);
    expect(ids('mark the cnss declaration for Atlas Motors as not applicable')).toEqual(['tax.notApplicable.CNSS']);
    expect(ids('reopen the vat return')).toEqual(['tax.reopen.TVA']);
    expect(ids('show the pending tax deadlines')).toEqual(['tax.filter.status.TODO']);
    expect(ids('add a tax profile for Atlas Motors')).toEqual(['tax.profile.addFor']);
    expect(ids('delete the tax profile of Atlas Motors')).toEqual(['tax.profile.delete']);
    expect(ids('add a product')).toEqual(['inventory.product.new']);
    expect(ids('edit the product Toner')).toEqual(['inventory.product.edit']);
    expect(ids('receive 10 units of Toner')).toEqual(['inventory.receive']);
    expect(ids('issue 5 units of Toner')).toEqual(['inventory.issue']);
    expect(ids('adjust the stock of Toner to 12 units')).toEqual(['inventory.adjust.to']);
    expect(ids('start a stock count')).toEqual(['inventory.count']);
    expect(ids('show the low stock products')).toEqual(['inventory.low']);
    expect(ids('show the stock history of Toner')).toEqual(['inventory.history']);
    expect(ids('ajoute une immobilisation', 'fr')).toEqual(['assets.new']);
    expect(ids('imprime le registre des immobilisations', 'fr')).toEqual(['assets.register.print']);
    expect(ids('lance les amortissements', 'fr')).toEqual(['assets.depreciate.run']);
    expect(ids('marque la déclaration de tva comme déposée', 'fr')).toEqual(['tax.done.TVA']);
    expect(ids('ajoute un profil fiscal pour Atlas Motors', 'fr')).toEqual(['tax.profile.addFor']);
    expect(ids('réceptionne 10 unités de Toner', 'fr')).toEqual(['inventory.receive']);
    expect(ids('ajuste le stock de Toner à 12 unités', 'fr')).toEqual(['inventory.adjust.to']);
    expect(ids('lance un inventaire physique', 'fr')).toEqual(['inventory.count']);
  });

  it('leaves the pages and the generic search to their own commands', () => {
    expect(ids('search for Atlas').some(id => own.has(id))).toBe(false);
    expect(ids('open fixed assets').some(id => own.has(id))).toBe(false);
    expect(ids('open the tax calendar').some(id => own.has(id))).toBe(false);
    expect(ids('open inventory').some(id => own.has(id))).toBe(false);
  });
});
