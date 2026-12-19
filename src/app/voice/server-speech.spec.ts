import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeAssistantService } from '../services/claude-assistant.service';
import { CrmStateService } from '../services/crm-state.service';
import { TranslationService } from '../services/translation.service';
import { VoiceActions } from './voice-actions.service';
import { VoiceRegistry } from './voice-registry.service';
import { VoiceSemantics } from './voice-semantics.service';
import { VoiceService } from './voice.service';
import { WhisperService } from './whisper.service';
import { ServerSpeech, pcm16 } from './server-speech.service';

const URL_END = '/assistant/voice/transcribe';
const audio = (): Float32Array => new Float32Array([0, 1, -1, 0.5]);

describe('server transcription', () => {
  let http: HttpTestingController;
  let claude: ClaudeAssistantService;
  let lang: ReturnType<typeof signal<string>>;
  let whisper: Record<string, unknown> & { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; transcribe: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    lang = signal('fr');
    whisper = {
      levels: signal([]), recording: signal(false), model: signal('off'), progress: signal(0),
      start: vi.fn().mockResolvedValue(undefined), stop: vi.fn().mockImplementation(async () => audio()),
      release: vi.fn(), transcribe: vi.fn().mockResolvedValue('heard by whisper'),
    };
    vi.spyOn(WhisperService, 'supported').mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [provideRouter([]),
        { provide: CrmStateService, useValue: { isAuthenticated: signal(false), currentUserId: signal(null), refresh: () => undefined } },
        { provide: TranslationService, useValue: { currentLang: lang, t: (k: string) => k } },
        { provide: WhisperService, useValue: whisper },
        { provide: VoiceActions, useValue: {} },
        { provide: VoiceSemantics, useValue: { prepare: vi.fn().mockResolvedValue(undefined) } },
        { provide: VoiceRegistry, useValue: { grammar: () => ({}), available: () => [], provide: () => () => undefined } }],
    });
    http = TestBed.inject(HttpTestingController);
    claude = TestBed.inject(ClaudeAssistantService);
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); vi.restoreAllMocks(); });

  /** The server's answer to "what may I use". */
  async function status(body: object): Promise<void> {
    const done = claude.check();
    http.expectOne(r => r.url.endsWith('/assistant/voice/status')).flush(body);
    await done;
  }

  /** One press and release; returns what the parser was given. */
  async function speak(answer?: () => void | Promise<void>): Promise<unknown[]> {
    const voice = TestBed.inject(VoiceService);
    const handle = vi.spyOn(voice, 'handle').mockResolvedValue(undefined);
    await voice.press();
    const released = voice.release();
    if (answer) { await vi.waitFor(() => expect(whisper.stop).toHaveBeenCalled()); await Promise.resolve(); await answer(); }
    await released;
    return handle.mock.calls[0] ?? [];
  }

  it('is off until the server says it is on, also for a server that does not know about it', async () => {
    const server = TestBed.inject(ServerSpeech);
    expect(server.available()).toBe(false);
    await status({ access: 'READY' });
    expect(server.available()).toBe(false);
    await status({ access: 'NOT_SET_UP', transcription: true });
    expect(server.available()).toBe(true);
  });

  it('sends the recording to the server and never loads or runs Whisper', async () => {
    await status({ access: 'READY', transcription: true });
    let form: FormData | undefined;
    const [text] = await speak(() => {
      const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith(URL_END));
      form = req.request.body as FormData;
      req.flush({ text: 'Ouvre les clients.' });
    });
    expect(text).toBe('Ouvre les clients.');
    expect(form?.get('language')).toBe('fr');
    expect((form?.get('file') as File).size).toBe(8);
    expect(whisper.start).toHaveBeenCalledWith(false);
    expect(whisper.transcribe).not.toHaveBeenCalled();
  });

  it('uses Whisper, loaded at the press, when the server does not transcribe', async () => {
    await status({ access: 'READY', transcription: false });
    const [text] = await speak();
    expect(text).toBe('heard by whisper');
    expect(whisper.start).toHaveBeenCalledWith(true);
    expect(whisper.transcribe).toHaveBeenCalledWith(audio(), 'french');
  });

  it('falls back to Whisper with the same recording when the server fails', async () => {
    await status({ access: 'READY', transcription: true });
    const [text] = await speak(() => http.expectOne(r => r.url.endsWith(URL_END))
      .flush({ detail: 'The speech-to-text service answered 500' }, { status: 502, statusText: 'Bad Gateway' }));
    expect(text).toBe('heard by whisper');
    expect(whisper.transcribe).toHaveBeenCalledWith(audio(), 'french');
  });

  it('gives up on a server that does not answer', async () => {
    vi.useFakeTimers();
    const failed = expect(TestBed.inject(ServerSpeech).transcribe(audio(), 'en')).rejects.toThrow();
    const req = http.expectOne(r => r.url.endsWith(URL_END));
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(req.cancelled).toBe(true);
  });

  it('does not upload a recording over a minute', async () => {
    await status({ access: 'READY', transcription: true });
    whisper.stop.mockResolvedValue(new Float32Array(60 * 16000 + 1));
    const [text] = await speak();
    expect(text).toBe('heard by whisper');
  });

  it('gives no hint in Arabic: the language is detected', async () => {
    const done = TestBed.inject(ServerSpeech).transcribe(audio(), 'ar');
    const req = http.expectOne(r => r.url.endsWith(URL_END));
    expect((req.request.body as FormData).has('language')).toBe(false);
    req.flush({ text: '' });
    expect(await done).toBe('');
  });

  it('writes 16-bit little-endian samples, clipped, and leaves the recording usable', () => {
    const samples = new Float32Array([0, 1, -2]);
    const view = new DataView(pcm16(samples));
    expect([0, 2, 4].map(i => view.getInt16(i, true))).toEqual([0, 32767, -32767]);
    expect(samples.length).toBe(3);
  });
});
