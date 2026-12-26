# Fraud Intelligence

The India Financial Crime Attack Matrix by RedKross Research Foundation, with a backend:

- **Scam checker** (`/check`): paste a message or describe what happened; get the warning signs found, the attack pattern it matches, the closest techniques and what to do next.
- **How to solve** (`/solve`): 200 kinds of case for fraud analysts, each with its own plan. The matrix has one button, "How to solve this", that opens the right plans for the technique, traced attack or case on screen.
- **Case studies** (`/studies`): 182 real, published cases. Each says what happened, how it came out, how it was investigated, the result, the lesson and the sources. Every technique and every attack pattern is linked to one.
- **Case desk** (`/cases`, private): enter a complaint as the complainant told it. The desk checks it against the matrix, lists the numbers, payment IDs, accounts and links named in it, gives a checklist for that kind of case, and drafts the complaint.
- **Free local AI** (optional): a model that runs on your own computer through [Ollama](https://ollama.com). No account, no key, no bill. It gives a second opinion in the checker and writes a summary, timeline and follow-up questions on the case desk.
- **Search API**: the matrix (838 techniques, 3,423 variants, 112 attack patterns in 20 tactics, 182 case studies, 200 solving plans) as JSON.
- **Report a scam** (`/report`): the public sends reports; they are stored privately for reviewers.
- **Admin panel** (`/admin`): reviewers read reports, set their status, and add new phrases to the checker without a deploy.

The matrix page itself (`/`) reads the same data files as before.

## Start it on your own computer (free)

**Windows:** double-click `start.bat`.
**Mac or Linux:** run `sh start.sh` in a terminal.

That one step does everything that is still missing, and nothing that is already done:

1. Installs Node.js if it is not there (Windows only, through winget), then the project's packages.
2. Writes `.env.local` with a local database folder (`.local-db/`) and a random admin token.
3. Sets up the free AI: finds or installs Ollama, starts it, picks a model for this computer's memory and downloads it once. It asks before each download.
4. Starts the site at `http://localhost:3000` and opens the case desk in the browser, already signed in.

Keep the window open while you work. Press Ctrl+C in it to stop. Run the same file again next time; nothing is downloaded twice.

| What is downloaded | Size | When |
| --- | --- | --- |
| Node.js LTS | about 30 MB | Only if missing (Windows) |
| Project packages | about 60 MB | First run |
| Ollama | large: from several hundred MB to over 1 GB, depending on the version | First run, if you say yes |
| AI model `gemma3:4b` (8 GB of memory or more) or `gemma3:1b` (less) | about 3.3 GB or 0.8 GB | First run, if you say yes |

Options, after `start.bat` or `sh start.sh`:

| Option | Effect |
| --- | --- |
| `--no-ai` | Skip the AI. Rules, checklists and drafts all work without it, and nothing large is downloaded |
| `--model llama3.2:3b` | Use another model from the [Ollama library](https://ollama.com/library) |
| `--yes` | Do not ask before installing Ollama or downloading the model |
| `--no-open` | Do not open the browser |
| `--port 3100` | Use another port |
| `--check` | Only report what is set up; change nothing |

The site listens on this computer only (`127.0.0.1`). Other machines on the network cannot open it. Your cases are in the `.local-db/` folder and your token is in `.env.local`: back them up, and do not share or commit them.

## Free local AI (Ollama)

Two uses, both optional:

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
| GET | `/api/meta` | Tactics, crime types, tiers, pattern names |
| GET | `/api/search?q=&tactic=&crime=&tier=&ai=1&scope=&mitre=&limit=&offset=` | Find techniques by words and filters. `scope=new` gives the latest additions; `mitre=T1566` gives the rows mapped to that MITRE technique |
| GET | `/api/technique?id=T0401` | One technique in full, with its case study and solving plans. `?solve=S17` gives one plan; the list is in `/api/meta` |
| GET | `/api/studies?q=&region=&status=` and `/api/studies?key=cosmos` | The case studies, and one case in full with the techniques linked to it |
| GET | `/api/patterns` and `/api/patterns?key=digital-arrest` | Attack patterns and their steps |
| POST | `/api/identify` with `{"text": "..."}` | The scam checker. The text is not stored. With the local AI, `"ai": true` asks for its opinion too |
| POST | `/api/reports` | Send a scam report |
| GET, PATCH, DELETE | `/api/admin/reports` | Reviewers only |
| GET, POST, PATCH, DELETE | `/api/admin/rules` | Reviewers only |
| GET | `/api/admin/summary` | Reviewers only |
| GET, POST, PATCH, DELETE | `/api/admin/cases` | The case desk. Reviewers only |

Admin requests need the header `Authorization: Bearer <ADMIN_TOKEN>`.

## For developers

Needs Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000. Reads .env.local; with no database set it uses one in memory that forgets on restart
npm run setup      # the same as start.bat / start.sh
npm test           # 173 tests: checker accuracy, API, admin, case desk, local AI against a stand-in server, setup helpers, case studies, solving plans
```

| File | What is in it |
| --- | --- |
| `lib/signals.js`, `lib/engine.js` | Checker rules and scoring |
| `lib/ai.js` | Ollama and AI Gateway callers, prompts, and the checks on a model's reply |
| `lib/entities.js` | Reading identifiers out of a case, and removing card, Aadhaar, PAN and code values |
| `lib/playbooks.js` | The checklists, reporting channels, law sections and draft letters |
| `lib/cases.js`, `api/admin/cases.js` | Case storage and its API |
| `scripts/setup.mjs`, `start.bat`, `start.sh` | One-step setup and start |

## Put it online (Vercel)

1. Import this repository as a new project in Vercel. No framework; the settings in `vercel.json` are picked up.
2. In the project's **Storage** tab, add a Postgres database (for example Neon). This sets `DATABASE_URL`. The tables are created on first use.
3. In **Settings > Environment Variables** add:
   - `ADMIN_TOKEN`: 24 characters or more, for example from `openssl rand -base64 32`. Keep it in a password manager.
   - `IP_HASH_SALT`: any long random text.
4. Optional and paid, for the AI second opinion online: set `AI_GATEWAY_MODEL` to a model ID from the [AI Gateway model list](https://ai-gateway.vercel.sh/v1/models). Set a spending budget for the project in the AI Gateway settings. `AI_DAILY_LIMIT` caps calls per day (default 200).
5. Deploy, then open `/api/health` to confirm what is switched on.

The `api/` folder now holds 12 functions. Vercel's free Hobby plan has allowed 12 per deployment for projects like this one; check the current limit before adding another.

Without a database the checker and search still work; reports, the admin panel and the case desk stay off. Without `ADMIN_TOKEN` the admin panel and the case desk stay off.

The case desk also works online, but think before using it there: complainants' details would then sit in a hosted database. The private install keeps them on one computer.

## Changing the matrix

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

- **Where they show:** a "Case study" box at the top of every technique, a "Follow a real case" filter that lights the steps of one case in the matrix, the library page `/studies`, the checker's answer, and the case desk.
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

- Text sent to the checker is not stored.
- Before a report is saved, card numbers, 12-digit IDs, PAN numbers and OTP values are removed from the description.
- Before a case is saved, card numbers, Aadhaar numbers, PAN numbers and the values of OTPs, PINs and passwords are removed. Bank account numbers and transaction references are kept, because a complaint cannot be acted on without them.
- Cases hold personal details of people in distress. The complainant fields are optional; fill in only what the work needs, and delete a case when it is no longer needed. The local database is not encrypted, so protect the computer itself with a login and disk encryption.
- Never store intimate images in a case. Keep links and screenshots of the threat instead.
- The start script opens the case desk with the admin token after the `#` in the address, so that the first visit is signed in. The page removes it from the address bar at once, but the browser's history on that computer may keep it. Use `--no-open` and paste the token yourself if the computer is shared.
- Visitor addresses are never stored as they are. A daily-changing hash is kept with each report, only to limit floods.
- Reports and cases are visible only through the admin API. Nothing from them is published.
- The report page says clearly that it is not a police complaint and points to 1930 and cybercrime.gov.in.
- RedKross should review the wording of the consent line on `/report`, the checklists in `lib/playbooks.js` and the law sections with a lawyer, and decide how long reports and cases are kept, before using this with the public.

## What has and has not been tested

Tested here (Linux, Node.js 22): all API functions; the checker on 107 sample messages (66 scams, 41 genuine); admin and case-desk flows; reading identifiers and removing secrets; every checklist; the Ollama caller, the checker and the case notes against a stand-in Ollama server; the setup script end to end with a stand-in `ollama` program; and all seven pages in a headless browser under the same security headers as production (the case desk at phone width as well). The database code ran against an in-process Postgres (PGlite), in memory and in a folder.

Not tested here:

- `start.bat` itself, the winget installs, and the saved database folder on Windows. No Windows machine was available, so these were written carefully but never run. The start script tests the case database each time and says plainly if it is not working.
- The outside links in the case studies were not opened one by one.
- A real Ollama and a real model. How good and how fast `gemma3` answers on your laptop is something only a run there can show. Try ten real cases and read its notes critically before relying on them.
- A real deploy on Vercel, a hosted Postgres, and a live AI Gateway call.
- Node.js versions newer than 22.
