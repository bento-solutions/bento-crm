import { VoiceCommand } from '../voice-parser';

const ROUTE = '/settings/brands';
const FR_NEW = 'crée|créer|créez|ajoute|ajouter|ajoutez|nouvelle';

/** One switch of the brand form, saved straight away: active / inactive. */
const setActive = (active: boolean, en: string, fr: string): VoiceCommand => ({
  id: `brands.${active ? 'activate' : 'deactivate'}`, module: 'brands', writes: true, authority: 'PARTNERS_WRITE',
  phrases: { en: [`[${en}] (the) brand {name}`], fr: [`[${fr}] (la) marque {name}`] },
  run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.active', s['name'], active); },
});

/** Brands (Settings → Brands, also a pill of the Customers tab): the product lines leads and campaigns belong to. */
export function brandsCommands(): VoiceCommand[] {
  return [
    {
      id: 'brands.create', module: 'brands', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[create|add|new|register] (a|a new|new) brand (called|named) {name}'],
        fr: [`[${FR_NEW}] (une|une nouvelle) marque (appelée|nommée) {name}`],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.create', s['name']); },
    },
    {
      id: 'brands.form', module: 'brands', authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[create|add|new|register] (a|a new|new) brand', 'open (the) (new) brand form'],
        fr: [`[${FR_NEW}] (une|une nouvelle) marque`],
      },
      run: async ctx => { await ctx.go(ROUTE); await ctx.call('brands.form'); },
    },
    {
      id: 'brands.rename', module: 'brands', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['rename (the) brand {name} [to|as|into] {to}'],
        fr: ['[renomme|renommer|renommez] (la) marque {name} en {to}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.rename', s['name'], s['to']); },
    },
    {
      id: 'brands.edit', module: 'brands', authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[edit|modify|change] (the) brand {name}'],
        fr: ['[modifie|modifier|modifiez|édite|éditer] (la) marque {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.edit', s['name']); },
    },
    setActive(true, 'activate|enable|reactivate|unarchive', 'active|activer|activez|réactive|réactiver'),
    setActive(false, 'deactivate|disable|archive', 'désactive|désactiver|désactivez|archive|archiver|archivez'),
    {
      id: 'brands.default', module: 'brands', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[make|set|use] (the) brand {name} (as) (the) default (brand)', '[make|set|use] {name} (as) the default brand'],
        fr: ['[définis|définir|mets|mettre|utilise|utiliser] (la) marque {name} [par défaut|comme marque par défaut]'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.default', s['name']); },
    },
    {
      id: 'brands.delete', module: 'brands', writes: true, authority: 'PARTNERS_WRITE',
      phrases: {
        en: ['[delete|remove] (the) brand {name}'],
        fr: ['[supprime|supprimer|supprimez|efface|effacer] (la) marque {name}'],
      },
      run: async (ctx, s) => { await ctx.go(ROUTE); await ctx.call('brands.delete', s['name']); },
    },
  ];
}
