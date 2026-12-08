import { VoiceGrammar, VoiceLang, VoiceParse, normalize } from './voice-parser';

/**
 * Second chance for a sentence that was heard wrong: speech recognition writes what it heard as real words
 * ("the leads customer…" for "delete customer…"). One, two or three neighbouring words are swapped for a
 * command word that sounds the same, and the sentence is matched again.
 */

/** Consonant outline of a word: vowels dropped, look-alike sounds merged (d/t/th, b/p, k/g/c/q, f/v/ph, s/z). */
export function outline(text: string): string {
  return normalize(text).replace(/ /g, '')
    .replace(/th/g, 'd').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/x/g, 'ks')
    .replace(/[aeiouyhw]/g, '')
    .replace(/t/g, 'd').replace(/p/g, 'b').replace(/[gcq]/g, 'k').replace(/v/g, 'f').replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const MAX_TRIES = 40;

export function soundAlike(text: string, grammar: VoiceGrammar, lang: VoiceLang, now = new Date()): { parsed: VoiceParse; understood: string } | null {
  const words = text.split(/\s+/).filter(w => normalize(w));
  // Only words long enough to have an outline worth comparing can be put in.
  const vocab = grammar.vocabulary(lang).map(word => ({ word, shape: outline(word) })).filter(v => v.shape.length >= 3);
  const tries: { from: number; count: number; word: string; cost: number }[] = [];
  for (let from = 0; from < words.length; from++) {
    for (let count = 1; count <= 3 && from + count <= words.length; count++) {
      const heard = normalize(words.slice(from, from + count).join(' '));
      const shape = outline(heard);
      if (shape.length < 2) continue;
      for (const v of vocab) {
        if (v.word === heard) continue;
        const d = distance(shape, v.shape);
        if (d <= 1 && Math.abs(shape.length - v.shape.length) <= 1) tries.push({ from, count, word: v.word, cost: d + count * 0.01 });
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);
  for (const t of tries.slice(0, MAX_TRIES)) {
    const candidate = [...words.slice(0, t.from), t.word, ...words.slice(t.from + t.count)].join(' ');
    const parsed = grammar.parse(candidate, lang, now);
    if (parsed.unmatched === null && parsed.steps.length) return { parsed, understood: candidate };
  }
  return null;
}
