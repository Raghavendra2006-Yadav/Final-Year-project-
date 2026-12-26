import {deviceRequest} from './push-client.mjs';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>event.waitUntil((async()=>{
  const sub=await self.registration.pushManager.getSubscription();
  if(!sub)return;
  let msg;
  try{msg=(await deviceRequest(sub,{action:'read'})).message}catch{}
  const valid=msg&&Date.now()-msg.at<3600000;
  await self.registration.showNotification(valid?'TrendLens · '+msg.category+(msg.count>1?' +'+(msg.count-1):''):'TrendLens',{
    body:valid?msg.title+'\n'+msg.detail:'Open your watchlist to check your latest matches.',
    tag:'trendlens-watchlist',data:{path:'/#alerts'}
  });
})()));
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const href=new URL('/#alerts',self.location.origin).href;
    const tabs=await self.clients.matchAll({type:'window'});
    if(!tabs.length)return self.clients.openWindow(href);
    const tab=await tabs[0].navigate(href);
    return tab?.focus();
  })());
});
