// Exported XGBoost nodes are [feature, split, cover, yes, no] or [leaf, cover].
export function signals(row, at, model) {
 const hours=(at-row.published)/36e5;
 const channel=model?.channelStats?.[(row.channelName||'').toLowerCase()]||[.5,0,0];
 const title=Array.from(row.title || '').slice(0,240);
 const d=new Date(row.published);
 const inputs=[hours,row.views,row.views/hours,d.getUTCHours(),(d.getUTCDay()+6)%7,title.length,
 title.filter(c=>'?!|#'.includes(c)).length,
 title.filter(c=>c.codePointAt(0)>127).length/Math.max(title.length,1),
 title.filter(c=>/\d/.test(c)).length,title.filter(c=>c===' ').length, (row.ratings??0)/row.views,
 channel[0],channel[1],channel[1]?Math.log1p(row.views/hours)-channel[2]:0];
 if(model.version?.startsWith('feed-')){
   const t=title.join('').toLowerCase();
   return [...inputs.slice(0,11),
     title.filter(c=>/[A-Z]/.test(c)).length/Math.max(title.length,1),
     Number(t.includes('#short')),Number([0,6].includes(d.getUTCDay())),
     Number(/live|stream|🔴/.test(t)),Number(/music|song|lyric|remix|audio|official video/.test(t)),
     Number(/game|play|minecraft|roblox|fortnite|free fire|gta/.test(t)),
     Number((row.channelName||'').trim().toLowerCase().endsWith(' - topic')),
     (row.ratings??0)/hours,title.filter(c=>c==='|').length].map(Math.fround);
 }
 if(model.features?.length===21){
   const n=channel[1];
   inputs.push(n?Math.log1p(hours)-channel[3]:0,
     n?Math.log1p(1000*(row.ratings??0)/row.views)-channel[4]:0,
     n?Math.log1p(row.views)-channel[5]:0,channel[6]??.5,
     title.filter(c=>/[A-Z]/.test(c)).length/Math.max(title.length,1),
     Number(title.join('').toLowerCase().includes('#short')),Number([0,6].includes(d.getUTCDay())));
 }
 return inputs.map(Math.fround);
}
export function allowed(model, values){
 return values.every(Number.isFinite)&&values.slice(0,3).every((v,i)=>v>=model.support.low[i]&&v<=model.support.high[i]);
}
const sigmoid=z=>1/(1+Math.exp(-z));
function choice(node,x){return x[node[0]]<Math.fround(node[1])?node[3]:node[4]}
export function predictRaw(trees,x){
 let z=0;
 for(let node of trees){
  while(node.length!==2)node=choice(node,x);
  z+=node[0];
 }
 return z;
}
export function predictVideo(model,row,at,offset=0){
 if(/^(chart|context)-/.test(model.version))return null;
 const x=signals(row,at,model);
 if(!allowed(model,x))return null;
 const z=predictRaw(model.trees,x);
 return {hours:x[0],goal:Math.ceil(1.5*row.views),score:sigmoid(z+offset),baseScore:sigmoid(z),offset};
}
// Exact path-dependent Shapley values. Per tree, dummy features may be removed.
// Max depth 3 means at most 7 distinct split features, 128 coalitions per tree.
export function explainTrees(model,x){
 const effects=model.features.map(()=>0);
 let base=0;
 for(const tree of model.trees){
  const cols=[];
  function visit(n){
   if(n.length===2)return;
   if(!cols.includes(n[0]))cols.push(n[0]);
   visit(n[3]);visit(n[4]);
  }
  visit(tree);
  function expectation(n,mask){
   if(n.length===2)return n[0];
   if(mask&(1<<cols.indexOf(n[0])))return expectation(choice(n,x),mask);
   const cover=a=>a.length===2?a[1]:a[2];
   const w=cover(n[3])/(cover(n[3])+cover(n[4]));
   return w*expectation(n[3],mask)+(1-w)*expectation(n[4],mask);
  }
  const m=cols.length,values=Array.from({length:1<<m},(_,i)=>expectation(tree,i));
  base+=values[0];
  const fac=[1,1,2,6,24,120,720,5040];
  for(let i=0;i<m;i++)for(let mask=0;mask<values.length;mask++){
   if(mask&(1<<i))continue;
   let k=0;for(let z=mask;z;z&=z-1)k++;
   effects[cols[i]]+=(values[mask|(1<<i)]-values[mask])*fac[k]*fac[m-k-1]/fac[m];
  }
 }
 return {effects,base};
}
export function drift(model,rows){
 const xs=rows.filter(v=>v.pred).map(v=>signals(v,v.at,model));
 return model.bins.map(({cuts,shares},j)=>{
 const freq=shares.map(()=>0);
 for(const x of xs)freq[cuts.filter(t=>x[j]>=t).length]++;
 const psi=shares.reduce((s,w,i)=>{const q=(freq[i]+.5)/(xs.length+.5*shares.length);return s+(q-w)*Math.log(q/w)},0);
 return {feature:model.features[j],count:xs.length,psi:xs.length>=20?psi:null};
 });
}
// Fit one intercept on independent matured videos. Never update on pending labels.
export function calibrate(rows){
 const sorted=rows.filter(r=>Number.isFinite(r.actual)&&r.observed>=r.due&&r.observed<=r.due+75*60000).sort((a,b)=>a.due-b.due);
 const n=sorted.length, blank={n,offset:0,status:'Collecting labels'};
 if(n<100)return blank;
 const split=Math.floor(.8*n);
 const val=sorted.slice(split),tr=sorted.slice(0,split).filter(r=>r.observed<val[0].due-86400000);
 const truth=r=>Number(r.actual>=r.goal);
 if(tr.length<50 || [tr,val].some(a=>new Set(a.map(truth)).size<2))return {...blank,status:'Waiting for both classes'};
 const prob=(r,b)=>sigmoid(Math.log(r.base/(1-r.base))+b);
 let b=0;
 for(let it=0;it<10;it++){
 let grad=4*b,h=4;
 for(const r of tr){const p=prob(r,b);grad+=p-truth(r);h+=p*(1-p)}
 b=Math.max(-1,Math.min(1,b-grad/h));
 }
 const loss=off=>val.reduce((s,r)=>s+(prob(r,off)-truth(r))**2,0)/val.length;
 const acc=off=>val.filter(r=>Number(prob(r,off)>=.5)===truth(r)).length;
 const use=loss(b)+.002<loss(0)&&acc(b)>=acc(0);
 return {n,offset:use?b:0,status:use?'Recalibrated':'Base retained',train:tr.length,validation:val.length,before:loss(0),after:loss(b)};
}
