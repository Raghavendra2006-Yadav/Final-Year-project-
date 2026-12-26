import {topics} from './interests.mjs';
import {labels} from './media-worker.mjs';
function infer(workerFile,data,field){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(workerFile,{type:'module'});
    function end(value){clearTimeout(timer);worker.terminate();if(value)resolve(value);else reject(Error('Could not load the model'))}
    const timer=setTimeout(()=>end(),150000);
    worker.onerror=()=>end();
    worker.onmessage=e=>{if(!e.data.progress)end(e.data[field])};
    worker.postMessage(data);
  });
}
const prompt=c=>topics[c][0]+' videos about '+Object.keys(topics[c][1]).join(', ');
export async function suggestTopics(lines){
  const cats=Object.keys(topics);
  const rows=await infer('/creator-worker.mjs',{anchors:cats.map(prompt),samples:lines},'scores');
  return [...new Set(rows.flatMap(row=>{
    const best=Math.max(...row);
    return best>=.32?[cats[row.indexOf(best)]]:[];
  }))].slice(0,6);
}
const visuals={food:['Food'],travel:['City','Forest'],tech:['Software screenshot','Smartphone','Laptop'],
  gaming:['Video game'],entertainment:['Cartoon','Movie poster'],sports:['Sports game'],music:['Concert'],
  auto:['Car'],fashion:['Fashion show'],news:['TV news'],education:['Outer space']};
async function frame(id){
  if(!/^[\w-]{11}$/.test(id))return null;
  const r=await fetch('/thumb/'+id,{signal:AbortSignal.timeout(9000)});
  if(!r.ok)return null;
  const bmp=await createImageBitmap(await r.blob()),canvas=document.createElement('canvas');
  canvas.width=canvas.height=224;
  const ctx=canvas.getContext('2d'),d=Math.min(bmp.width,bmp.height);
  ctx.drawImage(bmp,(bmp.width-d)/2,(bmp.height-d)/2,d,d,0,0,224,224);
  bmp.close();
  return ctx.getImageData(0,0,224,224).data;
}
export async function refineFeed(items,liked){
  const anchors=[...new Set(items.map(v=>v.category))].map(prompt).concat(liked.slice(-6).map(v=>v.title));
  const text=infer('/creator-worker.mjs',{anchors,samples:items.map(v=>(v.title+' '+(v.summary||'')).slice(0,200))},'scores');
  const images=async()=>{
    const candidates=items.filter(v=>visuals[v.category]).slice(0,10);
    const frames=(await Promise.all(candidates.map(async v=>[v,await frame(v.id).catch(()=>null)]))).filter(x=>x[1]);
    if(!frames.length)throw Error('No thumbnails');
    const result=await infer('/media-worker.mjs',frames.map(x=>x[1]),'results');
    return Object.fromEntries(frames.map(([v],i)=>[v.id,Math.max(...visuals[v.category].map(k=>result[i][labels.indexOf(k)]))]));
  };
  const [a,b]=await Promise.allSettled([text,images()]);
  if(!a.value&&!b.value)throw Error('AI unavailable. Your regular ranking is still active.');
  return Object.fromEntries(items.map((v,i)=>{
    const relevance=a.value?Math.max(0,...a.value[i]):0;
    const image=b.value?.[v.id];
    return [v.id,{affinity:relevance*.22+(image||0)*.1,ai:[a.value?'Text':'',image!=null?'Thumbnail':''].filter(Boolean).join(' + ')}];
  }));
}
