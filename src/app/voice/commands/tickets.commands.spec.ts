import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { tasksCommands } from './tasks.commands';
import { ticketsCommands } from './tickets.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The ticket and task commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const commands = [...listed, ...(listed.some(c => c.module === 'tasks') ? [] : tasksCommands()), ...(listed.some(c => c.module === 'tickets') ? [] : ticketsCommands())];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('tickets voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => x.module === 'tickets')) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('Create a ticket called Printer down')).toEqual(['tickets.create']);
    expect(ids('new ticket')).toEqual(['tickets.form']);
    expect(ids('open the ticket Printer down')).toEqual(['tickets.open']);
    expect(ids('close the ticket Printer down')).toEqual(['tickets.status.CLOSED']);
    expect(ids('close this ticket')).toEqual(['ticket.status.CLOSED']);
    expect(ids('mark this ticket as resolved')).toEqual(['ticket.status.RESOLVED']);
    expect(ids('mark this ticket as urgent')).toEqual(['ticket.priority.URGENT']);
    expect(ids('set the priority of the ticket Printer down to high')).toEqual(['tickets.priority.HIGH']);
    expect(ids('set the priority of this ticket to high')).toEqual(['ticket.priority.HIGH']);
    expect(ids('assign this ticket to Sara')).toEqual(['ticket.assign']);
    expect(ids('assign the ticket Printer down to Sara')).toEqual(['tickets.assign']);
    expect(ids('reply to this ticket saying we are on it')).toEqual(['ticket.reply']);
    expect(ids('add an internal note saying waiting for the supplier')).toEqual(['ticket.note']);
    expect(ids('delete this ticket')).toEqual(['ticket.delete']);
    expect(ids('delete the ticket Printer down')).toEqual(['tickets.delete']);
    expect(ids('add the subtask Order toner')).toEqual(['ticket.task.add']);
    expect(ids('add a task Order toner to this ticket')).toEqual(['ticket.task.add']);
    expect(ids('complete the subtask Order toner')).toEqual(['ticket.task.status.Completed']);
    expect(ids('show open tickets')).toEqual(['tickets.filter.status.OPEN']);
    expect(ids('show urgent tickets')).toEqual(['tickets.filter.priority.URGENT']);
    expect(ids('show the tickets assigned to me')).toEqual(['tickets.filter.mine']);
    expect(ids('set the deadline to tomorrow')).toEqual(['ticket.deadline.tomorrow']);
    expect(ids('Crée un ticket appelé Imprimante en panne', 'fr')).toEqual(['tickets.create']);
    expect(ids('ferme ce ticket', 'fr')).toEqual(['ticket.status.CLOSED']);
    expect(ids('ferme le ticket Imprimante en panne', 'fr')).toEqual(['tickets.status.CLOSED']);
    expect(ids('réponds à ce ticket que nous y travaillons', 'fr')).toEqual(['ticket.reply']);
    expect(ids('assigne ce ticket à Sara', 'fr')).toEqual(['ticket.assign']);
    expect(ids('affiche les tickets résolus', 'fr')).toEqual(['tickets.filter.status.RESOLVED']);
    expect(ids('mets la priorité du ticket à haute', 'fr')).toEqual(['ticket.priority.HIGH']);
  });

  it('leaves the generic search and the navigation phrases to their own commands', () => {
    expect(ids('search for Atlas')).not.toContain('tickets.search');
    expect(ids('open tickets')[0]).toMatch(/^nav\./);
    expect(ids('show my tickets')[0]).toMatch(/^nav\./);
  });
});
