import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {channels,feeds} from '../src/core.mjs';
import {classifyVideo,topics,creatorAlerts,cleanProfile,recommendations,categoryForecast} from '../src/interests.mjs';
import {handlePush,dispatchPush,pushTarget} from '../src/push.mjs';
import {openLocal} from '../tools/local-db.mjs';

const now=Date.UTC(2026,11,26,12),hour=3600000;
const sample=(channel,title,n,score=.8)=>({id:'video'+String(n).padStart(6,'0'),channel,title,
 ...classifyVideo({channel,title}),pred:score==null?null:{score},published:now-hour*4,at:now,source:'live',views:250000});
const food=sample('kabita','Kolkata ki sabse sasti biryani',1);
const road=sample('drew','A budget trip to Goa',2,.72);
const game=sample('dynamo','Chicken Dinner | BGMI in Goa',3,.95);
const street=sample('foodie','Mumbai street food tour',4,.41);
const videos=[food,road,game,street];
const profile=cleanProfile({cats:['food','travel'],subs:['Recipes'],minimum:70});

test('all interests have two or more different channels, valid feed URLs and a dated backup',()=>{
 const backup=JSON.parse(readFileSync('models/fallback.json'));
 assert.equal(Object.keys(topics).length,15);
 assert.equal(Object.values(topics).flatMap(([,s])=>Object.keys(s)).length,45);
 assert.equal(new Set(Object.values(channels).map(([id])=>id)).size,39);
 for(const c of Object.keys(topics))assert.ok(Object.values(channels).filter(v=>v[2]===c).length>=2);
 for(const [k,[id,,c]] of Object.entries(channels)){
   assert.match(id,/^UC[\w-]{22}$/);
   assert.ok(topics[c]);assert.equal(new URL(feeds[k]).searchParams.get('channel_id'),id);
   assert.ok(backup[k].rows.some(x=>x.channel===k));
 }
});
test('phrases, Hindi, Bengali and games with food or travel terms',()=>{
 for(const [title,category] of [['चिकेन दम बिरयानी','food'],['বিরিয়ানি','food'],['Kolkata street food','food'],['New game in Roblox: Food for mobs','gaming'],['Trip in GTA 6','gaming'],['Official Trailer','entertainment'],['BUDGET TRIP','travel'],['Triples in cricket','sports'],['I am concentrating','']])
   assert.equal(classifyVideo({title}).category,category,title);
 assert.equal(classifyVideo({title:'Food prices rise',channel:'ndtv'}).category,'news');
 assert.equal(classifyVideo({title:'Today',summary:'Delhi street food',channel:'foodie'}).sub,'Street food');
 assert.equal(game.category,'gaming');
});
test('strict OR across interests, per-category subtopic narrowing and old upload exclusion',()=>{
 const invalid=[{source:'cached'},{source:'snapshot'},{at:now-600000},{published:now-73*hour},{published:now+1},{pred:null}];
 const entries=invalid.map((patch,i)=>({...food,id:'other00000'+i,...patch}));
 assert.deepEqual(creatorAlerts([...videos,...entries,food],profile,now).map(x=>x.id),[food.id,road.id]);
 assert.equal(creatorAlerts(videos,{...profile,paused:true},now).length,0);
 assert.equal(creatorAlerts(videos,{...profile,minimum:90},now).length,0);
 assert.equal(creatorAlerts(videos,cleanProfile({cats:['food']}),now).length,2);
 assert.equal(creatorAlerts([{...food,pred:null}],cleanProfile({cats:['food']}),now).length,1);
});
test('malformed interests are discarded. Hidden and muted videos never reach either surface',()=>{
 const p=cleanProfile({...profile,cats:['food','food','__proto__','FAKE','travel'],subs:['Recipes','Banking'],muted:['kabita'],hidden:[road.id]});
 assert.deepEqual(p.cats,['food','travel']);assert.deepEqual(p.subs,['Recipes']);
 for(const fn of [recommendations,creatorAlerts])assert.equal(fn(videos,p,now).length,0);
 assert.deepEqual(cleanProfile(null),cleanProfile());
});
test('feedback reranks only in-interest videos without modifying probability or cueing irrelevant alerts',()=>{
 const p={...profile,liked:[game.id,road.id],boosts:['drew','dynamo']};
 assert.deepEqual(recommendations(videos,p,now).map(v=>v.id),[road.id,food.id]);
 assert.equal(road.pred.score,.72);
 assert.equal(creatorAlerts(videos,{...p,minimum:75},now).length,1);
});
test('next-day aggregate includes only live supported scores and distinguishes no data from zero',()=>{
 const r=categoryForecast([...videos,{...food,source:'snapshot'},{...food,speed:220,pred:null}],'food');
 assert.equal(r.count,3);assert.equal(r.scored,2);assert.equal(r.expected,1.21);assert.equal(r.speed,220);
 assert.equal(categoryForecast([], 'travel').expected,null);
});
const site='https://trendlens.example',url=site+'/api/creator-push';
const endpoint='https://fcm.googleapis.com/fcm/send/'+'a'.repeat(50);
const post=(body,origin=site,secret='a'.repeat(64))=>new Request(url,{method:'POST',body:JSON.stringify(body),
 headers:{origin,'X-Device-Key':secret,'content-type':'application/json'}});
async function setup(t){
 const DB=openLocal();t.after(()=>DB.close());
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 return {DB,publicKey:keys.publicKey,TL_VAPID:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey))};
}
test('push registration validates origin, device and destination and never exposes the private key',async t=>{
 const env=await setup(t),config=await (await handlePush(new Request(url),env)).json();
 assert.deepEqual(Object.keys(config),['publicKey']);assert.equal(Buffer.from(config.publicKey,'base64url').length,65);
 for(const bad of ['http://localhost','https://example.org',endpoint+'?next=abc',endpoint.replace('googleapis.com','googleapis.com.example.org')])
   assert.equal(pushTarget(bad),false);
 const body={action:'save',endpoint,profile,seen:[]};
 assert.equal((await handlePush(post(body,'https://example.org'),env)).status,400);
 assert.equal((await handlePush(post(body,site,'bad'),env)).status,400);
 assert.equal((await handlePush(post({...body,profile:{}}),env)).status,400);
 assert.equal((await handlePush(post(body),env)).status,200);
 assert.equal((await (await handlePush(post({action:'read'},site,'b'.repeat(64)),env)).json()).enabled,false);
});
test('simulated push gateway verifies signature, filters two profiles, prevents duplicate pushes and honors unsubscribe',async t=>{
 const env=await setup(t),m=JSON.parse(readFileSync('models/global.json'));
 const packets=[food,game,road].map(v=>({source:'live',key:v.channel,at:now,rows:[v]}));
 const save={action:'save',profile:{cats:['food']},endpoint,seen:[]};
 const second='b'.repeat(64);
 await handlePush(post(save),env,now-hour);
 await handlePush(post({...save,profile:{cats:['travel']},endpoint:endpoint+'b',seen:[road.id]},site,second),env,now-hour);
 const sent=[];
 t.mock.method(globalThis,'fetch',async (to,config)=>{
   const [header,claims,sig]=config.headers.Authorization.split('t=')[1].split(',')[0].split('.');
   const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},env.publicKey,Buffer.from(sig,'base64url'),Buffer.from(header+'.'+claims));
   sent.push({to,valid,body:config.body,aud:JSON.parse(Buffer.from(claims,'base64url')).aud});
   return new Response(null,{status:201});
 });
 await dispatchPush(env,packets,m,0,now);
 await dispatchPush(env,packets.map(p=>({...p,at:now+hour})),m,0,now+hour);
 assert.deepEqual(sent,[{to:endpoint,valid:true,body:undefined,aud:'https://fcm.googleapis.com'}]);
 const state=await (await handlePush(post({action:'read'}),env)).json();
 assert.equal(state.message.id,food.id);assert.equal(state.message.count,1);
 assert.equal((await (await handlePush(post({action:'read'},site,second),env)).json()).message,null);
 await handlePush(post({action:'stop'}),env);
 assert.equal((await (await handlePush(post({action:'read'}),env)).json()).enabled,false);
});

test('topic summaries reflect only recent, live matching subtopics',async()=>{
 const {topicSummary}=await import('../src/interests.mjs');
 const other={...food,id:'anotherid01',channel:'village',pred:{score:.25}};
 const r=topicSummary([...videos,other,{...other,source:'cached'},{...other,published:now-90*hour}],now);
 assert.equal(r[0].sub,'Recipes');assert.equal(r[0].top.id,food.id);assert.equal(r[0].channels,2);
 assert.equal(r[0].count,2);
});
test('all 15 categories can deliver a matching alert independently',()=>{
 const f=Object.entries(channels).map(([channel,[,,category]],i)=>sample(channel,topics[category][0],i));
 for(const c of Object.keys(topics)){
   const list=creatorAlerts(f,cleanProfile({cats:[c]}),now);
   assert.ok(list.length>=2,c);
   assert.ok(list.every(x=>x.category===c),c);
 }
});

test('geographic terms are gated by travel intent or channel context',()=>{
 for(const [title,channel,expected] of [
   ['Tibet in an Alto','monkey','Destinations'],
   ['My first day in Costa Rica','abrar','Destinations'],
   ['Exploring Darjeeling','','Destinations'],
   ['दिघा नहीं, मनाली घूमने गए','','Destinations'],
   ['Lost among volcanoes and rainforests','abrar','Adventure'],
   ['Delhi election results','ndtv','Politics'],
   ['Test century against Australia','star','Cricket'],
   ['Roblox trip to Tibet','total','Open world'],
   ['Kolkata street food tour','foodie','Street food'],
   ['Budget trip to Bali','drew','Budget trips'],
   ['Tibet border talks','aaj','']
 ])assert.equal(classifyVideo({title,channel}).sub,expected,title);
});
test('72 hour age limit uses delivery time even when the feed is still fresh',()=>{
 const old={...food,published:now-72*hour-1,at:now-60000};
 assert.equal(creatorAlerts([old],profile,now).length,0);
});
