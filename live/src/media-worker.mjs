// TinyCLIP, running one frame at a time in a dedicated local worker.
// Pre-tokenized English prompts use the pinned checkpoint's CLIP vocabulary.
const BASE =
  'https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/resolve/9463a9c508a344c837ffefe9d724f3827bf2dc79/';
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const SHA = '10921310ddef06557ec1598d1260470a0a4db53f70ffe0deb60b946dcad6d27a';
const prompts = [
  ['Laptop', 320, 1125, 539, 320, 10464],
  ['Smartphone', 320, 1125, 539, 320, 11290],
  ['Sports game', 320, 1125, 539, 320, 2054, 1063],
  ['Food', 320, 1125, 539, 1559],
  ['Forest', 320, 1125, 539, 320, 4167],
  ['Animals', 320, 1125, 539, 4995],
  ['Concert', 320, 1125, 539, 320, 3066],
  ['Software screenshot', 320, 12646, 539, 5847],
  ['Outer space', 320, 1125, 539, 14188, 2138],
  ['City', 320, 1125, 539, 320, 1305],
  ['Car', 320, 1125, 539, 320, 1615],
  ['Person', 320, 1125, 539, 320, 2533],
  ['Fashion show', 320, 1125, 539, 320, 2444, 1080],
  ['TV news', 320, 8608, 1120, 8967],
  ['Cartoon', 320, 7651],
  ['Video game', 320, 12646, 539, 320, 1455, 1063],
  ['Movie poster', 320, 2016, 3574],
];
export const labels = prompts.map(([name]) => name);

export function makePrompts() {
  const width = Math.max(...prompts.map((p) => p.length)) + 1;
  const ids = new BigInt64Array(prompts.length * width).fill(49407n);
  const mask = new BigInt64Array(ids.length);
  for (const [i, [, ...tokens]] of prompts.entries()) {
    const row = [49406, ...tokens, 49407].map(BigInt);
    ids.set(row, i * width);
    mask.fill(1n, i * width, i * width + row.length);
  }
  return { ids, mask, dims: [prompts.length, width] };
}

export function pixels(rgba) {
  const size = 224 * 224;
  if (rgba.length !== size * 4) throw Error('A 224 by 224 RGBA frame is required');
  const mean = [0.48145466, 0.4578275, 0.40821073],
    std = [0.26862954, 0.26130258, 0.27577711];
  const result = new Float32Array(3 * size);
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < size; i++)
      result[c * size + i] = (rgba[4 * i + c] / 255 - mean[c]) / std[c];
  return result;
}

export function relativeScores(logits) {
  if (logits.length !== labels.length || !Array.from(logits).every(Number.isFinite))
    throw Error('Unexpected CLIP output');
  const peak = Math.max(...logits),
    values = Array.from(logits, (x) => Math.exp(x - peak));
  const sum = values.reduce((a, b) => a + b, 0);
  return values.map((x) => x / sum);
}

export async function verify(bytes) {
  if (bytes.byteLength !== 24281512) throw Error('Invalid model size');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  if (hash !== SHA) throw Error('Invalid TinyCLIP digest');
  return new Uint8Array(bytes);
}

async function weights() {
  for (const path of ['/weights/tinyclip.onnx', BASE + 'onnx/model_quantized.onnx']) {
    try {
      const r = await fetch(path, {
        signal: AbortSignal.timeout(65000),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (r.ok) return await verify(await r.arrayBuffer());
    } catch {
      /* Try the fixed upstream after a failed relay. */
    }
  }
  throw Error('TinyCLIP download failed');
}

// The Node smoke test supplies the same ORT module and weights from local files.
export async function classifier(ort, bytes) {
  const session = await ort.InferenceSession.create(await verify(bytes), {
    executionProviders: ['wasm'],
  });
  const { ids, mask, dims } = makePrompts();
  const input_ids = new ort.Tensor('int64', ids, dims);
  const attention_mask = new ort.Tensor('int64', mask, dims);
  return async (rgba) => {
    const pixel_values = new ort.Tensor('float32', pixels(rgba), [1, 3, 224, 224]);
    const out = await session.run({ pixel_values, input_ids, attention_mask }, [
      'logits_per_image',
    ]);
    return relativeScores(out.logits_per_image.data);
  };
}

async function init() {
  const [ort, bytes] = await Promise.all([import(ORT + 'ort.wasm.min.mjs'), weights()]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = ORT;
  ort.env.logLevel = 'error';
  return classifier(ort, bytes);
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let runner;
  self.onmessage = async ({ data }) => {
    try {
      const score = await (runner ??= init());
      const results = [];
      for (const [i, frame] of data.entries()) {
        self.postMessage({ progress: i + 1 });
        results.push(await score(frame));
      }
      self.postMessage({ results });
    } catch {
      runner = null;
      self.postMessage({ error: true });
    }
  };
}
