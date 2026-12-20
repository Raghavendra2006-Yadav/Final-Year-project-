import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { explainTrees, predictVideo, predictRaw, calibrate, drift } from '../src/forecast.mjs';
import { openLocal } from '../tools/local-db.mjs';
import { archive, forecastState } from '../src/ledger.mjs';
import { connections, flags, makeAlertList } from '../src/signals.mjs';
import { indicPredict, isIndic } from '../src/indic.mjs';
import { digestGroups, citation, digestText } from '../src/brief.mjs';
import { spans, makeConstraint } from '../src/brief-worker.mjs';
import { samples, validThumb, aggregate } from '../src/media.mjs';
import { verify, labels, pixels, relativeScores } from '../src/media-worker.mjs';

const model=JSON.parse(readFileSync('models/global.json'));
const indic=JSON.parse(readFileSync('models/indic.json'));
const hour=3600000, time=Date.UTC(2026,3,1);
const row={id:'abcdefghijk',channel:'nasa',published:time-24*hour,views:100000,ratings:2020,title:'Exploring the Moon'};
const packet=(at,views=100000)=>({key:'nasa',source:'live',at,rows:[{...row,views}]});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
test('ten market counts and benchmark cohort reconcile',()=>{
 assert.equal(Object.values(model.byMarket).reduce((a,b)=>a+b),375942);
 assert.equal(Object.values(model.trainMarkets).reduce((a,b)=>a+b),45011);
 const m=model.tests['IN + US'];
 assert.equal(m.boosted.count,m.baseline.count);
 assert.equal(m.boosted.hits-m.baseline.hits,15);
});
test('XGBoost score and every SHAP term agree with native model',()=>{
 const c=model.check,ex=explainTrees(model,c.values),z=predictRaw(model.trees,c.values);
 near(c.score,1/(1+Math.exp(-z)));near(c.base,ex.base);
 c.effects.forEach((v,k)=>near(ex.effects[k],v));
 near(ex.base+ex.effects.reduce((a,b)=>a+b),z);
});
test('cold start has neutral prior and unsupported view counts abstain',()=>{
 const pred=predictVideo(model,row,time);
 assert.equal(pred.goal,150000);assert.ok(pred.score>0&&pred.score<1);
 assert.equal(predictVideo(model,{...row,views:1},time),null);
});
test('drift waits for enough videos',()=>{
 const items=Array(20).fill({...row,at:time,pred:true});
 assert.equal(drift(model,items.slice(1))[0].psi,null);
 assert.ok(drift(model,items).every(s=>Number.isFinite(s.psi)));
});
test('D1 statements de-duplicate hourly samples and freeze the original forecast',async()=>{
 const db=openLocal();
 try{
 const record=await archive(db,model,[packet(time)],time);
 assert.equal(record.summary.total,1);assert.equal(record.summary.snapshots,1);
 const dup=await archive(db,model,[packet(time+1,111000)],time+1);
 assert.deepEqual(record.records,dup.records);
 const early=time+24*hour-1;
 assert.equal((await archive(db,model,[packet(early)],early)).summary.checked,0);
 for(const views of [160000,170000]){
  const now=time+24*hour+views;
  const checked=await archive(db,model,[packet(now,views)],now);
  assert.equal(checked.records[0].actual,160000);assert.equal(checked.summary.checked,1);
 }
 }finally{db.close()}
});
test('no training on stale, cached or missing results',async()=>{
 const db=openLocal();
 try{
 const stale={...packet(time),source:'cached'};
 assert.equal((await archive(db,model,[stale],time)).summary.total,0);
 await archive(db,model,[packet(time)],time);
 const late=time+26*hour;
 const result=await archive(db,model,[packet(late)],late);
 assert.equal(forecastState(result.records[0],late),'Unknown');assert.equal(result.summary.checked,0);
 assert.equal(result.summary.unknown,1);
 }finally{db.close()}
});
test('recalibration requires 100 valid labels and a chronological gap',()=>{
 const labels=Array.from({length:100},(_,i)=>({actual:i%4?200:100,goal:160,base:.51,due:time+i*hour*4,observed:time+i*hour*4}));
 assert.equal(calibrate(labels.slice(1)).offset,0);
 const c=calibrate(labels);assert.equal(c.validation,20);assert.ok(c.train<80);assert.ok(c.after<c.before);
});
test('lexical and semantic graphs only link distinct networks',()=>{
 const data=[{source:'A',title:'Lunar mission'},{source:'A',title:'Moon mission'},{source:'B',title:'Lunar orbit'}];
 assert.equal(connections(data).length,1);
 assert.equal(connections(data,[[1,0],[1,0],[1,0]]).length,2);
});
test('concentrated bursts carry review reasons',()=>{
 const out=flags([{uses:60,accounts:2,history:[1,1,3,60].map(uses=>({uses}))}]);
 assert.match(out[0].reason,/Burst/);assert.match(out[0].reason,/account/);
});
test('watchlist ignores old data and enforces score threshold',()=>{
 const rule={source:'All',keyword:'moon',minimum:70};
 const item={source:'YouTube',title:'Moon mission',score:.8,status:'live'};
 assert.deepEqual(makeAlertList([item,{...item,status:'saved'},{...item,score:.5}],[rule]),[item]);
});
test('English, Hindi and Hinglish routing',()=>{
 assert.ok(isIndic('बहुत अच्छा'));assert.ok(isIndic('bahut accha hai'));
 assert.equal(isIndic('This product is great'),false);
});
test('Hindi and Hinglish classifier handles negation',()=>{
 for (const [s,label] of [['बहुत अच्छा है','Positive'],['ye bahut bekar hai','Negative'],['accha nahi hai','Negative']]){
  const p=indicPredict(s,indic);assert.equal(p.label,label);
  near(p.neutral+p.positive+p.negative,1);
 }
});
test('digest drops duplicate and unsafe sources',()=>{
 const a={source:'YouTube',title:'Moon mission launched',url:'https://example.com/'};
 const [g]=digestGroups([a,a,{...a,url:'javascript:alert(1)'}]);assert.equal(g.count,1);
 assert.equal(citation(g,{index:0,phrase:'fabricated'}).phrase,null);
 const row=citation(g,{index:0,phrase:'Moon mission'});assert.ok(digestText([row]).includes(row.url));
});
test('decoding can select only source phrases',()=>{
 const title='Lunar mission launched';
 assert.ok(spans(title).includes('Lunar mission'));
 const c=makeConstraint([title],()=>[4,5]);
 const logits={data:new Float32Array(10)};
 c.mask([[0]],logits);assert.equal(logits.data[3],-Infinity);assert.equal(logits.data[4],0);
 c.mask([[0,4,5]],logits);assert.ok(title.includes(c.result().phrase));
});
test('thumbnail allowlist and evenly spaced video samples',()=>{
 assert.ok(validThumb('/thumb/abcdefghijk'));assert.ok(!validThumb('/thumb/../external'));
 assert.deepEqual(samples(10),[1,3,5,7,9]);assert.throws(()=>samples(0));
});
test('image preprocessing, softmax and malformed frame protection',()=>{
 assert.equal(pixels(new Uint8Array(224*224*4)).length,224*224*3);assert.throws(()=>pixels([]));
 const scores=relativeScores(labels.map((_,i)=>10000+i));near(scores.reduce((s,v)=>s+v),1);
 assert.throws(()=>relativeScores([Infinity]));assert.throws(()=>aggregate([]));
});
test('TinyCLIP pinned weights', {skip:!process.env.CLIP_DIR}, async()=>{
 await verify(readFileSync(process.env.CLIP_DIR+'/tinyclip.onnx'));
 await assert.rejects(verify(new Uint8Array(123)));
});
