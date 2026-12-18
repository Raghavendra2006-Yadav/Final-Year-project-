import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { breakout, tagStats, parseFeed, feeds, csv } from '../src/core.mjs';
import { loadBert, tokenizer, verified } from '../src/bert.mjs';
import { build } from '../tools/build.mjs';

const json = (name) =>
  JSON.parse(readFileSync(new URL('../models/' + name + '.json', import.meta.url)));
const fit = json('breakout');
const entry =
  '<entry><yt:videoId>abcD_123456</yt:videoId><published>2025-02-23T05:00:00Z</published><title>Art &amp; Science &#x21;</title><media:statistics views="12345"/></entry>';

test('portable score equals held Python example and effects reconstruct it', () => {
  const { score, hours, views } = fit.example;
  const result = breakout(fit, views, hours);
  assert.ok(Math.abs(result.score - score) < 1e-10);
  assert.ok(
    Math.abs(
      Math.log(score / (1 - score)) - result.effects.reduce((x, y) => x + y, fit.intercept),
    ) < 1e-10,
  );
  assert.equal(result.goal, 150000);
  assert.equal(fit.eligible - fit.train - fit.test, 69);
});

test('unsupported feature values return no prediction', () => {
  for (const [v, h] of [
    [0, 12],
    [2000, 56],
    [100000, 1],
    [100000, 181],
    [5000000, 10],
    [45000, NaN],
    [Infinity, 10],
  ])
    assert.equal(breakout(fit, v, h), null);
});

test('YouTube accepts observed entries with counts and rejects invalid and future rows', () => {
  const data = parseFeed(
    'nasa',
    entry +
      entry.replace('2025', '2099') +
      entry.replace('views=', 'absent=') +
      entry.replace('abcD_123456', '../x'),
    Date.parse('2025-03-01'),
  );
  assert.deepEqual(data, [
    {
      id: 'abcD_123456',
      published: Date.parse('2025-02-23T05:00:00Z'),
      title: 'Art & Science !',
      views: 12345,
      channel: 'nasa',
    },
  ]);
});

test('Mastodon respects UTC order and handles zero denominators', () => {
  const [tag] = parseFeed(
    'mastodon',
    JSON.stringify([
      {
        name: 'demo',
        history: [
          { day: 86401, uses: '17', accounts: '11' },
          { day: 1, uses: 0, accounts: 0 },
        ],
      },
    ]),
  );
  const stats = tagStats(tag);
  assert.equal(stats.uses, 17);
  assert.equal(stats.change, null);
  assert.equal(stats.state, 'New activity');
  tag.history[0].uses = 10;
  assert.equal(tagStats(tag).state, 'Rising');
  tag.history[0].uses = 30;
  assert.equal(tagStats(tag).state, 'Falling');
});

test('social adapters limit fields and exclude invalid story IDs', () => {
  const [topic] = parseFeed(
    'bluesky',
    JSON.stringify({ trends: [{ displayName: 'Music', postCount: 27, actor: 'private' }] }),
  );
  assert.deepEqual(topic, { title: 'Music', posts: 27, category: '', start: null });
  const stories = parseFeed(
    'hn',
    JSON.stringify({
      hits: [
        { objectID: '42', title: 'News', points: 7 },
        { objectID: 'bad/url', title: 'Other' },
      ],
    }),
  );
  assert.equal(stories.length, 1);
  assert.equal(stories[0].points, 7);
});

test('CSV handles quotes, separators and formula-like external text', () => {
  assert.equal(csv([]), '');
  const row = csv([{ description: 'First, "Second"', topic: ' =7+9', score: -1 }]);
  assert.ok(row.endsWith('"First, ""Second""","\' =7+9","-1"'));
});

test('saved packets preserve their collection times and stay labelled', () => {
  const snapshot = json('fallback');
  assert.deepEqual(Object.keys(snapshot).sort(), Object.keys(feeds).sort());
  for (const [key, p] of Object.entries(snapshot)) {
    assert.equal(p.key, key);
    assert.equal(p.source, 'snapshot');
    assert.ok(p.at > 0 && p.rows.length);
    for (const row of p.rows) if (row.published) assert.ok(row.published <= p.at);
  }
});

test('WordPiece splits words, caps sequences and verifies model files', async () => {
  const ids = tokenizer('a\n##b\nhello\n!');
  assert.deepEqual(ids('Hello AB! XYZ'), [101, 2, 0, 1, 3, 100, 102]);
  assert.equal(ids('hello '.repeat(500)).length, 128);
  await assert.rejects(verified('pytorch_model.bin', new ArrayBuffer(90)), /size/);
  await assert.rejects(verified('vocab.txt', new ArrayBuffer(231508)), /integrity/);
});

test('inference on pinned BERT files', { skip: !process.env.BERT_DIR }, async () => {
  const get = (file) =>
    verified(file, Uint8Array.from(readFileSync(join(process.env.BERT_DIR, file))).buffer);
  const classify = loadBert(
    await get('pytorch_model.bin'),
    new TextDecoder().decode(await get('vocab.txt')),
    json('bert-layout'),
  );
  assert.ok(classify('I love this amazing product').positive > 0.99);
  assert.ok(classify('This is awful and terrible').positive < 0.01);
});

test('built Worker serves all assets, graph dimensions and fixed routes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'trendlens-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = build(join(dir, 'test.mjs'));
  const { default: worker } = await import(pathToFileURL(file));
  const call = (path, method = 'GET') =>
    worker.fetch(new Request('https://example.org' + path, { method }));
  for (const path of [
    '/',
    '/app.mjs',
    '/core.mjs',
    '/theme.css',
    '/bert.mjs',
    '/infer.mjs',
    '/fallback.json',
    '/layout.json',
    '/breakout.json',
  ]) {
    const r = await call(path);
    assert.equal(r.status, 200);
    assert.ok((await r.text()).length > 20);
  }
  const g = await (await call('/research.json')).json();
  assert.equal(g.topics.length, 48);
  for (const row of g.backtest) assert.equal(row.length, 18);
  for (const v of Object.values(g.ablation)) assert.equal(v.forecastDelta.length, g.topics.length);
  assert.equal((await call('/api/unknown')).status, 404);
  assert.equal((await call('/api/__proto__')).status, 404);
  assert.equal((await call('/weights/unlisted')).status, 404);
  assert.equal((await call('/api/hn', 'POST')).status, 405);
  assert.equal(await (await call('/', 'HEAD')).text(), '');
});

test('a temporary outage retries once, honors upstream rate limits and reuses good data', async (t) => {
  const { default: worker } = await import('../src/worker.mjs');
  const get = (key) => worker.fetch(new Request('https://example.org/api/' + key));
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls++;
    if (url === feeds.fireship) return new Response('Limited', { status: 429 });
    if (url === feeds.aaj)
      return new Response('Unavailable', { status: 503, headers: { 'Retry-After': '60' } });
    return calls === 1 ? new Response('Error', { status: 502 }) : new Response(entry);
  });
  const packet = await (await get('nasa')).json();
  assert.equal(packet.source, 'live');
  assert.equal(calls, 2);
  assert.equal((await (await get('nasa')).json()).at, packet.at);
  assert.equal(calls, 2);
  assert.equal((await get('fireship')).status, 503);
  assert.equal((await get('aaj')).status, 503);
  assert.equal(calls, 4);
  t.mock.method(Date, 'now', () => packet.at + 310000);
  globalThis.fetch.mock.mockImplementation(async () => {
    throw Error('Offline');
  });
  const saved = await (await get('nasa')).json();
  assert.equal(saved.source, 'cached');
  assert.equal(saved.at, packet.at);
});
