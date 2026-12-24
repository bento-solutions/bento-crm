import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const slots = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps[0]?.slots;
const MODULES = ['pointage', 'validation'];
const mine = commands.filter(c => MODULES.includes(c.module) || c.id === 'hr.time.open' || c.id === 'hr.accounts.open');

describe('Pointage and Validation voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('needs self-service for Pointage, a team for Validation, HR rights for the month, and never writes by itself', () => {
    const right: Record<string, string> = { pointage: 'SELF_SERVICE', validation: 'TEAM_MANAGER' };
    for (const c of mine) {
      expect(c.authority, c.id).toBe(right[c.module] ?? 'HR_READ');
      expect(!!c.writes, c.id).toBe(false);
    }
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of mine) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, 'Karim Alaoui');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('show my timesheet')).toEqual(['time.week.open']);
    expect(ids('affiche ma feuille de temps', 'fr')).toEqual(['time.week.open']);
    expect(ids('submit my timesheet to my manager')).toEqual(['time.week.submit']);
    expect(ids('envoie ma semaine à mon responsable', 'fr')).toEqual(['time.week.submit']);
    expect(ids('request a leave')).toEqual(['time.leave.new']);
    expect(ids('je veux prendre un congé', 'fr')).toEqual(['time.leave.new']);
    expect(ids('show my payslips')).toEqual(['time.payslips.open']);
    expect(ids('montre mes bulletins de paie', 'fr')).toEqual(['time.payslips.open']);
    expect(ids('show the timesheets to validate')).toEqual(['validation.timesheets.open']);
    expect(ids('open the timesheet of Karim Alaoui')).toEqual(['validation.timesheet.open']);
    expect(slots('open the timesheet of Karim Alaoui')?.['name']).toBe('Karim Alaoui');
    expect(ids('enregistre une absence pour Karim Alaoui', 'fr')).toEqual(['validation.absence.new']);
    expect(ids('affiche les congés à valider', 'fr')).toEqual(['validation.leave.open']);
    expect(ids('show the overtime of the month')).toEqual(['hr.time.open']);
    expect(ids('affiche les comptes des salariés', 'fr')).toEqual(['hr.accounts.open']);
  });
});
