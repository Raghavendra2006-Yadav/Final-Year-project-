import {topics} from './interests.mjs';

// Make the first row useful even if a single prolific channel owns the top scores.
export function diversify(rows,key='category'){
  const first=[],rest=[],seen=new Set();
  for(const v of rows){
    (seen.has(v[key])?rest:first).push(v);
    seen.add(v[key]);
  }
  return first.concat(rest);
}

export function discover(rows,category,search,order){
  const term=search.trim().toLowerCase();
  const found=rows.filter(v=>(!category||v.category===category)&&(!term||
    [v.title,v.channelName,v.sub,topics[v.category][0]].join(' ').toLowerCase().includes(term)));
  if(order==='new')return found.sort((a,b)=>b.published-a.published);
  if(order==='views')return found.sort((a,b)=>b.views-a.views);
  if(order==='score')return found.sort((a,b)=>(b.pred?.score??-1)-(a.pred?.score??-1));
  return diversify(diversify(found,'channel'));
}

export function spotlight(rows){
  // Prefer recent, well-supported forecasts. Short, descriptive titles suit a wide cover.
  const candidates=rows.filter(v=>!v.short && v.pred && v.views>=1000 && !/#shorts|\blive\b/i.test(v.title));
  const quality=v=>v.rank+Math.min(0.16,Math.log10(Math.max(1,v.views))/31)
    -(v.title.length>68?.22:0)-(/\||#|https:/.test(v.title)?.15:0);
  const wide=rows.filter(v=>!v.short);
  const pool=candidates.length?candidates:wide.length?wide:rows.slice();
  const ordered=diversify(pool.sort((a,b)=>quality(b)-quality(a)));
  return ordered.slice(0,5);
}

// View counts are lifetime counts on the returned uploads, not changes over a time window.
export function leaders(rows,field,byChannel){
  const groups=new Map();
  for(const v of rows){
    const key=byChannel?v.channel:v.category;
    if(!groups.has(key))groups.set(key,{key,category:v.category,
      label:byChannel?v.channelName:topics[v.category][0],views:0,count:0,top:v});
    const g=groups.get(key);
    g.views+=v.views;g.count++;
    if(v.views>g.top.views)g.top=v;
  }
  return [...groups.values()].sort((a,b)=>b[field]-a[field]||b.views-a.views).slice(0,5);
}
