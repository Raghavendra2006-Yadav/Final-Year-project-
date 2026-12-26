// Generate one portable Worker module. No secrets or per-user histories are embedded.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
export function build(out) {
  const assets = {};
  const include = (route, type, file) => (assets[route] = [type, read(file)]);
  include('/', 'text/html', 'src/index.html');
  include('/viva', 'text/html', 'src/viva.html');
  assets['/inter.woff2']=['font/woff2',readFileSync(resolve(root,'src/inter.woff2')).toString('base64')];
  include('/inter-LICENSE.txt','text/plain','src/inter-LICENSE.txt');
  include('/studio.css','text/css','src/studio.css');
  include('/theme.css', 'text/css', 'src/theme.css');
  for (const file of readdirSync(resolve(root,'src')).filter(f=>f.endsWith('.mjs')&&f!=='worker.mjs'))
    include('/'+file,'text/javascript','src/'+file);
  for (const f of ['global','indic','expanded','charts','wikipedia','current','feed','chart','context','december','launches'])include('/'+f+'.json','application/json','models/'+f+'.json');
  include('/layout.json', 'application/json', 'models/bert-layout.json');
  include('/breakout.json', 'application/json', 'models/breakout.json');
  include('/fallback.json', 'application/json', 'models/fallback.json');
  const graph = JSON.parse(read('../results/reddit.json'));
  graph.ablation = JSON.parse(read('models/graph-attribution.json'));
  delete graph.training;
  delete graph.replay;
  assets['/research.json'] = ['application/json', JSON.stringify(graph)];
  const inline=name=>read('src/'+name+'.mjs').replace(/^import .*$/gm,'').replace(/^export (?!default)/gm,'');
  const worker=['core','forecast','ledger','interests','push','worker'].map(inline).join('\n')
    .replace('/* @assets */ {}', () => JSON.stringify(assets));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, worker);
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  build(resolve(process.argv[2] || 'dist/worker.mjs'));
