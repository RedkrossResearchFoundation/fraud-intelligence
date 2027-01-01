// Red-flag rules for the scam checker.
// Each rule is a warning sign a person can recognise, written for defenders: what was noticed and why it matters.
// A rule has a weight from 1 to 10 and votes for the attack patterns (keys from public/attacks.js) it usually belongs to.
// Rules run on text that lib/text.js has already lower-cased and cleaned. Gaps are bounded ({0,80}) so matching stays fast.
//
// `negatable: true` means the match is ignored when it is a warning NOT to do the thing
// ("never share your OTP"), which is what genuine banks write.

const A = (s) => new RegExp(s, 'u');

export const SIGNALS = [
  // ---- What they ask you to do ----
  {
    id: 'ask-secret-code', weight: 9, negatable: true,
    label: 'You are asked to share an OTP, PIN, CVV or password. No bank, police officer or company ever needs these.',
    test: [
      A("\\b(share|tell|send|give|provide|forward|read out|bata|batao|bataiye|bataye|batana|bhej|bhejo|bhejiye|de do|dijiye)\\b.{0,40}\\b(otp|one[- ]time password|upi pin|atm pin|mpin|pin|cvv|password|passcode|verification code)\\b"),
      A("\\b(otp|one[- ]time password|upi pin|atm pin|mpin|cvv|verification code)\\b.{0,30}\\b(share|tell|send|give|bata|batao|bataiye|batana|bhej|bhejo|de do|dijiye|maang|manga|maanga|mang raha|chahiye)\\b"),
      A("\\b(ask(ed|ing|s)?|want(ed|s)?|demand(ed|ing|s)?|need(ed|s)?)\\b.{0,25}\\b(otp|upi pin|atm pin|mpin|pin|cvv|password)\\b")
    ],
    patterns: ['care-kyc', 'safe-account', 'sim-swap', 'tap-relay']
  },
  {
    id: 'ask-remote-access', weight: 9,
    label: 'You are asked to install a screen-sharing or remote-access app, or to share your screen. That lets a stranger see and control your phone.',
    test: [A("\\b(anydesk|any desk|teamviewer|team viewer|quicksupport|quick support|rustdesk|airdroid|ultraviewer|ammyy|remote access|screen ?shar\\w*|share (your|my|the|his|her) screen)\\b")],
    patterns: ['care-kyc', 'safe-account', 'call-centre']
  },
  {
    id: 'ask-app-file', weight: 8,
    label: 'An app file (.apk) is sent to you, or you are told to install an app from a link instead of the official app store.',
    test: [
      A("\\.apk\\b"),
      A("\\b(install|download)\\b.{0,40}\\b(app|application|file)\\b.{0,40}\\b(link|whatsapp|attached|attachment|below|given)\\b"),
      A("\\b(link|whatsapp|attached|attachment)\\b.{0,40}\\b(install|download)\\b.{0,30}\\b(app|application|file)\\b")
    ],
    patterns: ['care-kyc']
  },
  {
    id: 'ask-safe-account', weight: 10,
    label: "You are told to move your money to a 'safe', 'secure', 'RBI' or 'verification' account. No genuine authority ever asks for this.",
    test: [
      A("\\b(safe|secure|supervision|surveillance|verification|rbi|government|govt)\\b.{0,15}\\b(account|khata|khate)\\b"),
      A("\\b(transfer|move|shift|deposit|send|bhej|daal)\\w*\\b.{0,60}\\b(for|to) (verification|verify|investigation|checking|safety|safe ?keeping)\\b"),
      A("\\b(money|funds?|amount|paisa)\\b.{0,40}\\b(will be|would be) (returned|refunded|sent back)\\b.{0,40}\\b(after|once)\\b.{0,25}\\b(verification|verified|investigation|clearance)\\b")
    ],
    patterns: ['safe-account', 'digital-arrest']
  },
  {
    id: 'ask-pay-to-receive', weight: 8,
    label: 'You are asked to scan a QR code, approve a request or enter your UPI PIN in order to receive money. Receiving money never needs a PIN or a scan.',
    test: [
      A("\\b(receive|refund|credit|cashback|payment|paisa|paise|money)\\w*\\b.{0,60}\\b(scan|qr|upi pin|collect request|approve (the )?request|accept (the )?request)\\b"),
      A("\\b(scan|qr|upi pin|collect request)\\b.{0,60}\\b(to (receive|get)|receive|refund|credited|cashback)\\b")
    ],
    patterns: ['classifieds']
  },
  {
    id: 'ask-fee-first', weight: 6,
    label: 'A fee, tax or deposit is asked for first, before a prize, job, loan, refund or delivery can reach you.',
    test: [A("\\b(registration|processing|security|verification|clearance|customs|gst|tax|courier|delivery|joining|activation|insurance|legal|file|membership|refundable|unlock|withdrawal|conversion|handling)\\b.{0,12}\\b(fee|fees|charge|charges|deposit|shulk)\\b")],
    patterns: ['advance-fee', 'romance', 'boiler-room']
  },
  {
    id: 'ask-untraceable-payment', weight: 8,
    label: 'Payment is asked for in gift cards, vouchers or crypto, which cannot be traced or reversed.',
    test: [
      A("\\b(gift ?cards?|google play (card|code|voucher|recharge)s?|amazon (gift )?(card|voucher)s?|itunes cards?|apple (gift )?cards?|steam cards?|voucher codes?)\\b"),
      A("\\b(pay|send|transfer|deposit)\\w*\\b.{0,40}\\b(usdt|bitcoin|btc|crypto|tether|trc20|wallet address)\\b")
    ],
    patterns: ['call-centre', 'bec', 'crypto-ponzi']
  },

  // ---- Pressure and fear ----
  {
    id: 'digital-arrest-term', weight: 9,
    label: "The words 'digital arrest' or an online interrogation are used. Indian law has no such thing as arrest over a video call.",
    test: [A("\\b(digital(ly)? arrest(ed)?|digital custody|virtual arrest|online (arrest|interrogation|statement|hearing)|house arrest)\\b")],
    patterns: ['digital-arrest']
  },
  {
    id: 'threat-legal', weight: 7,
    label: 'You are threatened with arrest, a warrant, a court case or police action over a call or message.',
    test: [
      A("\\b(arrest|arrested|warrant|court case|legal action|legal notice|summons?|jail|custody|money laundering|giraftar|giraftari|hawalat|case darj)\\b"),
      A("\\bfir (number|no|registered|lodged|filed|darj|against)\\b|\\b(registered|lodged|filed) (an? )?fir\\b")
    ],
    patterns: ['digital-arrest']
  },
  {
    id: 'claims-authority', weight: 6,
    label: 'The caller claims to be from the police, CBI, ED, customs, RBI, TRAI or another agency.',
    test: [
      A("\\b(cbi|enforcement directorate|ncb|narcotics (control )?bureau|crime branch|cyber (crime )?(cell|police|branch)|customs (officer|department|office|official)|income tax (officer|department)|trai|telecom (department|authority|regulatory)|rbi (officer|official)|(mumbai|delhi|bengaluru|hyderabad|kolkata|chennai|lucknow) police|police (officer|station|inspector|headquarters)|ips officer|sub[- ]?inspector|supreme court|interpol)\\b"),
      A("\\b(ed (officer|office|notice|official)|from (the )?ed\\b)")
    ],
    patterns: ['digital-arrest']
  },
  {
    id: 'isolation', weight: 6,
    // "Never tell anyone your OTP" is a bank's own advice, not secrecy pressure.
    unlessNear: /\b(otp|pin|cvv|password|passcode|code)\b/u,
    label: 'You are told to stay on the call, stay alone, or not to tell your family or the bank. Secrecy is how these scams keep control.',
    test: [
      A("\\b(do not|don'?t|never|not to) (disconnect|cut the call|hang up|tell (anyone|anybody|your family|your bank|the bank)|inform (anyone|anybody)|discuss)\\b"),
      A("\\bkisi ko (bhi )?(mat|na|nahi) (bata|batao|batana)\\b"),
      A("\\b(stay|remain|kept me|keep) on (the |a )?(video )?(call|line)\\b|\\balone in (a|the|your) room\\b|\\bkeep (this|it) (a )?(secret|confidential)\\b|\\bnational secret\\b")
    ],
    patterns: ['digital-arrest', 'safe-account']
  },
  {
    id: 'parcel-illegal', weight: 8,
    label: 'You are told a parcel in your name was caught with drugs, passports or other illegal items.',
    test: [A("\\b(parcel|courier|package|consignment|fedex|dhl|blue ?dart|india post|shipment)\\b.{0,100}\\b(drugs?|mdma|narcotics?|passports?|illegal|contraband|seized|intercepted)\\b")],
    patterns: ['digital-arrest']
  },
  {
    id: 'threat-block', weight: 5,
    label: 'You are told your account, card, SIM or service will be blocked, suspended or cut off.',
    test: [
      A("\\b(account|a\\/c|card|sim|number|kyc|wallet|upi|net ?banking|connection|pan|aadhaar|aadhar|fastag|service|khata)\\b.{0,40}\\b(block(ed)?|suspend(ed)?|deactivat\\w+|disconnect\\w*|freez\\w*|frozen|closed?|band|terminated?|restricted)\\b"),
      A("\\b(block(ed)?|suspend(ed)?|deactivat\\w+|freez\\w*)\\b.{0,25}\\b(your|aapka|aapki)\\b.{0,15}\\b(account|card|sim|number|wallet|khata)\\b")
    ],
    patterns: ['care-kyc', 'safe-account']
  },
  {
    id: 'kyc-update', weight: 4,
    label: 'You are asked to update or verify KYC, PAN or Aadhaar through a link, a call or an app.',
    test: [
      A("\\b(e-?kyc|kyc|pan|aadhaar|aadhar)\\b.{0,30}\\b(update|verify|verification|pending|expir\\w+|incomplete|suspend\\w*|block\\w*|required|mandatory)\\b"),
      A("\\b(update|verify|complete)\\b.{0,20}\\b(e-?kyc|kyc|pan card|pan details)\\b")
    ],
    patterns: ['care-kyc']
  },
  {
    id: 'power-cut', weight: 8,
    label: 'You are told your electricity will be cut tonight unless you call a number. Power companies do not warn from personal mobile numbers.',
    test: [
      A("\\b(electricity|bijli|power (supply|connection)|light bill)\\b.{0,90}\\b(disconnect\\w*|cut|kat|band)\\b.{0,60}\\b(tonight|today|aaj|9[:.]30|\\d{1,2} ?pm)\\b"),
      A("\\b(electricity|bijli|power (supply|connection)|light bill)\\b.{0,90}\\b(tonight|aaj raat|9[:.]30)\\b.{0,60}\\b(disconnect\\w*|cut|kat|band)\\b")
    ],
    patterns: ['care-kyc']
  },
  {
    id: 'searched-helpline', weight: 5,
    label: 'The customer-care number came from a search result, an ad or a message, not from the official app or the back of your card.',
    test: [
      A("\\b(customer care|helpline|toll ?free|support) (number|no)\\b.{0,60}\\b(google|search|searched|online|internet|found|justdial)\\b"),
      A("\\b(google|googled|searched|search)\\b.{0,60}\\b(customer care|helpline|toll ?free number)\\b")
    ],
    patterns: ['care-kyc']
  },
  {
    id: 'call-given-number', weight: 4,
    label: "You are told to call or message a mobile number given in the message, instead of the organisation's official number.",
    test: [A("\\b(call|contact|dial|whatsapp|message)\\b.{0,50}\\b(officer|executive|helpline|customer care|support|department|team|manager|hr)\\b.{0,25}(\\+?91[ -]?)?[6-9x*][\\dx* -]{8,12}")],
    patterns: []
  },
  {
    id: 'urgency', weight: 3,
    label: 'There is pressure to act at once: a deadline of minutes or hours, or a last warning.',
    test: [A("\\b(immediately|urgent|urgently|right now|within \\d+ ?(min|mins|minutes|hours?|hrs?)|in the next \\d+|today only|last (chance|warning|day)|final (notice|warning|reminder)|expir\\w+ (today|tonight)|turant|jaldi|fauran|aaj hi)\\b")],
    patterns: []
  },

  // ---- Lures ----
  {
    id: 'lure-prize', weight: 7,
    label: 'You are told you won a lottery, prize or lucky draw you never entered.',
    test: [A("\\b(lottery|lucky draw|lucky winner|you (have |'ve )?won|jackpot|kbc|kaun banega crorepati|prize (money|amount)|inaam|scratch card|spin (and|&) win)\\b")],
    patterns: ['advance-fee']
  },
  {
    id: 'lure-easy-job', weight: 7,
    label: 'Easy money is offered for simple tasks: liking videos, rating hotels, or part-time work from home with daily pay.',
    test: [
      A("\\b(part[- ]?time|work from home|wfh)\\b.{0,60}\\b(job|earn|income|salary|daily|per day|rs|inr)\\b"),
      A("\\b(like|subscribe|review|rate|rating)\\b.{0,30}\\b(youtube|videos?|channels?|hotels?|products?|google maps|restaurants?)\\b.{0,60}\\b(earn|paid|pay|rs|inr|commission)\\b"),
      A("\\b(prepaid|pre-paid|merchant|welfare) tasks?\\b|\\btasks?\\b.{0,30}\\b(commission|telegram|reward|earn)\\b"),
      A("\\bearn\\b.{0,25}\\d[\\d,]{2,}.{0,25}\\b(daily|per day|a day|roz|rozana|per hour)\\b")
    ],
    patterns: ['advance-fee', 'trading-app']
  },
  {
    id: 'lure-returns', weight: 7,
    label: 'Guaranteed, fixed or very high returns are promised. No genuine investment guarantees profit.',
    test: [
      A("\\b(guaranteed?|assured|fixed|risk[- ]?free|sure[- ]?shot|100 ?%)\\b.{0,25}\\b(returns?|profits?|income|munafa|payout)\\b"),
      A("\\b(double|triple|2x|3x|5x|10x)\\b.{0,25}\\b(money|investment|amount|paisa|in \\d+ (days|weeks|months))\\b"),
      A("\\b\\d{1,3} ?% (daily|per day|weekly|per week|monthly|per month|a day|a week|a month)\\b"),
      A("\\b(daily|weekly) (profit|returns?|income)\\b")
    ],
    patterns: ['trading-app', 'crypto-ponzi', 'long-ponzi', 'chit-fund', 'boiler-room']
  },
  {
    id: 'lure-tips-group', weight: 6,
    label: "You are invited to a WhatsApp or Telegram group, 'VIP' tips or a special trading app run by an 'expert'.",
    test: [
      A("\\b(whatsapp|telegram)\\b.{0,40}\\b(group|channel)\\b.{0,80}\\b(stocks?|shares?|trading|tips|ipo|invest\\w*|market|crypto|forex)\\b"),
      A("\\b(stocks?|shares?|trading|ipo|invest\\w*|crypto|forex)\\b.{0,80}\\b(whatsapp|telegram)\\b.{0,20}\\b(group|channel)\\b"),
      A("\\b(institutional|vip|premium) (account|trading|group|membership)\\b|\\b(ipo allotment|block trades?|upper circuit|stock tips|trading tips|multibagger)\\b"),
      A("\\b(professor|analyst|mentor|expert|guru)\\b.{0,40}\\b(trading|stocks?|tips|signals?)\\b")
    ],
    patterns: ['trading-app', 'boiler-room', 'stock-rig']
  },
  {
    id: 'withdrawal-blocked', weight: 8,
    label: 'The app or site shows profits but will not let you withdraw unless you pay more.',
    test: [
      A("\\b(withdraw\\w*|payout|nikal\\w*)\\b.{0,60}\\b(blocked?|frozen|stuck|not (able|allowed|working)|cannot|can'?t|unable|fail\\w*|pending|tax|fee|deposit more|pay more|unlock)\\b"),
      A("\\b(cannot|can'?t|unable to|not able to|not allowing|nahi)\\b.{0,25}\\b(withdraw|nikal)\\w*")
    ],
    patterns: ['trading-app', 'crypto-ponzi', 'exchange-collapse']
  },
  {
    id: 'lure-crypto-plan', weight: 4,
    label: "A crypto, forex or 'AI trading' plan is pitched to you as an investment.",
    test: [A("\\b(mining|staking|token|coin|usdt|crypto|bitcoin|forex|trading bot|ai trading|arbitrage)\\b.{0,60}\\b(daily|fixed|guaranteed|plan|package|roi|returns?|profits?|invest\\w*)\\b")],
    patterns: ['crypto-ponzi', 'trading-app']
  },
  {
    id: 'lure-famous-face', weight: 5,
    label: 'A video or advert uses a famous person to sell an investment. Such videos are often faked.',
    test: [A("\\b(celebrity|actor|cricketer|minister|billionaire|industrialist|news anchor|deepfake|ai[- ]generated)\\b.{0,80}\\b(invest\\w*|trading|platform|scheme|profits?)\\b")],
    patterns: ['trading-app', 'boiler-room']
  },
  {
    id: 'recruit-to-earn', weight: 5,
    label: 'Earnings depend on recruiting other people or buying a joining package.',
    test: [A("\\b(downline|upline|mlm|network marketing|binary (plan|income)|level income|matching income|direct income|chain (system|marketing))\\b|\\b(joining|membership|id activation) (fee|package|amount)\\b")],
    patterns: ['mlm-survey', 'crypto-ponzi', 'chit-fund']
  },
  {
    id: 'lure-instant-loan', weight: 5,
    label: 'An instant loan is offered with no documents or checks.',
    test: [
      A("\\b(instant|pre-?approved|guaranteed|without (documents|cibil|any documents)|no (documents|cibil|paperwork))\\b.{0,30}\\bloan\\b"),
      A("\\bloan\\b.{0,30}\\b(approved|sanctioned|without (documents|cibil)|in \\d+ (minutes|min))\\b")
    ],
    patterns: ['advance-fee', 'loan-app']
  },
  {
    id: 'loan-app-threats', weight: 9,
    label: 'A loan app is threatening to send your photos or messages to your contacts.',
    test: [
      A("\\bloan\\b.{0,90}\\b(contacts?|morphed|photos?|gallery|harass\\w*|abus\\w*|threat\\w*|recovery agents?)\\b"),
      A("\\b(morphed|edited|obscene)\\b.{0,30}\\b(photo|pic|picture|image)s?\\b")
    ],
    patterns: ['loan-app']
  },
  {
    id: 'intimate-blackmail', weight: 9,
    label: 'Someone threatens to share an intimate video or photos unless you pay. Paying does not stop the demands.',
    test: [
      A("\\b(video ?call)\\b.{0,80}\\b(nude|naked|recorded?|recording|obscene|clothes)\\b"),
      A("\\b(nude|intimate|private|obscene)\\b.{0,20}\\b(video|clip|photos?|recording)\\b.{0,90}\\b(viral|upload|share|send|leak|youtube|facebook|family|friends|contacts|pay|money)\\b"),
      A("\\bsextortion\\b|\\b(viral|leak) kar\\w*")
    ],
    patterns: ['sextortion']
  },
  {
    id: 'online-relationship', weight: 3,
    label: 'The contact began as an online friendship or match with someone you have not met in person.',
    test: [A("\\b(matrimon\\w*|shaadi|dating|tinder|bumble|online (friend|boyfriend|girlfriend|relationship)|met (him|her|them|someone) (online|on (facebook|instagram|tinder|bumble|shaadi\\w*)))\\b|\\bwrong number\\b")],
    patterns: ['romance', 'trading-app']
  },
  {
    id: 'gift-in-customs', weight: 7,
    label: "A gift or parcel from abroad is 'held at customs' until you pay a charge.",
    test: [
      A("\\b(gift|parcel|package|box|jewell?ery|pounds|dollars|euros)\\b.{0,80}\\b(customs|airport|clearance)\\b.{0,80}\\b(pay|fee|charge|duty|tax|release)\\b"),
      A("\\b(customs|airport|clearance)\\b.{0,60}\\b(gift|parcel|package)\\b.{0,60}\\b(pay|fee|charge|duty|tax|release)\\b")
    ],
    patterns: ['romance', 'advance-fee']
  },
  {
    id: 'relative-emergency', weight: 5,
    label: 'A caller says a relative is in an accident, in hospital or held by police and needs money now.',
    test: [A("\\b(son|daughter|beta|beti|husband|wife|brother|sister|grandson|granddaughter|nephew|niece|father|mother|papa|mummy|bhai|behen|uncle|cousin)\\b.{0,80}\\b(accident|hospital|icu|arrested|police (station|custody)|kidnap\\w*|bail|ransom|caught)\\b")],
    patterns: ['relative-call']
  },
  {
    id: 'new-number', weight: 5,
    label: "Someone you know writes from a 'new number' and asks for money. Call the old number before you act.",
    test: [A("\\b(new|changed|another|different|temporary) (number|no\\.?|phone|sim)\\b|\\b(lost my phone|phone (is )?(broken|lost|damaged))\\b")],
    patterns: ['relative-call']
  },
  {
    id: 'cloned-voice', weight: 6,
    label: 'The voice or face may be copied. A cloned voice can sound exactly like a relative or a boss.',
    test: [A("\\b(voice (clone|cloning|cloned)|cloned voice|ai voice|deepfake|sounded (exactly |just )?like)\\b")],
    patterns: ['relative-call', 'deepfake-meeting']
  },
  {
    id: 'boss-request', weight: 6,
    label: "A message in a senior person's name asks for an urgent payment or gift cards and says they cannot talk.",
    test: [A("\\b(boss|ceo|md|director|manager|chairman|principal|cfo|founder)\\b.{0,90}\\b(gift ?cards?|urgent (payment|transfer)|in a meeting|can'?t (talk|call)|cannot (talk|call)|confidential|vendor payment|wire transfer)\\b")],
    patterns: ['bec', 'boss-scam', 'deepfake-meeting']
  },
  {
    id: 'changed-bank-details', weight: 7,
    label: "A supplier's bank details changed by email or message just before a payment. Confirm on a known phone number.",
    test: [A("\\b(changed?|new|updated?|revised)\\b.{0,25}\\b(bank|account|beneficiary|payment) (details|account|information|instructions)\\b")],
    patterns: ['bec']
  },
  {
    id: 'tech-support', weight: 7,
    label: 'A pop-up or caller says your device has a virus and offers to fix it or refund a subscription.',
    test: [
      A("\\b(virus|malware|infected|hacked|trojan|security alert)\\b.{0,60}\\b(call|contact|support|technician|microsoft|windows|apple|toll)\\b"),
      A("\\b(microsoft|windows|apple|amazon|norton|mcafee|geek squad)\\b.{0,30}\\b(support|technician|security team|refund|subscription|renewal)\\b")
    ],
    patterns: ['call-centre']
  },
  {
    id: 'refund-by-mistake', weight: 6,
    label: "You are told extra money was sent 'by mistake' and asked to send it back.",
    test: [
      A("\\b(by mistake|galti se|mistakenly|wrongly|extra|excess)\\b.{0,60}\\b(sent|transferred|credited|bhej\\w*|paid|refund\\w*)\\b.{0,60}\\b(return|send (it )?back|wapas|refund)\\b"),
      A("\\b(return|send back|wapas)\\b.{0,40}\\b(extra|excess|balance) (amount|money|paisa)\\b")
    ],
    patterns: ['classifieds', 'call-centre']
  },
  {
    id: 'uniformed-buyer', weight: 6,
    label: 'A buyer or seller says they are in the army or a security force, cannot meet, and wants to pay or be paid by QR code or advance.',
    test: [
      A("\\b(army|cisf|crpf|bsf|air force|navy|defen[cs]e|fauji|jawan)\\b.{0,100}\\b(olx|quikr|marketplace|buy\\w*|sell\\w*|rent|flat|bike|car|furniture|advance|qr|transfer|posted|posting)\\b"),
      A("\\b(olx|quikr|marketplace|classified)\\b.{0,100}\\b(army|cisf|crpf|bsf|fauji|jawan)\\b")
    ],
    patterns: ['classifieds']
  },
  {
    id: 'sim-change', weight: 7,
    label: 'Your phone lost network without reason, or someone asks about an eSIM or SIM upgrade code. Your number may be moving to another SIM.',
    test: [
      A("\\b(e-?sim|sim (swap|upgrade|replacement)|4g to 5g|5g (upgrade|sim))\\b"),
      A("\\b(no|lost|zero) (network|signal)\\b.{0,80}\\b(bank|transaction|debited|otp|account)\\b")
    ],
    patterns: ['sim-swap']
  },
  {
    id: 'aadhaar-withdrawal', weight: 7,
    label: 'Money left your account through an Aadhaar fingerprint payment (AePS) that you did not make.',
    test: [
      A("\\b(aeps|aadhaar[- ]enabled|biometric|fingerprint|thumb impression)\\b.{0,100}\\b(debited|withdraw\\w*|deducted|fraud|nikal\\w*)\\b"),
      A("\\b(debited|withdraw\\w*|deducted|nikal\\w*)\\b.{0,100}\\b(aeps|aadhaar[- ]enabled|biometric|fingerprint)\\b")
    ],
    patterns: ['aeps']
  },
  {
    id: 'card-rewards', weight: 6,
    label: 'Reward points, cashback or a credit-limit increase are used as a reason to ask for card details.',
    test: [A("\\b(reward points?|cashback|credit limit (increase|enhancement)|card (activation|upgrade)|annual fee waiver)\\b.{0,80}\\b(expir\\w+|redeem|claim|link|click|card (number|details)|cvv)\\b")],
    patterns: ['tap-relay', 'care-kyc']
  },
  {
    id: 'small-payment-link', weight: 5,
    label: 'A small payment is asked for through a link: an unpaid challan or toll, or a parcel that needs a redelivery fee.',
    test: [
      A("\\b(e-?challan|traffic (fine|violation|challan)|fastag|toll)\\b.{0,80}\\b(pay|link|click|pending|due)\\b"),
      A("\\b(parcel|package|courier|delivery|india post|speed post)\\b.{0,80}\\b(address (is )?(incomplete|incorrect|wrong)|update (your )?address|re-?delivery|small fee|could not be delivered|on hold)\\b")
    ],
    patterns: ['tap-relay']
  },
  {
    id: 'scheme-lure', weight: 5,
    label: 'A government subsidy, refund or scheme is used as a reason to make you click, install or share details.',
    test: [A("\\b(pm[- ]?kisan|ayushman|subsidy|yojana|income tax refund|itr refund|tax refund|pf (claim|withdrawal)|epfo|ration card|free (laptop|recharge|mobile)|scholarship)\\b.{0,80}\\b(link|click|apply|claim|install|app|register|verify|update|approved)\\b")],
    patterns: ['advance-fee', 'tap-relay']
  },
  {
    id: 'wallet-approval', weight: 7,
    label: 'You are asked to connect a crypto wallet, sign an approval or type a seed phrase. A seed phrase gives full control of the wallet.',
    test: [A("\\b(seed phrase|recovery phrase|private key|secret phrase|12[- ]word|connect (your )?wallet|wallet ?connect|airdrop|claim (your )?(tokens?|airdrop)|approve (the )?transaction)\\b")],
    patterns: ['wallet-drainer']
  },
  {
    id: 'recovery-offer', weight: 7,
    label: 'Someone offers to recover money you lost to a scam, for a fee. This is usually the same people coming back.',
    test: [
      A("\\b(recover\\w*|get back|wapas)\\b.{0,40}\\b(lost|scam(med)?|fraud|stolen)\\b.{0,60}\\b(fee|charge|agent|lawyer|hacker|pay)\\b"),
      A("\\b(funds? recovery|money recovery|ethical hacker|recover your (lost )?(money|funds))\\b")
    ],
    patterns: ['recovery-scam', 'boiler-room']
  },
  {
    id: 'foreign-number', weight: 5,
    label: 'The call or message comes from an unknown international number.',
    test: [A("\\+ ?(92|234|371|375|381|252|216|232|225|94|84|62|855|880|63|254)[ -]?\\d[\\d -]{6,}")],
    patterns: []
  },
  {
    id: 'missed-call-bait', weight: 5,
    label: 'A missed call from an unknown international number invites you to call back. Do not call back.',
    test: [A("\\b(missed calls?|one ring|ek ring|single ring)\\b.{0,60}(\\b(international|foreign|unknown number)\\b|\\+ ?\\d{2,3})")],
    patterns: ['one-ring']
  },
  {
    id: 'phone-taken', weight: 5,
    label: 'A phone was stolen or snatched, and transactions followed.',
    test: [A("\\b(phone|mobile)\\b.{0,30}\\b(snatch\\w*|stolen|chori|chheen\\w*|robbed|theft)\\b")],
    patterns: ['phone-snatch']
  },
  {
    id: 'files-locked', weight: 8,
    label: 'Files are locked or encrypted and a ransom is demanded.',
    test: [A("\\b(ransom(ware)?|files? (are |were |got |have been )?(encrypted|locked)|decrypt\\w*|\\.onion)\\b")],
    patterns: ['ransomware', 'raas']
  },
  // ---- Account takeover, malware delivery and online abuse (cybercrime rows added December 2026) ----
  {
    id: 'code-by-mistake', weight: 9,
    label: 'Someone says a code was sent to you "by mistake" and asks you to send it back. That code moves your chat account to their phone.',
    test: [
      A("\\b(code|otp|6[- ]?digit|six[- ]?digit)\\b.{0,70}\\b(by mistake|galti se|galati se|mistakenly|accidentally|wrongly)\\b"),
      A("\\b(by mistake|galti se|galati se|mistakenly|accidentally)\\b.{0,70}\\b(code|otp)\\b")
    ],
    patterns: ['chat-takeover']
  },
  {
    id: 'call-forward-code', weight: 8,
    label: 'You are asked to dial a code that starts with * and ends with a phone number, or to merge an unknown call. Either can send your calls and login codes to a stranger.',
    test: [
      A("\\*\\*?\\s?(21|61|62|67|401|405)\\s?\\*\\s?\\+?\\d"),
      A("\\b(activate|enable|turn on|switch on|set up|start|asked|told|said|bola|boli)\\b.{0,40}\\bcall forward\\w*\\b|\\bforward(ing)? (your|my|all) calls\\b"),
      A("\\b(merge|merging|merged)\\b.{0,25}\\bcalls?\\b|\\bcalls?\\b.{0,15}\\bmerge\\b")
    ],
    patterns: ['chat-takeover', 'sim-swap']
  },
  {
    id: 'scan-to-link', weight: 6,
    label: 'You are asked to scan a QR code to log in, vote, verify or join. Scanning can link a stranger\'s device to your account.',
    test: [
      A("\\bscan\\w*\\b.{0,40}\\b(qr|code)\\b.{0,70}\\b(log ?in|sign ?in|link\\w* device|whatsapp web|vote|voting|verify|verification|join|unlock|claim)\\b"),
      A("\\b(linked devices?|whatsapp web)\\b.{0,70}\\b(unknown|did(n'?t| not)|not mine|stranger|someone else|kisi aur)\\b")
    ],
    patterns: ['chat-takeover']
  },
  {
    id: 'account-hijacked', weight: 4,
    label: 'A chat, mail or social account has been taken over, or is sending requests its owner did not write.',
    test: [
      A("\\b(whatsapp|instagram|insta|facebook|fb|telegram|snapchat|gmail|email|youtube|channel|page|account|id)\\b.{0,40}\\b(hack\\w*|taken over|compromised|hijack\\w*|logged out (of|from) (it|my)|access (chala|chali) (gaya|gayi))\\b"),
      A("\\bhack\\w*\\b.{0,30}\\b(whatsapp|instagram|insta|facebook|fb|telegram|snapchat|gmail|email|youtube|channel|page|account|id)\\b")
    ],
    patterns: ['chat-takeover', 'page-takeover']
  },
  {
    id: 'cloned-profile', weight: 6,
    label: 'A second profile with a known person\'s name and photo has appeared, or is asking for money. Call the real person on the number you already have.',
    test: [
      A("\\b(fake|duplicate|second|another|new)\\b.{0,15}\\b(profile|account|id)\\b.{0,80}\\b(friend request|asking for money|ask\\w* (for )?money|paise maang\\w*|paisa maang\\w*|money maang\\w*|urgent|upi|gpay|google pay|phonepe|paytm)\\b"),
      A("\\bfriend request\\b.{0,80}\\b(already (a |my |in my )?friends?|same (photo|name|dp|picture))\\b"),
      A("\\b(same (photo|name|dp|picture))\\b.{0,60}\\b(new|another|second|fake)\\b.{0,15}\\b(profile|account|id|number)\\b")
    ],
    patterns: ['profile-clone']
  },
  {
    id: 'page-violation', weight: 7,
    label: 'A "copyright strike", "policy violation" or "verified badge" notice asks you to appeal or log in through a link. Real notices appear inside the app\'s own settings.',
    test: [
      A("\\b(copyright|trademark|community (guidelines?|standards?)|polic(y|ies)|terms of service)\\b.{0,40}\\b(violat\\w*|strike|infring\\w*|complaint)\\b.{0,160}\\b(appeal|verify|click|link|form|log ?in|24 hours|48 hours|disabled|deleted|removed|suspended)\\b"),
      A("\\b(blue (tick|badge)|verified badge|verification badge|meta verified)\\b.{0,100}\\b(link|form|apply|log ?in|free|selected|eligible|password)\\b"),
      A("\\b(page|account|channel|profile)\\b.{0,30}\\b(will be|has been|is scheduled to be|is going to be)\\b.{0,15}\\b(disabled|deleted|removed|unpublished|suspended)\\b.{0,120}\\b(appeal|verify|click|link|form)\\b")
    ],
    patterns: ['page-takeover']
  },
  {
    id: 'paste-command', weight: 9,
    label: 'A page or person tells you to open the Run box or a terminal and paste something. No genuine "I am not a robot" check or fix ever asks for that.',
    test: [
      A("(\\bwin(dows)?( key)? ?\\+ ?r\\b|\\b(run (box|dialog|window)|powershell|terminal|command prompt)\\b).{0,100}(\\bpaste\\b|\\bctrl ?\\+ ?v\\b)"),
      A("(\\bpaste\\b|\\bctrl ?\\+ ?v\\b).{0,100}(\\bwin(dows)?( key)? ?\\+ ?r\\b|\\b(run (box|dialog|window)|powershell|terminal|command prompt)\\b)"),
      A("\\b(captcha|not a robot|verify (that )?you are (a )?human|human verification)\\b.{0,120}(\\bpaste\\b|\\bctrl ?\\+ ?v\\b|\\bwin(dows)? ?\\+ ?r\\b)")
    ],
    patterns: ['fake-captcha']
  },
  {
    id: 'support-reply', weight: 6,
    label: 'After a complaint was posted online, someone claiming to be the support team made contact from a personal number or a new account.',
    test: [
      A("\\b(tweet\\w*|posted|post kiya|complain\\w*|comment\\w*|review)\\b.{0,100}\\b(customer care|customer support|support team|helpdesk|help desk|care executive)\\b.{0,80}\\b(call\\w*|whatsapp\\w*|dm|messag\\w*|contact\\w*|repl\\w*)\\b"),
      A("\\b(customer care|customer support|support team|helpdesk|help desk)\\b.{0,60}\\b(repl\\w*|dm|messag\\w*)\\b.{0,80}\\b(tweet\\w*|post|complain\\w*|comment\\w*)\\b")
    ],
    patterns: ['complaint-hijack', 'care-kyc']
  },
  {
    id: 'game-topup', weight: 6,
    label: 'Cheap or free game currency, skins or accounts are offered outside the game\'s own store, or a game login is asked for.',
    test: [
      A("\\b(free fire|bgmi|pubg|roblox|robux|fortnite|valorant|cod ?mobile|clash of clans|v-?bucks)\\b.{0,70}\\b(cheap|sasta|discount|top ?up|redeem code|generator|giveaway|double|unlimited|half price)\\b"),
      A("\\b(cheap|sasta|discount|top ?up|generator|giveaway|unlimited|half price)\\b.{0,50}\\b(free fire|bgmi|pubg|roblox|robux|fortnite|valorant|v-?bucks)\\b"),
      A("\\b(free|unlimited|cheap|sasta)\\b.{0,12}\\b(diamonds|robux|v-?bucks|uc)\\b"),
      A("\\b(game|gaming|free fire|bgmi|roblox)\\b.{0,20}\\b(id|account)\\b.{0,50}\\b(password|otp)\\b")
    ],
    patterns: ['game-scam']
  },
  {
    id: 'doxx-threat', weight: 7,
    label: 'Someone threatens to publish your address, number, photos or chats, or keeps contacting you from new accounts after being blocked.',
    test: [
      A("\\b(leak|post|publish|share|viral|expose|upload)\\w*\\b.{0,40}\\b(address|phone number|number|photos?|pics?|pictures?|chats?|personal (details|info|information|data))\\b.{0,80}\\b(unless|if (you|i|u) (do not|don'?t|dont)|otherwise|or else|warna|nahi to)\\b"),
      A("\\b(stalk\\w*|doxx?(ed|ing)?|following me online)\\b"),
      A("\\bfake (id|ids|account|accounts|profile|profiles)\\b.{0,25}\\b(of me|in my name|mere naam|with my (photo|name|picture))\\b"),
      A("\\b(blocked?)\\b.{0,60}\\b(new|another|different)\\b.{0,15}\\b(account|number|id)s?\\b.{0,40}\\b(again|messag\\w*|call\\w*|harass\\w*)\\b")
    ],
    patterns: ['stalk-doxx']
  },
  {
    id: 'device-hack-claim', weight: 9,
    label: 'A message claims your device or camera was hacked and you were recorded, and demands payment. This is usually a mass-mailed bluff: do not pay.',
    test: [
      A("\\b(hacked|infected|gained access to|malware on|trojan on|spyware on)\\b.{0,40}\\b(your|ur)\\b.{0,25}\\b(device|computer|phone|webcam|camera|system|email|router)\\b.{0,260}\\b(bitcoin|btc|crypto|usdt|wallet|pay|payment)\\b")
    ],
    patterns: ['sextortion']
  },
  {
    id: 'outage-ransom', weight: 9,
    label: 'A message threatens to take a website offline or deface it unless a payment is made.',
    test: [
      A("\\b(ddos|denial of service|deface\\w*|take (your|the|our) (site|website|servers?) (down|offline))\\b.{0,200}\\b(pay|payment|bitcoin|btc|usdt|crypto|ransom)\\b"),
      A("\\b(pay|payment|bitcoin|btc|usdt|ransom)\\b.{0,200}\\b(ddos|denial of service|deface\\w*)\\b")
    ],
    patterns: ['outage-extortion']
  },
  {
    id: 'code-on-keypad', weight: 8,
    label: 'An automated call asks you to type in a code that has just arrived on your phone. A bank\'s system sends codes; it never calls to collect them.',
    test: [
      A("\\b(automated|recorded|robot|robotic|ivr|computer)\\b.{0,30}\\b(call|voice)\\b.{0,100}\\b(enter|press|type|key in|punch in)\\b.{0,30}\\b(otp|code|pin)\\b"),
      A("\\b(enter|press|type|key in|punch in)\\b.{0,25}\\b(the |your )?(otp|code)\\b.{0,40}\\b(on (the|your) (keypad|dial ?pad|phone keypad)|during the call)\\b")
    ],
    patterns: ['otp-bot']
  },
  {
    id: 'extension-install', weight: 5,
    label: 'You are asked to add a browser extension or add-on in order to fix, unlock, verify or earn something.',
    test: [
      A("\\b(install|add|download)\\b.{0,30}\\b(chrome |browser |edge |firefox )?(extension|add-?on|plugin)\\b.{0,100}\\b(to (fix|unlock|verify|earn|claim|watch|continue|withdraw)|required|must|airdrop|wallet)\\b")
    ],
    patterns: ['extension-theft']
  },
  // ---- Upgrade of 26 December 2026: rules for the new attack patterns ----
  {
    id: 'compliance-file', weight: 9,
    label: 'A compressed file posing as an account statement or a regulator\'s notice was sent, or you are asked to pass it to the finance team. I4C has warned that such files hijack chat accounts.',
    test: [
      A("\\b(statement of account|account statement|statement|rbi|mca|sebi|gst|compliance|audit|regulatory|invoice)\\b.{0,60}(\\.(zip|rar|7z|exe|iso|dll|vbs|lnk|img)\\b|\\bzip (file|folder)\\b)"),
      A("(\\.(zip|rar|7z|exe|iso|dll|vbs|lnk|img)\\b|\\bzip (file|folder)\\b).{0,80}\\b(statement of account|account statement|rbi|mca|sebi|gst|compliance|audit|regulatory|finance (manager|team|head|department)|accounts (team|department))\\b")
    ],
    patterns: ['boss-scam']
  },
  {
    id: 'pairing-code', weight: 9,
    label: 'You are asked for a pairing or device-linking code, or to enter your number on a page to "see a photo". That links a stranger\'s device to your chat account.',
    test: [
      A("\\b(pairing|linking|link device|device link(ing)?)\\b.{0,12}\\bcode\\b"),
      A("\\b(check|see|look at|is this you in|dekho)\\b.{0,20}\\b(this|your|the|yeh|ye)?\\b.{0,8}\\b(photo|picture|pic|video)\\b.{0,120}\\b(enter|type|put|daal\\w*)\\b.{0,30}\\b(phone|mobile|whatsapp)?\\b.{0,10}\\b(number|code)\\b")
    ],
    patterns: ['ghost-pairing']
  },
  {
    id: 'device-code', weight: 8,
    label: 'You are given a code to type on a sign-in page. On the real page, that code signs in the sender\'s device, not yours.',
    test: [
      A("\\b(microsoft\\.com\\/devicelogin|aka\\.ms\\/devicelogin|google\\.com\\/device|device ?login)\\b"),
      A("\\b(enter|type|use|put)\\b.{0,20}\\b(this|the|following|below)\\b.{0,15}\\bcode\\b.{0,80}\\b(microsoft|office|teams|google|sign[- ]?in page|log ?in page|join the meeting|open the document|shared (file|document))\\b")
    ],
    patterns: ['device-code']
  },
  {
    id: 'app-consent', weight: 6,
    label: 'An unknown app asks for permission to read your mail or files. Granting it gives access without your password.',
    test: [A("\\b(app|application|add-?in|viewer)\\b.{0,60}\\b(permission|permissions|consent|access|allow|accept)\\b.{0,60}\\b(read (your |my )?(mail|email|files)|(mail|email|mailbox|onedrive|google drive|files and mail))\\b")],
    patterns: ['device-code']
  },
  {
    id: 'it-support-call', weight: 7,
    label: 'Someone claiming to be IT support wants a login, a sign-in approval, a reset or a remote tool. End the call and ring your real help desk.',
    test: [
      A("\\b(someone|somebody|caller|person|man|woman|call|called|calling|messaged)\\b.{0,60}\\b(it (support|desk|team|department|helpdesk|help desk)|company help ?desk)\\b.{0,120}\\b(mfa|authenticator|passkey|approve|sso|login page|log ?in page|reset (my|your|the) (password|mfa)|quick assist|remote|verify (my|your) (login|account))\\b")
    ],
    patterns: ['helpdesk-breach']
  },
  {
    id: 'inbox-flood', weight: 6,
    label: 'A sudden flood of junk mail or codes can hide a real alert. Check your bank, cards and shopping accounts now.',
    test: [
      A("\\b(hundreds|thousands|flood(ed)?|bombard\\w*|non-?stop)\\b.{0,30}\\b(e-?mails|sign-?ups?|subscriptions?|newsletters?|otps|messages)\\b"),
      A("\\b\\d{2,4}\\+? ((junk|spam|unknown|random|sign-?up) (e-?mails|messages)|otps)\\b"),
      A("\\b(inbox|mailbox)\\b.{0,30}\\b(flood\\w*|bombard\\w*|full of (junk|spam))\\b")
    ],
    patterns: ['inbox-flood']
  },
  {
    id: 'account-on-hold', weight: 4,
    label: 'A bank account was frozen or put on hold after a complaint. The bank must tell you the complaint number and the disputed amount. Release never needs an agent.',
    test: [
      A("\\b(account|a\\/c|khata)\\b.{0,50}\\b(frozen|freezed?|debit ?freeze|lien|on hold|hold laga|freeze ho)\\b"),
      A("\\b(lien|debit freeze|hold)\\b.{0,30}\\b(on|marked|laga)\\b.{0,20}\\b(my|mera|mere)\\b.{0,15}\\b(account|a\\/c|khata|khate)\\b")
    ],
    patterns: ['frozen-account']
  },
  {
    id: 'unfreeze-agent', weight: 8,
    label: 'Someone offers to release a frozen account for a fee or a share. The official route through the bank and the portal is free.',
    test: [
      A("\\b(unfreeze|un-?freeze|defreeze|release|lien (removal|remove)|remove (the )?lien)\\b.{0,60}\\b(account|a\\/c|khata|amount)\\b.{0,100}\\b(fee|fees|charge|charges|commission|percent|\\d{1,2} ?%|advance|guarantee\\w*|agent|contact in)\\b"),
      A("\\b(fee|charge|commission|\\d{1,2} ?%|agent|contact in)\\b.{0,80}\\b(unfreeze|defreeze|release|remove (the )?lien)\\b.{0,40}\\b(account|a\\/c|khata|amount)\\b")
    ],
    patterns: ['frozen-account']
  },
  {
    id: 'loan-to-return', weight: 9,
    label: 'A loan amount was credited and you are told to send it back to another account. The loan stays in your name. Speak to the lender first.',
    test: [
      A("\\bloan\\b.{0,80}\\b(credited|came|aaya|deposited|received)\\b.{0,100}\\b(by mistake|galti se|wrongly|return|send (it )?back|wapas|transfer it)\\b"),
      A("\\b(took|taken|liya)\\b.{0,20}\\bloan\\b.{0,20}\\b(in my name|mere naam)\\b.{0,120}\\b(return|send|wapas|transfer\\w*)\\b")
    ],
    patterns: ['loan-return']
  },
  {
    id: 'mule-offer', weight: 9,
    label: 'You are offered money for the use of your bank account, or a commission for passing payments on. This makes you part of the crime, and your account can be frozen.',
    test: [
      A("\\b(rent|rental|sell|lend|kiraye?|bech\\w*)\\b.{0,30}\\b(your |the |apna |bank |current |savings |corporate )+(account|a\\/c|khata)\\b"),
      A("\\b(current|savings|corporate|bank) accounts?\\b.{0,30}\\b(needed|required|chahiye|on rent|kiraye?)\\b"),
      A("\\b(receive|process|collect)\\b.{0,20}\\b(payments?|funds|money)\\b.{0,60}\\b(your|own) (bank )?(account|a\\/c)\\b.{0,80}\\b(commission|keep|\\d{1,2} ?%|percent)\\b")
    ],
    patterns: ['mule-job']
  },
  {
    id: 'attack-threat', weight: 9,
    label: 'A threat of a bomb or an attack. Call 112 first. Do not reply or forward it; keep the original message for the police.',
    test: [A("\\b(bomb|bombs|explosives?|ied)\\b.{0,60}\\b(planted|placed|kept|will (explode|go off|blast)|set to|inside|hidden|evacuate)\\b")],
    patterns: ['hoax-threat']
  },
  {
    id: 'paid-complaint', weight: 10, negatable: true,
    label: 'A "cyber complaint" desk asks for a fee or a code. Reporting on 1930 and cybercrime.gov.in is free and never needs a code.',
    test: [
      A("\\b(cyber ?crime|cyber cell|cyber police|cyber complaint|ncrp|1930|complaint)\\b.{0,80}\\b((registration|processing|filing|complaint) (fee|fees|charge|charges)|pay (a |the )?(fee|charge)|share (the |your )?otp|otp (share|batao|bhejo))\\b")
    ],
    patterns: ['fake-report']
  },
  {
    id: 'do-not-report', weight: 7,
    label: 'You are asked to wait and not to report. The first hours matter most: call 1930 now.',
    test: [
      A("\\b(refund|money|amount|paisa|paise|withdrawal)\\b.{0,80}\\b(24|48|72) ?(hours|hrs|ghante)\\b.{0,100}\\b(do not|don'?t|mat|na|without)\\b.{0,15}\\b(report\\w*|complain\\w*|call the bank|inform the bank|police)\\b"),
      A("\\b(do not|don'?t|mat)\\b.{0,12}\\b(report|complain|go to the police|call 1930)\\b.{0,80}\\b(refund|money|amount|cancel\\w*|blocked?)\\b")
    ],
    patterns: ['fake-report']
  },
  {
    id: 'victim-fund', weight: 8,
    label: 'A "compensation" or "refund" fund for fraud victims asks for a fee or bank access. Real refunds come through your bank, a court or the official portal.',
    test: [
      A("\\b(compensation|refund|relief|recovery)\\b.{0,25}\\b(fund|scheme|department|programme|program)\\b.{0,80}\\b(scam|fraud|cyber)\\b.{0,20}\\bvictims?\\b"),
      A("\\b(scam|fraud|cyber)\\b.{0,20}\\bvictims?\\b.{0,60}\\b(compensation|refund|relief)\\b.{0,60}\\b(fee|claim|apply|link|otp|details)\\b")
    ],
    patterns: ['recovery-scam']
  },
  {
    id: 'esim-code', weight: 8,
    label: 'You are asked to share an eSIM code or reply to an eSIM message. That moves your number to another phone.',
    test: [A("\\be-?sim\\b.{0,80}\\b(code|qr|activation|approve|reply|forward|confirm)\\b"), A("\\b(code|qr|reply|forward)\\b.{0,50}\\be-?sim\\b")],
    patterns: ['esim-takeover']
  },
  {
    id: 'life-certificate', weight: 7,
    label: 'A pension or "life certificate" call asks for a code, a link or remote access. The certificate is given only through the bank, a service centre or the official app.',
    test: [
      A("\\b(life certificate|jeevan praman|jeevan pramaan|jeevan pramaan patra)\\b.{0,120}\\b(otp|code|link|call|stopp?ed|band|expir\\w*|update|anydesk|app|aadhaar|details)\\b"),
      A("\\bpension\\b.{0,60}\\b(will be |ho jayegi )?(stopp?ed|blocked|band)\\b.{0,100}\\b(otp|link|call|update|app|verify)\\b")
    ],
    patterns: ['life-certificate']
  },
  {
    id: 'stranger-to-investing', weight: 9,
    label: 'A stranger who wrote "by mistake" has moved the talk to investing or crypto.',
    test: [
      A("\\b(wrong number|messaged me by mistake|mistaken message|unknown (girl|woman|man|person|lady))\\b.{0,220}\\b(invest\\w*|trading|crypto|usdt|profit|gold trading|forex)\\b")
    ],
    patterns: ['wrong-number']
  },
  {
    id: 'booking-recheck', weight: 7,
    label: 'A hotel or booking message asks you to confirm your card or pay again through a link. Check inside the booking app or call the hotel on its listed number.',
    test: [
      A("\\b(hotel|booking|reservation|stay|check-?in)\\b.{0,120}\\b(re-?confirm|verify|confirm|update|validate)\\b.{0,40}\\b(card|payment)\\b.{0,120}\\b(link|cancel\\w*|within|hours|hrs)\\b")
    ],
    patterns: ['booking-hijack']
  },
  {
    id: 'toll-pass-offer', weight: 6,
    label: 'A toll pass, number plate or vehicle service is sold through a link or a search result. Use only the official app or portal.',
    test: [
      A("\\b(fastag annual pass|annual (toll )?pass|toll pass|number plate|hsrp)\\b.{0,100}\\b(link|website|site|paid|pay|buy|offer|google|search\\w*)\\b"),
      A("\\b(link|website|site|google|search\\w*)\\b.{0,80}\\b(fastag annual pass|annual toll pass|toll pass|hsrp)\\b")
    ],
    patterns: ['vehicle-pass']
  },
  {
    id: 'parcel-not-ordered', weight: 6,
    label: 'A parcel you did not order needs cash or a code. Refuse it. Cancelling a parcel never needs a code.',
    test: [
      A("\\b(parcel|package|cod|cash on delivery|delivery (boy|agent|man))\\b.{0,100}\\b(never|did(n'?t| not)|have not|haven'?t|nahi|nahin)\\b.{0,20}\\b(order\\w*|book\\w*|mangaya|mangwaya|manga)\\b"),
      A("\\b(never|did(n'?t| not)|nahi|nahin)\\b.{0,15}\\b(order\\w*|mangaya|mangwaya)\\b.{0,100}\\b(cash on delivery|cod|delivery (boy|agent|man)|parcel)\\b")
    ],
    patterns: ['cod-parcel']
  },
  {
    id: 'venue-bill', weight: 9,
    label: 'A match from a dating app led to a venue with a huge bill. If you are kept from leaving, call 112.',
    test: [A("\\b(tinder|bumble|hinge|dating app|online (match|date)|matched with|met (her|him) on)\\b.{0,200}\\b(cafe|bar|club|restaurant|pub|lounge|hookah)\\b.{0,160}\\b(bill|\\d{2},?\\d{3}|not let me|bouncers?)\\b")],
    patterns: ['venue-trap']
  },
  {
    id: 'secret-tracking', weight: 7,
    label: 'There are signs that a phone, tag or app is being used to follow someone in secret. Get help before removing it if you may be in danger.',
    test: [
      A("\\b(spy|stalker|tracking|tracker|airtag|gps|hidden)\\b ?(app|device|tag|software|tracker)?.{0,60}\\b(in|on|inside|under)\\b.{0,12}\\b(my|her|his) (phone|car|bag|scooter|bike|purse)\\b"),
      A("\\b(husband|wife|ex|boyfriend|girlfriend|partner)\\b.{0,80}\\b(knows|tracks?|tracking|follows?)\\b.{0,20}\\b(my (live )?(location|messages|chats|movements?)|where i (am|go|went)|every (place|move)|everywhere i)\\b")
    ],
    patterns: ['secret-tracking']
  },
  {
    id: 'ai-made-image', weight: 9,
    label: 'A false intimate image was made from an ordinary photo. It is a crime against you. Do not pay; save the links and ask the platform to remove it.',
    test: [
      A("\\b(ai|ai[- ]generated|deep ?fake|fake|app)\\b.{0,30}\\b(nude|nudes|naked|undress\\w*|obscene|intimate)\\b.{0,20}\\b(photo|photos|image|images|picture|pictures|pic|pics|video|videos)?\\b"),
      A("\\b(turned|made|changed|converted|edited)\\b.{0,25}\\b(my|her|his)( \\w+){0,2} (photo|photos|picture|pic|pics|dp|image)\\b.{0,40}\\b(nude|naked|obscene|intimate|undress\\w*)\\b")
    ],
    patterns: ['ai-image-blackmail', 'image-abuse']
  },
  {
    id: 'group-coercion', weight: 9,
    label: 'An online group is using threats to make a young person do things or stay. Do not blame them. Save the messages and call Childline 1098 or 112.',
    test: [A("\\b(discord|telegram|instagram|snapchat|game|gaming|online|chat) (group|server|friends?|people)\\b.{0,140}\\b(blackmail\\w*|threat\\w*|forc(e|es|ing|ed)|won'?t let|not letting)\\b.{0,100}\\b(leave|photos?|tasks?|dares?|videos?|tell anyone)\\b")],
    patterns: ['coercive-group']
  },
  {
    id: 'address-lookalike', weight: 7,
    label: 'Crypto went to a look-alike address copied from the history. Always compare the whole address, not only its ends.',
    test: [
      A("\\b(usdt|crypto|bitcoin|btc|eth|tokens?|coins?|trc20)\\b.{0,120}\\b(similar|look-?alike|almost (the )?same|first and last|wrong)\\b.{0,30}\\b(address|wallet|characters?|digits)\\b"),
      A("\\b(copied|copy)\\b.{0,40}\\baddress\\b.{0,60}\\b(history|transaction|recent)\\b.{0,100}\\b(wrong|different|similar|scammer|lost|gone)\\b")
    ],
    patterns: ['address-swap']
  },
  {
    id: 'forced-crypto', weight: 9,
    label: 'Someone was threatened or held to make a crypto transfer. Your safety comes first: call 112.',
    test: [A("\\b(forced|gunpoint|knife|kidnapp?ed|held (me|him|her|us)|beat|assaulted)\\b.{0,140}\\b(transfer\\w*|send|unlock)\\b.{0,60}\\b(crypto|bitcoin|btc|usdt|wallet|coins?)\\b")],
    patterns: ['wrench']
  },
  {
    id: 'agent-acted', weight: 7,
    label: 'An AI assistant or agent did something nobody asked for. Stop it, revoke its access and check what it sent or paid.',
    test: [
      A("\\b(ai (agent|assistant|bot|chatbot)|our (agent|chatbot)|shopping agent)\\b.{0,100}\\b(sent|paid|bought|ordered|shared|leaked|transferred|deleted|refunded|emailed)\\b.{0,120}\\b(without|on its own|by itself|nobody asked|not asked|unknown|hidden|never (asked|approved))\\b"),
      A("\\b(hidden (text|instructions?|prompt)|prompt injection)\\b.{0,120}\\b(ai|agent|assistant|chatbot|copilot)\\b")
    ],
    patterns: ['agent-hijack']
  },
  {
    id: 'ai-gave-number', weight: 6,
    label: 'The helpline number came from an AI answer or a search summary. Such answers can repeat a planted number. Take it from the official app or card.',
    test: [A("\\b(chatgpt|gemini|copilot|perplexity|meta ai|ai (assistant|answer|overview|summary|chatbot|search))\\b.{0,80}\\b(customer care|helpline|support|toll ?free|contact)\\b.{0,15}\\b(number|no)\\b")],
    patterns: ['ai-helpline']
  },
  {
    id: 'fake-order', weight: 7,
    label: 'A tender or purchase order asks for a fee, a deposit or goods in advance. Check it on the official procurement site and call the listed office.',
    test: [
      A("\\b(tender|purchase order|work order|supply order|gem portal|vendor registration)\\b.{0,140}\\b(registration (fee|charges?)|security deposit|emd|processing fee|pay|advance)\\b.{0,60}")
    ],
    patterns: ['fake-tender']
  },
  {
    id: 'payout-attack', weight: 9,
    label: 'Payouts left a payment system without a matching order. Stop the payout channel, call the bank and 1930, and report to CERT-In within six hours.',
    test: [
      A("\\b(payout|disbursement|disbursal|payment|imps|neft)\\b.{0,20}\\b(api|gateway|interface|system|batch)\\b.{0,160}\\b(unauthori[sz]ed|unknown (beneficiar\\w+|accounts?)|mule|never approved|attack\\w*|hacked|without (any )?(loan|invoice|approval))\\b"),
      A("\\b(unauthori[sz]ed|unknown)\\b.{0,40}\\b(payouts?|disbursements?|disbursals?)\\b")
    ],
    patterns: ['payout-api']
  },
  {
    id: 'vendor-record-changed', weight: 8,
    label: 'A vendor\'s bank details or an approval step were changed inside the company\'s own system. Hold payments and check the change with a second person.',
    test: [
      A("\\b(vendor|supplier|beneficiary|approver|payee)\\b.{0,60}\\b(changed|edited|altered|modified|replaced)\\b.{0,60}\\b(erp|tally|sap|system|portal|master|records?|software)\\b"),
      A("\\b(changed|edited|altered|modified|replaced)\\b.{0,40}\\b(vendor|supplier|beneficiary|approver|payee)\\b.{0,60}\\b(erp|tally|sap|system|portal|master|records?|software)\\b"),
      A("\\b(erp|tally|sap|vendor (master|portal))\\b.{0,80}\\b(changed|edited|altered|modified|replaced)\\b.{0,60}\\b(bank|account|approver|approval)\\b")
    ],
    patterns: ['payment-record']
  },
  {
    id: 'bill-at-discount', weight: 7,
    label: 'A stranger offers to pay your bill in return for less cash. The money used is often stolen, and your account may be questioned.',
    test: [A("\\b(we|i|agent)('ll| will| can)? (pay|clear)\\b.{0,25}\\b(your|any)\\b.{0,30}\\b(bill|bills|dues|emi|credit card)\\b.{0,120}\\b(\\d{1,2} ?%|less|half|discount|cash)\\b")],
    patterns: ['bill-discount']
  },
  {
    id: 'false-report-freeze', weight: 7,
    label: 'A trader\'s account was blocked by a complaint, and money is asked for to withdraw it. Keep the invoice, delivery proof and chat, and tell the police.',
    test: [
      A("\\b(customer|buyer|competitor|rival)\\b.{0,120}\\b(false|fake|cyber|1930)\\b.{0,20}\\b(complaint|case|report)\\b.{0,140}\\b(froze\\w*|freez\\w*|lien|on hold|blocked|asking (for )?money|wants money|withdraw (it|the complaint))\\b")
    ],
    patterns: ['false-freeze']
  },
  {
    id: 'disable-protection', weight: 9,
    unlessNear: /\b(never|do not|don'?t|kabhi|mat)\b/u,
    label: 'You are told to switch off your phone\'s protection or allow unknown apps. That request by itself is proof of a scam.',
    test: [
      A("\\b(turn off|disable|switch off|pause|band kar\\w*|off kar\\w*)\\b.{0,30}\\b(play protect|antivirus|anti-?virus|security (check|app|scan)|protection)\\b"),
      A("\\bplay protect\\b.{0,20}\\b(turn off|disable|switch off|band|off)\\b"),
      A("\\b(allow|enable|turn on)\\b.{0,20}\\b(unknown (apps|sources)|restricted settings)\\b")
    ],
    patterns: ['govt-apk']
  },
  {
    id: 'service-app-file', weight: 8,
    label: 'An app file uses the name of a government, bill or bank service. Official apps come only from the app store.',
    test: [
      A("\\b(challan|e-?challan|rto|parivahan|pm[- ]?kisan|yojana|bijli|electricity|gas|bill|aadhaar|aadhar|pan|ration|kyc|pension|customer support)\\b[^.]{0,40}\\.apk\\b")
    ],
    patterns: ['govt-apk']
  },
  {
    id: 'app-changed', weight: 6,
    label: 'An app listed as a simple tool turned into a loan, video-chat or money-game service after install. Remove it and check its permissions.',
    test: [A("\\b(calculator|utility|converter|scanner|notes?|calendar|torch) app\\b.{0,120}\\b(loan|money|video chat|betting|casino|game)\\b")],
    patterns: ['dual-app']
  },
  {
    id: 'unknown-debit', weight: 3,
    label: 'Money left your account without your action.',
    test: [A("\\b(debited|deducted|kat gaye|kat gaya|withdrawn|transaction)\\b.{0,50}\\b(without|unauthori[sz]ed|did(n'?t| not)|nahi kiya|not done by me|unknown)\\b")],
    patterns: []
  }
];

// Web addresses: shorteners, odd endings and brand look-alikes.
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rb.gy', 'is.gd', 'shorturl.at', 't.ly', 'tiny.cc', 'ow.ly', 'rebrand.ly', 'goo.su', 'shorturl.asia', 'bitly.cx', 'surl.li', 'urlz.fr', 'qrco.de']);
const ODD_ENDINGS = new Set(['xyz', 'top', 'icu', 'click', 'live', 'shop', 'online', 'site', 'buzz', 'cfd', 'sbs', 'vip', 'cc', 'work', 'rest', 'monster', 'lol', 'cyou', 'store', 'fun', 'life', 'info', 'pw', 'tk', 'ml', 'ga', 'cf', 'gq']);
const BRANDS = ['sbi', 'yono', 'hdfc', 'icici', 'axis', 'kotak', 'pnb', 'canara', 'bob', 'paytm', 'phonepe', 'gpay', 'googlepay', 'bhim', 'npci', 'amazon', 'flipkart', 'irctc', 'uidai', 'aadhaar', 'aadhar', 'incometax', 'epfo', 'fastag', 'indiapost', 'jio', 'airtel', 'bsnl', 'vodafone', 'lic', 'parivahan', 'echallan', 'pmkisan'];
const OFFICIAL = ['gov.in', 'nic.in', 'sbi.co.in', 'onlinesbi.sbi', 'sbi', 'hdfcbank.com', 'icicibank.com', 'axisbank.com', 'kotak.com', 'pnbindia.in', 'canarabank.com', 'bankofbaroda.in', 'paytm.com', 'phonepe.com', 'google.com', 'npci.org.in', 'bhimupi.org.in', 'amazon.in', 'amazon.com', 'flipkart.com', 'irctc.co.in', 'jio.com', 'airtel.in', 'bsnl.co.in', 'myvi.in', 'licindia.in', 'indiapost.gov.in', 'rbi.org.in', 'sebi.gov.in'];

export function findLinks(text) {
  const out = [];
  const re = /\b((?:https?:\/\/|www\.)[^\s<>"')\]]+|[a-z0-9][a-z0-9-]{0,62}(?:\.[a-z0-9-]{1,63}){1,4}\/[^\s<>"')\]]*|(?:[a-z0-9-]{1,63}\.)+(?:ly|gy|gd|cc|co|in|com|net|org|xyz|top|icu|click|live|shop|online|site|app|info|vip|cfd|sbs)\b)/giu;
  for (const m of String(text).matchAll(re)) {
    const raw = m[1].replace(/[.,;:!?]+$/, '');
    let host;
    try { host = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`).hostname.toLowerCase(); } catch { continue; }
    if (!host.includes('.') || /^\d+(\.\d+)?$/.test(host)) continue;
    out.push({ raw: raw.slice(0, 120), host });
    if (out.length >= 10) break;
  }
  return out;
}

export const isShortener = (host) => SHORTENERS.has(String(host).replace(/^www\./, ''));
export const isOfficialHost = (host) => official(String(host).toLowerCase());
const official = (host) => OFFICIAL.some(d => host === d || host.endsWith(`.${d}`));

// Returns {weight, label, evidence} for the most worrying link in the text, or null.
export function judgeLinks(text) {
  let worst = null;
  const consider = (weight, label, evidence) => { if (!worst || weight > worst.weight) worst = { weight, label, evidence }; };
  for (const { raw, host } of findLinks(text)) {
    if (official(host)) continue;
    const base = host.replace(/^www\./, '');
    const parts = base.split('.');
    const ending = parts[parts.length - 1];
    const words = base.split(/[.-]/);
    const brand = base.endsWith('amazonaws.com') ? null
      : BRANDS.find(b => words.includes(b) || (b.length >= 4 && words.some(w => w.length > b.length && w.startsWith(b))));
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) consider(6, 'The link points to a bare number address instead of a named website.', raw);
    else if (base.startsWith('xn--') || base.includes('.xn--')) consider(6, 'The link uses look-alike letters in its address.', raw);
    else if (brand) consider(7, `The link uses the name '${brand}' but is not on that organisation's official website.`, raw);
    else if (SHORTENERS.has(base)) consider(4, 'The link is shortened, so you cannot see where it leads.', raw);
    else if (ODD_ENDINGS.has(ending)) consider(4, 'The link is on an unusual web address ending that genuine banks and offices rarely use.', raw);
  }
  return worst;
}

// True when the matched words are a warning NOT to do the thing ("never share your OTP"), which genuine banks write.
// The negated verb must be the verb inside the match, so "do not tell anyone, share the OTP" still counts as a request.
const NEG_BEFORE = /\b(do not|don'?t|never|not|kabhi|mat|na|nahi|nahin|should not|must not)\s+(ever\s+|bhi\s+|please\s+)?(share|tell|send|give|provide|forward|disclose|reveal|ask\w*|bata\w*|bhej\w*|de do|dijiye)\b/gu;
const NEG_AFTER = /\b(share|tell|send|give|bata\w*|bhej\w*)\s+(with anyone\s+|kisi ko\s+)?(na|mat|nahi|nahin)\b/gu;

export function isNegated(text, start, end) {
  const from = Math.max(0, start - 18);
  const win = text.slice(from, end + 20);
  for (const m of win.matchAll(NEG_BEFORE)) {
    const verbEnd = from + m.index + m[0].length;
    if (verbEnd > start && verbEnd <= end + 1) return true;
  }
  for (const m of win.matchAll(NEG_AFTER)) {
    const verbStart = from + m.index;
    if (verbStart >= start - 1 && verbStart < end) return true;
  }
  return false;
}
