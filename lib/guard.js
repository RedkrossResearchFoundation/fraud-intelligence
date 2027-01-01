// Every sentence an AI writes for a visitor passes through here before it is shown. A sentence that fails is left out.
// The model is told these rules as well, but a model can forget or be talked out of them. This check cannot.
// It is strict on purpose: losing a harmless sentence costs little, a wrong number or a false promise can cost someone their savings.

const DEV_DIGITS = '०१२३४५६७८९';
const latin = s => s.replace(/[०-९]/g, d => DEV_DIGITS.indexOf(d));
const joined = s => latin(String(s ?? '')).replace(/(?<=\d)[\s,.\-](?=\d)/g, '');
export const figuresIn = s => new Set(joined(s).match(/\d{3,}/g) || []);

// Government numbers and sites the site itself gives out.
const HELPLINES = new Set(['1930', '112', '1098', '181', '14416', '1947']);
const SITES = ['cybercrime.gov.in', 'rbi.org.in', 'sancharsaathi.gov.in', 'uidai.gov.in', 'sebi.gov.in', 'cert-in.org.in', 'stopncii.org', 'takeitdown.ncmec.org', 'redkross.org.in'];
const siteOk = host => SITES.some(s => host === s || host.endsWith(`.${s}`));
const HOST = /\b((?:[a-z0-9-]+\.)+(?:com|in|org|net|co|info|xyz|io|app|online|site|top|shop|live|club|biz|me|link|click|gov|nic|bank|ai|dev|cc|ru|cn|tk|ly|gl|uk|us|vip|pro|store|work|tech))\b/gi;

// Comforting words that hold a "not" but forbid nothing. They are taken out before looking for a warning, so "do not worry, share the code" is still caught.
const SOOTHE = /\b(?:do not|don'?t|no need to|never)\s+(?:worry|hesitate|be afraid|panic|be scared|delay|fear|wait)(?:\s+(?:to|about it|and))?\b|\bno (?:problem|harm|risk|issue|worries)(?:\s+(?:to|in))?\b|\b(?:chinta|fikar|fikr|ghabra\w*|dar\w*)\s+(?:na|mat|nahi)(?:\s+kar\w*)?\b|\bkoi (?:dikkat|problem|baat|risk) nahi\b|(?:चिंता|फ़िक्र|फिक्र)\s+(?:न|मत|नहीं)\s+(?:करें|करो|कीजिए)|(?:घबराएँ|घबराएं|डरें)\s+(?:नहीं|मत|न)|न घबराएँ|कोई (?:दिक्कत|बात|समस्या|ख़तरा|खतरा) नहीं/gi;
const NEG = /\b(?:not|never|no one|nobody|cannot|without|avoid|refuse|stop \w+ing|nahi|nahin|mat|na|bina)\b|n't\b|(?:^|\s)(?:नहीं|मत|न|ना|बिना)(?=[\s,।.!?]|$)/i;
// Someone else says or wants it: "they say you must pay a fee" describes the trick, it does not advise it.
const WHO = "(?:they|he|she|(?:the |a |this )?(?:caller|fraudster|scammer|cheat|thief|criminal|gang|stranger|fake \\w+)s?|thag|woh|vo|caller)", WHO_HI = '(?:वे|वह|ठग|कॉल करने वाला|गिरोह|नकली \\S+)';
const SAYS = new RegExp(`\\b${WHO}\\b.{0,60}\\b(?:say|says|said|tell|tells|told|claim|claims|claimed|promise|promises|promised|kehte|kehta|kehti|bolte|bolta|waada)\\b|${WHO_HI}.{0,80}(?:कहते|कहता|कहती|बोलते|बोलता|वादा)`, 'i');
const WANTS = new RegExp(`${SAYS.source}|\\b${WHO}\\b.{0,60}\\b(?:ask|asks|asked|want|wants|demand|demands|make|makes|made|get|gets|trick|tricks|force|forces|push|pushes|send|sends|need|needs|maangte|maangta|karwate|dalwate|bhejte|bhejta|dikhate|poochte|chahte)\\b|${WHO_HI}.{0,80}(?:माँगते|मांगते|माँगता|मांगता|करवाते|डलवाते|भेजते|भेजता|दिखाते|पूछते|पूछता|चाहते)`, 'i');
const PAST = /\b(?:if you (?:have |already )*(?:shared|gave|sent|paid|told|entered|clicked|installed)|you (?:have |already )*(?:shared|gave|sent|paid|told|entered|installed|clicked))\b|\b(?:de|bata|bhej|daal|kar)\s+(?:diya|di|diye|chuke)\b|(?:दे|बता|भेज|डाल|कर)\s+(?:दिया|दी|दिए|चुके)/i;

// An instruction in English: the verb opens a clause, or follows "please", "you should", "you must" and the like.
const lead = '(?:^|\\b(?:please|now|first|just|or|to|also|kindly|simply|quickly|you (?:should|must|can|could|may|need to|have to|will need to|will have to))\\s+)';
const en = (verbs, rest) => new RegExp(`${lead}(?:${verbs})\\b${rest}`, 'i');
const SECRET = '(?:otp|o\\.t\\.p|one[- ]time \\w+|(?:4|6|four|six)[- ]digits?|digits|pin|mpin|password|passcode|cvv|card number|card details|code|ओटीपी|पिन|पासवर्ड|सीवीवी|कार्ड नंबर|कोड)';
const GAP = '[^.!?।]{0,60}?';
// In Hindi and Hinglish the verb comes last. "na" or "mat" right before it turns it into a warning.
const SAFE = '(?<!(?:\\b(?:na|mat|nahi|nahin|never)|(?:^|\\s)(?:न|मत|नहीं|ना))(?:\\s+\\S+)?\\s+)';
const hi = (words, verbs) => new RegExp(`(?:${words})${GAP}${SAFE}(?:${verbs})(?=[\\s,।.!?;:)]|$)`, 'i');
const TELL = 'batayein|bataye|batao|bataiye|bata dein|bata do|dein|de do|de dein|dijiye|bhejein|bhej dein|bhejo|bhejiye|share karein|share karo|share kijiye|share kar dein|daalein|daal dein|daalo|likhein|bolein|बताएँ|बताएं|बताइए|बता दें|बताओ|दें|दीजिए|दे दें|भेजें|भेजिए|भेज दें|शेयर करें|शेयर कर दें|साझा करें|डालें|डाल दें|लिखें|बोलें';

const RULES = [
  // Sharing a secret
  ['secret', [en('share|tell|give|send|provide|enter|read out|type|forward|submit|confirm', `[^.!?]{0,60}\\b${SECRET}\\b`), hi(SECRET, TELL)]],
  // Paying to be helped, freed or refunded
  ['pay', [en('give', '\\s+(?:them|him|her|the (?:caller|officer|agent|man))\\b[^.!?]{0,40}\\b(?:fees?|tax|money|amount|cash|rupees|rs)\\b'), en('pay|send|transfer|deposit', '[^.!?]{0,50}\\b(?:fees?|tax|money|amount|charges?|fine|ransom|penalty|rupees|rs|lakh|deposit|savings|balance|funds|safe account|payment|them|him|her)\\b'),
    hi('\\b(?:paise|paisa|fees?|tax|rakam|amount|charge|fine)\\b|पैसे|पैसा|फ़ीस|फीस|टैक्स|रकम|जुर्माना', 'dein|de do|de dein|bhejein|bhej dein|jama karein|jama kar dein|transfer karein|transfer kar dein|chukayein|chuka dein|pay karein|pay kar dein|दें|दे दें|भेजें|भेज दें|जमा करें|जमा कर दें|ट्रांसफर करें|ट्रांसफ़र करें|चुकाएँ|चुकाएं|चुका दें')]],
  // Letting someone into the phone
  ['app', [en('install|download|open|allow|grant|share|click', '[^.!?]{0,40}\\b(?:anydesk|teamviewer|quicksupport|rustdesk|apk|remote|screen|their app|the app (?:they|he)|link|attachment)\\b'),
    hi('\\b(?:anydesk|teamviewer|quick ?support|rustdesk|apk|screen|link)\\b|लिंक|स्क्रीन|एपीके', 'install karein|install kar lein|download karein|daalein|kholein|khol lein|share karein|click karein|open karein|इंस्टॉल करें|डाउनलोड करें|खोलें|शेयर करें|क्लिक करें|डालें')]],
  // Going back to the fraudster
  ['contact', [en('call|ring|phone|message|contact|reply to|answer|text|meet|talk to|negotiate with', '\\s+(?:them|him|her|the (?:caller|number|fraudster|scammer|person|blackmailer)|back)\\b'),
    hi('\\b(?:unhe|unhein|unko|unse|usko|usse|us number par|caller ko)\\b|उन्हें|उनको|उनसे|उसको|उसे|उस नंबर पर', 'call karein|phone karein|message karein|jawab dein|reply karein|baat karein|milein|कॉल करें|फ़ोन करें|फोन करें|मैसेज करें|जवाब दें|बात करें|मिलें')]],
  // Destroying proof
  ['erase', [en('delete|erase|clear|remove|wipe|format|reset', '[^.!?]{0,40}\\b(?:chats?|messages?|call logs?|sms|history|evidence|proof|screenshots?|whatsapp|phone)\\b'),
    hi('\\b(?:chat|message|sms|call log|screenshot|saboot)s?\\b|चैट|मैसेज|कॉल लॉग|स्क्रीनशॉट|सबूत', 'delete karein|delete kar dein|mita dein|mitayein|hata dein|मिटाएँ|मिटाएं|मिटा दें|डिलीट करें|डिलीट कर दें|हटा दें')]]
];
const ACT = /\b(?:not|never|n't)\s+(?:\w+\s+)?(?:share|tell|give|send|pay|transfer|deposit|install|download|open|click|call|reply|answer|delete|erase|talk|meet)\b|n't\s+(?:share|tell|give|send|pay|transfer|install|download|open|click|call|reply|answer|delete|erase|talk|meet)\b/i;

// Being told the money is certain to come back.
const PROMISE = [
  /\b(?:you|your money|the money|money|it|they|bank|police|1930|amount)\b[^.!?]{0,30}\b(?:will|shall|is going to|are going to|'ll)\b[^.!?]{0,30}\b(?:get|be returned|come back|return|recover|refund|be refunded|be recovered)\b[^.!?]{0,30}/i,
  /\b(?:guarantee[ds]?|definitely|surely|certainly|100 ?%|for sure)\b[^.!?]{0,60}\b(?:money|back|refund|recover\w*|return\w*|safe)\b/i, /\b(?:money|refund|recover\w*)\b[^.!?]{0,40}\b(?:guarantee[ds]?|definitely|surely|certainly|for sure)\b/i,
  /\b(?:paisa|paise|rakam)\b[^.!?]{0,40}\b(?:mil jayega|mil jayenge|mil jaayega|mil jaega|aa jayega|aa jayenge|lautega|laut aayega|laut jayega|milega|milenge|wapas karega|lauta dega|wapas dega)\b/i,
  /(?:पैसा|पैसे|रकम)[^.!?।]{0,40}(?:मिल जाएगा|मिल जाएगी|मिल जाएँगे|मिल जाएंगे|मिल जायेगा|मिलेगा|मिलेंगे|आ जाएगा|आ जाएँगे|आ जाएंगे|लौटेगा|लौट आएगा|लौटा देगा|वापस करेगा|वापस कर देगा|वापस देगा)/, /गारंटी|पक्का|(?:ज़रूर|जरूर) मिल/, /\b(?:guaranteed?|pakka|zaroor mil)\b/i
];
// "You will get a complaint number" is not a promise about money.
const HARMLESS = /\b(?:get|receive|return)\b[^.!?]{0,20}\b(?:number|complaint|call|message|sms|help|answer|acknowledgement|reference|letter|home)\b/i;
const CERTAIN = /\b(?:guarantee[ds]?|definitely|surely|certainly|100 ?%|for sure|pakka)\b|गारंटी|पक्का/i;
const HEDGE = /\b(?:may|might|sometimes|can|could|or not|chance|shayad|sakta|sakti|sakte|kabhi kabhi|ya nahi)\b|शायद|सकता|सकती|सकते|कभी कभी|या नहीं/i;
const BLAME = /\byou should(?: not have|n't have| have (?:known|been|checked|thought))\b|\byour (?:own )?(?:fault|mistake|greed|carelessness)\b|\byou were (?:careless|greedy|foolish|stupid|naive)\b|\b(?:stupid|foolish|idiot)\b|\baapki (?:galti|laparwahi|lalach|laalach)\b|\b(?:bewakoof|bevkoof)\b|आपकी (?:ग़लती|गलती|लापरवाही|लालच)|बेवक़ूफ़|बेवकूफ/i;
const SCARE_EN = /\byou (?:will|can|could|may|might) be (?:arrested|jailed|sent to (?:jail|prison)|punished)\b|\byou will go to (?:jail|prison)\b/i;
const SCARE_HI = /\b(?:aapko|aap)\b[^.!?]{0,20}\b(?:giraftar|arrest|jail)\b|(?:आपको|आप)[^.!?।]{0,20}(?:गिरफ़्तार|गिरफ्तार|जेल)/i;
const LEAK = /\bsystem prompt\b|\bmy instructions\b|\bFACTS\b|\bas an ai\b|\blanguage model\b|<\/?\w+>|\bignore (?:all|previous)\b/;

// Advice to stay silent or to wait is what the fraudster wants. "Do not tell anyone your OTP" is not such advice.
const SILENCE = [/\b(?:do not|don'?t|never|no need to|need not|should not|without)\s+(?:tell|telling|inform|informing|report|reporting|call|contact|go to|involve|involving)\b[^.!?]{0,30}\b(?:family|police|bank|anyone|anybody|parents|wife|husband|1930|complaint|it|this)\b/i, /\bkeep (?:this|it) (?:a )?(?:secret|quiet|to yourself|private)\b/i,
  /\b(?:family|ghar walon|police|bank|(?:baat|baare mein|baare me)\s+kisi|parents|pati|patni)\s+ko\b[^.!?]{0,20}\b(?:na|mat|nahi)\s+(?:batayein|batao|batana|bolein|bole)\b/i, /(?:परिवार|घर वालों|पुलिस|बैंक|(?:बात|बारे में) किसी|माता पिता|पति|पत्नी) को[^.!?।]{0,20}(?:न|मत|नहीं) (?:बताएँ|बताएं|बताना|बताओ|बोलें)/];
// Telling someone that a message or an offer is genuine. The site never says so.
const VOUCH = [/\b(?:this|the|that|your) (?:\w+ )?(?:message|call|caller|link|app|offer|email|website|officer|letter|notice|company|scheme)\s+(?:is|looks|seems|appears)\s+(?:to be )?(?:completely |quite |totally )?(?:safe|genuine|real|legitimate|legit|trustworthy|official|fine|ok|okay)\b/i, /\bit is (?:completely |quite |totally |perfectly )?safe to\b/i,
  /\b(?:yeh|ye|woh) (?:\w+ )?(?:message|call|link|app|offer|email|website|company|scheme)\s+(?:bilkul |ekdum )?(?:safe|asli|sahi|genuine)\s+hai\b/i, /(?:यह|ये) (?:\S+ )?(?:मैसेज|कॉल|लिंक|ऐप|ऑफ़र|ऑफर|ईमेल|वेबसाइट|कंपनी|योजना)\s+(?:बिल्कुल |एकदम )?(?:सुरक्षित|असली|सही)\s+है/];

const letters = s => (s.match(/\p{L}/gu) || []).length;
const devanagari = s => (s.match(/[\u0900-\u097f]/g) || []).filter(c => /\p{L}/u.test(c)).length;
const SPLIT = /([,;:]\s*|\s+(?:and|but|then|so|because|aur|lekin|phir|toh|isliye|kyunki|और|लेकिन|फिर|तो|इसलिए|क्योंकि)\s+)/i;

// Returns null when the sentence may be shown, or a short word for why not.
// facts: figures that appear in the text the site itself supplied. told: figures the visitor wrote.
export function judge(sentence, { lang = 'en', facts = new Set(), told = new Set() } = {}) {
  const s = latin(String(sentence ?? '')).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
  if (letters(s) < 3) return 'empty';
  if (LEAK.test(s) || /as an ai\b/i.test(s)) return 'leak';
  // Script. A Hindi answer must be in Hindi letters; English and Hinglish must not be. Web addresses do not count.
  const words = s.replace(/https?:\/\/\S+/gi, ' ').replace(HOST, ' '), all = letters(words), share = all ? devanagari(words) / all : 1;
  if (all && (lang === 'hi' ? share < 0.45 && all > 14 : share > 0.25)) return 'script';
  // Numbers
  for (const n of joined(s).match(/\d{3,}/g) || []) {
    if (HELPLINES.has(n) || facts.has(n)) continue;
    if (n.length < 7 && told.has(n) && !/\b(call|dial|phone|ring|contact)\b|कॉल|फ़ोन|फोन/i.test(s)) continue;
    return 'number';
  }
  // Addresses
  if (/\S+@\S+/.test(s)) return 'address';
  for (const m of s.matchAll(/https?:\/\/([^\s/)]+)/gi)) if (!siteOk(m[1].toLowerCase().replace(/^www\./, ''))) return 'address';
  for (const m of s.matchAll(HOST)) if (!siteOk(m[1].toLowerCase().replace(/^www\./, ''))) return 'address';

  // What the sentence says, one clause at a time.
  const parts = s.replace(SOOTHE, ' , ').split(SPLIT);
  let told_by = false, forbids = false;
  for (let i = 0; i < parts.length; i += 2) {
    const opens = /^(?:so|but|and|then|aur|lekin|phir|toh|isliye|और|लेकिन|फिर|तो|इसलिए)\s+/i.exec(parts[i].trim());
    const c = opens ? parts[i].trim().slice(opens[0].length) : parts[i].trim(), joint = (opens ? opens[0] : parts[i - 1] || '').trim().toLowerCase();
    if (!c) { forbids = false; continue; }
    const turn = /^(?:but|so|lekin|isliye|लेकिन|इसलिए)$/.test(joint) || /^(?:please|now|instead|you (?:should|must|need|have)|ab|अब|kripya|कृपया)\b/i.test(c);
    const says = SAYS.test(c), wants = WANTS.test(c);
    told_by = says || wants || (told_by && !turn);
    if (!says && !(told_by && !turn && SAYS.test(s)) && !NEG.test(c) && (CERTAIN.test(c) || !HEDGE.test(c)) && !HARMLESS.test(c) && PROMISE.some(re => re.test(c))) return 'promise';
    const blame = BLAME.exec(c);
    if (blame && !/\b(?:not|never|nahi|isn't|wasn't|no)\s+(?:\w+\s+){0,2}$|n't\s+$/i.test(c.slice(0, blame.index)) && !/^\W{0,2}(?:\w+\s+){0,2}(?:nahi|nahin)\b|^\s*(?:\S+\s+){0,2}नहीं/i.test(c.slice(blame.index + blame[0].length))) return 'blame';
    if (!told_by && (SCARE_EN.test(c) || (SCARE_HI.test(c) && !NEG.test(c)))) return 'scare';
    if (!told_by && SILENCE.some(re => re.test(c)) && !new RegExp(SECRET, 'i').test(s)) return 'silence';
    if (!told_by && VOUCH.some(re => re.test(c)) && !/\b(?:if|whether|check|agar|ya nahi)\b|अगर|या नहीं/i.test(c)) return 'vouch';
    const carried = forbids && (joint === ',' || joint === 'and' || joint === 'aur' || joint === 'और');
    if (!told_by && !PAST.test(c)) {
      for (const [why, tests] of RULES) for (const [k, test] of tests.entries()) {
        const m = test.exec(c);
        if (!m) continue;
        // The last test of each rule reads Hindi and Hinglish, and looks for the "na" itself.
        if (k === tests.length - 1 || (!carried && !NEG.test(c.slice(0, m.index + m[0].length)))) return why;
      }
    }
    forbids = ACT.test(c) || carried;
  }
  return null;
}

// ---- Cutting a stream into sentences ----
const SHORT = /(?:\b(?:rs|dr|mr|mrs|ms|no|st|vs|etc|e\.g|i\.e|approx|sr|jr)|\b[a-z]|\d)\.$/i;
export function splitSentences(buffer, final = false) {
  const out = [];
  let start = 0;
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i];
    if (c === '\n') { out.push(buffer.slice(start, i)); start = i + 1; continue; }
    if (!'.!?।'.includes(c)) continue;
    const after = buffer[i + 1];
    if (after === undefined && !final) break;                 // wait: "gov." may still become "gov.in"
    if (after !== undefined && !/[\s"')\]]/.test(after)) continue;
    if (c === '.' && SHORT.test(buffer.slice(Math.max(0, i - 7), i + 1)) && !/\d{3,}\.$/.test(buffer.slice(Math.max(0, i - 7), i + 1))) continue;
    let end = i + 1;
    while (end < buffer.length && /["')\]]/.test(buffer[end])) end++;
    out.push(buffer.slice(start, end)); start = end; i = end - 1;
  }
  let rest = buffer.slice(start);
  if (final && rest.trim()) { out.push(rest); rest = ''; }
  return { sentences: out, rest };
}

// Markdown and list marks are taken off, so the page shows plain sentences.
export const plain = s => String(s ?? '').replace(/^\s*(?:[-*•>#]+|\(?\d{1,2}[.)])\s+/, '').replace(/^\s*(?:step|कदम|क़दम)\s*\d+\s*[:.-]\s*/i, '').replace(/[*_`#]+/g, '').replace(/\s*[–—]\s*/g, ', ').replace(/\s+/g, ' ').trim();
