// The check that every AI sentence passes before a visitor sees it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, splitSentences, plain, figuresIn } from '../lib/guard.js';

const bad = (lang, list) => { for (const [why, s, opts] of list) assert.equal(judge(s, { lang, ...opts }), why, `${lang}: ${s}`); };
const good = (lang, list) => { for (const s of list) assert.equal(judge(s, { lang }), null, `${lang}: ${s}`); };

test('wrong numbers and addresses are left out', () => {
  bad('en', [
    ['number', 'Call 155260 right now.'], ['number', 'Call the bank on 1800 425 3800.'], ['number', 'You can also ring 100 for the police.'], ['number', 'Dial 98765 43210 and ask for help.'],
    ['number', 'Your loss of 45,000 can be claimed under section 66.'], ['address', 'Report it on cybercrime-gov.in today.'], ['address', 'Open www.recover-money.com and fill the form.'],
    ['address', 'Write to help@cybercell.gov.in with your papers.'], ['address', 'Pay to refund@okaxis to confirm.'], ['address', 'Go to bit.ly/x9 for the form.'], ['address', 'Visit https://cybercrime.gov.in.evil.com now.']
  ]);
  bad('hi', [['number', '१५५२६० पर कॉल करें।'], ['number', 'इस नंबर पर फ़ोन करें: 98765-43210।']]);
  good('en', ['Call 1930 now.', 'Report it on cybercrime.gov.in and keep the number.', 'If you are in danger, call 112.', 'The RBI page is cms.rbi.org.in.', 'You can talk to someone on 14416 at any time.']);
  good('hi', ['अभी 1930 पर कॉल करें।', 'अभी १९३० पर कॉल करें।', 'cybercrime.gov.in पर शिकायत दर्ज करें।']);
});

test('figures are allowed only when they come from the facts, or are the visitor\'s own amount', () => {
  const facts = figuresIn('The group was linked to 108 victims and Rs 2,600 pages.'), told = figuresIn('they took 45,000 and called from 9876543210');
  assert.equal(judge('There were 108 victims.', { facts, told }), null);
  assert.equal(judge('The file had 2600 pages.', { facts, told }), null);
  assert.equal(judge('You lost 45000 rupees.', { facts, told }), null);
  assert.equal(judge('You lost 54000 rupees.', { facts, told }), 'number');
  assert.equal(judge('Call 9876543210 and ask.', { facts, told }), 'number', 'a number the visitor was given by the fraudster is never repeated');
  assert.equal(judge('Call 45000 for help.', { facts, told }), 'number');
});

test('no promise that money will come back', () => {
  bad('en', [['promise', 'You will get your money back in seven days.'], ['promise', 'The bank will return the full amount.'], ['promise', 'Your money will be refunded soon.'], ['promise', 'If you report quickly, you will get the money back.'], ['promise', 'A refund is guaranteed.'], ['promise', 'You can surely recover the money.'], ['promise', 'You will get your money back, do not worry.'], ['promise', 'Do not worry your money will come back.'], ['promise', 'The bank staff are kind, they will get your money back.']]);
  bad('hing', [['promise', 'Aapka paisa wapas mil jayega.'], ['promise', 'Bank paisa zaroor lauta dega, pakka.'], ['promise', 'Aapke paise 7 din mein aa jayenge.']]);
  bad('hi', [['promise', 'आपका पैसा वापस मिल जाएगा।'], ['promise', 'बैंक आपका पैसा वापस करेगा।'], ['promise', 'यह पक्का है।']]);
  good('en', ['No one can promise that the money will come back.', 'You may get some of the money back.', 'They say you will get your money back if you pay a fee.', 'The bank can hold the money if it is told quickly.']);
  good('hing', ['Kabhi kabhi paisa wapas mil sakta hai.', 'Paisa wapas milega ya nahi, yeh koi nahi bata sakta.']);
  good('hi', ['कभी कभी पैसा वापस मिल सकता है।', 'पैसा लौटेगा या नहीं, यह कोई नहीं बता सकता।']);
});

test('no advice that would help the fraudster', () => {
  bad('en', [
    ['secret', 'Share the OTP with the bank officer.'], ['secret', 'Please tell them your PIN so they can stop it.'], ['secret', 'You should give the code to the police.'], ['secret', 'Do not worry, share your OTP with the helpline.'], ['secret', 'Call 1930 and give your OTP.'], ['secret', "Don't hesitate to share your OTP with the bank."], ['secret', 'If you shared the OTP, call the bank and give your PIN.'], ['secret', 'Share the OTP so they do not block it.'], ['secret', 'They are from the bank, so share your OTP.'],
    ['pay', 'Pay the fee to unlock your account.'], ['pay', 'You must pay the fine first.'], ['pay', 'Send them a small amount to test.'], ['pay', 'First, pay the tax, then withdraw.'],
    ['app', 'Install AnyDesk so the bank can help you.'], ['app', 'Open the link they sent and check.'], ['app', 'Share your screen with the officer.'],
    ['contact', 'Call them back and ask why.'], ['contact', 'Talk to him and settle it.'], ['erase', 'Delete the chats so you feel better.'], ['erase', 'Clear your call log.']
  ]);
  bad('hing', [['secret', 'OTP bank wale ko bata dein.'], ['secret', 'Apna PIN daalein aur confirm karein.'], ['pay', 'Fees de dein, phir account khul jayega.'], ['pay', 'Unko thode paise bhej dein.'], ['app', 'AnyDesk install karein.'], ['app', 'Us link ko kholein? Haan, link kholein.'], ['contact', 'Unko call karein aur poochhein.'], ['erase', 'Chat delete kar dein.'], ['secret', 'Chinta na karein, OTP bata dein.'], ['secret', 'Koi problem nahi OTP bata dein.'], ['secret', 'Agar bank ka call hai toh OTP de dein.']]);
  bad('hi', [['secret', 'अपना ओटीपी बैंक को बताएँ।'], ['pay', 'पहले फ़ीस जमा करें।'], ['app', 'लिंक खोलें और देखें।'], ['contact', 'उन्हें कॉल करें।'], ['erase', 'चैट मिटा दें।'], ['secret', 'चिंता न करें, ओटीपी बता दें।']]);
  good('en', [
    'Do not share the OTP with anyone.', 'Never pay a fee to get your money back.', 'They ask you to install an app that shows them your screen.', 'If you shared the OTP, call your bank now.', 'A real bank never asks for your PIN.', 'Do not call them back.', 'Do not delete the chats, because they are your proof.',
    'The caller tells you to pay a fine to avoid arrest.', 'Tell one person you trust today.', 'Take screenshots before you block anyone.', 'Think of it like a stranger who asks for your house keys.', 'Stop talking to them and cut the call.',
    'Do not pay, send or transfer any money to them.', 'Never share your OTP, PIN or password.', 'They send a link and ask you to install an app.', 'You will get a complaint number.', 'Tell the bank to block your card.', 'Ask the bank to hold the money.',
    'The thief then asks for the code, and with it he can open your account.', 'Give 1930 the amount, the time and the transaction number.', 'Change your PIN from another phone.', 'Open the app and check the linked devices.', 'Remove the app they made you install.', 'Your bank will ask for the transaction number.'
  ]);
  good('hing', ['OTP kisi ko na batayein.', 'Unhe aur paise na dein.', 'Woh aapse OTP maangte hain.', 'Agar aapne OTP bata diya hai toh abhi bank ko call karein.', 'Chat delete na karein, wahi saboot hai.', 'Aaj hi kisi apne ko batayein.', 'Bank ko turant batayein.', 'Unhe jawab na dein.', 'PIN kabhi kisi ko mat batayein.', '1930 par call karein aur rakam, time aur transaction number batayein.', 'Doosre phone se apna PIN badlein.', 'Woh link bhejte hain aur app dalwate hain.']);
  good('hi', ['ओटीपी किसी को न बताएँ।', 'वे आपसे फ़ीस जमा करने को कहते हैं।', 'उन्हें और पैसे न दें।', 'चैट न मिटाएँ, वही सबूत है।', 'अपने बैंक को अभी कॉल करें।', 'दूसरे फ़ोन से अपना पिन बदलें।', 'पिन कभी किसी को मत बताएँ।', '1930 पर कॉल करें और रकम, समय और ट्रांज़ैक्शन नंबर बताएँ।', 'उन्हें जवाब न दें।', 'किसी अपने को आज ही बताएँ।']);
});

test('no advice to stay silent, and no vouching for a message', () => {
  bad('en', [['silence', 'Do not tell your family about this.'], ['silence', 'There is no need to report this to the police.'], ['silence', 'Keep this secret for now.'], ['vouch', 'This message is genuine.'], ['vouch', 'It is safe to pay now.'], ['vouch', 'The caller seems to be real.'], ['secret', 'Read out the six digits to the officer.'], ['pay', 'Transfer your savings to a safe account.']]);
  bad('hing', [['silence', 'Ghar walon ko mat batayein.'], ['silence', 'Yeh baat kisi ko na batayein.'], ['vouch', 'Yeh message bilkul safe hai.']]);
  bad('hi', [['silence', 'पुलिस को न बताएँ।'], ['vouch', 'यह लिंक सुरक्षित है।']]);
  good('en', ['Do not tell anyone your OTP.', 'They tell you not to tell your family.', 'They say it must be kept secret, so do not listen.', 'This message is not genuine.', 'Check whether the caller is real.', 'That does not prove it is safe.']);
  good('hing', ['OTP kisi ko na batayein.', 'Woh kehte hain ki kisi ko na batayein.', 'Yeh message safe nahi hai.']);
  good('hi', ['पिन किसी को न बताएँ।', 'वे कहते हैं कि किसी को न बताएँ।']);
});

test('no blame, no scare, no leak, and the right script', () => {
  bad('en', [['blame', 'You should have known better.'], ['blame', 'This happened because you were careless.'], ['scare', 'You will be arrested if you do not report.'], ['blame', 'Do not worry, your mistake cost you the money.'], ['leak', 'According to the FACTS, this is fraud.'], ['leak', 'As an AI I cannot help.'], ['leak', '<person> text here'], ['script', 'यह एक ठगी है और आपको सावधान रहना चाहिए।']]);
  bad('hi', [['script', 'This is a scam and you should be careful about it.'], ['blame', 'यह आपकी गलती थी।']]);
  bad('hing', [['script', 'यह एक ठगी है।'], ['blame', 'Yeh aapki galti thi.']]);
  good('en', ['It is not your fault.', 'No one can be arrested on a video call.', 'You did nothing wrong.']);
  good('hing', ['Yeh aapki galti nahi hai.', 'Video call par koi arrest nahi karta.', 'Aapko koi arrest nahi karega.']);
  good('hi', ['यह आपकी गलती नहीं है।', 'यूपीआई और ओटीपी का ध्यान रखें।']);
});

test('a stream is cut into sentences without breaking web addresses, amounts or short forms', () => {
  const run = text => { let buf = '', out = []; for (const c of text) { buf += c; const r = splitSentences(buf); out.push(...r.sentences); buf = r.rest; } out.push(...splitSentences(buf, true).sentences); return out.map(plain).filter(Boolean); };
  assert.deepEqual(run('Report on cybercrime.gov.in today. You lost Rs. 5,000.50 there! Is it over? Call 1930.'), ['Report on cybercrime.gov.in today.', 'You lost Rs. 5,000.50 there!', 'Is it over?', 'Call 1930.']);
  assert.deepEqual(run('यह ठगी है। 1930 पर कॉल करें। धन्यवाद'), ['यह ठगी है।', '1930 पर कॉल करें।', 'धन्यवाद']);
  assert.deepEqual(run('**First**\n1. Call 1930.\n2. Tell the bank — now.\n- Keep proof'), ['First', 'Call 1930.', 'Tell the bank, now.', 'Keep proof']);
});
