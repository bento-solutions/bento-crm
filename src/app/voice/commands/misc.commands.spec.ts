import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { miscCommands } from './misc.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The pay page, hub, shell, analytics and overview commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(miscCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...miscCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('pay page, module hub, shell panels, analytics tabs and overview board voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its family of handlers', () =>
    expect(miscCommands().filter(c => !/^(pay|hub|shell|assistant|analytics|overview)\./.test(c.id)).map(c => c.id)).toEqual([]));

  it('asks before anything that changes data', () =>
    expect(['pay.checkout', 'shell.notifications.readAll', 'overview.layout.reset', 'overview.tile.show', 'overview.tile.hide', 'overview.focus.next', 'overview.focus.run']
      .filter(id => !miscCommands().find(c => c.id === id)?.writes)).toEqual([]));

  it('understands its own example of every command, in English and French', () => {
    const lost: string[] = [];
    for (const c of commands.filter(x => own.has(x.id))) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/…/g, '12');
      const got = ids(said, lang);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
  }, 30000);

  it('reads natural sentences', () => {
    expect(ids('pay now')).toEqual(['pay.checkout']);
    expect(ids('pay this invoice by card')).toEqual(['pay.checkout']);
    expect(ids('download the invoice pdf')).toEqual(['pay.pdf']);
    expect(ids('open the crm hub')).toEqual(['hub.module.crm']);
    expect(ids('show the general ledger hub')).toEqual(['hub.module.gl']);
    expect(ids('open Trial balance from the hub')).toEqual(['hub.open']);
    expect(ids('open the assistant panel')).toEqual(['shell.assistant.open']);
    expect(ids('close the assistant')).toEqual(['shell.assistant.close']);
    expect(ids('reset the assistant conversation')).toEqual(['assistant.reset']);
    expect(ids('open the notifications drawer')).toEqual(['shell.drawer.notifications']);
    expect(ids('show my inbox drawer')).toEqual(['shell.drawer.inbox']);
    expect(ids('close the notifications drawer')).toEqual(['shell.drawer.close']);
    expect(ids('mark all notifications as read')).toEqual(['shell.notifications.readAll']);
    expect(ids('open help and support')).toEqual(['shell.support.open']);
    expect(ids('report a problem')).toEqual(['shell.support.open']);
    expect(ids('close the support form')).toEqual(['shell.support.close']);
    expect(ids('show sales in dollars')).toEqual(['analytics.currency.USD']);
    expect(ids('show the customer 360 of Atlas Motors')).toEqual(['analytics.customer360.select']);
    expect(ids('customize my dashboard')).toEqual(['overview.customize.on']);
    expect(ids('customize my day')).toEqual(['overview.customize.day']);
    expect(ids('stop customizing')).toEqual(['overview.customize.off']);
    expect(ids('reset the dashboard layout')).toEqual(['overview.layout.reset']);
    expect(ids('add the tile late payers to my dashboard')).toEqual(['overview.tile.show']);
    expect(ids('remove the campaigns tile from the dashboard')).toEqual(['overview.tile.hide']);
    expect(ids('do my next focus item')).toEqual(['overview.focus.next']);
    expect(ids('handle the focus item Call Atlas Motors')).toEqual(['overview.focus.run']);
    expect(ids('open the task queue')).toEqual(['overview.queue.tasks']);
    expect(ids('show the urgent tickets queue')).toEqual(['overview.queue.tickets.urgent']);
    expect(ids('open my biggest deal')).toEqual(['overview.deal.top']);
    expect(ids('show my open tickets from my day')).toEqual(['overview.mine.tickets']);
    expect(ids('next month on the schedule')).toEqual(['overview.calendar.next']);
    expect(ids('back to today on the team schedule')).toEqual(['overview.calendar.today']);
    expect(ids('payer maintenant', 'fr')).toEqual(['pay.checkout']);
    expect(ids('ouvre le hub crm', 'fr')).toEqual(['hub.module.crm']);
    expect(ids("ouvre le panneau de l'assistant", 'fr')).toEqual(['shell.assistant.open']);
    expect(ids("ferme l'assistant", 'fr')).toEqual(['shell.assistant.close']);
    expect(ids('ouvre le panneau des notifications', 'fr')).toEqual(['shell.drawer.notifications']);
    expect(ids('marque toutes les notifications comme lues', 'fr')).toEqual(['shell.notifications.readAll']);
    expect(ids('contacte le support', 'fr')).toEqual(['shell.support.open']);
    expect(ids('affiche les ventes en euros', 'fr')).toEqual(['analytics.currency.EUR']);
    expect(ids('affiche la vue 360 de Atlas Motors', 'fr')).toEqual(['analytics.customer360.select']);
    expect(ids('personnalise le tableau de bord', 'fr')).toEqual(['overview.customize.on']);
    expect(ids('ajoute la tuile campagnes au tableau de bord', 'fr')).toEqual(['overview.tile.show']);
    expect(ids('affiche la file des tâches urgentes', 'fr')).toEqual(['overview.queue.tasks.urgent']);
    expect(ids('ouvre la plus grosse affaire', 'fr')).toEqual(['overview.deal.top']);
    expect(ids('mois suivant du planning', 'fr')).toEqual(['overview.calendar.next']);
  });

  it('leaves the pages, the alerts popover and the generic search to their own commands', () => {
    expect(ids('search for Atlas').some(id => own.has(id))).toBe(false);
    expect(ids('open the assistant').some(id => own.has(id))).toBe(false);
    expect(ids('open notifications').some(id => own.has(id))).toBe(false);
    expect(ids('open my day').some(id => own.has(id))).toBe(false);
    expect(ids('open sales performance').some(id => own.has(id))).toBe(false);
    expect(ids('open customer 360').some(id => own.has(id))).toBe(false);
    expect(ids('open the inbox').some(id => own.has(id))).toBe(false);
    expect(ids('open support').some(id => own.has(id))).toBe(false);
    expect(ids('show the tickets assigned to me').some(id => own.has(id))).toBe(false);
    expect(ids('show the latest alerts')).toEqual(['shell.alerts']);
  });
});
