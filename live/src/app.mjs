import {createStudio} from '/creator.mjs';
import {classifyVideo,topics} from '/interests.mjs';
import {notifier,composeLinks} from '/notify.mjs';
import {signals,predictVideo,predictRaw,explainTrees,drift} from '/forecast.mjs';
import {forecastState} from '/ledger.mjs';
import {makeAlertList,asItems,flags,connections} from '/signals.mjs';
import {mountBrief} from '/brief.mjs';
import {mountMedia} from '/media.mjs';
import { channels, feeds, tagStats, parseFeed, csv } from '/core.mjs';
const $ = (s) => document.querySelector(s);
const icons = {
 discover:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z',
 book:'M4 3h13a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2Zm0 16a2 2 0 0 1 2-2h13M8 8h7m-7 4h4',
 archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
 notice:'M5 16h14l-2-3V9a5 5 0 0 0-10 0v4zM10 20h4',
 report:'M5 3h14v18H5zM8 7h8M8 11h8M8 15h5',
 camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 activity:'M2 13h5l3-9 4 16 3-7h5',
 nodes:'M4 6h4v4H4zM16 4h4v4h-4zM10 16h4v4h-4zM8 8l8-2M6 10l5 6M18 8l-5 8',
  overview: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  video: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  hash: 'M5 9h15M4 15h15M10 3 7 21M17 3l-3 18',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
  brain: 'M21 11a9 8 0 1 1-16 5l-2 5 6-2M8 10h.2M16 10h.2M8 13q4 5 8 0',
  graph:
    'M6 7l5 9m2-1 4-8M8 5h8M8 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M21 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M15 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  trend: 'M3 17l6-6 4 4 8-9M15 6h6v6',
  layers: 'M12 3 2 8l10 5 10-5L12 3M2 12l10 5 10-5M2 16l10 5 10-5',
  refresh: 'M4 10a8 8 0 0 1 14-4l2 3m0-6v6h-6M20 14A8 8 0 0 1 6 18l-2-3m0 6v-6h6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M19 5 5 19',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  star: 'M12 3l2.8 5.9 6.3.9-4.6 4.5 1.1 6.2-5.6-3-5.6 3 1.1-6.2-4.6-4.5 6.3-.9L12 3Z',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
};
const icon = (k) =>
  '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>';
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const compact = (n) =>
  Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const num = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 });
const pct = (n) => (n > 0.99 ? '>99%' : n < 0.01 ? '<1%' : Math.round(n * 100) + '%');
const date = (n) =>
  new Date(n).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const day = (n) =>
  new Date(n).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const age = (h) =>
  h < 1
    ? Math.max(0, Math.floor(60 * h)) + 'm'
    : h < 48
      ? Math.floor(h) + 'h'
      : Math.floor(h / 24) + 'd';
const chip = (s, color = '') => '<span class="chip ' + color + '">' + esc(s) + '</span>';
const external = (url, title) =>
  '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(title) + '</a>';
const titleBar = (title, sub, action = '') =>
  '<div class="panelhead"><div><h2>' +
  esc(title) +
  '</h2><p class="sub">' +
  esc(sub) +
  '</p></div>' +
  action +
  '</div>';
const card = (title, sub, body, action = '') =>
  '<article class="panel">' + titleBar(title, sub, action) + body + '</article>';
const link = (page, title) => '<a class="link" href="#' + page + '">' + title + '</a>';
const stat = (name, value, hint, ico, color) =>
  '<article class="metric"><div class="metricTitle"><span class="symbol" style="--hue:' +
  color +
  '">' +
  icon(ico) +
  '</span>' +
  esc(name) +
  '</div><div class="num">' +
  esc(value) +
  '</div><div class="tiny">' +
  esc(hint) +
  '</div></article>';
const table = (cols, rows) =>
  '<div class="wide"><table><thead><tr>' +
  cols.map((col) => '<th>' + esc(col) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((row) => '<tr>' + row.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('') +
  '</tbody></table></div>';
const empty = (m = 'No matching records.') => '<div class="empty">' + esc(m) + '</div>';
const selection = (id, options, value, label) =>
  '<select aria-label="' +
  esc(label) +
  '" id="' +
  id +
  '">' +
  options
    .map(
      ([k, v]) =>
        '<option value="' +
        esc(k) +
        '" ' +
        (k === value ? 'selected' : '') +
        '>' +
        esc(v) +
        '</option>',
    )
    .join('') +
  '</select>';
const seg = (id, options, value) =>
  '<div class="seg">' +
  options
    .map(
      ([k, v]) =>
        '<button aria-pressed="' +
        (k === value) +
        '" data-set="' +
        id +
        '" data-val="' +
        k +
        '" class="' +
        (k === value ? 'on' : '') +
        '">' +
        esc(v) +
        '</button>',
    )
    .join('') +
  '</div>';
const filter = (text) =>
  '<input type="search" id="search" aria-label="' +
  esc(text) +
  '" placeholder="' +
  esc(text) +
  '" value="' +
  esc(query) +
  '">';
const pages = {
  creator:['Discover','discover','Discover','Personalize your YouTube trends and alerts.'],
  overview: [
    'Overview',
    'overview',
    'Live overview',
    'Track social activity and spot videos gaining momentum.',
  ],
  videos: [
    'YouTube',
    'video',
    'YouTube watchlist',
    'Recent public uploads from selected channels. Select a video to explain its score.',
  ],
  tags: [
    'Hashtags',
    'hash',
    'Trending hashtags',
    'Seven days of activity for currently trending tags on mastodon.social.',
  ],
  social: [
    'Social feeds',
    'globe',
    'Social feeds',
    'Explore Bluesky conversations and stories on Hacker News.',
  ],
  links:['Live graph','nodes','Cross-platform trends','Explore overlapping topics across four public networks.'],
  alerts:['Watchlist','notice','My watchlist','Follow topics, channels and breakout scores on this device.'],
  sentiment: [
    'Sentiment',
    'brain',
    'Sentiment lab',
    'Analyze English, Hindi and Hinglish in your browser.',
  ],
  media:['Media lab','camera','Visual trends','Compare YouTube thumbnails or analyze a photo or video on this device.'],
  brief:['AI brief','report','Daily briefing','Explore a cited digest of the latest available headlines.'],
  history:['Predictions','archive','Prediction history','Follow saved forecasts through their 24-hour checks.'],
  quality:['Model monitor','activity','Model monitor','Review prediction quality, feature shifts and unusual activity.'],
  experiments:['Experiments','layers','Model experiments','Compare the December models, replay a prediction or check live results.'],
  research: [
    'Graph model',
    'graph',
    'Temporal graph model',
    'Historical Reddit benchmark · Six-hour forecast horizon · 48 communities.',
  ],
  sources: [
    'Sources & methods',
    'book',
    'Sources & methods',
    'Inspect data availability, prediction targets and model limitations.',
  ],
};
const read = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(16000) });
  if (!r.ok) throw Error('Unavailable');
  return r.json();
};
const BLUE = '#465de2',
  TEAL = '#0b9c86',
  ORANGE = '#dc7625';
let data = {},
  model,
  graph,
  backup,
  query = '',
  current = 'overview',
  rows = [],
  videos = [],
  tags = [],
  social = [],
  busy = false,
  noticeTimer;
let state = {filter:'All',edge:0,language:'auto',
  sort: 'score',
  channel: 'all',category:'all',
  tagOrder: 'uses',
  social: 'bluesky',
  history: 'test',
  topic: '0',
  chart: 'all',
};
const ui = $('#page');
function toast(s) {
  clearTimeout(noticeTimer);
  $('#toast').textContent = s;
  $('#toast').classList.add('show');
  noticeTimer = setTimeout(() => $('#toast').classList.remove('show'), 3500);
}
function route() {
  const id = location.hash.slice(1);if(id!=='links')semantic=null;
  current = Object.hasOwn(pages, id) ? id : 'creator';
  query = '';
  $('#side').classList.remove('open');
  $('#menu').setAttribute('aria-expanded', 'false');
  document.body.dataset.page = current;
  $('#nav').innerHTML = Object.entries(pages)
    .map(
      ([k, [label, ic]]) =>
        ({creator:'<div class="grouplabel">Workspace</div>',sentiment:'<div class="grouplabel">Creator tools</div>',
          history:'<div class="grouplabel">Research</div>'}[k] || '') +
        '<a href="#' +
        k +
        '" ' +
        (k === current ? 'aria-current="page"' : '') +
        '>' +
        icon(ic) +
        label +
        '</a>',
    )
    .join('');
  const [name, , title, sub] = pages[current];
  $('#current').textContent = name;
  $('#title').textContent = title;
  $('#subtitle').textContent = sub;
  document.title = title + ' · TrendLens';
  if ($('#dialog').open) $('#dialog').close();
  window.scrollTo(0, 0);
  if (model) render();
}
function rollup() {
  // Each score uses its own captured age. A cached feed cannot age into a new inference.
  const speeds=new Map((ledger.momentum||[]).map(m=>[m.id,m.perHour]));
  videos = Object.keys(channels)
    .flatMap((key) =>
      (data[key]?.rows || []).map((row) => {
        const hours = (data[key].at - row.published) / 3600000;
        return {
          ...row,...classifyVideo(row),speed:speeds.get(row.id),
          hours,
          channelName:channels[key][1],pred:predictVideo(boost,{...row,channelName:channels[key][1]},data[key].at,ledger.calibration?.offset||0),
          at: data[key].at,
          source: data[key].source,
        };
      }),
    )
    .sort((a, b) => (b.pred?.score ?? -1) - (a.pred?.score ?? -1) || b.views - a.views);
  tags = (data.mastodon?.rows || []).map(tagStats).sort((a, b) => b.uses - a.uses);
  social = (data[state.social]?.rows || [])
    .slice()
    .sort((a, b) => (b.posts ?? b.points) - (a.posts ?? a.points));
}
function freshness() {
  const names = Object.keys(feeds),
    ok = names.filter((k) => data[k]?.source === 'live');
  const partial = ok.length !== names.length;
  $('#status').className = 'status ' + (partial ? 'orange' : 'green');
  $('#status').innerHTML =
    '<i class="dot"></i>' + (busy&&!ok.length?'Syncing':ok.length ? (partial ? 'Partial' : 'Live') : 'Saved data');
  $('#health').innerHTML =
    '<i class="dot" style="color:' +
    (partial ? '#d7921e' : '#1baa7c') +
    '"></i>' +
    ok.length +
    ' of ' +
    names.length +
    ' feeds online';
  $('#stamp').textContent =
    (ok.length ? 'Last sync · ' : 'Snapshot · ') +
    date(Math.max(...Object.values(data).map((d) => d.at)));
  const warn = $('#notice');
  if (current === 'research') {
    $('#status').textContent = 'Historical';
    $('#status').className = 'status';
    $('#stamp').textContent = 'JODIE · 31 days';
    warn.textContent = '';
    return;
  }
  const unavailable = names.filter((k) => !ok.includes(k));
  warn.innerHTML = partial
    ? busy
      ? (current==='creator'?'':'Checking public feeds. Showing saved records during refresh.')
      : unavailable.length +
        ' ' +
        (unavailable.length === 1 ? 'feed is' : 'feeds are') +
        ' showing saved data. ' +
        link('sources', 'Check capture dates')
    : '';
}
const saved = (packet) =>
  packet && packet.source !== 'live' ? chip('Saved · ' + date(packet.at), 'orange') : '';
async function getFeed(k) {
  try {
    const d = await read('/api/' + k);
    if (d.rows?.length && Date.now() - d.at < 600000) return d;
    throw Error('Stale');
  } catch {
    if (!channels[k]) {
      try {
        const r = await fetch(feeds[k], { signal: AbortSignal.timeout(7000) });
        if (!r.ok) throw Error('Source down');
        const at = Date.now(),
          rows = parseFeed(k, await r.text(), at);
        if (rows.length) return { key: k, at, rows, source: 'live' };
      } catch {
        /* The previous capture stays visibly marked. */
      }
    }
    const prev = data[k] || backup[k];
    return { ...prev, source: prev.source === 'snapshot' ? 'snapshot' : 'cached' };
  }
}
function updateButton() {
  $('#refresh').disabled = busy;
  $('#refresh').innerHTML = icon('refresh') + '<span>' + (busy ? 'Syncing' : 'Refresh') + '</span>';
  $('#refresh svg').classList.toggle('spin', busy);
}
async function sync(manual = false) {
  if (busy || !backup) return;
  busy = true;
  updateButton();
  freshness();
  try {
    const stream=await read('/api/stream').catch(()=>null);
    ledger=stream?.ledger||{available:false};
    const results = await Promise.all(Object.keys(feeds).map(k=>{
      const packet=stream?.packets?.find(r=>r.key===k&&r.rows?.length&&Date.now()-r.at<600000);
      return packet||getFeed(k)
    }));
    data = Object.fromEntries(results.map((d) => [d.key, d]));
    rollup();
    try {
      localStorage.setItem('tl-feeds-v1', JSON.stringify(data));
    } catch {}
    if (!(current==='creator'&&studio.editing())&&!['research','sentiment','media','brief'].includes(current)&&!(current==='alerts'&&$('#watchword')?.value)&&!(current==='links'&&(semantic||$('#embed')?.disabled))) {
      const input = document.activeElement?.id === 'search' ? $('#search') : null;
      const caret = input?.selectionStart;
      render();
      if (input) {
        $('#search').focus({ preventScroll: true });
        $('#search').setSelectionRange(caret, caret);
      }
    } else freshness();
    highlightAlerts(!manual);
    if (manual)
      toast(
        results.filter((r) => r.source === 'live').length +
          ' feeds available · Upstream cache up to 5 min',
      );
  } finally {
    busy = false;
    updateButton();
    freshness();
  }
}
function spark(values, color = BLUE) {
  const low = Math.min(...values),
    r = Math.max(...values) - low || 1;
  const points = values.map((v, i) => [
    3 + (i * 98) / (values.length - 1),
    27 - ((v - low) * 23) / r,
  ]);
  return (
    '<svg viewBox="0 0 104 32" class="spark" role="img" aria-label="Daily counts ' +
    values.join(', ') +
    '"><polyline points="' +
    points.join(' ') +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="101" cy="' +
    points.at(-1)[1] +
    '" r="3" fill="' +
    color +
    '"/></svg>'
  );
}
let chartConfig;
function chart(labels, sets, description) {
  chartConfig = { labels, sets, description };
  return (
    '<div class="legend">' +
    sets
      .map(
        (s) => '<span><i class="key" style="--hue:' + s.color + '"></i>' + esc(s.name) + '</span>',
      )
      .join('') +
    '</div><div class="plot" id="chart"></div><p class="tiny">' +
    esc(description) +
    '</p>'
  );
}
function draw() {
  const el = $('#chart');
  if (!el || !chartConfig) return;
  const { labels, sets } = chartConfig,
    w = el.clientWidth,
    h = el.clientHeight;
  const l = 42,
    u = 15,
    b = h - 26,
    r = w - 17,
    n = labels.length;
  if (!n || w < 125) return;
  const peak = Math.max(4, ...sets.flatMap((s) => s.values));
  const step0 = Math.pow(10, Math.floor(Math.log10(peak / 4)));
  const step = (Math.ceil((peak / 4 / step0) * 2) * step0) / 2;
  const X = (i) => l + (i * (r - l)) / Math.max(1, n - 1),
    Y = (v) => b - (v * (b - u)) / (step * 4);
  let art =
    '<svg role="img" aria-label="' +
    esc(sets.map((s) => s.name + ' ' + s.values.join(', ')).join(' / ')) +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '">';
  for (let i = 0; i <= 4; i++)
    art +=
      '<path stroke="#e6eaf2" stroke-dasharray="4 4" d="M' +
      l +
      ' ' +
      Y(step * i) +
      'H' +
      r +
      '"/><text x="' +
      (l - 9) +
      '" y="' +
      (Y(step * i) + 4) +
      '" fill="#65748e" font-size="12" text-anchor="end">' +
      compact(step * i) +
      '</text>';
  labels.forEach((v, i) => {
    if (i % Math.ceil(n / (n === 18 ? (w < 410 ? 3 : 5) : w < 440 ? 4 : 7)) === 0)
      art +=
        '<text x="' +
        X(i) +
        '" y="' +
        (h - 4) +
        '" text-anchor="middle" font-size="12" fill="#65748e">' +
        esc(v) +
        '</text>';
  });
  sets.forEach(({ values, color }, index) => {
    let line = 'M' + X(0) + ' ' + Y(values[0]);
    values.slice(1).forEach((v, i) => {
      const mid = (X(i) + X(i + 1)) / 2;
      line +=
        ' C' + mid + ' ' + Y(values[i]) + ',' + mid + ' ' + Y(v) + ',' + X(i + 1) + ' ' + Y(v);
    });
    art +=
      '<defs><linearGradient id="fade' +
      index +
      '" x1="0" x2="0" y1="0" y2="1"><stop stop-color="' +
      color +
      '" stop-opacity=".17"/><stop offset="1" stop-color="' +
      color +
      '" stop-opacity=".01"/></linearGradient></defs><path d="' +
      line +
      ' L' +
      r +
      ' ' +
      b +
      ' H' +
      l +
      'Z" fill="url(#fade' +
      index +
      ')"/><path d="' +
      line +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="2.7"/>';
    if (n <= 10)
      values.forEach(
        (v, i) =>
          (art +=
            '<circle cx="' +
            X(i) +
            '" cy="' +
            Y(v) +
            '" r="4" fill="' +
            color +
            '" stroke="white" stroke-width="1.5"/>'),
      );
  });
  el.innerHTML = art + '</svg><div class="tip" hidden></div>';
  el.onpointermove = (e) => {
    const pos = e.clientX - el.getBoundingClientRect().left,
      i = Math.max(0, Math.min(n - 1, Math.round(((pos - l) / (r - l)) * (n - 1))));
    const t = el.querySelector('.tip');
    t.hidden = false;
    t.innerHTML =
      esc(labels[i]) +
      '<br>' +
      sets.map((s) => esc(s.name) + ' · ' + num(s.values[i])).join('<br>');
    t.style.left = Math.min(w - t.offsetWidth, Math.max(0, X(i) - 65)) + 'px';
  };
  el.onpointerleave = () => (el.querySelector('.tip').hidden = true);
}
const thumb = (v) =>
  '<div class="thumb">' +
  icon('video') +
  '<img loading="lazy" alt="" referrerpolicy="no-referrer" src="https://i.ytimg.com/vi/' +
  esc(v.id) +
  '/mqdefault.jpg"></div>';
const vRow = (v, full = false) =>
  '<button class="watchrow" data-video="' +
  esc(v.id) +
  '">' +
  thumb(v) +
  '<div><span class="clip">' +
  esc(v.title) +
  '</span><span class="meta">' +
  esc(channels[v.channel][1]) + ' · '+esc(topics[v.category]?.[0]||'Other')+
  ' · ' +
  compact(v.views) +
  ' views' +
  (full ? ' · ' + age(v.hours) + ' old' : '') +
  '</span>' +
  saved(v) +
  '</div><div class="score">' +
  (v.pred ? esc(pct(v.pred.score)) : '—') +
  '<small>score</small></div></button>';
const videoCSV = (items) =>
  items.map((v) => ({
    title: v.title,
    channel: channels[v.channel][1],
    category:topics[v.category]?.[0],subtopic:v.sub,
    published: new Date(v.published).toISOString(),
    views: v.views,
    score: v.pred?.score ?? '',
    capture: new Date(v.at).toISOString(),
    source: v.source,
    url: 'https://www.youtube.com/watch?v=' + v.id,
  }));
const tagCSV = (items) =>
  items.map((t) => ({
    tag: t.name,
    mentions: t.uses,
    accounts: t.accounts,
    prior: t.history.at(-2).uses,
    change_pct: t.change?.toFixed(1) ?? '',
    status: t.state,
    capture: new Date(data.mastodon.at).toISOString(),
    source: data.mastodon.source,
  }));
function tagTable(items) {
  return table(
    ['Hashtag', 'Latest uses', 'Accounts', '7-day activity', 'vs yesterday', 'Status'],
    items.map((t) => [
      '<button class="textbtn" data-tag="' + esc(t.name) + '">#' + esc(t.name) + '</button>',
      num(t.uses),
      num(t.accounts),
      spark(
        t.history.map((h) => h.uses),
        t.state === 'Falling' ? ORANGE : BLUE,
      ),
      t.change === null ? 'No baseline' : (t.change > 0 ? '+' : '') + num(t.change) + '%',
      chip(t.state, t.state === 'Falling' ? 'orange' : t.state === 'Rising' ? 'green' : ''),
    ]),
  );
}
function overview() {
  const eligible = videos.filter((v) => v.pred),
    top = eligible
      .filter((v, i, a) => a.findIndex((o) => o.channel === v.channel) === i)
      .slice(0, 4),
    today = tags.reduce((s, t) => s + t.uses, 0);
  const selected = tags.filter((t) => state.chart === 'all' || t.name === state.chart);
  if (!selected.length) {
    state.chart = 'all';
    selected.push(...tags);
  }
  const dates = [...new Set(selected.flatMap((t) => t.history.map((h) => h.day)))]
    .sort((a, b) => a - b)
    .slice(-7);
  const series = (key) =>
    dates.map((d) =>
      selected.reduce((s, t) => s + (t.history.find((h) => h.day === d)?.[key] || 0), 0),
    );
  const views = videos.reduce((s, v) => s + v.views, 0),
    items = eligible.filter((v) => v.pred.score >= 0.5);
  const bs = data.bluesky.rows.reduce((s, t) => s + t.posts, 0);
  rows = Object.values(data).flatMap((f) =>
    f.rows.map((t) => ({
      source: f.key,
      record: t.name || t.title,
      unit: t.history
        ? 'tag uses'
        : t.views != null
          ? 'views'
          : t.posts != null
            ? 'posts'
            : 'points',
      value: t.history?.at(-1)?.uses ?? t.views ?? t.posts ?? t.points,
      recorded: new Date(f.at).toISOString(),
      status: f.source,
    })),
  );
  return (
    '<div class="insight"><div><b>Next-day forecasts</b><p>'+num(eligible.length)+' videos eligible · '+num(items.length)+' above the 50% threshold</p></div>'+link('history',ledger.available?num(ledger.summary.total)+' forecasts saved':'Prediction history')+link('quality','Model monitor')+link('experiments','December results')+'<a class="link" href="/viva">Viva slides</a>'+'</div>'+
    '<div class="stats">' +
    stat('YouTube views', compact(views), videos.length + ' recent uploads', 'video', '#d94358') +
    stat(
      'Hashtag uses',
      num(today),
      tags.length + ' tags · ' + day(tags[0].day) + ' UTC',
      'hash',
      BLUE,
    ) +
    stat(
      'Breakout signals',
      items.length,
      'Score ≥ 50% · ' + eligible.length + ' eligible',
      'trend',
      TEAL,
    ) +
    stat(
      'Bluesky posts',
      compact(bs),
      data.bluesky.rows.length + ' trending topics',
      'globe',
      '#197cce',
    ) +
    '</div>' +
    '<div class="pair">' +
    card(
      'Hashtag activity',
      'Mastodon · selected tags over 7 days',
      chart(
        dates.map(day),
        [
          { name: 'Tag uses', values: series('uses'), color: BLUE },
          { name: 'Account counts', values: series('accounts'), color: TEAL },
        ],
        'Today is partial (UTC). An account may appear under multiple tags.',
      ) + saved(data.mastodon),
      selection(
        'chartFilter',
        [['all', 'All tags'], ...tags.map((t) => [t.name, '#' + t.name])],
        state.chart,
        'Chart hashtag',
      ),
    ) +
    card(
      'Breakout watch',
      'Top video per channel · 50% growth in 24h',
      '<div>' +
        (top.length ? top.map((v) => vRow(v)).join('') : empty('No eligible recent videos.')) +
        '</div>',
      link('videos', 'View all'),
    ) +
    '</div>' +
    card(
      'Trending hashtags',
      'Mastodon · compare partial-day counts with yesterday',
      tagTable(tags.slice(0, 5)) + saved(data.mastodon),
      link('tags', 'All hashtags'),
    ) +
    '<div class="pair equal">' +
    ['bluesky', 'hn']
      .map((k) =>
        card(
          k === 'hn' ? 'Hacker News' : 'Bluesky',
          'Current public topics',
          socialRows(data[k].rows.slice(0, 3), k) + saved(data[k]),
          '<button class="link" data-social="' + k + '">Explore</button>',
        ),
      )
      .join('') +
    '</div>'
  );
}
function videoPage() {
  const options = [['all', 'All channels'], ...Object.entries(channels).map(([k, v]) => [k, v[1]])];
  const list = videos.filter(
    (v) =>
      (state.category==='all'||v.category===state.category) &&
      (v.channel === state.channel || state.channel === 'all') &&
      matches(v.title + ' ' + channels[v.channel][1]),
  );
  if (state.sort === 'views') list.sort((a, b) => b.views - a.views);
  if (state.sort === 'recent') list.sort((a, b) => b.published - a.published);
  rows = videoCSV(list);
  return (
    '<div class="options">' +
    filter('Search videos') +
    selection('categoryFilter',[['all','All interests'],...Object.entries(topics).map(([k,v])=>[k,v[0]])],state.category,'Filter by category') +
    selection('channelFilter', options, state.channel, 'Filter channel') +
    seg(
      'sort',
      [
        ['score', 'Breakout'],
        ['views', 'Views'],
        ['recent', 'Newest'],
      ],
      state.sort,
    ) +
    '</div>' +
    '<div class="note">Each score estimates the chance of gaining 50% more views in one day, based on historical trending videos. A dash means the inputs fall outside the model’s supported range. ' +
    link('sources', 'See limitations') +
    '</div>' +
    card(
      num(list.length) + ' videos',
      'Total views at capture · channel feeds may update with a delay',
      list.map((v) => vRow(v, true)).join('') || empty(),
    )
  );
}
function tagPage() {
  const list = tags.filter((t) => matches('#' + t.name));
  if (state.tagOrder === 'accounts') list.sort((a, b) => b.accounts - a.accounts);
  rows = tagCSV(list);
  return (
    '<div class="options">' +
    filter('Search hashtags') +
    seg(
      'tagOrder',
      [
        ['uses', 'Most used'],
        ['accounts', 'Most accounts'],
      ],
      state.tagOrder,
    ) +
    '</div>' +
    card(
      'Tag rankings',
      'Select a hashtag to inspect the history or open its source.',
      (list.length ? tagTable(list) : empty()) + saved(data.mastodon),
    ) +
    '<div class="note">The current UTC day is incomplete. A daily change greater than +20% is marked rising and below −20% falling. New activity means no recorded uses yesterday.</div>'
  );
}
const matches = (s) => s.toLowerCase().includes(query.trim().toLowerCase());
function socialRows(items, k) {
  return items
    .map(
      (t) =>
        '<div class="listrow"><div>' +
        external(
          k === 'hn'
            ? 'https://news.ycombinator.com/item?id=' + t.id
            : 'https://bsky.app/search?q=' + encodeURIComponent(t.title),
          t.title,
        ) +
        '<p class="sub">' +
        (k === 'hn'
          ? num(t.points) + ' points · ' + num(t.comments) + ' comments'
          : num(t.posts) + ' posts · ' + esc(t.category || 'General')) +
        '</p></div><button class="link" data-tone="' +
        esc(t.title) +
        '">Analyze</button></div>',
    )
    .join('');
}
function socialPage() {
  const k = state.social,
    items = social.filter((t) => matches(t.title));
  rows = items.map((t) => ({
    ...t,
    capture: new Date(data[k].at).toISOString(),
    source: data[k].source,
  }));
  return (
    '<div class="options">' +
    filter('Search topics') +
    seg(
      'social',
      [
        ['bluesky', 'Bluesky'],
        ['hn', 'Hacker News'],
      ],
      k,
    ) +
    '</div>' +
    card(
      k === 'hn' ? 'Front-page stories' : 'Trending conversations',
      'Open a title to view the source, or analyze its wording with BERT.',
      (socialRows(items, k) || empty()) + saved(data[k]),
    )
  );
}
let draft = '',
  analyses = [],
  inference,
  runId = 0,
  running = false,
  problem = '';
function sentimentPage() {
  rows = analyses.map(({ text,engine,confidence, positive, label }) => ({ text,engine,confidence, positive, label }));
  return (
    '<div class="pair equal"><section class="panel stack">' +
    titleBar('Analyze text','Paste a short headline, comment or review.')+selection('language',[['auto','Auto-detect'],['english','English · BERT'],['indic','Hindi / Hinglish']],state.language,'Sentiment model')+
    '<textarea id="sentText" maxlength="600" aria-label="Text to analyze" placeholder="Try “Yeh phone bahut accha hai”">' +
    esc(draft) +
    '</textarea><div class="options"><button class="btn primary" data-infer="custom" ' +
    (running ? 'disabled' : '') +
    '>Analyze text</button><button class="btn" data-infer="headlines" ' +
    (running ? 'disabled' : '') +
    '>Analyze 10 headlines</button></div>' +
    '<p class="sub">Text stays on this device. English uses BERT-tiny (17.6 MB, binary, up to 128 tokens). Hindi and Hinglish use a 3-class classifier with a short-text dictionary. Auto-detection and sarcasm can be unreliable.</p></section>' +
    card(
      'Sentiment results',
      'Scores reflect wording, not audience opinion.',
      (problem ? '<div class="notice">' + esc(problem) + '</div>' : '') +
        (running ? '<p class="sub">Loading verified model and analyzing…</p>' : '') +
        (analyses.length
          ? analyses
              .map(
                (a) =>
                  '<div class="effect"><div class="spread">' +
                  chip(a.label, a.label === 'Positive' ? 'green' : a.label==='Neutral'?'':'orange') +
                  '<b>' +
                  esc(pct(a.confidence)) +
                  '</b></div><div class="meter"><i style="width:' +
                  Math.round(100 * a.confidence) +
                  '%;background:' +
                  (a.label === 'Positive' ? TEAL : ORANGE) +
                  '"></i></div><p class="sub">' +
                  esc(a.engine)+' · '+esc(a.text) +
                  '</p></div>',
              )
              .join('')
          : running
            ? ''
            : empty('Run an analysis to see its result.')),
    ) +
    '</div>' +
    card(
      'Try a headline',
      'From Hacker News and selected YouTube channels',
      socialRows(data.hn.rows.slice(0, 3), 'hn') +
        videos
          .filter((v) => /^[\x00-\x7F]+$/.test(v.title))
          .slice(0, 3)
          .map(
            (v) =>
              '<div class="listrow"><div>' +
              esc(v.title) +
              '</div><button class="link" data-tone="' +
              esc(v.title) +
              '">Analyze</button></div>',
          )
          .join(''),
    )
  );
}
async function analyze(texts) {
  if (!texts.length || !texts[0].trim()) {
    toast('Enter a title or post first.');
    return;
  }
  runId++;
  problem = '';
  analyses = [];
  running = true;
  if (current === 'sentiment') render();
  function fail(s) {
    running = false;
    problem = s;
    inference?.terminate();
    inference = null;
    if (current === 'sentiment') render();
  }
  try {
    inference ??= new Worker('/infer.mjs', { type: 'module' });
    inference.onerror = () => fail('Could not start BERT. Please retry.');
    inference.onmessage = ({ data: d }) => {
      if (d.id !== runId) return;
      if (d.error) {
        fail(d.error);
        return;
      }
      analyses.push({ ...d.result, text: texts[d.i] });
      if (d.i === texts.length - 1) running = false;
      if (current === 'sentiment') render();
    };
    inference.postMessage({ id: runId, texts, mode:state.language });
  } catch {
    fail('This browser could not load the sentiment worker.');
  }
}
function bars(effects, labels, unit = '') {
  const scale = Math.max(0.00001, ...effects.map((v) => Math.abs(v)));
  return effects
    .map((e, i) => {
      const width = (47 * Math.abs(e)) / scale;
      return (
        '<div class="effect"><div class="spread"><span>' +
        esc(labels[i]) +
        '</span><strong>' +
        (e > 0 ? '+' : '') +
        e.toFixed(2) +
        unit +
        '</strong></div><div class="meter"><i style="width:' +
        width +
        '%;left:' +
        (e >= 0 ? 50 : 50 - width) +
        '%;background:' +
        (e >= 0 ? TEAL : ORANGE) +
        '"></i></div></div>'
      );
    })
    .join('');
}
function network(g, j, peers) {
  const short = (i) => esc(g.topics[i].topic.split('-').at(-1));
  const max = peers[0][1];
  let edges = '',
    nodes = '';
  for (const [k, v] of peers) {
    const angle = (2 * Math.PI * peers.findIndex(([i]) => i === k)) / peers.length - Math.PI / 2;
    const x = 50 + 37 * Math.cos(angle),
      y = 50 + 35 * Math.sin(angle);
    edges +=
      '<line x1="50" y1="50" x2="' +
      x +
      '" y2="' +
      y +
      '" stroke-width="' +
      (0.4 + 1.1 * Math.sqrt(v / max)) +
      '" stroke="#adb9ff"/>';
    nodes +=
      '<button class="neighbor" data-set="topic" data-val="' +
      k +
      '" aria-label="Community ' +
      short(k) +
      ', ' +
      num(v) +
      ' shared-author links" style="left:' +
      x +
      '%;top:' +
      y +
      '%">' +
      short(k) +
      '</button>';
  }
  return (
    '<div class="network"><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">' +
    edges +
    '</svg>' +
    nodes +
    '<span class="neighbor center">' +
    short(j) +
    '</span></div>'
  );
}
function researchPage() {
  const g = graph,
    j = Number(state.topic),
    t = g.topics[j],
    e = g.events[j];
  const metrics = Object.entries(g.scores.test).map(([name, s]) => ({
    model: name,
    macroF1: s.macro_f1,
    mae: s.mae,
    rmse: s.rmse,
    spearman: s.spearman,
  }));
  rows = metrics;
  const rel = Object.keys(g.ablation),
    index = g.topics
      .map((r, i) => [String(i), r.topic.replace('community-', 'Community ')])
      .sort((a, b) => a[1].localeCompare(b[1]));
  const predicted = g.backtest[j],
    test = state.history === 'test';
  const observed = g.engagement[j].slice(-predicted.length);
  const mae =
    predicted.reduce((total, y, i) => total + Math.abs(y - observed[i]), 0) / predicted.length;
  const peers = g.audience[j]
    .map((v, i) => [i, v])
    .filter((p) => p[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  return (
    '<div class="options">' +
    selection('topicFilter', index, state.topic, 'Community') +
    '<span class="sub">Historical sample · D32 00h to D32 06h</span></div>' +
    '<div class="stats">' +
    stat('Trend', t.trend, 'Predicted direction', 'trend', BLUE) +
    stat('Emerging score', pct(t.emerging), 'Uncalibrated class score', 'graph', TEAL) +
    stat('Last count', num(e.observed), 'Observed comments', 'brain', BLUE) +
    stat('Next 6 hours', num(e.prediction), 'Estimated comments', 'layers', ORANGE) +
    '</div>' +
    '<div class="pair equal">' +
    card(
      test ? 'Forecast replay' : 'Comment history',
      test ? '18 test windows · 6 hours each' : 'Seven days of six-hour intervals',
      test
        ? chart(
            g.times.slice(-predicted.length),
            [
              { name: 'Observed', values: observed, color: BLUE },
              { name: 'Estimated', values: predicted, color: TEAL },
            ],
            'Mean absolute error for this community · ' +
              num(mae) +
              ' comments. Each estimate uses earlier windows only.',
          )
        : chart(
            g.times.map((s) => s.replace(' 00h', '')),
            [{ name: 'Comments', values: g.engagement[j], color: BLUE }],
            'Days are relative to the first observation. The forecast is excluded.',
          ),
      seg(
        'history',
        [
          ['test', 'Test'],
          ['history', 'History'],
        ],
        state.history,
      ),
    ) +
    card(
      'What did graph links change?',
      'Change in forecast comments with each relation enabled',
      bars(
        rel.map((k) => g.ablation[k].forecastDelta[j]),
        rel,
      ) +
        '<p class="sub">We reran the same checkpoint without each message type. Positive values mean the full model predicted more. These effects need not add up and do not prove causation.</p>',
    ) +
    '</div>' +
    (peers.length
      ? '<div class="pair equal">' +
        card(
          'Community network',
          'Select a neighbor to see its forecast. Thicker links indicate more shared authors.',
          network(g, j, peers),
        ) +
        card(
          'Shared audience',
          'Strongest links over the final eight windows. An author can count once per window.',
          table(
            ['Related community', 'Shared-author links'],
            peers.map(([k, v]) => [
              '<button class="textbtn" data-set="topic" data-val="' +
                k +
                '">' +
                esc(g.topics[k].topic.replace('community-', 'Community ')) +
                '</button>',
              num(v),
            ]),
          ),
        ) +
        '</div>'
      : empty('No shared authors in the final eight windows.')) +
    card(
      'Reddit test results',
      'Seed 42 · 18 test windows · 864 decisions per task',
      table(
        ['Model', 'Macro F1', 'MAE', 'RMSE', 'Spearman'],
        metrics.map((r) => [
          r.model,
          r.macroF1.toFixed(3),
          r.mae.toFixed(2),
          r.rmse.toFixed(2),
          r.spearman.toFixed(3),
        ]),
      ) +
        '<br><p class="sub">The TGNN estimates comments per community. Across five runs GRU had better mean F1 and MAE. The Reddit scores are separate from live YouTube estimates.</p><br>' +
        external(
          'https://github.com/Raghavendra2006-Yadav/Final-Year-project-/blob/main/docs/METHODS.md',
          'Read the research method',
        ),
    )
  );
}
function supportTable(v) {
  const values = v ? [v.hours, v.views, v.views / v.hours] : null;
  return table(
    ['Input', '1st percentile', '99th percentile', ...(v ? ['Observed'] : [])],
    ['Age (hours)', 'Views', 'Views per hour'].map((label, i) => [
      label,
      num(model.support.low[i]),
      num(model.support.high[i]),
      ...(v ? [num(values[i])] : []),
    ]),
  );
}
function sourcesPage() {
  rows = Object.entries(data).map(([k, v]) => ({
    source: channels[k]?.[1] || { hn: 'Hacker News', mastodon: 'Mastodon', bluesky: 'Bluesky' }[k],
    records: v.rows.length,
    status: v.source,
    captured: new Date(v.at).toISOString(),
    url: feeds[k],
  }));
  return (
    card('Creator recommendations','Personalized YouTube feed',
      '<p class="sub">We match phrases in titles and short descriptions with the channel focus. Ambiguous videos can be misclassified. Topic scores sum the available video probabilities. The optional AI pass uses multilingual sentence similarity and TinyCLIP thumbnails for ranking only. Alerts use the same category filters with or without AI.</p><div class="studio-line"><button class="link" data-studio="edit">Manage interests</button><a class="link" target="_blank" rel="noopener noreferrer" href="https://github.com/Raghavendra2006-Yadav/Final-Year-project-/tree/main/training">Training data ↗</a></div>')+
    card(
      'Data availability',
      'Refresh runs every five minutes while this tab is visible. Timestamps show retrieval time. Upstream figures may lag.',
      table(
        ['Source', 'Records', 'Capture time', 'Status'],
        rows.map((r) => [
          external(r.url, r.source),
          r.records,
          date(r.captured),
          chip(r.status, r.status === 'live' ? 'green' : 'orange'),
        ]),
      ),
    ) +
    card(
      'How to read the breakout score',
      'YouTube · XGBoost with 14 inputs',
      '<div class="stack"><p>We predict whether views will grow by at least 50% over the next day. The features include age, views, speed, upload time, title style, interaction rate and prior channel performance. YouTube feed ratings are an approximation of historical likes. Scores are withheld outside the original training ranges for the first three features.</p>'+
        supportTable()+
        '<p>We used '+num(boost.rawRows)+' daily trending chart rows from ten markets and trained on '+num(boost.train)+' distinct videos. Test pairs start on 1 May 2018. New channels have no historical prior. Counts are delayed, live scores are experimental, and each forecast is saved once per video and model.</p>'+
        link('quality','Compare model performance')+'</div>') +
    card(
      'Data and models',
      'Research references',
      '<div class="stack">' +
        [
          [
            'https://www.kaggle.com/datasets/datasnaek/youtube-new',
            'Trending YouTube Video Statistics · DataSnaek',
          ],
          ['https://huggingface.co/M-FAC/bert-tiny-finetuned-sst2', 'BERT-tiny · M-FAC / SST-2'],
          ['https://snap.stanford.edu/jodie/', 'Historical Reddit · JODIE'],
          [
            'https://github.com/Raghavendra2006-Yadav/Final-Year-project-/tree/main/live',
            'Source code and reproducibility guide',
          ],
        ]
          .map((x) => external(...x))
          .join('') +
        '</div>',
    )
  );
}
function showDetail(heading, body) {
  const d = $('#dialog');
  $('#detail').innerHTML =
    '<div class="panelhead"><h2>' +
    esc(heading) +
    '</h2><button data-close aria-label="Close">' +
    icon('close') +
    '</button></div><div class="stack">' +
    body +
    '</div>';
  d.showModal();
  d.scrollTop = 0;
}
function explainVideo(id,trial=false,shadow=false) {
  const v = videos.find((x) => x.id === id);
  if (!v) return;
  const engine=shadow?feedModel:trial?expanded:boost;
  const p=(trial||shadow)?predictVideo(engine,v,v.at):v.pred;
  const phi=p?explainTrees(engine,signals(v,v.at,engine)):null;
  showDetail(
    shadow?'December model · trial score':trial?'Expanded model · trial score':'Video forecast',
    '<div class="heroVideo">' +
      thumb(v) +
      '<div><h3>' +
      esc(v.title) +
      '</h3><p class="sub">' +
      esc(channels[v.channel][1]) + ' · '+esc(topics[v.category]?.[0]||'Other')+
      ' · ' +
      age(v.hours) +
      ' old</p></div></div>' +
      '<p class="sub">' +
      num(v.views) +
      ' views · ' +
      (v.source === 'live' ? 'Retrieved ' : 'Saved ') +
      date(v.at) +
      '</p>' +
      (p
        ? '<div class="note"><div class="bigscore">' +
          esc(pct(p.score)) +
          '</div>Breakout score for reaching ' +
          num(p.goal) +
          ' views within 24 hours.</div>' +
          '<div><h3>Why this score?</h3><p class="sub">Tree SHAP · contributions to the predicted log-odds. Feed rating counts approximate historical likes.</p>' +
          bars(phi.effects,engine.features) +
          '<p class="sub">Base log-odds ' +
          phi.base.toFixed(2)+' and calibration '+p.offset.toFixed(3) +
          ' plus these contributions give the model score. Age and views overlap with views per hour. Effects are descriptive.</p></div>' +
          '<p class="sub">The model learned from chart videos. Live results may differ.</p>'
        : '<p class="note">No score. At least one input falls outside the central 98% of the training examples for that feature.</p>' +
          supportTable(v)) +
      '<div class="options"><button class="btn primary" data-tone="' +
      esc(v.title) +
      '">Analyze title</button><button class="btn" data-media="'+esc(v.id)+'">Analyze thumbnail</button>' +
      external('https://www.youtube.com/watch?v=' + v.id, 'Open on YouTube') +
      '</div>',
  );
}
function explainTag(name) {
  const t = tags.find((x) => x.name === name);
  if (!t) return;
  showDetail(
    '#' + name,
    '<p class="sub">Mastodon · daily totals, most recent first. Today is incomplete.</p>' +
      table(
        ['UTC day', 'Uses', 'Accounts'],
        [...t.history].reverse().map((h) => [day(h.day), num(h.uses), num(h.accounts)]),
      ) +
      external('https://mastodon.social/tags/' + encodeURIComponent(name), 'Explore this hashtag'),
  );
}
function render() {
  activeCleanup?.();activeCleanup=null;
  document.body.classList.toggle('settings', current==='creator' && studio.editing());
  rollup();
  chartConfig = null;
  rows = [];
  ui.innerHTML = {
    creator:()=>{const page=studio.view();rows=page.rows;return page.html},
    overview,
    videos: videoPage,
    tags: tagPage,
    social: socialPage,
    sentiment: sentimentPage,
    links:connectionsView,alerts:alertsView,history:historyView,quality:qualityView,
    brief:()=>'<div id="extension"></div>',media:()=>'<div id="extension"></div>',
    experiments:experimentsView,
    research: researchPage,
    sources: sourcesPage,
  }[current]();
  if(current==='media'){activeCleanup=mountMedia($('#extension'),mediaURL,videos);mediaURL=''}
  if(current==='brief')activeCleanup=mountBrief($('#extension'),content());
  if(!busy)highlightAlerts(false);
  freshness();
  draw();
  $('#export').disabled = !rows.length;
}
const delivery=notifier(window);
const studio=createStudio({esc,card,chip,empty,link,selection,compact,thumb,pct,age,toast,render,delivery,videoCSV,getVideos:()=>videos});
const alertList=()=>studio.personal()?studio.matches():makeAlertList(content(),rules);

let ledger={available:false},boost,expanded,chartStudy,wikiStudy,windowStudy,feedModel,chartModel,contextModel,decStudy,launchStudy,mediaURL='',activeCleanup;
let rules=[],readAlerts=[];
try{rules=JSON.parse(localStorage.getItem('tl-rules')||'[]');readAlerts=JSON.parse(localStorage.getItem('tl-read')||'[]')}catch{}
function remember(){
 try{localStorage.setItem('tl-rules',JSON.stringify(rules));localStorage.setItem('tl-read',JSON.stringify(readAlerts.slice(-500)))}catch{toast('Could not persist browser preferences.')}
}
const content=()=>asItems(data,videos,tags);
let lastMatches=new Set();
function highlightAlerts(manual){
 const list=alertList().filter(x=>!readAlerts.includes(x.url));
 if(manual&&!studio.background())delivery.deliver(list);
 const newlyMatched=list.filter(x=>!lastMatches.has(x.url));
 lastMatches=new Set(list.map(x=>x.url));
 $('.bell').classList.toggle('unread',!!list.length);
 $('.bell').title=list.length?list.length+' unread alerts':'Watchlist and alerts';
 const alertNav=$('#nav a[href="#alerts"]');
 if(alertNav){alertNav.querySelector('small')?.remove();if(list.length)alertNav.insertAdjacentHTML('beforeend','<small class="count">'+list.length+'</small>')}
 if(newlyMatched.length&&current!=='alerts'&&manual)toast(newlyMatched.length+' new alert match'+(newlyMatched.length===1?'':'es')+' · Open Watchlist');
}
const exactRate=x=>(100*x).toFixed(2)+'%';
function currentView(){
 const group=state.slice||'All', models=windowStudy.groups[group];
 const labels={global:'2018 release',expanded:'2021 expanded',age:'Age only',feed:'December · feed',chart:'December · charts',context:'December · context'};
 const selected=state.variant||'context', m=models[selected], choice=windowStudy.choices[selected];
 const options=Object.keys(windowStudy.groups).map(k=>[k,k==='All'?'All 11 markets':k]);
 rows=Object.entries(models).map(([key,stats])=>({cohort:group,model:labels[key],threshold:windowStudy.choices[key]?.threshold??.5,...stats}));
 const subset=windowStudy.confidence[selected], total=windowStudy.groups.All[selected];
 const gaps=Math.max(0,Math.floor(.9*m.count)+1-m.hits);
 const bar=(name,value,color)=>'<div class="benchrow"><span>'+name+'</span><div><i style="width:'+100*value+'%;background:'+color+'"></i></div><b>'+exactRate(value)+'</b></div>';
 const title=selected==='context'?'Context model':selected==='chart'?'Chart model':'Feed model';
 const pick=windowStudy.examples[Number(state.caseDay||0)];
 const engine=selected==='context'?contextModel:selected==='chart'?chartModel:feedModel;
 const score=1/(1+Math.exp(-predictRaw(engine.trees,pick.values)));
 const call=score>=engine.threshold;
 const result=call===Boolean(pick.label);
 const selector=selection('caseDay',windowStudy.examples.map((r,i)=>[String(i),r.day+' · '+r.market]),String(state.caseDay||0),'Replay date');
 const replay='<div class="casegrid"><div><p>Starting views</p><strong>'+num(pick.values[1])+'</strong><p>'+age(pick.values[0])+' old · '+num(Math.ceil(1.5*pick.values[1]))+' needed</p></div><div><p>Model score</p><strong>'+exactRate(score)+'</strong><p>'+ (call?'Breakout':'Below target')+' at '+exactRate(engine.threshold)+'</p></div><div><p>What happened?</p>'+
 (state.reveal==='yes'?'<strong>'+(pick.label?'Breakout':'Below target')+'</strong>'+chip(result?'Correct':'Miss',result?'green':'orange'):'<button class="btn primary" data-set="reveal" data-val="yes">Reveal outcome</button>')+'</div></div>';
 return '<div class="insight"><div><b>Will views grow by 50% by the next chart day?</b><p>20–25 Dec 2026 · outcomes through 26 Dec · one prediction per video</p></div>'+
 selection('slice',options,group,'Test cohort')+'</div>'+
 '<div class="options">'+seg('variant',[['context','Context model'],['chart','Chart model'],['feed','Feed model']],selected)+'<span class="sub">'+(selected==='context'?'Adds past channel growth and relative chart metrics. Exploratory follow-up on the same test.':selected==='chart'?'Includes chart position, market coverage and comments.':'Uses only inputs that are also available in the public feeds.')+'</span></div>'+
 '<div class="stats">'+stat('Test accuracy',exactRate(m.accuracy),num(m.hits)+' of '+num(m.count)+' correct','trend',BLUE)+
 stat('Majority baseline',exactRate(m.majority),num(m.positive)+' actual breakouts','layers',BLUE)+
 stat('Breakout recall',exactRate(m.recall),num(m.fn)+' missed · '+num(m.fp)+' false alerts','activity',TEAL)+
 stat('Breakout precision',exactRate(m.precision),'F1 '+m.f1.toFixed(3)+' · cutoff '+choice.threshold,'eye',TEAL)+'</div>'+
 card('How much did retraining help?',group+' · '+title+' · '+(gaps?num(gaps)+' more correct decisions needed to exceed 90%':'Above 90% for this selection'),
 '<div class="benchbars">'+bar('Majority',m.majority,'#8996b1')+bar('2018 release',models.global.accuracy,'#7285ca')+bar('Age only',models.age.accuracy,BLUE)+bar(title,m.accuracy,TEAL)+'</div>'+
 table(['Model','Correct','Accuracy','Precision','Recall','F1','ROC-AUC','Brier'],rows.map(r=>[esc(r.model),num(r.hits),exactRate(r.accuracy),exactRate(r.precision),exactRate(r.recall),r.f1.toFixed(3),r.rocAuc?.toFixed(3)??'—',r.brier.toFixed(3)]))+
 '<p class="tiny">The older models use their original noon estimate. December models estimate age from the latest upload on each chart day. The comparison includes both changes. A lower Brier score means smaller probability errors.</p>')+
 card('Replay a prediction','One test video per day, selected by ID across all markets. Your browser runs the selected trees on anonymous inputs.',replay,selector)+
 card('Which predictions went wrong?',group+' · '+title,
 table(['Actual outcome','Predicted breakout','Predicted below target'],[
 ['Breakout',chip(num(m.tp)+' caught','green'),chip(num(m.fn)+' missed','orange')],
 ['Below target',chip(num(m.fp)+' false alerts','orange'),num(m.tn)+' correct']]))+
 card('What if the model skips uncertain cases?','All markets · '+title+(selected==='context'?' · validation-selected scores ≤ 0.15 or ≥ 0.85':' · scores ≤ 0.10 or ≥ 0.90 only'),
 '<p class="sub">Accuracy reaches <b>'+exactRate(subset.accuracy)+'</b> on '+num(subset.count)+' of '+num(total.count)+' videos ('+exactRate(subset.count/total.count)+' coverage). That leaves '+num(total.count-subset.count)+' videos without a decision. Full-test accuracy is '+exactRate(total.accuracy)+'.</p>')+
 card('How the test was built','December 2026 · 11 markets · '+num(windowStudy.source.rows)+' chart entries',
 '<p class="sub">We selected settings on '+num(windowStudy.validation)+' videos, then refit on '+num(windowStudy.train)+' videos with outcomes before 20 December. The split omits '+num(windowStudy.purged)+' videos crossing the test boundary. A missing next-day appearance supplies no label. Chart timing is approximate. Live results are measured separately.</p>'+
 '<p class="tiny">The archive resumed on 5 December after a gap. YouTube changed its chart mix in 2025. '+'<a href="/viva">Viva slides</a> · '+external('https://www.kaggle.com/datasets/rsrishav/youtube-trending-video-dataset','Dataset')+' · '+external('https://github.com/Raghavendra2006-Yadav/Final-Year-project-/blob/main/docs/DECEMBER.md','Training report and viva guide')+'</p>');
}
function shadowView(){
 const s=ledger.shadow, gains=new Map((ledger.momentum||[]).map(x=>[x.id,x]));
 rows=videos.filter(v=>v.source==='live'&&v.pred).flatMap(v=>{
   const p=predictVideo(feedModel,v,v.at), change=gains.get(v.id);
   return p?[{id:v.id,channel:v.channelName,title:v.title,at:new Date(v.at).toISOString(),primary:v.pred.score,december:p.score,hours:change?.hours,viewsPerHour:change?.perHour}]:[];
 }).sort((a,b)=>Math.abs(b.december-b.primary)-Math.abs(a.december-a.primary));
 const ratio=(a,b)=>b?exactRate(a/b):'—';
 const trial=s?'<div class="stats">'+stat('Matched videos',num(s.paired),num(s.pending)+' waiting · '+num(s.unknown)+' unknown','video',BLUE)+
 stat('Verified',num(s.checked),ratio(s.checked,s.checked+s.unknown)+' of finished windows','archive',BLUE)+
 stat('Current accuracy',ratio(s.primaryHits,s.checked),num(s.primaryHits)+' correct','activity',TEAL)+
 stat('December accuracy',ratio(s.candidateHits,s.checked),num(s.candidateHits)+' correct','activity',TEAL)+'</div>':'';
 return trial+card('Live comparison','The current model drives alerts. The new feed model records parallel predictions at a 0.55 cutoff.',
 (!s?empty('Waiting for the live archive.'):!s.checked?empty('No matched outcomes yet. Each check needs a later capture after 24 hours.'):'<p class="sub">Precision '+ratio(s.tp,s.tp+s.fp)+' · recall '+ratio(s.tp,s.positive)+' · '+num(s.fn)+' misses · '+num(s.fp)+' false alerts · majority '+ratio(Math.max(s.positive,s.checked-s.positive),s.checked)+'</p>')+
 '<p class="tiny">Only identical starting views, capture time, target and follow-up count at the same time qualify. The check expires 75 minutes after the deadline. Unknown outcomes stay outside accuracy.</p>')+
 card('Live score explorer','Select a December score to see its strongest influences. Recent speed uses two captures 5–7 hours apart and is shown separately from the model inputs.',
 rows.length?table(['Video','Current','December','Recent views/h'],rows.slice(0,15).map(v=>[esc(v.title.slice(0,78)),exactRate(v.primary),
 '<button class="textbtn" data-video="'+esc(v.id)+'" data-shadow>'+exactRate(v.december)+'</button>',v.viewsPerHour==null?'—':num(v.viewsPerHour)])):empty('Waiting for eligible live videos.'))+
 card('Follow-up coverage','By channel · matched December predictions',s?.paired?table(['Channel','Paired','Verified','Pending','Unknown','Accuracy'],Object.entries(s.byChannel).map(([k,v])=>[esc(channels[k]?.[1]||k),num(v.paired),num(v.checked),num(v.pending),num(v.unknown),ratio(v.candidateHits,v.checked)])):empty('New pairs will appear after an eligible capture.'));
}
function launchView(){
 const l=launchStudy;
 rows=Object.entries(l.models).map(([model,s])=>({model,...s}));
 return '<div class="insight"><div><b>Can early replies predict interest in a launch?</b><p>Show HN · 1–24 December 2026 · each submission is a separate event.</p></div>'+external('https://hn.algolia.com/api','Data source')+'</div>'+
 '<div class="stats">'+stat('Launches',num(l.events),num(l.train)+' training events','layers',BLUE)+
 stat('Test launches',num(l.test),num(l.purged)+' excluded at the split','archive',BLUE)+
 stat('Later comments',num(l.testReplies),num(l.nonzero)+' test launches received replies','activity',TEAL)+
 stat('Top 50 share',exactRate(l.models['Random Forest'].top50Share),'Share of all later test replies','trend',TEAL)+'</div>'+
 card('Forecast the next 22 hours','Test launches from 19–24 December · lower error is better. Higher rank correlation is better.',
 table(['Method','MAE','RMSE','Spearman','Top 50 share'],rows.map(r=>[esc(r.model),r.mae.toFixed(3),r.rmse.toFixed(3),r.spearman?.toFixed(3)??'—',r.top50Share==null?'—':exactRate(r.top50Share)]))+
 '<p class="sub">The forest captured more comments in its top 50 picks. Ranking directly by early comments gave a better overall rank correlation and lower RMSE.</p>')+
 card('From discussion to forecast','Two hours of observation, followed by a separate outcome window.',
 '<p class="sub">Inputs include direct replies, timing and how many different comments attracted replies. We count indexed comments from hour 2 up to hour 24. Launches without replies stay in the test. A quiet launch is common, so we report count errors and ranking quality. This measures discussion on Hacker News. It cannot establish sales or attendance.</p>');
}

function experimentsView(){
 if(!expanded||!chartStudy||!wikiStudy)return card('Experiments unavailable','A study could not load. Refresh the page to try again.',link('quality','Open model monitor'));
 const tab=state.study||'current';
 const toggle='<div class="options">'+seg('study',[['current','December test'],['shadow','Live trial'],['dec','December graph'],['launch','Show HN'],['video','Earlier trials'],['charts','2021 graph'],['wiki','Wikipedia']],tab)+'</div>';
 if(!windowStudy||!feedModel||!chartModel||!contextModel||!decStudy||!launchStudy)return toggle+empty('Study unavailable. Refresh to reload.');
 if(tab==='current')return toggle+currentView();
 if(tab==='shadow')return toggle+shadowView();
 if(tab==='launch')return toggle+launchView();
 if(tab!=='video')return toggle+studyView(tab);
 const market=state.region||'IN + US';
 const trial=ledger.trial;
 const result=expanded.tests[market],cur=result.expanded,old=result.previous;
 const delta=100*(cur.accuracy-old.accuracy);
 const detected=Math.round(cur.positive*cur.recall),missed=cur.positive-detected;
 const falseAlerts=cur.count-cur.hits-missed;
 const goalGap=Math.max(0,Math.floor(cur.count*.9)+1-cur.hits);
 const evidence=(name,m)=>[name,num(m.count),num(m.hits),exactRate(m.accuracy),exactRate(m.precision),exactRate(m.recall),m.f1.toFixed(3),m.rocAuc.toFixed(3),m.brier.toFixed(3)];
 const lines=(a,b)=>table(['Model','Videos','Correct','Accuracy','Precision','Recall','F1','ROC-AUC','Brier ↓'],[evidence('Current',a),evidence('Expanded',b)]);
 const earlier=expanded.earlier.tests[market];
 const compare=[];
 for(const v of videos){
  if(v.source!=='live'||!v.pred)continue;
  const p=predictVideo(expanded,v,v.at);
  if(p)compare.push({id:v.id,title:v.title,channel:v.channelName,captured:new Date(v.at).toISOString(),views:v.views,goal:p.goal,current:v.pred.score,expanded:p.score,change:p.score-v.pred.score});
 }
 rows=compare.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
 const checked=trial?.checked||0;
 return toggle+
 '<div class="insight"><div><b>Will views grow at least 50% in 24 hours?</b><p>Both classifiers use the same videos and a 0.50 decision threshold. Each test counts a video once.</p></div>'+
 seg('region',[['IN + US','Both'],['IN','India'],['US','US']],market)+'</div>'+
 '<div class="stats">'+stat('Training videos',num(expanded.unique),num(expanded.train)+' weighted daily pairs','video',BLUE)+
 stat('Expanded accuracy',exactRate(cur.accuracy),(delta>0?'+':'')+delta.toFixed(2)+' pp vs current','trend',TEAL)+
 stat('Majority baseline',exactRate(cur.majority),num(cur.positive)+' breakouts in this test','layers',BLUE)+
 stat('Live pairs checked',trial?num(checked):'—',trial?num(trial.paired)+' saved pairs':'Archive unavailable','activity',TEAL)+'</div>'+
 card('Later test · '+market,'June and July 2021 · first eligible videos · outcomes before 1 August UTC',
   lines(old,cur)+'<p class="tiny">The current model trained on 2017–18 charts. The expanded model adds later history and seven features. '+num(expanded.validation)+' April and May videos across both markets guided selection. A lower Brier score means smaller probability errors.</p>')+
 card('Which videos did it miss?','Expanded model · '+market+' · '+num(goalGap)+' more correct decisions needed to exceed 90%',
   table(['Actual result','Predicted growth ≥ 50%','Predicted growth < 50%'],[
    ['Grew at least 50%',chip(num(detected)+' caught','green'),chip(num(missed)+' missed','orange')],
    ['Grew less than 50%',chip(num(falseAlerts)+' false alerts','orange'),num(cur.hits-detected)+' correct']
   ])+'<p class="tiny">The expanded model flagged '+num(detected)+' of '+num(cur.positive)+' breakouts. Recall changed from '+exactRate(old.recall)+' to '+exactRate(cur.recall)+'. A majority guess always picks the more common outcome.</p>')+
 card('Live trial','Only forecasts saved at the same instant with identical views and goals can be paired.',
   (checked?table(['Model','Correct','Checked','Accuracy'],[['Current',num(trial.primaryHits),num(checked),exactRate(trial.primaryHits/checked)],['Expanded',num(trial.candidateHits),num(checked),exactRate(trial.candidateHits/checked)]]):
   empty(trial?'Waiting for 24-hour outcomes. Missed checks stay unknown.':'No paired results available right now.'))+
   '<p class="tiny">The current model drives alerts. Expanded and December feed models run alongside it. A score can change as more views arrive. Saved forecasts stay fixed.</p>',link('history','Prediction history'))+
 card('Where the models disagree','Fresh videos ranked by absolute score change. Select either score for its explanation. Export includes all '+num(rows.length)+' videos.',
   rows.length?table(['Video','Current','Expanded','Change'],rows.slice(0,10).map(v=>[
    '<span class="tiny">'+esc(v.channel)+'</span><br>'+esc(v.title.slice(0,85)),
    '<button class="textbtn" data-video="'+esc(v.id)+'">'+exactRate(v.current)+'</button>',
    '<button class="textbtn" data-video="'+esc(v.id)+'" data-trial>'+exactRate(v.expanded)+'</button>',
    chip((v.change>0?'+':'')+(100*v.change).toFixed(1)+' pp',v.change<0?'orange':'green')
   ])):empty('Waiting for eligible live videos.'))+
 card('Earlier test · '+market,'May and June 2018 · a previously examined benchmark',
   lines(earlier.previous,earlier.expanded)+'<p class="tiny">The earlier expanded fit used only pre-May 2018 outcomes. Its daily windows repeat some videos. The later 2021 model was excluded from this comparison.</p>')+
 '<div class="note">'+num(expanded.rawRows)+' historical chart records across two archives. Trending charts omit many uploads, and live ratings approximate historical likes. The 90% target applies to the full held-out video set. '+external('https://github.com/Raghavendra2006-Yadav/Final-Year-project-/blob/main/docs/SYNOPSIS_AUDIT.md','Read the project audit')+'</div>';
}
function studyView(tab){
 const wiki=tab==='wiki',dec=tab==='dec',g=wiki?wikiStudy:dec?decStudy:chartStudy;
 const model=g.scores.test['Temporal GNN'],unit=wiki?'edits':'thousand views';
 const ix=Number(state[tab+'Event']||0),event=g.events[ix].event;
 const estimates=g.backtest[ix],actual=g.engagement[ix].slice(-estimates.length),ticks=g.times.slice(-estimates.length);
 rows=ticks.map((period,i)=>({period,event,unit,observed:actual[i],forecast:estimates[i]}));
 const trend=model.macro_f1;
 const high=[...g.topics].sort((a,b)=>b.emerging-a.emerging).slice(0,8);
 const info=dec?'5–26 December 2026. Each video contributes its first observed daily gain once across 11 markets. Title words form topic nodes. Categories serve as event proxies. The test covers three days.':wiki?'The first seven days of JODIE Wikipedia. Editors connect pages. Each edit contributes one interaction. Page IDs are anonymous.':'India and US trending charts. Topic nodes come from Latin title tokens. Categories stand in for events. Each video contributes its first valid daily gain in thousands of views.';
 return '<div class="insight"><div><b>'+esc(g.audit.source)+'</b><p>'+info+'</p></div>'+chip('Historical')+'</div>'+
 '<div class="stats">'+stat('Source rows',num(g.audit.rows),num(g.topics.length)+' tracked topics','layers',BLUE)+
 stat('TGNN macro F1',trend.toFixed(3),'All three directions','graph',TEAL)+
 stat('TGNN error',num(model.mae),'Mean absolute · '+unit,'activity',BLUE)+
 stat('Test windows',num(g.splits.test.n),wiki?'3 hours each':'24 hours each','trend',TEAL)+'</div>'+
 card('Direction and popularity','Chronological test · higher macro F1 is better for direction. Lower MAE and RMSE are better for popularity.',
 table(['Model','Accuracy','Macro F1','MAE','RMSE','Spearman'],Object.entries(g.scores.test).map(([name,m])=>[
   name==='Temporal GNN'?chip(name,'green'):esc(name),exactRate(m.accuracy),m.macro_f1.toFixed(3),m.mae.toFixed(2),m.rmse.toFixed(2),m.spearman?.toFixed(3)??'—'
 ]))+'<p class="tiny">These are three-class direction scores. A high stable-class frequency can inflate accuracy. Video growth has its own binary test.</p>')+
 card('Forecast replay','Held-out '+unit+' · '+event,chart(ticks,[
   {name:'Observed',values:actual,color:BLUE},{name:'Temporal GNN',values:estimates,color:TEAL}
 ],'Each prediction uses the preceding '+g.audit.history+' windows. Export downloads the displayed intervals.'),
 selection(tab+'Event',g.events.map((e,i)=>[String(i),e.event]),String(ix),'Event stream'))+
 card('Next interval · '+esc(g.splits.test.end),'One step beyond the historical window. No observed outcome is included.',
   '<p class="sub">'+esc(event)+' · forecast '+num(g.events[ix].prediction)+' '+unit+' · last observed '+num(g.events[ix].observed)+'</p>'+
   table(['Topic','Direction','Emerging','Stable','Declining'],high.map(t=>[esc(t.topic),chip(t.trend),exactRate(t.emerging),exactRate(t.stable),exactRate(t.declining)])))+
 (dec?card('Does the graph help?','Same test dates across five seeds. Training randomness varies, the data stays fixed.',
 table(['Model','Mean macro F1','Mean MAE'],Object.keys(g.scores.test).map(k=>{
  const mean=key=>g.replications.reduce((a,r)=>a+r.models[k][key],0)/g.replications.length;
  return [esc(k),mean('macro_f1').toFixed(3),num(mean('mae'))]
 }))+'<p class="tiny">The temporal GNN led on direction. Random Forest had the lowest average error in view gains. Other figures on this tab show seed 42.</p>'):'')+
 card('Time split','Training determines the thresholds. Validation selected epoch '+g.bestEpoch+'.',
 table(['Split','First target','End (exclusive)','Windows'],Object.entries(g.splits).map(([name,s])=>[esc(name),esc(s.start),esc(s.end),num(s.n)])),link('research','Reddit results'));
}

function historyView(){
 if(!ledger.available)return card('Forecast archive','Live predictions are always separate from historical model tests.',empty(busy?'Checking for saved forecasts…':'Archive unavailable. Refresh to retry.'));
 const a=ledger.summary,c=ledger.calibration;
 const history=ledger.records.map(r=>({...r,state:forecastState(r)})).filter(r=>state.filter==='All'||r.state===state.filter);
 rows=history.map(r=>({...r,captured:new Date(r.captured).toISOString(),due:new Date(r.due).toISOString(),observed:r.observed?new Date(r.observed).toISOString():''}));
 return '<div class="stats">'+stat('Forecasts',num(a.total),'First eligible capture per video','trend',BLUE)+
 stat('Verified',num(a.checked),num(a.unknown)+' missing follow-ups','eye',TEAL)+
 stat('Live accuracy',a.checked?pct(a.correct/a.checked):'Pending',a.checked?num(a.correct)+' correct outcomes':'Awaiting 24-hour checks','brain',ORANGE)+
 stat('Capture hours',num(a.periods),num(a.snapshots)+' feed snapshots','layers',BLUE)+'</div>'+
 card('Prediction history','Latest 300 forecasts · '+ledger.version,
 '<div class="options">'+seg('filter',['All','Pending','Correct','Miss','Unknown'].map(s=>[s,s]),state.filter)+'</div>'+
 (history.length?table(['Title','At capture','Score','24h target','Actual','Check due','Result'],history.map(r=>[
 '<div class="historytitle">'+external('https://www.youtube.com/watch?v='+r.id,r.title)+'<div class="tiny">'+esc(channels[r.channel][1])+' · '+date(r.captured)+'</div></div>',num(r.views),esc(pct(r.score)),num(r.goal),r.actual==null?'—':num(r.actual)+'<div class="tiny">'+date(r.observed)+'</div>',date(r.due),chip(r.state,r.state==='Correct'?'green':r.state==='Miss'?'orange':'')])):empty('No matching predictions yet.')))+
 card('Verification rules','Each video keeps its original score and target.',
 '<p>Growth of 50% or more within the next day is the target. A score of 50% or more predicts growth at that level. We compare against the first observed count from 24h to 25h 15m after capture. Missing or inconsistent observations become Unknown and are excluded from accuracy.</p><br><p>Calibration · '+esc(c.status)+' · '+num(c.n)+' verified examples. The system fits an intercept after 100 verified examples and both classes are available. It activates only if later Brier score improves and accuracy holds up.</p>');
}
function qualityView(){
 const {tests}=boost,bt=tests['IN + US'],psi=drift(boost,videos.filter(v=>v.source==='live')),alerts=flags(tags);
 const rate=a=>(a*100).toFixed(2)+'%';
 rows=Object.entries(tests).map(([cohort,{baseline:b,boosted:x}])=>({cohort,videos:x.count,old_accuracy:b.accuracy,new_accuracy:x.accuracy,old_roc:b.rocAuc,new_roc:x.rocAuc,brier:x.brier}));
 return '<div class="stats">'+stat('Chart records',num(boost.rawRows),'10 YouTube markets','layers',BLUE)+stat('Training videos',num(boost.train),'One pair per video','video',TEAL)+stat('Test accuracy',rate(bt.boosted.accuracy),'Previously '+rate(bt.baseline.accuracy),'trend',BLUE)+stat('Test ROC-AUC',bt.boosted.rocAuc.toFixed(3),'2,028 India + US videos','eye',TEAL)+'</div>'+
 card('XGBoost versus logistic regression','Historical test · 50% decision threshold · lower Brier is better',
 table(['Market','Videos','Old accuracy','New accuracy','Old AUC','New AUC','New Brier'],rows.map(r=>[esc(r.cohort),num(r.videos),rate(r.old_accuracy),'<b>'+rate(r.new_accuracy)+'</b>',r.old_roc.toFixed(3),r.new_roc.toFixed(3),r.brier.toFixed(3)]))+
 '<p class="sub">Historical daily trending charts from 2017–18. The original test set informed development. With channel histories hidden, India + US accuracy is '+rate(boost.coldStart.accuracy)+'. Use the forecast archive to track live performance.</p>',link('history','Live results'))+
 card('Feature drift','Live eligible uploads versus training deciles · population stability index (PSI)',
 table(['Feature','Live sample','PSI','Review'],psi.map(x=>[esc(x.feature),num(x.count),x.psi==null?'—':x.psi.toFixed(3),chip(x.psi==null?'Need 20 samples':x.psi>.25?'Large shift':x.psi>.1?'Watch':'Small shift',x.psi>.1?'orange':'green')]))+
 '<p class="sub">Review thresholds of 0.10 and 0.25 are heuristics. The live sample is filtered and can be small. Distribution changes alone cannot establish a loss in accuracy.</p>')+
 card('Unusual activity','Mastodon · high repetition and volume spikes'+(data.mastodon.source==='live'?'':' · saved'),
 (alerts.length?table(['Tag','Uses','Accounts','Uses per account','Prior median','Review reason'],alerts.map(x=>[esc('#'+x.tag),x.uses,x.accounts,x.ratio,x.median,esc(x.reason)])):empty('No tag crossed the review rules.'))+
 '<p class="sub">Flag at least 20 uses and five per account, or 30 uses and four times the prior median plus smoothing. Normal fan activity can trigger either rule. Aggregate counts cannot identify individual bots.</p>');
}
function shareMatch(item){
 try{
  const urls=composeLinks(item);
  return '<div class="tiny"><a href="'+esc(urls.mail)+'">Email draft</a> · '+external(urls.telegram,'Share via Telegram')+'</div>';
 }catch{return ''}
}
function alertsView(){
 const list=alertList(); rows=list;
 if(studio.personal())return card('Following your interests',studio.label(),
 '<p class="sub">Your general keyword rules are paused while you use creator alerts. '+'<button class="link" data-studio="edit">Edit interests</button>'+'</p>')+studio.deliveryPanel()+
 card('Your matches',list.length+' live uploads · last 72 hours',
 list.map(x=>'<div class="listrow"><div>'+external(x.url,x.title)+'<div class="tiny">'+esc(x.metric)+'</div>'+shareMatch(x)+'</div>'+(readAlerts.includes(x.url)?'':chip('New','green'))+'</div>').join('')||empty('No current matches. Review your score threshold or wait for new uploads.'),
 '<button class="link" data-watch="read">Mark all read</button>');
 return '<div class="insight"><b>Get alerts by category</b>'+'<button class="link" data-studio="edit">Choose interests</button>'+'</div>'+card('Personal watchlist','Rules and read status stay in this browser. Matches update while the page is open.',
 '<div class="options"><input id="watchword" maxlength="60" placeholder="Topic or channel" aria-label="Topic or channel">'+
 selection('watchsource',['All','YouTube','Mastodon','Hacker News','Bluesky'].map(s=>[s,s]),'All','Source')+
 selection('watchscore',[['0','Any score'],['50','YouTube ≥ 50%'],['70','YouTube ≥ 70%'],['90','YouTube ≥ 90%']],'0','Minimum breakout score')+
 '<button class="btn primary" data-watch="add">Add rule</button><button class="btn" data-watch="notify" '+(delivery.supported()?'':'disabled')+'>'+esc(delivery.label())+'</button></div><p class="tiny">Alerts check new matches while this tab is active. Sharing opens a draft for review.</p>'+
 (rules.map((r,i)=>'<div class="listrow"><span>'+esc(r.keyword||'Any topic')+' · '+esc(r.source)+(r.minimum?' · ≥ '+num(r.minimum)+'%':'')+'</span><button class="link" data-remove="'+i+'">Remove</button></div>').join('')||empty('Try NASA, AI or an all-channel score threshold.')))+
 card('Matching stories',list.length+' live matches · saved feeds excluded',list.map(x=>'<div class="listrow"><div>'+external(x.url,x.title)+'<div class="tiny">'+esc(x.source+' · '+x.metric)+'</div>'+shareMatch(x)+'</div>'+(readAlerts.includes(x.url)?'':chip('New','green'))+'</div>').join('')||empty('No live matches yet.'),'<button class="link" data-watch="read">Mark all read</button>')+
 '<div class="note">Email and Telegram delivery run in the self-hosted service with operator credentials and separate rules. '+external('https://github.com/Raghavendra2006-Yadav/Final-Year-project-/tree/main/ops','Setup guide')+'</div>';
}
let semantic=null;
function connectionsView(){
 const items=semantic?.items||content().filter(x=>x.status==='live');
 const pairs=connections(items,semantic?.vectors).slice(0,40);
 rows=pairs.map(({i,j,term,similarity})=>({topic:term,source1:items[i].source,source2:items[j].source,title1:items[i].title,title2:items[j].title,similarity,url1:items[i].url,url2:items[j].url}));
 const shown=pairs[Math.min(state.edge,Math.max(0,pairs.length-1))];
 const same=shown?pairs.filter(p=>p.i===shown.i||p.j===shown.i||p.i===shown.j||p.j===shown.j||p.term===shown.term).slice(0,8):[];
 const nodes=[...new Set(same.flatMap(e=>[e.i,e.j]))];
 const locations=new Map(nodes.map((k,i)=>[k,[50+35*Math.cos(i*2*Math.PI/nodes.length),50+35*Math.sin(i*2*Math.PI/nodes.length)]]));
 const picture='<div class="network"><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">'+same.map(({i,j})=>'<line x1="'+locations.get(i)[0]+'" y1="'+locations.get(i)[1]+'" x2="'+locations.get(j)[0]+'" y2="'+locations.get(j)[1]+'" stroke="#94a8fa" stroke-width="1.1"/>').join('')+'</svg>'+
 nodes.map((k,i)=>'<a target="_blank" rel="noopener" title="'+esc(items[k].title)+'" aria-label="'+esc(items[k].title)+'" href="'+esc(items[k].url)+'" class="neighbor" style="left:'+locations.get(k)[0]+'%;top:'+locations.get(k)[1]+'%">'+({YouTube:'YT',Mastodon:'M',Bluesky:'BS','Hacker News':'HN'})[items[k].source]+(i+1)+'</a>').join('')+'</div>';
 return '<div class="options"><button class="btn primary" id="embed" data-embed="run">'+(semantic?'Return to live keywords':'Match by meaning')+'</button><span class="sub" id="embedstatus">'+(semantic?'MiniLM · frozen at '+date(semantic.at):'Optional MiniLM download · about 47 MB, English')+'</span></div>'+
 (shown?'<div class="pair equal">'+card('Topic connections',items.length+' live items · open a node to read its source',picture)+
 card(shown.term,semantic?'Cosine similarity · '+shown.similarity.toFixed(2):'Shared wording across networks',
 [shown.i,shown.j].map(k=>'<div class="listrow"><div>'+chip(items[k].source)+'<p>'+external(items[k].url,items[k].title)+'</p><div class="sub">'+esc(items[k].metric)+'</div></div></div>').join('')+
 '<p class="sub">Links suggest stories worth comparing. A shared phrase or similar title can refer to different events.</p>')+'</div>'+
 card('Related headlines','Select a match to inspect its neighborhood. Up to 40 strongest pairs.',rows.map((r,i)=>'<button class="edge" data-set="edge" data-val="'+i+'"><b>'+esc(r.topic)+'</b><span>'+esc(r.source1+' / '+r.source2)+'</span><span class="clip">'+esc(r.title1+' · '+r.title2)+'</span></button>').join('')):card('Cross-platform graph','Connections refresh as new topics appear.',empty('No matching live headlines. Try semantic matching or refresh the feeds.')));
}
function embedTopics(){
 if(semantic){semantic=null;state.edge=0;render();return}
 const items=content().filter(t=>t.status==='live');
 if(!items.length){toast('Wait for live data.');return}
 const w=new Worker('/link-worker.mjs',{type:'module'}),b=$('#embed'),msg=$('#embedstatus');
 activeCleanup=()=>w.terminate();b.disabled=true;msg.textContent='Preparing MiniLM…';
 function fail(){w.terminate();b.disabled=false;msg.textContent='Encoder could not load. Keyword matches remain available.'}
 w.onerror=fail;w.onmessage=({data:d})=>{
   if(d.error)return fail();
   if(d.done)msg.textContent='Encoding '+d.done+' / '+items.length;
   if(d.vectors){w.terminate();semantic={items,vectors:d.vectors,at:Date.now()};state.edge=0;render()}
 };
 w.postMessage(items.map(t=>t.title));
}

function download() {
  const blob = new Blob(['\uFEFF' + csv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'trendlens-' + current + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
document.addEventListener(
  'error',
  (e) => {
    if (!(e.target instanceof HTMLImageElement)) return;
    const img=e.target;
    if(img.dataset.cover && img.src.endsWith('/maxresdefault.jpg')){
      img.src=img.src.replace('maxresdefault','hqdefault');
    }else if(img.dataset.cover && !img.dataset.retry){
      img.dataset.retry='1';
      img.src='/thumb/'+img.dataset.cover;
    }else img.classList.add('fail');
  },
  true,
);
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    if (e.target === $('#dialog')) $('#dialog').close();
    if (e.target.closest('#nav a') || !e.target.closest('#side')) {
      $('#side').classList.remove('open');
      $('#menu').setAttribute('aria-expanded', 'false');
    }
    return;
  }
  const d = b.dataset;
  if(d.embed)embedTopics();
  if(d.media){mediaURL='/thumb/'+d.media;$('#dialog').close();location.hash='media'}
  if('remove' in d){rules.splice(Number(d.remove),1);remember();render()}
  if(d.watch==='notify'){
    delivery.toggle(alertList()).then(message=>{render();toast(message)});
    return;
  }
  if(d.watch==='read'){readAlerts=[...new Set([...readAlerts,...rows.map(t=>t.url)])];remember();render()}
  if(d.watch==='add'){
   const keyword=$('#watchword').value.trim(),source=$('#watchsource').value,minimum=Number($('#watchscore').value);
   if(!keyword&&!minimum&&source==='All')return toast('Enter a topic or choose a source or score.');
   if(minimum&& !['All','YouTube'].includes(source))return toast('Breakout scores are available for YouTube only.');
   if(rules.length>=25)return toast('Remove a rule before adding another.');
   if(rules.some(r=>r.keyword===keyword&&source===r.source&&minimum===r.minimum))return toast('This rule is already saved.');
   rules.push({source,minimum,keyword});remember();render()
  }
  if ('video' in d) explainVideo(d.video,'trial' in d,'shadow' in d);
  if ('tag' in d) explainTag(d.tag);
  if ('close' in d) $('#dialog').close();
  if (d.social) {
    state.social = d.social;
    location.hash = 'social';
  }
  if (d.set) {
    if(d.set==='variant')state.reveal='no';
    state[d.set] = d.val;
    if (d.set === 'social') query = '';
    render();
    if (d.set === 'topic') {
      window.scrollTo(0, 0);
      $('#topicFilter').focus({ preventScroll: true });
    }
  }
  if ('tone' in d) {
    draft = d.tone;
    $('#dialog').close();
    location.hash = 'sentiment';
    analyze([draft]);
  }
  if (d.infer)
    analyze(d.infer === 'headlines' ? data.hn.rows.slice(0, 10).map((t) => t.title) : [draft]);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'sentText') draft = e.target.value;
  if (e.target.id === 'search') {
    query = e.target.value;
    const pos = e.target.selectionStart;
    render();
    $('#search').focus();
    $('#search').setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', (e) => {
  const prop = { slice:'slice',caseDay:'caseDay',decEvent:'decEvent',chartsEvent:'chartsEvent',wikiEvent:'wikiEvent',language:'language',categoryFilter:'category',channelFilter: 'channel', topicFilter: 'topic', chartFilter: 'chart' }[
    e.target.id
  ];
  if (prop) {
    if(prop==='caseDay')state.reveal='no';
    state[prop] = e.target.value;
    render();
  }
});
$('.bell').innerHTML = icon('notice');
document.addEventListener('keydown',event=>{
 if(current!=='creator'||studio.editing()||$('#dialog').open||event.ctrlKey||event.altKey||event.metaKey)return;
 if(event.key==='/'&&!event.target.closest('input,textarea,select,[contenteditable]')){
    event.preventDefault();$('#find-video').focus();
 }
});
$('#menu').innerHTML = icon('menu');
$('#menu').onclick = () =>
  $('#menu').setAttribute('aria-expanded', String($('#side').classList.toggle('open')));
$('#refresh').onclick = () => sync(true);
$('#export').innerHTML = icon('download') + '<span>Export CSV</span>';
$('#export').setAttribute('aria-label', 'Export CSV');
$('#export').onclick = download;
$('#github').innerHTML = icon('code') + 'GitHub repository';
window.addEventListener('hashchange', route);
window.addEventListener('resize', draw);
route();
updateButton();
async function start() {
  try {
    [model, graph, backup,boost,expanded,chartStudy,wikiStudy,windowStudy,feedModel,chartModel,contextModel,decStudy,launchStudy] = await Promise.all(
      ['/breakout.json', '/research.json', '/fallback.json','/global.json','/expanded.json','/charts.json','/wikipedia.json','/current.json','/feed.json','/chart.json','/context.json','/december.json','/launches.json'].map((url,i)=>i<4?read(url):read(url).catch(()=>null)),
    );
    data = { ...backup };
    try {
      const cache = JSON.parse(localStorage.getItem('tl-feeds-v1') || 'null');
      if (cache)
        for (const k of Object.keys(feeds))
          if (cache[k]?.at > backup[k].at && cache[k]?.rows?.length)
            data[k] = { ...cache[k], source: 'cached' };
    } catch {}
    render();
    await sync();
    studio.refresh();
    setInterval(() => {
      if (!document.hidden) sync();
    }, 300000);
    document.addEventListener('visibilitychange', () => {
      if (
        !document.hidden &&
        Date.now() - Math.max(...Object.values(data).map((d) => d.at)) > 300000
      )
        sync();
    });
  } catch (e) {
    ui.innerHTML =
      '<div class="panel">Could not initialize this view. <button class="link" id="retry">Retry</button></div>';
    $('#retry').onclick = () => location.reload();
    console.error(e);
  }
}
start();
