/// <reference lib="webworker" />
import { env, pipeline } from '@huggingface/transformers';

/** Turns sentences into vectors off the main thread, so wordings can be compared by meaning. Nothing leaves this browser. */
type Extract = (texts: string[], options: { pooling: 'mean'; normalize: boolean }) => Promise<{ data: Float32Array; dims: number[] }>;
interface Load { type: 'load'; model: string; mjs: string; wasm: string }
interface Embed { type: 'embed'; id: number; texts: string[] }

const post = (message: unknown, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(message, transfer);
let loading: Promise<Extract> | null = null;

function load(msg: Load): Promise<Extract> {
  env.allowLocalModels = false;
  const wasm = env.backends['onnx']['wasm'];
  if (wasm) wasm.wasmPaths = { mjs: msg.mjs, wasm: msg.wasm };
  return pipeline('feature-extraction', msg.model, { dtype: 'q8', device: 'wasm' } as never) as unknown as Promise<Extract>;
}

addEventListener('message', async (event: MessageEvent<Load | Embed>) => {
  const msg = event.data;
  try {
    if (msg.type === 'load') {
      loading ??= load(msg);
      await loading;
      post({ type: 'ready' });
    } else if (loading) {
      const extract = await loading;
      let dim = 0;
      const parts: Float32Array[] = [];
      for (let i = 0; i < msg.texts.length; i += 16) {
        const out = await extract(msg.texts.slice(i, i + 16), { pooling: 'mean', normalize: true });
        dim = out.dims[out.dims.length - 1];
        parts.push(out.data);
      }
      const data = new Float32Array(msg.texts.length * dim);
      let at = 0;
      for (const part of parts) { data.set(part, at); at += part.length; }
      post({ type: 'vectors', id: msg.id, data, dim }, [data.buffer]);
    }
  } catch (e) {
    if (msg.type === 'load') loading = null;
    post({ type: 'error', id: msg.type === 'embed' ? msg.id : -1, message: e instanceof Error ? e.message : String(e) });
  }
});
