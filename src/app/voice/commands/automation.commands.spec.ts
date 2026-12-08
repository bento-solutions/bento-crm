import { describe, expect, it } from 'vitest';
import { allCommands } from './index';
import { automationCommands } from './automation.commands';
import { VOICE_LANGS, VoiceGrammar } from '../voice-parser';

/** The automation commands next to every other command of the product, whether or not index.ts already lists them. */
const listed = allCommands();
const own = new Set(automationCommands().map(c => c.id));
const commands = listed.some(c => own.has(c.id)) ? listed : [...listed, ...automationCommands()];
const grammar = new VoiceGrammar(commands);
const ids = (said: string, lang: 'en' | 'fr' = 'en') => grammar.parse(said, lang).steps.map(s => s.command.id);

describe('automation voice commands', () => {
  it('keeps ids unique across the product', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));

  it('prefixes every id with its module', () =>
    expect(automationCommands().filter(c => !c.id.startsWith('automation.') || c.module !== 'automation').map(c => c.id)).toEqual([]));

  it('asks for confirmation before changing data, with the authorities the page checks', () => {
    const by = new Map(automationCommands().map(c => [c.id, c]));
    for (const id of ['automation.rule.duplicate', 'automation.rule.delete', 'automation.rule.enable', 'automation.rule.disable', 'automation.rule.save', 'automation.sandbox.run']) expect(by.get(id)?.writes, id).toBe(true);
    expect(by.get('automation.rule.delete')?.authority).toBe('AUTOMATION_RULES_DELETE');
    expect(by.get('automation.rule.enable')?.authority).toBe('AUTOMATION_RULES_WRITE');
    expect(by.get('automation.rule.duplicate')?.authority).toBe('AUTOMATION_RULES_CREATE');
  });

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
    expect(ids('show the automation rules')).toEqual(['automation.tab.rules']);
    expect(ids('open the rule templates')).toEqual(['automation.tab.templates']);
    expect(ids('show the execution logs')).toEqual(['automation.tab.logs']);
    expect(ids('create an automation rule')).toEqual(['automation.rule.new']);
    expect(ids('create an automation rule called Hot leads')).toEqual(['automation.rule.newNamed']);
    expect(ids('edit the automation rule Hot leads')).toEqual(['automation.rule.edit']);
    expect(ids('duplicate the automation rule Hot leads')).toEqual(['automation.rule.duplicate']);
    expect(ids('delete the automation rule Hot leads')).toEqual(['automation.rule.delete']);
    expect(ids('enable the automation rule Hot leads')).toEqual(['automation.rule.enable']);
    expect(ids('turn off the automation rule Hot leads')).toEqual(['automation.rule.disable']);
    expect(ids('test the automation rule Hot leads')).toEqual(['automation.rule.test']);
    expect(ids('save the automation rule')).toEqual(['automation.rule.save']);
    expect(ids('add a condition')).toEqual(['automation.builder.addCondition']);
    expect(ids('add a condition group')).toEqual(['automation.builder.addGroup']);
    expect(ids('add an automated action')).toEqual(['automation.builder.addAction']);
    expect(ids('use the automation template Support Escalation')).toEqual(['automation.template.clone']);
    expect(ids('open the test sandbox')).toEqual(['automation.sandbox.open']);
    expect(ids('test the automations on a deal')).toEqual(['automation.sandbox.entity.Deal']);
    expect(ids('run the dry run')).toEqual(['automation.sandbox.run']);
    expect(ids('turn on the live run')).toEqual(['automation.sandbox.live.on']);
    expect(ids('show the last execution log')).toEqual(['automation.log.last']);
    expect(ids("crée une règle d'automatisation", 'fr')).toEqual(['automation.rule.new']);
    expect(ids("modifie la règle d'automatisation Leads chauds", 'fr')).toEqual(['automation.rule.edit']);
    expect(ids("désactive la règle d'automatisation Leads chauds", 'fr')).toEqual(['automation.rule.disable']);
    expect(ids("supprime la règle d'automatisation Leads chauds", 'fr')).toEqual(['automation.rule.delete']);
    expect(ids('ouvre le bac à sable', 'fr')).toEqual(['automation.sandbox.open']);
    expect(ids("affiche les journaux d'exécution", 'fr')).toEqual(['automation.tab.logs']);
    expect(ids('ajoute une condition', 'fr')).toEqual(['automation.builder.addCondition']);
  });

  it('leaves the page and the generic search to their own commands', () => {
    expect(ids('search for Atlas').some(id => own.has(id))).toBe(false);
    expect(ids('open automation').some(id => own.has(id))).toBe(false);
    expect(ids('ouvre les automatisations', 'fr').some(id => own.has(id))).toBe(false);
  });
});
