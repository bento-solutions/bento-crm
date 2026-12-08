import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';
import { periodFor } from '../../pages/payroll/payroll-period';

const commands = allCommands();
const grammar = new VoiceGrammar(commands);
const parse = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps;
const ids = (said: string, lang: 'en' | 'fr' = 'en') => parse(said, lang).map(s => s.command.id);

describe('payroll voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'payroll')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, 'Salma Bennani');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('opens the page by name', () => {
    expect(ids('open payroll')).toEqual(['nav.hr.employees']);
    expect(ids('ouvre la paie', 'fr')).toEqual(['nav.hr.employees']);
  });

  it('reads natural sentences', () => {
    expect(ids('add an employee')).toEqual(['payroll.employee.new']);
    expect(ids('ajoute un salarié', 'fr')).toEqual(['payroll.employee.new']);
    const find = parse('find the employee Salma Bennani');
    expect(find.map(s => s.command.id)).toEqual(['payroll.employee.find']);
    expect(find[0].slots['name']).toBe('Salma Bennani');
    expect(ids('show the employees who left')).toEqual(['payroll.employees.left']);
    expect(ids('affiche les salariés actifs', 'fr')).toEqual(['payroll.employees.active']);
    expect(ids('what is our monthly payroll')).toEqual(['payroll.total']);
    expect(ids('quelle est notre masse salariale', 'fr')).toEqual(['payroll.total']);
    expect(ids('record the monthly payroll')).toEqual(['payroll.run.new']);
    expect(ids('saisis la paie du mois', 'fr')).toEqual(['payroll.run.new']);
    expect(ids('compute the payroll')).toEqual(['payroll.run.compute']);
    expect(ids('calcule la paie du mois', 'fr')).toEqual(['payroll.run.compute']);
    expect(ids('calculate the payroll for november')).toEqual(['payroll.run.compute.11']);
    expect(ids('work out the january payroll')).toEqual(['payroll.run.compute.1']);
    expect(ids('calcule la paie de décembre', 'fr')).toEqual(['payroll.run.compute.12']);
    expect(ids('prépare les salaires d août', 'fr')).toEqual(['payroll.run.compute.8']);
  });

  it('places a spoken month in the nearest year', () => {
    const dec = new Date(2026, 11, 8);
    expect(periodFor(0, dec)).toBe('2026-12');
    expect(periodFor(11, dec)).toBe('2026-11');
    expect(periodFor(1, dec)).toBe('2027-01');
    expect(periodFor(6, dec)).toBe('2026-06');
    const jan = new Date(2027, 0, 15);
    expect(periodFor(12, jan)).toBe('2026-12');
    expect(periodFor(3, jan)).toBe('2027-03');
  });

  it('needs the ledger rights, the write right for forms', () => {
    for (const c of commands.filter(x => x.module === 'payroll')) {
      const opensForm = c.id.endsWith('.new') || c.id.startsWith('payroll.run.compute');
      expect(c.authority, c.id).toBe(opensForm ? 'LEDGER_WRITE' : 'LEDGER_READ');
      expect(!!c.writes, c.id).toBe(false);
    }
  });
});
