// Optional offline backup. Keep a few public records and the actual capture time.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feeds, channels, parseFeed } from '../src/core.mjs';
const snapshot = {};
for (const key of Object.keys(feeds)) {
  const file = join(process.argv[2], key + '.dat');
  const at = Math.round(statSync(file).mtimeMs);
  const rows = parseFeed(key, readFileSync(file, 'utf-8'), at);
  if (!rows.length) throw Error(key);
  snapshot[key] = { at, key, source: 'snapshot', rows: rows.slice(0, channels[key] ? 5 : 12) };
}
writeFileSync('models/fallback.json', JSON.stringify(snapshot) + '\n');
