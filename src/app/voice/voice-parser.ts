/**
 * Deterministic voice command parser: a transcript goes in, matched commands come out.
 * No language model is involved; every command is a set of written phrasings.
 *
 * Phrase syntax:
 *   word            a literal word
 *   [a|b c]         one of these, required
 *   (a|b c)         one of these, optional
 *   {name}          free text slot
 *   {name:number}   a number          {name:percent}  a number followed by %
 *   {name:period}   a time span such as "last 24 hours" or "le mois dernier"
 */
export type VoiceLang = 'en' | 'fr';
export const VOICE_LANGS: VoiceLang[] = ['en', 'fr'];

export interface VoicePeriod { from: Date; to: Date }
export type SlotValue = string | number | VoicePeriod;
export type Slots = Record<string, SlotValue>;

/** What a command may do. Kept small so commands stay testable without the app. */
export interface VoiceContext {
  /** Navigate inside the app. */
  go(route: string, query?: Record<string, string | null>): Promise<void>;
  /** Call an action a page or the shell has provided; waits briefly for the page to appear. */
  call(handler: string, ...args: unknown[]): Promise<void>;
  /** Values earlier steps of the same sentence left for later ones (the draft just created, for example). */
  session: Map<string, unknown>;
}

export interface VoiceCommand {
  id: string;
  /** Module the command belongs to; used for grouping and the coverage test. */
  module: string;
  phrases: Record<VoiceLang, string[]>;
  /** Changes data: the user confirms before it runs. */
  writes?: boolean;
  authority?: string | string[];
  /** Page this command opens, when it is a navigation command. */
  target?: { route: string; tab?: string };
  run(ctx: VoiceContext, slots: Slots): void | Promise<void>;
}

export interface VoiceStep { command: VoiceCommand; slots: Slots; text: string; lang: VoiceLang }
export interface VoiceParse { steps: VoiceStep[]; unmatched: string | null }
export interface VoiceSuggestion { command: VoiceCommand; example: string }
/** A phrasing with its blanks left out, as the similarity search compares it. */
export interface VoiceSample { command: VoiceCommand; text: string; blanks: boolean; example: string }

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
};
const NUMBER_WORD = `(?:${[...Object.keys(UNITS), 'hundred', 'cent', 'cents'].join('|')})`;
const NUMBER_UNIT = '(?:%|hours?|days?|weeks?|months?|heures?|jours?|semaines?|mois)';
const NUMBER_RUN = new RegExp(`\\b(${NUMBER_WORD}(?:(?: et | and | )${NUMBER_WORD})*) (?=${NUMBER_UNIT}(?: |$))`, 'g');

function wordsToNumber(run: string): number {
  let total = 0;
  for (const w of run.split(' ')) {
    if (w === 'et' || w === 'and') continue;
    if (w === 'hundred' || w === 'cent' || w === 'cents') total = (total || 1) * 100;
    else if ((w === 'vingt' || w === 'vingts') && total % 100 === 4) total = total - 4 + 80;
    else total += UNITS[w];
  }
  return total;
}

/** Lower-case, accent-free, punctuation-free text; "fifteen percent" becomes "15 %". */
export function normalize(text: string): string {
  let s = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  s = s.replace(/\b(?:per ?cent|pour ?cent)\b/g, ' % ').replace(/%/g, ' % ');
  s = s.replace(/(\d)[.,](?=\d)/g, '$1\uE000').replace(/,/g, ' , ');
  s = s.replace(/[^\p{L}\p{N}%,\uE000 ]/gu, ' ').replace(/\uE000/g, '.');
  s = s.replace(/\s+/g, ' ').trim();
  return s.replace(NUMBER_RUN, (_, run: string) => wordsToNumber(run) + ' ');
}

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** "last 24 hours", "yesterday", "ce mois", "les 7 derniers jours"... on normalized text. */
export function parsePeriod(text: string, now = new Date()): VoicePeriod | null {
  const t = text.replace(/^(?:the|le|la|les|l|ces|des|during|pendant|for|pour|of|de|du|depuis|since|in|dans) /, '').replace(/^(?:the|le|la|les|l|ces) /, '');
  const today = startOfDay(now);
  const shift = (days: number): Date => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  if (/^(?:today|aujourd hui)$/.test(t)) return { from: today, to: now };
  if (/^(?:yesterday|hier)$/.test(t)) return { from: shift(-1), to: today };
  const n = /^(?:last|past|previous) (\d+) (hour|day|week|month)s?$/.exec(t) ?? /^(?:derniers?|dernieres?) (\d+) (heure|jour|semaine|mois)s?$/.exec(t) ?? /^(\d+) (?:derniers?|dernieres?) (heure|jour|semaine|mois)s?$/.exec(t)
    ?? /^(\d+) (heure|jour|semaine|mois)s? (?:derniers?|dernieres?|passes?|passees?)$/.exec(t) ?? /^(\d+) (hour|day|week|month|heure|jour|semaine|mois)s?$/.exec(t);
  if (n) {
    const k = Number(n[1]), u = n[2];
    if (u === 'hour' || u === 'heure') return { from: new Date(now.getTime() - k * 3600_000), to: now };
    if (u === 'day' || u === 'jour') return { from: shift(-k), to: now };
    if (u === 'week' || u === 'semaine') return { from: shift(-7 * k), to: now };
    return { from: new Date(today.getFullYear(), today.getMonth() - k, today.getDate()), to: now };
  }
  const monday = shift(-((today.getDay() + 6) % 7));
  if (/^(?:this week|cette semaine|semaine en cours)$/.test(t)) return { from: monday, to: now };
  if (/^(?:last week|semaine derniere|semaine passee)$/.test(t)) return { from: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7), to: monday };
  const month = new Date(today.getFullYear(), today.getMonth(), 1);
  if (/^(?:this month|ce mois|ce mois ci|mois en cours)$/.test(t)) return { from: month, to: now };
  if (/^(?:last month|mois dernier|mois passe)$/.test(t)) return { from: new Date(month.getFullYear(), month.getMonth() - 1, 1), to: month };
  const year = new Date(today.getFullYear(), 0, 1);
  if (/^(?:this year|cette annee|annee en cours)$/.test(t)) return { from: year, to: now };
  if (/^(?:last year|annee derniere|annee passee)$/.test(t)) return { from: new Date(year.getFullYear() - 1, 0, 1), to: year };
  return null;
}

interface Compiled { command: VoiceCommand; lang: VoiceLang; re: RegExp; weight: number; slots: Record<string, string>; words: string[]; example: string; samples: string[] }

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alternatives = (body: string): string[] => body.split('|').map(a => normalize(a)).filter(Boolean);
const group = (alts: string[]): string => `(?:${alts.map(a => escape(a).replace(/ /g, '\\s+')).sort((a, b) => b.length - a.length).join('|')})`;

/** Ways of introducing a name: "the customer whose name is X", "le client qui s'appelle X". Accepted before any name or title blank. */
const NAMING = '(?:(?:called|named|and call it|and name it|call it|name it|whose name is|which name is|with the name|by the name of|that is called|who is called|appele|appelee|nomme|nommee|qui s appelle|dont le nom est|du nom de|et appelle le|et appelle la|et nomme le|et nomme la)\\s+)?';

function compile(command: VoiceCommand, lang: VoiceLang, phrase: string): Compiled {
  const tokens = phrase.match(/\[[^\]]+\]|\([^)]+\)|\{[^}]+\}|\S+/g) ?? [];
  const slots: Record<string, string> = {};
  const words: string[] = [];
  const shown: string[] = [];
  const spoken: string[][] = [];
  let re = '', weight = 0;
  for (const tok of tokens) {
    if (tok[0] === '{') {
      const [name, type = 'text'] = tok.slice(1, -1).split(':');
      slots[name] = type;
      const num = '\\d+(?:\\.\\d+)?';
      re += (type === 'number' ? `(?<${name}>${num})` : type === 'percent' ? `(?<${name}>${num})\\s*%` : `${name === 'name' || name === 'title' ? NAMING : ''}(?<${name}>.+?)`) + '\\s+';
      shown.push('…' + (type === 'percent' ? ' %' : ''));
    } else if (tok[0] === '(') {
      re += `(?:${group(alternatives(tok.slice(1, -1)))}\\s+)?`;
    } else {
      const alts = alternatives(tok[0] === '[' ? tok.slice(1, -1) : tok);
      re += group(alts) + '\\s+';
      weight += Math.min(...alts.map(a => a.length));
      alts.forEach(a => words.push(...a.split(' ')));
      spoken.push((tok[0] === '[' ? tok.slice(1, -1) : tok).split('|').map(a => a.trim().toLowerCase()).filter(Boolean));
      shown.push((tok[0] === '[' ? tok.slice(1, -1).split('|')[0] : tok).trim());
    }
  }
  // The first wording, then the same sentence with each other word of each choice: enough variety to compare against.
  const first = spoken.map(a => a[0]);
  const samples = [first.join(' ')];
  spoken.forEach((alts, i) => alts.slice(1, 4).forEach(a => { if (samples.length < 8) samples.push(first.map((b, j) => (j === i ? a : b)).join(' ')); }));
  return { command, lang, re: new RegExp(`^${re}$`), weight, slots, words, example: shown.join(' '), samples };
}

const POLITE_START = /^(?:(?:please|ok|okay|hey|bento|can you|could you|would you|i want to|i would like to|i d like to|s il vous plait|s il te plait|peux tu|pouvez vous|je veux|je voudrais|j aimerais|merci de) )+/;
const POLITE_END = /(?: (?:please|thanks|thank you|s il vous plait|s il te plait|merci|for me|pour moi))+$/;
const THEN = / (?:and then|then|after that|et ensuite|et puis|puis ensuite|puis|ensuite|et apres|apres ca|apres cela) /;
const WEAK = / (?:and|et|,) /g;

/** The compiled command set. Build it once per change of the command list. */
export class VoiceGrammar {
  private compiled: Compiled[] = [];

  constructor(commands: VoiceCommand[]) {
    for (const c of commands) for (const lang of VOICE_LANGS) for (const p of c.phrases[lang]) this.compiled.push(compile(c, lang, p));
  }

  private matchOne(segment: string, lang: VoiceLang, now: Date): VoiceStep | null {
    const text = segment.replace(/ , /g, ' ').replace(/^, | ,$/g, '').replace(POLITE_START, '').replace(POLITE_END, '').trim();
    if (!text) return null;
    // The winner is the phrasing that explains the most of the sentence with written words rather than blanks.
    let best: { c: Compiled; slots: Slots; literal: number } | null = null;
    for (const c of this.compiled) {
      const m = c.re.exec(text + ' ');
      if (!m) continue;
      const slots: Slots = {};
      let ok = true, literal = text.length;
      for (const [name, type] of Object.entries(c.slots)) {
        const raw = (m.groups?.[name] ?? '').trim();
        literal -= raw.length;
        if (type === 'number' || type === 'percent') slots[name] = Number(raw);
        else if (type === 'period') { const p = parsePeriod(raw, now); if (p) slots[name] = p; else ok = false; }
        else slots[name] = raw;
        if (!raw) ok = false;
      }
      if (!ok) continue;
      if (!best || literal > best.literal || (literal === best.literal && c.lang === lang && best.c.lang !== lang)) best = { c, slots, literal };
    }
    return best ? { command: best.c.command, slots: best.slots, text, lang: best.c.lang } : null;
  }

  /** One sentence part: a single command, or several joined by "and" / "et" / a comma. */
  private matchSegment(segment: string, lang: VoiceLang, now: Date): VoiceStep[] | null {
    // "invoice the quote ABC and give it a discount of 15 %": two commands when both halves are commands,
    // otherwise "and" belongs to a name ("a customer called Tom and Jerry").
    for (const m of segment.matchAll(WEAK)) {
      const left = this.matchOne(segment.slice(0, m.index), lang, now);
      if (!left) continue;
      const right = this.matchSegment(segment.slice(m.index + m[0].length), lang, now);
      if (right) return [left, ...right];
    }
    const whole = this.matchOne(segment, lang, now);
    return whole ? [whole] : null;
  }

  /** Slots are matched on normalized text; names get their spelling back from what was actually said. */
  private respell(transcript: string, steps: VoiceStep[]): void {
    const said = transcript.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const plain = said.map(w => normalize(w));
    for (const step of steps) for (const [name, value] of Object.entries(step.slots)) {
      if (typeof value !== 'string') continue;
      const words = value.split(' ');
      const at = plain.findIndex((_, i) => words.every((w, k) => plain[i + k] === w));
      if (at >= 0) step.slots[name] = said.slice(at, at + words.length).join(' ');
    }
  }

  parse(transcript: string, lang: VoiceLang = 'en', now = new Date()): VoiceParse {
    const text = ` ${normalize(transcript)} `.replace(/^ (?:then|puis|ensuite) /, ' ');
    const steps: VoiceStep[] = [];
    for (const part of text.split(THEN).map(s => s.trim()).filter(Boolean)) {
      const found = this.matchSegment(part, lang, now);
      if (!found) return { steps, unmatched: part };
      steps.push(...found);
    }
    this.respell(transcript, steps);
    return { steps, unmatched: null };
  }

  /** The commands whose phrasings share the most words with what was said. */
  suggest(transcript: string, lang: VoiceLang = 'en', limit = 3): VoiceSuggestion[] {
    const said = normalize(transcript).split(' ').filter(w => w.length > 1);
    const best = new Map<string, { s: VoiceSuggestion; score: number }>();
    for (const c of this.compiled) {
      if (c.lang !== lang) continue;
      const hits = said.filter(w => c.words.some(x => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
      const score = said.length ? hits / Math.sqrt(c.words.length + 1) : 0;
      const prev = best.get(c.command.id);
      if (!prev || score > prev.score) best.set(c.command.id, { s: { command: c.command, example: c.example }, score });
    }
    const ranked = [...best.values()].sort((a, b) => b.score - a.score);
    return (said.length ? ranked.filter(r => r.score > 0) : ranked).slice(0, limit).map(r => r.s);
  }

  /** Every word the phrasings of a language are made of. */
  vocabulary(lang: VoiceLang): string[] {
    const set = new Set<string>();
    for (const c of this.compiled) if (c.lang === lang) c.words.forEach(w => set.add(w));
    return [...set].sort();
  }

  /** The phrasings of a language without their blanks. */
  samples(lang: VoiceLang): VoiceSample[] {
    const seen = new Set<string>(), out: VoiceSample[] = [];
    for (const c of this.compiled) {
      if (c.lang !== lang) continue;
      for (const text of c.samples) {
        const key = c.command.id + '|' + text;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ command: c.command, text, blanks: Object.keys(c.slots).length > 0, example: c.example });
      }
    }
    return out;
  }

  /** First phrasing of a command in a language, for display. */
  example(command: VoiceCommand, lang: VoiceLang): string {
    return this.compiled.find(c => c.command === command && c.lang === lang)?.example ?? '';
  }
}
