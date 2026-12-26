import {channels} from './core.mjs';
import {topics,topicSummary,cleanProfile,creatorAlerts,categoryForecast,classifyVideo,recommendations} from './interests.mjs';
import {suggestTopics,refineFeed} from './creator-ai.mjs';
import {canPush,changePush} from './push-client.mjs';

const profileKey='tl-interests-v1';
const pushKey='tl-background';
const glyphs={
 food:'M5 3v6q0 4 6 0V3M8 3v18M18 21V3q-5 4-4 11h4',
 travel:'M3 13l7-3V5q2-6 4 0v5l7 3v2l-7-1v4l2 2v1l-4-1-4 1v-1l2-2v-4l-7 1z',
 entertainment:'M3 9h18v11H3zM3 9l-1-4 18-3 1 4M8 4l3 3M14 3l3 3M10 12l5 2.5-5 2.5z',
 tech:'M3 5h18v12H3zM2 20h20M10 9l-2 2 2 2m4-4 2 2-2 2',
 gaming:'M7 6h10q4 0 5 12l-2 1-5-4H9l-5 4-2-1Q3 6 7 6M6 11h4m-2-2v4m8-3h.3m2 2h.3',
 education:'M2 9l10-5 10 5-10 5zM6 12v5q6 5 12 0v-5m4-3v7',
 fitness:'M2 9v6m3-9v12m0-6h14m0-6v12m3-9v6',
 finance:'M3 20V4m0 16h18M7 15l4-5 3 2 6-7m-5 0h5v5',
 fashion:'M8 3q4 6 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5z',
 sports:'M12 2a10 10 0 1 0 .1 0M4 6q9 4 14 14M6 20q4-11 14-14M3 14q10 0 11-11M10 21q0-10 11-11',
 auto:'M3 18V11l3-6h12l3 6v7H3M3 11h18M6 15h2m8 0h2M5 18v2m14-2v2',
 news:'M4 4h14v14q0 2 2 2H5q-2 0-2-2V4zm15 16q2 0 2-2V8h-3M7 8h7M7 12h7M7 16h4',
 music:'M9 17V5l11-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M9 9l11-2',
 business:'M3 7h18v13H3zM9 7V4h6v3M3 12q9 4 18 0m-9 2v2',
 lifestyle:'M2 12L12 3l10 9m-17-2v11h14V10M10 21v-7h4v7'
};
const symbol=k=>`<svg width="23" height="23" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]}"/></svg>`;
const names=Object.keys(topics),toggle=(a,x)=>a.includes(x)?a.filter(k=>x!==k):[...a,x];
const sources=c=>Object.entries(channels).filter(([,v])=>v[2]===c);
const thresholds=[[0,'New uploads · any score'],[30,'Breakout score ≥ 30%'],[50,'Breakout score ≥ 50%'],[70,'Breakout score ≥ 70%'],[90,'Breakout score ≥ 90%']];

export function createStudio({esc,card,chip,empty,link,selection,compact,thumb,pct,age,toast,render,delivery,videoCSV,getVideos}){
  let profile=cleanProfile(),background=false,draft,examples='',suggesting=false,working=false,filter='',limit=12,extras={},busyAI=false;
  try{
    profile=cleanProfile(JSON.parse(localStorage.getItem(profileKey)));
    background=localStorage.getItem(pushKey)==='on'&&canPush()&&Notification.permission==='granted'&&profile.cats.length>0;
  }catch{}
  const personal=()=>profile.cats.length>0;
  const matches=()=>creatorAlerts(getVideos(),profile);
  const enriched=()=>getVideos().map(v=>({...v,...extras[v.id]}));
  function save(){
    try{localStorage.setItem(profileKey,JSON.stringify(profile));localStorage.setItem(pushKey,background?'on':'off')}
    catch{toast('Storage unavailable. Interests will only last for this visit.')}
  }
  async function updatePush(action){
    if(working)return;
    working=true;
    try{
      const next=await changePush(action,profile,matches().map(v=>v.id));
      background=next;
      if(action==='check'&&!next)toast('Background alerts expired. Enable them again to resume.');
      if(next&&delivery.enabled())await delivery.toggle([]);
      if(action==='enable'||action==='stop')toast(next?'Background alerts on for new matches.':'Background alerts off.');
    }catch(e){
      background=false;
      toast(action==='enable'?e.message:'Check browser permissions and re-enable background alerts.');
    }finally{working=false;save();render()}
  }
  function settings(){
    draft??=cleanProfile(profile);
    const count=draft.cats.reduce((n,c)=>n+sources(c).length,0);
    const grid=names.map(c=>`<button type="button" class="niche" data-choose="${c}" aria-pressed="${draft.cats.includes(c)}">
      ${symbol(c)}<span><b>${topics[c][0]}</b><small>${sources(c).length} channels</small></span><i aria-hidden="true"></i></button>`).join('');
    const details=draft.cats.map(c=>`<div class="topic-row"><b>${topics[c][0]}</b><div class="studio-line">
      ${Object.keys(topics[c][1]).map(s=>`<button type="button" class="minor" aria-pressed="${draft.subs.includes(s)}" data-subtopic="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <p class="tiny">${sources(c).map(([,v])=>esc(v[1])).join(' · ')}</p></div>`).join('');
    return card('What do you create?',`Pick one or more interests from ${Object.keys(channels).length} YouTube channels. You can change them anytime.`,
      `<div class="niche-grid">${grid}</div>
      <div class="studio-line studio-action"><span class="tiny" role="status">${draft.cats.length} selected · ${count} channels</span>
      ${personal()?'<button class="link" data-studio="cancel">Cancel</button>':''}
      <button class="btn primary" data-studio="save" ${!draft.cats.length||working?'disabled':''}>${personal()?'Save interests':'Show my trends'}</button></div>
      <details class="studio-fold" ${examples?'open':''}><summary>Suggest interests from my video titles</summary>
      <p class="sub">Paste up to ten titles, one per line. Review suggestions before saving. Text stays on this device.</p>
      <textarea aria-label="Your video titles" id="creator-titles" rows="3" maxlength="1800" placeholder="Kolkata street food tour&#10;Goa trip on a budget">${esc(examples)}</textarea>
      <div class="studio-line"><button class="btn" data-studio="suggest">Quick match</button>
      <button class="btn" data-studio="semantic" ${suggesting?'disabled':''}>${suggesting?'Analyzing…':'Multilingual AI match'}</button></div>
      <p class="tiny">AI downloads a multilingual model on first use. Quick match works offline with common English, Hindi and Bengali phrases.</p></details>`)+
      (details?card('Fine-tune your interests','Optional. Leave a category’s topics unselected to follow the whole category.',details+
        `<div class="studio-line studio-action"><label for="setup-min">Alert threshold</label>${selection('setup-min',thresholds,draft.minimum,'Alert threshold')}<button class="btn primary" data-studio="save" ${working?'disabled':''}>Save &amp; view feed</button></div>`):'')+
      channelList()+(personal()?'<div class="studio-line"><button class="link" data-studio="clear">Clear interests and return to general watchlist</button></div>':'');
  }
  function channelList(){
    return `<details class="panel studio-fold"><summary>Browse all ${Object.keys(channels).length} channels</summary>${names.map(c=>
      `<div class="topic-row"><b>${topics[c][0]}</b><div class="studio-line">${sources(c).map(([k,[id,name]])=>
        `<a href="https://www.youtube.com/channel/${id}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>${profile.muted.includes(k)?`<button class="link" data-unmute="${k}">Unmute</button>`:''}`).join('')}</div></div>`).join('')}</details>`;
  }
  function deliveryPanel(){
    const active=delivery.enabled();
    return card('Creator alerts',profile.paused?'All personal alerts are paused.':'Live uploads from the last 72 hours. Each video appears once, even when several interests match.',
      `<div class="studio-line">${selection('creator-min',thresholds,profile.minimum,'Notification score threshold')}
      <button class="btn" data-studio="pause" ${working?'disabled':''}>${profile.paused?'Resume alerts':'Pause alerts'}</button>
      ${profile.paused?'':`<button class="btn" data-watch="notify" ${background||!delivery.supported()||working?'disabled':''}>${active?'Disable tab alerts':'Enable tab alerts'}</button>
      <button class="btn ${background?'':'primary'}" data-studio="push" ${working||!canPush()?'disabled':''}>${working?'Updating…':background?'Disable background alerts':'Enable background alerts'}</button>`}</div>
      <p class="tiny studio-note">${canPush()?'Background alerts check hourly when the tab is closed. Enabling them saves this device’s push subscription, filters and seen video IDs for up to 90 days. Tab alerts run only while open.':'Use in-app matches on this browser. Background alerts need a supported browser and permission.'}</p>`,
      link('alerts','Watchlist'));
  }
  function view(){
    if(!personal()||draft)return {html:settings(),rows:[]};
    const all=recommendations(enriched(),profile);
    const list=filter?all.filter(v=>v.category===filter):all;
    const highlights=profile.cats.map(c=>{
      const s=categoryForecast(all,c);
      return `<button class="topic-forecast" aria-pressed="${filter===c}" data-focus="${c}">
        <span>${symbol(c)} ${topics[c][0]}</span>
        <strong>${s.expected==null?'—':s.expected.toFixed(1)} <small>expected breakouts</small></strong>
        <small>${s.scored} scored of ${s.count} live · ${s.speed===null?'Collecting history':compact(s.speed)+' views/h on '+s.observed+' videos'}</small></button>`;
    }).join('');
    const groups=topicSummary(list).slice(0,5);
    const trending=groups.length?`<details class="studio-fold" open><summary>Topics to watch · last 72 hours</summary>
      ${groups.map(g=>`<button class="subtrend" data-video="${g.top.id}"><span><b>${esc(g.sub)}</b><small>${topics[g.category][0]} · ${g.count} upload${g.count===1?'':'s'} · ${g.channels} channel${g.channels===1?'':'s'}</small></span>
      <span class="clip">${esc(g.top.title)}</span><b>${g.top.pred?pct(g.top.pred.score)+' top score':'Recent'}</b></button>`).join('')}</details>`:'';
    const bar=`<div class="studio-line"><button class="btn" data-studio="edit">Edit interests</button>${link('alerts',matches().length+' alert match'+(matches().length===1?'':'es'))}</div>`;
    const cards=list.slice(0,limit).map(v=>{
      const [title,,idea]=topics[v.category],selected=profile.liked.includes(v.id);
      const badge=v.source==='live'?(v.pred?chip(pct(v.pred.score)+' breakout score','green'):chip('No score','gray')):chip('Saved sample','orange');
      const topic=v.title.split(/\s+[|•]\s+|#/)[0].trim().slice(0,67)||v.sub||title;
      return `<article class="pick">
      <button class="pick-top" data-video="${esc(v.id)}">${thumb(v)}
        <span class="pick-body"><span class="studio-line">${chip(title)}${badge}</span>
        <b>${esc(v.title)}</b><span class="tiny">${esc(v.channelName)} · ${compact(v.views)} views · ${age((Date.now()-v.published)/36e5)} old</span></span></button>
      <div class="pick-detail"><p class="tiny">${esc([v.sub||title,'Matched by '+v.reason,profile.boosts.includes(v.channel)?'Creator you liked':'',v.ai].filter(Boolean).join(' · '))}</p>
      <details><summary>Video idea</summary><p>${esc('Inspired by “'+topic+'” — '+idea)}</p></details>
      <div class="studio-line"><button class="link" data-like="${v.id}" aria-pressed="${selected}">${selected?'Liked · Undo':'More like this'}</button>
      <button class="link" data-hide="${v.id}">Hide</button><button class="link" data-mute="${v.channel}">Mute channel</button>
      <a class="link" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener noreferrer">Watch</a></div></div></article>`;
    }).join('');
    const ranked=card(filter?topics[filter][0]+' picks':'Your recommendations','Sorted by breakout score, freshness, recent views and your feedback. Click a thumbnail to inspect the forecast.',
      `<div class="studio-line">${filter?'<button class="btn" data-focus="">Show all interests</button>':''}
      ${all.length?`<button class="btn" data-studio="ai" ${busyAI?'disabled':''}>${busyAI?'Analyzing…':'Refine with AI'}</button><span class="tiny">Optional on-device text and thumbnail ranking. First use downloads model files.</span>`:''}</div>
      <div class="pick-grid">${cards||empty('No videos match these filters. Broaden your subtopics or review muted channels.')}</div>
      ${list.length>limit?'<button class="btn more-picks" data-studio="more">Show more</button>':''}`);
    const feedback=profile.liked.length+profile.hidden.length+profile.muted.length?
      `<div class="studio-line"><span class="tiny">${profile.liked.length} liked · ${profile.hidden.length} hidden · ${profile.muted.length} muted channels</span><button class="link" data-studio="reset">Reset feedback</button></div>`:'';
    return {html:card('Next 24 hours','Select a category to filter. Expected breakouts sum video scores for a 50% view gain. Views/h uses six-hour history.',
      `<div class="forecast-grid">${highlights}</div>${trending}`,bar)+deliveryPanel()+ranked+feedback+channelList(),rows:videoCSV(list)};
  }
  async function handle(button){
    const d=button.dataset,op=d.studio;
    if(!op&&!['choose','subtopic','focus','like','hide','mute','unmute'].some(k=>k in d))return;
    if(working)return toast('Updating alert settings. Please wait.');
    let sync=false,top=false;
    if(d.choose){draft.cats=toggle(draft.cats,d.choose);draft=cleanProfile(draft)}
    if(d.subtopic)draft.subs=toggle(draft.subs,d.subtopic);
    if('focus' in d){filter=filter===d.focus?'':d.focus;limit=12}
    if(op==='more')limit+=12;
    if(op==='edit'){draft=cleanProfile(profile);top=true}
    if(op==='cancel'){examples='';draft=null;top=true}
    if(op==='save'){
      profile=cleanProfile(draft);draft=null;filter='';limit=12;examples='';extras={};sync=true;top=true;
      toast('Interests saved. Your feed and alerts now use these filters.');
    }
    if(op==='clear'){
      if(background)await updatePush('stop');
      if(delivery.enabled())await delivery.toggle([]);
      profile=cleanProfile();draft=null;extras={};examples='';filter='';limit=12;
      save();location.hash='alerts';render();return;
    }
    if(op==='reset'){profile.liked=[];profile.boosts=[];profile.hidden=[];profile.muted=[];extras={};sync=true}
    if(op==='pause'){profile.paused=!profile.paused;sync=true}
    if(op==='push')return updatePush(background?'stop':'enable');
    if(d.hide){profile.hidden.push(d.hide);sync=true;toast('Video hidden. Reset feedback to restore it.')}
    if(d.mute||d.unmute){profile.muted=toggle(profile.muted,d.mute||d.unmute);sync=true;toast(d.mute?'Channel muted. Restore it under Browse all channels.':'Channel restored.')}
    if(d.like){
      profile.liked=toggle(profile.liked,d.like);
      profile.boosts=[...new Set(getVideos().filter(v=>profile.liked.includes(v.id)).map(v=>v.channel))];extras={};
    }
    if(op==='semantic'||op==='suggest'){
      const lines=examples.trim().split(/\n+/).filter(Boolean).slice(0,10);
      if(!lines.length)return toast('Paste a few titles first.');
      const chosen=draft;
      let suggested=lines.map(title=>classifyVideo({title}).category).filter(Boolean);
      if(op==='semantic'){
        suggesting=true;render();
        try{suggested=[...suggested,...await suggestTopics(lines)]}catch{toast('Model unavailable. Using quick matches.')}
        suggesting=false;
      }
      if(draft===chosen){
        draft.cats=[...new Set([...draft.cats,...suggested])];
        toast(suggested.length?'Review your suggested interests before saving.':'No clear match. Pick your categories above.');
      }
    }
    if(op==='ai'){
      const p=profile,list=recommendations(getVideos(),profile).filter(v=>!filter||v.category===filter).slice(0,24);
      if(!list.length)return toast('No matches to refine.');
      busyAI=true;render();
      try{
        const result=await refineFeed(list,getVideos().filter(v=>p.liked.includes(v.id)));
        if(profile===p){extras=result;toast('Updated ranking for '+list.length+' videos. Check the match details.')}
      }catch(e){toast(e.message)}
      busyAI=false;
    }
    if(sync||d.like){profile=cleanProfile(profile);save()}
    if(sync&&delivery.enabled())delivery.remember(matches());
    if(sync&&background)updatePush(profile.paused?'stop':'save');
    render();
    if(top)window.scrollTo(0,0);
    else if(!op||op==='more'){
      const name=['choose','subtopic','focus','like','studio'].find(k=>k in d);
      if(name)document.querySelector('[data-'+name+'="'+CSS.escape(d[name])+'"]')?.focus({preventScroll:true});
    }
  }
  document.addEventListener('click',e=>{const b=e.target.closest('button');if(b)handle(b)});
  document.addEventListener('input',e=>{if(e.target.id==='creator-titles')examples=e.target.value});
  document.addEventListener('change',e=>{
    if(e.target.id==='setup-min')draft.minimum=Number(e.target.value);
    if(e.target.id==='creator-min'){
      if(working){e.target.value=String(profile.minimum);return}
      profile.minimum=Number(e.target.value);save();if(delivery.enabled())delivery.remember(matches());render();
      if(background)updatePush('save');
    }
  });
  window.addEventListener('storage',event=>{
    if(![profileKey,pushKey].includes(event.key))return;
    try{
      profile=cleanProfile(JSON.parse(localStorage.getItem(profileKey)));
      background=localStorage.getItem(pushKey)==='on'&&canPush()&&Notification.permission==='granted'&&!!profile.cats.length;
      if(!profile.cats.includes(filter))filter='';
      if(!draft)render();
    }catch{}
  });
  return {view,personal,matches,deliveryPanel,background:()=>background,editing:()=>Boolean(draft),
    refresh:()=>{if(background)updatePush('check')},label:()=>profile.cats.map(c=>topics[c][0]).join(' · ')};
}
