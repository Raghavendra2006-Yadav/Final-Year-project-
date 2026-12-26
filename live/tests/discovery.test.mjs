import test from 'node:test';
import assert from 'node:assert/strict';
import {discover,leaders,spotlight} from '../src/discovery.mjs';
import {recommendations,cleanProfile,topics} from '../src/interests.mjs';
import {parseFeed} from '../src/core.mjs';

const first={id:'abcdefghijk',title:'Delhi Biryani',channel:'kabita',channelName:'Cooking Time',
  category:'food',sub:'Recipes',views:12000,rank:1,published:30,pred:{score:.91}};
const second={...first,id:'abcdefghij2',title:'Weekend lunch',views:8000,published:40,pred:null};
const last={...first,id:'abcdefghij3',title:'Trip to Goa',channel:'drew',channelName:'Trips',
  category:'travel',sub:'Budget trips',views:17000,rank:.75,published:35,pred:{score:.96}};
const videos=[first,second,last];

test('discovery works before enrollment without saving or expanding the personal profile',()=>{
 const p=cleanProfile();
 const general=recommendations(videos,{...p,cats:Object.keys(topics)});
 assert.equal(general.length,3);
 assert.deepEqual(p.cats,[]);
 const personal=recommendations(videos,cleanProfile({cats:['travel']}));
 assert.deepEqual(discover(personal,'','biryani','mix'),[]);
 assert.equal(spotlight(personal)[0].id,last.id);
});
test('search honors category, channel, subtopic and title, including mixed case',()=>{
 assert.equal(discover(videos,'food','  cooking TIME ','mix').length,2);
 assert.deepEqual(discover(videos,'food','budget','new'),[]);
 assert.deepEqual(discover(videos,'','TRIPS','mix'),[last]);
 assert.deepEqual(discover(videos,'','birYani','mix'),[first]);
});
test('sort modes preserve every video, prioritize variety and leave inputs intact',()=>{
 assert.deepEqual(discover(videos,'','','mix'),[first,last,second]);
 assert.deepEqual(discover(videos,'','','score'),[last,first,second]);
 assert.deepEqual(discover(videos,'','','views'),[last,first,second]);
 assert.deepEqual(discover(videos,'','','new'),[second,last,first]);
 assert.deepEqual(videos,[first,second,last]);
});
test('category bars sum current counts and channel buttons point to the highest-view upload',()=>{
 const top=leaders(videos,'views',false);
 assert.equal(top[0].views,20000);
 assert.equal(top[0].count,2);
 assert.equal(leaders(videos,'count',true)[0].top.id,first.id);
 assert.deepEqual(leaders([],'views',false),[]);
});
test('video feed marks Shorts and spotlight prefers widescreen without dropping all-Shorts feeds',()=>{
 const xml='<entry><yt:videoId>abcdefghijk</yt:videoId><title>Example</title><link rel="alternate" href="https://www.youtube.com/shorts/abcdefghijk"/><published>2026-12-01T12:00:00Z</published><media:statistics views="9000"/></entry>';
 const [short]=parseFeed('kabita',xml,Date.UTC(2026,11,20));
 assert.equal(short.short,true);
 assert.equal(spotlight([{...first,...short},last])[0].id,last.id);
 assert.equal(spotlight([short])[0].id,short.id);
 assert.deepEqual(spotlight([]),[]);
});
