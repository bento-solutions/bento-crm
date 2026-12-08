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

describe('inbound voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'inbound')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('understands every phrasing of every command', () => {
    const lost: string[] = [];
    for (const lang of VOICE_LANGS) for (const s of grammar.samples(lang).filter(x => x.command.module === 'inbound')) {
      const said = s.example.replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== s.command.id) lost.push(`${s.command.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show the incoming documents to check')).toEqual(['inbound.status.NEEDS_REVIEW']);
    expect(ids('show booked incoming documents')).toEqual(['inbound.status.BOOKED']);
    expect(ids('list the received documents in error')).toEqual(['inbound.status.FAILED']);
    expect(ids('open the incoming document facture-0042')).toEqual(['inbound.open']);
    expect(ids('approve this document')).toEqual(['inbound.book']);
    expect(ids('convert this document into a supplier invoice')).toEqual(['inbound.book']);
    expect(ids('reject this document')).toEqual(['inbound.ignore']);
    expect(ids('read this document again')).toEqual(['inbound.retry']);
    expect(ids('upload a supplier invoice')).toEqual(['inbound.upload.VENDOR_INVOICE']);
    expect(ids('upload a bank statement to the inbox')).toEqual(['inbound.upload.BANK_STATEMENT']);
    expect(ids('upload a bank statement')[0]).not.toMatch(/^inbound\./);
    expect(ids('the supplier of this document is Atlas Motors')).toEqual(['inbound.supplier']);
    expect(ids('import this statement')).toEqual(['inbound.import']);
    expect(ids('affiche les documents reçus à vérifier', 'fr')).toEqual(['inbound.status.NEEDS_REVIEW']);
    expect(ids('ouvre le document reçu facture-0042', 'fr')).toEqual(['inbound.open']);
    expect(ids('comptabilise ce document', 'fr')).toEqual(['inbound.book']);
    expect(ids('ignore ce document', 'fr')).toEqual(['inbound.ignore']);
    expect(ids('dépose un relevé bancaire', 'fr')).toEqual(['inbound.upload.BANK_STATEMENT']);
  });

  it('leaves the navigation phrases and the sales documents to their own commands', () => {
    expect(ids('open the document inbox')[0]).toMatch(/^nav\./);
    expect(ids('open incoming documents')[0]).toMatch(/^nav\./);
    for (const said of ['new delivery note', 'show all the expense reports']) expect(ids(said)[0]).not.toMatch(/^inbound\./);
  });
});
