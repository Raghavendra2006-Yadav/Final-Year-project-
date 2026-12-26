import {channels} from './core.mjs';
import {topics,cleanProfile,classifyVideo,creatorAlerts} from './interests.mjs';
import {predictVideo} from './forecast.mjs';

const pushEncoder=new TextEncoder();
const base64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encodePush=o=>base64url(pushEncoder.encode(JSON.stringify(o)));
const PUSH_SITE='https://trendlens-raghavendra.adarsh-mishr-5490.chatgpt.site';
export function pushTarget(endpoint){
  if(typeof endpoint!=='string'||endpoint.length>2048)return false;
  try{
    const u=new URL(endpoint);
    if(u.origin!=='https://'+u.hostname||u.username||u.password||u.search||u.hash||endpoint!==u.href)return false;
    const allowed={
      'fcm.googleapis.com':/^\/(?:fcm\/send|wp)\/[\w:-]{24,}$/,
      'updates.push.services.mozilla.com':/^\/wpush\/v\d+\/[\w=-]{24,}$/,
      'web.push.apple.com':/^\/[\w=-]{24,}$/,
    };
    return Object.hasOwn(allowed,u.hostname)&&allowed[u.hostname].test(u.pathname);
  }catch{return false}
}
function pushConfig(env){
  if(!env.DB||!env.TL_VAPID)return null;
  const key=JSON.parse(env.TL_VAPID);
  const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  return {key,publicKey:base64url([4,...unpack(key.x),...unpack(key.y)])};
}
export async function authorizePush(config,endpoint,now){
  if(!pushTarget(endpoint))throw Error('Invalid push host');
  const subject=encodePush({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+3600,sub:PUSH_SITE});
  const unsigned=encodePush({typ:'JWT',alg:'ES256'})+'.'+subject;
  const key=await crypto.subtle.importKey('jwk',config.key,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,pushEncoder.encode(unsigned));
  return 'vapid t='+unsigned+'.'+base64url(signature)+', k='+config.publicKey;
}
const pushReply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const pushRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
export async function handlePush(request,env,now=Date.now()){
  const config=pushConfig(env);
  if(!config)return pushReply({enabled:false},503);
  if(request.method==='GET')return pushReply({publicKey:config.publicKey});
  const reject=()=>pushReply({error:'Invalid subscription request'},400);
  if(request.method!=='POST'||request.headers.get('origin')!==new URL(request.url).origin||
    !request.headers.get('content-type')?.startsWith('application/json')||
    !/^[\da-f]{64}$/.test(request.headers.get('X-Device-Key')||'')||
    Number(request.headers.get('content-length'))>24000)return reject();
  const device=base64url(await crypto.subtle.digest('SHA-256',pushEncoder.encode(request.headers.get('X-Device-Key'))));
  const raw=await request.text();
  if(raw.length>24000)return reject();
  let body;
  try{body=JSON.parse(raw)}catch{return reject()}
  const db=env.DB;
  if(body?.action==='stop'){
    await db.prepare('DELETE FROM tl_device WHERE device=?').bind(device).run();
    return pushReply({enabled:false});
  }
  if(body?.action==='read'){
    const [row]=await pushRows(db,'SELECT inbox FROM tl_device WHERE device=?',device);
    return pushReply({enabled:!!row,message:row?.inbox?JSON.parse(row.inbox):null});
  }
  if(body?.action!=='save'||!pushTarget(body.endpoint))return reject();
  const p=cleanProfile(body.profile);
  if(!p.cats.length||p.paused||!Array.isArray(body.seen))return reject();
  const seen=[...new Set(body.seen.filter(s=>typeof s==='string'&&/^[\w-]{11}$/.test(s)))].slice(-600);
  const settings=JSON.stringify({cats:p.cats,subs:p.subs,minimum:p.minimum,muted:p.muted,hidden:p.hidden});
  const [entry]=await pushRows(db,'SELECT delivered FROM tl_device WHERE device=?',device);
  const delivered=JSON.stringify([...new Set([...(entry?JSON.parse(entry.delivered):[]),...seen])].slice(-1000));
  if(!entry){
    const [count]=await pushRows(db,'SELECT COUNT(*) AS n FROM tl_device');
    if(count.n>=500)return pushReply({error:'Background alerts are at capacity'},429);
  }
  await db.prepare('INSERT INTO tl_device(device,endpoint,settings,delivered,updated,due) VALUES(?,?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET settings=excluded.settings,delivered=excluded.delivered,updated=excluded.updated,inbox=NULL,due=excluded.due')
    .bind(device,body.endpoint,settings,delivered,now,now+60000).run();
  return pushReply({enabled:true});
}

// Wake up opted-in browsers without placing titles or preferences in the push payload.
export async function dispatchPush(env,packets,model,offset=0,now=Date.now()){
  const config=pushConfig(env);
  if(!config)return;
  const db=env.DB;
  await db.prepare('DELETE FROM tl_device WHERE updated<?').bind(now-90*86400000).run();
  const devices=await pushRows(db,'SELECT * FROM tl_device WHERE due<=? ORDER BY due LIMIT 20',now);
  if(!devices.length)return;
  const videos=packets.filter(p=>channels[p.key]&&p.source==='live').flatMap(p=>p.rows.map(v=>({
    ...v,...classifyVideo(v),at:p.at,source:p.source,pred:predictVideo(model,{...v,channelName:channels[p.key][1]},p.at,offset)
  })));
  for(let i=0;i<devices.length;i+=4)await Promise.all(devices.slice(i,i+4).map(async row=>{
    if(!pushTarget(row.endpoint))return;
    const profile=cleanProfile(JSON.parse(row.settings)),seen=new Set(JSON.parse(row.delivered));
    const fresh=creatorAlerts(videos,profile,now).filter(x=>!seen.has(x.id));
    const first=fresh[0];
    const message=first?JSON.stringify({id:first.id,title:first.title.slice(0,130),detail:first.metric,count:fresh.length,at:now,category:topics[first.category][0]}):row.inbox;
    const [claim]=await pushRows(db,'UPDATE tl_device SET due=?,inbox=? WHERE device=? AND due=? AND updated=? RETURNING device',
      now+45*60000,message,row.device,row.due,row.updated);
    if(!claim||!first)return;
    try{
      const authorization=await authorizePush(config,row.endpoint,now);
      const response=await fetch(row.endpoint,{method:'POST',headers:{Authorization:authorization,TTL:'1800',Urgency:'normal'},redirect:'error',signal:AbortSignal.timeout(6000)});
      await response.body?.cancel();
      if(response.ok){
        const ids=[...seen,...fresh.map(x=>x.id)].slice(-1000);
        await db.prepare('UPDATE tl_device SET delivered=? WHERE device=? AND updated=?').bind(JSON.stringify(ids),row.device,row.updated).run();
      }else if([404,410].includes(response.status)){
        await db.prepare('DELETE FROM tl_device WHERE device=? AND updated=?').bind(row.device,row.updated).run();
      }else console.warn('Push refused',response.status);
    }catch{console.warn('Push temporarily unavailable')}
  }));
}
