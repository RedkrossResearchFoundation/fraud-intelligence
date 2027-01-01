// What an identifier says about itself, worked out on this computer with no lookup anywhere: which bank runs a payment ID,
// which country a number belongs to, which chain a wallet is on, and whether a link is dressed up as someone else's.
// It never says who owns an identifier. That is for the bank, the telecom company or the police.
import { judgeLinks, isOfficialHost, isShortener } from './signals.js';

// Payment app and the bank behind each handle, from NPCI's list of third-party apps (read on 26 December 2026).
// A handle outside this list usually belongs to the bank whose name it carries.
const HANDLES = {
  apl: ['Amazon Pay', 'Axis Bank'], yapl: ['Amazon Pay', 'Yes Bank'], rapl: ['Amazon Pay', 'RBL Bank'], abfspay: ['Bajaj Finserv', 'Axis Bank'], axisb: ['CRED', 'Axis Bank'],
  idfcbank: ['Fave or Ultracash', 'IDFC FIRST Bank'], fkaxis: ['Flipkart', 'Axis Bank'], okaxis: ['Google Pay', 'Axis Bank'], okhdfcbank: ['Google Pay', 'HDFC Bank'],
  okicici: ['Google Pay', 'ICICI Bank'], oksbi: ['Google Pay', 'State Bank of India'], yesg: ['Groww', 'Yes Bank'], jupiteraxis: ['Jupiter', 'Axis Bank'], goaxb: ['Kiwi', 'Axis Bank'],
  ikwik: ['MobiKwik', 'HDFC Bank'], naviaxis: ['Navi', 'Axis Bank'], niyoicici: ['Niyo', 'ICICI Bank'], ybl: ['PhonePe', 'Yes Bank'], ibl: ['PhonePe', 'ICICI Bank'], axl: ['PhonePe', 'Axis Bank'],
  pingpay: ['Samsung Pay', 'Axis Bank'], shriramhdfcbank: ['Shriram One', 'HDFC Bank'], sliceaxis: ['slice', 'Axis Bank'], tapicici: ['Tata Neu', 'ICICI Bank'], timecosmos: ['Timepay', 'Cosmos Bank'],
  waicici: ['WhatsApp', 'ICICI Bank'], waaxis: ['WhatsApp', 'Axis Bank'], wahdfcbank: ['WhatsApp', 'HDFC Bank'], wasbi: ['WhatsApp', 'State Bank of India'], abcdicici: ['Aditya Birla Capital', 'ICICI Bank'],
  paytm: ['Paytm', 'Yes Bank'], ptyes: ['Paytm', 'Yes Bank'], ptaxis: ['Paytm', 'Axis Bank'], pthdfc: ['Paytm', 'HDFC Bank'], ptsbi: ['Paytm', 'State Bank of India']
};

// The first four letters of an IFSC name the bank.
const IFSC = {
  SBIN: 'State Bank of India', HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', KKBK: 'Kotak Mahindra Bank', YESB: 'Yes Bank', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank', UBIN: 'Union Bank of India', IDIB: 'Indian Bank', IOBA: 'Indian Overseas Bank', BKID: 'Bank of India', CBIN: 'Central Bank of India', UCBA: 'UCO Bank', MAHB: 'Bank of Maharashtra',
  PSIB: 'Punjab and Sind Bank', INDB: 'IndusInd Bank', IDFB: 'IDFC FIRST Bank', FDRL: 'Federal Bank', SIBL: 'South Indian Bank', KARB: 'Karnataka Bank', KVBL: 'Karur Vysya Bank', CIUB: 'City Union Bank',
  RATN: 'RBL Bank', BDBL: 'Bandhan Bank', AUBL: 'AU Small Finance Bank', UJVN: 'Ujjivan Small Finance Bank', ESFB: 'Equitas Small Finance Bank', AIRP: 'Airtel Payments Bank', FINO: 'Fino Payments Bank',
  IPOS: 'India Post Payments Bank', JIOP: 'Jio Payments Bank', DBSS: 'DBS Bank India', SCBL: 'Standard Chartered Bank', HSBC: 'HSBC', JAKA: 'Jammu and Kashmir Bank', TMBL: 'Tamilnad Mercantile Bank'
};

// Longest code first when matching.
const COUNTRIES = {
  1: 'the United States or Canada', 7: 'Russia or Kazakhstan', 20: 'Egypt', 27: 'South Africa', 33: 'France', 44: 'the United Kingdom', 49: 'Germany', 60: 'Malaysia', 61: 'Australia', 62: 'Indonesia', 63: 'the Philippines',
  65: 'Singapore', 66: 'Thailand', 84: 'Vietnam', 86: 'China', 91: 'India', 92: 'Pakistan', 94: 'Sri Lanka', 95: 'Myanmar', 212: 'Morocco', 225: 'Ivory Coast', 229: 'Benin', 233: 'Ghana', 234: 'Nigeria', 251: 'Ethiopia',
  254: 'Kenya', 852: 'Hong Kong', 855: 'Cambodia', 856: 'Laos', 880: 'Bangladesh', 960: 'the Maldives', 966: 'Saudi Arabia', 971: 'the United Arab Emirates', 977: 'Nepal'
};
export function countryOf(phone) {
  const digits = String(phone).replace(/\D/g, '');
  for (const n of [3, 2, 1]) if (COUNTRIES[digits.slice(0, n)]) return { code: digits.slice(0, n), name: COUNTRIES[digits.slice(0, n)] };
  return null;
}

// Big sites and services that turn up in thousands of honest messages. Two cases naming one of them have nothing in common.
const PLATFORMS = ['whatsapp.com', 'wa.me', 't.me', 'telegram.me', 'telegram.org', 'facebook.com', 'fb.com', 'instagram.com', 'youtube.com', 'youtu.be', 'gmail.com', 'outlook.com', 'yahoo.com', 'linkedin.com', 'x.com', 'twitter.com',
  'olx.in', 'quikr.com', 'indiamart.com', 'zoom.us', 'skype.com', 'microsoft.com', 'apple.com', 'forms.gle', 'anydesk.com', 'teamviewer.com', 'naukri.com', 'shaadi.com', 'binance.com', 'wazirx.com', 'coindcx.com', 'myntra.com', 'swiggy.com', 'zomato.com'];
export const isNeutral = (kind, value) => kind === 'link' && (isOfficialHost(value) || isShortener(value) || PLATFORMS.some(d => value === d || value.endsWith(`.${d}`)));

const chainOf = v => (v.startsWith('0x') ? ['Ethereum or a chain like it', `https://etherscan.io/address/${v}`] : v.startsWith('T') ? ['TRON (USDT is often sent on it)', `https://tronscan.org/#/address/${v}`] : ['Bitcoin', `https://mempool.space/address/${v}`]);

// Returns {facts: [text], worry: {weight, label} | null, act: who can act on it, or null, checks: [{label, url, how}]}.
export function cluesFor(kind, value) {
  const facts = [], checks = [];
  let worry = null, act = null;
  const suspectSearch = { label: 'Suspect Search on cybercrime.gov.in', url: 'https://cybercrime.gov.in/', how: 'Open "Report and Check Suspect". It lists identifiers named in complaints; no result does not mean safe.' };
  if (kind === 'phone') {
    const c = countryOf(value);
    if (c && c.code !== '91') { facts.push(`The number is from ${c.name} (+${c.code}).`); worry = { weight: 3, label: 'The number is from outside India.' }; }
    else if (c) facts.push('An Indian mobile number. Numbers move between companies, so the first digits do not show who runs it now.');
    act = 'The telecom company, through the police or a Sanchar Saathi report';
    checks.push({ ...suspectSearch, how: `${suspectSearch.how} Leave out +91 when you search.` }, { label: 'Report the call or message on Sanchar Saathi (Chakshu)', url: 'https://sancharsaathi.gov.in/', how: 'For fraud calls, SMS and WhatsApp messages.' });
  } else if (kind === 'upi') {
    const handle = value.split('@')[1] || '', known = Object.hasOwn(HANDLES, handle) ? HANDLES[handle] : null;
    if (known) { facts.push(`@${handle} is a ${known[0]} handle run through ${known[1]}.`); act = `${known[1]} (the bank behind @${handle}) and ${known[0]}`; }
    else { facts.push(`@${handle} is not in the list of app handles, so it is probably a bank's own handle or a new one.`); act = `The bank or app that runs @${handle}`; }
    const name = value.split('@')[0];
    if (/(refund|support|help|care|kyc|cashback|reward|prize|customs|police|cbi|rbi|court|lottery|verify)/.test(name)) worry = { weight: 5, label: 'The payment ID uses an official-sounding word. Anyone can choose such a name.' };
    checks.push(suspectSearch);
  } else if (kind === 'account') {
    act = 'The bank that holds the account'; facts.push('Find the bank from the IFSC in the same case. The account number alone does not show it.');
    checks.push(suspectSearch);
  } else if (kind === 'ifsc') {
    const bank = IFSC[value.slice(0, 4)];
    if (bank) { facts.push(`The code belongs to ${bank}.`); act = bank; }
  } else if (kind === 'link') {
    if (isOfficialHost(value)) facts.push('This is an official or well-known website.');
    else if (isNeutral(kind, value)) facts.push('This is a large public service. Seeing it in two cases does not link them.');
    const w = judgeLinks(value.includes('/') ? value : `http://${value}/`);
    if (w) worry = { weight: w.weight, label: w.label };
    act = 'The domain seller and the hosting company, and the brand being copied';
    checks.push({ label: 'Who registered the domain, and when (ICANN Lookup)', url: 'https://lookup.icann.org/', how: 'A domain made a few days ago is a warning sign.' }, suspectSearch);
  } else if (kind === 'crypto') {
    const [chain, url] = chainOf(value);
    facts.push(`The address looks like ${chain}.`); act = 'The exchange the money came from or goes to, through the police';
    checks.push({ label: 'See its payments on a public explorer', url, how: 'Opens an outside site, which will see the address you look at.' });
  } else if (kind === 'email') {
    act = 'The email company, through the police'; checks.push(suspectSearch);
  } else if (kind === 'handle') {
    act = 'The chat app, through its in-app report'; checks.push(suspectSearch);
  } else if (kind === 'txn') { facts.push('A transaction reference. Two cases naming the same one are about the same payment.'); act = 'The bank that sent the money'; }
  return { facts, worry, act, checks };
}
