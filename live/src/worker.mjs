// build.mjs injects our public page, scripts and compact aggregate reports here.
import { feeds, modelBase, parseFeed } from './core.mjs';
import { handlePush,dispatchPush } from './push.mjs';
import { archive } from './ledger.mjs';
const assets = /* @assets */ {};
const safety = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; media-src 'self' blob:; img-src 'self' blob: data: https://i.ytimg.com https://i3.ytimg.com; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://mastodon.social https://public.api.bsky.app https://hn.algolia.com; object-src 'none'; base-uri 'self'; form-action 'none'",
};
const workerPolicy={...safety,'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; connect-src 'self' https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co; worker-src 'self' blob:"};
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
  async fetch(request,env={},ctx={}) {
    const url = new URL(request.url),
      path = url.pathname;
    if(path==='/api/creator-push'){
      try{return await handlePush(request,env)}catch{return failure(503,'Background alerts unavailable')}
    }
    if (!['GET', 'HEAD'].includes(request.method)) return failure(405, 'Read only');
    if(path==='/api/pulse'||path==='/api/stream'){
      const packets=(await Promise.all(Object.keys(feeds).map(k=>pull(k).catch(()=>null)))).filter(Boolean);
      let ledger;
      try{ledger=await archive(env.DB,JSON.parse(assets['/global.json'][1]),packets,Date.now(),JSON.parse(assets['/expanded.json'][1]),JSON.parse(assets['/feed.json'][1]))}
      catch(err){console.error('TrendLens archive unavailable',String(err.message).slice(0,200));ledger={available:false}}
      if(path==='/api/pulse'&&request.method==='GET'&&env.TL_VAPID&&ledger.available){
        const send=dispatchPush(env,packets,JSON.parse(assets['/global.json'][1]),ledger.calibration?.offset).catch(()=>console.warn('Alert queue unavailable'));
        if(ctx.waitUntil)ctx.waitUntil(send);else await send;
      }
      const result=path==='/api/pulse'?{online:packets.length,available:ledger.available,...ledger.summary,trial:ledger.trial,shadow:ledger.shadow,version:ledger.version} : {packets,ledger};
      return Response.json(result,{headers:{...safety,'Cache-Control':'no-store'}})
    }
    if(/^\/thumb\/[\w-]{11}$/.test(path)){
      try{
       const r=await fetch('https://i.ytimg.com/vi/'+path.slice(7)+'/mqdefault.jpg',{signal:AbortSignal.timeout(8000),redirect:'error'});
       if(r.ok && r.headers.get('content-type')?.startsWith('image/jpeg'))return new Response(r.body,{headers:{...safety,'Content-Type':'image/jpeg','Cache-Control':'public,max-age=3600'}});
      }catch{}
      return failure(502,'Thumbnail unavailable')
    }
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
      if (!['pytorch_model.bin', 'vocab.txt','tinyclip.onnx'].includes(file)) return failure(404, 'Unknown asset');
      try {
        const src = await fetch(file==='tinyclip.onnx'?'https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/resolve/9463a9c508a344c837ffefe9d724f3827bf2dc79/onnx/model_quantized.onnx':modelBase + file, {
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
    if(type==='font/woff2')return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(body),c=>c.charCodeAt(0)),
      {headers:{...safety,'Content-Type':type,'Cache-Control':'public,max-age=86400'}});
    return new Response(request.method === 'HEAD' ? null : body, {
      headers: { ...(path.endsWith('-worker.mjs')?workerPolicy:safety), 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' },
    });
  },
};
