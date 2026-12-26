// The only ingested records are upstream responses from the fixed feed allowlist.
import { channels } from './core.mjs';
import { calibrate, predictVideo } from './forecast.mjs';
const HOUR=3600000;
export const forecastState=(r,now=Date.now())=>r.actual==null?
 (now>r.due+75*60000?'Unknown':'Pending'):
 ((r.actual>=r.goal)===(r.score>=.5)?'Correct':'Miss');
export async function archive(db, model, packets, now=Date.now(), candidate=null,shadowModel=null){
 if(!db)return {available:false};
 const live=packets.filter(p=>p.source==='live'&&p.at<=now+1000&&now-p.at<600000);
 const select=async (sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
 const version=model.version;
 const matured=await select('SELECT base,goal,actual,due,observed FROM tl_forecast WHERE version=? AND actual IS NOT NULL ORDER BY due DESC LIMIT 1000',version);
 const calibration=calibrate(matured);
 const changes=[],newRows=[],counts={};
 const slot=Math.floor(now/HOUR);
 const seen=new Set((await select('SELECT feed FROM tl_snapshot WHERE slot=?',slot)).map(r=>r.feed));
 for(const p of live){
   if(channels[p.key]){
     for(const r of p.rows){
       counts[r.id]=[r.views,p.at];
       if(seen.has(p.key))continue;
       const row={...r,channelName:channels[p.key][1]};
       const score=predictVideo(model,row,p.at,calibration.offset);
       if(!score)continue;
       const entry=(name,pred)=>[r.id,name,p.key,r.title,p.at,p.at+24*HOUR,r.views,pred.goal,pred.baseScore,pred.score,pred.offset];
       newRows.push(entry(version,score));
       for(const candidateModel of [candidate,shadowModel]){
         if(!candidateModel||candidateModel.version===version)continue;
         const next=predictVideo(candidateModel,row,p.at);
         if(next)newRows.push(entry(candidateModel.version,next));
       }
     }
   }
   if(seen.has(p.key))continue;
   const compact=p.rows.map(r=>[r.id||r.name||r.title,r.views??r.posts??r.points??r.history?.at(-1)?.uses??0]);
   changes.push(db.prepare('INSERT OR IGNORE INTO tl_snapshot(slot,feed,captured,payload) VALUES(?,?,?,?)').bind(slot,p.key,p.at,JSON.stringify(compact)));
 }
 for(let i=0;i<newRows.length;i+=40)changes.push(db.prepare(
  "INSERT OR IGNORE INTO tl_forecast (id,version,channel,title,captured,due,views,goal,base,score,correction) SELECT value->>0,value->>1,value->>2,value->>3,value->>4,value->>5,value->>6,value->>7,value->>8,value->>9,value->>10 FROM json_each(?)"
 ).bind(JSON.stringify(newRows.slice(i,i+40))));
 if(Object.keys(counts).length)changes.push(db.prepare(
  "UPDATE tl_forecast SET actual=obs.value->>0,observed=obs.value->>1 FROM json_each(?) AS obs WHERE tl_forecast.id=obs.key AND actual IS NULL AND (obs.value->>1) BETWEEN due AND due+4500000 AND (obs.value->>0)>=views"
 ).bind(JSON.stringify(counts)));
 if(changes.length){
   changes.push(db.prepare('DELETE FROM tl_snapshot WHERE slot<?').bind(slot-24*30));
   changes.push(db.prepare('DELETE FROM tl_forecast WHERE due<?').bind(now-90*24*HOUR));
   await db.batch(changes);
 }
 const records=await select('SELECT * FROM tl_forecast WHERE version=? ORDER BY captured DESC, id LIMIT 300',version);
 const [stats]=await select('SELECT COUNT(*) total, COUNT(actual) checked, SUM(CASE WHEN (actual>=goal)=(score>=0.5) THEN 1 ELSE 0 END) correct, SUM(CASE WHEN actual IS NULL AND due<? THEN 1 ELSE 0 END) unknown FROM tl_forecast WHERE version=?',now-75*60000,version);
 const [summary]=await select('SELECT COUNT(*) snapshots, COUNT(DISTINCT slot) periods, MAX(captured) last FROM tl_snapshot');
 const past=await select('SELECT feed,captured,payload FROM tl_snapshot WHERE slot=?',slot-1);
 const trial=await matched(select,version,candidate,now);
 const shadow=await matched(select,version,shadowModel,now);
 const previous=await select('SELECT feed,captured,payload FROM tl_snapshot WHERE slot=?',slot-6);
 const momentum=[];
 for(const prior of previous){
   if(!channels[prior.feed])continue;
   for(const [id,old] of JSON.parse(prior.payload)){
     const [views,at]=counts[id]||[];
     const hours=(at-prior.captured)/HOUR;
     if(hours>=5&&hours<=7&&views>=old&&old>0)
       momentum.push({id,delta:views-old,hours,perHour:(views-old)/hours});
   }
 }
 return {available:true,version,calibration,trial,shadow,momentum,summary:{...stats,...summary},records,past:past.map(r=>({...r,payload:JSON.parse(r.payload)}))};
}

// Only contemporaneous pairs can settle. Missing and inconsistent outcomes stay separate.
async function matched(select,primary,candidate,now){
 if(!candidate||candidate.version===primary)return null;
 const threshold=candidate.threshold??.5;
 const rows=await select(
   `SELECT a.channel,a.due,a.actual,a.observed,a.goal,a.score AS original,b.score AS challenger,
           b.actual AS otherActual,b.observed AS otherObserved
    FROM tl_forecast a JOIN tl_forecast b ON a.id=b.id AND a.captured=b.captured AND a.views=b.views
     AND a.goal=b.goal AND a.channel=b.channel AND a.due=b.due
    WHERE a.version=? AND b.version=? AND a.due=a.captured+86400000`,primary,candidate.version);
 const empty=()=>({paired:0,checked:0,pending:0,unknown:0,primaryHits:0,candidateHits:0,positive:0,tp:0,fp:0,fn:0,tn:0});
 const totals=empty(),byChannel=Object.create(null);
 for(const r of rows){
   const group=(byChannel[r.channel]??=empty());
   for(const m of [totals,group]){
     m.paired++;
     if(r.actual==null&&r.otherActual==null){
       if(now<=r.due+4500000)m.pending++;else m.unknown++;
       continue;
     }
     if(r.actual!==r.otherActual||r.observed!==r.otherObserved||r.observed<r.due||
       r.observed>Math.min(now,r.due+4500000)){m.unknown++;continue}
     m.checked++;
     const yes=r.actual>=r.goal, predicted=r.challenger>=threshold;
     m.primaryHits+=Number(yes===(r.original>=.5));
     m.candidateHits+=Number(yes===predicted);
     m.positive+=Number(yes);
     m[yes?(predicted?'tp':'fn'):(predicted?'fp':'tn')]++;
   }
 }
 return {version:candidate.version,threshold,...totals,byChannel};
}
