// Extended references and context for the matrix. Loaded after ttps.js, subs.js and attacks.js.
// It adds: more case and explainer links, the laws each row cites, frameworks, official bodies in India and abroad,
// and plain-language context by crime type. Every Wikipedia title here was checked to exist in December 2026.

// More cases and explainers: key -> [label, url]. Rows and attack patterns point at these keys.
Object.assign(CASES, {
  app: ["Authorised push payment fraud", W + "Authorised_push_payment_fraud"],
  vishing: ["Voice phishing", W + "Voice_phishing"],
  phishing: ["Phishing", W + "Phishing"],
  deepfake: ["Deepfake", W + "Deepfake"],
  audiofake: ["Audio deepfake", W + "Audio_deepfake"],
  scams: ["List of scams", W + "List_of_scams"],
  phonefraud: ["Phone fraud", W + "Phone_fraud"],
  spoofcall: ["Caller ID spoofing", W + "Caller_ID_spoofing"],
  idtheft: ["Identity theft", W + "Identity_theft"],
  takeover: ["Account takeover", W + "Account_takeover"],
  ccfraud: ["Credit card fraud", W + "Credit_card_fraud"],
  skimming: ["Skimming (fraud)", W + "Skimming_(fraud)"],
  friendly: ["Friendly fraud", W + "Friendly_fraud"],
  returnfraud: ["Return fraud", W + "Return_fraud"],
  chequefraud: ["Cheque fraud", W + "Cheque_fraud"],
  checkwash: ["Check washing", W + "Check_washing"],
  kiting: ["Check kiting", W + "Check_kiting"],
  bankfraud: ["Bank fraud", W + "Bank_fraud"],
  mortgage: ["Mortgage fraud", W + "Mortgage_fraud"],
  insfraud: ["Insurance fraud", W + "Insurance_fraud"],
  healthfraud: ["Health care fraud", W + "Health_care_fraud"],
  medicare: ["Medicare fraud", W + "Medicare_fraud"],
  fakeddeath: ["Faked death", W + "Faked_death"],
  welfarefraud: ["Welfare fraud", W + "Welfare_fraud"],
  ppp: ["Paycheck Protection Program", W + "Paycheck_Protection_Program"],
  ponzi: ["Ponzi scheme", W + "Ponzi_scheme"],
  pyramid: ["Pyramid scheme", W + "Pyramid_scheme"],
  hyip: ["High-yield investment program", W + "High-yield_investment_program"],
  chitfund: ["Chit fund", W + "Chit_fund"],
  madoff: ["Madoff investment scandal", W + "Madoff_investment_scandal"],
  stanford: ["Stanford Financial Group", W + "Stanford_Financial_Group"],
  affinity: ["Affinity fraud", W + "Affinity_fraud"],
  boiler: ["Boiler room", W + "Boiler_room_(business)"],
  binary: ["Binary option", W + "Binary_option"],
  secfraud: ["Securities fraud", W + "Securities_fraud"],
  microcap: ["Microcap stock fraud", W + "Microcap_stock_fraud"],
  pumpdump: ["Pump and dump", W + "Pump_and_dump"],
  spoofing: ["Spoofing (finance)", W + "Spoofing_(finance)"],
  washtrade: ["Wash trade", W + "Wash_trade"],
  frontrun: ["Front running", W + "Front_running"],
  insider: ["Insider trading", W + "Insider_trading"],
  libor: ["Libor scandal", W + "Libor_scandal"],
  forex: ["Forex scandal", W + "Forex_scandal"],
  roguetrader: ["Rogue trader", W + "Rogue_trader"],
  wirecard: ["Wirecard scandal", W + "Wirecard_scandal"],
  enron: ["Enron scandal", W + "Enron_scandal"],
  acctscandal: ["Accounting scandals", W + "Accounting_scandal"],
  ftx: ["Bankruptcy of FTX", W + "Bankruptcy_of_FTX"],
  wells: ["Wells Fargo cross-selling scandal", W + "Wells_Fargo_cross-selling_scandal"],
  greensill: ["Greensill Capital", W + "Greensill_Capital"],
  embezzle: ["Embezzlement", W + "Embezzlement"],
  bidrig: ["Bid rigging", W + "Bid_rigging"],
  carwash: ["Operation Car Wash", W + "Operation_Car_Wash"],
  phoenix: ["Phoenix company", W + "Phoenix_company"],
  onemdb: ["1MDB scandal", W + "1MDB_scandal"],
  danske: ["Danske Bank money laundering scandal", W + "Danske_Bank_money_laundering_scandal"],
  laundromat: ["Russian Laundromat", W + "Russian_Laundromat"],
  fincenfiles: ["FinCEN Files", W + "FinCEN_Files"],
  pandora: ["Pandora Papers", W + "Pandora_Papers"],
  cumex: ["CumEx-Files", W + "CumEx-Files"],
  dividendstrip: ["Dividend stripping", W + "Dividend_stripping"],
  transferprice: ["Transfer mispricing", W + "Transfer_mispricing"],
  taxevasion: ["Tax evasion", W + "Tax_evasion"],
  roundtrip: ["Round-tripping (finance)", W + "Round-tripping_(finance)"],
  moneylaundering: ["Money laundering", W + "Money_laundering"],
  structuring: ["Structuring", W + "Structuring"],
  shellco: ["Shell corporation", W + "Shell_corporation"],
  ivts: ["Informal value transfer system", W + "Informal_value_transfer_system"],
  correspondent: ["Correspondent account", W + "Correspondent_account"],
  ftz: ["Free-trade zone", W + "Free-trade_zone"],
  daigou: ["Daigou", W + "Daigou"],
  goldenvisa: ["Immigrant investor programs", W + "Immigrant_investor_programs"],
  kyc: ["Know your customer", W + "Know_your_customer"],
  upi: ["Unified Payments Interface", W + "Unified_Payments_Interface"],
  cybercrime: ["Cybercrime", W + "Cybercrime"],
  ransomware: ["Ransomware", W + "Ransomware"],
  raas: ["Ransomware as a service", W + "Ransomware_as_a_service"],
  lockbit: ["LockBit", W + "LockBit"],
  colonial: ["Colonial Pipeline ransomware attack", W + "Colonial_Pipeline_ransomware_attack"],
  changehc: ["Change Healthcare", W + "Change_Healthcare"],
  moveit: ["2023 MOVEit data breach", W + "2023_MOVEit_data_breach"],
  equifax: ["2017 Equifax data breach", W + "2017_Equifax_data_breach"],
  iab: ["Initial access broker", W + "Initial_access_broker"],
  bulletproof: ["Bulletproof hosting", W + "Bulletproof_hosting"],
  scattered: ["Scattered Spider", W + "Scattered_Spider"],
  bangladesh: ["Bangladesh Bank robbery", W + "Bangladesh_Bank_robbery"],
  carbanak: ["Carbanak", W + "Carbanak"],
  lazarus: ["Lazarus Group", W + "Lazarus_Group"],
  mtgox: ["Mt. Gox", W + "Mt._Gox"],
  bitfinex: ["2016 Bitfinex hack", W + "2016_Bitfinex_hack"],
  bybit: ["Bybit", W + "Bybit"],
  tornado: ["Tornado Cash", W + "Tornado_Cash"],
  tumbler: ["Cryptocurrency tumbler", W + "Cryptocurrency_tumbler"],
  exitscam: ["Exit scam", W + "Exit_scam"],
  defi: ["Decentralized finance", W + "Decentralized_finance"],
  cryptocrime: ["Cryptocurrency and crime", W + "Cryptocurrency_and_crime"],
  webskim: ["Web skimming", W + "Web_skimming"],
  credstuff: ["Credential stuffing", W + "Credential_stuffing"],
  mfa: ["Multi-factor authentication", W + "Multi-factor_authentication"],
  infostealer: ["Infostealer", W + "Infostealer"],
  zeus: ["Zeus (malware)", W + "Zeus_(malware)"],
  mitb: ["Man-in-the-browser", W + "Man-in-the-browser"],
  mobilemal: ["Mobile malware", W + "Mobile_malware"],
  relay: ["Relay attack", W + "Relay_attack"],
  ss7: ["Signalling System No. 7", W + "Signalling_System_No._7"],
  eviltwin: ["Evil twin (wireless networks)", W + "Evil_twin_(wireless_networks)"],
  imsi: ["IMSI-catcher", W + "IMSI-catcher"],
  simboxwiki: ["SIM box", W + "SIM_box"],
  darknet: ["Darknet market", W + "Darknet_market"],
  silkroad: ["Silk Road (marketplace)", W + "Silk_Road_(marketplace)"],
  hydra: ["Hydra Market", W + "Hydra_Market"],
  genesis: ["Genesis Market", W + "Genesis_Market"],
  encrochat: ["EncroChat", W + "EncroChat"],
  anom: ["Operation Trojan Shield", W + "Operation_Trojan_Shield"],
  lottery: ["Lottery scam", W + "Lottery_scam"],
  overpay: ["Overpayment scam", W + "Overpayment_scam"],
  employscam: ["Employment fraud", W + "Employment_fraud"],
  charityfraud: ["Charity fraud", W + "Charity_fraud"],
  telemarketing: ["Telemarketing fraud", W + "Telemarketing_fraud"],
  techsupport: ["Technical support scam", W + "Technical_support_scam"],
  catfish: ["Catfishing", W + "Catfishing"],
  elderabuse: ["Elder financial abuse", W + "Elder_financial_abuse"],
  fakegoods: ["Counterfeit consumer good", W + "Counterfeit_consumer_good"],
  fakemeds: ["Counterfeit medication", W + "Counterfeit_medication"],
  fueldye: ["Fuel dye", W + "Fuel_dye"],
  illicittobacco: ["Illicit cigarette trade", W + "Illicit_cigarette_trade"],
  expresskidnap: ["Express kidnapping", W + "Express_kidnapping"],
  databroker: ["Data broker", W + "Data_broker"],
  reship: ["Package redirection scam", W + "Package_redirection_scam"],
  kkpark: ["KK Park", W + "KK_Park"],
  huione: ["Huione Group", W + "Huione_Group"],
  blackaxe: ["Black Axe", W + "Black_Axe"],
  tokuryu: ["Tokuryu (Japan)", W + "Tokury%C5%AB"]
});

// Case keys for rows that had few of their own: "id key key|id key".
const REFX = "0101 databroker|0102 phishing|0104 equifax moveit|0105 credstuff equifax|0107 bankfraud|0109 employscam compounds|0110 affinity|0112 microcap pumpdump|0113 idtheft|0114 databroker idtheft|0116 bec|0117 fatf|0124 welfarefraud|0201 mule|0202 simboxwiki|0203 simboxwiki|0204 shellco panama|0206 idtheft kyc|0207 phishing|0208 phishing infostealer raas|0209 deepfake audiofake|0211 compounds kkpark|0213 cryptocrime|0214 hawala ivts|0216 darknet silkroad hydra|0217 pyramid|0219 enron wirecard|0220 enron|0222 ficn chequefraud|0223 telemarketing techsupport|0224 boiler|0229 panama pandora shellco|0232 carding genesis|0233 taxevasion|0237 phishing spoofcall|0238 bankfraud|0301 vishing spoofcall|0302 phishing|0303 pig|0304 techsupport|0305 romance catfish|0306 employscam|0307 mobilemal|0308 moveit equifax|0309 moveit|0313 darknet|0316 affinity|0317 phishing|0318 overpay|0320 lottery advfee|0321 romance|0323 mobilemal|0324 techsupport|0326 techsupport|0327 pumpdump|0332 phonefraud|0402 pig binary|0403 ponzi pyramid|0404 app|0407 deepfake audiofake|0410 ransomware lockbit colonial changehc|0411 ccfraud skimming|0413 insfraud|0415 darknet silkroad|0417 ponzi chitfund|0419 hyip exitscam|0421 washtrade secfraud|0422 pumpdump microcap|0423 binary|0424 ftx secfraud|0426 enron wirecard acctscandal|0430 chequefraud checkwash|0431 carbanak skimming|0433 advfee|0435 romance|0436 techsupport|0437 bec|0438 employscam|0439 welfarefraud|0447 charityfraud|0450 ponzi|0455 frontrun insider|0456 ponzi hyip|0457 fakemeds|0459 bidrig carwash|0460 embezzle|0461 bankfraud|0464 exitscam cryptocrime|0465 idtheft|0466 idtheft|0467 idtheft|0506 zeus|0511 pig romance|0522 scams|0524 phoenix|0603 simswap|0604 mule|0605 carbanak|0612 bec|0615 bankfraud|0616 bankfraud carbanak|0617 elderabuse|0701 structuring|0703 spoofcall|0705 shellco|0706 deepfake kyc|0707 cybercrime|0709 moneylaundering|0710 washtrade|0712 encrochat anom|0713 enron wirecard|0716 mule|0717 wirecard|0718 enron|0724 phishing|0725 carwash onemdb|0731 encrochat|0734 kyc|0801 vishing|0802 phishing|0803 mobilemal|0804 upi|0806 skimming webskim|0807 credstuff|0809 infostealer genesis|0813 phishing bec|0816 lazarus bybit|0817 infostealer|0821 scattered takeover|0903 carbanak|0905 bankfraud|0907 insfraud|1001 phishing|1003 carbanak|1007 mule|1008 pyramid|1103 elderabuse|1105 moveit equifax|1106 ransomware colonial|1108 carbanak|1110 silkroad|1111 scams|1115 secfraud|1116 techsupport|1118 mtgox bitfinex bybit|1122 chequefraud|1124 idtheft taxevasion|1201 compounds kkpark|1202 encrochat anom|1204 mule|1205 zeus|1206 huione|1207 mule|1208 hawala ivts|1217 bankfraud|1301 mule moneylaundering|1302 shellco laundromat danske|1305 hawala ivts|1306 moneylaundering|1308 tornado tumbler|1309 bangladesh|1313 roundtrip|1318 friendly|1319 moneylaundering|1321 washtrade|1403 onemdb moneylaundering|1408 moneylaundering|1409 microcap|1412 onemdb|1415 goldenvisa|1419 reship|1420 moneylaundering|1421 taxevasion|1422 moneylaundering|1503 equifax moveit|1504 colonial changehc|1506 compounds kkpark|1512 madoff|1514 ftx";
for (const part of REFX.split("|")) {
  const [id, ...keys] = part.split(" ");
  const row = T.find(t => t[0] === id);
  if (row) row[8] = ((row[8] || "") + " " + keys.join(" ")).trim();
}

// Laws a row cites: [pattern found in the law field, label, url].
const LAWREF = [
  [/\bBNS\b/, "Bharatiya Nyaya Sanhita, 2023", W + "Bharatiya_Nyaya_Sanhita"],
  [/\bBNSS\b/, "Bharatiya Nagarik Suraksha Sanhita", W + "Bharatiya_Nagarik_Suraksha_Sanhita"],
  [/\bIT Act\b/, "Information Technology Act, 2000", W + "Information_Technology_Act,_2000"],
  [/\bPMLA\b/, "Prevention of Money Laundering Act, 2002", W + "Prevention_of_Money_Laundering_Act,_2002"],
  [/\bFEMA\b/, "Foreign Exchange Management Act, 1999", W + "Foreign_Exchange_Management_Act"],
  [/\bSEBI\b/, "Securities and Exchange Board of India", W + "Securities_and_Exchange_Board_of_India"],
  [/Securities Contracts/, "Securities Contracts (Regulation) Act, 1956", W + "Securities_Contracts_(Regulation)_Act,_1956"],
  [/Companies Act/, "Companies Act, 2013", W + "Companies_Act_2013"],
  [/Insolvency and Bankruptcy/, "Insolvency and Bankruptcy Code, 2016", W + "Insolvency_and_Bankruptcy_Code,_2016"],
  [/\bCGST\b/, "Goods and Services Tax (India)", W + "Goods_and_Services_Tax_(India)"],
  [/Income-tax Act/, "Income-tax Act, 1961", W + "Income-tax_Act,_1961"],
  [/Black Money/, "Black Money Act, 2015", W + "Black_Money_(Undisclosed_Foreign_Income_and_Assets)_and_Imposition_of_Tax_Act,_2015"],
  [/Benami/, "Benami Transactions (Prohibition) Act, 1988", W + "Benami_Transactions_(Prohibition)_Act,_1988"],
  [/Fugitive Economic/, "Fugitive Economic Offenders Act, 2018", W + "Fugitive_Economic_Offenders_Act,_2018"],
  [/\bNDPS\b/, "Narcotic Drugs and Psychotropic Substances Act, 1985", W + "Narcotic_Drugs_and_Psychotropic_Substances_Act,_1985"],
  [/Telecommunications Act/, "Telecommunications Act, 2023", W + "Telecommunications_Act,_2023"],
  [/\bTRAI\b/, "Telecom Regulatory Authority of India", W + "Telecom_Regulatory_Authority_of_India"],
  [/\bDPDP\b/, "Digital Personal Data Protection Act, 2023", W + "Digital_Personal_Data_Protection_Act,_2023"],
  [/Aadhaar Act/, "Aadhaar Act, 2016", W + "Aadhaar_Act,_2016"],
  [/Online Gaming Act/, "Promotion and Regulation of Online Gaming Act, 2025", W + "Promotion_and_Regulation_of_Online_Gaming_Act,_2025"],
  [/\bRBI\b/, "Reserve Bank of India", W + "Reserve_Bank_of_India"],
  [/RBI Act/, "Reserve Bank of India Act, 1934", W + "Reserve_Bank_of_India_Act,_1934"],
  [/Banking Regulation/, "Banking Regulation Act, 1949", W + "Banking_Regulation_Act,_1949"],
  [/Negotiable Instruments/, "Negotiable Instruments Act, 1881", W + "Negotiable_Instruments_Act,_1881"],
  [/Insurance Act/, "Insurance Act, 1938", W + "Insurance_Act,_1938"],
  [/Consumer Protection/, "Consumer Protection Act, 2019", W + "Consumer_Protection_Act,_2019"],
  [/Real Estate/, "Real Estate (Regulation and Development) Act, 2016", W + "Real_Estate_(Regulation_and_Development)_Act,_2016"],
  [/Prevention of Corruption/, "Prevention of Corruption Act, 1988", W + "Prevention_of_Corruption_Act,_1988"],
  [/Competition Act/, "Competition Act, 2002", W + "Competition_Act,_2002"],
  [/Magic Remedies/, "Drugs and Magic Remedies Act, 1954", W + "Drugs_and_Magic_Remedies_(Objectionable_Advertisements)_Act,_1954"],
  [/Emigration Act/, "Emigration Act, 1983", W + "Emigration_Act,_1983"]
];

// The MITRE ATT&CK enterprise tactic each column is modelled on. Victim Manipulation, Positioning, Monetisation and Recovery Obstruction have none.
const ATTACK_TACTIC = {
  TA01: ["Reconnaissance", "TA0043"], TA02: ["Resource Development", "TA0042"], TA03: ["Initial Access", "TA0001"], TA04: ["Execution", "TA0002"],
  TA05: ["Persistence", "TA0003"], TA06: ["Privilege Escalation", "TA0004"], TA07: ["Stealth, called Defense Evasion until April 2026", "TA0005"],
  TA08: ["Credential Access", "TA0006"], TA09: ["Discovery", "TA0007"], TA10: ["Lateral Movement", "TA0008"], TA11: ["Collection", "TA0009"],
  TA12: ["Command and Control", "TA0011"], TA13: ["Exfiltration", "TA0010"], TA15: ["Impact", "TA0040"], TA17: ["Execution", "TA0002"], TA18: ["Defense Impairment", "TA0112"]
};
const TACTIC_REF = Object.fromEntries(Object.entries(ATTACK_TACTIC).map(([id, [name, mitre]]) =>
  [id, ["MITRE ATT&CK tactic: " + name + " (" + mitre + ")", "https://attack.mitre.org/tactics/" + mitre + "/"]]));
// The tactic of the MITRE Fight Fraud Framework (F3, April 2026) closest to a column. F3 has seven tactics.
const F3_TACTIC = {TA01: "Reconnaissance", TA02: "Resource Development", TA03: "Initial Access", TA04: "Execution", TA07: "Defense Evasion", TA14: "Monetization", TA17: "Execution", TA18: "Defense Evasion", TA19: "Positioning"};
const f3Ref = ta => F3_TACTIC[ta] ? ["MITRE Fight Fraud Framework tactic: " + F3_TACTIC[ta], "https://ctid.mitre.org/fightfraud/"] : null;

// International frameworks by crime type.
const UNTOC = ["UN Convention against Transnational Organized Crime", W + "United_Nations_Convention_Against_Transnational_Organized_Crime"];
const FRAME = {
  FF: [UNTOC],
  CY: [["Budapest Convention on Cybercrime", W + "Convention_on_Cybercrime"], ["UN Convention against Cybercrime", W + "United_Nations_Convention_against_Cybercrime"]],
  ML: [["Financial Action Task Force and its Recommendations", W + "Financial_Action_Task_Force"], UNTOC],
  DT: [["General Data Protection Regulation (EU)", W + "General_Data_Protection_Regulation"], ["Digital Personal Data Protection Act, 2023", W + "Digital_Personal_Data_Protection_Act,_2023"]],
  ID: [["Know your customer", W + "Know_your_customer"]],
  IS: [["International Organization of Securities Commissions", W + "International_Organization_of_Securities_Commissions"]],
  BF: [["Basel Committee on Banking Supervision", W + "Basel_Committee_on_Banking_Supervision"]],
  IN: [["International Association of Insurance Supervisors", W + "International_Association_of_Insurance_Supervisors"]],
  TX: [["Common Reporting Standard (OECD)", W + "Common_Reporting_Standard"], ["Base erosion and profit shifting", W + "Base_erosion_and_profit_shifting"]],
  DR: [["UN Convention against Illicit Traffic in Narcotic Drugs, 1988", W + "United_Nations_Convention_Against_Illicit_Traffic_in_Narcotic_Drugs_and_Psychotropic_Substances"]],
  OA: [["Budapest Convention on Cybercrime", W + "Convention_on_Cybercrime"]],
  CR: [["Financial Action Task Force and its Recommendations", W + "Financial_Action_Task_Force"]],
  AI: [["MITRE ATLAS: attacks on AI systems", "https://atlas.mitre.org/"]]
};

// More official bodies by crime type, in India and abroad. AUTH in attacks.js holds the first one for each.
const IC3 = ["FBI Internet Crime Complaint Center (US)", "https://www.ic3.gov/"];
const INTERPOL = ["INTERPOL: financial crime", "https://www.interpol.int/en/Crimes/Financial-crime"];
const EUROPOL = ["Europol", "https://www.europol.europa.eu/"];
const FATF = ["Financial Action Task Force", "https://www.fatf-gafi.org/"];
const UNODC = ["UN Office on Drugs and Crime", "https://www.unodc.org/"];
const FTC = ["US Federal Trade Commission: scams", "https://consumer.ftc.gov/scams"];
const AUTHX = {
  FF: [AUTH.ID, IC3, INTERPOL, FTC, ["Scamwatch (Australia)", "https://www.scamwatch.gov.au/"], ["ScamShield (Singapore)", "https://www.scamshield.gov.sg/"], ["Take Five to Stop Fraud (UK)", "https://www.takefive-stopfraud.org.uk/"]],
  CY: [["Indian Cyber Crime Coordination Centre", W + "Indian_Cyber_Crime_Coordination_Centre"], EUROPOL, ["CISA: Stop Ransomware (US)", "https://www.cisa.gov/stopransomware"], ["No More Ransom", "https://www.nomoreransom.org/"]],
  ML: [["Financial Intelligence Unit-India", W + "Financial_Intelligence_Unit_(India)"], FATF, ["Egmont Group of financial intelligence units", "https://egmontgroup.org/"], ["FinCEN (US)", "https://www.fincen.gov/"], UNODC],
  DT: [AUTH.FF, EUROPOL],
  ID: [AUTH.FF, FTC],
  IS: [AUTH.FF, ["IOSCO", "https://www.iosco.org/"]],
  BF: [AUTH.FF, FATF],
  IN: [AUTH.FF],
  TX: [AUTH.ML, FATF],
  DR: [UNODC, INTERPOL, EUROPOL],
  OA: [["StopNCII.org (adults)", "https://stopncii.org"], ["Take It Down (under 18)", "https://takeitdown.ncmec.org"], AUTH.ID],
  CR: [AUTH.FF, FATF, IC3],
  AI: [["OWASP GenAI Security Project", "https://genai.owasp.org"], AUTH.FF]
};

// Plain-language context by crime type: who is harmed, who can act, and the first response in India.
const WHO = {
  FF: ["People, families and small firms tricked or pressured into paying.", "Banks and payment apps, telecom operators, online platforms and police cyber cells."],
  CY: ["Organisations whose systems are entered, and the customers who depend on them.", "Security teams, software and cloud suppliers, CERT-In and cyber police."],
  ML: ["The financial system, and the victims of the crimes that produced the money.", "Banks' anti-laundering teams, payment firms, FIU-IND and the Enforcement Directorate."],
  DT: ["People whose data is taken, and the organisations that held it.", "Data fiduciaries, their vendors, CERT-In and the Data Protection Board."],
  ID: ["People whose identity is used, and the lenders or agencies deceived by it.", "UIDAI, telecom operators, banks' KYC teams and credit bureaus."],
  IS: ["Retail investors and depositors.", "SEBI, exchanges and brokers, the RBI and state authorities for deposits, and platforms that carry the adverts."],
  BF: ["Banks, their depositors and, through bad loans, taxpayers.", "Bank risk and audit teams, boards, credit bureaus and the Reserve Bank."],
  IN: ["Insurers, honest policyholders and public health schemes.", "Insurers' investigation units, hospitals and surveyors, and IRDAI."],
  TX: ["The exchequer and compliant businesses.", "GST and income-tax intelligence wings, customs, and the banks that see the flows."],
  DR: ["Users, their families and communities along trafficking routes.", "The Narcotics Control Bureau, customs, state police and financial intelligence units."],
  OA: ["People who are followed, shamed, impersonated or threatened online, many of them women and young people.", "Platforms, police cyber cells, schools, employers and support services."],
  CR: ["Holders of crypto, and exchanges and their customers.", "Exchanges, coin issuers that can freeze tokens, FIU-IND and blockchain investigators."],
  AI: ["Owners of AI agents and chatbots, and the customers whose data or money the agent can reach.", "Teams that build and run the agent, AI providers, and CERT-In."]
};
const RESP = {
  FF: "Call 1930 or report on cybercrime.gov.in at once, ask the bank to hold the transfer, and keep every message and receipt.",
  CY: "Isolate affected systems, keep the logs, and report to CERT-In and the cyber police. CERT-In asks for listed incidents to be reported within six hours.",
  ML: "A bank or payment firm that suspects laundering files a suspicious transaction report with FIU-IND and does not tip off the customer.",
  DT: "Contain the leak, tell CERT-In, and warn the people whose data was taken so they can change passwords and watch their accounts.",
  ID: "Check the connections in your name on Sanchar Saathi, lock Aadhaar biometrics, tell your bank, and check your credit report for loans you did not take.",
  IS: "Stop paying, keep the records, check the firm on SEBI's list of registered intermediaries, and complain on SEBI SCORES and cybercrime.gov.in.",
  BF: "Report an unauthorised transaction to the bank at once to limit liability under RBI rules: within three working days for a payment before 1 January 2027, within five calendar days for a payment from that date. Banks report frauds to the RBI and the police.",
  IN: "Tell the insurer's grievance cell, then IRDAI's Bima Bharosa portal. Insurers pass suspected rings to their investigation units and the police.",
  TX: "Evasion can be reported to the GST intelligence wing or through the income-tax department's tax evasion petition.",
  DR: "Report to the Narcotics Control Bureau's MANAS helpline on 1933 or to the local police.",
  OA: "In danger, call 112. Save links and screenshots, report inside the platform, and file on cybercrime.gov.in, which has a separate section for crimes against women and children. Childline is 1098.",
  CR: "Move what is left to a new wallet made on a clean device, note the transaction hashes, alert the exchange, and report on 1930 and cybercrime.gov.in.",
  AI: "Stop the agent, revoke its keys and payment access, keep its logs, reverse what it did, and report to CERT-In within six hours if it is a listed incident."
};

// References for one technique in groups, with no link repeated. cases is the list of its case links.
function refGroups(t, cases) {
  const seen = new Set(), take = list => list.filter(r => r && !seen.has(r[1]) && seen.add(r[1]));
  const ta = TACTICS.find(x => x[0] === "TA" + t[0].slice(0, 2)), codes = t[3].split(" ");
  return [
    ["Cases and explainers", take(cases)],
    ["MITRE techniques", take((MITRE[t[0]] || "").split(" ").filter(Boolean).map(mitreRef))],
    ["Laws cited", take(LAWREF.filter(l => l[0].test(t[6])).map(l => [l[1], l[2]]))],
    ["Frameworks", take([TACTIC_REF[ta[0]], f3Ref(ta[0]), ...codes.flatMap(c => FRAME[c] || [])])],
    ["Official bodies", take(codes.flatMap(c => [AUTH[c], ...(AUTHX[c] || [])]))]
  ].filter(g => g[1].length);
}

// What tends to come just before and just after each technique, counted over the attack patterns.
const FLOW = {};
for (const c of CHAINS) {
  const steps = c[4].split(" ");
  steps.forEach((id, i) => {
    const f = FLOW[id] || (FLOW[id] = {before: {}, after: {}});
    if (i) f.before[steps[i - 1]] = (f.before[steps[i - 1]] || 0) + 1;
    if (i < steps.length - 1) f.after[steps[i + 1]] = (f.after[steps[i + 1]] || 0) + 1;
  });
}
const flowTop = (id, side) => Object.entries((FLOW[id] || {})[side] || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);
