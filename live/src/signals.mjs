import {channels} from './core.mjs';
export function asItems(data,videos,tags){
 const all=[
  ...videos.map(v=>({title:v.title,source:'YouTube',metric:channels[v.channel][1]+' · '+v.views+' views',url:'https://www.youtube.com/watch?v='+v.id,score:v.pred?.score,at:v.at,status:v.source})),
  ...tags.map(t=>({title:'#'+t.name,source:'Mastodon',metric:t.uses+' uses',url:'https://mastodon.social/tags/'+encodeURIComponent(t.name),at:data.mastodon.at,status:data.mastodon.source})),
  ...data.bluesky.rows.map(t=>({title:t.title,source:'Bluesky',metric:t.posts+' posts',url:'https://bsky.app/search?q='+encodeURIComponent(t.title),at:data.bluesky.at,status:data.bluesky.source})),
  ...data.hn.rows.map(t=>({title:t.title,source:'Hacker News',metric:t.points+' points',url:'https://news.ycombinator.com/item?id='+t.id,at:data.hn.at,status:data.hn.source}))];
 return all.map(t=>({...t,metric:t.metric+(t.status==='live'?'':' · saved')}));
}
const stopwords=new Set('for the of how from at more that with this your what who why but all has about are get and best into new show now first news video live todays today day super free post top hindi breaking full movie watch update you newsindia latest world than out about make last they one have after only before over was like here use official song its every can via had not will year अभी आज में की का है के लिए और'.split(' '));
function terms(s){
 return new Set((s.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu)||[])
 .filter(w=>(w.length>=3||['ai','ml','uk','eu','us','vr'].includes(w))&&!/^\d+$/.test(w)&&!stopwords.has(w)));
}
export function connections(items,vectors=null){
 const ts=items.map(x=>terms(x.title)),df=new Map(),edges=[];
 for(const tokens of ts)for(const t of tokens)df.set(t,(df.get(t)||0)+1);
 for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
   if(items[i].source===items[j].source)continue;
   const common=[...ts[i]].filter(t=>ts[j].has(t)&&df.get(t)<=Math.max(5,.15*items.length));
   const strength=common.reduce((s,k)=>s+Math.log1p(items.length/df.get(k)),0);
   const similarity=vectors?vectors[i].reduce((s,v,k)=>s+v*vectors[j][k],0):null;
   if(vectors?similarity<.45:!common.length)continue;
   edges.push({i,j,term:common.slice(0,3).join(' · ')||'Semantic match',weight:vectors?similarity:strength,similarity});
 }
 return edges.sort((a,b)=>b.weight-a.weight);
}
export function flags(tags){
 return tags.flatMap(t=>{
  const days=t.history.slice(0,-1).map(h=>h.uses).sort((a,b)=>a-b);
  if(days.length<3)return [];
  const median=days[Math.floor(days.length/2)],ratio=t.uses/Math.max(t.accounts,1);
  const reasons=[];
  if(t.uses>=30 && t.uses>=4*(median+1))reasons.push('Burst vs prior median');
  if(t.uses>=20 && ratio>=5 && t.accounts>0)reasons.push('High uses per account');
  return reasons.length?[{tag:t.name,uses:t.uses,accounts:t.accounts,median,ratio:+ratio.toFixed(1),reason:reasons.join(' · ')}]:[];
 }).sort((a,b)=>b.ratio-a.ratio);
}
export function matchesRule(item,rule){
 const word=rule.keyword.toLowerCase().trim();
 const score=Number(rule.minimum);
 return (rule.source==='All'||item.source===rule.source)&&
    (!word||(item.title+' '+item.metric).toLowerCase().includes(word))&&
    (score<=0||(item.score!=null&&item.score*100>=score));
}
export function makeAlertList(items,rules){
 return items.filter(t=>t.status==='live'&&rules.some(r=>matchesRule(t,r)));
}
