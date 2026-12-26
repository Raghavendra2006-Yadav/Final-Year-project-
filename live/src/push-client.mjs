export const canPush=()=>Boolean(globalThis.isSecureContext&&navigator.serviceWorker&&globalThis.PushManager&&globalThis.Notification&&globalThis.crypto?.subtle);
export async function deviceRequest(sub,body){
  const auth=sub.getKey('auth');
  if(!auth)throw Error('No device secret');
  const bytes=await crypto.subtle.digest('SHA-256',auth);
  const key=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  const response=await fetch('/api/creator-push',{method:'POST',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Device-Key':key},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Subscription unavailable');
  return response.json();
}
export async function changePush(action,profile,seen=[]){
  if(!canPush())throw Error('Use in-app alerts on this browser.');
  if(action==='enable'&&await Notification.requestPermission()!=='granted')throw Error('Notifications require your permission.');
  const reg=action==='enable'?await navigator.serviceWorker.register('/creator-sw.mjs',{type:'module',scope:'/'}):await navigator.serviceWorker.getRegistration('/');
  if(!reg&&action==='stop')return false;
  if(!reg)throw Error('No active subscription.');
  const ready=await navigator.serviceWorker.ready;
  let sub=await ready.pushManager.getSubscription();
  if(action==='stop'){
    if(sub){
      try{await deviceRequest(sub,{action:'stop'})}finally{await sub.unsubscribe()}
    }
    return false;
  }
  if(!sub&&action==='enable'){
    const config=await fetch('/api/creator-push',{cache:'no-store'});
    if(!config.ok)throw Error('Background delivery is unavailable. Use in-app alerts.');
    const {publicKey}=await config.json();
    const applicationServerKey=Uint8Array.from(atob(publicKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    sub=await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
  }
  if(!sub)throw Error('Subscription expired.');
  if(action==='check')return (await deviceRequest(sub,{action:'read'})).enabled;
  try{
    const {cats,subs,muted,hidden,minimum}=profile;
    return (await deviceRequest(sub,{action:'save',endpoint:sub.endpoint,profile:{cats,subs,muted,hidden,minimum},seen})).enabled;
  }catch(e){await sub.unsubscribe();throw e}
}
