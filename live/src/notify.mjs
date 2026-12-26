// Watch terms and delivery preferences never leave the device.
// A visitor may choose a mail client or Telegram to share one public match.
export function composeLinks(item) {
  const u=new URL(item.url);
  if (u.protocol!=='https:'||u.username||u.password) throw Error('Invalid source');
  const title=String(item.title).replace(/[\r\n]+/g,' ').trim().slice(0,160);
  const text='TrendLens · '+title+'\n'+item.source+' · '+item.metric;
  return {
    mail:'mailto:?subject='+encodeURIComponent('TrendLens watchlist')+'&body='+encodeURIComponent(text+'\n'+u.href),
    telegram:'https://t.me/share/url?url='+encodeURIComponent(u.href)+'&text='+encodeURIComponent(text),
  };
}

export function notifier(win) {
  const key='tl-delivery-v1';
  let enabled=false;
  let known=new Set();
  const supported=()=>Boolean(win.isSecureContext&&win.Notification);
  try {
    const prefs=JSON.parse(win.localStorage.getItem(key)||'{}');
    enabled=Boolean(prefs.enabled)&&supported()&&win.Notification.permission==='granted';
    if(Array.isArray(prefs.sent))known=new Set(prefs.sent.slice(-1000));
  }catch{}
  const save=()=>{
    known=new Set([...known].slice(-1000));
    try{win.localStorage.setItem(key,JSON.stringify({enabled,sent:[...known]}))}catch{}
  };
  return {
    enabled:()=>enabled,
    remember(items){for(const item of items)known.add(item.url);save()},
    label:()=>!supported()?'Browser alerts unavailable':enabled?'Turn off browser alerts':'Enable browser alerts',
    supported,
    async toggle(items) {
      if(enabled){enabled=false;save();return 'Browser alerts off'}
      if(!supported())return 'Use the in-app watchlist on this browser.';
      try{
        const permission=await win.Notification.requestPermission();
        if(permission!=='granted')return 'Permission not granted. In-app matches are still available.';
        enabled=true;
        for(const x of items)known.add(x.url);
        save();
        return 'Browser alerts on for new matches while this tab is running.';
      }catch{return 'Permission unavailable. In-app matches are still available.'}
    },
    deliver(items){
      if(!enabled||!supported()||win.Notification.permission!=='granted')return 0;
      try{
        const state=JSON.parse(win.localStorage.getItem(key)||'null');
        if(state&&!state.enabled){enabled=false;return 0}
        for(const url of state?.sent||[])known.add(url);
      }catch{}
      const fresh=items.filter(x=>x.status==='live'&&!known.has(x.url));
      if(!fresh.length)return 0;
      try{
        const message=new win.Notification('TrendLens · '+fresh.length+' new matches',{
          body:((fresh[0].category?fresh[0].metric+' · ':'')+fresh[0].title).slice(0,174),tag:'trendlens-watchlist'
        });
        message.onclick=()=>{win.focus();win.location.hash='alerts';message.close()};
        for(const x of fresh)known.add(x.url);
        save();
        return fresh.length;
      }catch{enabled=false;save();return 0}
    }
  };
}
