import {channels} from './core.mjs';

// The same taxonomy, thresholds and exclusions run on the device and in the scheduled Worker.
export const topics = {
  food: ['Food', {
    'Street food':'street food|streetfood|street foods|street vendor|chaat|phuchka|golgappa|pani puri|momos|rolls|चाट|गोलगप्पे|ফুচকা',
    'Recipes':'recipes|recipe|cooking|kitchen|food recipes|cooking tips|cook with me|fish fry|chicken curry|biryani|biriyani|paneer|pasta|baking|curry|dosa|masala|thali|खाना|बिरयानी|रेसिपी|सब्जी|রান্না|বিরিয়ানি',
    'Food reviews':'restaurant|restaurants|food review|food tour|food vlog|buffet|food challenge|dhaba|cafe|foodie|ढाबा|स्ट्रीट फूड|restaurant review|taste test|tasting menu|food tasting|food blogger',
  },'Try a local version and show the cost, portions and your verdict.'],
  travel: ['Travel', {
    'Budget trips':'budget travel|budget trip|budget tour|budget travelling|hostel|cheap flights|train journey|backpacking|backpacker|बजट ट्रिप',
    'Adventure':'hiking|trekking|trek|camping|adventure|expedition|mountaineering|ट्रेक',
    'Destinations':'travel|traveling|travelling|trip|tourism|tourist|travel vlog|roadtrip|road trip|itinerary|vacation|dubai|kashmir|goa|manali|ladakh|airport|resort|village tour|यात्रा|घूमने|सफर|ভ্রমণ',
  },'Plan a one-day route with transport, timings and a realistic budget.'],
  entertainment: ['Entertainment', {
    'Films & trailers':'movie|movies|official trailer|official teaser|film|web series|cinema|netflix|box office|bollywood|tollywood|फिल्म|मूवी|ট্রেলার',
    'Comedy':'comedy|sketch|funny|sitcom|stand up|standup|कॉमेडी',
    'Celebrities':'celebrity|actor|actress|paparazzi|red carpet|srk|सलमान खान',
  },'Break down three details fans may have missed, in your own words.'],
  tech: ['Technology', {
    'AI':'ai|artificial intelligence|machine learning|deep learning|gemini|chatgpt|llm|openai|claude|anthropic|llama|chatbot|एआई',
    'Gadgets':'mobile|phone|iphone|android|smartphone|smartphones|laptop|laptops|tablet|oneplus|motorola|realme|macbook|ipad|unboxing|pixel|samsung|फोन|मोबाइल',
    'Coding':'coding|web development|programming|javascript|python|java|github|linux|developer|software|reactjs|कोडिंग',
  },'Test one claim in a short practical demo and share the results.'],
  gaming: ['Gaming', {
    'BGMI & shooters':'bgmi|pubg|free fire|freefire|freefireindia|valorant|fortnite|call of duty|warzone|chicken dinner|solo vs squad|esports',
    'Open world':'gta|gta5|gta6|gta v|minecraft|roblox|grand theft auto',
    'Gameplay':'gameplay|gaming|gamer|playthrough|speedrun|horror game|moba|multiplayer|livestream gaming|गेमिंग',
  },'Record a challenge run and explain the move that changed the outcome.'],
  education: ['Education', {
    'Entrance exams':'jee|neet|upsc|ssc|gate exam|board exams|exam|exams|pyq|परीक्षा|नीट|पढ़ाई',
    'Science':'science|physics|chemistry|astronomy|telescope|oxygen|quantum mechanics|solar system|rocket|biology|nasa|spacewalk|astronomy|experiment|spacecraft|विज्ञान',
    'Study skills':'study|study plan|revision|maths|mathematics|lecture|syllabus|class 10|class 12|पाठ्यक्रम',
  },'Explain the concept with one solved example and a practice question.'],
  fitness: ['Fitness', {
    'Training':'workout|gym|exercises|exercise|fitness|abs|biceps|cardio|bodybuilding|muscle|weightlifting|squats|deadlift|एक्सरसाइज',
    'Yoga':'yoga|asanas|meditation|pranayama|योग|प्राणायाम',
    'Nutrition':'nutrition|diet|protein|supplements|healthy habits|पोषण',
  },'Show a beginner-friendly routine and explain what you changed over time.'],
  finance: ['Finance', {
    'Markets':'stock market|demat|ipo|stocks|nifty|sensex|trading|market outlook|share market|शेयर बाजार',
    'Banking':'banking|bank|upi|credit card|debit card|rbi|loan|बैंक',
    'Personal finance':'mutual fund|mutual funds|investing|investments|sip|saving money|income tax|insurance|finance|निवेश',
  },'Explain the key terms using a fictional budget and a worked example.'],
  fashion: ['Fashion', {
    'Style':'outfit|outfits|ootd|fashion|runway|saree|styling|clothing|wardrobe|फैशन|साड़ी',
    'Beauty':'makeup|beauty|makeover|lipstick|glam|मेकअप',
    'Skin & hair':'skincare|skin care|haircare|hairstyle|hair routine',
  },'Recreate a look at two price points and compare the results.'],
  sports: ['Sports', {
    'Cricket':'cricket|ipl|ipl2027|bcci|odi|t20|t20i|ashes|cricbuzz|cricket highlights|test century|ipl auction|batting|bowling|fast bowler|test match|wtc|wicket|क्रिकेट|आईपीएल|ক্রিকেট',
    'Football':'football|soccer|premier league|fifa|uefa|goals|फुटबॉल',
    'Other sports':'badminton|tennis|olympics|nba|basketball|kabaddi|sports|खेल',
  },'Use three match statistics to explain a turning point.'],
  auto: ['Automobiles', {
    'Cars':'car|cars|suv|hatchback|sedan|autocar|test drive|drag race|कार',
    'Bikes':'bike|bikes|motorcycle|scooter|superbike|बाइक',
    'Electric vehicles':'electric vehicle|ev|electric car|electric scooter|इलेक्ट्रिक कार',
  },'Compare ownership costs and practical trade-offs for first-time buyers.'],
  news: ['News', {
    'Politics':'election|elections|politics|parliament|minister|चुनाव|संसद|राजनीति',
    'India':'breaking news|national news|india news|ताजा खबर|बड़ी खबर|समाचार',
    'World':'world news|diplomacy|geopolitics|united nations|international news|विदेश',
  },'Build a short timeline and verify each claim against primary sources.'],
  music: ['Music', {
    'Songs':'song|songs|music|lyrical|lyrics|music video|official audio|unplugged|acoustic|soundtrack|गाना|गीत|গান',
    'Dance':'dance|choreography|dancer|डांस',
    'Remixes':'remix|dj mix|mashup|lofi|lo fi|रीमिक्स',
  },'Discuss the production choices and demonstrate a technique with original audio.'],
  business: ['Business', {
    'Startups':'startup|startups|founder|entrepreneur|entrepreneurship|shark tank|pitch|funding|स्टार्टअप',
    'Marketing':'marketing|branding|advertising|brand strategy|मार्केटिंग',
    'Companies':'business|acquisition|supply chain|manufacturing|ceo|revenue|बिजनेस|व्यापार',
  },'Explain who the customer is and how the business makes money.'],
  lifestyle: ['Lifestyle', {
    'Daily vlogs':'daily vlog|vlog|vlogs|a day in my life|morning routine|lifestyle|दिनचर्या',
    'Family':'family vlog|family time|birthday|parenting|परिवार|जन्मदिन',
    'Home':'room tour|home decor|home tour|house tour|organization|home makeover|घर की सजावट',
  },'Film a day in your routine and share one change that helped you.'],
};
const normalizeText=s=>' '+String(s??'').normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()+' ';
const phraseMap=new Map();
for(const [category,[,subs]] of Object.entries(topics)){
  for(const [sub,phrases] of Object.entries(subs))for(const phrase of phrases.split('|'))
    phraseMap.set(normalizeText(phrase).trim(),{category,sub});
}
function cues(s){
  const words=normalizeText(s).trim().split(' '), found=[];
  for(let i=0;i<words.length;i++)for(let n=Math.min(5,words.length-i);n;n--){
    const phrase=words.slice(i,i+n).join(' '), match=phraseMap.get(phrase);
    if(match){found.push({...match,phrase});i+=n-1;break}
  }
  return found;
}
// Use locations as evidence only in travel contexts. A country name in a news
// headline or a cricket result should never generate a destination alert.
const travelPlaces = [
  'tibet','himalayas','ladakh','spiti','manali','shimla','goa','kerala','kashmir',
  'sikkim','darjeeling','meghalaya','gangtok','shillong','sundarbans','kolkata','digha',
  'puri','varanasi','prayagraj','jaipur','udaipur','delhi','mumbai','andaman','lakshadweep',
  'agra','rishikesh','kedarnath','ooty','coorg','munnar','kutch','bhutan','nepal','sri lanka',
  'thailand','vietnam','bali','maldives','china','japan','singapore','dubai','costa rica',
  'spain','italy','portugal','france','norway','iceland','switzerland','london','paris','tokyo',
  'peru','brazil','indonesia','malaysia','canada','mexico','egypt','turkey','georgia','morocco',
  'south africa','australia','new zealand','कश्मीर','तिब्बत','मनाली','गोवा','दार्जिलिंग','দার্জিলিং','দিঘা'
];
function travelCue(title,prior){
  const text=normalizeText(title);
  const context=prior==='travel'||(!prior&&/ (?:visiting|exploring|explore|backpacking|visited|trip to|travelling to|days in|reached|ghumne|pohoch gaye|घूमने|पहुँचे) /.test(text));
  if(!context)return null;
  const adventure=['volcanoes','volcano','rainforests','rainforest','jungle trek','base camp','mountains','wilderness','scuba diving','safari','glacier','kayaking','snow trek','पर्वत'].find(w=>text.includes(' '+w+' '));
  if(adventure)return {category:'travel',sub:'Adventure',phrase:adventure};
  const place=travelPlaces.find(w=>text.includes(' '+w+' '));
  return place?{category:'travel',sub:'Destinations',phrase:place}:null;
}
export function classifyVideo({channel,title,summary}){
  const prior=channels[channel]?.[2], hits=cues(title);
  const game=hits.find(h=>h.category==='gaming');
  // Mixed news or game titles can contain incidental food, trips and vehicles.
  let best=game&&(!prior||prior==='gaming'||game.sub!=='Gameplay')?game:null;
  if(!best&&prior)best=hits.find(h=>h.category===prior);
  if(!best&&prior!=='gaming')best=hits.find(h=>['street food','travel vlog','food tour','budget trip','official trailer','movie trailer','chicken curry','makeup tutorial','music video'].includes(h.phrase));
  if(!best&&(!prior||prior==='lifestyle'||prior==='news'||prior==='business')){
    best=hits.find(h=>h.phrase.includes(' ')||!prior);
  }
  if(!best)best=travelCue(title,prior);
  if(!best&&prior)best=cues(summary).find(h=>h.category===prior);
  if(!best&&prior==='travel')best=travelCue(summary,prior);
  if(!best&&!prior)best=cues(summary)[0];
  const literal=!prior?Object.entries(topics).find(([,v])=>v[0].toLowerCase()===normalizeText(title).trim())?.[0]:'';
  const category=best?.category||prior||literal||'';
  return {category,sub:best?.sub||'',reason:best?.phrase|| (prior?'Channel focus':literal?'Category name':'Unclassified')};
}
export function cleanProfile(raw={}){
  const valid=(a,fn,n)=>Array.isArray(a)?[...new Set(a.filter(x=>typeof x==='string'&&fn(x)))].slice(-n):[];
  const cats=valid(raw?.cats,c=>Object.hasOwn(topics,c),15);
  const subs=valid(raw?.subs,s=>cats.some(c=>Object.hasOwn(topics[c][1],s)),45);
  const ids=x=>valid(x,k=>/^[\w-]{11}$/.test(k),100);
  return {cats,subs,minimum:[0,30,50,70,90].includes(raw?.minimum)?raw.minimum:0,
    muted:valid(raw?.muted,k=>Object.hasOwn(channels,k),50),hidden:ids(raw?.hidden),liked:ids(raw?.liked),
    boosts:valid(raw?.boosts,k=>Object.hasOwn(channels,k),50),paused:raw?.paused===true};
}
export function fitsProfile(v,p){
  if(!p.cats.includes(v.category)||p.muted.includes(v.channel)||p.hidden.includes(v.id))return false;
  const chosen=p.subs.filter(s=>Object.hasOwn(topics[v.category][1],s));
  return !chosen.length||chosen.includes(v.sub);
}
export function alertEligible(v,p,now=Date.now()){
  return !p.paused&&fitsProfile(v,p)&&v.source==='live'&&v.at<=now+60000&&now-v.at<600000&&
    v.at>=v.published&&now-v.published<=72*36e5&&
    (!p.minimum||(Number.isFinite(v.pred?.score)&&100*v.pred.score>=p.minimum));
}
export function recommendations(videos,p,now=Date.now()){
  const rank=v=>(v.source==='live'&&now-v.at<600000?2:0)+
    .50*(v.pred?.score??0)+.30*Math.exp(-Math.max(0,now-v.published)/(36e5*36))+
    .1*Math.min(1,Math.log1p(v.speed??0)/12)+
    .15*Number(p.boosts.includes(v.channel))+.2*Number(p.liked.includes(v.id))+(v.affinity||0);
  const matches=videos.filter(v=>fitsProfile(v,p)).map(v=>({...v,rank:rank(v)})).sort((a,b)=>b.rank-a.rank||b.published-a.published);
  const repeated=new Set();
  return matches.filter(v=>!repeated.has(v.id)&&repeated.add(v.id));
}
export function categoryForecast(videos,cat){
  const sample=videos.filter(v=>v.category===cat&&v.source==='live');
  const scored=sample.filter(v=>Number.isFinite(v.pred?.score));
  const moving=sample.filter(v=>Number.isFinite(v.speed));
  return {count:sample.length,scored:scored.length,expected:scored.length?scored.reduce((n,v)=>n+v.pred.score,0):null,
    speed:moving.length?moving.reduce((n,v)=>n+v.speed,0):null,observed:moving.length};
}
export function creatorAlerts(videos,p,now=Date.now()){
  return recommendations(videos,p,now).filter(v=>alertEligible(v,p,now)).map(v=>({
    id:v.id,title:v.title,url:'https://www.youtube.com/watch?v='+v.id,source:'YouTube',
    metric:[topics[v.category][0],v.sub,channels[v.channel][1],v.pred?Math.round(v.pred.score*100)+'% breakout score':'Recent upload'].filter(Boolean).join(' · '),
    status:v.source,at:v.at,score:v.pred?.score,category:v.category
  }));
}

// Compare like-for-like observations. Saved records never enter the topic summary.
export function topicSummary(videos,now=Date.now()){
  const groups=new Map();
  for(const v of videos){
    if(!v.sub||v.source!=='live'||now-v.at>=600000||now-v.published>72*36e5)continue;
    if(!groups.has(v.sub))groups.set(v.sub,[]);
    groups.get(v.sub).push(v);
  }
  return Array.from(groups,([sub,items])=>{
    const category=items[0].category;
    const summary=categoryForecast(items,category);
    return {sub,category,...summary,channels:new Set(items.map(v=>v.channel)).size,
      top:items.reduce((a,b)=>(b.pred?.score??-1)>(a.pred?.score??-1)?b:a)};
  }).sort((a,b)=>(b.expected??-1)-(a.expected??-1)||(b.speed??0)-(a.speed??0)||b.count-a.count);
}
