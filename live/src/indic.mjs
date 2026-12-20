// Shared training / browser feature extraction. Only the hashed weights are shipped.
const words = (s) => new Set(s.normalize('NFC').split(' '));
const pos = words(
  'acha accha achcha achha aacha achchha acchha achi acchi achchi achhi ache acche achhe badhiya badiya badia mast zabardast jabardast shandar shaandar lajawaab lajawab pasand pyar pyaar kamal kamaal khushi khush bahutbadhiya shukriya dhanyavad dhanyavaad gazab gajab maza majaa maja majedar mazedar sahi behtareen behatar behtar badiyaa dilse kamaal खूबसूरत अच्छा अच्छी अच्छे बढ़िया बढिया बढ़िया शानदार अद्भुत मजेदार मज़ेदार पसंद पसन्द बेहतरीन खुशी खुश प्यार मजा मज़ा कमाल मस्त सही धन्यवाद बहुतअच्छा जबरदस्त ज़बरदस्त शानदार सफल बेहतरीन बेहतर लाजवाब सुखद great love loved awesome fantastic brilliant beautiful wonderful best nice happy superb amazing perfect helpful good useful excellent glad fun lovely impressive thanks',
);
const neg = words(
  'bura buraa buri bure bekar bekaar kharab kharaab bakwas bakwaas bakvas bakvaas ghatiya ghatiyaa vahiyaat bekar wahiyat faltu faaltu barbaad barbad dukh dukhi gussa pareshaan pareshan takleef nirash nafrat nafrath dard mushkil pareshani घटिया बुरा बुरी बुरे बेकार बकवास खराब ख़राब गंदा बर्बाद नफरत नफ़रत दुख दुःख दुखी नाखुश गुस्सा निराश निराशाजनक बेवकूफ परेशान महंगा परेशानी तकलीफ विफल असफल बेकार गलत pathetic bad awful hate hated terrible worst useless boring disgusting angry sad disappointed disappointing horrible poor waste broken scam annoying frustrating',
);
const deny = words(
  'nahi nahin nhi na ni nai nahii mat nahin nahiin nahiin no not never dont didnt नहीं नही ना मत बिल्कुलनहीं',
);
const route = words(
  'hai hain hoon hun kya bhai mujhe muje maine mera meri mere tha thi theek yaar aap tum isko kaise bahut bohot bhot bahot bilkul ye yeh aaj kal abhi chahiye lagta laga lagi karo raha rahi mujko kaafi sach logon hamara lekin bahut hiya hamesha milkar chalega',
);
const english = words(
  'no not never dont didnt great love loved awesome fantastic brilliant beautiful wonderful best nice happy superb amazing perfect helpful good useful excellent glad fun lovely impressive thanks pathetic bad awful hate hated terrible worst useless boring disgusting angry sad disappointed disappointing horrible poor waste broken scam annoying frustrating',
);
function normalize(text) {
  return String(text)
    .normalize('NFC')
    .toLowerCase()
    .replace(/https?:\/\/\S+|@\s*\w+/gu, ' ')
    .replace(/[’']/gu, '')
    .replace(/([a-z])\1{2,}/gu, '$1$1')
    .replace(/\d+/gu, '0');
}
export function isIndic(text) {
  const s = normalize(text);
  return (
    /[\u0900-\u097f]/u.test(s) ||
    (s.match(/[a-z]+/gu) || []).some(
      (w) => route.has(w) || (!english.has(w) && (pos.has(w) || neg.has(w) || deny.has(w))),
    )
  );
}
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function indicFeatures(text) {
  const fs = new Set();
  let valence = 0;
  const fragments = normalize(text).split(/[.;,!?।\n]+|\b(?:but|lekin|par)\b/gu);
  for (const part of fragments) {
    const ts = part.match(/[a-z\u0900-\u0963\u0970-\u097f0]+|[\p{Extended_Pictographic}]/gu) || [];
    let last = '';
    for (let i = 0; i < ts.length; i++) {
      const w = ts[i];
      const v = pos.has(w) ? 1 : neg.has(w) ? -1 : 0;
      const flip = v && [ts[i - 2], ts[i - 1], ts[i + 1], ts[i + 2]].some((t) => deny.has(t));
      valence += flip ? -v : v;
      if (flip) {
        // Avoid evidence from the unnegated stem in this short window.
        fs.add(hash('!' + w));
        last = '';
        continue;
      }
      fs.add(hash('w' + w));
      if (last) fs.add(hash(last + ' ' + w));
      last = w;
      const z = '^' + w + '$';
      if (w.length >= 3)
        for (const k of [3, 4])
          for (let j = 0; j + k <= z.length; j++) fs.add(hash('c' + z.slice(j, j + k)));
    }
  }
  if (valence) fs.add(hash(valence > 0 ? '+' : '-'));
  return [...fs];
}

const cache = new WeakMap();
function unpack(m) {
  if (cache.has(m)) return cache.get(m);
  const data = new DataView(Uint8Array.from(atob(m.weights), (s) => s.charCodeAt(0)).buffer);
  const lookup = new Map();
  for (let off = 0; off < data.byteLength; off += 8) {
    lookup.set(data.getUint32(off, true), [
      data.getUint8(off + 4) * m.idfScale,
      ...[5, 6, 7].map((i) => data.getInt8(off + i) * m.scale),
    ]);
  }
  cache.set(m, lookup);
  return lookup;
}
export function indicPredict(text, model) {
  const lookup = unpack(model),
    sums = [0, 0, 0];
  let norm = 0;
  const features = indicFeatures(text);
  for (const feature of features) {
    const entry = lookup.get(feature);
    if (!entry) continue;
    norm += entry[0] ** 2;
    for (let j = 0; j < 3; j++) sums[j] += entry[0] * entry[1 + j];
  }
  const logits = sums.map((s, i) => s / (Math.sqrt(norm) || 1) + model.bias[i]);
  // The corpus contains long posts. Short, explicit opinions get a bounded
  // dictionary prior to counteract incidental topic or grammar signals.
  const count = (normalize(text).match(/[a-z\u0900-\u0963\u0970-\u097f0]+/gu) || []).length;
  if (count <= 12) {
    if (features.includes(hash('+'))) logits[1] += 2.1;
    else if (features.includes(hash('-'))) logits[2] += 2.1;
    else logits[0] += 0.8;
  }
  const exp = logits.map((s) => Math.exp(s - Math.max(...logits))),
    total = exp.reduce((a, b) => a + b);
  const p = exp.map((s) => s / total);
  const confidence = Math.max(...p);
  return {
    label: model.labels[p.indexOf(confidence)],
    confidence,
    neutral: p[0],
    positive: p[1],
    negative: p[2],
  };
}
