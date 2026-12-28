import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { readContributions } from '../../pages/payroll/contributions-core';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const mine = commands.filter(c => c.module === 'declarations');

describe('Declarations voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('needs the payroll rights, the CNSS file and the CIMR payment the right to write, and never files or pays by itself', () => {
    expect(mine.length).toBeGreaterThan(40);
    for (const c of mine) {
      expect(c.authority, c.id).toBe(/^declarations\.(cnss\.download|cimr\.pay)/.test(c.id) ? 'PAYROLL_WRITE' : 'PAYROLL_READ');
      expect(!!c.writes, c.id).toBe(false);
    }
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of mine) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang);
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 60000);

  it('hands the whole request over to the export', async () => {
    const calls: unknown[][] = [];
    const ctx = { go: async () => undefined, call: async (...a: unknown[]) => { calls.push(a); }, session: new Map() };
    for (const [said, lang] of [['export AMO and CIMR details for 2026', 'en'], ["exporte l'IR de février", 'fr']] as const) {
      const step = grammar.parse(said, lang).steps[0];
      await step.command.run(ctx, step.slots);
    }
    expect(calls.map(c => c[0])).toEqual(['declarations.contributions.export', 'declarations.contributions.export']);
    expect(readContributions(String(calls[0][1]))).toMatchObject({ period: '2026', contributions: ['AMO', 'CIMR'] });
    expect(readContributions(String(calls[1][1])).contributions).toEqual(['IR']);
    expect(readContributions(String(calls[1][1])).period).toMatch(/-02$/);
  });

  it('reads natural sentences', () => {
    expect(ids('show the payroll declarations')).toEqual(['nav.hr.declarations']);
    expect(ids('show the declaration deadlines')).toEqual(['declarations.calendar.open']);
    expect(ids('quelles déclarations sont en retard', 'fr')).toEqual(['declarations.calendar.open']);
    expect(ids('show the cnss declaration')).toEqual(['declarations.cnss.open']);
    expect(ids('affiche la déclaration cnss de novembre', 'fr')).toEqual(['declarations.cnss.open.11']);
    expect(ids('download the damancom file for december')).toEqual(['declarations.cnss.download.12']);
    expect(ids('télécharge le bordereau ir du mois dernier', 'fr')).toEqual(['declarations.ir.pdf']);
    expect(ids('export the AMO details for January')).toEqual(['declarations.contributions.amo']);
    expect(ids('export AMO and CIMR details for 2026')).toEqual(['declarations.contributions.amo']);
    expect(ids('export the income tax details for last month')).toEqual(['declarations.contributions.ir']);
    expect(ids('export the contributions for 2026')).toEqual(['declarations.contributions.all']);
    expect(ids('exporte la CNSS et la CIMR de 2026', 'fr')).toEqual(['declarations.contributions.cnss']);
    expect(ids("exporte le détail de l'AMO de janvier", 'fr')).toEqual(['declarations.contributions.amo']);
    expect(ids("télécharge l'IR de février", 'fr')).toEqual(['declarations.contributions.ir']);
    expect(ids('download the cnss file')).toEqual(['declarations.cnss.download']);
    expect(ids('download the cnss file for december')).toEqual(['declarations.cnss.download.12']);
    expect(ids('show the cimr contributions')).toEqual(['declarations.cimr.open']);
    expect(ids('affiche la cimr de novembre', 'fr')).toEqual(['declarations.cimr.open.11']);
    expect(ids('record the cimr payment for november')).toEqual(['declarations.cimr.pay.11']);
    expect(ids('enregistre le paiement de la cimr', 'fr')).toEqual(['declarations.cimr.pay']);
    expect(ids("enregistre le paiement cimr d'octobre", 'fr')).toEqual(['declarations.cimr.pay.10']);
    expect(ids('export the CIMR details for 2026')).toEqual(['declarations.contributions.cimr']);
    expect(ids('show the annual salary declaration')).toEqual(['declarations.dts.open']);
    expect(ids('affiche la déclaration annuelle des salaires', 'fr')).toEqual(['declarations.dts.open']);
  });
});
