import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { tasksCommands } from './tasks.commands';
import { ticketsCommands } from './tickets.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The task and ticket commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = [...listed, ...(listed.some(c => c.module === 'tasks') ? [] : tasksCommands()), ...(listed.some(c => c.module === 'tickets') ? [] : ticketsCommands())];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);
const lostExamples = (keep: (module: string) => boolean): string[] => {
  const lost: string[] = [];
  for (const c of commands.filter(x => keep(x.module))) for (const lang of VOICE_LANGS) {
    const said = grammar.example(c, lang).replace(/… %/g, '15 %').replace(/…/g, /\.period(\.|$)/.test(c.id) ? (lang === 'fr' ? 'hier' : 'yesterday') : '12');
    const got = ids(said, lang);
    if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
  }
  return lost;
};

describe('tasks voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => expect(lostExamples(m => m === 'tasks')).toEqual([]), 30000);

  it('takes no example away from the other modules', () => expect(lostExamples(m => m !== 'tasks' && m !== 'tickets')).toEqual([]), 30000);

  it('reads natural sentences', () => {
    expect(ids('Create a task called Send the contract')).toEqual(['tasks.create']);
    expect(ids('add a task named Call the bank')).toEqual(['tasks.create']);
    expect(ids('new task')).toEqual(['tasks.form']);
    expect(ids('open the task Send the contract')).toEqual(['tasks.open']);
    expect(ids('complete the task Send the contract')).toEqual(['tasks.status.Completed']);
    expect(ids('mark the task Send the contract as in progress')).toEqual(['tasks.status.InProgress']);
    expect(ids('assign the task Send the contract to Sara')).toEqual(['tasks.assign']);
    expect(ids('set the priority of the task Send the contract to urgent')).toEqual(['tasks.priority.Urgent']);
    expect(ids('set the due date of the task Send the contract to tomorrow')).toEqual(['tasks.due.tomorrow']);
    expect(ids('set the due date of the task Send the contract to in three days')).toEqual(['tasks.due.days']);
    expect(ids('attach the task Send the contract to the ticket Printer down')).toEqual(['tasks.attach']);
    expect(ids('add a task Order toner to the ticket Printer down')).toEqual(['tasks.addToTicket']);
    expect(ids('show overdue tasks')).toEqual(['tasks.scope.overdue']);
    expect(ids('show all tasks')).toEqual(['tasks.scope.all']);
    expect(ids('show urgent tasks')).toEqual(['tasks.filter.priority.Urgent']);
    expect(ids('show the tasks assigned to me')).toEqual(['tasks.filter.mine']);
    expect(ids('show the tasks assigned to Sara')).toEqual(['tasks.filter.assignee']);
    expect(ids('switch to the task board view')).toEqual(['tasks.view.kanban']);
    expect(ids('group the tasks by ticket')).toEqual(['tasks.view.tickets']);
    expect(ids('sort the tasks by due date')).toEqual(['tasks.sort.due']);
    expect(ids('clear the task filters')).toEqual(['tasks.filter.clear']);
    expect(ids('Crée une tâche appelée Envoyer le contrat', 'fr')).toEqual(['tasks.create']);
    expect(ids('termine la tâche Envoyer le contrat', 'fr')).toEqual(['tasks.status.Completed']);
    expect(ids('assigne la tâche Envoyer le contrat à Sara', 'fr')).toEqual(['tasks.assign']);
    expect(ids('affiche les tâches en retard', 'fr')).toEqual(['tasks.scope.overdue']);
    expect(ids("mets l'échéance de la tâche Envoyer le contrat à demain", 'fr')).toEqual(['tasks.due.tomorrow']);
    expect(ids('trie les tâches par priorité', 'fr')).toEqual(['tasks.sort.priority']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('tasks.search');
    expect(ids('open tasks')[0]).toMatch(/^nav\./);
    expect(ids('show my tasks')[0]).toMatch(/^nav\./);
    expect(ids('open the task board')[0]).toMatch(/^nav\./);
  });
});
