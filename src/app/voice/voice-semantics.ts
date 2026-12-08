import { VoiceCommand, VoiceGrammar, VoiceLang, VoiceSample, VoiceStep, VoiceSuggestion, normalize } from './voice-parser';

/**
 * Second chance for a sentence the written phrasings do not match, by meaning instead of by wording.
 * 1. A word the commands never use is swapped for the closest word they do use ("generate" → "create") and the
 *    sentence is matched again, blanks included.
 * 2. Otherwise the whole sentence is compared with every phrasing: a clear winner without blanks runs, the
 *    closest ones become the suggestions. The thresholds below were set against the real model: right
 *    commands scored 0.65 to 0.99, unrelated sentences 0.5 at most. Commands of the page on screen get a small head start.
 * Vectors come from a sentence-embedding model; this file only does the arithmetic.
 */
export type Embed = (texts: string[]) => Promise<Float32Array[]>;

export interface SemanticIndex { vocab: string[]; vocabVec: Float32Array[]; samples: VoiceSample[]; sampleVec: Float32Array[] }
export interface Rescue { steps: VoiceStep[]; understood: string | null; suggestions: VoiceSuggestion[] }

/** Similarity a replacement word needs. */
export const WORD_MIN = 0.8;
/** Similarity, and lead over the runner-up, a whole sentence needs to run without being picked by hand. */
export const SENTENCE_RUN = 0.7;
export const SENTENCE_LEAD = 0.08;
/** Below this a phrasing is not worth suggesting. */
export const SENTENCE_SUGGEST = 0.55;
/** Head start of the commands of the page on screen. */
export const ON_SCREEN = 0.04;

export const dot = (a: Float32Array, b: Float32Array): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export async function buildIndex(grammar: VoiceGrammar, lang: VoiceLang, embed: Embed): Promise<SemanticIndex> {
  const vocab = grammar.vocabulary(lang).filter(w => w.length > 2 && !/\d/.test(w));
  const samples = grammar.samples(lang);
  const vectors = await embed([...vocab, ...samples.map(s => s.text)]);
  return { vocab, vocabVec: vectors.slice(0, vocab.length), samples, sampleVec: vectors.slice(vocab.length) };
}

/** Commands ranked by how close their nearest phrasing is to the sentence. */
export function rank(vector: Float32Array, index: SemanticIndex, onScreen: (c: VoiceCommand) => boolean): { sample: VoiceSample; score: number }[] {
  const best = new Map<string, { sample: VoiceSample; score: number }>();
  index.samples.forEach((sample, i) => {
    const score = dot(vector, index.sampleVec[i]) + (onScreen(sample.command) ? ON_SCREEN : 0);
    const prev = best.get(sample.command.id);
    if (!prev || score > prev.score) best.set(sample.command.id, { sample, score });
  });
  return [...best.values()].sort((a, b) => b.score - a.score);
}

export async function rescue(
  text: string, grammar: VoiceGrammar, lang: VoiceLang, index: SemanticIndex, embed: Embed,
  onScreen: (c: VoiceCommand) => boolean = () => false, now = new Date(),
): Promise<Rescue> {
  const words = text.split(/\s+/).filter(Boolean);
  const known = new Set(grammar.vocabulary(lang));
  const strange = [...new Set(words.map(w => normalize(w)).filter(w => w.length > 2 && !/[\d ]/.test(w) && !known.has(w)))].slice(0, 8);
  if (strange.length && index.vocab.length) {
    const vectors = await embed(strange);
    const swaps = new Map<string, string>();
    strange.forEach((word, i) => {
      let best = -1, score = WORD_MIN;
      index.vocabVec.forEach((v, j) => { const s = dot(vectors[i], v); if (s >= score) { score = s; best = j; } });
      if (best >= 0) swaps.set(word, index.vocab[best]);
    });
    // One word at a time first: the fewer words changed, the less a name can be touched.
    const attempts = [...swaps].map(pair => new Map([pair]));
    if (swaps.size > 1) attempts.push(swaps);
    for (const attempt of attempts) {
      const candidate = words.map(w => attempt.get(normalize(w)) ?? w).join(' ');
      const parsed = grammar.parse(candidate, lang, now);
      if (parsed.unmatched === null && parsed.steps.length) return { steps: parsed.steps, understood: candidate, suggestions: [] };
    }
  }

  const [vector] = await embed([text.toLowerCase()]);
  const ranked = rank(vector, index, onScreen);
  const suggestions = ranked.filter(r => r.score >= SENTENCE_SUGGEST).slice(0, 3).map(r => ({ command: r.sample.command, example: r.sample.example }));
  // The closest command that needs no blank runs when nothing unrelated comes near it. Its own variants
  // ("… for last month") are related: they lead to the same place.
  const related = (a: string, b: string): boolean => a === b || a.startsWith(b + '.') || b.startsWith(a + '.');
  const pick = ranked.find(r => !r.sample.blanks);
  if (pick && pick.score >= SENTENCE_RUN && ranked.every(r => r.score <= pick.score - SENTENCE_LEAD || related(r.sample.command.id, pick.sample.command.id))) {
    const parsed = grammar.parse(pick.sample.text, lang, now);
    if (parsed.unmatched === null && parsed.steps.length) return { steps: parsed.steps, understood: pick.sample.text, suggestions };
  }
  return { steps: [], understood: null, suggestions };
}
