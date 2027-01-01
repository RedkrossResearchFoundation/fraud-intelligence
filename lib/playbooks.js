// Working checklists for the case desk, one per kind of case.
// These are written by hand, not by a model, so a caseworker always gets the same steps for the same kind of case.
// They say what a help desk can do: preserve evidence, report through the official channels, and ask the bank,
// telecom company or platform for the right action. Tracing accounts and people is for the police and the banks.
// Law sections are the ones commonly applied to such facts. The police and the court decide which apply: this is not legal advice.

export const CASE_TYPES = {
  'payment-fraud': 'Payment or banking fraud',
  'impersonation-threat': 'Fake officer, digital arrest or threat call',
  'investment-job': 'Investment, trading or job scam',
  'account-takeover': 'Hacked account or device',
  'identity-misuse': 'SIM, Aadhaar or identity misuse',
  'loan-app': 'Loan-app harassment',
  'image-abuse': 'Sextortion or intimate-image abuse',
  stalking: 'Online stalking, harassment or doxxing',
  'business-incident': 'Incident at an organisation',
  crypto: 'Crypto wallet or exchange loss',
  'frozen-account': 'Bank account frozen or on hold',
  other: 'Other or not yet clear'
};

const CHANNEL = {
  helpline: { label: 'Cybercrime helpline 1930', how: 'Phone. For money lost to online fraud. Speed matters: banks are asked to hold the money while it is still in the first accounts.' },
  portal: { label: 'National Cybercrime Reporting Portal', url: 'https://cybercrime.gov.in', how: 'Online complaint with evidence attached. It has a separate section for crimes against women and children.' },
  police: { label: 'Police station or cyber cell', how: 'A written complaint with the acknowledgement number from 1930 or the portal. A complaint can be given at any police station and is then sent to the right one.' },
  bank: { label: 'The bank or payment app', how: 'Through the official app, a branch, or the number printed on the card or passbook. Never a number found in a search result or a message.' },
  ombudsman: { label: 'RBI Ombudsman', url: 'https://cms.rbi.org.in', how: 'If the bank rejects the complaint or does not answer within 30 days.' },
  saathi: { label: 'Sanchar Saathi', url: 'https://sancharsaathi.gov.in', how: 'Report the fraud call or message, check the mobile connections issued in your name, and block a lost phone.' },
  certin: { label: 'CERT-In', url: 'https://www.cert-in.org.in', how: 'For organisations. Listed incidents are to be reported within six hours of being noticed.' },
  sebi: { label: 'SEBI', url: 'https://www.sebi.gov.in', how: 'Check whether the adviser or broker is registered, and complain on SEBI SCORES.' },
  sachet: { label: 'RBI Sachet', url: 'https://sachet.rbi.org.in', how: 'Complaints about lenders and deposit-takers that are not authorised.' },
  platform: { label: 'The platform itself', how: 'Use the in-app report for the account, post or message, and keep the report number.' },
  stopncii: { label: 'StopNCII.org (adults) and Take It Down (under 18)', url: 'https://stopncii.org', how: 'Makes a fingerprint of the image on the person\'s own device so that taking-part platforms can block it. The image itself is not uploaded. Take It Down is at takeitdown.ncmec.org.' },
  support: { label: 'Support lines', how: 'Emergency 112. Women\'s helpline 181. Childline 1098. Tele-MANAS 14416 for someone in distress.' }
};

const LAW = {
  cheat: { section: 'BNS 318', about: 'Cheating' },
  personation: { section: 'BNS 319', about: 'Cheating by pretending to be someone else' },
  extortion: { section: 'BNS 308', about: 'Extortion' },
  intimidation: { section: 'BNS 351', about: 'Criminal intimidation' },
  forgery: { section: 'BNS 336', about: 'Forgery' },
  organised: { section: 'BNS 111', about: 'Organised crime, which includes cyber-crimes and economic offences by a syndicate' },
  voyeurism: { section: 'BNS 77', about: 'Voyeurism: watching or picturing a woman in a private act, or sharing such a picture' },
  stalking: { section: 'BNS 78', about: 'Stalking of a woman, including monitoring her use of the internet or email' },
  modesty: { section: 'BNS 79', about: 'Words or acts meant to insult a woman\'s modesty' },
  defamation: { section: 'BNS 356', about: 'Defamation' },
  access: { section: 'IT Act 43 and 66', about: 'Unauthorised access to, or damage of, a computer or its data' },
  idtheft: { section: 'IT Act 66C', about: 'Identity theft: misuse of a password, signature or other identifier' },
  itpersonation: { section: 'IT Act 66D', about: 'Cheating by personation using a computer or phone' },
  privacy: { section: 'IT Act 66E', about: 'Capturing or publishing private images without consent' },
  obscene: { section: 'IT Act 67 and 67A', about: 'Publishing obscene or sexually explicit material' },
  hold: { section: 'BNSS 106 and 107', about: 'Police power to seize property, and attachment and return of the proceeds of crime by a court' },
  falsereport: { section: 'BNS 217 and 248', about: 'False information to a public servant, and a false charge made to cause injury' },
  child: { section: 'IT Act 67B and the POCSO Act', about: 'Material that shows a child. Applies when the person is under 18' }
};

const EVIDENCE_COMMON = [
  'Screenshots of every message, profile and page, with the date, time and sender visible',
  'The numbers, payment IDs, account numbers and links exactly as they were received (do not retype from memory)',
  'Call log entries with date, time and length'
];
const EVIDENCE_MONEY = [
  'Bank SMS or email alerts and the statement lines, with the transaction reference (UTR or RRN) for each payment',
  'The payee name shown by the payment app at the time'
];
const AVOID_COMMON = [
  'Do not delete chats, call logs or apps before screenshots are taken',
  'Do not pay a "recovery agent", "cyber lawyer" or "refund officer" who promises to get the money back for a fee',
  'Do not call numbers found in search results or sent in the same messages'
];

const PLAYBOOKS = {
  'payment-fraud': {
    when: 'Money left the account after a call, link, QR code, app install or shared code.',
    first_hour: [
      'Call 1930 and report a financial cyber fraud. Give the amount, date, time and transaction reference for each payment. Write down the acknowledgement number.',
      'Tell the bank through its official app, branch or printed number: block the card, UPI or net-banking that was used and raise a dispute for each transaction.',
      'Complete the complaint on cybercrime.gov.in and attach the evidence.',
      'Change the UPI PIN, net-banking password and card PIN from a device that was not touched by the fraudster.',
      'If a remote-access or unknown app was installed, disconnect the phone from the internet, take screenshots, then remove the app.'
    ],
    evidence: [...EVIDENCE_COMMON, ...EVIDENCE_MONEY, 'The name and install link of any app the caller asked for'],
    ask: [
      'What is the exact date and time of each debit, and the transaction reference?',
      'Which bank, app and account was the money sent from?',
      'Did the person share an OTP, PIN or password, scan a QR code, or install an app?',
      'Was 1930 called? If so, when, and what is the acknowledgement number?',
      'Has the bank been told? When, and what is the complaint number?'
    ],
    report_to: ['helpline', 'portal', 'bank', 'police', 'ombudsman'],
    requests: [
      { to: 'Bank', what: 'Block the affected channel, register a dispute for each transaction, and give the complaint number in writing.' },
      { to: 'Bank', what: 'Apply the RBI rules on customer liability in unauthorised electronic transactions: the circular of 6 July 2017 for payments before 1 January 2027, and the directions of 24 June 2026 for payments from that date.' }
    ],
    law: ['cheat', 'personation', 'idtheft', 'itpersonation'],
    avoid: [...AVOID_COMMON, 'Do not share any further code "to reverse the transaction". Reversals never need a code from the customer'],
    notes: [
      'Payments before 1 January 2027 (RBI circular of 6 July 2017): where a third party caused the loss and the customer tells the bank within three working days, the customer\'s liability is zero. From four to seven working days it is limited. If the customer shared the credentials, the customer bears the loss up to the time of reporting, and the bank bears any loss after that.',
      'Payments on or after 1 January 2027 (RBI directions of 24 June 2026): zero liability for a third-party breach reported to the bank within five calendar days, and for a fault of the bank whether or not it was reported. The bank has to prove that the customer is liable. A person who was tricked into sharing credentials and lost up to Rs 50,000 can be paid 85 percent of the net loss, at most Rs 25,000, once, if both the bank and 1930 or the portal were told within five calendar days.',
      'The new directions do not say clearly that they cover a payment the customer made themselves because they were deceived. Ask the bank for its decision in writing.'
    ]
  },
  'impersonation-threat': {
    when: 'A caller posing as police, CBI, customs, a court or a bank officer threatens arrest or a case, often on a video call.',
    first_hour: [
      'End the call. There is no such thing as a "digital arrest": no agency arrests a person over a video call, and none asks for money to be moved for "verification".',
      'If money was sent, call 1930 at once with the amount, time and transaction reference, and tell the bank to dispute the transfers.',
      'If a deposit or investment was broken, or a loan taken, on the caller\'s orders, ask the bank to stop any further instruction.',
      'Tell a family member or a trusted person today. These scams rely on the victim staying alone.',
      'Complete the complaint on cybercrime.gov.in and attach the evidence.'
    ],
    evidence: [...EVIDENCE_COMMON, ...EVIDENCE_MONEY, 'Any "notice", "warrant" or identity card that was sent, as the original file', 'The video-call IDs and the names the callers used'],
    ask: [
      'Which agency did the callers claim to be from, and what names and badge numbers did they give?',
      'How long was the person kept on the call, and on which app?',
      'What were they told to do with their money, and to which accounts was it sent?',
      'Were they told to keep it secret or to stay in a room?',
      'Did they share Aadhaar, PAN, bank or card details during the call?'
    ],
    report_to: ['helpline', 'portal', 'bank', 'police', 'saathi'],
    requests: [
      { to: 'Bank', what: 'Dispute each transfer and stop any pending instruction made under threat.' },
      { to: 'Chat or video app', what: 'Report the caller accounts from inside the app.' }
    ],
    law: ['cheat', 'personation', 'extortion', 'intimidation', 'forgery', 'itpersonation', 'organised'],
    avoid: [...AVOID_COMMON, 'Do not answer further calls from the same people "to clear your name"'],
    notes: ['If identity documents were shared, also follow the identity-misuse steps.']
  },
  'investment-job': {
    when: 'Money was paid into a trading app, tips group, crypto plan, task job or a fee for a job or loan, and cannot be taken out.',
    first_hour: [
      'Stop paying. A demand for "tax", "unlock fee" or "one last task" before a withdrawal is part of the scam.',
      'Call 1930 with the amounts, dates and transaction references, and ask the bank to dispute the payments.',
      'Complete the complaint on cybercrime.gov.in and attach the evidence.',
      'Leave the group quietly only after taking screenshots of the group name, admins, numbers and messages.',
      'Warn anyone the person brought into the same scheme.'
    ],
    evidence: [...EVIDENCE_COMMON, ...EVIDENCE_MONEY, 'The app name, its download link and screenshots of the balance and withdrawal screens', 'Group names, admin numbers and invite links'],
    ask: [
      'How did the first contact happen: an advertisement, a group invite, or a message from a stranger?',
      'What is the name of the app or site, and where was it downloaded from?',
      'How many payments were made, to which accounts or payment IDs, and on what dates?',
      'Was any small amount paid back at the start?',
      'Did the person give identity documents or bank details to "open the account"?'
    ],
    report_to: ['helpline', 'portal', 'bank', 'sebi', 'police'],
    requests: [
      { to: 'Bank', what: 'Dispute each payment and give the complaint number in writing.' },
      { to: 'App store or platform', what: 'Report the app, group or advertisement.' }
    ],
    law: ['cheat', 'personation', 'itpersonation', 'organised'],
    avoid: [...AVOID_COMMON, 'Do not borrow or pay more to "release" the money already paid'],
    notes: ['Anyone offering investment advice or broking must be registered with SEBI. The registered-intermediary list is on SEBI\'s website.']
  },
  'account-takeover': {
    when: 'A chat, mail, social or game account, or the phone or computer itself, is under someone else\'s control.',
    first_hour: [
      'From a clean device, try the account\'s own recovery route. For a chat app, register the number again and enter the new code yourself.',
      'Warn contacts by another route that requests for codes or money from this account are not from its owner.',
      'Once back in: sign out all other sessions, remove unknown linked devices, and turn on the two-step PIN.',
      'Change the email password first, then the passwords of accounts that reset through that email.',
      'If any contact paid money, each of them should call 1930. File a complaint on cybercrime.gov.in for the takeover itself.'
    ],
    evidence: [...EVIDENCE_COMMON, 'The message or call that asked for the code or the login', 'Security emails or alerts about a new login, with their time and location', 'The list of linked devices or active sessions, before removing them'],
    ask: [
      'Which account or device is affected, and when was access lost?',
      'Did the person share a code, scan a QR code, dial a code, merge a call or enter a password on a link?',
      'Is the recovery email or phone number still theirs?',
      'What has been sent from the account since, and has anyone paid?',
      'Is the same password used anywhere else?'
    ],
    report_to: ['platform', 'portal', 'saathi', 'police'],
    requests: [
      { to: 'Platform', what: 'Recover the account for its owner and remove the unknown devices and sessions.' },
      { to: 'Telecom company', what: 'If calls were forwarded or the SIM stopped working: cancel forwarding and confirm the SIM is still the customer\'s.' }
    ],
    law: ['access', 'idtheft', 'itpersonation', 'personation'],
    avoid: ['Do not pay anyone who offers to "hack the account back"', 'Do not keep using a device that had an unknown app or a pasted command run on it until it has been checked', ...AVOID_COMMON.slice(0, 1)],
    notes: []
  },
  'identity-misuse': {
    when: 'A SIM, loan, account or payment was taken in the person\'s name, or their Aadhaar-enabled payment was used.',
    first_hour: [
      'If the phone lost network without reason, call the telecom company from another phone and ask whether a SIM change was made. Have it blocked.',
      'Tell the bank at once and ask it to block net-banking and cards until the SIM is restored. If money has gone, call 1930.',
      'Lock Aadhaar biometrics through the UIDAI app or website.',
      'On Sanchar Saathi, check the mobile connections issued in the person\'s name and report the ones that are not theirs.',
      'Get a credit report and look for loans or enquiries the person did not make. File a complaint on cybercrime.gov.in.'
    ],
    evidence: [...EVIDENCE_COMMON, ...EVIDENCE_MONEY, 'Messages about a SIM change, a new loan or an account opening', 'The credit-report pages that show the unknown loan or enquiry'],
    ask: [
      'What was done in the person\'s name, and how did they find out?',
      'Where have they recently given identity copies or fingerprints?',
      'Did the phone lose network, and for how long?',
      'Which lender, bank or telecom company is involved?'
    ],
    report_to: ['bank', 'helpline', 'saathi', 'portal', 'police'],
    requests: [
      { to: 'Telecom company', what: 'Block the wrongly issued SIM and give a written record of the SIM-change request.' },
      { to: 'Lender or bank', what: 'Mark the loan or account as disputed and fraudulent, and correct the credit record.' }
    ],
    law: ['idtheft', 'itpersonation', 'personation', 'forgery', 'cheat'],
    avoid: [...AVOID_COMMON.slice(1), 'Do not hand over more identity copies to someone offering to "fix" the record'],
    notes: []
  },
  'loan-app': {
    when: 'A lending app or its agents are threatening, shaming or sending altered photos to the person\'s contacts.',
    first_hour: [
      'Stop paying sums beyond what was really borrowed, and stop answering the callers.',
      'Take screenshots of the app, the loan screens, the threats and every number, then remove the app\'s permissions and uninstall it.',
      'Tell close contacts that they may receive false or altered messages, and that they should not reply.',
      'File a complaint on cybercrime.gov.in. If altered or intimate images are involved, follow the image-abuse steps as well.',
      'If the person feels unsafe or desperate, call Tele-MANAS on 14416 or the emergency number 112 now.'
    ],
    evidence: [...EVIDENCE_COMMON, ...EVIDENCE_MONEY, 'The app name, its download link and the lender name shown inside it', 'The amount received, the amount demanded and what has been repaid'],
    ask: [
      'Which app, and where was it downloaded from?',
      'How much was actually received, and how much has been repaid?',
      'What permissions did the app take (contacts, photos, messages)?',
      'What threats were made, and to whom have messages been sent?'
    ],
    report_to: ['portal', 'police', 'sachet', 'platform', 'support'],
    requests: [
      { to: 'App store', what: 'Report the app for harassment and misuse of contacts.' },
      { to: 'Chat app', what: 'Report the numbers that sent threats or altered images.' }
    ],
    law: ['extortion', 'intimidation', 'defamation', 'privacy', 'obscene', 'organised'],
    avoid: ['Do not take a new loan from another app to repay this one', ...AVOID_COMMON],
    notes: ['A lawful digital loan comes from a bank or a registered NBFC, sometimes through a partner app. The loan papers should name that lender.']
  },
  'image-abuse': {
    when: 'Someone threatens to share, or has shared, intimate or altered images of the person.',
    first_hour: [
      'Do not pay and do not keep talking. Payment brings more demands.',
      'Take screenshots of the threat, the profile, the number and the payment details that were sent. Then block and report the account.',
      'Report the image to the platform it is on, as intimate content shared without consent. Platforms in India must act on such a complaint within a short legal deadline.',
      'File a complaint on cybercrime.gov.in (or call 1930). The portal has a separate section for crimes against women and children.',
      'If the person is under 18, tell a trusted adult and call Childline 1098. If they are in distress, call Tele-MANAS on 14416 or 112.'
    ],
    evidence: ['The threat messages, profile link and number, with date and time visible', 'Links to every place the image appears (keep the links, not the images)', 'Payment details the blackmailer sent, and proof of anything already paid', 'The platform report numbers'],
    ask: [
      'Is the person under 18? (This changes the law and who must be told.)',
      'Has anything been posted or sent yet, or is it a threat so far?',
      'On which apps did the contact happen, and what are the profile links?',
      'Has any money been paid? To which account or payment ID?',
      'Is the person safe right now, and is there someone with them?'
    ],
    report_to: ['platform', 'portal', 'stopncii', 'police', 'support'],
    requests: [
      { to: 'Platform', what: 'Remove the content and block re-uploads. Quote rule 3(2)(b) of the IT Rules 2021, which set a 24-hour limit that a 2026 amendment shortened to 2 hours.' },
      { to: 'Police', what: 'Register the complaint and keep the complainant\'s identity confidential.' }
    ],
    law: ['extortion', 'privacy', 'obscene', 'voyeurism', 'intimidation', 'child'],
    avoid: ['Do not pay', 'Do not forward the images to anyone, even as "proof". Share links and screenshots of the threat instead', 'Do not blame the person. Shame is what the blackmailer relies on'],
    notes: ['Handle this case with the fewest people possible. Do not store the images in the case record.']
  },
  stalking: {
    when: 'Someone keeps contacting, following, impersonating or exposing the person online.',
    first_hour: [
      'If there is a threat of physical harm, or the person\'s address has been published, call 112.',
      'Take screenshots of each message, profile and post with its link, date and time. Keep a dated log.',
      'Report each account and post to the platform, then block. Tighten privacy settings and remove public address and phone details.',
      'Check the phone for shared-location settings, unknown apps and linked devices.',
      'File a complaint on cybercrime.gov.in or at the police station.'
    ],
    evidence: ['A dated log of each contact: when, where, from which account or number', 'Links to the fake profiles and posts', 'The platform report numbers', 'Anything that shows who the person may be'],
    ask: [
      'Does the person know or suspect who it is?',
      'How long has it gone on, and has it moved offline?',
      'What personal details have been published, and where?',
      'Are there fake profiles in the person\'s name?',
      'Does the person feel safe at home and at work or college?'
    ],
    report_to: ['platform', 'portal', 'police', 'support'],
    requests: [
      { to: 'Platform', what: 'Remove the fake profiles and the posts that publish personal details.' }
    ],
    law: ['stalking', 'intimidation', 'modesty', 'defamation', 'privacy', 'idtheft'],
    avoid: ['Do not reply or bargain. Each reply is a reward', 'Do not delete the messages after reporting. Keep the log', 'Do not confront the person alone'],
    notes: []
  },
  'business-incident': {
    when: 'An organisation faces ransomware, a data leak, a payment redirected by a fake email, a defaced site or a traffic flood.',
    first_hour: [
      'Isolate the affected machines from the network. Do not switch them off or wipe them: memory and logs are evidence.',
      'If a payment was misdirected, call the bank at once to recall it and call 1930.',
      'Reset the passwords and sessions of the accounts involved from a clean machine, starting with email and administrator accounts.',
      'Report to CERT-In. Listed incidents are to be reported within six hours of being noticed.',
      'File a police complaint, and warn the customers or staff whose data may be affected so that they can protect themselves.'
    ],
    evidence: ['The ransom note or threatening message, as the original file', 'Logs from mail, VPN, firewall and servers for the days before the incident', 'For a redirected payment: the full email with headers, the invoice and the bank advice', 'A list of affected systems and the time each problem was first seen'],
    ask: [
      'What was noticed first, when, and by whom?',
      'Which systems, accounts or data are affected?',
      'Are there working backups that were offline at the time?',
      'Has anyone replied to the attacker or paid?',
      'Who has been told so far: bank, insurer, CERT-In, police, customers?'
    ],
    report_to: ['certin', 'police', 'bank', 'portal'],
    requests: [
      { to: 'Bank', what: 'For a misdirected payment: recall the transfer and tell the receiving bank that the account is disputed.' },
      { to: 'Hosting or mail provider', what: 'Keep the logs for the period and remove the attacker\'s access.' }
    ],
    law: ['access', 'idtheft', 'extortion', 'cheat', 'organised'],
    avoid: ['Do not restore from backup onto a system that has not been cleaned', 'Do not negotiate or pay before taking advice. Payment does not guarantee the data comes back or stays private', 'Do not let staff discuss the incident in public channels'],
    notes: ['If personal data was taken, the organisation also has duties to the people affected under data-protection law.']
  },
  crypto: {
    when: 'Crypto was sent to a fraudster, drained from a wallet, or lost on an exchange.',
    first_hour: [
      'Move what is left to a new wallet made on a clean device. A wallet whose recovery phrase or approval was given away cannot be made safe again.',
      'Write down the transaction hashes and the addresses the funds went to.',
      'Tell the exchange that was used to buy or send: give the hashes and ask it to flag the receiving addresses.',
      'If rupees were paid to buy the crypto, call 1930 with those bank transaction references.',
      'File a complaint on cybercrime.gov.in and attach the hashes and screenshots.'
    ],
    evidence: ['Transaction hashes and the sending and receiving addresses', 'The site, app or message that asked for the wallet to be connected or the phrase to be typed', 'Exchange account statements and the bank transfers used to buy'],
    ask: [
      'Which wallet or exchange, and which network?',
      'Did the person type the recovery phrase anywhere, or approve a request in the wallet?',
      'What are the transaction hashes?',
      'How were rupees turned into crypto: an exchange, or a person-to-person seller?'
    ],
    report_to: ['portal', 'helpline', 'police', 'platform'],
    requests: [
      { to: 'Exchange', what: 'Flag the receiving addresses and keep the account records for the police.' }
    ],
    law: ['cheat', 'access', 'idtheft', 'itpersonation'],
    avoid: ['Do not type the recovery phrase into any "recovery" or "validation" site', ...AVOID_COMMON.slice(1, 2)],
    notes: ['Transfers on a blockchain cannot be reversed. Recovery depends on the funds reaching an exchange that will act on a police request.']
  },
  'frozen-account': {
    when: 'A bank account or part of its balance was blocked after a cyber complaint, often because money from a stranger turned out to be fraud proceeds.',
    first_hour: [
      'Ask the bank in writing for four things: the complaint acknowledgement number, the police unit that asked for the hold, the disputed amount, and the date.',
      'Ask whether the whole account is blocked or only the disputed amount. If the whole account is blocked, ask the bank to limit the hold to the disputed amount.',
      'Collect proof of why the money came: invoice, delivery proof, chat with the payer, and the account statement for that day.',
      'Send the proof to the bank\'s grievance officer and to the investigating officer named in the hold, and keep the acknowledgement.',
      'Do not pay anyone who offers to release the account. Do not move or return the disputed amount to a stranger.'
    ],
    evidence: ['The bank\'s message or letter about the hold', 'The account statement showing the disputed credit, with its transaction reference', 'Invoice, delivery proof or agreement for that payment', 'The full chat with the person who paid', 'Any offer from an "unfreeze agent", with the number and payment details'],
    ask: [
      'Which credit is in dispute: amount, date and transaction reference?',
      'Does the person know who paid, and what was it for?',
      'Is the whole account blocked, or only an amount?',
      'Did the person lend the account, card, SIM or login to anyone, or answer a job advert that used it?',
      'Has anyone asked for money to release the account or to withdraw the complaint?'
    ],
    report_to: ['bank', 'police', 'ombudsman', 'portal'],
    requests: [
      { to: 'Bank', what: 'Give the complaint number, police unit and disputed amount in writing, and limit the hold to that amount.' },
      { to: 'Investigating officer', what: 'Consider the proof of a genuine sale or payment and tell the bank to lift or reduce the hold.' }
    ],
    law: ['hold', 'falsereport', 'organised'],
    avoid: ['Do not pay an "unfreeze agent" or anyone who claims a contact in the police', 'Do not open a new account to carry on the same trade before taking advice', 'Do not delete the chat with the payer, even if it looks bad. It may show that the person was deceived'],
    notes: [
      'The Ministry of Home Affairs approved a procedure in January 2026 for holds placed through the national portal. As reported, refunds below Rs 50,000 can be made without a court order, and banks are to lift a hold on such amounts within 90 days if no court or restoration order exists. Read the current text before relying on it.',
      'In August 2026 the Allahabad High Court directed banks to follow that procedure and not to extend a hold beyond the disputed amount.',
      'If the person lent the account to someone else, they should take a lawyer\'s advice before giving a statement.'
    ]
  },
  other: {
    when: 'The kind of case is not yet clear.',
    first_hour: [
      'If money has left an account, call 1930 now and tell the bank.',
      'If there is any threat to safety, call 112.',
      'Take screenshots of everything before blocking or deleting anything.',
      'Write down what happened in order, with dates and times, while it is fresh.',
      'File a complaint on cybercrime.gov.in once the facts are clear.'
    ],
    evidence: [...EVIDENCE_COMMON],
    ask: [
      'What happened, in the order it happened?',
      'Was any money lost? How much, when, and through which bank or app?',
      'Which numbers, accounts, links or profiles were involved?',
      'What has already been reported, and to whom?'
    ],
    report_to: ['portal', 'helpline', 'police'],
    requests: [],
    law: [],
    avoid: [...AVOID_COMMON],
    notes: []
  }
};

// Which playbook an attack pattern from the matrix points to.
const PATTERN_TYPE = {
  'digital-arrest': 'impersonation-threat', 'safe-account': 'impersonation-threat', 'relative-call': 'impersonation-threat', 'deepfake-meeting': 'impersonation-threat',
  'care-kyc': 'payment-fraud', classifieds: 'payment-fraud', 'tap-relay': 'payment-fraud', 'one-ring': 'payment-fraud', 'phone-snatch': 'payment-fraud',
  'call-centre': 'payment-fraud', 'otp-bot': 'payment-fraud', 'complaint-hijack': 'payment-fraud', 'profile-clone': 'payment-fraud', 'game-scam': 'payment-fraud',
  romance: 'payment-fraud', 'cheque-washing': 'payment-fraud',
  'advance-fee': 'investment-job', 'trading-app': 'investment-job', 'crypto-ponzi': 'investment-job', 'chit-fund': 'investment-job', 'mlm-survey': 'investment-job',
  'stock-rig': 'investment-job', 'boiler-room': 'investment-job', 'long-ponzi': 'investment-job', 'exchange-fraud': 'investment-job', 'exchange-collapse': 'investment-job',
  'loan-app': 'loan-app',
  sextortion: 'image-abuse', 'image-abuse': 'image-abuse',
  'stalk-doxx': 'stalking',
  'chat-takeover': 'account-takeover', 'page-takeover': 'account-takeover', 'fake-captcha': 'account-takeover', 'extension-theft': 'account-takeover',
  'sim-swap': 'identity-misuse', aeps: 'identity-misuse',
  ransomware: 'business-incident', raas: 'business-incident', bec: 'business-incident', 'data-leak': 'business-incident', 'card-breach': 'business-incident',
  'bank-heist': 'business-incident', 'web-skimmer': 'business-incident', 'outage-extortion': 'business-incident', cryptojack: 'business-incident',
  'camera-leak': 'business-incident', 'supply-chain': 'business-incident', 'fake-worker': 'business-incident',
  'wallet-drainer': 'crypto', 'exchange-hack': 'crypto',
  // Upgrade of 26 December 2026
  'boss-scam': 'business-incident', 'payout-api': 'business-incident', 'payment-record': 'business-incident', 'device-code': 'business-incident', 'helpdesk-breach': 'business-incident',
  'connected-app': 'business-incident', 'host-ransomware': 'business-incident', 'agent-hijack': 'business-incident', 'agent-shop': 'business-incident', 'ai-tool-trap': 'business-incident', 'ai-key-theft': 'business-incident',
  'ghost-pairing': 'account-takeover', 'inbox-flood': 'payment-fraud', 'esim-takeover': 'identity-misuse', 'face-kyc': 'identity-misuse', 'loan-return': 'identity-misuse',
  'govt-apk': 'payment-fraud', 'ai-helpline': 'payment-fraud', 'fake-report': 'payment-fraud', 'recovery-scam': 'payment-fraud', 'booking-hijack': 'payment-fraud', 'vehicle-pass': 'payment-fraud',
  'venue-trap': 'payment-fraud', 'life-certificate': 'payment-fraud', 'cod-parcel': 'payment-fraud', 'fake-tender': 'payment-fraud', 'long-firm': 'payment-fraud',
  'frozen-account': 'frozen-account', 'false-freeze': 'frozen-account', 'mule-job': 'frozen-account', 'bill-discount': 'frozen-account',
  'wrong-number': 'investment-job', 'rug-pull': 'investment-job', 'fake-news-price': 'investment-job',
  'dual-app': 'loan-app', wrench: 'crypto', 'address-swap': 'crypto', 'signer-hack': 'crypto',
  'ai-image-blackmail': 'image-abuse', 'coercive-group': 'stalking', 'secret-tracking': 'stalking', 'hoax-threat': 'stalking'
};

// Picks a case type from what the rules found. The caseworker can always change it.
export function suggestType(analysis) {
  for (const p of (analysis && analysis.patterns) || []) if (PATTERN_TYPE[p.key]) return PATTERN_TYPE[p.key];
  const flags = new Set(((analysis && analysis.red_flags) || []).map(f => f.id));
  if (flags.has('intimate-blackmail') || flags.has('device-hack-claim')) return 'image-abuse';
  if (flags.has('doxx-threat')) return 'stalking';
  if (flags.has('account-hijacked') || flags.has('code-by-mistake') || flags.has('paste-command')) return 'account-takeover';
  if (flags.has('files-locked') || flags.has('outage-ransom')) return 'business-incident';
  if (flags.has('account-on-hold') || flags.has('mule-offer')) return 'frozen-account';
  if (flags.has('unknown-debit') || flags.has('ask-secret-code')) return 'payment-fraud';
  return 'other';
}

const numbered = (prefix, list) => list.map((text, i) => ({ id: `${prefix}${i + 1}`, text }));

// The playbook for a case type, with stable step ids so a case can remember what has been done.
export function playbookFor(type) {
  const key = Object.hasOwn(PLAYBOOKS, type) ? type : 'other';
  const p = PLAYBOOKS[key];
  return {
    key, name: CASE_TYPES[key], when: p.when,
    first_hour: numbered('f', p.first_hour), evidence: numbered('e', p.evidence), ask: numbered('q', p.ask),
    report_to: p.report_to.map(k => ({ key: k, ...CHANNEL[k] })),
    requests: p.requests, law: p.law.map(k => LAW[k]), avoid: p.avoid, notes: p.notes,
    disclaimer: 'Law sections are those commonly applied to facts like these. The police and the court decide which apply. This is guidance for a help desk, not legal advice, and it is not a police complaint.'
  };
}

export const stepIds = type => { const p = playbookFor(type); return new Set([...p.first_hour, ...p.evidence, ...p.ask].map(s => s.id)); };

const line = (label, value) => (value ? `${label}: ${value}` : null);
const rupees = n => (Number.isFinite(Number(n)) && Number(n) > 0 ? `Rs ${Number(n).toLocaleString('en-IN')}` : '');
const of = (entities, kind) => entities.filter(e => e.kind === kind).map(e => e.shown);

// A plain-text complaint the caseworker can paste into the portal or hand to the police, built only from the case record.
// Square brackets mark what still has to be filled in by a person.
export function draftComplaint(c) {
  const e = c.entities || [];
  const who = c.complainant || {};
  const p = playbookFor(c.case_type);
  const held = p.key === 'frozen-account';   // here the writer answers a complaint made by someone else
  const list = (title, items) => (items.length ? `${title}:\n${items.map(i => `  - ${i}`).join('\n')}` : null);
  const parts = [
    'To: The Officer in Charge, Cyber Crime Police Station / National Cybercrime Reporting Portal',
    held ? 'Subject: Hold on my bank account: my explanation and request' : `Subject: Complaint of ${p.name.toLowerCase()}`,
    '',
    line('Complainant', who.name || '[full name]'),
    line('Contact', who.contact || '[phone and email]'),
    line('Place', who.place || '[city and state]'),
    line('Date and time of the incident', c.incident_at || '[date and time]'),
    held ? line('Disputed amount', rupees(c.amount_lost) || '[amount given by the bank]') : line('Amount lost', rupees(c.amount_lost) || '[amount, or "none"]'),
    line(held ? 'Complaint number behind the hold' : 'Reference of earlier report (1930 or portal)', held ? '[number given by the bank]' : '[acknowledgement number, if any]'),
    '',
    'What happened:',
    c.narrative,
    '',
    list('Phone numbers used by the other side', of(e, 'phone')),
    list('Payment IDs', of(e, 'upi')),
    list('Bank accounts named', [...of(e, 'account'), ...of(e, 'ifsc').map(i => `IFSC ${i}`)]),
    list('Transaction references', of(e, 'txn')),
    list('Links and web addresses', of(e, 'link')),
    list('Email addresses', of(e, 'email')),
    list('Chat handles', of(e, 'handle')),
    list('Crypto addresses', of(e, 'crypto')),
    '',
    'Request:',
    held ? '  - Please consider the attached proof of why I received this money.' : null,
    held ? '  - Please tell the bank to limit the hold to the disputed amount, or to lift it if the proof is in order.' : null,
    held ? '  - I will answer any question and produce the originals when asked.' : null,
    !held && c.amount_lost ? '  - Please ask the banks concerned to hold the amounts in the receiving accounts and to return them.' : null,
    held ? null : '  - Please register this complaint and investigate.',
    held ? null : '  - Please ask the platforms and telecom companies concerned to preserve the records of the accounts and numbers listed above.',
    '',
    held ? 'Documents attached: [invoice, delivery proof, chat with the payer, account statement]' : 'Documents attached: [screenshots, bank statement, call log, copies of messages]',
    '',
    'I state that the above is true to the best of my knowledge.',
    '',
    '[Signature, name and date]'
  ];
  return parts.filter(x => x !== null).join('\n');
}

// A letter to the bank from an account holder whose account was frozen after a complaint made by someone else.
export function draftHoldLetter(c) {
  const who = c.complainant || {};
  const refs = of(c.entities || [], 'txn');
  return [
    'To: The Branch Manager / Grievance Officer, [bank name and branch]',
    'Subject: Hold on my account: request for details and for the hold to be limited',
    '',
    `I, ${who.name || '[full name]'}, hold account number [account number] with your bank. A hold was placed on it on or about ${c.incident_at || '[date]'}.`,
    refs.length ? `The credit in question appears to be: ${refs.join(', ')}.` : 'The credit in question: [amount, date and transaction reference].',
    '',
    'I request you to:',
    '  1. Give me in writing the complaint acknowledgement number, the police unit that asked for the hold, the disputed amount and the date of the request.',
    '  2. Limit the hold to the disputed amount and let me use the rest of the account.',
    '  3. Send my explanation and documents to the investigating officer.',
    '  4. Deal with this request under the Ministry of Home Affairs procedure of January 2026 for holds placed through the National Cybercrime Reporting Portal.',
    '',
    'Why I received this money: [short explanation: what was sold or done, for whom, on what date].',
    '',
    'Documents attached: [invoice, delivery proof, chat with the payer, account statement]',
    '',
    '[Signature, name, phone number and date]'
  ].join('\n');
}

// Which bank rules a letter should name. Payments from 1 January 2027 come under new RBI directions.
export const BANK_RULES = 'the RBI rules on customer liability in unauthorised electronic banking transactions (circular of 6 July 2017; for a transaction on or after 1 January 2027, the directions of 24 June 2026)';
// In these cases the person usually made the payment themselves because they were deceived, and the letter must not say otherwise.
const PAID_THEMSELVES = new Set(['impersonation-threat', 'investment-job']);

// A short letter to the bank about a fraudulent transaction. "deceived" says the person made the payment themselves; left out, the kind of case decides.
// "gave_code" adds, honestly, that a code was shared first.
export function draftBankLetter(c) {
  const e = c.entities || [];
  const who = c.complainant || {};
  const refs = of(e, 'txn');
  const deceived = typeof c.deceived === 'boolean' ? c.deceived : PAID_THEMSELVES.has(c.case_type);
  const amount = rupees(c.amount_lost) || '[amount]', when = c.incident_at || '[date and time]';
  return [
    'To: The Branch Manager / Nodal Officer, [bank name and branch]',
    deceived ? 'Subject: Payment made because of a fraud: request to block, dispute and hold' : 'Subject: Unauthorised electronic transaction: request to block, dispute and reverse',
    '',
    `I, ${who.name || '[full name]'}, hold account number [account number] with your bank.`,
    deceived ? `On ${when}, I was deceived into sending ${amount} from my account to a fraudster.` : `On ${when}, ${amount} left my account in a transaction that I did not authorise.`,
    c.gave_code ? 'Before this I was deceived into sharing an OTP, PIN, password or card details.' : null,
    refs.length ? `Transaction reference(s): ${refs.join(', ')}.` : 'Transaction reference(s): [UTR or RRN of each transaction].',
    '',
    'I request you to:',
    '  1. Block the card, UPI and net-banking access on the account until I confirm it is safe.',
    '  2. Register a dispute for each transaction above and give me the complaint number in writing.',
    '  3. Ask the receiving bank to hold the amount.',
    `  4. ${deceived ? 'Tell me in writing how you decide this complaint, and under which rule. I understand the bank follows' : 'Deal with this complaint under'} ${BANK_RULES}.`,
    '',
    'I reported the matter to the cybercrime helpline 1930 / cybercrime.gov.in on [date]. Acknowledgement number: [number].',
    '',
    '[Signature, name, phone number and date]'
  ].filter(x => x !== null).join('\n');
}
