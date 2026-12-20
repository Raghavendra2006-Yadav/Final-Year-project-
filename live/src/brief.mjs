// The client always has a digest, including on devices without model support.
// Public titles stay separate from markup. Never turn model text into URLs.
const mounts = new WeakMap();
function clean(s, max) {
  return String(s ?? '')
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
function safeURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    /* Omit feeds that cannot link to a traceable source. */
  }
  return null;
}

export function digestGroups(items) {
  const bySource = new Map();
  for (const item of items) {
    if (!item) continue;
    const source = clean(item.source, 64),
      title = clean(item.title, 240),
      url = safeURL(item.url);
    if (!source || !title || !url) continue;
    if (!bySource.has(source)) {
      if (bySource.size >= 6) continue;
      bySource.set(source, []);
    }
    const rows = bySource.get(source);
    if (rows.some((r) => r.url === url || r.title.toLowerCase() === title.toLowerCase())) continue;
    rows.push({ source, title, url, metric: clean(item.metric, 100) });
  }
  return [...bySource.values()].map((rows) => ({
    first: rows[0],
    count: rows.length,
    candidates: rows
      .filter(({ title }) => {
        const letters = title.match(/\p{L}/gu) || [];
        const latin = title.match(/[a-zA-Z]/g) || [];
        return (
          latin.length > 0.85 * letters.length && /[a-zA-Z]{2,}\S*\s+\S*[a-zA-Z]{2,}/.test(title)
        );
      })
      .slice(0, 3),
  }));
}

// Matching a phrase against the exact item prevents a stray citation even if the
// response unexpectedly changes format or the worker omits a group.
export function citation(group, choice) {
  const item = group.candidates[choice?.index];
  if (
    item &&
    typeof choice.phrase === 'string' &&
    choice.phrase.trim() &&
    item.title.includes(choice.phrase)
  ) {
    return { ...item, phrase: choice.phrase };
  }
  return { ...group.first, phrase: null };
}

// A portable text brief keeps the same source, unit and URL as the UI.
export function digestText(rows) {
  return (
    [
      'TrendLens | Feed highlights',
      rows.some((r) => r.phrase)
        ? 'FLAN-T5 topic selections and original headlines'
        : 'Original source headlines',
      ...rows.map((row) =>
        [
          row.source + (row.metric ? ' · ' + row.metric : ''),
          row.phrase ? 'Topic phrase “' + row.phrase + '”' : '',
          row.title,
          row.url,
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    ].join('\n\n') + '\n'
  );
}

function element(tag, style, text) {
  const e = document.createElement(tag);
  if (style) e.className = style;
  if (text != null) e.textContent = text;
  return e;
}
export function mountBrief(root, items) {
  mounts.get(root)?.();
  const groups = digestGroups(items);
  const panel = element('article', 'panel');
  panel.style.overflowWrap = 'anywhere';
  root.replaceChildren(panel);
  if (!groups.length) {
    panel.append(
      element('p', 'sub', 'No headlines with source links yet. Refresh the feeds to try again.'),
    );
    return () => {};
  }
  const eligible = groups.some((g) => g.candidates.length);
  const total = groups.reduce((s, g) => s + g.count, 0);
  const heading = element('div', 'spread');
  heading.style.flexWrap = 'wrap';
  const label = element('span', 'chip', 'Source digest');
  heading.append(element('h2', null, 'Feed highlights'), label);
  const intro = element(
    'p',
    'sub',
    total +
      ' linked ' +
      (total === 1 ? 'item' : 'items') +
      ' across ' +
      groups.length +
      ' ' +
      (groups.length === 1 ? 'source' : 'sources') +
      '. One selection per source. Counts use different units.',
  );
  intro.style.margin = '6px 0';
  const output = element('div');
  const controls = element('div', 'options');
  controls.style.marginTop = '12px';
  const generate = element('button', 'btn primary', 'Generate AI brief');
  const download = element('button', 'btn', 'Save brief');
  let current = [];
  download.onclick = () => {
    const url = URL.createObjectURL(
      new Blob([digestText(current)], { type: 'text/plain;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'trendlens-brief.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const cancel = element('button', 'btn', 'Cancel');
  const status = element('p', 'sub');
  status.setAttribute('role', 'status');
  status.style.marginTop = '10px';
  const detail = element(
    'p',
    'sub',
    eligible
      ? 'FLAN-T5 runs on this device. First use downloads about 120 MB including the runtime. It selects topic phrases from up to three English headlines per source. Check the original titles for context.'
      : 'This selection has no English headlines suitable for FLAN-T5. The original items are shown.',
  );
  detail.style.marginTop = '10px';
  panel.append(heading, intro, output);
  if (eligible) controls.append(generate);
  controls.append(download);
  panel.append(controls);
  panel.append(detail, status);
  function render(choices = []) {
    output.replaceChildren();
    const rows = groups.map((g, i) => citation(g, choices[i]));
    current = rows;
    const selected = rows.filter((row) => row.phrase);
    for (const row of rows) {
      const line = element('div', 'listrow');
      const col = element('div');
      const meta = element('div', 'sub', [row.source, row.metric].filter(Boolean).join(' · '));
      const anchor = element('a', null, row.title);
      anchor.href = row.url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      col.append(meta);
      if (row.phrase) {
        const phrase = element('h3', null, row.phrase);
        phrase.style.margin = '4px 0';
        anchor.style.cssText = 'font-size:.91rem;color:var(--blue);font-weight:500';
        col.append(phrase);
      }
      col.append(anchor);
      line.append(col);
      if (choices.length)
        line.append(
          element('span', row.phrase ? 'chip green' : 'chip', row.phrase ? 'AI topic' : 'Original'),
        );
      output.append(line);
    }
    label.textContent = selected.length ? 'FLAN-T5 · local' : 'Source digest';
    return selected.length;
  }
  render();
  let worker = null,
    timer = null;
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    cancel.remove();
    generate.disabled = false;
    download.disabled = false;
  }
  function unavailable() {
    stop();
    status.textContent =
      'The model could not load or run on this device. Source highlights are still available.';
  }
  cancel.onclick = () => {
    stop();
    status.textContent = 'Stopped. You can still open the original headlines.';
  };
  generate.onclick = () => {
    if (worker) return;
    generate.disabled = true;
    download.disabled = true;
    controls.append(cancel);
    status.textContent = 'Loading the local language model…';
    try {
      const running = new Worker('/brief-worker.mjs', { type: 'module' });
      worker = running;
      timer = setTimeout(unavailable, 180000);
      running.onerror = running.onmessageerror = unavailable;
      running.onmessage = ({ data }) => {
        if (running !== worker) return;
        if (data?.progress) {
          status.textContent = data.progress;
          return;
        }
        if (!Array.isArray(data?.summaries)) {
          unavailable();
          return;
        }
        stop();
        const count = render(data.summaries);
        status.textContent = count
          ? 'Topic phrases selected for ' +
            count +
            ' of ' +
            groups.length +
            ' sources. Each phrase is quoted from its linked title.'
          : 'No matching topic phrases. Showing original headlines.';
        if (count) generate.textContent = 'Regenerate brief';
      };
      running.postMessage({
        groups: groups.map((group) => group.candidates.map((row) => row.title)),
      });
    } catch {
      unavailable();
    }
  };
  mounts.set(root, stop);
  return stop;
}
