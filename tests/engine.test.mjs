import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, levelOf, mergeAi } from '../lib/engine.js';
import { redact, normalise } from '../lib/text.js';
import { judgeLinks } from '../lib/signals.js';
import { loadMatrixSource, normalise as normaliseMatrix } from '../scripts/build-data.mjs';
import data from '../data/matrix.js';

test('data/matrix.js is in step with the data files in public/', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(normaliseMatrix(loadMatrixSource()))), data, 'run "npm run build:data" after changing public/*.js');
  assert.deepEqual(data.counts, { tactics: 20, techniques: 838, variants: 3423, patterns: 112, studies: 182, solves: 200 });
});

const SCAMS = [
  ['digital arrest', 'high', 'digital-arrest', "A man said he is from Mumbai Police crime branch. A parcel in my name with MDMA drugs was seized and there is a money laundering case. They kept me on a video call, told me not to tell anyone, and asked me to transfer my savings to an RBI safe account for verification."],
  ['digital arrest in Hinglish', 'high', 'digital-arrest', 'Mujhe call aaya ki main CBI se bol raha hu, aapke aadhaar se money laundering hui hai, giraftari hogi, turant paise verification ke liye bhejo, kisi ko mat batana'],
  ['KYC message with a look-alike link', 'high', 'care-kyc', 'Dear customer, your SBI account will be blocked today. Please update your KYC immediately by clicking http://sbi-kyc-update.xyz/login'],
  ['OTP asked on a call', 'high', 'care-kyc', 'Bank se call aaya tha, bola card block ho jayega, OTP batao. Maine OTP bata diya aur paise kat gaye.'],
  ['task job', 'high', 'advance-fee', 'Part time job offer! Earn Rs 3000-8000 daily by liking YouTube videos. Contact HR on WhatsApp +92 301 5556677. Join our Telegram task group.'],
  ['fake trading app', 'high', 'trading-app', 'I was added to a WhatsApp group for stock tips by a professor. I installed their trading app and it shows 40 lakh profit but I cannot withdraw unless I pay 18% tax first.'],
  ['electricity cut', 'high', 'care-kyc', 'Dear consumer your electricity power will be disconnected tonight at 9.30 pm because your previous month bill was not updated. Please immediately contact our electricity officer 82xxxxxx21'],
  ['classifieds QR', 'high', 'classifieds', 'I posted my sofa on OLX. An army man posted in Jammu said he will pay advance, and sent me a QR code to scan to receive the payment.'],
  ['sextortion', 'high', 'sextortion', 'A girl video called me on WhatsApp and recorded a nude video. Now they say they will send it to my family and upload on YouTube unless I pay 50000.'],
  ['loan app', 'high', 'loan-app', 'I took 5000 loan from an app. Now recovery agents are abusing me and sending morphed photos to my contacts.'],
  ['romance and customs', 'high', 'romance', 'I met him on a matrimonial site, he is a doctor in UK. He sent a gift parcel with pounds, now customs at Delhi airport is asking me to pay 45000 clearance fee to release it.'],
  ['relative in trouble', 'high', 'relative-call', 'Someone called crying, sounded exactly like my son, said he had an accident and is in police custody and needs 2 lakh for bail right now.'],
  ['lottery', 'high', 'advance-fee', 'Congratulations! You have won 25 lakh in KBC lottery. To claim, pay registration fee of Rs 8,500 and send your bank details.'],
  ['tech support', 'high', 'call-centre', 'A popup said my computer is infected with virus and to call Microsoft support. The technician asked me to install AnyDesk and buy Google Play gift cards.'],
  ['crypto plan', 'high', 'crypto-ponzi', 'Invest in our USDT mining plan, get 3% daily fixed returns, withdraw anytime. Refer friends for level income.'],
  ['app file', 'high', 'govt-apk', 'Your vehicle has a pending e-challan. Download the attached RTO e-challan.apk to view and pay the fine.'],
  ['changed bank details', 'medium', 'bec', "Our vendor emailed that they have new bank account details and asked us to send this month's payment to the updated account."],
  ['SIM swap', 'medium', 'sim-swap', 'My phone suddenly showed no network for 3 hours and then I saw Rs 2 lakh debited from my bank account.'],
  // Cybercrime rows added in December 2026
  ['code sent by mistake', 'high', 'chat-takeover', 'Hi, I accidentally sent a 6 digit code to your number by SMS, it was by mistake. Can you please forward the code to me?'],
  ['hacked contact asks for the code', 'high', 'chat-takeover', "My friend's WhatsApp was hacked. It sent me a message saying a code came to me by mistake and to send it back quickly."],
  ['call-forwarding code', 'medium', 'chat-takeover', 'A courier executive called and said my parcel is stuck. To confirm delivery he asked me to dial *401*9812345678 from my phone.'],
  ['fake captcha', 'high', 'fake-captcha', 'A website said verify you are human: press Windows + R, then press Ctrl + V and Enter to complete the captcha.'],
  ['page violation notice', 'medium', 'page-takeover', 'Your Facebook page has been reported for copyright violation and will be permanently deleted within 24 hours. To appeal, fill the form at the link below and confirm your password.'],
  ['verified badge offer', 'medium', 'page-takeover', 'Congratulations, your Instagram account is eligible for the verified badge. Apply through this form and log in to confirm.'],
  ['cloned profile', 'high', 'profile-clone', 'I got a friend request from a new profile with the same photo and name as my uncle, and he is asking for money urgently on Google Pay to a new number.'],
  ['fake support reply', 'medium', 'complaint-hijack', 'I tweeted a complaint to the airline about my refund. Someone from customer support replied and sent a WhatsApp number to call for the refund.'],
  ['game top-up', 'high', 'game-scam', 'Cheap Free Fire diamonds top up at half price, send your game ID and password on Telegram, pay by UPI first.'],
  ['stalking and doxxing', 'medium', 'stalk-doxx', 'My ex made fake accounts in my name and is stalking me. He said he will post my address and phone number in groups unless I talk to him.'],
  ['webcam bluff email', 'high', 'sextortion', 'I have hacked your device and recorded you through your webcam. Pay 1200 USD in bitcoin to this wallet within 48 hours or I send the video to all your contacts.'],
  ['outage ransom', 'high', 'outage-extortion', 'We will DDoS your website and take it offline on sale day unless you pay 2 BTC.'],
  ['code-collecting call bot', 'high', 'otp-bot', 'I got an automated call from the bank fraud department about a suspicious transaction. The recorded voice asked me to enter the OTP I had just received on the keypad.'],
  // Attack patterns added in the upgrade of 26 December 2026
  ['boss scam file', 'high', 'boss-scam', 'Our CA got a WhatsApp file named Statement of Account.zip with a note to forward it to the company finance manager and open it on a computer.'],
  ['pairing code', 'high', 'ghost-pairing', 'My friend sent "Hi, check this photo" with a link. The page asked me to enter my phone number and then a pairing code in WhatsApp.'],
  ['device code', 'medium', 'device-code', 'To join the meeting, go to microsoft.com/devicelogin and enter the code below.'],
  ['app consent', 'medium', 'device-code', 'A document viewer app is asking for permission to read your mail and files before it opens the invoice.'],
  ['fake IT support', 'medium', 'helpdesk-breach', 'Someone from the IT support team called and asked me to approve the authenticator prompt and open a login page.'],
  ['inbox flood', 'medium', 'inbox-flood', 'My inbox was flooded with hundreds of newsletter sign-up emails in ten minutes and then I saw a card purchase.'],
  ['unfreeze agent', 'high', 'frozen-account', 'My account is frozen by cyber cell. An agent says he will unfreeze the account for 15% commission.'],
  ['loan to return', 'high', 'loan-return', 'A loan of 1.8 lakh was credited to my account. The caller said it came by mistake and I must return it to another account.'],
  ['account on rent', 'high', 'mule-job', 'Current account needed on rent. Earn 2% commission daily, only net banking and SIM required.'],
  ['payment agent job', 'high', 'mule-job', 'Work from home payment agent: receive payments in your own bank account, keep 5% and send the rest.'],
  ['bomb hoax', 'high', 'hoax-threat', 'The school got an email that a bomb has been placed inside the building and it will explode at noon.'],
  ['fake complaint desk', 'high', 'fake-report', 'I searched for the cyber crime complaint number. He said pay the registration fee of 999 to file the case.'],
  ['do not report', 'medium', 'fake-report', 'He says my refund will come in 48 hours, do not report to the bank or it will be cancelled.'],
  ['victim compensation fund', 'high', 'recovery-scam', 'RBI compensation fund for cyber fraud victims: claim your refund by paying a small file charge.'],
  ['eSIM code', 'high', 'esim-takeover', 'Caller from the telecom company asked me to forward the eSIM activation email and reply with the QR code.'],
  ['life certificate', 'medium', 'life-certificate', 'Sir your pension will be stopped, life certificate has expired. Update now on this call with your Aadhaar details.'],
  ['wrong number to crypto', 'high', 'wrong-number', 'A woman messaged me, it was a wrong number, we became friends and now she is teaching me crypto trading on her platform.'],
  ['hotel booking recheck', 'medium', 'booking-hijack', 'Message in my hotel booking chat: please verify your card through this link within 12 hours or the reservation will be cancelled.'],
  ['toll pass site', 'medium', 'vehicle-pass', 'I searched for the FASTag annual pass, opened the first website and paid 3000 but no pass came.'],
  ['parcel not ordered', 'medium', 'cod-parcel', 'A delivery boy came with a cash on delivery parcel of 899 that we never ordered and asked for a code to cancel.'],
  ['dating venue', 'high', 'venue-trap', 'I matched with a girl on Tinder, she took me to a cafe and the bill was 38,000. The bouncers did not let me leave.'],
  ['secret tracking', 'medium', 'secret-tracking', 'I found an AirTag hidden in my car and my ex always knows where I am.'],
  ['AI-made image', 'high', 'ai-image-blackmail', 'Someone turned my Instagram photo into a nude using an AI app and is asking for 20000.'],
  ['group coercion', 'high', 'coercive-group', 'My son is in a Discord group where people are threatening him and will not let him leave unless he sends videos.'],
  ['address look-alike', 'medium', 'address-swap', 'I sent 4000 USDT but I had copied a similar address from my transaction history, first and last characters were the same.'],
  ['forced crypto', 'high', 'wrench', 'Two men held my brother at knife point and forced him to transfer his bitcoin from his wallet.'],
  ['AI agent misled', 'medium', 'agent-hijack', 'Our AI assistant sent customer data to an unknown address after reading an email with hidden instructions.'],
  ['number from an AI answer', 'medium', 'ai-helpline', 'I asked ChatGPT for the airline customer care number and called it, he asked me for my card details.'],
  ['fake tender', 'high', 'fake-tender', 'We received a purchase order from a government department asking us to pay a security deposit for vendor registration.'],
  ['payout attack', 'high', 'payout-api', 'Our NBFC disbursement API made 340 transfers to unknown accounts at 2 am without any loan application.'],
  ['vendor record changed', 'high', 'payment-record', 'Someone changed the supplier bank account in our Tally system and the approver was also replaced before the payment run.'],
  ['bill at a discount', 'medium', 'bill-discount', 'Telegram offer: we will pay your credit card bill, you give us only 80% in cash.'],
  ['false complaint', 'medium', 'false-freeze', 'A buyer filed a false cyber complaint after getting the goods, my account is on hold and he wants money to withdraw it.'],
  ['switch off protection', 'high', 'govt-apk', 'He told me to turn off Play Protect and allow unknown apps, then install the gas bill app.'],
  ['dual-identity app', 'medium', 'dual-app', 'I installed a calculator app from the store and after a day it opened as a loan app and asked for every permission.']
];

for (const [name, level, pattern, text] of SCAMS) {
  test(`scam: ${name}`, () => {
    const r = analyse(text);
    assert.equal(r.risk.level, level, JSON.stringify(r.red_flags.map(f => f.id)));
    assert.equal(r.patterns[0]?.key, pattern, JSON.stringify(r.patterns.map(p => p.key)));
    assert.ok(r.techniques.length >= 1, 'at least one technique is shown');
    assert.ok(r.next_steps.some(s => s.includes('1930')), 'the helpline is always given');
  });
}

const GENUINE = [
  ['bank OTP', '123456 is your OTP for transaction of Rs 500 at Amazon. Do not share it with anyone. -HDFC Bank'],
  ['bank OTP in Hindi', 'आपका ओटीपी 482913 है। कृपया इसे किसी को न बताएं। बैंक कभी ओटीपी नहीं मांगता।'],
  ['OTP warning in Hinglish', 'Aapka OTP 5521 hai. OTP kisi ko share na karein.'],
  ['debit alert', 'Dear Customer, Rs 2,500.00 debited from A/c XX1234 on 12-Dec to VPA abc@okaxis. If not done by you, call 1800 1234.'],
  ['school fee', 'Dear parent, kindly pay the school fee before 10th January. Thank you.'],
  ['delivery on an official site', 'Your Amazon order has been shipped and will arrive tomorrow. Track at https://www.amazon.in/orders'],
  ['bill reminder', 'Your electricity bill of Rs 1,240 is due on 12 January. Please pay on time to avoid disconnection.'],
  ['small talk', 'hello how are you'],
  ['chat-app code with its own warning', "Your WhatsApp code: 123-456. Don't share this code with others."],
  ['balance code from a telecom', 'Dial *121# to check your balance and best offers.'],
  ['game update', 'Free Fire MAX update is now available on the Play Store. Update to get the new map.'],
  ['new device notice', 'You linked a new device to your account. If this was you, no action is needed.'],
  ['call forwarding status', 'To check your voicemail, open Phone settings. Call forwarding is turned off.'],
  ['moderation notice inside the app', 'We removed your comment because it goes against our Community Guidelines. You can see details in Account Status in the app.'],
  ['menu QR', 'Scan the QR code on the table to see our menu.'],
  ['ordinary browser add-on', 'Install the Grammarly browser extension to check spelling.'],
  // Everyday messages that share words with the new rules
  ['OTP with a long code', '884213 is the OTP to log in to your account. Valid for 10 minutes. Do not share.'],
  ['mobile recharge', 'Your recharge of Rs 299 is successful. Your plan is valid for 28 days with 2 GB per day.'],
  ['pension credit', 'Your pension of Rs 32,450 for November has been credited to A/c XX4521.'],
  ['life certificate reminder from a bank', 'Please submit your life certificate at any branch in November. Senior citizens can also use doorstep banking.'],
  ['loan credited', 'Your home loan of Rs 25,00,000 has been disbursed. EMI starts on 5 January.'],
  ['hotel confirmation', 'Your booking at Hotel Lakeview is confirmed for 28 December, 2 nights. Check-in from 2 pm. Pay at the hotel.'],
  ['bill cashback offer', 'Get up to Rs 50 cashback on your electricity bill payment this month. Open the app to pay.'],
  ['tender news', 'The municipal corporation has opened the tender for road repair. Last date for bids is 15 January.'],
  ['app permission talk', 'The weather app needs location access to show the forecast.'],
  ['parcel arrived', 'Your parcel is out for delivery today between 2 pm and 5 pm.'],
  ['account statement', 'Your account statement for November is ready. Log in to the bank app to view it.'],
  ['helpline advice', 'If you lose money to online fraud, call 1930 or go to cybercrime.gov.in. Never share your OTP.'],
  ['Play Protect advice', 'Never turn off Play Protect and never allow unknown apps on your phone.'],
  ['cafe plan', 'Shall we meet at the new cafe at 6? I will pay the bill this time.'],
  ['AI at work', 'Our AI assistant drafted the email and I checked it before sending.'],
  ['vendor meeting', 'The vendor has changed the meeting to Tuesday. Please update the calendar.'],
  ['group chat', 'Join the school parents group on WhatsApp for the picnic photos.'],
  ['bank merger notice', 'Your branch has a new IFSC from 1 January. Your account number stays the same.'],
  ['photo share', 'Check this photo from the wedding, you look great!'],
  ['file for accounts', 'Please forward this file to the accounts team for the monthly report.'],
  ['IT notice', 'Our IT team will reset your password if you raise a ticket on the portal.'],
  ['many emails', 'We received 200 emails from customers about the new product.'],
  ['family talk', 'My husband knows my birthday plan already.'],
  ['statement password', 'The password of your account statement file is your date of birth. -HDFC Bank'],
  ['Hinglish small talk', 'Bhai kal ka match dekha? Shaam ko milte hain, chai mere taraf se.']
];

for (const [name, text] of GENUINE) {
  test(`genuine: ${name}`, () => {
    const r = analyse(text);
    assert.equal(r.risk.level, 'none', JSON.stringify(r.red_flags.map(f => f.id)));
    assert.equal(r.patterns.length, 0);
  });
}

test('a request for the OTP counts even after an unrelated "do not"', () => {
  const r = analyse('He said do not tell anyone about this call, then share the OTP that comes on your phone.');
  assert.ok(r.red_flags.some(f => f.id === 'ask-secret-code'));
  assert.equal(r.risk.level, 'high');
});

test('the matrix data is sound', () => {
  const ids = new Set(data.techniques.map(t => t.id));
  assert.equal(ids.size, data.techniques.length, 'no ID is used twice');
  assert.equal(new Set(data.techniques.map(t => t.name.toLowerCase())).size, data.techniques.length, 'no name is used twice');
  assert.equal(new Set(data.patterns.map(p => p.key)).size, data.patterns.length);
  const src = loadMatrixSource();
  for (const t of data.techniques) {
    assert.ok(t.tactic && t.id.slice(1, 3) === t.tactic.slice(2), `${t.id} sits in its own tactic`);
    assert.ok(t.variants.length >= 3, `${t.id} has variants`);
    assert.ok(t.description && t.detection && t.mitigation, `${t.id} is complete`);
    assert.ok(t.crimes.length && t.crimes.every(c => data.crimes[c]), `${t.id} crime codes`);
    for (const k of t.refs) assert.ok(data.cases[k], `${t.id} reference ${k}`);
    for (const m of t.mitre) assert.match(m.url, /^https:\/\/(attack|atlas)\.mitre\.org\/techniques\/(T\d{4}(\/\d{3})?\/|AML\.T\d{4}(\.\d{3})?)$/, `${t.id} ${m.id}`);
    for (const m of t.mitre) assert.ok(!m.label.includes('undefined'), `${t.id} ${m.id} has a name`);
  }
  for (const c of src.CHAINS) for (const s of c[4].split(' ')) assert.ok(ids.has(`T${s}`), `${c[0]} step ${s}`);
  for (const p of data.patterns) for (const k of p.refs) assert.ok(data.cases[k], `${p.key} reference ${k}`);
  // Columns of one tier stand together, because the page draws one band above them.
  const tiers = data.tactics.map(t => t.tier).filter((t, i, all) => t !== all[i - 1]);
  assert.deepEqual(tiers, ['up', 'mid', 'down']);
  for (const c of Object.keys(data.crimes)) assert.ok(data.who[c] && data.first_response[c] && data.bodies[c].length, `${c} has its context`);
});

test('the figures written on the matrix page match the data', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const n = v => v.toLocaleString('en-IN');
  for (const s of [`${n(data.counts.techniques)} techniques`, `${n(data.counts.variants)} variants`, `${data.counts.tactics} tactic`, `${data.counts.patterns} attack patterns`, `${data.counts.studies} case studies`]) {
    assert.ok(html.includes(s), s);
  }
  assert.ok(!/531|\b935\b/.test(html.split('<script>')[0]), 'no old figure is left');
});

test('risk levels', () => {
  assert.equal(levelOf(0, 0), 'none');
  assert.equal(levelOf(3, 3), 'low');
  assert.equal(levelOf(7, 7), 'medium');
  assert.equal(levelOf(9, 9), 'high');
  assert.equal(levelOf(13, 5), 'high');
});

test('links: official sites pass, look-alikes and shorteners are flagged', () => {
  assert.equal(judgeLinks('pay at https://www.onlinesbi.sbi/ or https://incometax.gov.in/refund'), null);
  assert.equal(judgeLinks('see https://hdfcbank.com/offers'), null);
  assert.equal(judgeLinks('verify at hdfcbank-secure-login.com/verify').weight, 7);
  assert.equal(judgeLinks('click bit.ly/3xYz').weight, 4);
  assert.equal(judgeLinks('open http://192.168.4.20/login').weight, 6);
});

test('an extra rule added by a reviewer is applied', () => {
  const rule = { id: 'x1', phrase: 'Metro Card Recharge Bonus', label: 'A fake metro card bonus is doing the rounds.', weight: 9, pattern_key: 'advance-fee', technique_ids: ['T0320'], enabled: true };
  const text = 'Claim your metro card recharge bonus today by sending your details.';
  assert.equal(analyse(text).risk.level, 'none');
  const r = analyse(text, { customRules: [rule] });
  assert.equal(r.risk.level, 'high');
  assert.equal(r.patterns[0].key, 'advance-fee');
  assert.ok(r.techniques.some(t => t.id === 'T0320'));
  assert.equal(analyse(text, { customRules: [{ ...rule, enabled: false }] }).risk.level, 'none');
});

test('long and awkward input is handled quickly and safely', () => {
  const started = performance.now();
  for (const text of ['share '.repeat(2000), 'a'.repeat(20000), 'otp '.repeat(1500) + 'electricity '.repeat(300), '+92 '.repeat(1000), 'http://' + 'a.'.repeat(2000), null, undefined, 42, '']) {
    const r = analyse(text);
    assert.ok(['none', 'low', 'medium', 'high'].includes(r.risk.level));
  }
  assert.ok(performance.now() - started < 3000, 'no slow regular expressions');
  assert.equal(analyse('x'.repeat(9000)).meta.truncated, true);
});

test('identifiers are removed before a report is stored', () => {
  const out = redact('Card 4111 1111 1111 1111, Aadhaar 1234 5678 9012, PAN ABCDE1234F, my OTP is 482913 and account 123456789012345.');
  for (const secret of ['4111', '1234 5678 9012', 'ABCDE1234F', '482913', '123456789012345']) assert.ok(!out.includes(secret), secret);
  assert.ok(redact('Call me on 9876543210').includes('9876543210'), 'a phone number is kept');
});

test('Hindi words are bridged to the rule vocabulary without breaking other words', () => {
  assert.ok(normalise('ओटीपी बताओ').includes('otp batao'));
  assert.ok(normalise('मतलब').includes('मतलब'));
});

test('the AI can raise the level and add matches, never lower them', () => {
  const rules = analyse("A man said he is from the crime branch and I must move my money to a safe account.");
  const lowered = mergeAi(rules, { verdict: 'likely_safe', level: 'none', red_flags: [], patterns: [], techniques: [], explanation: 'Looks fine.' }, 'test/model');
  assert.equal(lowered.risk.level, rules.risk.level);
  const quiet = analyse('A man came to my shop saying he is from the meter office and took cash for a new meter, then left without a receipt.');
  assert.equal(quiet.risk.level, 'none');
  const raised = mergeAi(quiet, { verdict: 'likely_scam', level: 'high', red_flags: ['Cash was taken without a receipt.'], patterns: ['advance-fee'], techniques: ['T0433'], explanation: 'This fits an advance-fee trick.' }, 'test/model');
  assert.equal(raised.risk.level, 'high');
  assert.equal(raised.risk.raised_by_ai, true);
  assert.equal(raised.patterns[0].key, 'advance-fee');
  assert.ok(raised.techniques.some(t => t.id === 'T0433'));
  assert.ok(raised.next_steps[0].startsWith('Stop.'));
});
