import { loadBert, verified } from '/bert.mjs';
import { modelBase } from '/core.mjs';
import {isIndic,indicPredict} from '/indic.mjs';
let model,indic;
async function read(file) {
  for (const root of ['/weights/', modelBase]) {
    try {
      const res = await fetch(root + file, { signal: AbortSignal.timeout(60000) });
      if (res.ok) return await verified(file, await res.arrayBuffer());
    } catch {
      /* Try the pinned upstream path if the relay is unavailable. */
    }
  }
  throw Error('The verified BERT model could not load. Check your network and retry.');
}
async function start() {
  const [buffer, vocab, layout] = await Promise.all([
    read('pytorch_model.bin'),
    read('vocab.txt'),
    fetch('/layout.json').then((x) => x.json()),
  ]);
  return loadBert(buffer, new TextDecoder().decode(vocab), layout);
}
self.onmessage = async ({ data }) => {
  try {
    for(let i=0;i<data.texts.length;i++){
     const text=data.texts[i];
     const useIndic=data.mode==='indic'||(data.mode!=='english'&&isIndic(text));
     let result;
     if(useIndic){
       const weights=await (indic??=fetch('/indic.json').then(r=>r.json()));
       result={...indicPredict(text,weights),engine:'Hindi / Hinglish'};
     } else {
       const predict=await (model??=start());
       const a=predict(text);
       result={...a,confidence:Math.max(a.positive,1-a.positive),engine:'English BERT'};
     }
     self.postMessage({id:data.id,i,result});
    }
  } catch (err) {
    model = null;indic=null;
    self.postMessage({ id: data.id, error: err.message });
  }
};
