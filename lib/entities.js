// Pulls the identifiers out of a case write-up with plain pattern matching: phone numbers, payment IDs, links,
// bank accounts, transaction references, amounts and dates. No model is involved, so the same text always gives
// the same list, and nothing here looks anything up: the list is for the complaint draft and for spotting
// two cases that name the same number or account.
import { findLinks } from './signals.js';

const KINDS = ['phone', 'upi', 'account', 'ifsc', 'txn', 'link', 'email', 'crypto', 'handle', 'amount', 'date'];
export const ENTITY_KINDS = KINDS;
// Kinds that identify the other side of a transaction or conversation, so two cases can be matched on them.
export const LINK_KINDS = ['phone', 'upi', 'account', 'link', 'email', 'crypto', 'handle', 'txn'];

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const UNITS = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, cr: 1e7 };

const near = (text, index, length, re, before = 30, after = 0) => re.test(text.slice(Math.max(0, index - before), index + length + after));

function luhn(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

const ACCOUNT_WORD = /\b(a\/c|acc(?:oun)?t?|account|khata|khate|beneficiary|bank)\b[^.\n]{0,24}$/i;
const CARD_WORD = /\b(card|debit|credit|cvv|visa|master ?card|rupay|amex)\b/i;
const AADHAAR_WORD = /\b(aadhaar|aadhar|adhar|uid|uidai)\b|आधार/i;
const TXN_WORD = /\b(utr|rrn|ref(?:erence)?|txn|transaction|trans(?:action)? id|upi ref)\b[^.\n]{0,24}$/i;

// Hides what a victim should never have to hand over: card numbers, Aadhaar and PAN, and the values of codes and
// passwords. Bank account numbers and transaction references stay, because a complaint cannot be acted on without them.
export function redactCase(input) {
  let text = String(input ?? '');
  text = text.replace(/(?<![\d])(?:\d[ -]?){12,18}\d(?![\d])/g, (m, offset) => {
    const digits = m.replace(/\D/g, '');
    const before = text.slice(Math.max(0, offset - 30), offset);
    if (ACCOUNT_WORD.test(before) || TXN_WORD.test(before)) return m;
    if (digits.length >= 13 && digits.length <= 19 && (luhn(digits) || CARD_WORD.test(before))) return '[card number removed]';
    return m;
  });
  text = text.replace(/(?<![\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?![\d])/g, (m, offset) => (near(text, offset, m.length, AADHAAR_WORD, 40, 20) ? '[Aadhaar number removed]' : m));
  text = text.replace(/\b[A-Za-z]{3}[PCHABGJLFTpchabgjlft][A-Za-z]\d{4}[A-Za-z]\b/g, '[PAN removed]');
  text = text.replace(/\b(otp|pin|mpin|cvv|password|passcode)\b(\s*(?:is|was|:|=|-)?\s*)[A-Za-z0-9@#$%^&*!]{3,20}\b/gi, (m, word, gap) => (/\d/.test(m.slice(word.length)) ? `${word}${gap}[removed]` : m));
  return text;
}

export function parseAmount(raw) {
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|lakhs?|lacs?|crores?|cr)?/i.exec(String(raw));
  if (!m) return null;
  const n = Number.parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * (UNITS[(m[2] || '').toLowerCase()] || 1));
}

// Returns [{kind, value, shown}], without repeats. `value` is the tidy form used to match cases; `shown` is as written.
export function extractEntities(input) {
  const text = String(input ?? '').normalize('NFKC').slice(0, 20000);
  const out = [], seen = new Set();
  const add = (kind, value, shown) => {
    const key = `${kind}|${value}`;
    if (!value || seen.has(key) || out.filter(e => e.kind === kind).length >= 25) return;
    seen.add(key);
    out.push({ kind, value: String(value).slice(0, 200), shown: String(shown ?? value).trim().slice(0, 200) });
  };
  const taken = [];                       // spans already claimed, so a UTR is not also read as a phone number
  const free = (i, len) => !taken.some(([a, b]) => i < b && i + len > a);
  const claim = (i, len) => taken.push([i, i + len]);

  // Links and web addresses first (they can contain digits). The part of an email address after the @ is not a link.
  const EMAIL = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/g;
  for (const { raw, host } of findLinks(text.replace(EMAIL, m => ' '.repeat(m.length)).toLowerCase())) add('link', host.replace(/^www\./, ''), raw);
  for (const m of text.matchAll(/\b(?:https?:\/\/|www\.)\S+/gi)) claim(m.index, m[0].length);
  for (const m of text.matchAll(/\b(?:t\.me|telegram\.me)\/([A-Za-z0-9_+]{4,40})/gi)) { add('handle', `t.me/${m[1].toLowerCase()}`, m[0]); claim(m.index, m[0].length); }

  // Email addresses, then payment IDs (name@bank with no dot after the @).
  for (const m of text.matchAll(EMAIL)) { add('email', m[0].toLowerCase(), m[0]); claim(m.index, m[0].length); }
  for (const m of text.matchAll(/(?<![A-Za-z0-9._-])[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9]{1,24}(?![A-Za-z0-9.-]*\.[A-Za-z])/g)) {
    if (!free(m.index, m[0].length)) continue;
    add('upi', m[0].toLowerCase(), m[0]); claim(m.index, m[0].length);
  }

  // Crypto wallet addresses.
  for (const m of text.matchAll(/\b(?:0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|T[1-9A-HJ-NP-Za-km-z]{33})\b/g)) { add('crypto', m[0], m[0]); claim(m.index, m[0].length); }

  // IFSC codes (four letters, a zero, six more).
  for (const m of text.matchAll(/\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b/g)) if (/\d/.test(m[0].slice(5)) || /ifsc/i.test(text.slice(Math.max(0, m.index - 20), m.index))) { add('ifsc', m[0].toUpperCase(), m[0]); claim(m.index, m[0].length); }

  // Transaction references: a word such as UTR or "transaction id", then the reference itself.
  for (const m of text.matchAll(/\b(?:utr|rrn|upi ref(?:erence)?|ref(?:erence)?|txn|transaction|trans(?:action)?)\s*(?:id|no\.?|number|ref(?:erence)?)?\s*(?:is|was)?\s*[:#.-]?\s*([A-Za-z0-9]{8,22})\b/gi)) {
    const ref = m[1];
    if ((ref.match(/\d/g) || []).length < 6) continue;
    const at = m.index + m[0].length - ref.length;
    add('txn', ref.toUpperCase(), ref); claim(at, ref.length);
  }

  // Bank account numbers: 9 to 18 digits with a word like "account" just before.
  for (const m of text.matchAll(/(?<![\d])\d{9,18}(?![\d])/g)) {
    if (!free(m.index, m[0].length)) continue;
    if (ACCOUNT_WORD.test(text.slice(Math.max(0, m.index - 30), m.index))) { add('account', m[0], m[0]); claim(m.index, m[0].length); }
  }

  // Phone numbers: Indian mobiles (written with or without +91 / 0) and other numbers written with a + country code.
  for (const m of text.matchAll(/(?<![\d@])(?:\+?91[\s-]?|0)?([6-9]\d{4})[\s-]?(\d{5})(?![\d])/g)) {
    if (!free(m.index, m[0].length)) continue;
    add('phone', `+91${m[1]}${m[2]}`, m[0]); claim(m.index, m[0].length);
  }
  for (const m of text.matchAll(/(?<![\d\w])\+(?!91[\s-]?[6-9])\d{1,3}[\s-]?\d{2,5}[\s-]?\d{3,5}[\s-]?\d{0,5}(?![\d])/g)) {
    if (!free(m.index, m[0].length)) continue;
    const digits = m[0].replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 15) { add('phone', `+${digits}`, m[0]); claim(m.index, m[0].length); }
  }

  // Chat handles written with an @.
  for (const m of text.matchAll(/(?<![A-Za-z0-9._%+-])@([A-Za-z][A-Za-z0-9_.]{3,31})\b/g)) if (free(m.index, m[0].length)) add('handle', `@${m[1].toLowerCase()}`, m[0]);

  // Amounts of money.
  const money = [
    /(?:₹|\brs\.?|\binr\b|\brupees?\b)\s*(\d[\d,]*(?:\.\d+)?(?:\s*(?:k|thousand|hazaar|hazar|lakhs?|lacs?|crores?|cr)\b)?)/gi,
    /(?<![\d.,])(\d[\d,]*(?:\.\d+)?\s*(?:thousand|hazaar|hazar|lakhs?|lacs?|crores?)\b|\d[\d,]*(?:\.\d+)?\s*(?:rupees?|rs\.?|\/-))/gi
  ];
  for (const re of money) for (const m of text.matchAll(re)) {
    if (!free(m.index, m[0].length)) continue;
    const value = parseAmount(m[1]);
    if (value && value >= 1 && value < 1e13) { add('amount', String(value), m[0]); claim(m.index, m[0].length); }
  }

  // Dates and times, kept as written.
  const dates = [
    new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\.?(?:,?\\s+\\d{4})?\\b`, 'gi'),
    new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, 'gi'),
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
    /\b\d{4}-\d{2}-\d{2}\b/g
  ];
  for (const re of dates) for (const m of text.matchAll(re)) if (free(m.index, m[0].length)) { add('date', m[0].toLowerCase().replace(/\s+/g, ' '), m[0]); claim(m.index, m[0].length); }

  return out;
}

// The largest amount named in the text, as a starting figure for the loss. The caseworker confirms it.
export function largestAmount(entities) {
  let max = 0;
  for (const e of entities) if (e.kind === 'amount') max = Math.max(max, Number(e.value) || 0);
  return max || null;
}

// ---- Whose identifier is it? ----
// A write-up names the other side's numbers and accounts, and often the complainant's own as well ("debited from her account 1234...").
// Only the other side's may ever be linked to another case, so the words just before each one are read. A caseworker can correct it.
export const ROLES = ['other', 'complainant', 'ignore'];
// Own word, up to two more words, a word for the thing ("my mother's phone", "our current account"), then only filler up to the identifier.
const THING = String.raw`(?:number|phone|mobile|contact|no\.?|acc(?:oun)?t?|account|a\/c|khata|khate|khaate|upi|vpa|email|mail|sim|whatsapp|bank|wallet|id)`;
const FILLER_WORDS = String.raw`(?:\s+(?:number|no\.?|id|is|was|hai|ka|ki|in|of|with|at|the|bank|savings?|current|salary|sbi|hdfc|icici|axis|pnb|bob|kotak|canara|account|a\/c|ending))*\s*[:(#-]*\s*$`;
const OWN = new RegExp(String.raw`\b(?:my|our|own|mera|meri|mere|apna|apne|apni|humara|hamara|humare|(?:victim|complainant|customer)'?s?)\b(?:\s+(?!(?:to|into|from|and|or|got|se|by|a)\b)[\p{L}'&.]+){0,2}?\s+${THING}${FILLER_WORDS}`, 'iu');
// Money that left "her account 1234": only read as the complainant's when a word such as "debited" comes before "from".
const LEFT_FROM = new RegExp(String.raw`\b(?:debited|deducted|withdrawn|taken|gone|went|cut|transferred|sent|paid|removed|moved)\b[^.\n]{0,40}?\b(?:from|out of)\s+(?:(?!to\b|into\b|mule|fraud|scam|suspect|beneficiary|caller|cheat)[\p{L}']+\s+){0,3}?(?:acc(?:oun)?t?|account|a\/c)${FILLER_WORDS}`, 'iu');
const LEFT_AFTER = /^\s*(?:se|say)\b[^.\n]{0,40}\b(?:kat|kaat|nikal|gay|gaye|gaya|chal|debit)/iu;

export function guessRole(text, entity, complainant = {}) {
  const body = String(text ?? '').normalize('NFKC');
  const digits = v => String(v ?? '').replace(/\D/g, '');
  const contact = String(complainant.contact || '').toLowerCase();
  if (contact && (entity.kind === 'phone' ? digits(contact).slice(-10).length === 10 && digits(contact).slice(-10) === digits(entity.value).slice(-10) : contact.includes(entity.value))) return 'complainant';
  if (!['phone', 'upi', 'account', 'email'].includes(entity.kind)) return 'other';
  const spots = [];
  for (let i = body.indexOf(entity.shown); i !== -1 && spots.length < 12; i = body.indexOf(entity.shown, i + entity.shown.length)) spots.push(i);
  if (!spots.length) return 'other';
  // One mention on the other side is enough: "sent to 98..., the same number later called my number 98...".
  const own = spots.map(i => {
    const before = body.slice(Math.max(0, i - 110), i).split(/[\n]|\.\s/).pop(), after = body.slice(i + entity.shown.length, i + entity.shown.length + 60);
    return OWN.test(before) || (entity.kind === 'account' && (LEFT_FROM.test(before) || LEFT_AFTER.test(after)));
  });
  return own.every(Boolean) ? 'complainant' : 'other';
}

// Reads identifiers someone typed or pasted to look up: one, a list, or a whole message.
// Returns {found: [{kind, value, shown}], unread: [text]}.
export function readIdentifiers(input) {
  const text = String(input ?? '').normalize('NFKC').slice(0, 20000);
  const found = extractEntities(text).filter(e => LINK_KINDS.includes(e.kind) || e.kind === 'ifsc');
  const have = new Set(found.map(e => `${e.kind}|${e.value}`)), unread = [];
  const add = (kind, value, shown) => { if (!have.has(`${kind}|${value}`)) { have.add(`${kind}|${value}`); found.push({ kind, value, shown }); } };
  // A list has one item to a line, or commas between items. Bare items carry no words such as "account" to go by.
  for (const piece of text.split(/[\n,;]+/).map(x => x.trim().replace(/^['"]+|['"]+$/g, '')).filter(Boolean)) {
    if (/\s/.test(piece.replace(/^\+?[\d\s-]+$/, m => m.replace(/[\s-]/g, '')))) continue;      // a sentence, already read above
    const bare = piece.replace(/[\s-]/g, '');
    if (found.some(e => e.shown.replace(/[\s-]/g, '').toLowerCase().includes(bare.toLowerCase()) || bare.toLowerCase().includes(String(e.shown).replace(/[\s-]/g, '').toLowerCase()))) continue;
    if (/^\d{9,18}$/.test(bare)) add('account', bare, piece);
    else if (/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(piece)) add('link', piece.toLowerCase().replace(/^www\./, ''), piece);
    else if (unread.length < 20) unread.push(piece.slice(0, 80));
  }
  return { found, unread };
}
