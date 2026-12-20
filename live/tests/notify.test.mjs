import {test} from 'node:test';
import assert from 'node:assert/strict';
import {notifier,composeLinks} from '../src/notify.mjs';

const sample={url:'https://www.youtube.com/watch?v=abcdefghijk',title:'Earth & sky',source:'YouTube',metric:'1,000 views',status:'live'};
function browser(permission='granted'){
 const state=new Map();
 let sent=0;
 const win={isSecureContext:true,
  localStorage:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)},
  Notification:class {
   static permission=permission;
   static async requestPermission(){return permission}
   constructor(){sent++}
  }
 };
 return {win,count:()=>sent};
}
test('Alerts require permission and opt-in, suppress old matches and persist deduplication',async()=>{
 const {win,count}=browser();
 const alerts=notifier(win);
 const next={...sample,url:sample.url+'2'};
 assert.equal(alerts.deliver([sample]),0);
 await alerts.toggle([sample]);
 assert.equal(alerts.deliver([sample,{...next,status:'cached'}]),0);
 assert.equal(alerts.deliver([sample,next]),1);
 assert.equal(notifier(win).deliver([next]),0);
 assert.equal(count(),1);
 await alerts.toggle([]);
 assert.equal(alerts.deliver([{...sample,url:'https://example.com'}]),0);
});
test('A denied or unavailable browser keeps watchlist matches in-app',async()=>{
 const a=notifier(browser('denied').win);
 assert.match(await a.toggle([]),/not granted/);
 assert.equal(a.deliver([sample]),0);
 assert.equal(notifier({}).supported(),false);
});
test('Sharing links are HTTPS or addressed to no one and encode text as data',()=>{
 const links=composeLinks({...sample,title:'🌐\r\n&bcc=example@example.com'});
 assert.equal(new URL(links.mail).pathname,'');
 assert.equal(new URL(links.mail).searchParams.has('bcc'),false);
 assert.equal(new URL(links.telegram).searchParams.get('url'),sample.url);
 assert.throws(()=>composeLinks({...sample,url:'javascript:void(0)'}));
});
