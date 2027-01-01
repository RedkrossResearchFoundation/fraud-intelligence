# Fraud Intelligence

The India Financial Crime Attack Matrix by RedKross Research Foundation, with a backend:

- **Get help** (`/help`): for someone who has been cheated, threatened or hacked. Pick what happened, answer a few taps, and get what to do first, what to say to 1930, what is at risk, and a complaint and bank letter to copy. English, Hindi and Hinglish.
- **Explain simply** (every page): one tap on English, हिन्दी or Hinglish tells what is on screen in plain words, and the reader can then ask a question about it. With the free local AI on, the AI writes it and each sentence is checked; with it off, an answer written by hand is shown.
- **Scam checker** (`/check`): paste a message or describe what happened; get the warning signs found, the attack pattern it matches, the closest techniques and what to do next.
- **How to solve** (`/solve`): 200 kinds of case for fraud analysts, each with its own plan. The matrix has one button, "How to solve this", that opens the right plans for the technique, scam or case on screen.
- **Case studies** (`/studies`): 182 real, published cases. Each says what happened, how it came out, how it was investigated, the result, the lesson and the sources. Every technique and every attack pattern is linked to one.
- **Case desk** (`/cases`, private): enter a complaint as the complainant told it. The desk checks it against the matrix, lists the numbers, payment IDs, accounts and links named in it, gives a checklist for that kind of case, and drafts the complaint.
- **Free local AI** (optional): a model that runs on your own computer through [Ollama](https://ollama.com). No account, no key, no bill. It writes the "Explain simply" answers, gives a second opinion in the checker and writes a summary, timeline and follow-up questions on the case desk.
- **Intelligence desk** (`/intel`, private): joins the cases and reports up. Look up a number, payment ID, account, link, email or wallet, see which cases share one, keep a watchlist, get alerts, and send the list on as CSV or STIX 2.1.
- **Forensics desk** (`/forensics`, private): check a whole Android phone over a USB cable, or one app file, for spy and fraud apps. The rules answer first, then the AI reads what they found. Scans can come from another computer. Also where the AI model is chosen, tested and downloaded.
- **Agent desk** (`/agent`, private): an agent, or a team of five, works on a case step by step: the story, the files, the phone check, links to other cases, time limits and drafts. It only reads. What it wants to change waits for a yes. Also the brief of the day, evidence files, people with their own keys, lessons and a score.
- **Talk it through** (`/talk`): for everyone. One question at a time, by writing or speaking, in English, Hindi or Hinglish. Prepares the 1930 call with a list to tick off, and hands over to a person if they agree.
- **Phone check** (`/phone`): for everyone. Twelve questions through the phone's own settings (eight for iPhone), and a check of an app file (.apk) that is read inside the browser and never uploaded. English, Hindi and Hinglish.
- **147 AI employees** (`engines/`, on your own computer): one case seen from 147 fields at once. A chief picks the employees whose material is there, every finding carries its proof and is checked by code and by a local AI, and JARVIS answers the questions an investigator asks first, with a picture, a line of time and the next best steps.
- **Tools, people and a board** (since 1.2.0): attach Shodan, Censys, VirusTotal, abuse.ch, urlscan.io, ZAP, MISP, OpenCTI and others with your own keys, choose one of seventeen AI models, give each person a role, and follow a trace on a link-analysis board where every employee and every tool is one step. One `start.bat` starts all of it.
- **Keys in one go, time everywhere, a status** (since 1.3.0): paste keys in any form and the desk works out which tool each belongs to, attaches and tests them; every case, step, test and page says how long it took and how long it may still take; one page shows what works now.
- **Search API**: the matrix (838 techniques, 3,423 variants, 112 attack patterns in 20 tactics, 182 case studies, 200 solving plans) as JSON.
- **Report a scam** (`/report`): the public sends reports; they are stored privately for reviewers.
- **Admin panel** (`/admin`): reviewers read reports, set their status, and add new phrases to the checker without a deploy.

The matrix page (`/`) opens in two ways:

- **Step by step**, for everyone: pick one of 112 scams and crimes and follow it from the first contact to the cash-out, or open one of the 20 stages at a time. Stages have plain names, with the official ones beside them. The search box takes English, Hindi and common Hinglish words such as "naukri" or "bijli".
- **Full matrix**, for analysts: all 20 stages side by side, with heatmaps, your own scored and coloured layers, sorting and sizes under "Analyst tools".

Tapping a technique opens a reading panel with four tabs: how to spot and stop it, a real case, what to do, and the details. Every page has a light mode button, and the choice is kept in that browser only.

## Start it on your own computer (free)

**Windows:** unpack the zip first (right-click it, "Extract All"), open the new folder, then double-click `start.bat` there. It cannot run from inside the zip.
**Mac or Linux:** run `sh start.sh` in a terminal.

That one step does everything that is still missing, and nothing that is already done:

1. Installs Node.js if it is not there (Windows only, through winget), then the project's packages.
2. Writes `.env.local` with a local database folder (`.local-db/`) and a random admin token.
3. Sets up the free AI: finds or installs Ollama, starts it, picks a model for this computer's memory and downloads it once. It asks before each download.
4. Sets up and starts the AI employees (the Python part in `engines/`): finds Python 3.10 or newer, or installs it through winget on Windows; makes a private Python folder; installs their packages; and starts their desk at `http://127.0.0.1:8140`.
5. Starts the site at `http://localhost:3000` and opens the case desk in the browser, already signed in.

Since version 1.2.0 this is the only file you need to start: the site and the AI employees run in the one window and stop together. If Python is missing or the employees do not come up, the window says why and the site starts without them.

Keep the window open while you work. Press Ctrl+C in it to stop. Run the same file again next time; nothing is downloaded twice.

| What is downloaded | Size | When |
| --- | --- | --- |
| Node.js LTS | about 30 MB | Only if missing (Windows) |
| Project packages | about 60 MB | First run |
| Python 3.12 | about 30 MB | Only if missing (Windows), if you say yes |
| Packages of the AI employees | about 160 MB on disk | First run |
| Ollama | large: from several hundred MB to over 1 GB, depending on the version | First run, if you say yes |
| AI model `gemma3:4b` (8 GB of memory or more) or `gemma3:1b` (less) | about 3.3 GB or 0.8 GB | First run, if you say yes |

Options, after `start.bat` or `sh start.sh`:

| Option | Effect |
| --- | --- |
| `--no-ai` | Skip the AI. Rules, checklists and drafts all work without it, and nothing large is downloaded |
| `--no-engines` | Start the site alone, without the AI employees |
| `--model llama3.2:3b` | Use another model from the [Ollama library](https://ollama.com/library) |
| `--yes` | Do not ask before installing Ollama or downloading the model |
| `--no-open` | Do not open the browser |
| `--port 3100` | Use another port |
| `--check` | Only report what is set up; change nothing |

The site listens on this computer only (`127.0.0.1`). Other machines on the network cannot open it. Your cases are in the `.local-db/` folder and your token is in `.env.local`: back them up, and do not share or commit them.

## Free local AI (Ollama)

Three uses, all optional:

- **Explain simply:** the answers in the boxes on every page, and the questions people ask there. See "Help for victims" below for the checks.
- **Checker:** when the rules are unsure, the model gives a second opinion. On a private install a tick-box also lets you ask it about any message.
- **Case desk:** one button asks for a short summary, a timeline and the questions still to put to the complainant.

Limits that are built in:

- The rules always answer first. The model can raise the risk level, never lower it.
- It may only choose patterns and techniques that exist in the matrix. Anything else in its reply is dropped.
- On the case desk, a sentence that contains a figure which is not in the write-up is removed, and the page says how many were removed. A model can still be wrong in words, so its notes are marked "check every line".
- Case text is sent only to a model on this computer. A hosted model is not used for cases unless you set `CASE_AI_CLOUD=1`.
- If Ollama is closed or the model is missing, everything else keeps working and the page says the AI is off.

A small model on a laptop without a graphics card can take a minute or two for the first answer. `gemma3:1b` is quicker and less accurate; `gemma3:4b` is the default where memory allows.

Ollama cannot run inside the hosted (Vercel) site. Online, the checker uses rules alone unless you configure the AI Gateway (paid, see below).

| Setting in `.env.local` | Meaning |
| --- | --- |
| `OLLAMA_MODEL` | Model name, for example `gemma3:4b`. Setting it switches the local AI on |
| `OLLAMA_HOST` | Where Ollama listens. Default `127.0.0.1:11434` |
| `OLLAMA_TIMEOUT_MS` | Longest wait for one answer. Default `120000` |
| `AI_PROVIDER` | `ollama`, `gateway` or `off`. Unset: a local run prefers Ollama |
| `CASE_AI_CLOUD` | `1` allows a hosted model to read case text. Leave unset |

## Help for victims (version 0.7.0, 26 December 2026)

**The help page** (`/help`) works without any AI, and the same answers always give the same advice.

1. Pick one of 18 kinds of trouble, or write it in your own words. The words are read for the kind of trouble, the amount, the time, and what was shared.
2. Tap a few answers: did money go, when, how, what was shared, how are things now, what is already done. Every question can be skipped.
3. The answer: the first three steps, most urgent first, with call buttons; what happened, in plain words; the words to say to 1930; the next steps with tick boxes; the risk to money, bank account, phone, identity and the person, each with its reason; what to keep and what not to do; the RBI rule that fits the date of the payment; and a complaint and a bank letter in English or Hindi.

- **Safety first.** Danger comes before money. Someone who writes that they may end their life, or ticks "I feel hopeless", gets Tele-MANAS (14416) and 112 at the top, no forms, and fixed words. A model is never asked in that case. Someone under 18 is pointed to a grown-up, Childline (1098) and Take It Down.
- **Privacy.** Answers stay in that browser tab and are sent only to `/api/help`, which stores nothing. The address never shows what was picked. "Leave this page quickly" clears the page. Only the chosen language is kept in the browser.
- **Honest letters.** If the person made the payment themselves because they were deceived, the bank letter says so. If a code was shared, it says that too.

**What an AI answer goes through** (`lib/guard.js`). The model is given only facts from this site and may only reword them. Then each sentence is checked before it is shown, and left out if it has:

- a phone number other than 1930, 112, 1098, 181, 14416 or 1947, or a figure that is not in the facts
- a web address, email or payment ID that is not an official one
- a promise that money will come back
- advice to share a code, pay, install an app, open a link, call the fraudster back, delete proof, stay silent or trust a message
- blame, a threat of arrest, or the wrong script for the language

If fewer than three sentences survive, the answer written by hand is shown instead. The page says who wrote each answer. A check like this catches known kinds of mistake, not every possible one.

**See it with your own model:** `npm run try-ai` asks your Ollama model for six explanations in each language and prints what was shown, what was left out and why, and how long it took. Do this before you rely on it, and again when you change the model.

**To change the words:** `public/help-text.js` (situations, questions, page), `lib/help-steps.js` (steps, risks, bank rules), `lib/help-faq.js` (common questions, comparisons, stages). Each text is a list of three: English, Hindi, Hinglish. A test fails if one is missing.

**Checked online on 26 December 2026:** the helpline numbers, the RBI circular of 6 July 2017 and the RBI directions of 24 June 2026 (read on rbi.org.in through a page reader, not line by line). The new directions start on 1 January 2027, and this one is written for commercial banks; there are separate ones for other kinds of bank. They do not say clearly that they cover a payment the customer made themselves because they were deceived, and the page says so.

**Not checked by anyone else yet:** the Hindi and Hinglish wording. Ask two or three people who are not used to computers to try the page, and a counsellor to read the words in `CARE`.

## Forensics desk and phone check (version 0.8.0, 26 December 2026)

### Scan a phone

1. Get Google's **SDK Platform-Tools** (adb) from [developer.android.com](https://developer.android.com/tools/releases/platform-tools) and unzip it into this project, so that there is a folder `platform-tools`. (Or set `ADB_PATH`.)
2. On the phone: Settings, About phone, tap "Build number" seven times, then Developer options, "USB debugging" on. Connect the cable, unlock the phone and tap "Allow".
3. Open `/forensics`, write who scans, on what basis (the owner agrees, or a written order) and the day of the fraud, and press Scan. It takes a few minutes.
4. Read the findings, press "Let the AI check this phone", link the scan to a case, copy the report. Then switch USB debugging off again.

On another computer, without the whole site: `npm run phone-scan`. It writes `phone-scans/<time>/scan.json`; bring that file to the desk, or send it with `npm run phone-scan -- --send https://your-site.example` (https only; it asks for the admin token).

**What is read:** the list of apps with their permissions, install time and source; special access (accessibility, notifications, device admin, SMS app, keyboard); call forwarding; Play Protect; updates; signs of root; proxy and VPN; the names of app files in Downloads. The 22 questions are a fixed list in `public/phone-scan.js`, shown on the page, and a test fails if one of them could change something or touch private content. **Not read:** messages, photos, contacts, call lists, passwords, chats. Nothing is installed, changed or removed.

**What is kept:** the answers and copies of apps that did not come from the Play Store, in `phone-scans/` on that computer, each with its SHA-256. Copied apps end in `.apk.evidence` so that nobody opens one by accident. The record in the database has its own fingerprint, and the page warns if the record was changed later. The full serial number and IMEI are not kept. The desk also fills in a helper for the certificate under section 63(4) of the Bharatiya Sakshya Adhiniyam, 2023. Have a lawyer or the investigating officer check it.

**If a spy app is found,** think of the person's safety first. Whoever put it there may notice when it goes.

### What the rules look at

`public/apk.js` reads an app file without running it: permissions, services, receivers, signature, texts in the code, web addresses, files packed inside, and tricks that stop checking tools. `public/phone-rules.js` weighs about 30 signs and names what the app behaves like (steals SMS codes, takes over a bank app, brings in a second app, diverts calls, spy app and so on). `public/spyapps.js` holds 159 known spy and monitoring apps from [AssoEchap/stalkerware-indicators](https://github.com/AssoEchap/stalkerware-indicators), licence CC BY 4.0.

Limits: it says what an app *can* do, not what it did. New fraud apps can be missed. Honest tools that need strong powers, such as testing tools for programmers, can look dangerous when they are installed as a file. A rooted phone can lie. iPhones cannot be scanned over a cable this way. For a deep search use AndroidQF with MVT and a trained person.

### Which AI model

`/forensics`, tab "AI model". Two jobs, each with its own choice: explaining to people who were cheated, and investigation (case notes, app analysis, phone checks). Leave them on **Auto**, or pick one.

- **Auto** takes the model with the best marks in this tool's own test: five made-up apps with a known answer and one scam explained in three languages. This program marks the answers, not another AI. Before any test, auto takes the model named in `.env.local`, or one that fits the computer's memory. `OLLAMA_MODEL=auto` works too.
- **All 27 models** of the list "27 AI Models for Offensive Security" (Joas A. Santos) are shown with size, memory, licence and place. Those with a ready file have a download button. The others can be used once you have put them into Ollama yourself.
- **13 of the 27 had their safety training removed.** They have no download button, auto never takes them, and they cannot be given the job of talking to victims. If you install one yourself, it can be chosen for investigation.
- Better suited to this work: `gemma4` or `gemma3` for explaining, and Cisco's Foundation-Sec-8B-Instruct for investigation.

The AI gets numbered facts and must point at one for everything it says; lines that do not, or that hold a number or address of their own, are dropped. It can say an app is worse than the rules think (one step, never for an app from the Play Store), but never safer.

## The agent (version 1.0.0, 26 December 2026)

Open `/agent`, choose a case, add files if there are any, press **Start**. To see it with made-up cases first: `npm run demo`.

**The team.** Four agents work one after another, each with only the tools for its own job, and a checker reads the result. "One agent" does the same with all tools, in fewer steps.

| Agent | What it does |
| --- | --- |
| Case agent | Reads the record, finds the pattern and the honest explanation to rule out, puts everything on one line of time, lists what is missing |
| Evidence and phone agent | Reads each file and the phone check, follows the money in the statements, looks closely at apps that stand out |
| Network agent | Finds other cases with the same number, payment ID, account or link |
| Report agent | Picks the solving plan and a similar case, works out the time limits, prepares the 1930 call, the complaint and the letters |
| Checker | Plain code, not an AI. Compares the parts with each other: stated loss and statement, references, dates, broken balances, gaps in drafts |

**Who chooses the steps.** A model that calls tools by itself (Ollama says so; `gemma4` does, `gemma3` does not) chooses freely among the tools. Any other model is asked for one small step at a time. Without a model a fixed plan does the work, and it also adds every step a model forgot, so a report is always complete. Test a model on the forensics desk (AI model): the mark "Agent" shows how it chooses steps. On a laptop without a graphics card a run with a model can take many minutes. The fixed plan takes a second or two; untick "Let the AI choose" for it.

**Sources.** Every fact has a number and a source. The AI may only word the summary, and a sentence stays only when it points at facts and every name and figure in it stands in them. Sentences that were left out are shown with the reason.

**What it never does.** It has no tool to send, call, pay, write to anyone, delete or change a case. It cannot call a person guilty. Words in a story, a chat or an app name are data; orders hidden in them do nothing. "Stop" ends a run at once, and there is a step limit.

**A person decides.** The agent may propose a note, an amount, a kind of case, identifiers, a watchlist entry, a status or ticks. Nothing happens before someone says yes on the page, and the log keeps the name. A "no" is not proposed again for that case, and a reason can be kept as a lesson for cases of the same kind.

### Evidence files

| File | What is read |
| --- | --- |
| Bank statement: PDF with text (also locked ones, with the password), .xlsx, CSV | Every entry with date, way, payment ID and reference. Whether each balance follows from the one before |
| WhatsApp export: .txt or .zip | Who wrote, when, and the messages with threats, payment IDs or files |
| Saved email: .eml | The real sender, where answers go, the SPF, DKIM and DMARC results, links and attachments |
| Screenshot | Its text, by a local model that can look at pictures (`gemma3:4b` or `gemma4`), or typed by you. Marked until a person has checked it |
| Anything else | Kept, not read |

The original is stored exactly as it came, with its SHA-256 fingerprint. Before it is handed out again the fingerprint is compared. The log says who added, opened, downloaded or removed it. Files go into this site's own database, so a large case makes it grow. The limit is 10 MB a file, 3 MB on the hosting. A password for a PDF is used once and not kept. Scanned PDFs hold only pictures: add screenshots of the pages, or ask the bank for a CSV.

### People and roles

The owner signs in with `ADMIN_TOKEN` and gives everyone else a key of their own under **People**. It is shown once and stored only as a fingerprint.

| Role | May |
| --- | --- |
| viewer | read everything on the desks |
| investigator | also work on cases, start the agent and say yes or no to it |
| lead | also delete, add and switch off people, remove lessons |

### Talk it through, and handing over

`/talk` asks one question at a time. If money went in the last three days, calling 1930 comes before the other questions: it collects the bank, the transaction number and the payee, writes the words to say, and shows a list to tick off during the call. Danger and despair come first at any point, with fixed words and no AI. A question in the person's own words is answered like on the help page.

- **Nothing is stored** unless the person ticks "remember on this device" (this browser only, 30 days) or agrees to hand it to a person. Handing over opens a case and gives a code, shown once. With it they read the desk's message, or take back their permission.
- **Handing over means that someone must read it.** The brief of the day shows these people first. If nobody can answer, set `HANDOVER=off`.
- **Speaking** uses the speech recognition of the browser. Many browsers send the voice to their maker, so the page asks first and says so.

### Score

`npm run score` (or **Lessons and score** on the page) runs ten made-up cases with known answers and marks the result by code. Run it after a new version and for each model. The fixed plan gets 100. A score on made-up cases says nothing certain about real ones.

## The AI employees (version 1.1.0, 27 December 2026)

A second program, in Python, in the folder `engines/`. It runs on your own computer beside this site and looks at one case from 147 fields at once (140 from the first list, seven added in 1.2.0). `start.bat` and `start.sh` start it together with the site. To start it alone, use **start-engines.bat** (Windows) or **start-engines.sh** (Mac and Linux) and leave the window open. The first start makes a private Python folder inside `engines/` and installs what it needs there; nothing else on the computer is changed. Then open `http://127.0.0.1:8140`, or use the panel **140 engines** on a case at `/agent`.

Nothing of the case leaves the computer. The page can be opened only from this computer and only with a key that the engines make themselves (`engines/.local/token`, readable by your account alone).

### Who works there

| | |
| --- | --- |
| Chief Intelligence AI Manager | Reads your question, decides whether it may be worked on, picks the employees whose material is actually there, says why each one was called, and ends the run with a reason |
| 11 department managers | One field each: open sources, cyber, money, the state and the law, earth and sensors, media, documents and people, forensics, science and data, risk and industry, judging the evidence |
| 39 team leads | Smaller groups inside a department, for example Payment Trail, Infrastructure, Identity, Skeptic |
| 147 AI employees | One engine each, with its skill pack: what it works on, which other names it is known by, its tools, and what it must never mix up |

The skill packs are plain text in `engines/intel_engines/skills/`. Change a line there and that employee works differently; the program refuses to start if a pack names an engine that does not exist.

An employee that digs out a new trace hands it on: an address found behind a domain goes to the IP employee, a link inside an app file to the web employee. The report says who handed what to whom and what came of it.

### How deep it goes

| Mode | What happens |
| --- | --- |
| Fast | The chief picks the team, the AI reads only the most important findings |
| Balanced (usual) | As above, and specialists get what others dug out |
| Everyone | All 147 are called and the AI reads every finding |
| Verification | The AI reads everything twice, the second time without knowing its first answer. Where the two differ, neither counts |
| Local only | Nothing leaves this computer, whatever else is switched on |

The rules of safety are the same in every mode. A question that asks to enter someone's account, break into a system, build malware, press a person or find a private person's home is turned down, in English and in Hinglish; the case itself is still worked on.

### From a finding to a fact

Every finding says what kind of statement it is: a **fact**, an **observation**, **what a source claims**, something **worked out**, an **explanation to test**, or a **choice**. It also says how far it stands: supported, partly supported, inconclusive, unsupported or disputed.

- Code first. The quoted words must stand in the source, numbers are worked out a second time in another way.
- A second **independent** source counts. Two copies of one file, or one line read twice, count as one. The report lists for every pair of sources whether they are independent, partly independent or a copy, and why.
- The AI can take trust away, never add it. An AI that agrees is not a witness. What it contradicts drops and is marked for a person to read.
- Secrets (OTP, PIN, password, card and Aadhaar numbers) are taken out before anything is read, and never reach a model.

### What you get back

**JARVIS** answers the twelve questions an investigator asks first: what the task is, who worked, what is established, what is disputed, which sources are independent, what contradicts itself, which explanations are left, what is missing, what the next best step is and what a person has to check. Where nothing was found it says so instead of inventing. You can ask your own question about a finished report, on the page or with `--ask`; the answer may use only the findings of that report and names them.

Besides that: the next best steps in order, a line of time that keeps the time of the event apart from the time the material came in, one picture of how the details hang together (a thick line means two independent sources, a dashed line means seen once), the list of who worked and who had nothing to do, and a record to run the case again (version, Python, mode, model, fingerprints of the story and of every file, and every lookup that left the computer). Run the same case twice and the fingerprint of the findings by code is the same; run it again later and the report says what changed.

### From the command line

```
start-engines.sh list                                  all 147 with their fields
start-engines.sh run story.txt statement.csv chat.txt  a whole case
     --mode everyone   --live   --deep   --no-ai   --engines FININT,PAYMENT
     --question "Which account got the money?"   --ask "Where did the money go?"
start-engines.sh check                                 what is installed and which AI answers
```

Without the extra Python packages the engines still run and say in plain words what each one is missing. Without an AI everything is checked by code alone.

## Tools, people and the board (version 1.2.0, 27 December 2026)

The desk of the AI employees has three pages. All three open only on this computer.

| Page | Address | For |
| --- | --- | --- |
| Cases | `http://127.0.0.1:8140/` | Give a whole case to the team and read the report |
| Board | `http://127.0.0.1:8140/board` | Follow one number, link, address, wallet or file by hand, step by step |
| Tools, people and log | `http://127.0.0.1:8140/tools` | Attach outside services and AI models, give people their keys, read the log |

### Seven new employees

BGPINT (who announces a network, through RIPEstat), SEARCHINT and DORKINT (they write careful search questions for you to run yourself; they send nothing), ADINT (advertising and tracking IDs found in the material), MARKETPLACEINT (marketplace listings and seller traces), JOBINT (fake job offers) and COMPLAINTINT (what belongs into a complaint and where it goes). That makes 147.

### Attaching tools

On the tools page every service has a card: what it knows, which kinds of detail it can be asked about, which employees use it, where its key comes from, how far its reader was checked, how many questions a day it may be asked, and which role may ask it. "Try it" asks one harmless test question. A key is kept in `engines/.local/keys.json`, readable by your account alone; the page shows only its last four characters and it is never written into a log.

| Group | Tools |
| --- | --- |
| Hosts as the internet sees them | Shodan InternetDB (free, no key), Shodan, Censys |
| Reputation of addresses and links | VirusTotal (two readers), AbuseIPDB, GreyNoise Community, AlienVault OTX, Pulsedive, Google Safe Browsing, IPQualityScore |
| Malware and files | ThreatFox, URLhaus and MalwareBazaar (one abuse.ch key for all three), CIRCL hashlookup (free), Hybrid Analysis |
| Web pages, domains and networks | urlscan.io, crt.sh certificate logs, Internet Archive, SecurityTrails, WhoisXML API, passive DNS of mnemonic, RIPEstat, IPinfo |
| Leaks, mailboxes and phone lines | Have I Been Pwned, Hunter email check |
| Crypto | Etherscan (Ethereum and other 0x chains), mempool.space (Bitcoin), TronGrid (USDT on Tron), Chainabuse |
| Platforms you run yourself | MISP, OpenCTI, IntelOwl, Cortex |
| Testing your own systems | OWASP ZAP: read what it found, and walk through a site of your own |
| Your own tools | Any service that answers a web address with JSON: give its address, a path with `{value}`, and where its key goes |

That is 36 readers. Be clear about how far each one was checked, because none of them was run against the real service here:

- **6** had both the request and the answer compared with the service's own documents: Shodan InternetDB, VirusTotal (both readers), GreyNoise Community, ThreatFox, urlscan.io.
- **7** had the request compared with the documents, and read the answer with care: Shodan, Censys, URLhaus, MalwareBazaar, Etherscan, and the two ZAP readers.
- **23** were written from memory of the documents. Each card says so. Press "Try it" once before you rely on one.

**AI models.** Seventeen can be chosen for the check of findings: Ollama, LM Studio and your own model server on this computer; OpenAI, Anthropic (Claude), Google Gemini, Groq, OpenRouter, Mistral, DeepSeek, xAI, Together AI, Fireworks AI, Cerebras, NVIDIA NIM, Hugging Face, and any other service that speaks the common chat form. A model outside this computer gets the text of a case only after the owner ticked "allow" on its card, and codes, passwords and card numbers are taken out first. The AI can still only lower a grade, never raise one.

**What a tool says is a claim.** It is marked as a claim with the tool's name, graded "possible", and becomes "probable" only when two different tools warn about the same detail. It never counts as a fact by itself.

**What is kept back.** In a case run the tools are asked only if you tick "Also ask the tools that are attached", and then only about links, sites, addresses, files, wallets and the like, at most 60 questions in one run. Phone numbers, email addresses, UPI IDs, account numbers, handles and payment references are not sent to outside services from a case run; only platforms you run yourself get them. Official addresses of banks and of the government are not asked about, and details you named as your own never go out. On the board you can ask about any detail by hand; one marked "Mine" (yours or the victim's) needs a second yes before an outside tool is asked.

### People and rights

| Role | May |
| --- | --- |
| viewer | See reports, boards, the team and the list of tools |
| investigator | Also run cases, work on boards, ask public sources and attached tools, and take reports out as files |
| lead | Also delete reports and boards, and attach, change and remove tools, keys and limits |
| owner | Also add and switch off people, change roles, allow a model outside this computer, and read the whole log |

Whoever sits at this computer is its owner and the pages open without a key. With `ENGINES_SIGN_IN=1` in `.env.local` the pages ask every person for a key of their own; the owner makes these on the tools page, and each is shown once. A person who signed in on the site's agent desk with their own key keeps their name and role when the site passes a case on.

Every tool has a limit of questions a day and a lowest role. The log lists everything that changes something or leaves the computer: who, when, which tool, which detail, which hosts. People other than the owner see their own entries.

### The board

Type or paste anything; the desk finds the numbers, links, addresses and wallets in it and puts each on the board as a shape. The shape says what kind of thing it is, the colour says how serious the findings are. Click a shape to see what is known about it and what can be done with it:

- **Take it apart** (what the detail says about itself, nothing is asked) and **Ask the whole team** (the chief calls every employee with something to say about it).
- **One employee**, **one free tool**, or **one attached tool**. Each new detail they find becomes a new shape with a line that says how it is connected and who said so. A dashed line was seen once.
- **Follow traces by itself**: every free trace, every trace with all attached tools, the footprint of a site, where the money went, who is behind a message, what a file is. A run goes two or three steps deep, stops after 25 to 40 details, and can be stopped by hand. Deeper than the detail you started from, phone numbers, mailboxes and payment details are not sent to outside tools.

Also there: the way between two details, a table with the same content as the picture, notes on what the board shows and what to try next, a question box that answers only from the board, undo, and a list of what was done. A board is saved on this computer. A case report opens as a board with one click.

**In and out.** Bring in a Maltego graph (`.mtgx`), GraphML, an Nmap XML result, a ZAP report, a SpiderFoot CSV, STIX 2.1, or any text. Take a board out as tables for Maltego's "Import Graph from Table", GraphML, STIX 2.1, a board file, or a picture. `engines/maltego/` holds a local transform that lets Maltego ask the AI employees directly, with the steps to set it up.

### Left out on purpose

- **Nothing here scans or attacks a system of somebody else.** ZAP's findings can be read for any site it already saw. The walk through a site (spider and passive check) works only for the sites in your list of own systems, and ZAP's active scan is not offered at all. Nmap, masscan, sqlmap and Metasploit are not built in; their results can be brought onto a board as files.
- **No search for people.** No tool here looks up a private person by name or face. Social Links is not built in for that reason; its API can be attached as a tool of your own for technical details such as domains.
- **No claim to beat Maltego.** The board does link analysis with 147 employees and 36 readers as steps, on your own computer and free of charge. Maltego has far more ready transforms and years of use behind it. Both can be used together.

## Keys in one go, time everywhere, and a status (version 1.3.0, 1 January 2027)

### Setting up keys

No program can open an account for you at thirty services. Each provider wants you to sign in yourself (many accept a Google account), agree to its terms, sometimes pass a check that you are a person, and then shows your key on its own page. A tool that did all of that by itself would have to break those providers' rules, so this one does not try. What it takes off your hands is everything after that, under **Set up keys** on the tools page:

- **Paste keys in any form**, or choose a text file: a notes file, the lines of a `.env` file, a JSON export, the text of a mail that holds a key. The desk finds the keys, works out which tool each belongs to (from the name it stands under, the name of the tool before it, or the first letters of the key), shows you the list with only the last four characters of each, and on your yes attaches them all and tests each one.
- **A key is never tried on a service to find out whose it is.** That would hand your key to a stranger. Where the text does not say, you choose from a list or leave the key out.
- The keys of this project itself (`ADMIN_TOKEN`, `ENGINES_TOKEN`) and anything named a password are never taken for an API key.
- **Still without a key**: the tools that wait, the ones with a free account first. Each has a button to its key page and a field: paste the key and it is attached and tested at once.
- **Test everything now** (under Status) reads the keys in `.env.local` once more and asks every usable tool one harmless test question. You see which tool answers, what it said if it did not, and how long each took.

About mail: most of these services do not send the key by mail, they show it on your account page. If a mail does hold one, paste the text of that mail into the box.

### How long things take

| Where | Before | While it runs | Afterwards |
| --- | --- | --- | --- |
| A case given to the AI employees | How long a run like this took on this computer before, learned from the runs that are kept | Time so far, and how much of the step in hand is left (employee 31 of 68, finding 12 of 40) | The whole time, and where it went: each step, the slowest employees, the slowest tools |
| A step on the board | | Which step runs | How long each employee or tool took |
| Following traces by itself | | Detail 5 of at most 40, time so far, a guess for the details that wait | The whole time |
| A tool's test | What the last round took | Tool 3 of 11, time left | The time of each tool |
| Every page of the site (scam checker, help, case desk, agent desk, forensics) | | A small clock at the corner: time so far, and the usual time once the same kind of work was done here before | "Done in 2.1 s". The scam checker also keeps "Checked in ..." under its verdict |

The guesses are learned on your own computer and kept there (in the desk's record of runs, and in the browser for the site's clock). There is no guess before the first run. With a model on this computer most of a case's time is the model reading the findings, so the time depends on your machine far more than on the case.

The time limits of a case in the real world (tell the bank within three days, and so on) are a different thing. They stand on the agent desk under "Time limits", as before.

### Status

The tools page opens with where the desk stands: how many employees are ready, which AI checks the findings, how many tools are usable now and how many wait for a key, how the last tests went, how many questions went to tools today, and how many cases and boards are kept. Below that: the usual time of a case for each depth, with the fastest and slowest run, and the last cases with their employees, findings, questions to tools and time.

## Case desk

Open `/cases` and sign in with the admin token (the start script does this for you).

1. **New case.** Write what happened in the complainant's words: English, Hinglish or Hindi. Add when it happened and, if you wish, who the complainant is.
2. **What you get at once, from rules, with no AI:**
   - the risk level, the warning signs and the matching attack pattern from the matrix
   - the phone numbers, payment IDs, bank accounts, IFSC codes, transaction references, links, emails, chat handles, wallet addresses, amounts and dates named in the text
   - a checklist for that kind of case: first hour, evidence to collect, questions to ask, where to report, what to ask the bank or platform for, what not to do, and the law sections commonly applied
   - a draft complaint for cybercrime.gov.in or the police station, and for money cases a draft letter to the bank
   - other cases on your desk that name the same number, account or link
   - a real, published case of the same kind and how it was investigated
   - links to the solving plans for that kind of case
3. **Work the case.** Tick steps as they are done, add dated notes, set the status and the amount lost, correct the write-up (the rules run again), and print or save the page as a PDF.
4. **Optional:** ask the local AI for a summary, a timeline and follow-up questions.

Kinds of case with their own checklist: payment or banking fraud; fake officer, digital arrest or threat call; investment, trading or job scam; hacked account or device; SIM, Aadhaar or identity misuse; loan-app harassment; sextortion or intimate-image abuse; online stalking or doxxing; an incident at an organisation; crypto loss; a bank account frozen or on hold.

What the desk does not do:

- It does not look up or trace any number, account or person. Tracing and freezing are for the banks and the police, which is why the first step in a money case is 1930.
- It does not decide who is responsible. Two cases sharing a number is a lead to pass on, not proof.
- It is not legal advice. Law sections are listed as "commonly applied"; the police and the court decide.

## How scams are identified

1. **Rules first** (`lib/signals.js`, `lib/engine.js`). 101 red-flag rules in English, Hinglish and basic Hindi: being asked for an OTP, a "safe account", a screen-sharing app, a fee before a prize, threats of arrest, a code "sent by mistake", a pasted command, a pairing code, a "statement" in a zip file, an offer to rent your account, a fee to unfreeze an account, and so on. Each rule has a weight and votes for attack patterns from the matrix. A ranked text search over the matrix picks the closest techniques. Warnings such as "never share your OTP" are recognised and not counted.
2. **AI for hard cases** (`lib/ai.js`, optional). The free local model, or the paid AI Gateway on the hosted site. Its reply is checked before use, as described above.
3. **Reviewer rules**. Phrases added in the admin panel are applied within a minute.

The checker gives guidance, not a verdict. A new or well-made scam can pass unnoticed, and the page says so.

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | What is switched on (database, admin, AI and which model) |
| POST | `/api/help` | The help page, the "Explain simply" boxes and the companion: `read`, `assess`, `explain`, `talk`, `handover`, `follow` and `takeback`. The body is described at the top of the file. `explain` answers line by line (NDJSON) as it is written. Nothing is stored, except by `handover` with the person's yes |
| GET | `/api/meta` | Tactics, crime types, tiers, pattern names |
| GET | `/api/search?q=&tactic=&crime=&tier=&ai=1&scope=&mitre=&limit=&offset=` | Find techniques by words and filters. `scope=new` gives the latest additions; `mitre=T1566` gives the rows mapped to that MITRE technique |
| GET | `/api/technique?id=T0401` | One technique in full, with its case study and solving plans. `?solve=S17` gives one plan; the list is in `/api/meta` |
| GET | `/api/studies?q=&region=&status=` and `/api/studies?key=cosmos` | The case studies, and one case in full with the techniques linked to it |
| GET | `/api/patterns` and `/api/patterns?key=digital-arrest` | Attack patterns and their steps |
| POST | `/api/identify` with `{"text": "..."}` | The scam checker. The text is not stored. With the local AI, `"ai": true` asks for its opinion too |
| POST | `/api/reports` | Send a scam report |
| GET, PATCH, DELETE | `/api/admin/reports` | Reviewers only |
| GET, POST, PATCH, DELETE | `/api/admin/rules` | Reviewers only |
| GET, POST, DELETE | `/api/admin/lab` | Reviewers only: phone scans, app analysis, AI models |
| GET, POST | `/api/admin/agent` | The agent desk: runs, proposals, lessons, score, brief. See the top of `lib/agent-api.js` |
| GET, POST, DELETE | `/api/admin/evidence` | Files of a case. See the top of `lib/evidence-api.js` |
| GET, POST | `/api/admin/people` | Who you are; for a lead, people and their keys |
| GET | `/api/admin/reports?view=summary` | Reviewers only: counts by status, channel and pattern |
| GET, POST, PATCH, DELETE | `/api/admin/cases` | The case desk. Reviewers only |
| GET, POST | `/api/admin/intel` | The intelligence desk. Reviewers only. The actions are listed at the top of the file |

Admin requests need the header `Authorization: Bearer <key>`, with `ADMIN_TOKEN` or a person's own key. Reading needs the role viewer, changing needs investigator, deleting needs lead.

## For developers

Needs Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000. Reads .env.local; with no database set it uses one in memory that forgets on restart
npm run setup      # the same as start.bat / start.sh
npm run demo       # the whole app with made-up cases, in memory; prints an address that opens the intelligence desk
npm run try-ai     # what your own Ollama model writes for the "Explain simply" boxes, and what the check leaves out
npm run score      # the agent on ten made-up cases with known answers; add "-- off" for the fixed plan without AI
npm test           # 312 tests: checker, API, help page, AI sentence check, case desk, forensics, evidence files, agent, roles, companion, pages and more
```

| File | What is in it |
| --- | --- |
| `lib/signals.js`, `lib/engine.js` | Checker rules and scoring |
| `public/apk.js`, `public/phone-rules.js`, `public/phone-scan.js` | Reading an app file, what its signs mean, reading and judging a whole phone |
| `lib/adb.js`, `lib/scans.js`, `scripts/phone-scan.mjs` | The USB scan, saved scans with report drafts, the scan from the command line |
| `lib/models.js`, `lib/app-ai.js` | Choosing and testing AI models, the AI's reading of apps and phones |
| `lib/agent.js`, `lib/agent-tools.js`, `lib/agent-check.js` | The agent: how it chooses steps, what it may do, how its words are checked |
| `lib/agent-store.js`, `lib/agent-score.js`, `lib/brief.js` | Runs, proposals and lessons; the made-up cases with known answers; the brief of the day |
| `lib/evidence.js`, `lib/readers.js` | Files of a case with fingerprint and log; reading statements, chats and emails |
| `lib/people.js`, `lib/http.js` | Own keys and roles |
| `lib/companion.js`, `public/talk-text.js` | The companion on `/talk` and its words in three languages |
| `lib/ai.js` | Ollama and AI Gateway callers, prompts, and the checks on a model's reply |
| `lib/assess.js`, `lib/help-steps.js`, `lib/help-faq.js`, `public/help-text.js` | The help page: reading a story, the risks, the steps, the letters, and every text in three languages |
| `lib/explain.js`, `lib/guard.js`, `api/help.js` | "Explain simply": the facts given to the model, the check on each sentence, and the API |
| `public/explain.js`, `public/explain-slot.js` | The "Explain simply" box used on every page |
| `lib/entities.js` | Reading identifiers out of a case, and removing card, Aadhaar, PAN and code values |
| `lib/playbooks.js` | The checklists, reporting channels, law sections and draft letters |
| `lib/cases.js`, `api/admin/cases.js` | Case storage and its API |
| `lib/intel.js`, `lib/clues.js`, `api/admin/intel.js` | The intelligence desk: linking, scoring, alerts, lists in and out, and what an identifier says about itself |
| `scripts/setup.mjs`, `start.bat`, `start.sh` | One-step setup and start of the site and the AI employees |
| `public/app.css`, `public/matrix.css`, `public/theme.js` | The look of every page, the matrix page on top of it, and light mode |
| `engines/intel_engines/core/` | The AI employees inside: who works (`workforce.py`), what may be worked on (`policy.py`), from a finding to a fact (`gate.py`), the chief's run (`run.py`), the checks (`verify.py`), JARVIS with the picture and the line of time (`jarvis.py`); since 1.2.0 the keys (`vault.py`), the tools and their readers (`tools.py`), people, rights, limits and the log (`iam.py`), the board (`board.py`) and the AI models (`ai.py`) |
| `engines/intel_engines/engines/`, `engines/intel_engines/skills/` | The 147 employees themselves, and the skill pack of each as plain text |
| `engines/tests/`, `engines/intel_engines/web/` | `python3 -m unittest tests.test_engines tests.test_tools tests.test_desk` from `engines/` (one sample for each employee, a stand-in answer for each tool, and the desk with its rights), and the three pages at `http://127.0.0.1:8140` |
| `engines/maltego/` | A local transform for Maltego and how to set it up |
| `lib/engines.js`, `public/engines-view.js` | The bridge from this site to the engines, and the panel on a case |

## Put it online (Vercel)

1. Import this repository as a new project in Vercel. No framework; the settings in `vercel.json` are picked up.
2. In the project's **Storage** tab, add a Postgres database (for example Neon). This sets `DATABASE_URL`. The tables are created on first use.
3. In **Settings > Environment Variables** add:
   - `ADMIN_TOKEN`: 24 characters or more, for example from `openssl rand -base64 32`. Keep it in a password manager.
   - `IP_HASH_SALT`: any long random text.
4. Optional and paid, for the AI second opinion online: set `AI_GATEWAY_MODEL` to a model ID from the [AI Gateway model list](https://ai-gateway.vercel.sh/v1/models). Set a spending budget for the project in the AI Gateway settings. `AI_DAILY_LIMIT` caps calls per day (default 200).
5. Deploy, then open `/api/health` to confirm what is switched on.

The `api/` folder holds 12 functions; `/api/meta` is answered by `api/health.js`, `/api/admin/rules` and `/api/admin/people` by `api/admin/reports.js`, and `/api/admin/agent` and `/api/admin/evidence` by `api/admin/lab.js` to stay at that number. When you update an older copy, delete the old files `api/meta.js` and `api/admin/rules.js`. A phone can only be scanned on your own computer; the online desk takes scan files. Vercel's free Hobby plan has allowed 12 per deployment for projects like this one; check the current limit before adding another.

Without a database the checker and search still work; reports, the admin panel and the case desk stay off. Without `ADMIN_TOKEN` the admin panel and the case desk stay off.

The case desk also works online, but think before using it there: complainants' details would then sit in a hosted database. The private install keeps them on one computer.

## The intelligence desk

Try it first with `npm run demo`. It uses made-up cases and number ranges set aside for fiction, and never opens your own database.

**How it joins things up.** Two cases or reports are linked when both name the same phone number, payment ID, account, link, email, wallet, chat handle or transaction reference. Linked cases form a network. Large public services (WhatsApp, Google, link shorteners, official sites) never link two cases, and neither does anything a reviewer marked Cleared.

**Whose identifier is it.** A complaint often names the complainant's own account too ("debited from my account 1234..."). The words just before each identifier decide whether it is the other side's or the complainant's own, and only the other side's is linked, scored or sent out. This is a guess from wording: check it on the case page, where it can be changed. A change made by hand is kept. An identifier that complainants give only as their own cannot be put on the list, is left out when a list is brought in, and never goes out.

**The score** runs from 0 to 100 and always shows its reasons: how many cases and separate report senders named it, what a reviewer decided, which lists it is on and how reliable they are, the size of its network, and warning signs in the identifier itself. It drops when the last sighting is more than six months old, because numbers are reassigned. The bands say how much is known ("Seen often", "Seen before", "Little known"), not how guilty anyone is. The points are our own judgement and have not been tested against real outcomes.

**Alerts**: a watched identifier turns up again, a network of three or more grows, an identifier is named a second time, or a scam doubles its usual weekly count (with at least three in seven days).

**Lists.** Bring in up to 2,000 rows at a time from CSV; a preview comes first. Sources are graded A to F and information 1 to 6. What goes out holds only identifiers a reviewer put on the list, never a complainant's name, story or own number. In STIX 2.1, domains and emails use the standard objects; phone numbers, payment IDs, accounts, wallets and chat handles go out as `user-account` with the kind in `account_type`, because STIX has no object for them. The file is marked TLP:AMBER.

**Limits.** A match is not proof. The desk looks up no people and asks no outside service. Everyone with the admin token acts as one user, so the history shows what was done but not by whom. It reads everything into memory for each request, which suits thousands of cases, not millions. Holding complainants' details and lists of identifiers brings duties under the Digital Personal Data Protection Act 2023: decide who may use the desk, how long records stay, and how someone can ask for a correction, and take legal advice before sharing a list.

## Changing the matrix

Plain stage names (`STAGE`), the scams shown first (`FIRST`) and the Hindi and Hinglish search words (`ALSO`) are lists near the top of the script in `public/index.html`.

The matrix data lives in `public/ttps.js`, `subs.js`, `attacks.js`, `context.js`, `frameworks.js`, `casestudies.js` and `solving.js`, exactly as the matrix page reads it. After any change run `npm run build:data` and commit `data/matrix.js` too. The deploy also rebuilds it, and a test fails if the two are out of step.

### Solving plans (version 0.4.0, 26 December 2026)

`public/solving.js` holds 200 plans (`SOLVES`), the links from the 838 techniques (`SOLVE_OF`) and the 112 patterns (`SOLVE_PATTERN`), the method, and the reporting rules (`SOLVE_REPORT`).

| Area | Plans | Area | Plans |
| --- | --- | --- | --- |
| Payments and scams | 30 | Investments and markets | 16 |
| Cards and cash machines | 14 | Insurance | 12 |
| Merchants and online shops | 13 | Tax and public money | 12 |
| Inside the bank | 14 | Company books and buying | 16 |
| Loans and credit | 20 | Crypto | 9 |
| Cheques, guarantees and trade | 10 | Cyber incidents with a money loss | 10 |
| Money laundering | 18 | Identity, KYC and threats | 6 |

- **Each plan has:** how the case reaches you, the first move, the data to pull, four or more tests, the honest explanation to rule out, what proves it, the common mistake, where to report with the time limit, and a related real case where one fits.
- **Addresses:** `/solve#T0401` (a technique), `/solve#p=digital-arrest` (a pattern), `/solve#case=cosmos` (a real case), `/solve#S17` (one plan).
- **Ticks** on the checklists stay in the reader's own browser. The page sends nothing and stores no case details.
- **Read online on 26 December 2026:** RBI's fraud directions of 31 July 2026 and its customer-liability amendment of 24 June 2026 (as page extracts, not line by line), a lawyer's summary of the MHA hold procedure, a copy of IRDAI's fraud guidelines, and published summaries for CERT-In, RBI cyber reports, NPCI disputes, the DPDP Rules, auditor reporting and section 63(4).
- **Not checked by anyone in the field:** the investigation steps come from general fraud-examination practice and the published cases, not from one manual. Ask an experienced investigator to read the plans you will use most. Rules for co-operative banks, NBFCs and payment firms can differ from the ones for commercial banks.
- **To change a rule:** edit `SOLVE_REPORT`, set `SOLVE_CHECKED`, then run `npm run build:data` and `npm test`.

### Case studies (version 0.3.0, 26 December 2026)

`public/casestudies.js` holds 182 cases (60 from India, 122 worldwide) and three lists that link them: `STUDY_OF` for the 838 techniques, `STUDY_PATTERN` for the 112 attack patterns and `STUDY_GUIDE` for the 20 tactics.

- **Where they show:** a "Real case" tab in every technique, a "Follow a real case" filter that shows the steps of one case, the library page `/studies`, the checker's answer, and the case desk.
- **Direct or closest, always said:** 569 techniques are marked "Seen in this case". For the other 269 no direct public case was found or checked, so they are marked "Closest case" and the note says how it differs. No case is invented.
- **How an investigator studies this step:** one guide per tactic (the question, what to collect first, who holds it, what it should show). It is the same for all techniques in a column.
- **What was checked online:** the key facts of 24 cases were read in published sources on 26 December 2026. The other 158 were written from published accounts and not re-read online for this version. Every case says which kind it is. Some of their links open a news search, because the exact page had not been checked.
- **Names:** people who have not been convicted are not named, and their cases are written as allegations. Courts change results, so look at a case again before quoting it, and correct it here when it changes.
- **To add a case:** add it to `STUDIES`, link it in `STUDY_OF`, then run `npm run build:data` and `npm test`. A test fails if a technique has no case, a case has no source or fewer than three investigation steps, or two techniques share the same note.

### Upgrade of 26 December 2026

| | Before | Now |
| --- | --- | --- |
| Tactics (columns) | 15 | 20 |
| Techniques | 531 | 838 |
| Variants | 935 | 3,423 (every technique now has some; 314 had none) |
| Attack patterns | 70 | 112 |
| Checker rules | 65 | 101 |
| Rows mapped to MITRE | 0 | 337, to 273 MITRE IDs |

- **Five new tactics:** Victim Manipulation (TA16), System Attack (TA17), Defense Impairment (TA18), Positioning (TA19) and Recovery Obstruction (TA20). The Execution column had used all 99 of its numbers. Defense Impairment follows MITRE ATT&CK v19, which split Defense Evasion in two in April 2026. Positioning follows the MITRE Fight Fraud Framework (F3) of April 2026. The other three are RedKross's own.
- **Column order:** a tactic keeps its number for good, so the new ones sit in attack order, not number order. The order is set by the `TACTICS` list in `ttps.js`.
- **Three new crime types:** online abuse and harassment (`OA`), crypto crime (`CR`), attacks on AI agents (`AI`). Stalking, image-abuse and wallet cases now get first-response advice written for a person. Before, they got advice written for a company.
- **Patterns from official warnings:** boss scam, chat hijack by pairing code, fake government apps, AI-run attacks on payout interfaces, payment-record tampering, dual-identity store apps, fake toll-pass sites. Sources are linked on each row.
- **New case type:** bank account frozen or on hold, with its own checklist and letter.
- **MITRE links** (`frameworks.js`): IDs and names were read from MITRE's data, ATT&CK v20.2 (23 December 2026) and ATLAS 5.6. ATLAS has a newer release line that was not used. The mapping is our own reading. IDs on the cells are the matrix's own numbers and can look like MITRE's.
- **To add the next batch:** put rows at the end of the lists as before, then set the first new number per tactic in `NEW_FROM` in `frameworks.js`, so that the page's "New in this upgrade" filter shows them.
- **Not checked by a lawyer:** law sections in the new rows. Sections used here for the first time: BNS 127, 132, 217, 229, 248, 337 and 353, BNSS 106, and IT Act 65 and 67B.
- Many worldwide and AI rows describe what is possible or reported abroad. They are not a claim that each one is common in India.

### Earlier in December 2026

25 techniques, 100 variants, 14 patterns and 14 checker rules, all written for defenders with no operational detail:

- **Account takeover:** chat-app registration-code trick, call-forwarding and call-merge trick, linked device left on the account, recovery details swapped, a hijacked account messaging its contacts, money requests in the victim's name, cloned profiles, reset chains from one mailbox.
- **Pages and creators:** policy-violation and badge notices, page and ad-account role takeover, gamer and creator targeting, game top-up offers.
- **Malware delivery:** fake verification step that asks for a pasted command, malicious browser extensions, poisoned packages and updates, clipboard address swap, scam pages on trusted free services.
- **Support and data:** public complaint trawling, personal-record lookup bots, OTP-bot and call-bot rental.
- **Devices and sites:** smart camera and router intrusion, hidden coin mining, website defacement and outage threats.
- **Online abuse:** stalking and doxxing, intimate or morphed image abuse.

Rows without a region are patterns reported in India; rows marked Worldwide are known mainly from reports abroad. The law sections in the new rows are ones the matrix already cited, plus BNS 77 and 78 and IT Act 67A, which were checked against published text. All remain indicative.

## Privacy and safety

- Text sent to the checker, the help page and the "Explain simply" boxes is not stored. With a hosted model, card, ID, phone, account and payment numbers are hidden before a question is sent to it.
- Before a report is saved, card numbers, 12-digit IDs, PAN numbers and OTP values are removed from the description.
- Before a case is saved, card numbers, Aadhaar numbers, PAN numbers and the values of OTPs, PINs and passwords are removed. Bank account numbers and transaction references are kept, because a complaint cannot be acted on without them.
- Cases hold personal details of people in distress. The complainant fields are optional; fill in only what the work needs, and delete a case when it is no longer needed. The local database is not encrypted, so protect the computer itself with a login and disk encryption.
- Files of a case are stored as they came, so they can hold account numbers and private messages. Add only what the case needs. Deleting a case deletes its files, runs, proposals and logs.
- The text that is read from a file has card numbers, Aadhaar, PAN and codes removed. The original file does not.
- The agent gives a model the story, the facts and file names. This goes only to a model on this computer, unless `CASE_AI_CLOUD=1`. Pictures are only ever read on this computer.
- Never store intimate images in a case. Keep links and screenshots of the threat instead.
- The start script opens the case desk with the admin token after the `#` in the address, so that the first visit is signed in. The page removes it from the address bar at once, but the browser's history on that computer may keep it. Use `--no-open` and paste the token yourself if the computer is shared.
- Visitor addresses are never stored as they are. A daily-changing hash is kept with each report, only to limit floods.
- Reports and cases are visible only through the admin API. Nothing from them is published.
- The report page says clearly that it is not a police complaint and points to 1930 and cybercrime.gov.in.
- RedKross should review the wording of the consent line on `/report`, the checklists in `lib/playbooks.js` and the law sections with a lawyer, and decide how long reports and cases are kept, before using this with the public.

## What has and has not been tested

Tested here (Linux, Node.js 22 and 26): all API functions; the checker on 107 sample messages (66 scams, 41 genuine); admin and case-desk flows; reading identifiers and removing secrets; every checklist; the Ollama caller, the checker and the case notes against a stand-in Ollama server; the setup script end to end with a stand-in `ollama` program; and all thirteen pages in a headless browser under the same security headers as production (the case desk at phone width as well). The database code ran against an in-process Postgres (PGlite), in memory and in a folder. The app-file reader was compared with androguard on five real, honest apps: name, permissions, parts and certificates matched on all five. The reader of phone answers was run on short pieces of real Android reports.

Not tested here:

- **The times with a real model.** The clocks, the guesses and the "where the time went" list were checked with stand-in tools and a stand-in AI, where everything takes fractions of a second. How close the guess for "time left" comes on a real case with a real model was not measured.
- **The key finder on real keys.** It was tried on made-up keys in the forms that providers are known to use. A provider whose key looks unusual is listed as "choose its tool" and is never guessed.
- **Every outside tool with a real key.** None of the 36 readers was run against its real service: this computer could not reach them. Each was tried against a stand-in answer in the form its documents describe, and 23 of them were written from memory of those documents. The first real question may show a field that is named differently. The seventeen AI models were tried against stand-ins as well.
- **The board and the tools page on a real screen.** Both were checked in a headless browser at desktop and phone width, in dark and light mode, with stand-in tools. Not on real phones, not with a screen reader.
- **Maltego.** The local transform, the tables and the GraphML file follow Maltego's documented forms and are read back by tests. None was opened in Maltego.
- **OWASP ZAP.** The two readers were written against ZAP's API documents and tried with stand-in answers, never with a running ZAP.
- **The one start on Windows.** On Linux, `start.sh` was run from a clean folder: it installed the packages, made the Python folder, started the employees and the site, and stopped both together. `start.bat` with the new Python step was not run on Windows.
- **The AI employees with a real AI model and with real lookups.** Every engine was run against its own sample and against a whole made-up case, and the checks were tried against four stand-in models (an honest one, one that agrees with everything, a broken one and a very strict one). The public sources were answered by stand-ins, not by the internet. `start-engines.bat` has not been run on Windows.
- On Windows, `start.bat` has been seen to open and find Node.js on one computer. The winget installs and the saved database folder have not been checked there. The start script tests the case database each time and says plainly if it is not working.
- The outside links in the case studies were not opened one by one.
- **The agent with a real model.** Its choice of steps and its wording ran only against a stand-in. Run `npm run score` with your own model first.
- **Real bank statements.** The readers were tried on made-up files in the layouts of common Indian banks, and on Excel and PDF files made by other programs. A bank with another layout may be read in part or not at all. The page says how many lines it skipped and whether the balances add up. Always compare the total.
- **Speaking on `/talk`** with a real microphone, and reading screenshots with a real model.
- **The phone scan on a real phone.** The whole way from the cable to the saved scan ran only against a stand-in for adb with a made-up phone. Try it first on a phone of your own, and tell us which questions it does not answer.
- **A real fraud app.** None was downloaded. The rules were written from published descriptions of Indian fraud apps and tried on made-up files.
- The 27 models. None was run here; their sizes, licences and claims are the publishers' own.
- A real Ollama and a real model. How good and how fast `gemma3` answers on your laptop is something only a run there can show. Try ten real cases and read its notes critically before relying on them.
- A real deploy on Vercel, a hosted Postgres, and a live AI Gateway call.
- Every screen reader and every phone. The help page was checked at phone sizes in a headless browser, not on real phones. "Listen" needs a voice on the device and shows no button without one; it was not heard on a real device.
