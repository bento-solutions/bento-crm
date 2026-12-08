import { describe, expect, it } from 'vitest';
import { VoiceCommand, VoiceGrammar } from './voice-parser';
import { ON_SCREEN, Embed, buildIndex, rank, rescue } from './voice-semantics';

/** Stand-in for the embedding model: every word points along the axis of its meaning; a sentence is the sum of its words. */
const MEANINGS: Record<string, number> = {
  create: 0, generate: 0, make: 0, customer: 1, client: 1, called: 2, open: 3, show: 3, display: 3, ledger: 4, books: 4, accounting: 4,
  general: 5, invoices: 6, bills: 6, the: 7, a: 7,
};
const embed: Embed = async texts => texts.map(text => {
  const v = new Float32Array(16);
  for (const w of text.toLowerCase().split(/\s+/)) v[MEANINGS[w] ?? 8 + (w.length % 8)] += 1;
  const norm = Math.hypot(...v) || 1;
  return v.map(x => x / norm);
});

const ran: string[] = [];
const commands: VoiceCommand[] = [
  { id: 'partners.create.customer', module: 'partners', writes: true, phrases: { en: ['create (a) customer (called) {name}'], fr: ['crée (un) client {name}'] }, run: (_c, s) => { ran.push('create ' + s['name']); } },
  { id: 'ledger.open', module: 'ledger', phrases: { en: ['open (the) general ledger'], fr: ['ouvre le grand livre'] }, run: () => { ran.push('ledger'); } },
  { id: 'invoices.open', module: 'sales', phrases: { en: ['open (the) invoices'], fr: ['ouvre les factures'] }, run: () => { ran.push('invoices'); } },
];
const grammar = new VoiceGrammar(commands);

describe('similar wording', () => {
  it('swaps a word the commands never use for the closest one they do, and keeps the blank', async () => {
    const index = await buildIndex(grammar, 'en', embed);
    const found = await rescue('generate a customer called Atlas Textiles', grammar, 'en', index, embed);
    expect(found.steps.map(s => s.command.id)).toEqual(['partners.create.customer']);
    expect(found.steps[0].slots['name']).toBe('Atlas Textiles');
    expect(found.understood).toBe('create a customer called Atlas Textiles');
  });

  it('runs a command without blanks when the whole sentence clearly means it', async () => {
    const index = await buildIndex(grammar, 'en', embed);
    const found = await rescue('display the general accounting books', grammar, 'en', index, embed);
    expect(found.steps.map(s => s.command.id)).toEqual(['ledger.open']);
  });

  it('only suggests when nothing is clearly meant', async () => {
    const index = await buildIndex(grammar, 'en', embed);
    const found = await rescue('what is the weather tomorrow', grammar, 'en', index, embed);
    expect(found.steps).toEqual([]);
  });

  it('gives the commands of the page on screen a head start', async () => {
    const index = await buildIndex(grammar, 'en', embed);
    const [vector] = await embed(['display it']);
    const score = (onScreen: boolean): number => rank(vector, index, c => onScreen && c.id === 'ledger.open').find(r => r.sample.command.id === 'ledger.open')!.score;
    expect(score(true) - score(false)).toBeCloseTo(ON_SCREEN);
  });
});
