import { Injectable, signal } from '@angular/core';
import { VoiceCommand, VoiceGrammar, VoiceLang } from './voice-parser';
import { Rescue, SemanticIndex, buildIndex, rescue } from './voice-semantics';

/** Multilingual sentence embeddings (English and French among 50 languages), 8-bit files. */
const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const DB = 'bento_next_voice', STORE = 'vectors';

export type SemanticsState = 'off' | 'loading' | 'ready' | 'failed';

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** Vectors of the command list are kept between visits: computing them takes a few seconds. */
function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise(resolve => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const request = run(open.result.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      };
    } catch { resolve(undefined); }
  });
}

/** Loads the embedding model in a worker and answers "what did they mean" for sentences no phrasing matches. */
@Injectable({ providedIn: 'root' })
export class VoiceSemantics {
  readonly state = signal<SemanticsState>('off');

  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, { resolve: (v: Float32Array[]) => void; reject: (e: Error) => void }>();
  private seq = 0;
  private built = new Map<VoiceLang, { grammar: VoiceGrammar; index: Promise<SemanticIndex> }>();

  private load(): Promise<void> {
    if (this.ready) return this.ready;
    if (typeof Worker === 'undefined') return Promise.reject(new Error('no worker'));
    this.state.set('loading');
    this.ready = new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('./embed.worker', import.meta.url), { type: 'module' });
      this.worker = worker;
      const fail = (error: Error): void => { this.state.set('failed'); this.ready = null; this.built.clear(); worker.terminate(); this.worker = null; reject(error); };
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { this.state.set('ready'); resolve(); }
        else if (data.type === 'vectors') {
          const out: Float32Array[] = [];
          for (let i = 0; i * data.dim < data.data.length; i++) out.push(data.data.subarray(i * data.dim, (i + 1) * data.dim));
          this.pending.get(data.id)?.resolve(out); this.pending.delete(data.id);
        } else if (data.type === 'error') {
          if (data.id < 0) fail(new Error(data.message));
          else { this.pending.get(data.id)?.reject(new Error(data.message)); this.pending.delete(data.id); }
        }
      };
      worker.onerror = e => fail(new Error(e.message));
      const base = (file: string): string => new URL('ort/' + file, document.baseURI).href;
      worker.postMessage({ type: 'load', model: MODEL, mjs: base('ort-wasm-simd-threaded.asyncify.mjs'), wasm: base('ort-wasm-simd-threaded.asyncify.wasm') });
    });
    return this.ready;
  }

  private embed = async (texts: string[]): Promise<Float32Array[]> => {
    if (!texts.length) return [];
    await this.load();
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject });
      this.worker?.postMessage({ type: 'embed', id, texts });
    });
  };

  /** The command list's own vectors, from the browser's store when the list has not changed. */
  private remembered = async (texts: string[]): Promise<Float32Array[]> => {
    const key = `${MODEL}|${hash(texts.join('\n'))}`;
    const hit = await store<Float32Array>('readonly', s => s.get(key));
    if (hit instanceof Float32Array && texts.length && hit.length % texts.length === 0) {
      const dim = hit.length / texts.length;
      return texts.map((_, i) => hit.subarray(i * dim, (i + 1) * dim));
    }
    const vectors = await this.embed(texts);
    const dim = vectors[0]?.length ?? 0, all = new Float32Array(texts.length * dim);
    vectors.forEach((v, i) => all.set(v, i * dim));
    void store('readwrite', s => s.put(all, key));
    return vectors;
  };

  /** Gets the model and the command vectors ready in the background. Safe to call often. */
  prepare(grammar: VoiceGrammar, lang: VoiceLang): Promise<SemanticIndex> {
    const have = this.built.get(lang);
    if (have && have.grammar === grammar) return have.index;
    const index = this.load().then(() => buildIndex(grammar, lang, this.remembered));
    this.built.set(lang, { grammar, index });
    index.catch(() => { if (this.built.get(lang)?.index === index) this.built.delete(lang); });
    return index;
  }

  /** Null when the model is not there (yet): the caller falls back to word overlap. */
  async rescue(text: string, grammar: VoiceGrammar, lang: VoiceLang, onScreen: (c: VoiceCommand) => boolean, patienceMs = 6000): Promise<Rescue | null> {
    try {
      const index = await Promise.race([this.prepare(grammar, lang), new Promise<null>(r => setTimeout(() => r(null), patienceMs))]);
      return index ? await rescue(text, grammar, lang, index, this.embed, onScreen) : null;
    } catch { return null; }
  }
}
