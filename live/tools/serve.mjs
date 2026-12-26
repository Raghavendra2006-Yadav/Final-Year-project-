// Local adapter for the same Fetch API handler that runs on Cloudflare.
import { createServer } from 'node:http';
import * as http from 'node:http';
if (process.env.HTTPS_PROXY && http.setGlobalProxyFromEnv) http.setGlobalProxyFromEnv();
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {openLocal} from './local-db.mjs';
const DB=openLocal(process.env.TREND_DB||'local.sqlite');
const source = process.argv[2] || 'dist/worker.mjs';
const { default: handler } = await import(pathToFileURL(resolve(source)));
const arg = (flag) =>
  process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null;
const port = Number(arg('--port') || process.env.PORT || 5173);
const host = arg('--host') || '127.0.0.1';
createServer(async (req, res) => {
  try {
    const q = new Request('http://localhost' + req.url, {method:req.method,headers:req.headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})});
    const reply = await handler.fetch(q,{DB,TL_VAPID:process.env.TL_VAPID});
    res.writeHead(reply.status, Object.fromEntries(reply.headers.entries()));
    if (reply.body) for await (const chunk of reply.body) res.write(chunk);
    res.end();
  } catch {
    res.writeHead(500);
    res.end('Request failed');
  }
}).listen(port, host, () => console.log('TrendLens is listening on port ' + port));
