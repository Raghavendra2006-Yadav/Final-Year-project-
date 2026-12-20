// Download the small encoder only when the visitor requests semantic links.
self.onmessage=async ({data})=>{
 try{
 const base='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/';
 const {env,pipeline}=await import(base+'transformers.min.js');
 env.allowLocalModels=false;
 env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;env.backends.onnx.wasm.wasmPaths=base;
 const embed=await pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{revision:'751bff37182d3f1213fa05d7196b954e230abad9',device:'wasm',dtype:'q8'});
 const vectors=[];
 for(let start=0;start<data.length;start+=12){
 const embeddings=await embed(data.slice(start,start+12),{pooling:'mean',normalize:true});
 vectors.push(...embeddings.tolist());self.postMessage({done:vectors.length});
 }
 self.postMessage({vectors});
 }catch{self.postMessage({error:true})}
}
