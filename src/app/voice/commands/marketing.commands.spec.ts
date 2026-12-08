import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { marketingCommands } from './marketing.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The campaign commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = listed.some(c => c.module === 'marketing') ? listed : [...listed, ...marketingCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('marketing voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'marketing')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create an email campaign called Summer promo')).toEqual(['marketing.create.email']);
    expect(ids('new WhatsApp campaign')).toEqual(['marketing.form.whatsapp']);
    expect(ids('open the campaign Summer promo')).toEqual(['marketing.open']);
    expect(ids('delete this campaign')).toEqual(['campaign.delete']);
    expect(ids('delete the campaign Summer promo')).toEqual(['marketing.delete']);
    expect(ids('mark this campaign as completed')).toEqual(['campaign.status.Completed']);
    expect(ids('filter the audience to lost leads')).toEqual(['campaign.filter.group.lost-leads']);
    expect(ids('filter the audience to leads')).toEqual(['campaign.filter.type.Lead']);
    expect(ids('add the selection to the campaign')).toEqual(['campaign.addSelected']);
    expect(ids('add Atlas Motors to the campaign')).toEqual(['campaign.recipient.add']);
    expect(ids('Crée une campagne SMS appelée Rentrée', 'fr')).toEqual(['marketing.create.sms']);
    expect(ids("passe la campagne en cours d'envoi", 'fr')).toEqual(['campaign.status.Sending']);
    expect(ids('lance la campagne', 'fr')).toEqual(['campaign.launch']);
    expect(ids("filtre l'audience aux prospects perdus", 'fr')).toEqual(['campaign.filter.group.lost-prospects']);
    expect(ids('annule les relances en attente', 'fr')).toEqual(['campaign.followups.cancel']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('campaign.search');
    expect(ids('open campaigns')[0]).toMatch(/^nav\./);
    expect(ids('show whatsapp campaigns')[0]).toMatch(/^nav\./);
  });
});
