import { describe, expect, it } from 'vitest';
import { MAIN_TABS, SETTINGS_PILLS } from '../tabs';
import { SEARCH_ITEMS } from '../shell/search-items';
import { allCommands } from './commands';
import { VOICE_LANGS, VoiceGrammar } from './voice-parser';

/**
 * The rule that keeps the voice bar in step with the product:
 * a page, sub-tab or module that exists must be reachable by voice, in English and in French.
 * Building a new module without its commands fails here.
 */
const commands = allCommands();
const reaches = (route: string, tab?: string) => commands.some(c => c.target?.route === route && (tab === undefined || c.target.tab === tab));

describe('voice coverage', () => {
  it('has a command for every pill of the parent modules', () => {
    // A pill is covered by its own navigation command or by any command that opens the same page and tab.
    const opens = (route: string, tab: string | undefined, isDefault: boolean) =>
      commands.some(c => c.target?.route === route && (c.target.tab === tab || (isDefault && !c.target.tab)));
    const missing = MAIN_TABS.flatMap(m => m.pills.filter(p => !opens(p.route, p.tab, !!p.defaultTab)).map(p => `${m.key}.${p.key}`));
    expect(missing).toEqual([]);
  });
  it('has a command for every settings section', () => {
    expect(SETTINGS_PILLS.filter(p => !commands.some(c => c.id === `nav.settings.${p.key}`)).map(p => p.key)).toEqual([]);
  });
  it('has a command for every page and sub-tab of the search catalogue', () => {
    expect(SEARCH_ITEMS.filter(i => !reaches(i.mainRoute, i.tab)).map(i => `${i.mainRoute}?tab=${i.tab ?? ''}`)).toEqual([]);
  });
  it('gives every command English and French phrasings', () => {
    expect(commands.filter(c => VOICE_LANGS.some(l => !c.phrases[l]?.length)).map(c => c.id)).toEqual([]);
  });
  it('has unique ids', () => expect(new Set(commands.map(c => c.id)).size).toBe(commands.length));
  it('understands its own example of every command', () => {
    const grammar = new VoiceGrammar(commands);
    const lost: string[] = [];
    for (const c of commands) for (const lang of VOICE_LANGS) {
      const said = grammar.example(c, lang).replace(/… %/g, '15 %').replace(/…/g, /\.period(\.|$)/.test(c.id) ? (lang === 'fr' ? 'hier' : 'yesterday') : '12');
      const got = grammar.parse(said, lang).steps.map(s => s.command.id);
      if (got.length !== 1 || got[0] !== c.id) lost.push(`${c.id} [${lang}] "${said}" -> ${got.join(',') || 'nothing'}`);
    }
    expect(lost).toEqual([]);
    // Parses every example of the product (about 900 commands): seconds, not milliseconds.
  }, 60000);
});
