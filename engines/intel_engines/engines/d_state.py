"""39 to 49: law, state and security."""
from collections import Counter, defaultdict
from datetime import timedelta

from ..core.net import live, q
from ..core.text import sentences, words
from .b_cyber import base, indicators, official, scam_patterns, scam_signs
from .common import *

BNS = {"420": ("318(4)", "cheating and getting property"), "419": ("319(2)", "cheating by pretending to be someone else"), "406": ("316(2)", "breach of trust"), "409": ("316(5)", "breach of trust by a public servant or banker"), "465": ("336(2)", "forgery"), "467": ("338", "forging a valuable paper"), "468": ("336(3)", "forgery in order to cheat"), "471": ("340(2)", "using a forged paper as real"), "383": ("308(1)", "extortion"), "384": ("308(2)", "extortion"), "506": ("351(2)", "criminal threat"), "120B": ("61(2)", "conspiracy"), "34": ("3(5)", "common intention"), "354C": ("77", "voyeurism"), "354D": ("78", "stalking"), "509": ("79", "insulting the modesty of a woman"), "170": ("204", "pretending to be a public servant"), "171": ("205", "wearing the dress of a public servant"), "379": ("303(2)", "theft"), "201": ("238", "making evidence disappear"), "411": ("317(2)", "receiving stolen property")}
ITA = {"43": "damage to a computer, civil side", "65": "tampering with source code", "66": "computer offences", "66B": "receiving a stolen device", "66C": "identity theft", "66D": "cheating by pretending with a computer", "66E": "violation of privacy", "66F": "cyber terrorism", "67": "obscene material online", "67A": "sexual material online", "67B": "sexual material with children", "72": "breach of confidentiality", "72A": "disclosure in breach of a contract"}
FAKE = {"it speaks of a \"digital arrest\". No such thing exists in Indian law": r"digital(?:ly)? arrest", "it asks for money to a \"verification\" or \"safe\" account. No court, police or RBI does this": r"(?:verification|safe|secret|supervision|rbi) account|(?:transfer|deposit)[^.\n]{0,60}(?:for verification|to be verified|refunded after)", "it demands secrecy from family or lawyer": r"(?:do not|don'?t|must not|never)[^.\n]{0,40}(?:tell|inform|disclose|discuss)[^.\n]{0,40}(?:anyone|family|lawyer|any person)|kisi ko (?:mat|nahi) bata", "it wants the person to stay on a video call": r"(?:stay|remain|be)[^.\n]{0,30}(?:on (?:the )?(?:video )?call|on camera|under (?:video )?surveillance)", "it gives only a few hours": r"within (?:\d{1,2}|two|three|one|a few) hours?|immediately[^.\n]{0,40}(?:arrest|warrant)"}


@engine(39, "LEGALINT", "Legal Intelligence", 3, "Reads case numbers and sections of law, translates old sections into the new code, and tests whether a notice can be real.", "Add a notice, an FIR or a case number.", "Does a notice or letter claim legal force, and what does it demand?")
def legalint(c, o):
    for e in c.get("cnr"):
        y = int(e.value[-4:])
        ok = 1950 <= y <= c.now.year
        o.see(e, f"{e.value} {'has the form of' if ok else 'does not have the form of'} a court case number (CNR): place {e.value[:4]}, year {y}. Look it up on eCourts. A real case shows there.", 1 if ok else 2, "computed", None, y=y, p=e.value[:4])
        o.link("Case status by CNR (eCourts)", "https://services.ecourts.gov.in/")
    seen = set()
    for m, sid, qu in hits(c, r"\b(?:sections?|sec\.?|u/s|dhara)\s*((?:\d{1,3}[A-Z]{0,2}(?:\(\d\))?(?:\s*(?:,|/|and|&|r/w)\s*)?){1,8})\s*(?:of\s+)?(?:the\s+)?(IPC|Indian Penal Code|BNS|Bharatiya Nyaya Sanhita|IT Act|Information Technology Act|CrPC|BNSS)?", limit=20):
        law = (m[2] or "").upper()
        for s in re.findall(r"\d{1,3}[A-Z]{0,2}", m[1]):
            if law.startswith("I") and "T" in law[:3] or law.startswith("INFORMATION") or not law and s in ITA and len(s) == 3 and s[-1].isalpha():
                k, t = "IT Act", ITA.get(s)
                if t and (k, s) not in seen:
                    o.fact(f"Section {s} of the IT Act is about {t}.", sid, m.group().strip(), kind="matched", value=f"IT Act {s}")
            elif law in ("IPC", "INDIAN PENAL CODE") and s in BNS and ("IPC", s) not in seen:
                k = "IPC"
                o.fact(f"Section {s} IPC ({BNS[s][1]}) is section {BNS[s][0]} BNS for acts from 1 July 2024 on.", sid, m.group().strip(), level=1, kind="matched", value=f"IPC {s}", new=BNS[s][0], since="1 July 2024")
            else:
                k = law
            seen.add((k, s))
    papers = [sid for sid, (_, t) in c.sources.items() if re.search(r"\b(?:notice|summons?|warrant|court|police|cbi|enforcement directorate|\bed\b|customs|trai|rbi|supreme court|fir)\b", t, re.I)]
    why = {}
    for w, p in FAKE.items():
        h = hits(c, p, limit=1, only=papers)
        if h:
            why[w] = h[0]
    for w, (m, sid, qu) in why.items():
        o.fact(f"A sign that this is no real legal paper or officer: {w}.", sid, m.group(), level=2, kind="matched")
    if papers and re.search(r"summon|notice|warrant", c.all_text, re.I):
        o.need("The notice as a file, with its number, and the office that is said to have sent it. Call that office on the number from its own website.")


REG = {"SEBI": (r"\bIN[AHZPB]\d{9}\b", "SEBI registration number", "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognised=yes"), "RBI": (r"\b[ABN]-?\d{2}[.-]\d{5}\b", "RBI registration number of a finance company", "https://www.rbi.org.in/"), "FSSAI": (r"\bFSSAI\D{0,12}(\d{14})\b", "food licence number", "https://foscos.fssai.gov.in/")}
SEBIK = {"INA": "an investment adviser", "INH": "a research analyst", "INZ": "a stock broker", "INP": "a portfolio manager", "INB": "a stock broker (old form)"}


def workdays(d, n):
    while n:
        d += timedelta(days=1)
        n -= d.weekday() != 6 and not (d.weekday() == 5 and (d.day - 1) // 7 in (1, 3))
    return d


@engine(40, "REGINT", "Regulatory Intelligence", 3, "Finds which authority is responsible, which time limits run, and whether a registration number has the right form.", "Say when the payment was made and what kind of firm was involved.", "Which licence or registration does the firm claim to have?")
def regint(c, o):
    for k, (p, what, url) in REG.items():
        for m, sid, qu in hits(c, p, 0, 5):
            v = m[1] if m.groups() else m.group()
            o.fact(f"{v} has the form of a {what}{' for ' + SEBIK[v[:3]] if v[:3] in SEBIK else ''}. Scammers copy real numbers, so compare the name, address and phone on the official list.", sid, m.group(), level=1, kind="matched", value=v)
            o.link(f"Official list of {k}", url)
    for m, sid, qu in hits(c, r"\b(?:SEBI|RBI|IRDAI?|government|govt)[ -]?(?:registered|approved|certified|licensed|recognised)\b", limit=3):
        if not o.facts:
            o.fact(f"\"{m.group()}\" is claimed, but no number is given. Ask for it. Without a number the claim is worth nothing.", sid, m.group(), level=1, kind="matched")
    lost = [p for p in c.payments if p.out] or None
    story = re.search(r"\b(?:sent|paid|transferred|debited|bheja|bheje|gaye|kat gaye|lost)\b", c.text, re.I) and c.get("amount") and c.get("date")
    if not story:
        return
    d = max((e for e in c.get("date") if e.source == "S0" and e.value[:10] <= c.now.date().isoformat()), key=lambda e: e.value, default=None)
    if not d:
        return
    from datetime import datetime
    at = datetime.fromisoformat(d.value[:10])
    new = at >= datetime(2027, 1, 1)
    by = at + timedelta(days=5) if new else workdays(at, 3)
    left = (by.date() - c.now.date()).days
    o.see(d, f"The person should tell the bank in writing by {day(by)} ({'5 days, weekends included' if new else '3 working days'} after {day(at)}). " + (f"{count(left, 'day')} left." if left > 0 else "That is today." if left == 0 else "This has passed. Still write to the bank at once.") + " Bank holidays are not counted here.", 2 if left >= 0 else 1, "computed", (lambda: sum((at + timedelta(days=i)).weekday() != 6 and not ((at + timedelta(days=i)).weekday() == 5 and (at + timedelta(days=i)).day in range(8, 15)) and not ((at + timedelta(days=i)).weekday() == 5 and (at + timedelta(days=i)).day in range(22, 29)) for i in range(1, (by - at).days + 1)) == 3) if not new else (lambda: (by - at).days == 5), by=day(by), at=day(at), left=left, n=[3, 5])
    o.need("Call 1930 or report on cybercrime.gov.in at once, if that has not been done. Give every payment reference.")
    o.link("Report a cybercrime (National Cyber Crime Reporting Portal)", "https://cybercrime.gov.in/")
    if (c.now - at).days > 30:
        o.fact(f"More than 30 days have passed since {day(at)}. If the bank has not answered a complaint by then, the RBI Ombudsman can be asked.", d.source, d.shown, level=1, kind="computed", n=30, at=day(at))
        o.link("RBI complaint portal", "https://cms.rbi.org.in/")


@engine(41, "POLINT", "Political Intelligence", 3, "Lists who claims what about parties, votes and politicians, with the words used. It takes no side and predicts nothing.", "Add a speech, post or article.", "Which claims about politics are made, by whom, and which of them can be checked?")
def polint(c, o):
    n = 0
    for sid, (_, t) in c.sources.items():
        for _, s in sentences(t[:80_000]):
            if re.search(r"\b(?:election|vote[rs]?|ballot|evm|party|minister|mla|mp|parliament|chunav|campaign|manifesto|candidate)\b", s, re.I) and re.search(r"\b(?:said|says|claims?|alleged|according to|announced|promised|\d+(?:\.\d+)?\s?%|\d{2,})", s, re.I):
                src = re.search(r"\b(?:[Aa]ccording to|said|says|[Cc]laimed by|told)\s+((?:[A-Z][\w.]+ ?){1,4})|((?:[A-Z][\w.]+ ){1,4})(?:said|says|claims|claimed|alleged|announced|promised)", s)
                who = (src and (src[1] or src[2]) or "").strip()
                o.fact(f"{'Claimed by ' + who if who else 'Claimed without naming a source'}. {'It holds a figure that can be checked at its origin.' if any(ch.isdigit() for ch in s) else 'Look for the full original.'}", sid, s, level=0 if who else 1, kind="matched", who=who)
                n += 1
                if n >= 8:
                    return
    for m, sid, qu in hits(c, r"\b(?:donat\w+|chanda)[^.\n]{0,60}(?:party|election|minister)|(?:voter (?:id|list|card))[^.\n]{0,60}(?:link|otp|fee|pay)", limit=3):
        o.fact("Politics is used here to ask for money or data. Check it on eci.gov.in, not through the link.", sid, m.group(), level=2, kind="matched")
        o.link("Election Commission of India", "https://www.eci.gov.in/")


GOVW = r"\b(gov(?:t|ernment)?|ministry|mantralaya|sarkar|sarkari|yojana|pm ?kisan|ayushman|uidai|aadhaar|income ?tax|epfo|parivahan|rto|e-?challan|passport|cowin|digilocker|umang|trai|cbi|police|rbi|sebi|customs|post office|india post)\b"


@engine(42, "GOVINT", "Government and Public Record Intelligence", 3, "Checks whether something that says it comes from the government really uses government addresses and forms.", "Add the message, letter or link.", "Which office is said to be behind this, and what does it ask for?")
def govint(c, o):
    h = hits(c, GOVW, limit=40)
    if not h:
        return
    names = Counter(m[1].lower() for m, _, _ in h)
    hosts = [(x, e) for x, e in c.hosts.items() if e.role != "own"]
    good = [x for x, _ in hosts if x.endswith((".gov.in", ".nic.in"))]
    bad = [(x, e) for x, e in hosts if not official(x)]
    for x, e in bad[:5]:
        o.see(e, f"The material speaks of {listing([n for n, _ in names.most_common(3)])}, but {x} is not a government address. Those end in .gov.in or .nic.in.", 2, "matched", None, host=x)
    for e in c.get("email")[:8]:
        d = e.value.split("@")[1]
        if d in ("gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "rediffmail.com", "proton.me", "protonmail.com") and re.search(GOVW.replace(r"\b", ""), e.value.split("@")[0], re.I):
            o.see(e, f"{e.value} sounds official, but anyone can open such a mailbox. Offices write from .gov.in or .nic.in.", 2, "matched")
    if good:
        o.fact(f"{listing(good, 4)} {'is a' if len(good) == 1 else 'are'} real government address{'' if len(good) == 1 else 'es'}. Scam texts often add a real link to look honest, so look at where the money or data should go.", c.hosts[good[0]].source, c.hosts[good[0]].shown, kind="matched")
    for m, sid, qu in hits(c, r"(?:pay|deposit|send|transfer|jama)[^.\n]{0,60}(?:upi|qr|google pay|phonepe|paytm)[^.\n]{0,60}", limit=2):
        o.fact("Government fees are paid on official portals, never to a personal UPI ID.", sid, m.group(), level=2, kind="matched")


@engine(43, "MILINT", "Military Intelligence", 3, "For news and hoaxes only: finds claims about the armed forces in public texts and says how sure they are.", "Add a news text or a viral message.", "Which claim about the army, a war or an attack is made, and who is its source?")
def milint(c, o):
    if re.search(r"\b(?:where (?:is|are)|locate|coordinates of|track)\b[^.\n]{0,60}\b(?:battalion|regiment|unit|base|convoy|troops?|warship)", c.question + " " + c.text[:2000], re.I):
        o.refuse("Positions and movements of forces are not worked out here.")
        return
    for m, sid, qu in hits(c, r"[^.\n]{0,100}\b(?:army|navy|air force|bsf|crpf|soldiers?|jawan|missile|air ?strike|border|ceasefire|troops|war)\b[^.\n]{0,120}", limit=8):
        s = m.group()
        src = re.search(r"\b(?:ministry of defence|pib|official|spokes\w+|according to|reuters|pti|ani)\b", s, re.I)
        o.fact(f"A claim about the armed forces {'names a source (' + src.group() + ')' if src else 'names no source'}. Compare it with the Press Information Bureau before anyone shares it.", sid, s.strip(), level=0 if src else 1, kind="matched")
        o.link("PIB Fact Check", "https://www.pib.gov.in/factcheck.aspx")
    for m, sid, qu in hits(c, r"\b(?:army|jawan|soldier|cisf|bsf|crpf)\b[^.\n]{0,80}\b(?:olx|quikr|sell|selling|rent|scooter|bike|car|flat|advance|qr)\b", limit=2):
        o.fact("Someone in the name of the army sells, rents or pays in advance. This is a well-known way of cheating on classified sites.", sid, m.group(), level=2, kind="matched")


PEST = {"politics": r"election|government|policy|ban\b|sanction|border", "economy": r"inflation|interest rate|recession|gdp|price|jobs|rupee|market", "society": r"young people|elderly|migration|education|trust|population", "technology": r"\bai\b|deepfake|5g|software|cyber|automation|crypto", "law": r"\bact\b|regulation|court|compliance|licen[cs]e|rule", "environment": r"climate|flood|heat|drought|pollution|energy"}


@engine(44, "STRATINT", "Strategic Intelligence", 3, "Sorts a longer text by politics, economy, society, technology, law and environment, and names signs to watch.", "Add a report, plan or several articles.", "Which slow changes in this material could matter in a year?")
def stratint(c, o):
    if len(c.all_text) < 400:
        return
    n = {k: hits(c, r"\b(?:" + p + ")", limit=200) for k, p in PEST.items()}
    tot = sum(map(len, n.values()))
    if tot < 5:
        return
    o.fact(f"What drives this material: {listing([f'{k} ({len(v)})' for k, v in sorted(n.items(), key=lambda x: -len(x[1])) if v], 6)}.", "made", kind="computed", check=lambda: sum(map(len, n.values())) == tot, n=[len(v) for v in n.values()])
    for m, sid, qu in hits(c, r"[^.\n]{0,120}\b(?:by 20\d\d|next (?:year|quarter|decade)|will (?:rise|fall|double|grow|ban|require)|expected to|plans? to|from \w+ 20\d\d)\b[^.\n]{0,120}", limit=6):
        o.fact("A statement about the future. Write down today what would show that it comes true, and look again later.", sid, m.group().strip(), level=1, kind="matched")


@engine(45, "TACTINT", "Tactical Intelligence", 3, "Says what has to be done in the next 72 hours, because evidence or money disappears.", "Describe the case.", "What will disappear first if nobody acts now?")
def tactint(c, o):
    pay = c.get("upi", "account", "crypto", "utr")
    if pay:
        o.see(pay[0], f"First hours: give {listing([e.shown for e in pay], 4)} to 1930 and to the bank, so that the money is held. Later it is spread over many accounts.", 2, "inferred", None, v=[e.shown for e in pay])
    if any(c.get("url", "domain")):
        h = [e for e in c.get("url", "domain") if not official(e.more.get("host", e.value))]
        if h:
            o.see(h[0], f"First day: save the page {h[0].shown} with date and full address, and ask the host to keep its records. Such sites live for days.", 2, "inferred")
    if re.search(r"whatsapp|telegram|chat", c.all_text, re.I):
        m, sid, qu = hits(c, r"whats ?app|telegram|chat", limit=1)[0]
        o.fact("First day: export the chat with media. The other side can delete messages for everyone.", sid, m.group(), level=1, kind="inferred")
    ip = c.get("ip")
    if ip or c.get("phone"):
        e = (ip or c.get("phone"))[0]
        o.see(e, f"First week: police should ask the provider to keep the records for {e.shown}. Records are deleted after a set time.", 1, "inferred")
    if re.search(r"cctv|atm|branch|camera|met (?:him|her|them)", c.all_text, re.I):
        m, sid, qu = hits(c, r"cctv|atm|branch|camera", limit=1)[0] if hits(c, r"cctv|atm|branch|camera", limit=1) else hits(c, r"met (?:him|her|them)", limit=1)[0]
        o.fact("First week: ask for the camera pictures of that place. They are often overwritten within weeks.", sid, m.group(), level=1, kind="inferred")


@engine(46, "OPINT", "Operational Intelligence", 3, "Looks at how the other side works: working hours, number of helpers, steps per day.", "Add a chat, call list or statement with times.", "Does the other side seem to work alone or in a team with fixed roles?")
def opint(c, o):
    t = [m.at for m in c.messages]
    if len(t) >= 20:
        me = Counter(m.who for m in c.messages).most_common()[-1][0] if len({m.who for m in c.messages}) == 2 else None
        first = c.messages[0].who
        x = [m for m in c.messages if m.who == first]
        hr = Counter(m.at.hour for m in x)
        act = sorted(h for h, n in hr.items() if n >= max(1, len(x) * .03))
        o.fact(f"{first}, who wrote first, is active between {act[0]}:00 and {act[-1] + 1}:00, most at {hr.most_common(1)[0][0]}:00. {'Fixed hours fit paid staff.' if act[-1] - act[0] <= 11 else 'The hours are spread over the whole day.'}", x[0].source, x[0].text.split(chr(10))[0], level=1, kind="computed", check=lambda: sum(hr.values()) == len(x), n=[act[0], act[-1] + 1, hr.most_common(1)[0][0]])
        wk = sum(m.at.weekday() >= 5 for m in x)
        if len({m.at.date() for m in x}) >= 10 and wk == 0:
            o.fact(f"{first} never writes on weekends.", x[0].source, level=1, kind="computed")
    roles = {k: hits(c, p, limit=1) for k, p in {"a caller": r"\b(?:caller|called me|call aaya)\b", "a senior": r"\b(?:senior|superior|his boss|dcp|commissioner|higher officer|transferred (?:the|my) call)\b", "a helper who pays or collects": r"\b(?:agent|collect\w* the (?:cash|parcel)|courier boy|cash pickup)\b", "a trainer or group admin": r"\b(?:mentor|admin|professor|guru|coach)\b", "technical support": r"\b(?:technical (?:team|support)|engineer|support team)\b"}.items()}
    got = {k: v[0] for k, v in roles.items() if v}
    if len(got) >= 2:
        o.fact(f"The story shows {len(got)} roles: {listing(list(got))}. That is a team with divided work, so look for more victims.", next(iter(got.values()))[1], next(iter(got.values()))[0].group(), level=1, kind="inferred", n=len(got))
        for k, (m, sid, qu) in got.items():
            o.fact(f"Role: {k}.", sid, m.group(), kind="matched")


MO = {"first contact": {"phone call": r"\b(?:call(?:ed)? me|phone aaya|call aaya|got a call|received a call)\b", "WhatsApp or Telegram message": r"\b(?:whatsapp|telegram)\b", "SMS": r"\bsms\b", "email": r"\bemail\b", "advertisement": r"\b(?:ad|advert\w*|vigyapan)\b", "social media": r"\b(?:instagram|facebook)\b"}, "false role": {"police or CBI": r"\b(?:police|cbi|ed|narcotics)\b", "bank": r"\bbank (?:officer|manager|se|executive|employee)|from (?:the )?bank\b", "company support": r"\b(?:customer care|support|helpline)\b", "employer": r"\b(?:job|hr|recruiter)\b", "adviser": r"\b(?:trading|investment|stock tips|mentor)\b"}, "pressure": {"arrest": r"\barrest|giraftar\b", "loss of service": r"\b(?:block|disconnect|suspend|band ho)\w*", "gain": r"\b(?:profit|return|bonus|prize)\b", "love": r"\b(?:love|marry|shaadi|relationship)\b", "shame": r"\b(?:nude|video viral|private photos?)\b"}, "payment": {"UPI": r"\bupi|google pay|phonepe|paytm\b", "bank transfer": r"\b(?:rtgs|neft|imps|bank transfer)\b", "crypto": r"\b(?:usdt|bitcoin|crypto)\b", "cash": r"\bcash\b", "gift cards": r"\bgift ?cards?\b"}}


@engine(47, "CRIMINT", "Criminal Intelligence", 3, "Writes the way of working as a short code, so that cases by the same method can be compared.", "Describe the case.", "What is special in the way this was done, compared with other cases?")
def crimint(c, o):
    code = {}
    for k, opts in MO.items():
        got = [(n, h[0]) for n, p in opts.items() for h in [hits(c, p, limit=1, only=["S0"] if "S0" in c.sources else None)] if h]
        if got:
            code[k] = sorted(got, key=lambda x: x[1][0].start())[0]
    if len(code) >= 2:
        first = next(iter(code.values()))[1]
        o.fact("Way of working: " + ", ".join(f"{k} by {v[0]}" if k in ("first contact", "payment") else f"{k} as {v[0]}" if k == "false role" else f"{k} through fear of {v[0]}" if v[0] in ("arrest", "loss of service", "shame") else f"{k} through {v[0]}" for k, v in code.items()) + ".", first[1], first[0].group(), level=1, kind="matched", value="|".join(f"{k}={v[0]}" for k, v in code.items()), code={k: v[0] for k, v in code.items()})
        o.need("Search other cases for the same way of working, the same words and the same payment IDs.")


@engine(48, "COUNTERINT", "Counterintelligence", 3, "Spots attempts to draw out inside information, and checks what a text would give away if it were shared.", "Add the messages in which questions were asked, or a text you want to share.", "Which question tries to get information the asker should not need?")
def counterint(c, o):
    for m, sid, qu in hits(c, r"[^.?\n]{0,100}\b(?:who (?:approves|signs|is your (?:boss|manager|it))|which (?:bank|software|vpn|antivirus)|what (?:system|version|software) (?:do|are)|how many (?:people|staff|servers)|when (?:is|will) (?:the )?(?:boss|director|office)[^?\n]{0,40}(?:away|travel|closed)|send (?:me )?(?:the )?(?:list|org ?chart|employee))\b[^.?\n]{0,80}\??", limit=6):
        o.fact("This question asks for inside information. Ask back who needs it and why, and answer only through a known contact.", sid, m.group().strip(), level=2, kind="matched")
    own = [e for e in c.get("phone", "email", "upi", "account", "coord", own=True) if e.role == "own"]
    if own:
        o.fact(f"Before this material is shared: it holds {count(len(own), 'detail')} of the person who was cheated, such as {NAMEOF(own[0])}. Cover them in every copy.", own[0].source, own[0].shown, level=1, n=len(own))
    g = [f for f in c.images if f.meta.get("gps")]
    if g:
        o.fact(f"{g[0].name} gives away the place where it was taken. Remove the data from copies, never from the original.", g[0].id, level=1)
    a = [f for f in c.files if (f.meta.get("core") or {}).get("creator") or (f.meta.get("info") or {}).get("Author")]
    for f in a[:3]:
        n = (f.meta.get("core") or {}).get("creator") or f.meta["info"]["Author"]
        o.fact(f"{f.name} names its author inside: {n}.", f.id, n, level=1)


NAMEOF = lambda e: {"phone": "a phone number", "email": "an email address", "upi": "a UPI ID", "account": "an account number", "coord": "a place"}[e.kind]


@engine(49, "CTINT", "Counter-Terrorism Intelligence", 3, "Looks only for danger to life in a message and says whom to call. It labels no person and no group.", "Add the threatening message.", "Is there a concrete threat to people, with a place or time?")
def ctint(c, o):
    for m, sid, qu in hits(c, r"[^.\n]{0,100}\b(?:bomb|blast|explo(?:de|sion|sive)|shoot (?:you|them|everyone)|kill (?:you|them|everyone|your)|jaan se maar|uda (?:denge|dunga)|attack (?:the|on) (?:school|airport|station|temple|mosque|church|court))\w*\b[^.\n]{0,100}", limit=5):
        s = m.group()
        pl, ti = re.search(r"\b(?:school|airport|station|temple|mosque|church|court|hospital|mall|office|house|ghar)\b", s, re.I), re.search(r"\b(?:today|tonight|tomorrow|kal|aaj|\d{1,2}(?::\d\d)? ?[ap]m|\d+ (?:hours|minutes))\b", s, re.I)
        o.fact(f"A threat to life{' that names a place (' + pl.group() + ')' if pl else ''}{' and a time (' + ti.group() + ')' if ti else ''}. Call 112 now. Do not answer, do not delete the message, and do not decide yourself whether it is a hoax.", sid, s.strip(), level=2, kind="matched", n=112)
    if o.facts:
        o.link("Emergency number of India: 112", "https://112.gov.in/")
