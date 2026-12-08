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

describe('inbox voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'inbox')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('understands every phrasing of every command', () => {
    const lost: string[] = [];
    for (const lang of VOICE_LANGS) for (const s of grammar.samples(lang).filter(x => x.command.module === 'inbox')) {
      const said = s.example.replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== s.command.id) lost.push(`${s.command.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Open the conversation with Atlas Motors')).toEqual(['inbox.open']);
    expect(ids('show unread conversations')).toEqual(['inbox.filter.unread']);
    expect(ids('show the conversations assigned to me')).toEqual(['inbox.filter.mine']);
    expect(ids('show conversations awaiting a reply')).toEqual(['inbox.filter.unanswered']);
    expect(ids('reply with We ship tomorrow')).toEqual(['inbox.send']);
    expect(ids('send a message to Atlas Motors saying your order is ready')).toEqual(['inbox.sendTo']);
    expect(ids('create a lead from this conversation')).toEqual(['inbox.lead.create']);
    expect(ids('link this conversation to the customer Atlas Motors')).toEqual(['inbox.link']);
    expect(ids('ignore this number')).toEqual(['inbox.ignore']);
    expect(ids('approve the draft reply')).toEqual(['inbox.draft.approve']);
    expect(ids('Ouvre la conversation avec Atlas Motors', 'fr')).toEqual(['inbox.open']);
    expect(ids('affiche les conversations non lues', 'fr')).toEqual(['inbox.filter.unread']);
    expect(ids('réponds avec Nous livrons demain', 'fr')).toEqual(['inbox.send']);
    expect(ids('envoie un message à Atlas Motors disant votre commande est prête', 'fr')).toEqual(['inbox.sendTo']);
    expect(ids('ferme la conversation', 'fr')).toEqual(['inbox.close']);
  });

  it('keeps the spoken name and text apart', () => {
    const step = grammar.parse('send a message to Atlas Motors saying your order is ready').steps[0];
    expect(step.slots['name']).toBe('Atlas Motors');
    expect(step.slots['text']).toBe('your order is ready');
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('inbox.search');
    expect(ids('open the inbox')[0]).toMatch(/^nav\./);
    expect(ids('show conversations')[0]).toMatch(/^nav\./);
  });
});
