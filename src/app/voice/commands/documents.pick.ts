import { VoiceError } from '../voice.service';
import { VoicePeriod, normalize } from '../voice-parser';

/** A page the command just opened gets a moment for its list to arrive. */
export async function voiceLoaded(list: () => unknown[], ms = 4000): Promise<void> {
  for (let waited = 0; !list().length && waited < ms; waited += 50) await new Promise(r => setTimeout(r, 50));
}

/** The item whose name is what was said (exact first, then containing it); "nothing is called …" otherwise. */
export function voicePick<T>(list: T[], name: (x: T) => string | null | undefined, spoken: unknown): T {
  const wanted = normalize(String(spoken ?? ''));
  const names = list.map(x => normalize(name(x) ?? ''));
  let at = names.findIndex(n => n === wanted);
  if (at < 0 && wanted) at = names.findIndex(n => n.includes(wanted));
  if (at < 0) throw new VoiceError('nx.voice.notFound', { name: String(spoken ?? '') });
  return list[at];
}

const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A spoken period ("last month") as the two ISO days a date filter takes. */
export function voiceDays(period: unknown): { from: string; to: string } {
  const p = period as VoicePeriod;
  return { from: iso(p.from), to: iso(p.to) };
}
