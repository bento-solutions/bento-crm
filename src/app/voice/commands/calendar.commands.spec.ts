import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { calendarCommands } from './calendar.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

const commands = allCommands();
const own = new Set(calendarCommands().map(c => c.id));
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('calendar voice commands', () => {
  it('are part of the product list, with unique ids', () => {
    expect([...own].filter(id => !commands.some(c => c.id === id))).toEqual([]);
    expect(new Set(commands.map(c => c.id)).size).toBe(commands.length);
  });

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  });

  it('moves through the calendar and switches its view', () => {
    expect(ids('next month in the calendar')).toEqual(['calendar.next']);
    expect(ids('previous week in the calendar')).toEqual(['calendar.prev']);
    expect(ids('back to today on the calendar')).toEqual(['calendar.today']);
    expect(ids('show the calendar by week')).toEqual(['calendar.view.week']);
    expect(ids('semaine suivante du calendrier', 'fr')).toEqual(['calendar.next']);
    expect(ids("affiche l'agenda par jour", 'fr')).toEqual(['calendar.view.day']);
  });

  it('opens the event form, shows and hides a source, and reaches Google Calendar', () => {
    expect(ids('create an event called Visit Atlas')).toEqual(['calendar.event.new.titled']);
    expect(ids('new meeting in the calendar')).toEqual(['calendar.event.new']);
    expect(ids('hide the tasks from the calendar')).toEqual(['calendar.source.hide.tasks']);
    expect(ids('show the invoices in the calendar')).toEqual(['calendar.source.show.invoices']);
    expect(ids('masque les congés du calendrier', 'fr')).toEqual(['calendar.source.hide.leave']);
    expect(ids('open the google calendar settings')).toEqual(['calendar.google.open']);
    expect(ids('synchronise le calendrier avec google', 'fr')).toEqual(['calendar.sync']);
  });

  it('switches the display, searches and filters by person', () => {
    expect(ids('show the weekend in the calendar')).toEqual(['calendar.display.show.weekends']);
    expect(ids('hide the finished items from the calendar')).toEqual(['calendar.display.hide.hideDone']);
    expect(ids('show all hours in the calendar')).toEqual(['calendar.hours.all']);
    expect(ids('show only the working hours in the calendar')).toEqual(['calendar.hours.working']);
    expect(ids('search the calendar for Atlas')).toEqual(['calendar.search']);
    expect(ids('clear the calendar search')).toEqual(['calendar.search.clear']);
    expect(ids('filter the calendar by Sara')).toEqual(['calendar.person']);
    expect(ids('show everyone in the calendar')).toEqual(['calendar.person.all']);
    expect(ids('masque le week-end du calendrier', 'fr')).toEqual(['calendar.display.hide.weekends']);
    expect(ids('affiche toutes les heures du calendrier', 'fr')).toEqual(['calendar.hours.all']);
    expect(ids('cherche Atlas dans le calendrier', 'fr')).toEqual(['calendar.search']);
    expect(ids("filtre l'agenda par Sara", 'fr')).toEqual(['calendar.person']);
  });

  it('leaves the schedule of the overview, the tax calendar and the page itself to their own commands', () => {
    expect(ids('next month on the schedule')).toEqual(['overview.calendar.next']);
    expect(ids('open the tax calendar').some(id => own.has(id))).toBe(false);
    expect(ids('open the calendar').some(id => own.has(id))).toBe(false);
    expect(ids('open the calendar').length).toBe(1);
  });
});
