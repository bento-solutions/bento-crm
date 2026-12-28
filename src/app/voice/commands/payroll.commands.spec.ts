import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';
import { excelName, latestRun, modeNotice, periodFor } from '../../pages/payroll/payroll-period';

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
    expect(ids('open the payroll settings')).toEqual(['payroll.settings.open']);
    expect(ids('affiche les paramètres de la paie', 'fr')).toEqual(['payroll.settings.open']);
    expect(ids('show the pay elements')).toEqual(['payroll.elements.open']);
    expect(ids('affiche les rubriques de paie', 'fr')).toEqual(['payroll.elements.open']);
    expect(ids('simulate a salary')).toEqual(['payroll.simulation.open']);
    expect(ids('simule un salaire', 'fr')).toEqual(['payroll.simulation.open']);
    expect(ids('show the payroll breakdown')).toEqual(['payroll.breakdown.open']);
    expect(ids('affiche la ventilation de la paie', 'fr')).toEqual(['payroll.breakdown.open']);
    expect(ids('export the payroll to Excel')).toEqual(['payroll.run.export']);
    expect(ids('exporte la paie en Excel', 'fr')).toEqual(['payroll.run.export']);
    expect(ids('export the employees to Excel')).toEqual(['payroll.employees.export']);
    expect(ids('download the list of employees')).toEqual(['payroll.employees.export']);
    expect(ids('exporte la liste des employés', 'fr')).toEqual(['payroll.employees.export']);
    expect(ids('exporte tous les salariés en Excel', 'fr')).toEqual(['payroll.employees.export']);
    expect(ids('show the org chart')).toEqual(['hr.orgchart.open']);
    expect(ids("affiche l'organigramme", 'fr')).toEqual(['hr.orgchart.open']);
    expect(ids('show the salary grades')).toEqual(['hr.grades.open']);
    expect(ids('affiche la grille de promotion', 'fr')).toEqual(['hr.grid.open']);
    expect(ids('who is outside their bracket')).toEqual(['hr.brackets.open']);
    expect(ids('promote Salma Berrada')).toEqual(['hr.promotion.new']);
    // HR step 3
    expect(ids('show the leave requests')).toEqual(['hr.leave.open']);
    expect(ids('affiche les demandes de congé', 'fr')).toEqual(['hr.leave.open']);
    const leave = parse('record a leave for Karim Alaoui');
    expect(leave.map(s => s.command.id)).toEqual(['hr.leave.new']);
    expect(leave[0].slots['name']).toBe('Karim Alaoui');
    expect(ids('pose un congé pour Karim Alaoui', 'fr')).toEqual(['hr.leave.new']);
    expect(ids('show the team calendar')).toEqual(['hr.leave.calendar']);
    expect(ids('qui est absent ce mois', 'fr')).toEqual(['hr.leave.calendar']);
    expect(ids('show the leave balances')).toEqual(['hr.balances.open']);
    expect(ids('affiche les soldes de congés', 'fr')).toEqual(['hr.balances.open']);
    expect(ids('record a sick leave for Omar Kettani')).toEqual(['hr.sick.new']);
    expect(ids('saisis un arrêt maladie pour Omar Kettani', 'fr')).toEqual(['hr.sick.new']);
    expect(ids('show the documents of Omar Kettani')).toEqual(['hr.documents.open']);
    expect(ids('ouvre le dossier de Omar Kettani', 'fr')).toEqual(['hr.documents.open']);
    expect(ids('open hr management')).toEqual(['nav.hr.hr']);
    expect(ids('promouvoir Salma Berrada', 'fr')).toEqual(['hr.promotion.new']);
    expect(ids('show the career of Salma Berrada')).toEqual(['hr.profile.history']);
    expect(ids('affiche la carrière de Salma Berrada', 'fr')).toEqual(['hr.profile.history']);
    expect(ids('show the family of Salma Berrada')).toEqual(['hr.family.open']);
    expect(ids('affiche la situation familiale de Salma Berrada', 'fr')).toEqual(['hr.family.open']);
    expect(ids('add a relative for Salma Berrada')).toEqual(['hr.family.new']);
    expect(ids('ajoute un proche à Salma Berrada', 'fr')).toEqual(['hr.family.new']);
    expect(ids('show the qualifications of Salma Berrada')).toEqual(['hr.qualifications.open']);
    expect(ids('affiche les diplômes de Salma Berrada', 'fr')).toEqual(['hr.qualifications.open']);
    expect(ids('add a diploma for Salma Berrada')).toEqual(['hr.qualifications.new']);
    expect(ids('ajoute une qualification à Salma Berrada', 'fr')).toEqual(['hr.qualifications.new']);
    expect(ids('open the org chart')).toEqual(['hr.orgchart.open']);
    expect(ids('enter the payroll variables')).toEqual(['payroll.variables.new']);
    expect(ids('saisis les variables du mois', 'fr')).toEqual(['payroll.variables.new']);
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

  it('takes the latest month, whatever the order of the list', () => {
    const runs = ['2026-01', '2026-11', '2026-03'].map(period => ({ period }));
    expect(latestRun(runs)?.period).toBe('2026-11');
    expect(latestRun([])).toBeUndefined();
  });

  it('names the Excel file by the organization, the content and the period', () => {
    expect(excelName('Atlas Trading S.A.', 'payroll', '2026-12')).toBe('Atlas-Trading-S.A-payroll-2026-12.xlsx');
    expect(excelName('A/B: "Négoce"', 'paie', '2026-12')).toBe('A-B-Négoce-paie-2026-12.xlsx');
    expect(excelName('شركة أطلس', 'أجور', '2026-12')).toBe('شركة-أطلس-أجور-2026-12.xlsx');
    expect(excelName('', 'payroll', '2026-12')).toBe('payroll-2026-12.xlsx');
  });

  it('says why a command of the other payroll mode cannot run', () => {
    expect(modeNotice('CALCULATED', 'MANUAL')).toBe('nx.pe.voice.needsCalculated');
    expect(modeNotice('MANUAL', 'CALCULATED')).toBe('nx.pe.voice.needsManual');
    expect(modeNotice('MANUAL', 'MANUAL')).toBeNull();
    expect(modeNotice('CALCULATED', null)).toBeNull();
  });

  it('needs the HR rights for employees and HR, the payroll rights for the payroll, the write right for forms', () => {
    for (const c of commands.filter(x => x.module === 'payroll')) {
      const opensForm = c.id.endsWith('.new') || c.id.startsWith('payroll.run.compute');
      const area = c.id.startsWith('hr.') || c.id.startsWith('payroll.employee') ? 'HR' : 'PAYROLL';
      expect(c.authority, c.id).toBe(`${area}_${opensForm ? 'WRITE' : 'READ'}`);
      expect(!!c.writes, c.id).toBe(false);
    }
  });
});
