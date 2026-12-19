import { Injectable, signal } from '@angular/core';
import { openMic } from './microphone';

/**
 * Multilingual Whisper, one model for English and French. "small" hears names and accents much better than
 * "base" (which kept writing "the leads" for "delete") but is only quick enough on a graphics card, so a
 * computer without one keeps "base".
 */
const MODEL = 'onnx-community/whisper-small';
const FALLBACK = 'onnx-community/whisper-base';
const BARS = 28;
const SAMPLE_RATE = 16000;
/** The microphone stays open this long after a command, so the next one is recorded from its first syllable. */
const KEEP_OPEN_MS = 60_000;
/** Recording goes on this long after the key is released, so the last word is not cut. */
const TAIL_MS = 250;

export type WhisperState = 'off' | 'loading' | 'ready' | 'failed';

/** Microphone capture and in-browser Whisper transcription. */
@Injectable({ providedIn: 'root' })
export class WhisperService {
  readonly model = signal<WhisperState>('off');
  /** Share of the model downloaded, 0 to 1. */
  readonly progress = signal(0);
  /** Recent microphone levels, 0 to 1, oldest first. */
  readonly levels = signal<number[]>(Array(BARS).fill(0));

  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
  private seq = 0;

  /** True once the microphone is really recording: speaking before that is lost. */
  readonly recording = signal(false);
  private stream: MediaStream | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private meter: AudioContext | null = null;
  private frame = 0;
  private startedAt = 0;

  static supported(): boolean {
    return typeof Worker !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  /** Starts the worker and the model download; safe to call again. */
  load(): Promise<void> {
    if (this.ready) return this.ready;
    this.model.set('loading');
    this.ready = new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('./whisper.worker', import.meta.url), { type: 'module' });
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') this.progress.set(data.value);
        else if (data.type === 'ready') { this.model.set('ready'); this.progress.set(1); resolve(); }
        else if (data.type === 'result') { this.pending.get(data.id)?.resolve(data.text); this.pending.delete(data.id); }
        else if (data.type === 'error') {
          const error = new Error(data.message);
          if (data.id < 0) { this.model.set('failed'); this.ready = null; worker.terminate(); this.worker = null; reject(error); }
          else { this.pending.get(data.id)?.reject(error); this.pending.delete(data.id); }
        }
      };
      worker.onerror = e => { this.model.set('failed'); this.ready = null; reject(new Error(e.message)); };
      const base = (file: string): string => new URL('ort/' + file, document.baseURI).href;
      worker.postMessage({ type: 'load', model: MODEL, fallback: FALLBACK, mjs: base('ort-wasm-simd-threaded.asyncify.mjs'), wasm: base('ort-wasm-simd-threaded.asyncify.wasm') });
    });
    return this.ready;
  }

  /**
   * Opens the microphone and starts recording. Rejects when the user refuses the microphone.
   * The model loads meanwhile, unless the server transcribes (it then loads only if that fails).
   */
  async start(loadModel = true): Promise<void> {
    if (loadModel) void this.load().catch(() => undefined);
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null; }
    // Opening the microphone takes a few tenths of a second: a stream kept from the last command starts at once.
    if (!this.stream?.active) this.stream = await openMic();
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.recorder.start();
    this.startedAt = performance.now();
    this.recording.set(true);

    this.meter = new AudioContext();
    const analyser = this.meter.createAnalyser();
    analyser.fftSize = 256;
    this.meter.createMediaStreamSource(this.stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let last = 0;
    const tick = (now: number): void => {
      this.frame = requestAnimationFrame(tick);
      if (now - last < 60) return;
      last = now;
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      this.levels.update(l => [...l.slice(1), Math.min(1, peak * 2.2)]);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Stops recording and returns the 16 kHz samples; null when the hold was too short to be speech. */
  async stop(): Promise<Float32Array | null> {
    cancelAnimationFrame(this.frame);
    const recorder = this.recorder;
    const held = performance.now() - this.startedAt;
    if (!recorder) return null;
    if (held >= 350) await new Promise(r => setTimeout(r, TAIL_MS));
    const blob = await new Promise<Blob>(resolve => {
      recorder.onstop = () => resolve(new Blob(this.chunks, { type: recorder.mimeType }));
      recorder.stop();
    });
    this.release();
    if (held < 350 || !blob.size) return null;
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      const samples = (await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0).slice();
      // Whisper invents words for silence, so a recording with no voice in it is dropped.
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      return peak < 0.02 ? null : samples;
    } finally { void ctx.close(); }
  }

  /** Ends a recording. The microphone itself closes a minute after the last command. */
  release(): void {
    cancelAnimationFrame(this.frame);
    this.recording.set(false);
    if (this.recorder?.state === 'recording') { this.recorder.onstop = null; this.recorder.stop(); }
    this.recorder = null;
    void this.meter?.close();
    this.meter = null;
    this.levels.set(Array(BARS).fill(0));
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.closeTimer = null; }, KEEP_OPEN_MS);
  }

  /** Another microphone was chosen: the one kept open from the last command is let go. */
  dropMic(): void {
    if (this.recorder) return;
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null; }
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  /** language: "english", "french", or null to let Whisper detect it. */
  async transcribe(audio: Float32Array, language: string | null): Promise<string> {
    await this.load();
    const id = ++this.seq;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'transcribe', id, audio, language }, [audio.buffer]);
    });
  }
}
