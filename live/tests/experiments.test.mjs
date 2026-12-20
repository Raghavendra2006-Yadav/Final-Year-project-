import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {explainTrees,signals,predictRaw,predictVideo} from '../src/forecast.mjs';
import {openLocal} from '../tools/local-db.mjs';
import {archive} from '../src/ledger.mjs';

const model=name=>JSON.parse(readFileSync('models/'+name+'.json'));
const current=model('global'),trial=model('expanded');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
const hour=3600000,now=Date.UTC(2026,10,15,10);
const video={id:'abcdefghijk',published:now-24*hour,views:100000,ratings:2000,title:'A #Short!'};
const packet=(at,views=video.views)=>({key:'nasa',source:'live',at,rows:[{...video,views}]});

test('Training and both full test cohorts reconcile with the previous version',()=>{
 assert.equal(trial.rawRows,current.rawRows+trial.additional.IN.rows+trial.additional.US.rows);
 assert.ok(trial.unique>current.train);
 assert.ok(trial.train>trial.unique);
 assert.equal(trial.earlier.tests['IN + US'].previous.hits,current.tests['IN + US'].boosted.hits);
 for(const run of [trial,trial.earlier]){
  for(const m of ['IN','US','IN + US']){
   const {previous,expanded}=run.tests[m];
   assert.equal(previous.count,expanded.count);
   near(expanded.accuracy,expanded.hits/expanded.count);
  }
  assert.equal(run.tests['IN + US'].expanded.count,run.tests.IN.expanded.count+run.tests.US.expanded.count);
 }
});
test('21 feature input and SHAP agree with the Python booster',()=>{
 const vals=signals(video,now,trial);
 assert.equal(vals.length,21);
 assert.deepEqual(vals.slice(11,18),[.5,0,0,0,0,0,.5]);
 near(vals[18],2/9);
 assert.deepEqual(vals.slice(-2),[1,1]);
 const {values,effects,base,score}=trial.check;
 const phi=explainTrees(trial,values);
 near(1/(1+Math.exp(-predictRaw(trial.trees,values))),score);
 near(base,phi.base);
 effects.forEach((x,i)=>near(phi.effects[i],x));
 const [name,stats]=Object.entries(trial.channelStats)[0];
 const warm=signals({...video,channelName:name},now,trial);
 near(warm[15],Math.log1p(20)-stats[4]);
 assert.equal(warm[12],stats[1]);
 assert.ok(predictVideo(trial,video,now));
});
test('Each trial pair is immutable and both versions use the same future observation',async()=>{
 const db=openLocal();
 try{
  const a=await archive(db,current,[packet(now)],now,trial);
  assert.equal(a.trial.paired,1);
  assert.equal(a.trial.checked,0);
  const t=now+24*hour;
  const b=await archive(db,current,[packet(t,150000)],t,trial);
  assert.equal(b.trial.checked,1);
  assert.equal(b.trial.primaryHits,Number(a.records[0].score>=.5));
  assert.equal(b.trial.candidateHits,Number(predictVideo(trial,{...video,channelName:'NASA'},now).score>=.5));
  const c=await archive(db,current,[packet(t+1,120000)],t+1,trial);
  assert.deepEqual(b.trial,c.trial);
  assert.equal(c.records[0].actual,150000);
 }finally{db.close()}
});
test('Old predictions cannot be backfilled as contemporaneous trials',async()=>{
 const db=openLocal();
 try{
  await archive(db,current,[packet(now)],now);
  const t=now+hour;
  const r=await archive(db,current,[packet(t,120000)],t,trial);
  assert.equal(r.trial.paired,0);
 }finally{db.close()}
});
test('Both graph reports have complete and aligned held-out observations',()=>{
 for(const name of ['charts','wikipedia']){
  const g=model(name);
  assert.equal(g.events.length,g.backtest.length);
  assert.equal(Object.keys(g.scores.test).length,5);
  for(const v of g.backtest)assert.equal(v.length,Math.min(g.splits.test.n,28));
  assert.ok(g.scores.test['Temporal GNN'].mae>=0);
  assert.ok(g.splits.train.end<g.splits.test.start);
  if(name==='wikipedia')assert.match(g.times[0],/^D\d+ /);
 }
});
