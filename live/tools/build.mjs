// Generate one portable Worker module. No secrets or per-user histories are embedded.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
export function build(out) {
  const assets = {};
  const include = (route, type, file) => (assets[route] = [type, read(file)]);
  include('/', 'text/html', 'src/index.html');
  include('/theme.css', 'text/css', 'src/theme.css');
  for (const file of ['app', 'core', 'bert', 'infer'])
    include('/' + file + '.mjs', 'text/javascript', 'src/' + file + '.mjs');
  include('/layout.json', 'application/json', 'models/bert-layout.json');
  include('/breakout.json', 'application/json', 'models/breakout.json');
  include('/fallback.json', 'application/json', 'models/fallback.json');
  const graph = JSON.parse(read('../results/reddit.json'));
  graph.ablation = JSON.parse(read('models/graph-attribution.json'));
  delete graph.training;
  delete graph.replay;
  assets['/research.json'] = ['application/json', JSON.stringify(graph)];
  const worker = read('src/worker.mjs')
    .replace(/^import .*$/m, () => read('src/core.mjs').replace(/^export /gm, ''))
    .replace('/* @assets */ {}', () => JSON.stringify(assets));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, worker);
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  build(resolve(process.argv[2] || 'dist/worker.mjs'));
