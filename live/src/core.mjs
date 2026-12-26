// All feed endpoints are fixed. No user-supplied URLs are requested.
export const channels = {
  fireship: ['UCsBjURrPoezykLs9EqgamOA', 'Fireship', 'tech'],
  tech: ['UCOhHO2ICt0ti9KAh-QHvttQ', 'Technical Guruji', 'tech'],
  google: ['UC_x5XG1OV2P6uZZ5FSM9Ttw', 'Google for Developers', 'tech'],
  mkbhd: ['UCBJycsmduvYEL83R_U4JriQ', 'Marques Brownlee', 'tech'],
  android: ['UCVHFbqXqoYvEWM1Ddxl0QDg', 'Android Developers', 'tech'],
  ted: ['UCsooa4yRKGN_zEE8iknghZA', 'TED-Ed', 'education'],
  veritasium: ['UCHnyfMqiRRG1u-2MsSQLbXA', 'Veritasium', 'education'],
  ndtv: ['UCZFMm1mMw0F81Z37aaEzTUA', 'NDTV', 'news'],
  cnbc: ['UCvJJ_dzjViJCoLf5uKUTwoA', 'CNBC', 'finance'],
  nasa: ['UCLA_DiR1FfKNvjuUpBHmylQ', 'NASA', 'education'],
  aaj: ['UCt4t-jeY85JegMlZ-E5UWtA', 'Aaj Tak', 'news'],
  india: ['UCOF23vGxkbhN4wl7ROrgXsA', 'Goldmines Bollywood', 'entertainment'],
  foodie: ["UCMfyiLGzptAStxYf7GEIQYQ", "Foodie Incarnate", "food"],
  kabita: ["UCChqsCRFePrP2X897iQkyAA", "Kabita's Kitchen", "food"],
  village: ["UCk3JZr7eS3pg5AGEvBdEvFg", "Village Cooking Channel", "food"],
  drew: ["UC0Ize0RLIbGdH5x4wI45G-A", "Drew Binsky", "travel"],
  monkey: ["UCbuj4kbjP05NLiWUbpSuBPw", "Monkey Magic", "travel"],
  abrar: ["UCf1XIplYiqNv9baGsFHwPPQ", "WildLens by Abrar", "travel"],
  netflix: ["UCZSNzBgFub_WWil6TOTYwAg", "Netflix India", "entertainment"],
  total: ["UC5c9VlYTSvBSCaoMu_GI6gQ", "Total Gaming", "gaming"],
  insaan: ["UCFwKgzKe-EdTz83r6wzhmOw", "Live Insaan", "gaming"],
  dynamo: ["UCqNH56x9g4QYVpzmWTzqVYg", "Dynamo Gaming", "gaming"],
  pw: ["UCiGyWN6DEbnj2alu7iapuKQ", "Physics Wallah - Alakh Pandey", "education"],
  fit: ["UCYC6Vcczj8v-Y5OgpEJTFBw", "Fit Tuber", "fitness"],
  adriene: ["UCFKE7WVJfvaHW5q283SxchA", "Yoga With Adriene", "fitness"],
  rachana: ["UCe3qdG0A_gr-sEdat5y2twQ", "CA Rachana Phadke Ranade", "finance"],
  pranjal: ["UCwAdQUuPT6laN-AQR17fe1g", "Pranjal Kamra", "finance"],
  nykaa: ["UCoaH2UtB1PsV7av17woV1BA", "Nykaa", "fashion"],
  vogue: ["UCRXiA3h1no_PFkb1JCP0yMA", "Vogue", "fashion"],
  star: ["UCmqfX0S3x0I3uwLkPdpX03w", "Star Sports", "sports"],
  cricbuzz: ["UCSRQXk5yErn4e14vN76upOw", "Cricbuzz", "sports"],
  autocar: ["UCjWs7BxyjO5SLqevxSmp4vQ", "Autocar India", "auto"],
  powerdrift: ["UCMDV6J2hWXet7ZCfgrXGgeg", "PowerDrift", "auto"],
  tseries: ["UCq-Fj5jknLsUf-MWSy4_brA", "T-Series", "music"],
  sony: ["UC56gTxNs4f9xZ7Pa2i5xNzg", "Sony Music India", "music"],
  shark: ["UC6vd-JCD7Z_FuF8N5LTydPA", "Shark Tank India", "business"],
  insider: ["UCcyq283he07B7_KUX07mmtA", "Business Insider", "business"],
  sourav: ["UCjvgGbPPn-FgYeguc5nxG4A", "Sourav Joshi Vlogs", "lifestyle"],
  flying: ["UCNSdjX4ry9fICqeObdZPAZQ", "Flying Beast", "lifestyle"],
};
export const feeds = {
  mastodon: 'https://mastodon.social/api/v1/trends/tags?limit=24',
  bluesky: 'https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25',
  hn: 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40',
  ...Object.fromEntries(
    Object.entries(channels).map(([key, [id]]) => [
      key,
      'https://www.youtube.com/feeds/videos.xml?channel_id=' + id,
    ]),
  ),
};
export const modelBase =
  'https://huggingface.co/M-FAC/bert-tiny-finetuned-sst2/resolve/41ad6709ec46b414749b37daf49cf5ca1c7dba7c/';
const plain = (v) =>
  String(v ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, 240);
const count = (n) => (Number.isSafeInteger(+n) && +n >= 0 ? +n : 0);
function unescapeXML(t) {
  const named = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" };
  return plain(
    t.replace(/&(amp|lt|gt|apos|quot|#\d+|#x[\da-f]+);/gi, (_, k) => {
      if (k[0] !== '#') return named[k] || '';
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }),
  );
}
export function parseFeed(key, body, at) {
  if (Object.hasOwn(channels, key)) {
    const rows = [];
    for (const s of body.split('<entry>').slice(1, 16)) {
      const id = s.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
      const short=/<link\b[^>]*\bhref="https:\/\/www\.youtube\.com\/shorts\//.test(s);
      const title = unescapeXML(s.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
      const summary = unescapeXML(s.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || '').split(/https?:\/\//)[0].trim().slice(0,160);
      const published = Date.parse(s.match(/<published>([^<]+)<\/published>/)?.[1]);
      const views = s.match(/<media:statistics\b[^>]*\bviews="(\d+)"/)?.[1];
      const ratings=s.match(/<media:starRating\b[^>]*\bcount="(\d+)"/)?.[1];
      if (id && title && views != null && Number.isFinite(published) && published <= at)
        rows.push({ id, title, ...(short?{short}:{}), ...(summary?{summary}:{}), channel: key, published, views: count(views), ...(ratings==null?{}:{ratings:count(ratings)}) });
    }
    return rows;
  }
  const data = JSON.parse(body);
  if (key === 'mastodon')
    return data
      .slice(0, 24)
      .map((t) => ({
        name: plain(t.name),
        history: t.history
          .map((h) => ({
            day: count(h.day) * 1000,
            uses: count(h.uses),
            accounts: count(h.accounts),
          }))
          .filter((h) => h.day > 0)
          .sort((a, b) => a.day - b.day)
          .slice(-7),
      }))
      .filter((t) => t.name && t.history.length > 1);
  if (key === 'bluesky')
    return data.trends
      .slice(0, 25)
      .map((t) => ({
        title: plain(t.displayName),
        posts: count(t.postCount),
        category: plain(t.category),
        start: Date.parse(t.startedAt) || null,
      }))
      .filter((t) => t.title);
  if (key === 'hn')
    return data.hits
      .slice(0, 40)
      .map((t) => ({
        id: plain(t.objectID),
        title: plain(t.title),
        points: count(t.points),
        comments: count(t.num_comments),
        start: count(t.created_at_i) * 1000,
      }))
      .filter((t) => t.title && /^\d+$/.test(t.id));
  throw Error('Unknown source');
}

// A probability from a selected historical population is displayed as a score.
export function breakout(model, views, hours) {
  if (!Number.isFinite(views) || views <= 0 || !Number.isFinite(hours) || hours < 1 || hours > 336)
    return null;
  const values = [hours, views, views / hours];
  if (values.some((v, i) => v < model.support.low[i] || v > model.support.high[i])) return null;
  const effects = values.map(
    (v, i) => ((Math.log1p(v) - model.mean[i]) / model.scale[i]) * model.coefficients[i],
  );
  const z = effects.reduce((a, b) => a + b, model.intercept);
  return { effects, score: 1 / (1 + Math.exp(-z)), goal: Math.ceil(views * 1.5), hours };
}

export function tagStats(tag) {
  const last = tag.history.at(-1),
    prev = tag.history.at(-2);
  const change = prev.uses ? 100 * (last.uses / prev.uses - 1) : null;
  const state =
    change == null
      ? last.uses
        ? 'New activity'
        : 'Flat'
      : change > 20
        ? 'Rising'
        : change < -20
          ? 'Falling'
          : 'Steady';
  return { ...tag, ...last, change, state };
}

export function csv(rows) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const clean = (v) => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^\s*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return [keys, ...rows.map((r) => keys.map((k) => r[k]))]
    .map((r) => r.map(clean).join(','))
    .join('\r\n');
}
