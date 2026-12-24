import { describe, expect, it } from 'vitest';
import { allCommands } from './commands';
import { VoiceGrammar } from './voice-parser';
import { outline, soundAlike } from './voice-sound';

const grammar = new VoiceGrammar(allCommands());
const ids = (text: string, lang: 'en' | 'fr' = 'en'): string[] => soundAlike(text, grammar, lang)?.parsed.steps.map(s => s.command.id) ?? [];

describe('heard wrong', () => {
  it('gives sound-alike words the same outline', () => {
    expect(outline('the leads')).toBe(outline('deletes'));
    expect(outline('delete')).toBe('dld');
  });

  it('recovers "delete" heard as "the leads", name and wording kept', () => {
    const found = soundAlike('The leads customer, which name is ABC consulting.', grammar, 'en');
    expect(found?.parsed.steps.map(s => s.command.id)).toEqual(['partners.delete']);
    expect(found?.parsed.steps[0].slots['name']).toBe('ABC consulting');
  }, 30000); // the sound-alike search tries every command: slow when the whole suite runs in parallel

  it('accepts ways of introducing a name without any rescue', () => {
    for (const said of ['delete the customer whose name is ABC consulting', 'delete customer named ABC consulting', 'delete the customer called ABC consulting']) {
      const parsed = grammar.parse(said, 'en');
      expect(parsed.steps.map(s => s.command.id), said).toEqual(['partners.delete']);
      expect(parsed.steps[0].slots['name'], said).toBe('ABC consulting');
    }
    expect(grammar.parse('supprime le client qui s\'appelle ABC consulting', 'fr').steps[0]?.slots['name']).toBe('ABC consulting');
  });

  it('does not take "and call it" as part of the name', () => {
    const step = grammar.parse('create a customer and call it ABC Consulting', 'en').steps[0];
    expect(step?.command.id).toBe('partners.create.customer');
    expect(step?.slots['name']).toBe('ABC Consulting');
  });

  it('leaves a sentence about nothing alone', () => {
    expect(ids('what is the weather tomorrow')).toEqual([]);
  });
});
