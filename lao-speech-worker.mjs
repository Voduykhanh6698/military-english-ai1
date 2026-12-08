// Lao voice: Meta MMS-TTS (CC BY-NC 4.0), Sherpa ONNX conversion by Will Wade.
const MODEL_ROOT = "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/4f49fc254f11ddb0e35fbf25b6e48b04463a6779/lao/";
const RUNTIME_ROOT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
const CACHE_NAME = "lao-mms-speech-v1";
const SAMPLE_RATE = 16000;
const MAX_CHUNK_LENGTH = 110;
let resources;
let newest = 0;
let queue = Promise.resolve();

self.onmessage = ({ data: { id, text } }) => {
  newest = id;
  queue = queue.then(() => synthesize(id, text)).catch(() => {
    if (newest === id) self.postMessage({ id, error: true });
  });
};

async function cachedResource(url) {
  let cache;
  try {
    cache = await caches.open(CACHE_NAME);
    const existing = await cache.match(url);
    if (existing) return existing;
  } catch {}
  const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error("Voice resource download failed");
  // Store while the response is consumed, keeping the model reusable across visits.
  if (cache) cache.put(url, response.clone()).catch(() => {});
  return response;
}

function loadVoice() {
  resources ||= (async () => {
    const runtimeUrl = RUNTIME_ROOT + "ort.wasm.min.mjs";
    const [ort, model, vocabulary] = await Promise.all([
      import(runtimeUrl),
      cachedResource(MODEL_ROOT + "model.onnx").then(response => response.arrayBuffer()),
      cachedResource(MODEL_ROOT + "tokens.txt").then(response => response.text()),
    ]);
    ort.env.wasm.wasmPaths = RUNTIME_ROOT;
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    const tokens = new Map();
    for (const line of vocabulary.split(/\r?\n/)) {
      const entry = line.match(/^(.+) (\d+)$/u);
      if (entry) tokens.set(entry[1], Number(entry[2]));
    }
    return { ort, session, tokens };
  })().catch(error => {
    resources = null;
    throw error;
  });
  return resources;
}

export function encodeLaoChunk(chunk, tokens) {
  const ids = [0n];
  for (const char of chunk.normalize("NFKC")) {
    const token = tokens.get(char);
    if (token === undefined) continue;
    ids.push(BigInt(token), 0n);
  }
  return BigInt64Array.from(ids);
}

function* chunks(text) {
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("lo", { granularity: "word" }) : null;
  for (const sentence of text.split(/[.!?…;]+\s*/u)) {
    const words = segmenter ? Array.from(segmenter.segment(sentence), part => part.segment) : sentence.split(/(?<=\s)/u);
    let chunk = "";
    for (const word of words) {
      if (chunk && chunk.length + word.length > MAX_CHUNK_LENGTH) {
        yield chunk;
        chunk = "";
      }
      chunk += word;
    }
    if (chunk.trim()) yield chunk;
  }
}

async function synthesize(id, text) {
  if (newest !== id) return;
  const { ort, session, tokens } = await loadVoice();
  if (newest !== id) return;
  const audioChunks = [];
  const scalar = value => new ort.Tensor("float32", Float32Array.of(value), [1]);
  const pause = Math.round(SAMPLE_RATE * .14);
  for (const chunk of chunks(text)) {
    const ids = encodeLaoChunk(chunk, tokens);
    if (ids.length < 3) continue;
    const { y } = await session.run({
      x: new ort.Tensor("int64", ids, [1, ids.length]),
      x_length: new ort.Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
      noise_scale: scalar(.667),
      length_scale: scalar(1.13),
      noise_scale_w: scalar(.8),
    }, ["y"]);
    if (newest !== id) return;
    audioChunks.push(y.data);
  }
  if (!audioChunks.length) throw new Error("No Lao speech was generated");
  const length = audioChunks.reduce((sum, item) => sum + item.length, 0) + pause * (audioChunks.length - 1);
  const audio = new Float32Array(length);
  let offset = 0;
  for (const item of audioChunks) {
    audio.set(item, offset);
    offset += item.length + pause;
  }
  self.postMessage({ id, audio, rate: SAMPLE_RATE }, [audio.buffer]);
}
