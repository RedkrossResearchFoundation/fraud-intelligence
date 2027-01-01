// The fraud assessment behind the help page. No AI: the same answers always give the same advice.
// It takes what a person ticked and wrote, works out which kind of fraud it is, what is at risk and what to do first,
// and writes the words for the 1930 call and the complaint. Nothing is stored.
import { SITUATIONS, QUESTIONS, LANGS, say } from '../public/help-text.js';
import { CARE } from './help-faq.js';
import { STEPS, WAYS, LEVELS, EXPOSED, WHY, URGENCY, DONT, KEEP, RULES, NEW_RULE_FROM } from './help-steps.js';
import { analyse } from './engine.js';
import { extractEntities, parseAmount, redactCase } from './entities.js';
import { suggestType, draftComplaint, draftBankLetter, draftHoldLetter } from './playbooks.js';
import { patternByKey, studyOfPattern, solvesOf } from './matrix.js';

export const TEXT_MAX = 4000;
export const cleanLang = v => (LANGS.includes(v) ? v : 'en');
export const situationByKey = new Map(SITUATIONS.map(s => [s.key, s]));

// ---- Reading a person's own words -------------------------------------------------------------------------------
// Words that say someone may be thinking of ending their life. The answer to these is fixed and written by hand; it never comes from a model.
const CRISIS = [
  /\b(suicid\w*|kill(ing)? myself|end(ing)? (my|this) life|take my (own )?life|(don'?t|do not|dont) want to (live|be alive)|want to die|better off dead|no reason to live|hang myself|self[- ]?harm)\b/i,
  /\b(khud ?kushi|aatma ?hatya|atma ?hatya|mar (jaun|jau|jaaun|jana|jaana)\w*|mujhe marna|marna chah\w*|jeena nahi\w*|jee?ne ka mann? nahi|jaan (de|dene) (dun|du|doon|ka|dunga|dungi)\w*|zindagi khatam)\b/i,
  /(आत्महत्या|ख़ुदकुशी|खुदकुशी|मर जाऊ|मर जाऊँ|मरना चाह|मरने का मन|जीना नहीं|जीने का मन नहीं|जान दे द|ज़िंदगी ख़त्म|जिंदगी खत्म)/
];
export const inCrisis = text => CRISIS.some(re => re.test(String(text ?? '')));

const NOT = /(nahi|nahin|\bnot\b|n't|\bno\b|never|bina|नहीं|बिना|\bna\b)/i;
// True when a rule matches and the matched words, with a little after them, do not say "not".
function said(text, rules) {
  for (const re of rules) for (const m of text.matchAll(new RegExp(re.source, 'giu'))) {
    if (!NOT.test(text.slice(m.index, m.index + m[0].length + 8))) return true;
  }
  return false;
}
const PAISA = '(?:pais[ae]|money|amount|rupaye|rupees|rupay|₹|\\brs\\.?|lakh|lac|hazaa?r|thousand|crore|पैसा|पैसे|रुपये|रुपए|रकम|लाख|हज़ार|हजार)';
const FACTS = {
  money: [new RegExp(`${PAISA}.{0,30}(?:kat (?:gay|gya|ga)|cut gay|debit(?:ed)?|deduct|nikal (?:gay|liy|gya)|nikaal liy|chale gay|gay[ae]\\b|bhej (?:diy|chuk)|de (?:diy|chuk)|transfer (?:kar diy|kiy|ho gay)|transferred|gone|lost|stolen|sent|paid|कट गए|कट गया|निकल गए|निकल गया|चले गए|चला गया|भेज दिए|भेज दिया|दे दिए|दे दिया|ट्रांसफर कर दि|ट्रांसफ़र कर दि)`),
    new RegExp(`\\b(?:i |we |have |had |maine |mene )?(?:sent|paid|lost|transferred|deposited|debited|deducted)\\b.{0,30}${PAISA}`), /\blost \d/,
    /\d[\d,.]*\s*(?:k|lakh|lac|hazaa?r|thousand|crore|लाख|हज़ार|हजार)?\s*(?:rs|rupaye|rupees|रुपये|रुपए)?\s*(?:deposit|invest|transfer|jama|bhej|de|chale|kat|nikal|जमा|भेज|दे|चले|कट|निकल)\s*(?:kiy|kar diy|kar liy|diy|gay|किए|कर दि|दिए|दि|गए)/],
  otp: [/\b(otp|pin|mpin|password|passcode|code|cvv)\b.{0,25}\b(de diya|de di|bata diya|bata di|bataya|share kar diya|share kiya|daal diya|dala tha|shared|given|told)\b/, /\b(shared|gave|told|entered|given)\b.{0,25}\b(otp|pin|mpin|password|passcode|code)\b/, /(ओटीपी|पिन|पासवर्ड|कोड).{0,25}(दे दिया|दे दी|बता दिया|बता दी|बताया|शेयर कर दिया|डाल दिया)/],
  cardno: [/\b(card number|cvv|card details?|card ki detail)\b.{0,25}\b(de diy|de di|diya|bata|share|shared|gave|entered|daal)/, /\b(shared|gave|entered|told)\b.{0,25}\b(card number|cvv|card details?)\b/, /(कार्ड नंबर|सीवीवी).{0,25}(दे दिया|बता दिया|डाल दिया)/],
  app: [/\b(anydesk|any desk|teamviewer|quick ?support|rustdesk|apk|app)\b.{0,25}\b(install(ed)? (kiya|kar liya|kar li|ki|karwaya)|installed|downloaded|download (kiya|kar liya|karwaya)|dal ?wa ?ya|dala|daala|daal liya)\b/, /\b(installed|downloaded)\b.{0,30}\b(app|apk|anydesk|teamviewer|software)\b/, /\bscreen share\b.{0,12}\b(kiya|kar di|kar diya|ki)\b|\bshared my screen\b/, /(ऐप|एप).{0,20}(डाला|डलवाया|इंस्टॉल किया|डाउनलोड किया|इंस्टॉल करवाया)/],
  link: [/\b(link)\b.{0,20}\b(khola|kholi|click kiya|click kar diya|open kiya|opened|clicked)\b/, /\b(clicked|opened)\b.{0,20}\blink\b/, /लिंक.{0,20}(खोला|खोली|क्लिक किया|दबाया)/],
  ids: [/\b(aadhaa?r|adhar|pan card|pan number)\b.{0,30}\b(de diya|bhej diya|diya tha|share kiya|shared|sent|gave)\b/, /\b(shared|sent|gave)\b.{0,25}\b(aadhaa?r|pan card|pan number)\b/, /(आधार|पैन).{0,30}(दे दिया|भेज दिया|शेयर किया)/],
  calling: [/\b(still calling|keep calling|keeps calling|baar baar (call|phone)|abhi bhi (call|phone|dhamka)|on (the |a )?(video )?call (right )?now|abhi (video )?call par)\b/, /(बार बार (कॉल|फ़ोन|फोन)|अब भी (कॉल|फ़ोन|फोन|धमका)|अभी (वीडियो )?कॉल पर)/],
  danger: [/\b(jaan se maa?r|maa?r denge|maa?r dalenge|threaten(ed|ing)? to (kill|beat|hurt)|(they|he|someone) (is|are) (outside|at) my (house|home|door)|ghar ke bahar)\b/, /(जान से मार|मार देंगे|मार डालेंगे|घर के बाहर खड़े)/],
  minor: [/\b(i am|i'm|im|my age is|meri umar|main|mai|mein)\b\D{0,10}\b(1[0-7]|[6-9])\s*(years?|yrs?|saal|sal)\b/, /मैं\D{0,8}(1[0-7]|[6-9])\s*साल/],
  c1930: [/1930.{0,25}(call kiya|call kar diya|called|complaint kar|complaint ki|bata diya|कॉल किया|कॉल कर दिया|शिकायत की)/, /\b(called|reported to|told)\b.{0,12}1930/],
  bank: [/\bbank\b.{0,20}\b(ko bata diya|ko bataya|call kiya|informed|me complaint (ki|kar di)|ko call kiya)\b/, /\b(told|called|informed)\b.{0,12}\b(my |the )?bank\b/, /बैंक.{0,20}(बता दिया|बताया|कॉल किया)/],
  portal: [/cybercrime\.gov\.in.{0,25}(complaint|report|kiya|ki\b|filed|शिकायत)|\b(filed|complaint)\b.{0,30}cybercrime\.gov\.in/],
  upi: [/\b(upi|gpay|g pay|google pay|phonepe|phone pe|paytm|bhim)\b|यूपीआई|फ़ोनपे|फोनपे|पेटीएम|गूगल पे/],
  card: [/\b(credit card|debit card)\b|क्रेडिट कार्ड|डेबिट कार्ड/],
  bankpay: [/\b(neft|rtgs|imps|net ?banking|bank transfer)\b|नेट बैंकिंग/],
  wallet: [/\bgift card|amazon pay|\bwallet\b|गिफ़्ट कार्ड|गिफ्ट कार्ड/],
  aeps: [/\b(aeps|angoo?tha|fingerprint|thumb)\b|अंगूठा|अंगूठे/],
  crypto: [/\b(crypto|bitcoin|btc|usdt|ethereum|binance)\b|क्रिप्टो|बिटकॉइन/],
  cash: [/\b(cash|gold|sona)\b.{0,25}\b(diya|de diya|le gay|liya|handed|gave|collected)\b|नकद दि|नक़द दि|सोना दि/]
};

// The largest sum named in the text: a figure with a unit or a rupee word, or a figure next to a word for paying. Phone numbers and references are left out.
const UNIT = '(?:k|lakhs?|lacs?|hazaa?r|thousand|crores?|cr|लाख|हज़ार|हजार|करोड़)', RUPEE = '(?:rs\\.?|₹|inr|rupees?|rupa[iy]e?|rupaye|rupya|रुपये|रुपए|रु)';
const AMOUNTS = [
  new RegExp(`(?:₹|\\brs\\.?|\\binr)\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${UNIT}(?![a-z]))?`, 'giu'),
  new RegExp(`(?<![\\d,.])(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${UNIT}(?![a-z]))`, 'giu'),
  new RegExp(`(?<![\\d,.])(\\d[\\d,]*(?:\\.\\d+)?)()\\s*(?:${RUPEE}(?![a-z])|paise|paisa|पैसे|(?:deposit|invest|transfer|jama|bhej|de diy|chale|kat|nikal|जमा|भेज|दे दि|चले|कट|निकल))`, 'giu'),
  /\b(?:sent|paid|lost|deposited|invested|transferred)\s+(?:him|her|them|around|about|over)?\s*(\d[\d,]{2,})()/giu
];
const LATIN = { 'लाख': 'lakh', 'हज़ार': 'hazar', 'हजार': 'hazar', 'करोड़': 'crore' };
function amountIn(text) {
  const found = [];
  for (const re of AMOUNTS) for (const m of text.matchAll(re)) {
    const plain = m[1].replace(/\D/g, '');
    if (!m[2] && plain.length >= 10) continue;
    const n = parseAmount(`${m[1]} ${LATIN[m[2]] || m[2] || ''}`);
    if (n && n >= 10 && n <= 1e11) found.push(n);
  }
  return found.length ? Math.max(...found) : null;
}

// Words victims use for each kind of trouble. The rules engine reads the scammer's words; these read the victim's.
const HINTS = [
  ['frozen', [/\b(account|khata|a\/c)\b.{0,30}\b(freeze|frozen|froze|on hold|hold (kar|ho|lag)|lien|debit freeze|band (ho gaya|kar diya))/, /(खाता|अकाउंट).{0,30}(फ्रीज|फ़्रीज़|होल्ड|बंद हो गया|बंद कर दिया)/]],
  ['sim', [/\bsim\b.{0,30}\b(swap|band ho gay|bandh ho gay|no (network|signal)|network (chala gaya|nahi)|stopped working|deactivated|port)|\bloan (in|liya|taken|mere) .{0,20}(my name|naam)|mere naam (par|pe) .{0,15}(loan|sim)/, /(सिम.{0,25}(बंद हो गई|बंद हो गया|नेटवर्क)|मेरे नाम पर.{0,15}(लोन|सिम))/]],
  ['officer', [/\bdigital(ly)? arrest\b|\b(cbi|customs|narcotics|\bed\b|trai|police|crime branch|judge|court)\b.{0,60}\b(arrest|warrant|video call|parcel|giraftar|jail|money laundering|case (hai|me|against|darj)|dhamk|threat)/, /(डिजिटल अरेस्ट|(पुलिस|सीबीआई|कस्टम|ईडी|जज).{0,60}(गिरफ़्तार|गिरफ्तार|जेल|वारंट|केस|पार्सल|धमक|वीडियो कॉल))/]],
  ['loan', [/\b(loan|lone) ?app\b|\brecovery agent.{0,30}(dhamk|threat|gaali|abuse)/, /लोन (ऐप|एप)/]],
  ['photo', [/\b(nude|naked|sextortion|private (photo|video|pic)s?|intimate|morphed)\b|\b(photo|video|pic)s?\b.{0,40}\b(viral|leak|blackmail|family ko bhej|send to my (family|contacts))/, /(फ़ोटो|फोटो|वीडियो|तस्वीर).{0,40}(वायरल|ब्लैकमेल|लीक|घर वालों|परिवार)|ब्लैकमेल|अश्लील/]],
  ['hacked', [/\b(whats ?app|insta(gram)?|facebook|fb|email|gmail|telegram|snapchat|youtube)\b.{0,30}\b(hack|hacked|taken over|logged? ?out|login nahi|kisi aur ke paas)\b|\bhack(ed)?\b.{0,30}\b(whats ?app|insta(gram)?|facebook|email|gmail|account)\b/, /(व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप|इंस्टाग्राम|इंस्टा|फेसबुक|फ़ेसबुक|ईमेल|जीमेल).{0,30}हैक/]],
  ['recover', [/\b(recover|refund|wapas dila)\w*.{0,40}\b(fee|fees|charge|advance|agent|hacker|lawyer|vakeel)\b|\b(hacker|recovery agent|cyber expert)\b.{0,40}\b(paisa|money|fund)/, /(पैसा|पैसे).{0,20}वापस दिला/]],
  ['invest', [/\b(trading|invest\w*|share market|stock|ipo|crypto|forex)\b.{0,60}\b(withdraw\w*|nikal|nikaal|profit|app|group|tax|telegram|whatsapp|loss|fraud|scam)/, /(ट्रेडिंग|निवेश|शेयर मार्केट|क्रिप्टो).{0,60}(निकाल|निकल|मुनाफ|ऐप|ग्रुप|टैक्स|ठग|फ्रॉड)/]],
  ['job', [/\b(part ?time|work from home|telegram task|task|job|naukri)\b.{0,60}\b(deposit|paid|pay|paise|registration|fee|prepaid|like|review|rating|scam|fraud)/, /(नौकरी|पार्ट टाइम|टास्क|घर बैठे).{0,60}(पैसे|फ़ीस|फीस|जमा|ठग)/]],
  ['prize', [/\b(lottery|kbc|lucky draw|prize|inaam|gift parcel|customs duty|processing fee)\b/, /(लॉटरी|इनाम|लकी ड्रॉ|केबीसी)/]],
  ['qr', [/\b(olx|quikr|marketplace|seller|buyer|qr code|qr)\b.{0,60}\b(scan|pay|paid|advance|paise|money|fraud|scam)|\bonline (order|shopping)\b.{0,40}\b(nahi aaya|not (received|delivered)|fake|fraud)/, /(ओएलएक्स|क्यूआर|ऑनलाइन (सामान|ऑर्डर|शॉपिंग)).{0,60}(स्कैन|पैसे|नहीं आया|ठग|एडवांस)/]],
  ['love', [/\b(dating|tinder|bumble|shaadi\.com|matrimon\w*|girlfriend|boyfriend|online (dost|friend|love))\b.{0,80}\b(paise|money|gift|parcel|invest|help)|\b(relative|rishtedar|uncle|beta|dost|friend)\b.{0,30}\b(bankar|banke|pretend\w*|emergency|accident)/, /(रिश्तेदार|दोस्त|बेटा).{0,30}(बनकर|इमरजेंसी|एक्सीडेंट)/]],
  ['stalk', [/\b(stalk\w*|peecha kar|following me|fake (profile|account|id)|track(ing)? (me|my phone)|badnaam)\b/, /(पीछा कर|फ़र्ज़ी (प्रोफ़ाइल|आईडी)|फर्जी (प्रोफाइल|आईडी)|बदनाम)/]],
  ['business', [/\b(ransomware|our (company|server|office|data|customers)|company (ka|ki|ke) (server|data|account|email)|vendor (bank|account)|invoice)\b/, /(कंपनी का (सर्वर|डेटा|खाता)|हमारी कंपनी)/]],
  ['kyc', [/\b(kyc|customer care|helpline number|bijli|electricity|credit card (limit|points|reward)|bank (se|from) (call|bol))\b/, /(केवाईसी|कस्टमर केयर|बिजली|बैंक से (कॉल|बोल|फ़ोन|फोन))/]],
  ['link', [/\b(apk|anydesk|teamviewer|screen share|link (khola|open|click)|clicked (a|the|on a|on the) link)\b/, /(लिंक|एपीके|स्क्रीन शेयर)/]],
  ['debit', [new RegExp(`${PAISA}.{0,30}(?:kat gay|kat gya|kat liy|debited|deducted|nikal gay|apne aap|bina (?:pooche|puche|otp))|unauthori[sz]ed`), /(पैसे|पैसा|रुपये).{0,30}(कट गए|कट गया|निकल गए|निकल गया|अपने आप)/]]
];

// A pattern in the matrix can belong to several kinds of trouble. These are the ones where the first in the list is not the best.
const PATTERN_FIRST = { 'care-kyc': 'kyc', 'wrong-number': 'invest', 'mule-job': 'job', 'profile-clone': 'hacked', 'vehicle-pass': 'link', 'cod-parcel': 'qr', aeps: 'debit', 'loan-return': 'sim', 'boss-scam': 'business' };
const TYPE_FIRST = { 'impersonation-threat': 'officer', 'investment-job': 'invest', 'account-takeover': 'hacked', 'identity-misuse': 'sim', 'loan-app': 'loan', 'image-abuse': 'photo', stalking: 'stalk', 'business-incident': 'business', crypto: 'invest', 'frozen-account': 'frozen', 'payment-fraud': 'kyc' };
export function situationOfPattern(key) {
  if (PATTERN_FIRST[key]) return PATTERN_FIRST[key];
  const direct = SITUATIONS.find(s => s.patterns.includes(key));
  if (direct) return direct.key;
  return patternByKey.has(key) ? TYPE_FIRST[suggestType({ patterns: [{ key }] })] || 'other' : 'other';
}

// Reads a person's own words: which kinds of trouble they describe, and which questions they have already answered.
export function readStory(input, { customRules = [] } = {}) {
  const raw = String(input ?? '').slice(0, TEXT_MAX), text = raw.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  if (text.trim().length < 6) return { situations: [], answers: {}, amount: null, analysis: null };
  const analysis = analyse(raw, { customRules });
  const hinted = HINTS.filter(([, rules]) => rules.some(re => new RegExp(re.source, 'iu').test(text))).map(([key]) => key);
  const matched = analysis.patterns.map(p => situationOfPattern(p.key)).filter(k => k !== 'other');
  // What both ways of reading agree on comes first, then the victim's own words, then the scammer's.
  const situations = [...new Set([...hinted.filter(k => matched.includes(k)), ...hinted, ...matched])].slice(0, 3);
  const yes = key => said(text, FACTS[key]), answers = {};
  const lost = yes('money') || situations[0] === 'debit';
  if (lost) {
    answers.money = 'yes';
    if (/\b(just now|abhi abhi|few minutes|minutes? (ago|pehle)|mins? ago|(?:ek|aadh[ae]|1) ghant[ae]|an hour ago|1 hour)\b|अभी अभी|मिनट पहले|एक घंटे/.test(text)) answers.when = 'hour';
    else if (/\b(aaj|today|this morning|subah)\b|आज/.test(text)) answers.when = 'today';
    else if (/\b(kal|yesterday|parso|[123] days? ago|[123] din pehle)\b|(^|\s)कल(\s|$)|परसों/.test(text)) answers.when = 'd3';
    else if (/\b(last (week|month|year)|pichh?le (hafte|mahine|saal)|\d+ (weeks?|months?|mahine|hafte) (ago|pehle))\b|पिछले (हफ़्ते|हफ्ते|महीने|साल)|महीने पहले/.test(text)) answers.when = 'old';
    const paid = [['upi', 'upi'], ['bank', 'bankpay'], ['card', 'card'], ['wallet', 'wallet'], ['aeps', 'aeps'], ['crypto', 'crypto'], ['cash', 'cash']].filter(([, f]) => FACTS[f].some(re => new RegExp(re.source, 'iu').test(text))).map(([k]) => k);
    if (paid.length) answers.paid = paid;
  }
  const shared = ['otp', 'cardno', 'app', 'link', 'ids'].filter(yes);
  if (hinted.includes('photo')) shared.push('photos');
  if (shared.length) answers.shared = shared;
  const now = ['calling', 'danger', 'minor'].filter(yes);
  if (inCrisis(raw)) now.push('low');
  if (now.length) answers.now = now;
  const done = ['c1930', 'bank', 'portal'].filter(yes);
  if (done.length) answers.done = done;
  return { situations, answers, amount: lost ? amountIn(text) : null, analysis };
}

// ---- Tidying what the page sends ----
export function cleanAnswers(body) {
  const a = body && typeof body.answers === 'object' && body.answers ? body.answers : {}, out = {};
  for (const [key, q] of Object.entries(QUESTIONS)) {
    const allowed = q.options.map(o => o[0]);
    if (q.many) out[key] = Array.isArray(a[key]) ? [...new Set(a[key].filter(v => allowed.includes(v)))] : [];
    else out[key] = allowed.includes(a[key]) ? a[key] : null;
  }
  const n = Number(typeof a.amount === 'string' ? a.amount.replace(/[^\d.]/g, '') : a.amount);
  out.amount = Number.isFinite(n) && n > 0 && n <= 1e11 ? Math.round(n) : null;
  return out;
}

// ---- Bank rules, by the date of the payment ----
const DAY = 86400000;
const indiaDate = t => new Date(t + 5.5 * 3600000).toISOString().slice(0, 10);
export function bankRules(when, now = Date.now()) {
  const oldest = { hour: 0, today: 0, d3: 3, d5: 5 }[when], from = Date.parse(`${NEW_RULE_FROM}T00:00:00+05:30`);
  if (now < from) return ['old'];
  if (oldest === undefined) return now - from < 180 * DAY ? ['old', 'new'] : ['new'];   // the date of the payment is not known
  const last = indiaDate(now - oldest * DAY), first = indiaDate(now - (when === 'd3' ? 1 : when === 'd5' ? 4 : 0) * DAY);
  if (last >= NEW_RULE_FROM) return ['new'];
  return first >= NEW_RULE_FROM ? ['old', 'new'] : ['old'];
}

// ---- The assessment ----
// In these the person usually made the payment themselves, because they were deceived.
const SELF_PAID = new Set(['qr', 'invest', 'job', 'prize', 'love', 'recover', 'officer', 'photo', 'loan', 'business']);
const PULL = new Set(['invest', 'job', 'prize', 'love', 'recover', 'officer']);
const rupees = n => `Rs ${Number(n).toLocaleString('en-IN')}`;

export function assess(input = {}, { now = Date.now(), lang = 'en', customRules = [] } = {}) {
  const L = cleanLang(lang), t = v => say(v, L);
  const text = typeof input.text === 'string' ? input.text.trim().slice(0, TEXT_MAX) : '';
  const story = text ? readStory(text, { customRules }) : { situations: [], answers: {}, amount: null, analysis: null };
  const chosen = situationByKey.has(input.situation) ? input.situation : null;
  const key = chosen && chosen !== 'other' ? chosen : story.situations[0] || chosen || 'other';
  const s = situationByKey.get(key);

  // What the person ticked counts. What they only wrote fills the gaps, except that signs of danger always count.
  const a = cleanAnswers(input), read = story.answers;
  a.money = a.money || read.money || (key === 'debit' ? 'yes' : null);
  a.when = a.when || (a.money === 'yes' ? read.when || null : null);
  for (const k of ['paid', 'shared', 'done']) if (!a[k].length) a[k] = read[k] || [];
  a.now = [...new Set([...a.now, ...(read.now || [])])];
  if (a.money === 'yes' && !a.amount) a.amount = story.amount;
  const has = (group, ...keys) => keys.some(k => a[group].includes(k));

  const lost = a.money === 'yes', fresh = lost && (a.when === 'hour' || a.when === 'today' || !a.when), low = has('now', 'low'), danger = has('now', 'danger'), minor = has('now', 'minor');
  const code = has('shared', 'otp', 'cardno'), app = has('shared', 'app'), lent = has('shared', 'lent'), aeps = has('paid', 'aeps');
  const byBank = lost && (!a.paid.length || has('paid', 'upi', 'bank', 'card', 'aeps')), selfPaid = SELF_PAID.has(key) && !code && !app && !aeps;
  const threat = s.group === 'threat';

  // What is at risk: 3 act now, 2 act today, 1 keep an eye on it, 0 no sign.
  const risk = {};
  const set = (what, level, why) => { if (!risk[what] || level > risk[what].level) risk[what] = { level, why }; };
  if (lost) set('money', fresh ? 3 : a.when === 'old' ? 1 : 2, a.when === 'hour' ? 'moneyHour' : fresh ? 'moneyToday' : a.when === 'old' ? 'moneyOld' : 'moneyDays');
  else if (key === 'frozen') set('money', 2, 'moneyHeld');
  else if (key !== 'other' && key !== 'stalk') set('money', 1, 'moneyAsk');
  const told = has('done', 'bank');
  if (code) set('bank', told ? 2 : 3, 'bankCode');
  if (app) set('bank', told ? 2 : 3, 'bankApp');
  if (lent) set('bank', 3, 'bankLent');
  if ((key === 'debit' && lost) || aeps) set('bank', told ? 2 : 3, 'bankOpen');
  if (byBank || key === 'sim' || key === 'kyc') set('bank', 1, 'bankSeen');
  if (key === 'sim') { set('phone', 3, 'phoneSim'); set('identity', 3, 'idUsed'); }
  if (app) set('phone', 3, 'phoneApp');
  if (key === 'hacked') set('phone', 3, 'phoneTaken');
  if (key === 'loan') { set('phone', 2, 'phoneContacts'); set('identity', 1, 'idPapers'); }
  if (has('shared', 'link') || key === 'link') set('phone', app ? 3 : 1, app ? 'phoneApp' : 'phoneLink');
  if (has('shared', 'ids') || aeps) set('identity', 2, 'idPapers');
  if (danger) set('safety', 3, 'safeDanger');
  if (low) set('safety', 3, 'safeLow');
  if (threat || has('now', 'calling')) set('safety', 2, 'safeThreat');
  if (lost) set('safety', 1, 'safeCalm');
  const exposure = Object.keys(EXPOSED).map(k => {
    const r = risk[k] || { level: 0, why: null };
    return { key: k, name: t(EXPOSED[k]), level: r.level, label: t(LEVELS[r.level]), why: r.why ? t(WHY[r.why]) : '' };
  });

  // What to do, most urgent first.
  const order = [];
  const add = (...keys) => { for (const k of keys) if (!order.includes(k)) order.push(k); };
  if (danger) add('danger');
  if (low) add('support');
  if (minor) add('minor');
  if (app) add('offline');
  if (has('now', 'calling') || key === 'officer') add('cut');
  if (key === 'sim') add('simBlock');
  if (lost) {
    if (has('paid', 'cash') && a.paid.length === 1) add('hand');
    if (PULL.has(key) && !fresh) add('stopPaying');
    add('c1930');
    if (byBank) add('bank');
    if (has('paid', 'crypto')) add('crypto');
    if (has('paid', 'wallet')) add('card');
    if (has('paid', 'cash')) add('hand');
  }
  if (PULL.has(key)) add('stopPaying');
  if (!lost && (code || app || aeps || lent || key === 'sim')) add('bankSafe');
  if (key === 'frozen') add('holdAsk', 'holdProof');
  if (key === 'hacked') add('regain', 'devices', 'warn', 'report');
  if (key === 'business') add('isolate', 'certin');
  if ((has('shared', 'link') || key === 'link') && !app) add('linkcheck');
  if (code || app) add('pins');
  if (lent) add('lawyer');
  if (key === 'photo') add('shots', 'report');
  if (key === 'loan') add('shots', 'loanApp', 'sachet');
  // StopNCII is for adults; Take It Down is for pictures taken before the age of 18.
  if (key === 'photo' || (key === 'loan' && has('shared', 'photos'))) add(minor ? 'takedown' : 'ncii');
  if (key === 'stalk') add('shots', 'report');
  if (!lost && ['kyc', 'qr', 'love', 'prize', 'job', 'other'].includes(key)) add('verify');
  if (key !== 'frozen') add('shots');
  if (key !== 'frozen') add('portal');
  if (has('shared', 'ids') || aeps || key === 'sim') add('aadhaar', 'connections', 'credit');
  if (key === 'invest') add('sebi');
  if (key === 'love' || threat || low) add('family');
  if (lost || threat || key === 'business') add('police');
  if (lost || lent) add('family');
  if (['photo', 'stalk'].includes(key) || danger) add('women');

  const doneSteps = new Set([...(has('done', 'c1930') ? ['c1930'] : []), ...(told ? ['bank', 'bankSafe'] : []), ...(has('done', 'portal') ? ['portal'] : [])]);
  const way = aeps ? 'aeps' : code || app || !a.paid.length || key === 'sim' ? 'all' : a.paid.length === 1 && a.paid[0] === 'upi' ? 'upi' : a.paid.length === 1 && a.paid[0] === 'card' ? 'card' : 'all';
  const step = k => { const x = STEPS[k]; return { key: k, text: t(x.text).replace('{way}', t(WAYS[way])), call: x.call || null, url: x.url || null, page: x.page || null, more: x.more && !low ? t(x.more) : null }; };
  const open = order.filter(k => !doneSteps.has(k)), steps = { now: open.slice(0, 3).map(step), next: open.slice(3).map(step), done: order.filter(k => doneSteps.has(k)).map(step) };

  const urgent = low ? 'care' : danger || fresh || (!told && (code || app)) || key === 'sim' || (key === 'officer' && has('now', 'calling')) ? 'now' : lost && a.when === 'old' && !threat ? 'soon' : lost || threat || lent || ['hacked', 'frozen', 'link', 'business'].includes(key) ? 'today' : 'soon';

  const dont = [code || app || lost || ['kyc', 'link', 'hacked', 'sim', 'debit'].includes(key) ? 'code' : null, key === 'photo' ? 'pics' : null, key === 'loan' ? 'loan' : null, key === 'frozen' ? 'agent' : null, key === 'stalk' || key === 'love' ? 'meet' : null,
    'erase', lost || key === 'recover' ? 'recover' : null, lost || ['kyc', 'debit'].includes(key) ? 'search' : null].filter(Boolean).map(k => t(DONT[k]));
  const keep = [lost ? 'pay' : null, key === 'frozen' ? 'bill' : 'chat', key !== 'frozen' && key !== 'hacked' ? 'calls' : null, app || has('shared', 'link') || ['link', 'invest', 'loan', 'job'].includes(key) ? 'app' : null, key === 'officer' || key === 'prize' || key === 'recover' ? 'papers' : null, key === 'photo' || key === 'stalk' ? 'links' : null, 'numbers'].filter(Boolean).map(k => t(KEEP[k]));

  const rules = byBank ? bankRules(a.when, now).map(k => ({ text: t(RULES[k].text), source: RULES[k].source, url: RULES[k].url })) : [];
  const pattern = pickPattern(s, story.analysis), study = pattern && !patternIsSensitive(pattern) ? studyOfPattern(pattern) : null, solve = pattern ? solvesOf(pattern)[0] : null;
  const letters = low ? {} : lettersFor({ s, a, text, selfPaid, byBank, lent, code, app });
  return {
    lang: L,
    situation: { key, group: s.group, type: s.type, name: t(s.name), title: t(s.title), what: s.what ? t(s.what) : '', truth: s.truth ? t(s.truth) : '', next: s.next ? t(s.next) : '', read: key !== chosen },
    also: story.situations.filter(k => k !== key).slice(0, 2).map(k => ({ key: k, name: t(situationByKey.get(k).name) })),
    care: low ? t(CARE) : null,
    urgency: { key: urgent, level: URGENCY[urgent][1], text: t(URGENCY[urgent][0]) },
    answers: a, exposure, steps, dont, keep,
    rules, self_paid: byBank && selfPaid ? t(RULES.self.text) : null,
    script: lost && !low ? callScript({ L, s, a }) : null,
    letters,
    links: {
      matrix: pattern ? { name: pattern.name, href: `/#p=${pattern.key}` } : null,
      study: study ? { name: study.title, href: `/studies#${study.key}` } : null,
      solve: solve ? { name: solve.title, href: `/solve#${solve.id}` } : null
    }
  };
}

function pickPattern(s, analysis) {
  const found = analysis && analysis.patterns.find(p => s.patterns.includes(p.key));
  return patternByKey.get(found ? found.key : s.patterns[0]) || null;
}
const patternIsSensitive = p => Boolean(studyOfPattern(p)?.sensitive);

// What to say on the phone, in the person's language, with gaps in square brackets.
const PAID = { upi: ['UPI', 'यूपीआई', 'UPI'], bank: ['bank transfer', 'बैंक ट्रांसफ़र', 'bank transfer'], card: ['card', 'कार्ड', 'card'], wallet: ['wallet or gift card', 'वॉलेट या गिफ़्ट कार्ड', 'wallet ya gift card'], aeps: ['Aadhaar payment', 'आधार से भुगतान', 'Aadhaar payment'], crypto: ['crypto', 'क्रिप्टो', 'crypto'], cash: ['cash or gold', 'नक़द या सोना', 'cash ya gold'] };
const WHEN = { hour: ['in the last hour', 'पिछले एक घंटे में', 'pichhle ek ghante mein'], today: ['today at [time]', 'आज [समय] बजे', 'aaj [time] baje'], d3: ['on [date and time]', '[तारीख़ और समय] को', '[date aur time] ko'], d5: ['on [date and time]', '[तारीख़ और समय] को', '[date aur time] ko'], old: ['on [date and time]', '[तारीख़ और समय] को', '[date aur time] ko'] };
function callScript({ L, s, a }) {
  const pick = v => say(v, L), and = pick([' and ', ' और ', ' aur ']);
  const how = a.paid.map(k => pick(PAID[k])).join(and), when = pick(WHEN[a.when] || WHEN.d3), kind = pick(s.title);
  const amount = a.amount ? rupees(a.amount) : pick(['Rs [amount]', 'Rs [रकम]', 'Rs [amount]']);
  if (L === 'hi') return `नमस्ते, मुझे ऑनलाइन पैसे की ठगी की शिकायत करनी है। ${when} मेरे ${amount} चले गए${how ? `, ${how} से` : ''}। ट्रांज़ैक्शन नंबर (यूटीआर) है [नंबर]। मेरा बैंक है [बैंक का नाम]। ठगी इस तरह की है: ${kind}। कृपया पाने वाले बैंक से पैसा रुकवाएँ और मुझे शिकायत नंबर दें।`;
  if (L === 'hing') return `Namaste, mujhe online paise ki thagi ki complaint karni hai. ${when.charAt(0).toUpperCase()}${when.slice(1)} mere ${amount} chale gaye${how ? `, ${how} se` : ''}. Transaction number (UTR) hai [number]. Mera bank hai [bank ka naam]. Thagi is tarah ki hai: ${kind}. Please receiving bank se paisa rukwayein aur mujhe complaint number dein.`;
  return `Hello, I want to report a financial cyber fraud. I lost ${amount} ${when}${how ? `, by ${how}` : ''}. The transaction number (UTR) is [number]. My bank is [bank name]. It was this kind of fraud: ${kind.charAt(0).toLowerCase()}${kind.slice(1)}. Please ask the receiving bank to hold the money, and give me the complaint number.`;
}

// The complaint and the letter to the bank, in English and in Hindi. Built only from what was ticked and written.
function lettersFor({ s, a, text, selfPaid, byBank, lent, code, app }) {
  const own = redactCase(text), entities = own ? extractEntities(own) : [], lost = a.money === 'yes';
  const shared = { otp: ['an OTP, PIN or password', 'ओटीपी, पिन या पासवर्ड'], cardno: ['my card number or CVV', 'कार्ड नंबर या सीवीवी'], ids: ['copies of my identity papers', 'पहचान के काग़ज़ों की कॉपी'] };
  const gave = a.shared.filter(k => shared[k]), ways = a.paid.map(k => PAID[k]);
  const story = i => [
    own || ['[Write here, in your own words, how it started, what they said and what they asked for.]', '[यहाँ अपने शब्दों में लिखें कि बात कैसे शुरू हुई, उन्होंने क्या कहा और क्या माँगा।]'][i],
    lost && ways.length ? [`The money went by ${ways.map(w => w[0]).join(' and ')}.`, `पैसा ${ways.map(w => w[1]).join(' और ')} से गया।`][i] : null,
    gave.length ? [`Because I was deceived, I shared ${gave.map(k => shared[k][0]).join(' and ')}.`, `धोखे में आकर मैंने ${gave.map(k => shared[k][1]).join(' और ')} दे दिए।`][i] : null,
    app ? ['I was made to install an app or share my screen: [name of the app].', 'मुझसे एक ऐप डलवाया गया या स्क्रीन शेयर करवाई गई: [ऐप का नाम]।'][i] : null,
    lent ? ['I had let another person use my bank account or SIM: [who, and since when].', 'मैंने किसी और को अपना बैंक खाता या सिम इस्तेमाल करने दिया था: [कौन, कब से]।'][i] : null,
    a.done.includes('c1930') ? ['I have already called 1930 on [date].', 'मैं 1930 पर [तारीख़] को कॉल कर चुका/चुकी हूँ।'][i] : null,
    a.done.includes('bank') ? ['I have told my bank on [date]. Bank complaint number: [number].', 'मैंने बैंक को [तारीख़] को बता दिया है। बैंक का शिकायत नंबर: [नंबर]।'][i] : null
  ].filter(Boolean).join('\n');
  const c = { case_type: s.type, narrative: story(0), entities, amount_lost: a.amount, complainant: {}, incident_at: null, deceived: selfPaid || (s.key === 'kyc' && !code && !app), gave_code: code };
  const english = draftComplaint(c).replace(/\n{3,}/g, '\n\n');
  const out = { complaint: { en: s.key === 'other' ? english.replace(/^Subject: .*$/m, 'Subject: Complaint of cyber crime') : english, hi: hindiComplaint({ s, a, story: story(1), entities, lost }) } };
  if (s.key === 'frozen') out.bank = { en: draftHoldLetter(c), hi: hindiHoldLetter(entities) };
  else if (byBank) out.bank = { en: draftBankLetter(c), hi: hindiBankLetter({ a, entities, deceived: c.deceived, code }) };
  return out;
}

const shown = (entities, ...kinds) => entities.filter(e => kinds.includes(e.kind)).map(e => e.shown);
function hindiComplaint({ s, a, story, entities, lost }) {
  const held = s.key === 'frozen', list = (title, items) => (items.length ? `${title}: ${items.join(', ')}` : null);
  return [
    'सेवा में: प्रभारी अधिकारी, साइबर अपराध थाना / राष्ट्रीय साइबर अपराध रिपोर्टिंग पोर्टल',
    held ? 'विषय: मेरे बैंक खाते पर लगी रोक: मेरा स्पष्टीकरण और निवेदन' : `विषय: ${s.key === 'other' ? 'साइबर अपराध' : s.title[1]} की शिकायत`,
    '',
    'शिकायतकर्ता: [पूरा नाम]', 'संपर्क: [फ़ोन और ईमेल]', 'स्थान: [शहर और राज्य]', 'घटना की तारीख़ और समय: [तारीख़ और समय]',
    held ? 'विवादित रकम: [बैंक की बताई रकम]' : `गई हुई रकम: ${a.amount ? rupees(a.amount) : lost ? '[रकम]' : '[रकम, या "कुछ नहीं"]'}`,
    held ? 'रोक के पीछे का शिकायत नंबर: [बैंक का दिया नंबर]' : '1930 या पोर्टल का शिकायत नंबर: [नंबर, अगर मिला हो]',
    '', 'क्या हुआ:', story, '',
    list('सामने वाले के फ़ोन नंबर', shown(entities, 'phone')), list('पेमेंट आईडी', shown(entities, 'upi')), list('बैंक खाते', shown(entities, 'account', 'ifsc')), list('ट्रांज़ैक्शन नंबर', shown(entities, 'txn')), list('लिंक और ईमेल', shown(entities, 'link', 'email', 'handle')),
    'निवेदन:',
    held ? '  - कृपया साथ लगे सबूत देखें कि यह पैसा मुझे क्यों मिला।' : lost ? '  - कृपया पाने वाले खातों में पैसा रुकवाएँ और मुझे वापस दिलाने की कार्रवाई करें।' : null,
    held ? '  - कृपया बैंक को बताएँ कि रोक सिर्फ़ विवादित रकम तक रखे, या काग़ज़ सही हों तो हटा दे।' : '  - कृपया यह शिकायत दर्ज करें और जाँच करें।',
    '',
    held ? 'साथ लगे काग़ज़: [बिल, डिलीवरी का सबूत, चैट, खाते का स्टेटमेंट]' : 'साथ लगे काग़ज़: [स्क्रीनशॉट, बैंक स्टेटमेंट, कॉल लॉग, मैसेज की कॉपी]',
    '', 'ऊपर लिखी बातें मेरी जानकारी में सच हैं।', '', '[हस्ताक्षर, नाम और तारीख़]'
  ].filter(x => x !== null).join('\n');
}
function hindiBankLetter({ a, entities, deceived, code }) {
  const refs = shown(entities, 'txn'), amount = a.amount ? rupees(a.amount) : '[रकम]';
  return [
    'सेवा में: शाखा प्रबंधक / नोडल अधिकारी, [बैंक का नाम और शाखा]',
    deceived ? 'विषय: ठगी के कारण हुआ भुगतान: खाता सुरक्षित करने, विवाद दर्ज करने और रकम रुकवाने का निवेदन' : 'विषय: बिना अनुमति का इलेक्ट्रॉनिक लेनदेन: रोक, विवाद और वापसी का निवेदन',
    '', 'मैं, [पूरा नाम], आपके बैंक में खाता संख्या [खाता संख्या] रखता/रखती हूँ।',
    deceived ? `[तारीख़ और समय] को मुझसे धोखे से ${amount} भिजवाए गए।` : `[तारीख़ और समय] को मेरे खाते से ${amount} ऐसे लेनदेन में गए जिसकी अनुमति मैंने नहीं दी थी।`,
    code ? 'इससे पहले मुझसे धोखे से ओटीपी, पिन, पासवर्ड या कार्ड की जानकारी ली गई थी।' : null,
    refs.length ? `ट्रांज़ैक्शन नंबर: ${refs.join(', ')}` : 'ट्रांज़ैक्शन नंबर: [हर लेनदेन का यूटीआर या आरआरएन]',
    '', 'मेरा निवेदन है कि आप:',
    '  1. मेरे बताने तक इस खाते का कार्ड, यूपीआई और नेट बैंकिंग बंद रखें।', '  2. ऊपर के हर लेनदेन पर विवाद दर्ज करें और शिकायत नंबर लिखकर दें।', '  3. पाने वाले बैंक से रकम रुकवाएँ।',
    '  4. इस शिकायत पर आरबीआई के नियमों के अनुसार लिखित निर्णय दें (6 जुलाई 2017 का परिपत्र; 1 जनवरी 2027 या उसके बाद के लेनदेन पर 24 जून 2026 के निर्देश)।',
    '', 'मैंने 1930 / cybercrime.gov.in पर [तारीख़] को शिकायत की है। शिकायत नंबर: [नंबर]।', '', '[हस्ताक्षर, नाम, फ़ोन नंबर और तारीख़]'
  ].filter(x => x !== null).join('\n');
}
function hindiHoldLetter(entities) {
  const refs = shown(entities, 'txn');
  return [
    'सेवा में: शाखा प्रबंधक / शिकायत अधिकारी, [बैंक का नाम और शाखा]', 'विषय: मेरे खाते पर रोक: जानकारी देने और रोक सीमित करने का निवेदन', '',
    'मैं, [पूरा नाम], आपके बैंक में खाता संख्या [खाता संख्या] रखता/रखती हूँ। इस पर लगभग [तारीख़] से रोक लगी है।', refs.length ? `संबंधित जमा: ${refs.join(', ')}` : 'संबंधित जमा: [रकम, तारीख़ और ट्रांज़ैक्शन नंबर]', '', 'मेरा निवेदन है कि आप:',
    '  1. मुझे लिखकर दें: शिकायत नंबर, रोक माँगने वाली पुलिस इकाई, विवादित रकम और निवेदन की तारीख़।', '  2. रोक सिर्फ़ विवादित रकम तक रखें और बाकी खाता चलाने दें।', '  3. मेरा स्पष्टीकरण और काग़ज़ जाँच अधिकारी को भेजें।',
    '  4. राष्ट्रीय साइबर अपराध पोर्टल से लगी रोक के लिए गृह मंत्रालय की जनवरी 2026 की प्रक्रिया के अनुसार कार्रवाई करें।', '', 'यह पैसा मुझे क्यों मिला: [क्या बेचा या कौन सा काम किया, किसके लिए, किस तारीख़ को]।', '', 'साथ लगे काग़ज़: [बिल, डिलीवरी का सबूत, चैट, खाते का स्टेटमेंट]', '', '[हस्ताक्षर, नाम, फ़ोन नंबर और तारीख़]'
  ].join('\n');
}
