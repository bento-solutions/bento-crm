/// <reference lib="webworker" />
import { env, pipeline } from '@huggingface/transformers';

/** Runs Whisper off the main thread. Audio stays in this browser; only the model files are downloaded. */
type Asr = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
interface Load { type: 'load'; model: string; fallback: string; mjs: string; wasm: string }
interface Transcribe { type: 'transcribe'; id: number; audio: Float32Array; language: string | null }

const post = (message: unknown): void => (self as unknown as Worker).postMessage(message);
let loading: Promise<Asr> | null = null;

function load(msg: Load): Promise<Asr> {
  env.allowLocalModels = false;
  const wasm = env.backends['onnx']['wasm'];
  if (wasm) wasm.wasmPaths = { mjs: msg.mjs, wasm: msg.wasm };
  const files = new Map<string, { loaded: number; total: number }>();
  const options = (gpu: boolean) => ({
    // The graphics card runs the encoder in full precision; the processor path uses the small 8-bit files.
    dtype: gpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8', device: gpu ? 'webgpu' : 'wasm',
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== 'progress' || !p.file || !p.total) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      let loaded = 0, total = 0;
      files.forEach(f => { loaded += f.loaded; total += f.total; });
      post({ type: 'progress', value: total ? loaded / total : 0 });
    },
  });
  const make = (gpu: boolean) => pipeline('automatic-speech-recognition', gpu ? msg.model : msg.fallback, options(gpu) as never) as unknown as Promise<Asr>;
  if (!('gpu' in navigator)) return make(false);
  // One silent second compiles the graphics shaders now, so the first real command is not the slow one.
  const warm = async (asr: Asr): Promise<Asr> => { await asr(new Float32Array(16000), { task: 'transcribe', max_new_tokens: 1 }); return asr; };
  return make(true).then(warm).catch(() => { files.clear(); return make(false); });
}

addEventListener('message', async (event: MessageEvent<Load | Transcribe>) => {
  const msg = event.data;
  try {
    if (msg.type === 'load') {
      loading ??= load(msg);
      await loading;
      post({ type: 'ready' });
    } else if (loading) {
      const asr = await loading;
      const out = await asr(msg.audio, { ...(msg.language ? { language: msg.language } : {}), task: 'transcribe', max_new_tokens: 96 });
      post({ type: 'result', id: msg.id, text: (Array.isArray(out) ? out[0]?.text : out.text) ?? '' });
    }
  } catch (e) {
    if (msg.type === 'load') loading = null;
    post({ type: 'error', id: msg.type === 'transcribe' ? msg.id : -1, message: e instanceof Error ? e.message : String(e) });
  }
});
