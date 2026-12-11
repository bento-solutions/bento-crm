import { normalize } from './voice-parser';

/** The wake word, "Bento", as speech recognition may write it. */
const NAME = '(?:bento|bentos|ben to|ben too|benton|vento|pento)';
/** Said first, these send the rest of the sentence to Claude rather than to the command list. */
const ASK_CLAUDE = new RegExp(`^(?:(?:hey|ok|okay) ${NAME}|(?:ask|tell) ${NAME}(?: to)?|${NAME}|(?:demande|dis) a ${NAME}(?: de)?)(?![a-z0-9]) ?,? ?`);

/** The request after a "Bento, …" opening, or null when the sentence does not start with one. */
export function claudeRequest(text: string): string | null {
  const said = normalize(text);
  const m = said.match(ASK_CLAUDE);
  if (!m) return null;
  // Drop as many words from the original as the opening has, keeping the request as it was said.
  const words = m[0].trim().split(' ').filter(w => w && w !== ',').length;
  const rest = text.trim().split(/\s+/).slice(words).join(' ').replace(/^[,:;.\s]+/, '');
  return rest.trim();
}
