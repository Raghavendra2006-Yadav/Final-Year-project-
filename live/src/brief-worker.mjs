// Constrained decoding for English source phrases, one cited selection per feed.
const BASE = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/';
const MODEL = 'Xenova/flan-t5-small';
const REVISION = '311454e83bc784267fd7eef5940ee854144abbec';
const stop = new Set(
  'a an and are as at be because by can could did do does for from has have how i in is it its of on or our should the their this to was what when where who why will with would you your'.split(
    ' ',
  ),
);

export function spans(title) {
  const list = [];
  for (const part of title.split(/\s(?:\||[-–—])\s|[!?;:]/)) {
    const words = Array.from(part.matchAll(/[a-zA-Z0-9]+(?:[.+’'/-][a-zA-Z0-9]+)*/g));
    for (let i = 0; i < words.length; i++) {
      if (stop.has(words[i][0].toLowerCase())) continue;
      for (let j = i + 1; j < Math.min(i + 8, words.length); j++) {
        if (stop.has(words[j][0].toLowerCase())) continue;
        const phrase = part.slice(words[i].index, words[j].index + words[j][0].length);
        if (phrase.length <= 75 && /[A-Za-z]{3}/.test(phrase)) list.push(phrase);
      }
    }
  }
  return list;
}

// Only token sequences from a known title are legal. Keep the source string
// itself, since the tokenizer may normalize punctuation, case or whitespace.
export function makeConstraint(titles, encode) {
  const root = new Map();
  for (const [index, title] of titles.entries()) {
    for (const phrase of spans(title)) {
      const ids = encode(phrase);
      if (!ids.length || ids.length > 22 || ids.some((id) => id < 3)) continue;
      let node = root;
      for (const id of ids) {
        if (!node.has(id)) node.set(id, new Map());
        node = node.get(id);
      }
      if (!node.has(1)) node.set(1, { phrase, index });
    }
  }
  if (!root.size) return null;
  let result = null;
  const mask = ([sequence], logits) => {
    let node = root;
    // FLAN-T5 starts its decoder with PAD (0) and stops with EOS (1).
    for (const id of sequence.slice(1)) node = node.get(Number(id));
    const allowed = Array.from(node.keys(), (id) => [id, logits.data[id]]);
    logits.data.fill(-Infinity);
    for (const [id, value] of allowed) logits.data[id] = value;
    result = node.get(1) || null;
    return logits;
  };
  return { mask, result: () => result };
}

export async function summarize(generate, titles) {
  const constraint = makeConstraint(titles, (phrase) =>
    generate.tokenizer.encode(phrase, { add_special_tokens: false }),
  );
  if (!constraint) return null;
  const prompt = 'What is the main topic? ' + titles.join('. ');
  await generate(prompt, {
    do_sample: false,
    num_beams: 1,
    max_new_tokens: 24,
    logits_processor: [constraint.mask],
  });
  return constraint.result();
}

async function run(groups) {
  const { env, pipeline } = await import(BASE + 'transformers.min.js');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.backends.onnx.wasm.wasmPaths = BASE;
  const seen = new Map();
  let last = -1;
  const generate = await pipeline('text2text-generation', MODEL, {
    revision: REVISION,
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (event) => {
      if (event.status !== 'progress') return;
      seen.set(event.file, event.loaded);
      const mb = Math.floor([...seen.values()].reduce((a, b) => a + b, 0) / 1e6);
      if (mb > last) {
        last = mb;
        self.postMessage({ progress: 'Preparing the model · ' + mb + ' MB read' });
      }
    },
  });
  const summaries = [];
  for (const [i, titles] of groups.entries()) {
    self.postMessage({ progress: 'Selecting topics · ' + (i + 1) + ' of ' + groups.length });
    summaries.push(titles.length ? await summarize(generate, titles) : null);
  }
  self.postMessage({ summaries });
}
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  self.onmessage = async ({ data }) => {
    try {
      await run(data.groups);
    } catch {
      self.postMessage({ error: true });
    }
  };
}
