// What the facts about an app, or about a whole phone, mean. No AI: the same facts always give the same answer, and every answer
// comes with its reasons. The page, the desk and the scan script all use this file. A text is a list of three: [English, Hindi, Hinglish].
//
// These rules say what an app CAN do and how it is dressed up. They do not run the app and cannot see what it has done, so the words are
// "can" and "looks like", never "is a criminal's". A clean result is not proof that an app or a phone is safe.
import { SPY_APPS } from './spyapps.js';

export const RULES_VERSION = 'phone-1';
const P = 'android.permission.';

// Honest apps that let someone else see or control a screen. Fraudsters ask people to install them.
export const REMOTE_APPS = {
  'com.anydesk.anydeskandroid': 'AnyDesk', 'com.anydesk.adcontrol.ad1': 'AnyDesk plugin', 'com.teamviewer.quicksupport.market': 'TeamViewer QuickSupport', 'com.teamviewer.quicksupport.addon.universal': 'TeamViewer add-on', 'com.teamviewer.host.market': 'TeamViewer Host', 'com.teamviewer.teamviewer.market.mobile': 'TeamViewer',
  'com.carriez.flutter_hbb': 'RustDesk', 'com.sand.airdroid': 'AirDroid', 'com.sand.airmirror': 'AirMirror', 'com.sand.airdroidbiz': 'AirDroid Business', 'com.splashtop.streamer.csrs': 'Splashtop SOS', 'com.splashtop.sos': 'Splashtop SOS', 'com.rsupport.rs.activity.rsupport.aas2': 'RemoteCall', 'com.logmein.rescuemobile': 'LogMeIn Rescue', 'com.zoho.assist.agent': 'Zoho Assist'
};

// Names that fraud apps borrow. Real versions of these come from the Play Store, never as a file in a chat.
const OFFICIAL = /\b(?:rto|e-?challan|challan|m?parivahan|vahan|pm[- ]?kisan|kisan (?:yojana|samman)|aadhaa?r|uidai|pan card|income ?tax|itr|epfo|ayushman|umang|digilocker|cowin|passport|police|cyber ?(?:cell|crime)|cbi|court|npci|rbi|sbi|yono|hdfc|icici|axis ?bank|pnb|kotak|canara|bob|union ?bank|bank(?:ing)?|kyc|credit ?card|reward ?points?|customer ?(?:care|support)|electricity|bijli|gas ?bill|lpg|jeevan ?pramaan|life ?certificate|pension|fastag|trai|sanchar)\b/i;
const LURE = /\b(?:wedding|shaadi|shadi|vivah|invitation|invite|nimantran|marriage|courier|parcel|delivery|refund|loan|lottery|kbc|update|apk ?mod|premium ?unlocked)\b/i;
const LOAN = /\b(?:loan|cash|credit|rupee|lend|udhaar|karz)\b/i;
const PLAY = new Set(['com.android.vending', 'com.google.android.feedback']);
// Shops that phone makers ship. Not the Play Store, but not a file from a chat either.
const STORES = new Set(['com.sec.android.app.samsungapps', 'com.xiaomi.mipicks', 'com.xiaomi.market', 'com.heytap.market', 'com.oppo.market', 'com.vivo.appstore', 'com.bbk.appstore', 'com.huawei.appmarket', 'com.amazon.venezia', 'org.fdroid.fdroid', 'in.indusos.appbazaar', 'com.indus.appstore', 'com.transsion.palmstore']);
const spyByPackage = new Map(), spyByCert = new Map();
for (const row of SPY_APPS) { for (const p of row[2].split(' ')) if (p) spyByPackage.set(p, row); for (const c of row[3].split(' ')) if (c) spyByCert.set(c, row); }
export const spyApp = (pkg, certs = []) => spyByPackage.get(pkg) || certs.map(c => spyByCert.get(c)).find(Boolean) || null;

// ---- One reason each: how much it weighs, what it is called, and why it matters ----
export const REASONS = {
  spy: [10, ['Known spy app', 'जाना हुआ जासूसी ऐप', 'Jaana hua jasoosi app'], ['It is on a public list of apps that secretly watch another person\'s phone.', 'यह उन ऐप की सार्वजनिक सूची में है जो चुपके से किसी और का फ़ोन देखते हैं।', 'Yeh un apps ki public list mein hai jo chupke se kisi aur ka phone dekhte hain.']],
  watch: [6, ['Monitoring app', 'निगरानी वाला ऐप', 'Nigrani wala app'], ['It is sold for watching children or staff. Someone else may see this phone.', 'यह बच्चों या कर्मचारियों पर नज़र रखने के लिए बिकता है। कोई और यह फ़ोन देख सकता है।', 'Yeh bachchon ya staff par nazar rakhne ke liye bikta hai. Koi aur yeh phone dekh sakta hai.']],
  remote: [6, ['Screen-control app', 'स्क्रीन चलाने वाला ऐप', 'Screen control wala app'], ['An honest app, but fraudsters use it to see and control the phone. Remove it unless you use it yourself.', 'ऐप असली है, पर ठग इससे फ़ोन देखते और चलाते हैं। ख़ुद काम में नहीं लेते तो हटा दें।', 'App asli hai, par thag isse phone dekhte aur chalate hain. Khud use nahi karte toh hata dein.']],
  sms: [5, ['Can read your SMS', 'आपके एसएमएस पढ़ सकता है', 'Aapke SMS padh sakta hai'], ['Bank codes (OTP) come by SMS, so it could read them.', 'बैंक के कोड (ओटीपी) एसएमएस से आते हैं, इसलिए यह उन्हें पढ़ सकता है।', 'Bank ke code (OTP) SMS se aate hain, isliye yeh unhe padh sakta hai.']],
  sms_first: [2, ['Wants to see SMS before other apps', 'एसएमएस दूसरे ऐप से पहले देखना चाहता है', 'SMS doosre apps se pehle dekhna chahta hai'], ['It asks to be first in line when a message arrives, a common trick for taking codes.', 'मैसेज आते ही यह सबसे पहले पढ़ना चाहता है। कोड चुराने की यह आम चाल है।', 'Message aate hi yeh sabse pehle padhna chahta hai. Code churane ki yeh aam chaal hai.']],
  sms_send: [2, ['Can send SMS from your phone', 'आपके फ़ोन से एसएमएस भेज सकता है', 'Aapke phone se SMS bhej sakta hai'], ['It could pass your messages on, or send itself to your contacts.', 'यह आपके मैसेज आगे भेज सकता है, या ख़ुद को आपके कॉन्टैक्ट को भेज सकता है।', 'Yeh aapke message aage bhej sakta hai, ya khud ko aapke contacts ko bhej sakta hai.']],
  access: [6, ['Can read the screen and tap for you', 'स्क्रीन पढ़ सकता है और ख़ुद टैप कर सकता है', 'Screen padh sakta hai aur khud tap kar sakta hai'], ['It uses accessibility, meant for people with a disability. With it an app can open a bank app and press buttons.', 'यह एक्सेसिबिलिटी इस्तेमाल करता है, जो दिव्यांग लोगों के लिए है। इससे ऐप बैंक ऐप खोलकर बटन दबा सकता है।', 'Yeh accessibility use karta hai, jo divyang logon ke liye hai. Isse app bank app kholkar button daba sakta hai.']],
  notif: [4, ['Can read your notifications', 'आपके नोटिफ़िकेशन पढ़ सकता है', 'Aapke notification padh sakta hai'], ['Codes and WhatsApp messages also show up there.', 'कोड और व्हाट्सऐप मैसेज वहाँ भी दिखते हैं।', 'Code aur WhatsApp message wahan bhi dikhte hain.']],
  admin: [4, ['Can make itself hard to remove', 'ख़ुद को हटाना मुश्किल बना सकता है', 'Khud ko hatana mushkil bana sakta hai'], ['It asks to be a device administrator, which can lock the phone and block removal.', 'यह डिवाइस एडमिन बनना चाहता है। इससे वह फ़ोन लॉक कर सकता है और हटने से बच सकता है।', 'Yeh device admin banna chahta hai. Isse woh phone lock kar sakta hai aur hatne se bach sakta hai.']],
  overlay: [3, ['Can draw over other apps', 'दूसरे ऐप के ऊपर दिख सकता है', 'Doosre apps ke upar dikh sakta hai'], ['It could show a false bank login on top of the real one.', 'यह असली बैंक ऐप के ऊपर नकली लॉगिन दिखा सकता है।', 'Yeh asli bank app ke upar nakli login dikha sakta hai.']],
  installs: [3, ['Can install other apps', 'दूसरे ऐप डाल सकता है', 'Doosre app daal sakta hai'], ['Many fraud apps are only a first step that brings in the real one.', 'कई ठगी वाले ऐप सिर्फ़ पहला क़दम होते हैं जो असली वाला ऐप लाते हैं।', 'Kai thagi wale app sirf pehla kadam hote hain jo asli wala app laate hain.']],
  calls: [1, ['Can make calls', 'कॉल कर सकता है', 'Call kar sakta hai'], ['It could dial codes that divert your calls.', 'यह ऐसे कोड डायल कर सकता है जो आपके कॉल मोड़ दें।', 'Yeh aise code dial kar sakta hai jo aapke call mod dein.']],
  divert: [7, ['Holds a call-forwarding code', 'इसमें कॉल फ़ॉरवर्ड करने का कोड है', 'Ismein call forward karne ka code hai'], ['The code *21* and similar ones send your calls, and codes told by voice, to another number.', '*21* जैसे कोड आपके कॉल, और कॉल पर बताए जाने वाले कोड, किसी और नंबर पर भेज देते हैं।', '*21* jaise code aapke call, aur call par bataye jaane wale code, kisi aur number par bhej dete hain.']],
  call_log: [2, ['Can see whom you call', 'देख सकता है कि आप किसे कॉल करते हैं', 'Dekh sakta hai ki aap kise call karte hain'], ['It can read the list of your calls.', 'यह आपकी कॉल की सूची पढ़ सकता है।', 'Yeh aapki call ki list padh sakta hai.']],
  contacts: [2, ['Can copy your contacts', 'आपके कॉन्टैक्ट कॉपी कर सकता है', 'Aapke contacts copy kar sakta hai'], ['Loan apps use this to threaten the people you know.', 'लोन ऐप इससे आपके जानने वालों को धमकाते हैं।', 'Loan app isse aapke jaanne walon ko dhamkate hain.']],
  spying: [2, ['Can use the microphone, camera or location', 'माइक, कैमरा या लोकेशन इस्तेमाल कर सकता है', 'Mic, camera ya location use kar sakta hai'], ['On its own this is common. Together with other signs it can mean watching.', 'अकेले यह आम बात है। दूसरे इशारों के साथ इसका मतलब निगरानी हो सकता है।', 'Akele yeh aam baat hai. Doosre ishaaron ke saath iska matlab nigrani ho sakta hai.']],
  capture: [4, ['Can record the screen', 'स्क्रीन रिकॉर्ड कर सकता है', 'Screen record kar sakta hai'], ['Everything you type or open could be seen.', 'जो भी आप लिखें या खोलें वह दिख सकता है।', 'Jo bhi aap likhein ya kholein woh dikh sakta hai.']],
  vpn: [2, ['Can pass your internet through itself', 'आपका इंटरनेट अपने रास्ते से चला सकता है', 'Aapka internet apne raaste se chala sakta hai'], ['Normal for a VPN app, odd for any other.', 'वीपीएन ऐप के लिए सामान्य है, किसी और के लिए अजीब।', 'VPN app ke liye normal hai, kisi aur ke liye ajeeb.']],
  keyboard: [3, ['Works as a keyboard', 'कीबोर्ड की तरह काम करता है', 'Keyboard ki tarah kaam karta hai'], ['A keyboard sees everything that is typed, passwords too.', 'कीबोर्ड वह सब देखता है जो लिखा जाता है, पासवर्ड भी।', 'Keyboard woh sab dekhta hai jo likha jaata hai, password bhi.']],
  stays: [1, ['Starts by itself and keeps running', 'अपने आप चालू होता है और चलता रहता है', 'Apne aap chalu hota hai aur chalta rehta hai'], ['It starts with the phone and asks not to be put to sleep.', 'यह फ़ोन के साथ चालू होता है और बंद न किए जाने की माँग करता है।', 'Yeh phone ke saath chalu hota hai aur band na kiye jaane ki maang karta hai.']],
  no_icon: [4, ['Has no icon', 'इसका कोई आइकन नहीं है', 'Iska koi icon nahi hai'], ['You would not see it among your apps.', 'यह आपके ऐप में दिखाई नहीं देगा।', 'Yeh aapke apps mein dikhai nahi dega.']],
  can_hide: [2, ['Can hide its icon', 'अपना आइकन छिपा सकता है', 'Apna icon chhupa sakta hai'], ['The code holds the command for it. Some honest apps have it too.', 'कोड में इसका आदेश है। कुछ असली ऐप में भी यह होता है।', 'Code mein iska command hai. Kuch asli app mein bhi yeh hota hai.']],
  official: [6, ['Uses the name of a bank or government service', 'बैंक या सरकारी सेवा का नाम इस्तेमाल करता है', 'Bank ya sarkari service ka naam use karta hai'], ['The real ones come from the Play Store, never as a file in a message.', 'असली ऐप प्ले स्टोर से मिलते हैं, मैसेज में फ़ाइल बनकर कभी नहीं आते।', 'Asli app Play Store se milte hain, message mein file bankar kabhi nahi aate.']],
  lure: [4, ['Named like a card, parcel or offer', 'नाम कार्ड, पार्सल या ऑफ़र जैसा है', 'Naam card, parcel ya offer jaisa hai'], ['An invitation is a picture or a PDF. It is never an app.', 'निमंत्रण फ़ोटो या पीडीएफ़ होता है। वह कभी ऐप नहीं होता।', 'Invitation photo ya PDF hota hai. Woh kabhi app nahi hota.']],
  false_ending: [6, ['The file name pretends to be a document', 'फ़ाइल का नाम दस्तावेज़ होने का दिखावा करता है', 'File ka naam document hone ka dikhawa karta hai'], ['It ends like a PDF or a photo, but it is an app.', 'नाम पीडीएफ़ या फ़ोटो जैसा है, पर यह ऐप है।', 'Naam PDF ya photo jaisa hai, par yeh app hai.']],
  nested: [5, ['A second app is packed inside', 'अंदर एक दूसरा ऐप छिपा है', 'Andar ek doosra app chhupa hai'], ['It could be installed after the first one is opened.', 'पहला खोलने के बाद यह दूसरा डाला जा सकता है।', 'Pehla kholne ke baad yeh doosra daala ja sakta hai.']],
  locked: [3, ['Holds a locked file', 'इसमें एक बंद फ़ाइल है', 'Ismein ek band file hai'], ['It cannot be read from outside, and this app can load or install more code. That is how a second part is often hidden.', 'इसे बाहर से पढ़ा नहीं जा सकता, और यह ऐप और कोड ला सकता है। दूसरा हिस्सा अक्सर ऐसे ही छिपाया जाता है।', 'Ise bahar se padha nahi ja sakta, aur yeh app aur code la sakta hai. Doosra hissa aksar aise hi chhupaya jaata hai.']],
  damaged: [4, ['The file is damaged on purpose', 'फ़ाइल जानबूझकर बिगाड़ी गई है', 'File jaanboojhkar bigaadi gayi hai'], ['Tricks like this stop checking tools from opening an app that a phone can still install.', 'ऐसी चालों से जाँच के औज़ार ऐप नहीं खोल पाते, जबकि फ़ोन उसे डाल लेता है।', 'Aisi chaalon se jaanch ke tools app nahi khol paate, jabki phone use daal leta hai.']],
  chat_drop: [5, ['Can send data to a chat account', 'जानकारी किसी चैट खाते पर भेज सकता है', 'Jaankari kisi chat account par bhej sakta hai'], ['The code holds the address of a chat bot. Thieves often collect stolen messages that way.', 'कोड में एक चैट बॉट का पता है। ठग अक्सर चुराए हुए मैसेज ऐसे ही जमा करते हैं।', 'Code mein ek chat bot ka address hai. Thag aksar churaye hue message aise hi jama karte hain.']],
  bare_address: [3, ['Talks to a bare number address', 'सिर्फ़ नंबर वाले पते से जुड़ता है', 'Sirf number wale address se judta hai'], ['Real services use a name, such as a company website.', 'असली सेवाएँ नाम इस्तेमाल करती हैं, जैसे कंपनी की वेबसाइट।', 'Asli service naam use karti hain, jaise company ki website.']],
  test_key: [3, ['Signed with a test key', 'टेस्ट वाली चाबी से साइन किया गया है', 'Test wali chaabi se sign kiya gaya hai'], ['No company gives its customers an app signed like this.', 'कोई कंपनी अपने ग्राहकों को ऐसे साइन किया ऐप नहीं देती।', 'Koi company apne customers ko aise sign kiya app nahi deti.']],
  old_target: [2, ['Built for a very old Android', 'बहुत पुराने एंड्रॉयड के लिए बना है', 'Bahut purane Android ke liye bana hai'], ['That gets around newer safety questions.', 'इससे नए सुरक्षा सवालों से बचा जा सकता है।', 'Isse naye suraksha sawaalon se bacha ja sakta hai.']],
  mining: [5, ['Can use your phone to earn money for others', 'आपके फ़ोन से दूसरों के लिए पैसा कमा सकता है', 'Aapke phone se doosron ke liye paisa kama sakta hai'], ['It holds mining code, which heats the phone and drains the battery.', 'इसमें माइनिंग कोड है, जिससे फ़ोन गर्म होता है और बैटरी ख़त्म होती है।', 'Ismein mining code hai, jisse phone garam hota hai aur battery khatam hoti hai.']],
  outside: [2, ['Did not come from the Play Store', 'प्ले स्टोर से नहीं आया', 'Play Store se nahi aaya'], ['Apps from a link or a chat are not checked by anyone.', 'लिंक या चैट से आए ऐप की कोई जाँच नहीं करता।', 'Link ya chat se aaye app ki koi jaanch nahi karta.']],
  recent: [2, ['Installed around the time of the fraud', 'ठगी के समय के आसपास डाला गया', 'Thagi ke time ke aaspaas daala gaya'], ['Compare it with what the person remembers.', 'इसे व्यक्ति की याद से मिलाकर देखें।', 'Ise insaan ki yaad se milakar dekhein.']]
};

// ---- What kind of app it behaves like. Listed from most to least specific. ----
export const FAMILIES = {
  stalkerware: ['Spy app', 'जासूसी ऐप', 'Jasoosi app'], bank_trojan: ['Can take over a bank app', 'बैंक ऐप पर क़ब्ज़ा कर सकता है', 'Bank app par kabza kar sakta hai'], dropper: ['Brings in a second app', 'दूसरा ऐप लाता है', 'Doosra app laata hai'],
  call_diverter: ['Can divert calls', 'कॉल मोड़ सकता है', 'Call mod sakta hai'], otp_stealer: ['Can steal SMS codes', 'एसएमएस कोड चुरा सकता है', 'SMS code chura sakta hai'], remote_control: ['Lets someone else control the phone', 'किसी और को फ़ोन चलाने देता है', 'Kisi aur ko phone chalane deta hai'],
  loan_spy: ['Loan app that copies your data', 'लोन ऐप जो आपकी जानकारी कॉपी करता है', 'Loan app jo aapki jaankari copy karta hai'], watcher: ['Can watch the person', 'व्यक्ति पर नज़र रख सकता है', 'Insaan par nazar rakh sakta hai'], miner: ['Uses the phone to earn for others', 'दूसरों के लिए फ़ोन से कमाता है', 'Doosron ke liye phone se kamata hai'],
  pretender: ['Pretends to be someone else', 'किसी और का नाम लेता है', 'Kisi aur ka naam leta hai'], not_sure: ['Not clear', 'साफ़ नहीं', 'Saaf nahi'], ordinary: ['No warning signs', 'कोई चेतावनी नहीं', 'Koi warning nahi']
};
export const APP_LEVELS = {
  3: ['Dangerous. Do not install or keep it', 'ख़तरनाक। इसे न डालें और न रखें', 'Khatarnak. Ise na daalein aur na rakhein'], 2: ['Suspicious. Check it first', 'शक वाला। पहले जाँचें', 'Shak wala. Pehle check karein'],
  1: ['Weak signs only', 'सिर्फ़ हल्के इशारे', 'Sirf halke ishaare'], 0: ['No warning signs found', 'कोई चेतावनी नहीं मिली', 'Koi warning nahi mili']
};

const hasAction = (rows, action) => rows.some(r => r.actions.includes(action));
const guardedBy = (rows, permission) => rows.some(r => r.permission === P + permission);

// facts: from apk.js, or the part of them that a phone reports about an installed app.
// where: { phone, system, installer, granted: [permission], special: { accessibility, notifications, admin, sms, keyboard }, near: true }
export function judgeApp(facts, where = {}) {
  const has = p => facts.permissions.includes(P + p) && (!where.granted || where.granted.includes(P + p) || !RUNTIME.has(p)), says = m => facts.mentions.includes(m), certs = (facts.signing?.certs || []).map(c => c.sha1).filter(Boolean), on = where.special || {};
  const trusted = Boolean(where.system || (where.phone && PLAY.has(where.installer))), shop = where.phone && STORES.has(where.installer), outside = !trusted && !shop, name = `${facts.label} ${facts.file?.name || ''}`.replace(/[_.-]+/g, ' ');
  const why = new Set(), detail = {}, spy = spyApp(facts.package, certs);
  const add = (id, yes, text) => { if (yes) { why.add(id); if (text) detail[id] = String(text).slice(0, 200); } };
  add(spy?.[1] === 'watch' ? 'watch' : 'spy', spy, spy && spy[0]);
  add('remote', Object.hasOwn(REMOTE_APPS, facts.package), REMOTE_APPS[facts.package]);
  add('sms', has('READ_SMS') || has('RECEIVE_SMS') || on.sms);
  add('sms_first', why.has('sms') && facts.receivers.some(r => r.actions.includes('android.provider.Telephony.SMS_RECEIVED') && r.priority >= 900));
  add('sms_send', has('SEND_SMS'));
  add('access', on.accessibility || guardedBy(facts.services, 'BIND_ACCESSIBILITY_SERVICE') || hasAction(facts.services, 'android.accessibilityservice.AccessibilityService'));
  add('notif', on.notifications || guardedBy(facts.services, 'BIND_NOTIFICATION_LISTENER_SERVICE'));
  add('admin', on.admin || guardedBy(facts.receivers, 'BIND_DEVICE_ADMIN') || hasAction(facts.receivers, 'android.app.action.DEVICE_ADMIN_ENABLED'));
  add('overlay', has('SYSTEM_ALERT_WINDOW'));
  add('installs', has('REQUEST_INSTALL_PACKAGES') || has('INSTALL_PACKAGES') || (says('installs-apps') && (facts.target_sdk || 99) < 26));
  add('calls', has('CALL_PHONE'));
  add('divert', says('call-forward-code') && (has('CALL_PHONE') || guardedBy(facts.services, 'BIND_CALL_REDIRECTION_SERVICE')));
  add('call_log', has('READ_CALL_LOG') || has('PROCESS_OUTGOING_CALLS'));
  add('contacts', has('READ_CONTACTS'));
  add('spying', [has('RECORD_AUDIO'), has('CAMERA'), has('ACCESS_FINE_LOCATION') || has('ACCESS_BACKGROUND_LOCATION')].filter(Boolean).length >= 2);
  add('capture', facts.permissions.includes(`${P}FOREGROUND_SERVICE_MEDIA_PROJECTION`) || says('screen-capture'));
  add('vpn', guardedBy(facts.services, 'BIND_VPN_SERVICE') || hasAction(facts.services, 'android.net.VpnService'));
  add('keyboard', on.keyboard || guardedBy(facts.services, 'BIND_INPUT_METHOD'));
  add('stays', has('RECEIVE_BOOT_COMPLETED') && has('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'));
  add('no_icon', facts.launcher === false && facts.activities !== 0);
  add('can_hide', !why.has('no_icon') && says('hides-icon'));
  add('official', outside && OFFICIAL.test(name), (OFFICIAL.exec(name) || [])[0]);
  add('lure', outside && !why.has('official') && LURE.test(name), (LURE.exec(name) || [])[0]);
  add('false_ending', /\.(?:pdf|jpe?g|png|docx?|xlsx?|mp4|txt)[\s_.-]*\.(?:apk|xapk|apks)$/i.test(facts.file?.name || ''));
  add('nested', facts.hidden?.some(x => x.what === 'app' || x.what === 'code') && (why.has('installs') || says('loads-code') || says('installs-apps')), facts.hidden?.find(x => x.what === 'app' || x.what === 'code')?.name);
  add('locked', !why.has('nested') && facts.hidden?.some(x => x.what === 'locked' || x.what === 'unreadable') && (why.has('installs') || says('loads-code')), facts.hidden?.find(x => x.what === 'locked' || x.what === 'unreadable')?.name);
  add('damaged', facts.oddities?.some(o => ['false-encryption', 'strange-compression', 'same-name-twice', 'broken-directory', 'path-escape'].includes(o)), facts.oddities?.join(', '));
  add('chat_drop', says('telegram-bot') || says('discord-hook'), says('telegram-bot') ? 'Telegram' : 'Discord');
  add('bare_address', facts.addresses?.length > 0, facts.addresses?.slice(0, 3).join(', '));
  add('test_key', outside && facts.signing?.certs?.some(c => /CN=Android Debug/i.test(c.subject) || TEST_KEYS.has(c.sha1)));
  add('old_target', outside && facts.target_sdk && facts.target_sdk < 26, facts.target_sdk);
  add('mining', says('mining'));
  add('outside', outside && where.phone);
  add('recent', where.near);

  const w = (...ids) => ids.every(id => why.has(id)), any = (...ids) => ids.some(id => why.has(id)), dressed = any('official', 'lure', 'false_ending');
  // Which kind it behaves like. Several can fit; the first one is shown, and all are kept.
  const fits = [];
  if (any('spy', 'watch')) fits.push('stalkerware');
  if (why.has('remote')) fits.push('remote_control');
  if (outside && why.has('access') && any('overlay', 'sms', 'capture', 'notif')) fits.push('bank_trojan');
  if (outside && any('nested', 'locked') && any('installs', 'official', 'lure')) fits.push('dropper');
  if (w('divert') && outside) fits.push('call_diverter');
  if (outside && any('sms', 'notif') && (dressed || any('no_icon', 'chat_drop', 'bare_address', 'sms_first', 'test_key', 'damaged') || w('sms', 'notif'))) fits.push('otp_stealer');
  if (outside && why.has('contacts') && LOAN.test(name)) fits.push('loan_spy');
  if (outside && why.has('no_icon') && [...why].filter(x => ['spying', 'call_log', 'contacts', 'sms', 'notif'].includes(x)).length >= 2) fits.push('watcher');
  if (why.has('mining')) fits.push('miner');
  if (dressed && !fits.length) fits.push('pretender');

  const score = [...why].reduce((n, id) => n + REASONS[id][0], 0), sure = fits.some(f => ['stalkerware', 'bank_trojan', 'dropper', 'call_diverter', 'otp_stealer', 'miner'].includes(f));
  let level = score >= 12 || (sure && score >= 7) ? 3 : score >= 5 ? 2 : score > 0 ? 1 : 0;
  // From the Play Store or part of the phone: powers alone are not a warning, a known name still is.
  if (trusted) level = why.has('spy') ? 3 : any('watch', 'remote') ? 2 : Math.min(level, 1);
  else if (shop && !any('spy', 'mining', 'divert')) level = Math.min(level, 2);
  if (!fits.length) fits.push(level ? 'not_sure' : 'ordinary');
  return { level, score, family: fits[0], fits, trusted, reasons: [...why].sort((a, b) => REASONS[b][0] - REASONS[a][0]).map(id => ({ id, weight: REASONS[id][0], detail: detail[id] || null })), rules: RULES_VERSION };
}
const RUNTIME = new Set(['READ_SMS', 'RECEIVE_SMS', 'SEND_SMS', 'CALL_PHONE', 'READ_CALL_LOG', 'PROCESS_OUTGOING_CALLS', 'READ_CONTACTS', 'RECORD_AUDIO', 'CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']);
const TEST_KEYS = new Set(['61ed377e85d386a8dfee6b864bd85b0bfaa5af81', '27196e386b875e76adf700e7ea84e4c6eee33dfa', '5b368cff2da2686996bc95eac190eaa4f5630fe5', 'b79df4a82e90b57ea76525ab7037ab238a42f5d3']);

// What to do about one app, by how bad it looks and whether it is already on the phone.
export function appSteps(judged, installed) {
  if (judged.family === 'stalkerware') return ['spy_care', 'evidence', 'safe_phone', 'police'];
  if (judged.level === 3) return installed ? ['flight', 'evidence', 'bank', 'remove', 'c1930'] : ['dont_install', 'evidence', 'tell_sender', 'c1930_if'];
  if (judged.level === 2) return installed ? (judged.family === 'remote_control' ? ['remove', 'bank_if', 'c1930_if'] : ['ask_owner', 'remove', 'bank_if']) : ['dont_install', 'from_play'];
  return installed ? ['keep_eye'] : ['from_play'];
}
export const APP_STEPS = {
  dont_install: ['Do not install it. If you only downloaded it, it cannot do anything until it is opened.', 'इसे इंस्टॉल न करें। सिर्फ़ डाउनलोड किया है तो खोले बिना यह कुछ नहीं कर सकता।', 'Ise install na karein. Sirf download kiya hai toh khole bina yeh kuch nahi kar sakta.'],
  from_play: ['Get apps only from the Play Store, by searching for the name yourself.', 'ऐप सिर्फ़ प्ले स्टोर से लें, और नाम ख़ुद खोजें।', 'App sirf Play Store se lein, aur naam khud khojein.'],
  tell_sender: ['Tell the person who sent it by a normal call. Their account may be in someone else\'s hands.', 'जिसने भेजा उसे सीधे कॉल करके बताएँ। हो सकता है उसका खाता किसी और के हाथ में हो।', 'Jisne bheja use seedhe call karke batayein. Ho sakta hai uska account kisi aur ke haath mein ho.'],
  flight: ['Put the phone in flight mode and switch Wi-Fi off. That cuts the app off at once.', 'फ़ोन को फ़्लाइट मोड पर डालें और वाई-फ़ाई बंद करें। इससे ऐप का संपर्क तुरंत टूट जाता है।', 'Phone ko flight mode par daalein aur Wi-Fi band karein. Isse app ka contact turant toot jaata hai.'],
  evidence: ['Before removing anything, save proof: a photo of the app\'s name and screen, and who sent it.', 'कुछ भी हटाने से पहले सबूत रखें: ऐप के नाम और स्क्रीन की फ़ोटो, और किसने भेजा।', 'Kuch bhi hatane se pehle saboot rakhein: app ke naam aur screen ki photo, aur kisne bheja.'],
  bank: ['From another phone, call your bank on the number printed on your card and have card, UPI and net banking blocked.', 'दूसरे फ़ोन से, कार्ड पर छपे नंबर पर बैंक को कॉल करें और कार्ड, यूपीआई और नेट बैंकिंग बंद करवाएँ।', 'Doosre phone se, card par chhape number par bank ko call karein aur card, UPI aur net banking band karwayein.'],
  bank_if: ['If you opened a bank app while it was there, tell your bank and change your PIN from another phone.', 'इसके रहते बैंक ऐप खोला था तो बैंक को बताएँ और दूसरे फ़ोन से पिन बदलें।', 'Iske rehte bank app khola tha toh bank ko batayein aur doosre phone se PIN badlein.'],
  remove: ['Take away its special access (Accessibility, Notification access, Device admin), then uninstall it. If it will not go, restart in safe mode and try again.', 'पहले इसकी ख़ास अनुमति हटाएँ (एक्सेसिबिलिटी, नोटिफ़िकेशन एक्सेस, डिवाइस एडमिन), फिर इसे हटा दें। न हटे तो सेफ़ मोड में चालू करके फिर कोशिश करें।', 'Pehle iski khaas permission hatayein (Accessibility, Notification access, Device admin), phir ise uninstall karein. Na hate toh safe mode mein chalu karke phir koshish karein.'],
  c1930: ['If money has gone, call 1930 now.', 'पैसा गया हो तो अभी 1930 पर कॉल करें।', 'Paisa gaya ho toh abhi 1930 par call karein.'],
  c1930_if: ['If money has gone, call 1930 now.', 'पैसा गया हो तो अभी 1930 पर कॉल करें।', 'Paisa gaya ho toh abhi 1930 par call karein.'],
  ask_owner: ['Ask who installed it and why. If nobody knows, treat it as unwanted.', 'पूछें कि इसे किसने और क्यों डाला। किसी को न पता हो तो इसे अनचाहा मानें।', 'Poochhein ki ise kisne aur kyun daala. Kisi ko na pata ho toh ise anchaaha maanein.'],
  keep_eye: ['Nothing to do now. Update your apps and look again if the phone behaves strangely.', 'अभी कुछ नहीं करना है। ऐप अपडेट रखें और फ़ोन अजीब चले तो फिर देखें।', 'Abhi kuch nahi karna hai. App update rakhein aur phone ajeeb chale toh phir dekhein.'],
  spy_care: ['Stop and think of safety first. The person who put it there may notice when it is removed. Do not remove it until you have a safe plan. Women can call 181, and anyone in danger 112.', 'पहले अपनी सुरक्षा सोचें। जिसने यह डाला है उसे हटाने का पता चल सकता है। सुरक्षित योजना बनने तक इसे न हटाएँ। महिलाएँ 181 पर, और ख़तरे में कोई भी 112 पर कॉल कर सकता है।', 'Pehle apni suraksha sochein. Jisne yeh daala hai use hatane ka pata chal sakta hai. Safe plan banne tak ise na hatayein. Mahilayein 181 par, aur khatre mein koi bhi 112 par call kar sakta hai.'],
  safe_phone: ['Make private calls and searches from another phone.', 'निजी कॉल और खोज दूसरे फ़ोन से करें।', 'Private call aur search doosre phone se karein.'],
  police: ['Secretly watching someone\'s phone is a crime. Any police station can take the complaint.', 'चुपके से किसी का फ़ोन देखना अपराध है। कोई भी थाना शिकायत ले सकता है।', 'Chupke se kisi ka phone dekhna crime hai. Koi bhi thana complaint le sakta hai.']
};
