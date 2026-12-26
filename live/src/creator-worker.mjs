// Lazy, on-device multilingual sentence similarity. Only model files are requested.
const base='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/';
let encoder;
async function load(){
  const {env,pipeline}=await import(base+'transformers.min.js');
  env.allowLocalModels=false;
  env.backends.onnx.wasm.numThreads=1;
  env.backends.onnx.wasm.proxy=false;
  env.backends.onnx.wasm.wasmPaths=base;
  return pipeline('feature-extraction','Xenova/paraphrase-multilingual-MiniLM-L12-v2',{
    revision:'2c4055b12046f11709e9df2c122e59ffbdc2f900',device:'wasm',dtype:'q8'
  });
}
self.onmessage=async({data})=>{
  try{
    const embed=await(encoder??=load()),rows=[...data.anchors,...data.samples],all=[];
    for(let i=0;i<rows.length;i+=6){
      const result=await embed(rows.slice(i,i+6),{pooling:'mean',normalize:true});
      all.push(...result.tolist());
    }
    const anchors=all.slice(0,data.anchors.length);
    const scores=all.slice(anchors.length).map(x=>anchors.map(a=>a.reduce((s,v,i)=>s+v*x[i],0)));
    self.postMessage({scores});
  }catch{encoder=null;self.postMessage({error:true})}
};
