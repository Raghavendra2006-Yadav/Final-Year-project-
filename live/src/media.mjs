import { labels } from './media-worker.mjs';

const esc = (s) =>
  String(s).replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pct = (v) => (v * 100).toFixed(1) + '%';
export const validThumb = (path) => /^\/thumb\/[A-Za-z0-9_-]{11}$/.test(path);

export function samples(duration) {
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Unknown video duration');
  const n = Math.min(5, Math.ceil(duration));
  return Array.from({ length: n }, (_, i) => (duration * (i + 0.5)) / n);
}

export function aggregate(scores) {
  if (
    !scores.length ||
    scores.some((row) => row.length !== labels.length || !row.every(Number.isFinite))
  )
    throw Error('Invalid scores');
  return labels
    .map((label, i) => ({
      label,
      share: scores.reduce((sum, row) => sum + row[i], 0) / scores.length,
    }))
    .sort((a, b) => b.share - a.share);
}

// Available with JavaScript alone if WASM, network or model memory is unavailable.
export function palette(frames) {
  const bins = new Map();
  let lum = 0,
    count = 0;
  for (const data of frames) {
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5),
        v = bins.get(key) || [0, 0, 0, 0];
      v[0] += r;
      v[1] += g;
      v[2] += b;
      v[3]++;
      bins.set(key, v);
      lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count++;
    }
  }
  if (!count) throw Error('No pixels');
  return {
    brightness: lum / (count * 255),
    colors: [...bins.values()]
      .sort((a, b) => b[3] - a[3])
      .slice(0, 5)
      .map(
        (bin) =>
          '#' +
          bin
            .slice(0, 3)
            .map((v) =>
              Math.round(v / bin[3])
                .toString(16)
                .padStart(2, '0'),
            )
            .join(''),
      ),
  };
}

// Group uploads by channel before choosing the two most recent distinct items.
// This avoids treating the order of the breakout-score table as a time axis.
export function recentByChannel(videos) {
  const seen = new Set(),
    channels = new Map();
  for (const v of [...videos].sort((a, b) => (b.published || 0) - (a.published || 0))) {
    if (!validThumb('/thumb/' + v.id) || seen.has(v.id)) continue;
    seen.add(v.id);
    const key = v.channel || v.id;
    if (!channels.has(key)) channels.set(key, []);
    const uploads = channels.get(key);
    if (uploads.length < 2) uploads.push(v);
  }
  return [...channels.values()].slice(0, 6);
}

// Exclude incomplete pairs if one thumbnail could not be loaded.
export function matchedShift(frames, scores) {
  const grouped = new Map();
  for (const [i, frame] of frames.entries()) {
    if (!frame.pair) continue;
    if (!grouped.has(frame.pair)) grouped.set(frame.pair, []);
    grouped.get(frame.pair)[frame.order] = scores[i];
  }
  const pairs = [...grouped.values()].filter((p) => p[0] && p[1]);
  if (!pairs.length) return null;
  const rank = labels
    .map((label, i) => ({
      label,
      delta: pairs.reduce((s, [latest, previous]) => s + latest[i] - previous[i], 0) / pairs.length,
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { count: pairs.length, rank };
}

function capture(media) {
  const w = media.videoWidth || media.naturalWidth,
    h = media.videoHeight || media.naturalHeight;
  if (!w || !h) throw Error('Empty media');
  const canvas = document.createElement('canvas'),
    s = Math.min(w, h);
  canvas.width = canvas.height = 224;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(media, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 224, 224);
  return {
    pixels: ctx.getImageData(0, 0, 224, 224).data,
    src: canvas.toDataURL('image/jpeg', 0.84),
  };
}

function ready(el, event, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 18000);
    function clear() {
      clearTimeout(timer);
      el.removeEventListener(event, done);
      el.removeEventListener('error', fail);
      signal.removeEventListener('abort', fail);
    }
    function done() {
      clear();
      resolve();
    }
    function fail() {
      clear();
      reject(Error('Could not decode media'));
    }
    if (signal.aborted) return fail();
    el.addEventListener(event, done);
    el.addEventListener('error', fail);
    signal.addEventListener('abort', fail);
  });
}

async function still(url, caption, signal) {
  const img = new Image();
  const promise = ready(img, 'load', signal);
  img.src = url;
  await promise;
  return { ...capture(img), caption };
}

async function localFile(file, signal) {
  const url = URL.createObjectURL(file),
    video = document.createElement('video');
  try {
    if (!file.type.startsWith('video/')) return [await still(url, file.name, signal)];
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    const loading = ready(video, 'loadeddata', signal);
    video.src = url;
    await loading;
    const result = [];
    for (const time of samples(video.duration)) {
      const seek = ready(video, 'seeked', signal);
      video.currentTime = time;
      await seek;
      result.push({ ...capture(video), caption: time.toFixed(1) + ' s' });
    }
    return result;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

const layout = `
<div class="pair equal" style="align-items:start">
 <article class="panel stack">
  <div><h2>Choose an image or video</h2><p class="sub">Files stay on your device. Videos use up to five still frames, with no audio.</p></div>
  <input type="file" aria-label="Local image or video" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime" style="width:100%;min-height:46px;cursor:pointer">
  <div data-gallery hidden></div>
  <div data-preview class="stack"></div>
  <div class="options"><button type="button" class="btn primary" data-clip disabled>Run TinyCLIP</button><button type="button" class="btn" data-reset>Clear</button></div>
  <p class="sub">First use downloads about 36 MB of model and runtime files. The center square of each frame is analyzed. You can inspect the palette without loading the model.</p>
 </article>
 <article class="panel stack">
  <div><h2>Visual themes</h2><p class="sub">TinyCLIP compares each frame with 17 English descriptions.</p></div>
  <p role="status" data-status class="sub"></p>
  <div data-result></div>
 </article>
</div>`;

export function mountMedia(root, initialURL = '', videos = []) {
  root.innerHTML = layout;
  const node = (q) => root.querySelector(q);
  const pick = node('input'),
    button = node('[data-clip]'),
    gallery = node('[data-gallery]');
  const preview = node('[data-preview]'),
    status = node('[data-status]'),
    result = node('[data-result]');
  const valid = videos.filter((v) => validThumb('/thumb/' + v.id));
  const grouped = recentByChannel(valid);
  const batch = grouped.map((list) => list[0]);
  const pairs = grouped.filter(([a, b]) => a && b && a.channel && a.published > b.published);
  let abort = new AbortController(),
    worker,
    frames = [],
    timer;
  const stop = () => {
    abort.abort();
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    frames = [];
    result.innerHTML = '';
    preview.innerHTML = '';
    button.disabled = true;
  };
  function reset() {
    stop();
    abort = new AbortController();
    status.textContent = 'Choose media, then run TinyCLIP to compare visual themes.';
  }
  function fallback() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    status.textContent =
      'TinyCLIP was unavailable. The palette and brightness shown are local pixel measurements. Retry with an updated browser and a stable connection.';
    button.disabled = !frames.length;
  }
  async function load(get, expected = 0) {
    reset();
    const signal = abort.signal;
    status.textContent = 'Preparing frames…';
    try {
      const records = await get(signal);
      if (signal.aborted) return;
      if (!records.length) throw Error('No media');
      frames = records;
      const colors = palette(frames.map((f) => f.pixels));
      const size = frames.length === 1 ? 'minmax(0,250px)' : 'minmax(85px,1fr)';
      preview.innerHTML =
        '<div style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,' +
        size +
        ')">' +
        frames
          .map(
            (f) =>
              '<img alt="' +
              esc(f.caption) +
              '" title="' +
              esc(f.caption) +
              '" style="display:block;width:100%;border-radius:8px" src="' +
              f.src +
              '">',
          )
          .join('') +
        '</div>' +
        '<div><h3>Dominant colors</h3><div style="display:flex;gap:4px;margin:10px 0">' +
        colors.colors
          .map(
            (color) =>
              '<span aria-label="' +
              color +
              '" title="' +
              color +
              '" style="flex:1;height:34px;background:' +
              color +
              ';border-radius:6px;border:1px solid #091e4218"></span>',
          )
          .join('') +
        '</div><p class="sub">Mean brightness · ' +
        pct(colors.brightness) +
        '</p></div>';
      status.textContent =
        (expected
          ? frames.length + ' of ' + expected + ' thumbnails'
          : frames.length + ' sampled frame' + (frames.length > 1 ? 's' : '')) +
        ' ready. Select Run TinyCLIP for label scores.';
      button.disabled = false;
    } catch {
      if (!signal.aborted)
        status.textContent =
          'No readable frames. Try another thumbnail or a local JPEG, PNG, MP4 or WebM file.';
    }
  }
  function show(scores) {
    const top = aggregate(scores).slice(0, 5);
    const delta = matchedShift(frames, scores);
    const changes = delta
      ? '<h3>Latest vs previous upload</h3><p class="sub">Average change in relative score · ' +
        delta.count +
        ' matched channel' +
        (delta.count > 1 ? 's' : '') +
        '</p>' +
        delta.rank
          .slice(0, 3)
          .map(
            ({ label, delta: d }) =>
              '<div class="listrow"><span>' +
              esc(label) +
              '</span><strong class="spacer" style="text-align:right">' +
              (d > 0 ? '+' : '') +
              (100 * d).toFixed(1) +
              ' pp</strong></div>',
          )
          .join('') +
        '<p class="sub">pp = percentage points. Each channel compares its two newest available thumbnails. Upload intervals vary.</p><br><h3>Overall mix</h3>'
      : frames.some((f) => f.pair)
        ? '<p class="sub">No complete thumbnail pairs were available. Showing the overall mix only.</p>'
        : '';
    result.innerHTML =
      changes +
      top
        .map(
          ({ label, share }) =>
            '<div style="margin:12px 0"><div class="spread"><span>' +
            esc(label) +
            '</span><strong>' +
            pct(share) +
            '</strong></div><div class="meter"><i style="width:' +
            pct(share) +
            '"></i></div></div>',
        )
        .join('') +
      '<p class="sub">Relative scores across these labels, averaged equally over the sample. Even weak matches receive a score. Popularity and future views are not measured here.</p>' +
      '<div style="margin-top:16px">' +
      frames
        .map((f, i) => {
          const best = aggregate([scores[i]])[0];
          return (
            '<div class="listrow"><img alt="" style="width:45px;height:45px;border-radius:6px;object-fit:cover" src="' +
            f.src +
            '"><div style="overflow-wrap:anywhere"><strong>' +
            esc(best.label) +
            ' · ' +
            pct(best.share) +
            '</strong><p class="sub">' +
            esc(f.caption) +
            '</p></div></div>'
          );
        })
        .join('') +
      '</div>';
  }
  button.onclick = () => {
    if (!frames.length || button.disabled) return;
    button.disabled = true;
    result.innerHTML = '';
    status.textContent = 'Loading TinyCLIP on this device…';
    try {
      worker ??= new Worker('/media-worker.mjs', { type: 'module' });
      const signal = abort.signal;
      worker.onerror = () => {
        if (!signal.aborted) fallback();
      };
      worker.onmessage = ({ data }) => {
        if (signal.aborted) return;
        if (data.error) return fallback();
        if (data.progress) {
          status.textContent = 'Analyzing frame ' + data.progress + ' of ' + frames.length + '…';
          return;
        }
        clearTimeout(timer);
        show(data.results);
        status.textContent =
          'Analysis complete · ' + frames.length + ' frame' + (frames.length === 1 ? '' : 's');
        button.disabled = false;
      };
      timer = setTimeout(fallback, 150000);
      worker.postMessage(frames.map((f) => f.pixels));
    } catch {
      fallback();
    }
  };
  pick.onchange = () => {
    const file = pick.files?.[0];
    if (!file) return;
    if (
      file.size > 250 * 1024 * 1024 ||
      !/^image\/(jpeg|png|webp|avif)$|^video\/(mp4|webm|quicktime)$/.test(file.type)
    ) {
      reset();
      status.textContent = 'Choose a supported image or video up to 250 MB.';
      return;
    }
    load((signal) => localFile(file, signal));
  };
  node('[data-reset]').onclick = () => {
    pick.value = '';
    reset();
  };
  if (batch.length) {
    gallery.hidden = false;
    gallery.innerHTML =
      '<h3>Current watchlist</h3><p class="sub">Compare one thumbnail per channel from the latest available feeds, including any saved records.</p><button type="button" class="btn" style="margin-top:10px">Load ' +
      batch.length +
      ' thumbnails</button>';
    if (pairs.length) {
      gallery.insertAdjacentHTML(
        'beforeend',
        ' <button type="button" class="btn" data-pairs style="margin-top:10px">Compare recent uploads</button>',
      );
      node('[data-pairs]').onclick = () => {
        pick.value = '';
        load(async (signal) => {
          const rows = await Promise.allSettled(
            pairs.flatMap((items) =>
              items.map(async (v, order) => ({
                ...(await still(
                  '/thumb/' + v.id,
                  (order === 0 ? 'Latest' : 'Previous') +
                    ' · ' +
                    new Date(v.published).toLocaleDateString() +
                    ' · ' +
                    v.title,
                  signal,
                )),
                pair: v.channel,
                order,
              })),
            ),
          );
          return rows.filter((r) => r.status === 'fulfilled').map((r) => r.value);
        }, pairs.length * 2);
      };
    }
    node('[data-gallery] button').onclick = () => {
      pick.value = '';
      load(
        async (signal) =>
          (await Promise.allSettled(batch.map((v) => still('/thumb/' + v.id, v.title, signal))))
            .filter((r) => r.status === 'fulfilled')
            .map((r) => r.value),
        batch.length,
      );
    };
  }
  reset();
  if (typeof initialURL === 'string' && validThumb(initialURL)) {
    const title = valid.find((v) => '/thumb/' + v.id === initialURL)?.title || 'YouTube thumbnail';
    load(async (signal) => [await still(initialURL, title, signal)]);
  }
  return stop;
}
