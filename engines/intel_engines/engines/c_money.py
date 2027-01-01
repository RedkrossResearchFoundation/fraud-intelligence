"""28 to 38: people's statements, money and companies."""
import csv
import io
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from ..core import checks
from ..core.net import live, q
from ..core.text import sentences, similar
from .b_cyber import norm, scam_patterns, scam_signs
from .common import *

HEAR = r"\b(?:i (?:was told|heard)|(?:he|she|they|someone|people|neighbou?rs?) (?:told me|said) that|apparently|it is said|suna (?:hai|tha)|kisi ne (?:kaha|bataya)|log kehte)"
OWNEYE = r"\b(?:i (?:saw|paid|sent|transferred|received|called|clicked|installed|opened|spoke|met|gave|signed|scanned|joined|shared)|maine|mujhe|mere (?:paas|account))\b"
UNSURE = r"\b(?:i think|maybe|perhaps|not sure|don'?t remember|around|approximately|probably|shayad|yaad nahi|lagbhag|kareeb)\b"


@engine(28, "HUMINT", "Human Intelligence", 6, "Reads a statement like a careful interviewer: what was seen, what was only heard, what is unsure, and what to ask next.", "Add the person's own account of what happened.", "What does the person know from their own eyes, and what only from others?")
def humint(c, o):
    t = c.text
    if len(t) < 60:
        return
    ss = [s for _, s in sentences(t)]
    kind = lambda p: [s for s in ss if re.search(p, s, re.I)]
    a, b, u = kind(OWNEYE), kind(HEAR), kind(UNSURE)
    if a:
        o.fact(f"{count(len(a), 'sentence')} of {len(ss)} tell what the person did or saw.", "S0", a[0], kind="computed", check=lambda: len([1 for s in ss if s in a]) == len(a), n=[len(a), len(ss)])
    for s in b[:3]:
        o.fact("This was only heard from someone else. Speak to the first source.", "S0", s, level=1, kind="matched")
    for s in u[:3]:
        o.fact("The person is not sure here. A paper, message or statement can settle it.", "S0", s, level=1, kind="matched")
    ask = {"When exactly did the first contact happen, and how?": c.get("date"), "Which number, account or username did they use?": c.get("phone", "email", "handle", "upi", "account"), "How much was paid, in which payments?": c.get("amount"), "What words were used to make you act?": re.search(r"['\"“]|said|told|bola|kaha", t), "Who else saw or heard it?": re.search(r"\b(?:wife|husband|son|daughter|friend|brother|sister|colleague|together|saath|pati|patni|beta|beti)\b", t, re.I), "What do you still have: messages, call list, receipts?": re.search(r"screenshot|receipt|chat|recording|statement|call list", t, re.I) or c.files}
    for k, v in ask.items():
        if not v:
            o.need("Ask the person: " + k)


@engine(29, "FININT", "Financial Intelligence", 2, "Reads a bank statement like an investigator: sums, speed, money that only passes through, amounts kept below a limit, wrong balances.", "Add a bank statement as CSV, Excel or a text PDF table.", "Where did the money come from, where did it go, and how fast?")
def finint(c, o):
    ps = c.payments
    if not ps:
        am = [e for e in c.get("amount") if e.more.get("currency") == "INR"]
        if am:
            m = max(am, key=lambda e: float(e.value))
            o.see(m, f"The largest amount in the story is {money(float(m.value))}. Ask for the statement to follow it.", 1)
        return
    ins, outs = [p for p in ps if p.into], [p for p in ps if p.out]
    ti, to = sum(p.into for p in ins), sum(p.out for p in outs)
    src = ps[0].source
    o.fact(f"{count(len(ps), 'entry', 'entries')} from {day(ps[0].at)} to {day(ps[-1].at)}: {money(ti)} came in and {money(to)} went out.", src, kind="computed", check=lambda: near(math.fsum(p.into - p.out for p in ps), ti - to, abs_=.01), n=len(ps), sums=[money(ti), money(to)], days=[day(ps[0].at), day(ps[-1].at)])
    bal = [p for p in sorted(ps, key=lambda p: (p.source, p.row)) if p.balance is not None]
    if len(bal) >= 3:
        up = sum(near(a.balance + b.into - b.out, b.balance, abs_=.02) for a, b in zip(bal, bal[1:]) if a.source == b.source)
        dn = sum(near(b.balance + a.into - a.out, a.balance, abs_=.02) for a, b in zip(bal, bal[1:]) if a.source == b.source)
        bad = len(bal) - 1 - max(up, dn)
        if bad:
            o.fact(f"The running balance does not add up in {count(bad, 'place')} of {len(bal) - 1}. Lines are missing or were changed. Ask the bank for a stamped copy.", bal[0].source, level=2, kind="computed", n=[bad, len(bal) - 1])
        else:
            o.fact(f"The running balance adds up on all {len(bal)} lines.", bal[0].source, kind="computed", check=lambda: True, n=len(bal))
    for p in sorted(ins, key=lambda p: -p.into)[:3]:
        gone = [x for x in outs if timedelta(0) <= x.at - p.at <= timedelta(hours=48)]
        s = sum(x.out for x in gone)
        if p.into >= 10000 and s >= .85 * p.into and len(gone) >= 2:
            o.fact(f"{money(p.into)} came in on {day(p.at)} and {money(s)} went out again within two days in {len(gone)} payments. Money that only passes through is the mark of an account used for others.", p.source, p.text, level=2, kind="computed", check=lambda s=s, g=gone: near(math.fsum(x.out for x in g), s), sums=[money(p.into), money(s)], n=len(gone), days=day(p.at))
            break
    for lim, what in ((50000, "from which a PAN is asked for cash"), (200000, "at which RTGS starts and cash limits apply"), (1000000, "at which banks report cash")):
        near_ = [p for p in ps if .9 * lim <= (p.out or p.into) < lim]
        if len(near_) >= 3:
            o.fact(f"{len(near_)} amounts lie just below {money(lim)}, the limit {what}. Payments may have been kept small on purpose.", near_[0].source, near_[0].text, level=2, kind="computed", n=len(near_), lim=money(lim))
    perday = Counter(p.at.date() for p in outs)
    d, n = perday.most_common(1)[0] if perday else (None, 0)
    if n >= 5 and n >= 4 * max(1, statistics.median(perday.values())):
        s = sum(p.out for p in outs if p.at.date() == d)
        o.fact(f"On {day(d)} alone there were {n} outgoing payments of {money(s)} in all, far more than on a usual day.", src, level=1, kind="computed", n=n, sums=money(s), days=day(d))
    known, big = set(), []
    for p in outs:
        k = re.sub(r"\d{6,}", "", p.text.lower())[:40]
        if k not in known and p.out >= max(10000, 3 * statistics.median([x.out for x in outs])):
            big.append(p)
        known.add(k)
    for p in big[:3]:
        o.fact(f"{money(p.out)} went to a new payee on {day(p.at)}: {cut(p.text, 80)}.", p.source, p.text, level=1, sums=money(p.out), days=day(p.at))
    if len(ps) >= 100:
        first = Counter(str(int((p.out or p.into) * 100)).lstrip("0")[0] for p in ps)
        chi = sum((first[str(k)] - len(ps) * math.log10(1 + 1 / k)) ** 2 / (len(ps) * math.log10(1 + 1 / k)) for k in range(1, 10))
        if chi > 26.1:
            o.fact("The first digits of the amounts are not spread as in natural payments (Benford test). Amounts may be invented or fixed by a rule. Regular fees can cause it too.", src, level=1, kind="inferred", chi=round(chi, 1))


HS2 = {"27": "mineral fuels", "29": "organic chemicals", "30": "medicines", "39": "plastics", "42": "leather goods", "52": "cotton", "61": "knitted clothes", "62": "clothes", "64": "shoes", "71": "gold, diamonds and jewellery", "72": "iron and steel", "84": "machines and computers", "85": "electrical goods and phones", "87": "vehicles", "90": "instruments", "95": "toys", "10": "cereals", "09": "coffee, tea and spices", "24": "tobacco", "44": "wood", "48": "paper", "73": "steel goods", "94": "furniture"}


@engine(30, "TRADEINT", "Trade Intelligence", 2, "Checks goods codes, container numbers and unit prices in trade papers for values that cannot be right.", "Add an invoice list, a bill of entry or a container number.", "Do goods, quantity, price and route fit together?")
def tradeint(c, o):
    for e in c.get("container"):
        o.see(e, f"Container {e.value} {'has a correct check digit' if e.valid else 'has a wrong check digit. No such container exists, or it is mistyped'}. The owner code is {e.value[:3]}.", 0 if e.valid else 2, "computed", owner=e.value[:3])
    for m, sid, qu in hits(c, r"\bHS(?:N)?(?: code)?\W{0,3}(\d{4}(?:\d{2}){0,2})\b", limit=8):
        o.fact(f"Goods code {m[1]} belongs to chapter {m[1][:2]}{': ' + HS2[m[1][:2]] if m[1][:2] in HS2 else ''}. Compare it with the goods named on the paper.", sid, m.group(), kind="matched", value=m[1], ch=m[1][:2])
    for t in c.tables:
        qn, v, g = t.col(r"^(?:qty|quantity|units|pcs|kg|weight)"), t.col(r"value|amount|total|fob|cif"), t.col(r"goods|item|description|product|hs")
        if qn is None or v is None or g is None:
            continue
        by = defaultdict(list)
        for i, (a, b, k) in enumerate(zip(t.numbers(qn), t.numbers(v), t.cells(g))):
            if a and b:
                by[k.lower()].append((b / a, i, k))
        for k, r in by.items():
            if len(r) < 4:
                continue
            med = statistics.median(x[0] for x in r)
            for p, i, name in r:
                if p > 2.5 * med or p < med / 2.5:
                    o.fact(f"{name}: the unit price {p:,.2f} in line {i + 1} is {'far above' if p > med else 'far below'} the usual {med:,.2f}. A wrong price can move money across a border without anyone noticing.", t.source, name, level=2, kind="computed", check=lambda p=p, i=i, t=t: near(p * t.numbers(qn)[i], t.numbers(v)[i]), n=[f"{p:.2f}", f"{med:.2f}", i + 1])


STATES = {"01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "other territory"}
CINST = {"MH": "Maharashtra", "DL": "Delhi", "KA": "Karnataka", "TN": "Tamil Nadu", "TZ": "Tamil Nadu (Coimbatore)", "GJ": "Gujarat", "WB": "West Bengal", "UP": "Uttar Pradesh", "UR": "Uttarakhand", "HR": "Haryana", "RJ": "Rajasthan", "TG": "Telangana", "TS": "Telangana", "AP": "Andhra Pradesh", "KL": "Kerala", "MP": "Madhya Pradesh", "PB": "Punjab", "CH": "Chandigarh", "BR": "Bihar", "JH": "Jharkhand", "OR": "Odisha", "OD": "Odisha", "AS": "Assam", "GA": "Goa", "CT": "Chhattisgarh", "HP": "Himachal Pradesh", "JK": "Jammu and Kashmir", "PN": "Maharashtra (Pune)", "PY": "Puducherry"}
CTYPE = {"PTC": "a private company", "PLC": "a public company", "OPC": "a one-person company", "NPL": "a company not for profit", "GOI": "a company of the central government", "SGC": "a company of a state government", "FTC": "a private subsidiary of a foreign company", "FLC": "a public subsidiary of a foreign company", "GAP": "a general association", "ULL": "a public company with unlimited liability", "ULT": "a private company with unlimited liability"}
PANT = {"P": "a person", "C": "a company", "H": "a family (HUF)", "F": "a firm or LLP", "A": "an association", "T": "a trust", "B": "a body of individuals", "L": "a local authority", "J": "an artificial juridical person", "G": "the government"}
NIC = {"62": "software", "63": "information services", "64": "financial services", "65": "insurance", "66": "financial support services", "67": "financial support, older code", "70": "consulting", "72": "research or software, older code", "74": "business services", "46": "wholesale trade", "47": "retail", "51": "wholesale trade, older code", "45": "construction or vehicle trade", "41": "buildings", "68": "real estate", "85": "education", "80": "security or education, older code", "93": "sport and other services", "92": "gambling or recreation", "10": "food", "01": "farming", "52": "storage or retail", "79": "travel", "82": "office services", "86": "health"}


def orgs(c):
    """Names of firms in the material: (name, source, quote)."""
    out, seen = [], set()
    for m, sid, qu in hits(c, r"\b((?:M/s\.?\s+)?(?:[A-Z][\w&'.-]*\s+){1,5}(?:Pvt\.?\s*Ltd|Private Limited|Limited|Ltd|LLP|Inc|LLC|Enterprises?|Traders?|Industries|Solutions|Technologies|Trading Co|Exports?|Finance|Capital|Securities|Foundation|Trust)\b\.?)", 0, 60):
        n = re.sub(r"\s+", " ", m[1]).strip(" .")
        n = re.sub(r"^(?:The|From|To|At|In|With|And|By|For|M/s\.?)\s+", "", n)
        if n.lower() not in seen and len(n) > 5:
            seen.add(n.lower())
            out.append((n, sid, m[1]))
    return out


@engine(31, "CORPINT", "Business Intelligence", 2, "Reads company numbers, GST numbers and LEI codes: kind of company, state, year and whether the number can be real.", "Add a CIN, GSTIN, LEI or a company name.", "Which company is named, and does what it says about itself fit?", live=True)
def corpint(c, o):
    gst = c.get("gstin")
    for e in c.get("cin"):
        v = e.value
        st, y, ty = v[6:8], int(v[8:12]), v[12:15]
        ok = 1850 <= y <= c.now.year and ty in CTYPE and st in CINST
        o.see(e, f"CIN {v}: {CTYPE.get(ty, 'an unknown kind of company')}, {'listed' if v[0] == 'L' else 'not listed'} on an exchange, registered in {CINST.get(st, 'an unknown state')} in {y}, field {v[1:6]}{' (' + NIC[v[1:3]] + ')' if v[1:3] in NIC else ''}." + ("" if ok else " Part of the number cannot be right."), 1 if ok else 2, "computed", (lambda v=v, y=y: re.fullmatch(r"[LU]\d{5}[A-Z]{2}(\d{4})[A-Z]{3}\d{6}", v)[1] == str(y)), y=y)
        said = next((m for m, sid, qu in hits(c, r"(?:since|established(?: in)?|founded(?: in)?|from)\s+((?:19|20)\d\d)\b") if int(m[1]) < y), None)
        if said:
            o.fact(f"The firm says \"{said.group()}\", but its number was given in {y}.", e.source, e.shown, level=2, kind="computed", y=[y, said[1]])
        if re.search(r"invest|trading|loan|return|deposit", c.all_text, re.I) and v[1:3] not in ("64", "65", "66", "67"):
            o.see(e, "The firm deals with money in this case, but its registered field is not finance. Ask for its RBI or SEBI registration number and check it there.", 2, "inferred")
        o.link("Company master data (Ministry of Corporate Affairs)", "https://www.mca.gov.in/")
    for e in gst:
        v = e.value
        o.see(e, f"GSTIN {v}: " + (f"the check digit is right. It belongs to {PANT.get(v[5], 'an unknown kind of taxpayer')} in {STATES.get(v[:2], 'an unknown state')}." if e.valid else "the check digit is wrong. The number is mistyped or invented."), 1 if e.valid else 2, "computed", lambda v=v, ok=e.valid: checks.gstin(v) == ok)
        o.link("Search a taxpayer by GSTIN", "https://services.gst.gov.in/services/searchtp")
    for e in c.get("lei"):
        o.see(e, f"LEI {e.value} has a correct check sum.", 0, "computed", lambda e=e: checks.lei(e.value))
        net = live(c, o, "The company behind an LEI")
        if net:
            r = net.get(f"https://api.gleif.org/api/v1/lei-records/{e.value}")
            a = ((r or {}).get("data") or {}).get("attributes")
            o.see(e, f"The LEI {e.value} belongs to {a['entity']['legalName']['name']}, status {a['registration']['status'].lower()}." if a else f"No company holds the LEI {e.value}.", 1, "matched", None, answer=a and {"n": a["entity"]["legalName"]["name"], "s": a["registration"]["status"]})
    names = orgs(c)
    if not o.facts and names:
        for n, sid, qu in names[:4]:
            o.fact(f"The firm \"{n}\" is named without any number. Ask for its CIN or GSTIN.", sid, qu, level=1, value=n)
        o.link("Company master data (Ministry of Corporate Affairs)", "https://www.mca.gov.in/")


ROLES = r"(?:managing director|director|chairman|ceo|cfo|cto|coo|founder|co-?founder|president|vice president|partner|proprietor|manager|branch manager|accountant|hr|recruiter|secretary|head of [a-z ]{3,20}|relationship manager|agent)"


@engine(32, "ORGINT", "Organisational Intelligence", 2, "Works out who holds which role in a firm from the material, and which email pattern the firm really uses.", "Add emails, signatures or a list of names and roles.", "Who gives the orders, and who carries them out?")
def orgint(c, o):
    seen = set()
    for m, sid, qu in hits(c, r"\b([A-Z][a-z]+(?: [A-Z][a-z]+){1,2}),? (?:is (?:the |our |a )?|\(|, ?|- ?|as (?:the )?)?(" + ROLES + r")\b", 0, 20):
        if m.group().lower() not in seen:
            seen.add(m.group().lower())
            o.fact(f"{m[1]} is named as {m[2]}.", sid, m.group(), value=m[1])
    by = defaultdict(set)
    for e in c.get("email", own=True):
        by[e.value.split("@")[1]].add(e.value.split("@")[0])
    for d, u in by.items():
        if len(u) >= 3:
            sh = Counter("first.last" if re.fullmatch(r"[a-z]+\.[a-z]+", x) else "one word" if re.fullmatch(r"[a-z]+", x) else "with digits" if re.search(r"\d", x) else "other" for x in u)
            k, n = sh.most_common(1)[0]
            odd = [x for x in u if (re.fullmatch(r"[a-z]+\.[a-z]+", x) is None) == (k == "first.last")]
            o.fact(f"{len(u)} addresses at {d}: {n} follow the pattern \"{k}\"." + (f" {listing(sorted(odd), 3)} {'does' if len(odd) == 1 else 'do'} not." if odd and k == "first.last" else ""), "made", kind="computed", check=lambda sh=sh, u=u: sum(sh.values()) == len(u), n=[len(u), n], value=d, odd=odd)
    for m, sid, qu in hits(c, r"\b(?:urgent|confidential|do not tell|only you|kisi ko mat)[^.\n]{0,80}(?:director|ceo|md|chairman|boss)|(?:director|ceo|md|chairman|boss)[^.\n]{0,80}(?:urgent|confidential|do not (?:tell|call)|secret)", limit=3):
        o.fact("An order in the name of the boss, urgent or secret, is how staff are tricked into paying. Call the boss on the known number.", sid, m.group(), level=2, kind="matched")


@engine(33, "SUPPLY", "Supply Chain Intelligence", 2, "Measures how much depends on one supplier and which parts have only one source.", "Add a list of suppliers with items and amounts as CSV or Excel.", "Which supplier could stop everything if it failed or was attacked?")
def supply(c, o):
    for t in c.tables:
        s, v, it = t.col(r"supplier|vendor|seller"), t.col(r"amount|value|spend|total|cost"), t.col(r"item|part|product|material|service")
        if s is None:
            continue
        if v is not None:
            tot = Counter()
            for a, b in zip(t.cells(s), t.numbers(v)):
                if a and b:
                    tot[a] += b
            full = sum(tot.values())
            if len(tot) >= 2 and full:
                sh = {k: x / full for k, x in tot.items()}
                hhi = sum(x * x for x in sh.values()) * 10000
                k, x = max(sh.items(), key=lambda z: z[1])
                o.fact(f"{k} takes {x * 100:.0f}% of the money spent with {len(tot)} suppliers. The concentration index is {hhi:,.0f} of 10,000{', which is high' if hhi > 2500 else ''}.", t.source, k, level=2 if x > .5 else 1 if hhi > 2500 else 0, kind="computed", check=lambda sh=sh, h=hhi: near(sum((p * 100) ** 2 for p in sh.values()), h), n=[round(x * 100), len(tot), round(hhi)], value=k)
        if it is not None:
            by = defaultdict(set)
            for a, b in zip(t.cells(it), t.cells(s)):
                if a and b:
                    by[a].add(b)
            one = [k for k, x in by.items() if len(x) == 1]
            if one and len(by) >= 3:
                o.fact(f"{len(one)} of {len(by)} items come from one supplier only: {listing(one, 5)}. Name a second source for each.", t.source, one[0], level=1, kind="computed", n=[len(one), len(by)], items=one)


@engine(34, "SCAMINT", "Scam Intelligence", 2, "Compares the story with 112 fraud patterns of the matrix by 101 warning signs and shows the closest ones.", "Describe what happened or paste the message.", "Which known scam does this look like, and which sentence shows it?")
def scamint(c, o):
    ps = scam_patterns(c)
    if not ps:
        if len(c.text) > 60:
            o.clear("None of the 101 warning signs stands in the text. Not every scam shows one.")
        return
    seen = set()
    for i, (p, score, why) in enumerate(ps[:3]):
        if score < 5 or i and score < .5 * ps[0][1]:
            break
        s, w, sid = why[0]
        o.fact(f"{'It fits' if not i else 'It could also be'} the pattern \"{p['name']}\" by {count(len(why), 'warning sign')}: {p['about']}", sid, "", level=2 if not i and len(why) >= 2 else 1, kind="matched" if len(why) >= 2 else "inferred", value=p["name"], n=len(why), plan=p["solve"], score=score, key=p["key"])
    for s, w, sid in sorted(scam_signs(c), key=lambda x: -x[0]["weight"])[:8]:
        if s["id"] in seen:
            continue
        seen.add(s["id"])
        o.fact(s["label"], sid, w if w in c.sources[sid][1] else "", level=2 if s["weight"] >= 8 else 1, kind="matched", words=w)


def rrn_day(ref):
    """The day hidden in a 12-digit reference (last digit of the year, day of the year), or None."""
    y, d = int(ref[0]), int(ref[1:4])
    return (y, d) if 1 <= d <= 366 else None


@engine(35, "PAYMENT", "Payment Intelligence", 2, "Reads payment references, IFSC codes and UPI IDs: which bank, which system, which day.", "Add payment references, UPI IDs or account numbers with IFSC.", "Which payment went where, by which way, and at what time?", live=True)
def payment(c, o):
    for e in c.get("utr")[:20]:
        v = e.value
        if len(v) == 12 and v.isdigit():
            x = rrn_day(v)
            if not x:
                o.see(e, f"{v} has the length of a UPI or IMPS reference. The day usually hidden in it cannot be read. Newer references need not hold one.", 1)
                continue
            y = next(z for z in range(c.now.year, c.now.year - 10, -1) if z % 10 == x[0])
            d = datetime(y, 1, 1) + timedelta(days=x[1] - 1)
            if d > c.now:
                o.see(e, f"{v}: read the usual way, this reference points to {day(d)}, which is still to come. Newer references need not hold the day, so compare it with the statement.", 1, "computed", None, d=day(d))
                continue
            said = [p for p in c.payments if v in p.text]
            same = said and abs((said[0].at - d).days) <= 1
            o.see(e, f"The reference {v} usually hides its day: {day(d)}." + (" That fits the statement." if same else f" The statement says {day(said[0].at)}. Newer references need not hold the day, so ask the bank." if said else " Compare it with the receipt."), 0 if same else 1, "computed", lambda d=d, x=x: d.timetuple().tm_yday == x[1] and d.year % 10 == x[0], d=day(d), said=day(said[0].at) if said else "")
        elif re.match(r"[A-Z]{4}[A-Z]\d{2}\d{3}", v):
            y, j = 2000 + int(v[5:7]), int(v[7:10])
            if 1 <= j <= 366 and 2005 <= y <= c.now.year:
                d = datetime(y, 1, 1) + timedelta(days=j - 1)
                o.see(e, f"{v} is a bank transfer reference of {v[:4]} from {day(d)}.", 0, "computed", lambda d=d, j=j: d.timetuple().tm_yday == j, d=day(d))
    for e in c.get("ifsc"):
        o.see(e, f"IFSC {e.value} belongs to the bank with the code {e.value[:4]}, branch {e.value[5:]}. That branch keeps the opening papers of the account.", 1, "computed", None, bank=e.value[:4], br=e.value[5:])
        net = live(c, o, "Name and place of the bank branch")
        if net:
            r = net.get(f"https://ifsc.razorpay.com/{e.value}")
            o.see(e, f"IFSC {e.value} is {r['BANK']}, {r['BRANCH']}, {r['DISTRICT']}, {r['STATE']}." if isinstance(r, dict) and r.get("BANK") else f"No branch has the IFSC {e.value}.", 1 if r else 2, "matched", None, answer=r)
    for e in c.get("upi")[:20]:
        u, b = e.value.split("@")
        o.see(e, f"The UPI ID {e.value} is run by the provider behind \"@{b}\"." + (" The first part is a phone number." if re.fullmatch(r"[6-9]\d{9}", u) else "") + (" It is a shop ID (QR code), so there is a merchant contract with papers." if re.match(r"paytmqr|bharatpe|q\d{6,}|vyapar|merchant|mab\.|ezetap", u) else "") + ("" if e.more.get("bank_known") else " This ending is not on the tool's list. Compare it with the receipt."), 1 if "S0" in c.where("upi", e.value) or len(c.where("upi", e.value)) > 1 else 0)
    paid = [p for p in c.payments if p.out]
    names = Counter(m[1].lower() for p in paid for m in re.finditer(r"([\w.-]+@[a-z]+)", p.text, re.I))
    for v, n in names.most_common(3):
        s = sum(p.out for p in paid if v in p.text.lower())
        if n >= 2:
            p = next(p for p in paid if v in p.text.lower())
            o.fact(f"{money(s)} went to {v} in {n} payments.", p.source, v, level=2 if s >= 50000 else 1, kind="computed", value=v, n=n, sums=money(s))


@engine(36, "CRYPTOINT", "Blockchain Intelligence", 2, "Checks crypto addresses by their check sum, finds look-alike addresses, and reads public totals.", "Add a wallet address or a transaction number.", "Which wallet was paid, on which network and through which exchange?", live=True)
def cryptoint(c, o):
    ad = c.get("crypto")
    for e in ad:
        ch = e.more["chain"]
        o.see(e, f"{e.shown} is {'a valid' if e.valid else 'an unproven' if e.valid is None else 'a broken'} address on {ch}." + (" Ask the exchange to freeze it. Moves on the chain are public." if e.valid is not False else " Its check sum is wrong. Money sent there would be lost, so it is most likely mistyped."), 1 if e.valid is not False else 2, "computed", lambda e=e: (checks.crypto(e.shown) or (0, None))[1] == e.valid, chain=ch)
    for i, a in enumerate(ad):
        for b in ad[i + 1:]:
            x, y = a.value, b.value
            k = 6 if x.startswith("0x") else 4
            if x != y and x[:k] == y[:k] and x[-4:] == y[-4:]:
                o.see(b, f"{a.shown[:8]}...{a.shown[-4:]} and another address in this case begin and end alike but differ in the middle. Such twins are made to be copied by mistake.", 2, "computed", None, other=x)
    for e in ad:
        if e.more["chain"].startswith("Bitcoin") and e.valid:
            net = live(c, o, "Public totals of a Bitcoin address")
            if net:
                r = (net.get(f"https://blockstream.info/api/address/{e.shown}") or {}).get("chain_stats", {})
                if r:
                    got, sp = r["funded_txo_sum"] / 1e8, r["spent_txo_sum"] / 1e8
                    o.see(e, f"{e.shown[:12]}... received {got:.8g} BTC in all, and {got - sp:.8g} BTC is still there.", 2, "computed", lambda r=r, g=got, s=sp: near(g - s, (r["funded_txo_sum"] - r["spent_txo_sum"]) / 1e8, abs_=1e-9), n=[f"{got:.8g}", f"{got - sp:.8g}"])
    for e in c.get("txid"):
        o.see(e, f"{e.value[:14]}... is the number of a transaction on an Ethereum-like network. Open it in the network's explorer and save the page as a file.", 1)
    if re.search(r"\busdt\b", c.all_text, re.I) and not ad:
        o.need("The wallet address and the network (TRC20 or ERC20) of the USDT payment. The issuer can freeze USDT, so be quick.")


def watch_rows(c, net):
    """(list, name) from an official list given as a file, or downloaded and read on this computer."""
    out = []
    for t in c.tables:
        if re.search(r"sdn|sanction|watch.?list|consolidated", t.name + next((f.name for f in c.files if f.id == t.source), ""), re.I):
            i = t.col(r"name") or 0
            out += [(t.name, v) for v in t.cells(i) if len(v) > 3]
    if net:
        csv_ = net.get("https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV", raw=True) or ""
        out += [("United States (OFAC) list", r[1]) for r in csv.reader(io.StringIO(csv_)) if len(r) > 1 and len(r[1]) > 3]
        xml = net.get("https://scsanctions.un.org/resources/xml/en/consolidated.xml", raw=True) or ""
        out += [("United Nations list", " ".join(re.findall(r"<(?:FIRST|SECOND|THIRD)_NAME>([^<]+)<", x))) for x in re.findall(r"(?s)<(?:INDIVIDUAL|ENTITY)>(.*?)</(?:INDIVIDUAL|ENTITY)>", xml)]
    return out


PERSON = r"\b(?:Mr|Mrs|Ms|Shri|Smt|Dr|Inspector|Officer|SI|ACP|DCP)\.? ([A-Z][a-z]+(?: [A-Z][a-z]+){1,3})"


@engine(37, "SANCTIONS", "Sanctions Intelligence", 2, "Compares firms and names in the case with official sanctions lists. The lists are read here. No name leaves this computer.", "Switch live lookups on, or add an official list as CSV.", "Which firms, ships or banks are named that might be under sanctions?", live=True)
def sanctions(c, o):
    who = [(n, s, qu) for n, s, qu in orgs(c)] + [(m[1], s, m[1]) for m, s, qu in hits(c, PERSON, 0, 20)]
    if not who:
        return
    rows = watch_rows(c, live(c, o, "The official sanctions lists"))
    if not rows:
        return
    drop = lambda s: re.sub(r"\b(?:pvt|private|limited|ltd|llp|inc|llc|co|company|the)\b|[.,()-]", " ", s.lower())
    pool = [(lst, n, drop(n)) for lst, n in rows]
    any_ = False
    for n, sid, qu in who[:25]:
        a = drop(n).split()
        best = max(((similar(" ".join(a), b), lst, x) for lst, x, b in pool if set(a) & set(b.split())), default=(0, "", ""))
        if best[0] >= 88:
            any_ = True
            o.fact(f"\"{n}\" is {best[0]:.0f}% alike to \"{best[2]}\" on the {best[1]}. Similar names are common. Compare country, date of birth and address on the list before anything else.", sid, qu, level=2 if best[0] >= 95 else 1, kind="inferred", value=n, n=round(best[0]), row=best[2])
    if not any_:
        o.clear(f"{count(len(who), 'name')} compared with {len(rows):,} entries. None is close.")


@engine(38, "PROCUREMENT", "Procurement Intelligence", 2, "Looks at bids of a tender for signs of agreement: prices too close, steady gaps, shared phone numbers, one bidder.", "Add a list of bids with tender, bidder and amount as CSV or Excel.", "Are there signs that bidders knew each other or that the winner was fixed?")
def procurement(c, o):
    for t in c.tables:
        b, v, te = t.col(r"bidder|tenderer|vendor|firm|company"), t.col(r"\bbid(?!der)|amount|price|quote|value"), t.col(r"tender|lot|rfp|work")
        if b is None or v is None or b == v or not re.search(r"bid|tender|quote|rfp", " ".join(t.header) + t.name, re.I):
            continue
        by = defaultdict(list)
        for i, (n, a) in enumerate(zip(t.cells(b), t.numbers(v))):
            if n and a:
                by[t.cells(te)[i] if te is not None else "the tender"].append((a, n, i))
        wins = Counter()
        for k, r in by.items():
            r.sort()
            wins[r[0][1]] += 1
            if len(r) == 1:
                o.fact(f"{k} had only one bidder, {r[0][1]}.", t.source, r[0][1], level=1, kind="computed")
            elif len(r) >= 3:
                a = [x[0] for x in r]
                cv = statistics.pstdev(a) / statistics.mean(a)
                gaps = [round(y - x, 2) for x, y in zip(a, a[1:])]
                if cv < .02:
                    o.fact(f"{k}: the {len(r)} bids differ by only {cv * 100:.1f}% on average. Honest bids are usually further apart.", t.source, r[0][1], level=2, kind="computed", check=lambda a=a, cv=cv: near(math.sqrt(sum(x * x for x in a) / len(a) - (sum(a) / len(a)) ** 2) / (sum(a) / len(a)), cv, .02, 1e-4), n=[len(r), f"{cv * 100:.1f}"])
                if len(set(gaps)) == 1 and gaps[0]:
                    o.fact(f"{k}: each bid is exactly {money(gaps[0])} above the one before. That looks arranged.", t.source, r[0][1], level=2, kind="computed", n=money(gaps[0]))
        for i, h in enumerate(t.header):
            if re.search(r"phone|mobile|email|address|account|gst|ip\b", h, re.I):
                same = defaultdict(set)
                for x, n in zip(t.cells(i), t.cells(b)):
                    if x:
                        same[x.lower()].add(n)
                for x, n in same.items():
                    if len(n) > 1:
                        o.fact(f"{listing(sorted(n))} gave the same {h.lower()}: {x}.", t.source, x, level=2, kind="matched", value=x)
        if len(by) >= 4 and wins and wins.most_common(1)[0][1] >= .75 * len(by):
            n, k = wins.most_common(1)[0]
            o.fact(f"{n} had the lowest bid in {k} of {len(by)} tenders.", t.source, n, level=1, kind="computed", n=[k, len(by)])
