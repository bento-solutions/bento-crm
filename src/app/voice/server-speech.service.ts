import { Injectable, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { API_CONFIG } from '../core/config/api-config';
import { ClaudeAssistantService } from '../services/claude-assistant.service';

const SAMPLE_RATE = 16000;
/** The longest recording the server takes. */
const MAX_SECONDS = 60;
/** The server gives up after 15 seconds; a little longer here covers the upload. */
const GIVE_UP_MS = 20_000;

/** 16-bit little-endian PCM, what the server takes. The samples are left as they are: Whisper may still need them. */
export function pcm16(samples: Float32Array): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((v, i) => view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true));
  return view.buffer as ArrayBuffer;
}

/** Transcription by Bento's server (ElevenLabs), for the people it is set up for. */
@Injectable({ providedIn: 'root' })
export class ServerSpeech {
  private http = inject(HttpClient);
  private claude = inject(ClaudeAssistantService);

  /** The server transcribes this person's recordings, so Whisper is not needed. */
  readonly available = computed(() => this.claude.transcription());

  /** language: the app's language, a hint sent for English and French only. Rejects when Whisper has to take over. */
  async transcribe(audio: Float32Array, language: string): Promise<string> {
    if (audio.length > MAX_SECONDS * SAMPLE_RATE) throw new Error('recording too long for the server');
    const form = new FormData();
    form.append('file', new Blob([pcm16(audio)], { type: 'application/octet-stream' }), 'speech.pcm');
    if (language === 'en' || language === 'fr') form.append('language', language);
    const answer = await firstValueFrom(
      this.http.post<{ text: string }>(`${API_CONFIG.baseUrl}/assistant/voice/transcribe`, form).pipe(timeout(GIVE_UP_MS)));
    if (typeof answer?.text !== 'string') throw new Error('no text in the answer');
    return answer.text;
  }
}
