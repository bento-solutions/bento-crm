/**
 * The microphone the voice bar listens to (Caps Lock and hands-free alike). Empty means the one the
 * browser picks for this site. Kept in this browser only.
 */
const KEY = 'bento_next_voice_mic';

export interface Microphone { id: string; label: string }

export function preferredMic(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}

export function setPreferredMic(id: string): void {
  try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

/** Opens the chosen microphone; when it is unplugged, falls back to the browser's choice. */
export async function openMic(): Promise<MediaStream> {
  const audio: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  const id = preferredMic();
  if (id) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: id } } });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') throw e;
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio });
}

/** The microphones plugged in. Their names are only given once the site may use the microphone. */
export async function listMics(): Promise<Microphone[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map(d => ({ id: d.deviceId, label: d.label }));
}
