// Text handling shared by search and the scam checker: clean-up, word splitting, light stemming,
// and a small bridge from Hindi and Hinglish words to the English vocabulary the matrix is written in.

// Common Hindi (Devanagari) words seen in scam messages, mapped to the Latin spelling the rules look for.
// Longer phrases come first so they are replaced before their parts.
export const DEVANAGARI = [
  ['स्क्रीन शेयर', 'screen share'], ['वीडियो कॉल', 'video call'], ['किसी को', 'kisi ko'], ['आज रात', 'tonight'],
  ['कस्टमर केयर', 'customer care'], ['डिजिटल अरेस्ट', 'digital arrest'], ['मनी लॉन्ड्रिंग', 'money laundering'],
  ['ओटीपी', 'otp'], ['पिन', 'pin'], ['पासवर्ड', 'password'], ['सीवीवी', 'cvv'],
  ['बताएं', 'batao'], ['बताइए', 'batao'], ['बताइये', 'batao'], ['बताओ', 'batao'], ['बताना', 'batao'], ['बताये', 'batao'],
  ['भेजें', 'bhejo'], ['भेजो', 'bhejo'], ['भेजिए', 'bhejo'], ['शेयर', 'share'], ['साझा', 'share'],
  ['नहीं', 'nahi'], ['मत', 'mat'], ['न', 'na'], ['ना', 'na'], ['कभी', 'kabhi'], ['मांगा', 'maanga'], ['माँगा', 'maanga'], ['मांगी', 'maanga'],
  ['गिरफ्तारी', 'arrest'], ['गिरफ्तार', 'arrest'], ['गिरफ़्तार', 'arrest'], ['वारंट', 'warrant'], ['जेल', 'jail'],
  ['पुलिस', 'police'], ['सीबीआई', 'cbi'], ['कस्टम', 'customs'], ['अधिकारी', 'officer'], ['अफसर', 'officer'],
  ['केवाईसी', 'kyc'], ['आधार', 'aadhaar'], ['पैन', 'pan'], ['खाता', 'account'], ['खाते', 'account'], ['अकाउंट', 'account'],
  ['बैंक', 'bank'], ['कार्ड', 'card'], ['सिम', 'sim'], ['नंबर', 'number'],
  ['ब्लॉक', 'block'], ['बंद', 'band'], ['सस्पेंड', 'suspend'], ['अपडेट', 'update'], ['वेरिफाई', 'verify'],
  ['तुरंत', 'turant'], ['अभी', 'abhi'], ['जल्दी', 'jaldi'], ['फौरन', 'fauran'],
  ['बिजली', 'bijli'], ['कनेक्शन', 'connection'], ['कट', 'cut'],
  ['लॉटरी', 'lottery'], ['इनाम', 'inaam'], ['जीता', 'won'], ['जीते', 'won'], ['विजेता', 'winner'],
  ['पार्सल', 'parcel'], ['कूरियर', 'courier'], ['ड्रग्स', 'drugs'],
  ['लोन', 'loan'], ['कर्ज', 'loan'], ['निवेश', 'invest'], ['मुनाफा', 'profit'], ['मुनाफ़ा', 'profit'], ['रिटर्न', 'returns'],
  ['गारंटी', 'guaranteed'], ['पैसे', 'paisa'], ['पैसा', 'paisa'], ['रुपये', 'rupees'], ['रुपए', 'rupees'],
  ['लिंक', 'link'], ['क्लिक', 'click'], ['ऐप', 'app'], ['एप', 'app'], ['इंस्टॉल', 'install'], ['डाउनलोड', 'download'],
  ['नौकरी', 'job'], ['कमाएं', 'earn'], ['कमाई', 'earn'], ['रोज', 'daily'], ['रोज़', 'daily'], ['घर बैठे', 'work from home'],
  ['फीस', 'fee'], ['शुल्क', 'fee'], ['रिफंड', 'refund'], ['ट्रांसफर', 'transfer'], ['जमा', 'deposit']
];

// Hinglish and everyday words mapped to the words the matrix uses, so free-text search finds the right rows.
const ALIASES = {
  paisa: ['money'], paise: ['money'], rupaye: ['money'], rupees: ['money'], khata: ['account'], khate: ['account'],
  giraftar: ['arrest'], giraftari: ['arrest'], thana: ['police'], naukri: ['job'], inaam: ['prize'], lottery: ['prize', 'lottery'],
  nivesh: ['investment'], invest: ['investment'], munafa: ['profit', 'returns'], shaadi: ['matrimonial'], bijli: ['electricity', 'utility'],
  karz: ['loan'], udhaar: ['loan'], dhokha: ['fraud'], thagi: ['fraud'], farzi: ['fake'], nakli: ['fake'], jaali: ['forged', 'fake'],
  courier: ['parcel', 'courier'], parcel: ['parcel', 'courier'], cbi: ['officer', 'impersonation', 'police'],
  police: ['police', 'officer', 'impersonation'], customs: ['customs', 'officer'], otp: ['otp', 'code'], pin: ['pin', 'credential'],
  upi: ['upi', 'payment'], qr: ['qr', 'code'], kyc: ['kyc', 'verification'], apk: ['app', 'malicious', 'sideloaded'],
  anydesk: ['remote', 'screen', 'sharing'], teamviewer: ['remote', 'screen', 'sharing'], whatsapp: ['messaging', 'whatsapp'],
  telegram: ['messaging', 'telegram', 'channel'], trading: ['trading', 'investment'], crypto: ['crypto', 'token'],
  usdt: ['crypto', 'stablecoin'], bitcoin: ['crypto'], olx: ['classifieds', 'marketplace'], sextortion: ['sextortion', 'intimate'],
  deepfake: ['deepfake', 'cloned', 'voice'], hacked: ['compromise', 'takeover'], sim: ['sim'], aadhaar: ['aadhaar', 'identity'],
  aadhar: ['aadhaar', 'identity'], pan: ['pan', 'identity'], mule: ['mule', 'account'], hawala: ['hawala'], gst: ['gst', 'invoice']
};

const STOP = new Set(('a an the and or but if then else of to in on at by for with from into over under is are was were be been being am ' +
  'it its this that these those i me my we our you your he him his she her they them their not no yes do does did done have has had ' +
  'will would can could shall should may might must as so than too very just also about after before again any all some such only own ' +
  'same up down out off there here when where which who whom what why how said says say told tell got get please sir madam dear ' +
  'hai hain ho hu hoon tha thi the ka ki ke ko se me mein par aur ya bhi to toh jo kya kyu kyun ye yeh wo woh us un is in ek hi na nahi ' +
  'mera meri mere aap aapka aapki aapke tum tumhara hum humara kar karo kare karna kiya gaya gayi raha rahi rahe').split(/\s+/));

const DEV_PHRASES = DEVANAGARI.filter(([from]) => from.includes(' '));
const DEV_WORDS = new Map(DEVANAGARI.filter(([from]) => !from.includes(' ')));

export function normalise(input) {
  let s = String(input ?? '').normalize('NFKC').toLowerCase();
  s = s.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
  if (/[\u0900-\u097f]/.test(s)) {
    s = s.replace(/[\u0964\u0965]/g, '. ');
    for (const [from, to] of DEV_PHRASES) s = s.split(from).join(` ${to} `);
    // Whole words only, so a short word is never replaced inside a longer one.
    s = s.replace(/[\u0900-\u097f]+/g, w => DEV_WORDS.get(w) ?? w);
  }
  return s.replace(/\s+/g, ' ').trim();
}

export function stem(word) {
  if (!/^[a-z]+$/.test(word) || word.length < 5) return word;
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

// Words of a text, lower-cased, stop-words removed, stemmed. `expand` adds matrix vocabulary for everyday words.
export function tokens(input, { expand = false } = {}) {
  const raw = normalise(input).match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const out = [];
  for (const w of raw) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(stem(w));
    if (expand && ALIASES[w]) for (const a of ALIASES[w]) out.push(stem(a));
  }
  return out;
}

// Hides identifiers a person should not hand over, before a report is stored.
export function redact(input) {
  return String(input ?? '')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[card or account number removed]')
    .replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[12-digit ID removed]')
    .replace(/\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g, '[PAN removed]')
    .replace(/\b(otp|pin|cvv|password|passcode|code)\b(\s*(?:is|was|:|=|-)?\s*)\d{3,8}\b/gi, '$1$2[removed]');
}
