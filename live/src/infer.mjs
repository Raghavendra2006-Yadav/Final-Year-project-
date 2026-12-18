import { loadBert, verified } from '/bert.mjs';
import { modelBase } from '/core.mjs';
let model;
async function read(file) {
  for (const root of ['/weights/', modelBase]) {
    try {
      const res = await fetch(root + file, { signal: AbortSignal.timeout(60000) });
      if (res.ok) return await verified(file, await res.arrayBuffer());
    } catch {
      /* Try the pinned upstream path if the relay is unavailable. */
    }
  }
  throw Error('The verified BERT model could not load. Check your network and retry.');
}
async function start() {
  const [buffer, vocab, layout] = await Promise.all([
    read('pytorch_model.bin'),
    read('vocab.txt'),
    fetch('/layout.json').then((x) => x.json()),
  ]);
  return loadBert(buffer, new TextDecoder().decode(vocab), layout);
}
self.onmessage = async ({ data }) => {
  try {
    const predict = await (model ??= start());
    for (let i = 0; i < data.texts.length; i++)
      self.postMessage({ id: data.id, i, result: predict(data.texts[i]) });
  } catch (err) {
    model = null;
    self.postMessage({ id: data.id, error: err.message });
  }
};
