import { channels, feeds, breakout, tagStats, parseFeed, csv } from '/core.mjs';
const $ = (s) => document.querySelector(s);
const icons = {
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
  sentiment: [
    'Sentiment',
    'brain',
    'Sentiment lab',
    'Run English text through BERT-tiny in your browser.',
  ],
  research: [
    'Graph model',
    'graph',
    'Temporal graph model',
    'Historical Reddit benchmark · Six-hour forecast horizon · 48 communities.',
  ],
  sources: [
    'Sources & methods',
    'layers',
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
let state = {
  sort: 'score',
  channel: 'all',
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
  const id = location.hash.slice(1);
  current = Object.hasOwn(pages, id) ? id : 'overview';
  query = '';
  $('#side').classList.remove('open');
  $('#menu').setAttribute('aria-expanded', 'false');
  $('#nav').innerHTML = Object.entries(pages)
    .map(
      ([k, [label, ic]]) =>
        (k === 'overview'
          ? '<div class="grouplabel">Monitor</div>'
          : k === 'sentiment'
            ? '<div class="grouplabel">Analysis</div>'
            : '') +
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
  videos = Object.keys(channels)
    .flatMap((key) =>
      (data[key]?.rows || []).map((row) => {
        const hours = (data[key].at - row.published) / 3600000;
        return {
          ...row,
          hours,
          pred: breakout(model, row.views, hours),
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
    '<i class="dot"></i>' + (ok.length ? (partial ? 'Partial' : 'Live') : 'Saved data');
  $('#health').innerHTML =
    '<i class="dot" style="color:' +
    (partial ? '#ffc476' : '#60e2c6') +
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
      ? 'Checking public feeds. Showing saved records during refresh.'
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
    const results = await Promise.all(Object.keys(feeds).map(getFeed));
    data = Object.fromEntries(results.map((d) => [d.key, d]));
    rollup();
    try {
      localStorage.setItem('tl-feeds-v1', JSON.stringify(data));
    } catch {}
    if ((current !== 'sentiment' || !$('#sentText')) && current !== 'research') {
      const input = document.activeElement?.id === 'search' ? $('#search') : null;
      const caret = input?.selectionStart;
      render();
      if (input) {
        $('#search').focus({ preventScroll: true });
        $('#search').setSelectionRange(caret, caret);
      }
    } else freshness();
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
  esc(channels[v.channel][1]) +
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
      (v.channel === state.channel || state.channel === 'all') &&
      matches(v.title + ' ' + channels[v.channel][1]),
  );
  if (state.sort === 'views') list.sort((a, b) => b.views - a.views);
  if (state.sort === 'recent') list.sort((a, b) => b.published - a.published);
  rows = videoCSV(list);
  return (
    '<div class="options">' +
    filter('Search videos') +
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
  rows = analyses.map(({ text, positive, label }) => ({ text, positive, label }));
  return (
    '<div class="pair equal"><section class="panel stack">' +
    titleBar('Analyze text', 'Paste an English title or post. Keep it under 128 tokens.') +
    '<textarea id="sentText" maxlength="600" aria-label="English text" placeholder="Enter an English title or post…">' +
    esc(draft) +
    '</textarea><div class="options"><button class="btn primary" data-infer="custom" ' +
    (running ? 'disabled' : '') +
    '>Analyze text</button><button class="btn" data-infer="headlines" ' +
    (running ? 'disabled' : '') +
    '>Analyze 10 headlines</button></div>' +
    '<p class="sub">First use downloads a 17.6 MB BERT-tiny model. Text stays on your device. The English SST-2 model scores the wording of the text. It can misread sarcasm and neutral headlines.</p></section>' +
    card(
      'Sentiment results',
      'Binary classification · confidence is the chosen class score',
      (problem ? '<div class="notice">' + esc(problem) + '</div>' : '') +
        (running ? '<p class="sub">Loading verified model and analyzing…</p>' : '') +
        (analyses.length
          ? analyses
              .map(
                (a) =>
                  '<div class="effect"><div class="spread">' +
                  chip(a.label, a.label === 'Positive' ? 'green' : 'orange') +
                  '<b>' +
                  esc(pct(Math.max(a.positive, 1 - a.positive))) +
                  '</b></div><div class="meter"><i style="width:' +
                  Math.round(100 * Math.max(a.positive, 1 - a.positive)) +
                  '%;background:' +
                  (a.label === 'Positive' ? TEAL : ORANGE) +
                  '"></i></div><p class="sub">' +
                  esc(a.text) +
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
    inference.postMessage({ id: runId, texts });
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
      'YouTube · logistic regression',
      '<div class="stack"><p>We predict whether views will grow by at least 50% over the next day. The inputs are log-transformed age, views and views per hour. We score a video only when all three inputs fall within the central 98% of their individual training ranges.</p>' +
        supportTable() +
        '<p>On the ' +
        num(model.support.count) +
        ' test videos inside those ranges, ROC-AUC was ' +
        model.support.auc.toFixed(3) +
        '. The full test set is reported below.</p>' +
        '<p>Training used ' +
        num(model.train) +
        ' distinct trending videos from India and the US. The ' +
        num(model.test) +
        ' test videos start on 1 May 2018. Only videos with consecutive chart entries were eligible. New uploads may behave differently and scores are experimental.</p>' +
        table(
          ['ROC-AUC', 'Average precision', 'Test event rate', 'Brier score'],
          [
            [
              model.rocAuc.toFixed(3),
              model.averagePrecision.toFixed(3),
              pct(model.testRate),
              model.brier.toFixed(3),
            ],
          ],
        ) +
        '<p>The watchlist covers twelve selected channels. Total views are cumulative. Each refresh replaces the previous counts.</p></div>',
    ) +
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
function explainVideo(id) {
  const v = videos.find((x) => x.id === id);
  if (!v) return;
  const p = v.pred;
  showDetail(
    'Video forecast',
    '<div class="heroVideo">' +
      thumb(v) +
      '<div><h3>' +
      esc(v.title) +
      '</h3><p class="sub">' +
      esc(channels[v.channel][1]) +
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
          '<div><h3>Why this score?</h3><p class="sub">Each bar shows a change in log-odds relative to the training average.</p>' +
          bars(p.effects, model.features) +
          '<p class="sub">Base log-odds ' +
          model.intercept.toFixed(2) +
          ' plus these contributions give the model score. Age and views overlap with views per hour. Effects are descriptive.</p></div>' +
          '<p class="sub">The model learned from older trending videos. A score is an estimate, not a guarantee.</p>'
        : '<p class="note">No score. At least one input falls outside the central 98% of the training examples for that feature.</p>' +
          supportTable(v)) +
      '<div class="options"><button class="btn primary" data-tone="' +
      esc(v.title) +
      '">Analyze title</button>' +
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
  rollup();
  chartConfig = null;
  rows = [];
  ui.innerHTML = {
    overview,
    videos: videoPage,
    tags: tagPage,
    social: socialPage,
    sentiment: sentimentPage,
    research: researchPage,
    sources: sourcesPage,
  }[current]();
  freshness();
  draw();
  $('#export').disabled = !rows.length;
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
    if (e.target instanceof HTMLImageElement) e.target.classList.add('fail');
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
  if ('video' in d) explainVideo(d.video);
  if ('tag' in d) explainTag(d.tag);
  if ('close' in d) $('#dialog').close();
  if (d.social) {
    state.social = d.social;
    location.hash = 'social';
  }
  if (d.set) {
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
  const prop = { channelFilter: 'channel', topicFilter: 'topic', chartFilter: 'chart' }[
    e.target.id
  ];
  if (prop) {
    state[prop] = e.target.value;
    render();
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
    [model, graph, backup] = await Promise.all(
      ['/breakout.json', '/research.json', '/fallback.json'].map(read),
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
