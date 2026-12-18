// CPU inference for a single, pinned BERT-tiny SST-2 checkpoint. No pickle is executed.
export const files = {
  'pytorch_model.bin': [
    '067abfb7664f144d3813c8ff7add88ef7bdd457bd6821575159a674c4a0c3441',
    17564583,
  ],
  'vocab.txt': ['07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3', 231508],
};
export async function verified(file, buffer) {
  const [hash, bytes] = files[file];
  if (buffer.byteLength !== bytes) throw Error('Model size mismatch');
  const sum = await crypto.subtle.digest('SHA-256', buffer);
  if ([...new Uint8Array(sum)].map((v) => v.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('Model integrity check failed');
  return buffer;
}
export function tokenizer(vocab) {
  const dict = new Map(
    vocab
      .trimEnd()
      .split(/\r?\n/)
      .map((s, i) => [s, i]),
  );
  return (input) => {
    const words =
      input
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
    const tokens = [101];
    for (const word of words) {
      let start = 0,
        pieces = [];
      while (start < word.length) {
        let end = word.length,
          idx;
        while (end > start) {
          idx = dict.get((start ? '##' : '') + word.slice(start, end));
          if (idx != null) break;
          end--;
        }
        if (idx == null || word.length > 100) {
          pieces = [100];
          break;
        }
        pieces.push(idx);
        start = end;
      }
      tokens.push(...pieces);
      if (tokens.length >= 127) break;
    }
    return [...tokens.slice(0, 127), 102];
  };
}
const sum = (arr) => arr.reduce((s, n) => s + n, 0);
function softmax(xs) {
  const max = Math.max(...xs),
    exps = xs.map((x) => Math.exp(x - max)),
    total = sum(exps);
  return exps.map((x) => x / total);
}
function gelu(x) {
  // Standard tanh approximation to GELU.
  return 0.5 * x * (1 + Math.tanh(0.7978845608028654 * (x + 0.044715 * x * x * x)));
}
export function loadBert(buffer, vocab, layout) {
  const tokens = tokenizer(vocab),
    params = {};
  for (const [k, [offset, n]] of Object.entries(layout))
    params[k] = new Float32Array(buffer, offset, n);
  function linear(x, key, act = null) {
    const w = params[key + '.weight'],
      b = params[key + '.bias'],
      out = new Float32Array(b.length);
    for (let j = 0; j < b.length; j++) {
      let s = b[j],
        o = j * x.length;
      for (let i = 0; i < x.length; i++) s += x[i] * w[o + i];
      out[j] = act ? act(s) : s;
    }
    return out;
  }
  function norm(x, key, residual = null) {
    if (residual) for (let i = 0; i < x.length; i++) x[i] += residual[i];
    const mean = sum(x) / x.length,
      sd = Math.sqrt(x.reduce((s, v) => s + (v - mean) ** 2, 0) / x.length + 1e-12);
    const w = params[key + '.weight'],
      b = params[key + '.bias'];
    for (let i = 0; i < x.length; i++) x[i] = ((x[i] - mean) / sd) * w[i] + b[i];
    return x;
  }
  function attention(xs, key) {
    const [q, k, v] = ['query', 'key', 'value'].map((op) =>
      xs.map((x) => linear(x, key + '.self.' + op)),
    );
    return xs.map((x, i) => {
      const ctx = new Float32Array(128);
      for (const start of [0, 64]) {
        const scores = k.map((vec) => {
          let s = 0;
          for (let j = start; j < start + 64; j++) s += vec[j] * q[i][j];
          return s / 8;
        });
        softmax(scores).forEach((w, t) => {
          for (let j = start; j < start + 64; j++) ctx[j] += w * v[t][j];
        });
      }
      return norm(linear(ctx, key + '.output.dense'), key + '.output.LayerNorm', x);
    });
  }
  return (text) => {
    const ids = tokens(text);
    let xs = ids.map((id, pos) => {
      const x = new Float32Array(128);
      for (let i = 0; i < 128; i++)
        x[i] =
          params['embeddings.word_embeddings.weight'][id * 128 + i] +
          params['embeddings.position_embeddings.weight'][pos * 128 + i] +
          params['embeddings.token_type_embeddings.weight'][i];
      return norm(x, 'embeddings.LayerNorm');
    });
    for (let l = 0; l < 2; l++) {
      const prefix = 'encoder.layer.' + l;
      xs = attention(xs, prefix + '.attention').map((x) => {
        const h = linear(x, prefix + '.intermediate.dense', gelu);
        return norm(linear(h, prefix + '.output.dense'), prefix + '.output.LayerNorm', x);
      });
    }
    const logits = linear(linear(xs[0], 'pooler.dense', Math.tanh), 'classifier');
    const positive = softmax(Array.from(logits))[1];
    return { positive, tokens: ids.length, label: positive >= 0.5 ? 'Positive' : 'Negative' };
  };
}
