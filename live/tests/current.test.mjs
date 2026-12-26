import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openLocal} from '../tools/local-db.mjs';
import {archive} from '../src/ledger.mjs';
import {predictRaw, predictVideo, signals, explainTrees} from '../src/forecast.mjs';

const model=k=>JSON.parse(readFileSync('models/'+k+'.json'));
const study=model('current'), feed=model('feed'), chart=model('chart'), original=model('global'), legacy=model('expanded');
const hour=3600000, now=Date.UTC(2026,11,18,12);
const sample=(at,views=100000)=>({key:'nasa',at,source:'live',rows:[
 {id:'abcdefghijk',published:now-24*hour,views,ratings:1200,title:'LIVE | Game 4 🔴'}
]});
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-6,a+' vs '+b);
test('December model exports and six anonymous test replays match Python',()=>{
 for(const [name,m] of Object.entries({feed,chart,context:model('context')})){
  assert.equal(study[name],m.version);
  assert.equal(m.threshold,study.choices[name].threshold);
  for(const r of study.examples)near(1/(1+Math.exp(-predictRaw(m.trees,r.values))),r[name]);
 }
 const check=feed.check, e=explainTrees(feed,check.values);
 near(e.effects.reduce((s,v)=>s+v,e.base),predictRaw(feed.trees,check.values));
 assert.equal(predictVideo(chart,sample(now).rows[0],now),null);
});
test('Feed feature alignment, support checks and titles with emoji',()=>{
 const r=sample(now).rows[0], x=signals(r,now,feed);
 assert.equal(x.length,20);
 assert.equal(x[5],Array.from(r.title).length);
 assert.deepEqual(x.slice(14),[1,0,1,0,50,1]);
 assert.equal(predictVideo(feed,{...r,views:0},now),null);
 assert.ok(predictVideo(feed,r,now));
});
test('Pooled metrics reconcile against each date and assigned market',()=>{
 const all=study.groups.All;
 for(const key of Object.keys(all)){
  const m=all[key];
  assert.equal(m.count,m.tp+m.tn+m.fp+m.fn);
  assert.equal(m.hits,m.tp+m.tn);
  for(const parts of [Object.values(study.daily),Object.keys(study.source.hashes).map(k=>study.groups[k])]){
   for(const k of ['count','hits','positive'])assert.equal(parts.reduce((s,r)=>s+r[key][k],0),m[k]);
  }
 }
 assert.equal(study.eligible,study.train+study.purged+all.chart.count);
 assert.ok(study.confidence.chart.count<all.chart.count);
});
test('Independent cutoffs, six-hour changes, strict observation matching and immutable scores',async()=>{
 const db=openLocal();
 const trial={...feed,threshold:.55,trees:[[.1,1]]};
 const step=(h,v)=>archive(db,original,[sample(now+h*hour,v)],now+h*hour,legacy,trial);
 try{
  const a=await step(0);
  assert.equal(a.shadow.pending,1);
  const b=await step(6,112000);
  assert.equal(b.momentum[0].perHour,2000);
  assert.equal(b.shadow.paired,1);
  const c=await step(24,155000);
  assert.equal(c.shadow.checked,1);
  assert.equal(c.shadow.byChannel.nasa.fn,1);
  assert.equal(c.shadow.candidateHits,0);
  assert.equal(c.trial.checked,1);
  db.prepare('UPDATE tl_forecast SET observed=observed+1 WHERE version=?').bind(feed.version).run();
  const d=await step(25,160000);
  assert.equal(d.shadow.checked,0);
  assert.equal(d.shadow.unknown,1);
  assert.equal(d.records[0].actual,155000);
 }finally{db.close()}
});
test('Expired December pairs are never counted as incorrect',async()=>{
 const db=openLocal();
 try{
  await archive(db,original,[sample(now)],now,legacy,feed);
  const {shadow}=await archive(db,original,[],now+26*hour,legacy,feed);
  assert.equal(shadow.unknown,1);assert.equal(shadow.checked,0);assert.equal(shadow.pending,0);
 }finally{db.close()}
});
test('Validation-selected 61-input policy matches the archived Python comparison',()=>{
 const report=JSON.parse(readFileSync('../results/challengers.json'));
 const m=study.groups.All.context, restricted=study.confidence.context;
 assert.equal(model('context').features.length,61);
 assert.equal(study.contextCut,report.audit.cut);
 assert.equal(m.hits,report.audit.full.hits);
 assert.equal(restricted.hits,report.audit.selective.hits);
 assert.equal(restricted.count/m.count,report.audit.coverage);
 assert.ok(restricted.count<m.count);
 const slides=readFileSync('src/viva.html','utf8');
 for(const fraction of [m.accuracy,restricted.accuracy])assert.ok(slides.includes((100*fraction).toFixed(2)+'%'));
 assert.equal(slides.match(/<section\b/g).length,7);
});
