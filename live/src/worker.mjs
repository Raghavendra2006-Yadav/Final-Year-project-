// build.mjs injects our public page, scripts and compact aggregate reports here.
import { feeds, modelBase, parseFeed } from './core.mjs';
const assets = /* @assets */ {};
const safety = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com https://i3.ytimg.com; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://mastodon.social https://public.api.bsky.app https://hn.algolia.com; object-src 'none'; base-uri 'self'; form-action 'none'",
};
const failure = (status, message) =>
  Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
const recent = new Map();
async function pull(key) {
  const prev = recent.get(key);
  if (prev && Date.now() - prev.at < 300000) return prev;
  // A transient upstream failure should not take an entire channel offline.
  // Respect explicit rate limits and keep the combined attempts under 12 s.
  const options = {
    headers: {
      Accept: feeds[key].includes('youtube.com')
        ? 'application/atom+xml, application/xml, */*'
        : 'application/json',
    },
  };
  let res;
  for (const timeout of [7000, 4500]) {
    try {
      res = await fetch(feeds[key], { ...options, signal: AbortSignal.timeout(timeout) });
      if (res.status < 500 || res.headers.has('Retry-After')) break;
      await res.body?.cancel();
    } catch {
      res = null;
    }
  }
  if (!res?.ok) throw Error('Source unavailable');
  const body = await res.text();
  if (body.length > 2000000) throw Error('Oversized response');
  const at = Date.now(),
    rows = parseFeed(key, body, at);
  if (!rows.length) throw Error('No records');
  const packet = { key, rows, at, source: 'live' };
  recent.set(key, packet);
  return packet;
}
export default {
  async fetch(request) {
    const url = new URL(request.url),
      path = url.pathname;
    if (!['GET', 'HEAD'].includes(request.method)) return failure(405, 'Read only');
    if (path.startsWith('/api/')) {
      const key = path.slice(5);
      if (!Object.hasOwn(feeds, key)) return failure(404, 'Unknown feed');
      try {
        const packet = await pull(key);
        return Response.json(packet, {
          headers: { ...safety, 'Cache-Control': 'public, max-age=30' },
        });
      } catch {
        const prior = recent.get(key);
        if (prior)
          return Response.json(
            { ...prior, source: 'cached' },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        return failure(503, 'Feed unavailable');
      }
    }
    if (path.startsWith('/weights/')) {
      const file = path.slice(9);
      if (!['pytorch_model.bin', 'vocab.txt'].includes(file)) return failure(404, 'Unknown asset');
      try {
        const src = await fetch(modelBase + file, {
          signal: AbortSignal.timeout(45000),
          redirect: 'follow',
        });
        if (!src.ok) throw Error('No weights');
        return new Response(src.body, {
          headers: {
            ...safety,
            'Content-Type': 'application/octet-stream',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      } catch {
        return failure(502, 'Model source unavailable');
      }
    }
    if (!Object.hasOwn(assets, path)) return failure(404, 'Not found');
    const [type, body] = assets[path];
    return new Response(request.method === 'HEAD' ? null : body, {
      headers: { ...safety, 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' },
    });
  },
};
