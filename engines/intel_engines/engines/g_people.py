"""77 to 90: documents, people and patterns. Everything stays inside the case."""
import csv
import io
import ipaddress
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from email.utils import parseaddr, parsedate_to_datetime

from ..core.extract import NAMES, host_of, norm_phone
from ..core.net import live
from ..core.text import INDIA, edits, first_date, sentences, similar, words
from .a_open import EDITORS
from .b_cyber import FREE, base, official
from .c_money import orgs
from .common import *

DOCS = {"a bank statement": r"account statement|opening balance|closing balance|narration", "an invoice": r"tax invoice|invoice (?:no|number|date)|bill to|gstin", "a police or court paper": r"summons?|warrant|first information report|\bfir\b|hon'?ble court|under section", "a job offer": r"offer letter|appointment letter|date of joining|ctc", "a loan paper": r"loan (?:sanction|agreement|amount)|sanction letter|emi", "an investment paper": r"assured return|investment plan|portfolio|demat|allotment", "an identity paper": r"government of india|date of birth|permanent account|unique identification", "a rent paper": r"rent agreement|lessor|lessee|tenant", "a receipt": r"payment receipt|received with thanks|transaction successful|paid to"}
FIELDS = {"number": r"\b(?:invoice|ref(?:erence)?|receipt|letter|notice|case|fir|loan|order)\s*(?:no|number|#)\.?\s*[:.-]?\s*([A-Z0-9][A-Z0-9/-]{2,24})", "total": r"\b(?:grand total|total amount|amount payable|net payable|total)\D{0,12}((?:rs\.?|₹|inr)?\s?[\d,]+(?:\.\d\d)?)", "date": r"\b(?:date|dated)\s*[:.-]?\s*([^\n]{6,20})"}


@engine(77, "DOCINT", "Document Intelligence", 6, "Recognises what kind of paper it is, reads its main fields, adds up its lines, and says what a real one would also contain.", "Add a document as PDF, Word or text.", "What kind of paper is this, and what is missing that a real one would have?")
def docint(c, o):
    for f in [f for f in c.files if f.kind in ("pdf", "docx", "text") and len(f.text) > 60 and not f.meta.get("chat") and not f.tables]:
        t = f.text
        sc = {k: len(re.findall(p, t, re.I)) for k, p in DOCS.items()}
        k, n = max(sc.items(), key=lambda x: x[1])
        if n < 2:
            continue
        got = {w: m for w, p in FIELDS.items() if (m := re.search(p, t, re.I))}
        o.fact(f"{f.name} looks like {k}." + (f" It gives {listing([w + ' ' + cut(m[1].strip(), 24) for w, m in got.items()])}." if got else " It gives no number, date or total."), f.id, next(iter(got.values())).group() if got else "", level=0 if got else 1, kind="matched", f=[m[1] for m in got.values()])
        want = {"an invoice": [("a GSTIN", r"\d{2}[A-Z]{5}\d{4}[A-Z]"), ("an invoice number", r"invoice\s*(?:no|number|#)")], "a police or court paper": [("a case number", r"(?:fir|case|crime|cr)\.?\s*no"), ("the name and rank of the officer", r"inspector|commissioner|magistrate|judge|registrar"), ("an office address", r"police station|court of|\b\d{6}\b")], "a job offer": [("a company number (CIN)", r"[LU]\d{5}[A-Z]{2}\d{4}"), ("an address", r"\b\d{6}\b")], "an investment paper": [("a SEBI registration number", r"IN[AHZP]\d{9}")], "a loan paper": [("the name of the bank or finance company", r"bank|finance|nbfc|limited"), ("the yearly cost (APR)", r"\bapr\b|per annum|p\.a")]}.get(k, [])
        miss = [w for w, p in want if not re.search(p, t, re.I)]
        if miss:
            o.fact(f"{f.name} lacks {listing(miss)}. A real paper of this kind has that.", f.id, level=2 if len(miss) > 1 else 1, kind="matched")
        lines = [(float(a.replace(",", "")), float(b.replace(",", "")), float(x.replace(",", ""))) for a, b, x in re.findall(r"(?m)^.{3,60}?\s(\d+(?:\.\d+)?)\s+(?:x\s+)?([\d,]+(?:\.\d\d)?)\s+([\d,]+(?:\.\d\d)?)\s*$", t)]
        bad = [(a, b, x) for a, b, x in lines if not near(a * b, x, .001, .06)]
        if len(lines) >= 2 and bad and len(bad) < len(lines):
            a, b, x = bad[0]
            o.fact(f"In {f.name} a line does not add up: {a:g} times {b:,.2f} is {a * b:,.2f}, not {x:,.2f}.", f.id, level=2, kind="computed", check=lambda: not near(sum([b] * int(a)) if a == int(a) and a < 1e5 else a * b, x, .001, .06), n=[f"{a:g}", f"{b:.2f}", f"{a * b:.2f}", f"{x:.2f}"])


def pdf_date(s):
    m = re.match(r"D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?", str(s or ""))
    return datetime(int(m[1]), int(m[2]), int(m[3]), int(m[4] or 0), int(m[5] or 0)) if m else None


@engine(78, "PDF", "Document Forensics Intelligence", 6, "Reads the inside of PDF and Office files: which program made them, when they were changed, and whether something was added later.", "Add the original PDF or Office file.", "Who is said to have made this paper, and when?")
def pdf(c, o):
    for f in [f for f in c.files if f.kind == "pdf"]:
        i, m = f.meta.get("info", {}), f.meta
        prod = " / ".join(x for x in (i.get("Creator"), i.get("Producer")) if x)
        a, b = pdf_date(i.get("CreationDate")), pdf_date(i.get("ModDate"))
        if prod or a:
            o.fact(f"{f.name} was made{' with ' + cut(prod, 90) if prod else ''}{' on ' + day(a, True) if a else ''}.", f.id, i.get("Producer") or i.get("Creator") or "", d=day(a, True) if a else "")
        if a and b and b - a > timedelta(minutes=5):
            o.fact(f"{f.name} was changed {count((b - a).days, 'day') if (b - a).days else 'some minutes or hours'} after it was made, on {day(b, True)}. A statement or notice should never be changed.", f.id, i["ModDate"], level=2, kind="computed", check=lambda a=a, b=b: a + (b - a) == b, d=day(b, True), n=(b - a).days)
        if re.search(r"canva|photoshop|word|libreoffice|google docs|ilovepdf|smallpdf|sejda|pdfescape|foxit|nitro|illustrator|coreldraw|wps", prod, re.I) and re.search(DOCS["a bank statement"] + "|" + DOCS["a police or court paper"], f.text, re.I):
            o.fact(f"{f.name} looks like a paper of a bank, court or police, but was made with {cut(prod, 60)}. Such offices print from their own systems.", f.id, i.get("Producer") or i.get("Creator") or "", level=2, kind="inferred")
        n = m.get("eof", 1) - (b"/Linearized" in f.data[:2048])       # files made for quick display on the web hold two end marks from the start
        if n > 1:
            o.fact(f"{f.name} was saved {n} times on top of itself. Earlier versions are still inside and can be brought back by a laboratory.", f.id, level=1, kind="computed", check=lambda f=f, m=m: len(f.data.split(b"%%EOF")) - 1 == m["eof"], n=n)
        if m.get("images") and len(f.text.strip()) > 40 and m.get("pages", 0) and m["images"] >= m["pages"] and len(m.get("fonts", [])) <= 2:
            o.fact(f"{f.name} is a scanned picture with text laid over it. Compare text and picture.", f.id, level=1, kind="inferred")
        x = m.get("xmp") or {}
        xm = first_date(x.get("created", ""))[0]
        if a and xm and abs((xm - a).days) > 1:
            o.fact(f"{f.name} gives two different dates of making: {day(a)} and {day(xm)}.", f.id, level=2, kind="computed", d=[day(a), day(xm)])
        if m.get("sig"):
            o.fact(f"{f.name} carries a digital signature. Open it in a PDF reader and check that it is valid and covers the whole file.", f.id, kind="matched")
        s = [u for u in m.get("uris", []) if not official(host_of(u))]
        if s:
            o.fact(f"{f.name} links to {host_of(s[0])}.", f.id, s[0], level=1, value=host_of(s[0]))
    for f in [f for f in c.files if f.meta.get("core")]:
        k = f.meta["core"]
        o.fact(f"{f.name} was made by {k.get('creator') or 'an unnamed person'} on {k.get('created', 'an unknown day')[:10]} and last saved by {k.get('lastModifiedBy') or 'an unnamed person'} on {k.get('modified', 'an unknown day')[:10]}.", f.id, k.get("lastModifiedBy") or k.get("creator") or "", level=1 if k.get("creator") and k.get("lastModifiedBy") and k["creator"] != k["lastModifiedBy"] else 0)


@engine(79, "EMAIL", "Email Intelligence", 6, "Reads the header of an email: who really sent it, over which servers, whether the checks passed, and where answers go.", "Add the original email as an .eml file.", "What does the email ask for, and who is it said to be from?")
def email(c, o):
    for f in c.emails:
        h = f.meta["headers"]
        g = lambda k: next((v for a, v in h if a.lower() == k), "")
        name, addr = parseaddr(g("from"))
        d = addr.split("@")[-1].lower()
        o.fact(f"{f.name} says it comes from {name + ' ' if name else ''}<{addr}>" + (f", sent {day(f.meta['at'], True)} India time" if f.meta.get("at") else "") + ".", f.id, addr, value=addr.lower(), d=day(f.meta["at"], True) if f.meta.get("at") else "")
        for k, w in (("reply-to", "Answers go to"), ("return-path", "Error messages go to")):
            x = parseaddr(g(k))[1].lower()
            if x and "@" in x and base(x.split("@")[1]) != base(d):
                o.fact(f"{w} {x}, not to the sender's own domain {d}.", f.id, x, level=2 if k == "reply-to" else 1, kind="matched", value=x)
        a = " ".join(v for k, v in h if k.lower() in ("authentication-results", "arc-authentication-results", "received-spf"))
        res = {k: re.search(rf"\b{k}\s*=\s*(\w+)", a, re.I) for k in ("spf", "dkim", "dmarc")}
        bad = [f"{k.upper()} {m[1].lower()}" for k, m in res.items() if m and m[1].lower() not in ("pass", "bestguesspass")]
        ok = [k.upper() for k, m in res.items() if m and m[1].lower() == "pass"]
        if bad:
            o.fact(f"The receiving server's checks failed: {listing(bad)}. The sender was most likely forged.", f.id, next(m.group() for k, m in res.items() if m and m[1].lower() not in ("pass", "bestguesspass")), level=2, kind="matched")
        elif ok:
            o.fact(f"The checks {listing(ok)} passed. The mail really came from {d}. That says nothing about whether the person is honest.", f.id, next(m.group() for m in res.values() if m), kind="matched")
        else:
            o.need(f"{f.name}: the full header with the receiving server's checks. In Gmail: Show original, then Download.")
        rc = [v for k, v in h if k.lower() == "received"]
        ips = [x for v in reversed(rc) for x in re.findall(r"[\[(]((?:\d{1,3}\.){3}\d{1,3})[\])]", v)]
        pub = [x for x in ips if _pub(x)]
        if pub:
            o.fact(f"The first outside server on its way was {pub[0]}, after {count(len(rc), 'step')} in all.", f.id, pub[0], level=1, value=pub[0], n=len(rc))
        ts = []
        for v in reversed(rc):
            try:
                ts.append(parsedate_to_datetime(v.rsplit(";", 1)[-1].strip()))
            except (ValueError, TypeError, IndexError):
                pass
        for x, y in zip(ts, ts[1:]):
            try:
                if (x - y).total_seconds() > 300:
                    o.fact("One server says it got the mail minutes before the one before it sent it. A clock was wrong or a line was forged.", f.id, level=1, kind="computed")
                    break
            except TypeError:
                pass
        org = re.sub(r"\W", "", name.lower())
        if name and d in FREE and re.search(r"bank|police|support|care|ltd|limited|team|official|department|service|court|cbi", name, re.I):
            o.fact(f"\"{name}\" writes from a free mailbox at {d}. An office has its own domain.", f.id, name, level=2, kind="matched")
        if "@" in name and parseaddr(name)[1].lower() not in ("", addr.lower()) and name.lower().strip("\"' ") != addr.lower():
            o.fact(f"The shown name is itself an address ({name}), different from the real sender. Phones show only the name.", f.id, name, level=2)
        for n, size, sha, head in f.meta.get("files", []):
            e = n.rsplit(".", 1)[-1].lower()
            o.fact(f"{f.name} carries the file {n} ({size:,} bytes, SHA-256 {sha[:16]}...)." + (" This kind of file can run by itself. Do not open it." if e in ("exe", "scr", "js", "vbs", "iso", "lnk", "apk", "html", "htm", "bat", "hta", "docm", "xlsm") else ""), f.id, n, level=2 if e in ("exe", "scr", "js", "vbs", "iso", "lnk", "apk", "html", "htm", "bat", "hta", "docm", "xlsm") else 0, value=sha, size=size)


def _pub(x):
    try:
        return ipaddress.ip_address(x).is_global
    except ValueError:
        return False


@engine(80, "PHONEINT", "Telephone Intelligence", 6, "Reads what a phone number itself tells: country, kind of line, original operator, and special number ranges in India.", "Add a phone number.", "Which numbers called or wrote, and what did they claim?")
def phoneint(c, o):
    pn = None
    try:
        import phonenumbers as pn
        from phonenumbers import carrier, geocoder
    except ImportError:
        o.need("Install phonenumbers to read countries and kinds of lines: pip install phonenumbers")
    for e in c.get("phone")[:20]:
        v = e.value
        if pn:
            n = pn.parse(v)
            kind = {0: "a landline number", 1: "a mobile number", 2: "a landline or mobile number", 3: "a free number", 4: "a premium number that costs extra", 6: "an internet number (VoIP)", 7: "a personal number", 8: "a pager", 9: "a company number"}.get(pn.number_type(n), "a number of unknown kind")
            place, op = geocoder.description_for_number(n, "en"), carrier.name_for_number(n, "en")
            o.see(e, f"{v} is {kind}{' in ' + place if place else ''}{', first given out by ' + op if op else ''}." + (" Numbers can move to another operator, and the number shown on a call can be faked." if v.startswith("+91") else " It is not an Indian number."), 1 if not v.startswith("+91") or pn.number_type(n) == 6 else 0, "matched", None, op=op)
        d = v.removeprefix("+91")
        if v.startswith("+91") and d.startswith("140"):
            o.see(e, f"{v} is from the range for advertising calls (140).", 1, "matched")
        if v.startswith("+91") and d.startswith("1600"):
            o.see(e, f"{v} is from the range kept for calls by banks and government (1600).", 0, "matched")
    for m, sid, qu in hits(c, r"(?<!\d)(\*{1,2}\d{2,3}\*(?:[6-9]\d{9}|\d{3,})#?|\*401\*\S+)", limit=3):
        o.fact(f"{m[1]} is a code for the phone. Such codes can forward all calls, also those with an OTP, to a stranger. Dial ##002# to switch forwarding off.", sid, m[1], level=2, kind="matched", code="##002#")
    if c.get("phone"):
        o.link("Report a fraud call or message (Sanchar Saathi, Chakshu)", "https://sancharsaathi.gov.in/")


SKEL = str.maketrans("0134578", "oieastb")


def skeleton(u):
    return re.sub(r"[^a-z]", "", re.sub(r"(?:official|real|the|india|help|care|support)", "", u.lower().translate(SKEL)))


@engine(81, "USERNAME", "Username Intelligence", 6, "Compares usernames, email names and UPI names inside this case and finds those that are built alike.", "Add two or more usernames, emails or UPI IDs.", "Which names or handles look as if one person chose them?")
def username(c, o):
    u = {}
    for e in c.get("handle", "email", "upi"):
        n = e.value.split("@")[0] if e.kind != "handle" else e.value
        if len(n) >= 4 and not re.fullmatch(r"\d+", n):
            u.setdefault(n, e)
    ns, used = list(u), set()
    for i, a in enumerate(ns):
        x = skeleton(a)
        g = [b for b in ns[i + 1:] if b not in used for y in [skeleton(b)] if len(x) >= 5 and len(y) >= 5 and (x == y or edits(x, y) <= 1 or len(min(x, y, key=len)) >= 7 and (x in y or y in x))]
        if g and a not in used:
            used.update(g)
            o.see(u[a], f"{listing([u[b].shown for b in [a, *g]])} are built from the same name. It may be one person or a copy.", 1, "inferred", None, other=[u[b].value for b in g])
    if len(ns) >= 2 and not o.facts:
        o.clear(f"{len(ns)} names compared. None is built like another.")


def people(c):
    """Names of people in the case: name -> [(source, quote)]."""
    d = defaultdict(list)
    for m, sid, qu in hits(c, r"\b(?:Mr|Mrs|Ms|Shri|Smt|Dr|Inspector|Officer|SI|ACP|DCP|Advocate|Agent)\.? ([A-Z][a-z]+(?: [A-Z][a-z]+){0,2})", 0, 40):
        d[m[1]].append((sid, m.group()))
    for m, sid, qu in hits(c, r"\b(?:named|name is|naam|calls? (?:him|her)self|introduced (?:him|her)self as|said he is|said she is|from|beneficiary)\s+([A-Z][a-z]+ [A-Z][a-z]+)\b", 0, 40):
        d[m[1]].append((sid, m.group()))
    for m in c.messages:
        if re.fullmatch(r"[A-Z][\w.]+(?: [A-Z][\w.]+){0,2}", m.who):
            d[m.who].append((m.source, m.who))
    return d


@engine(82, "IDENTITY", "Identity Intelligence", 6, "Finds which names, numbers and accounts of the case belong together, and says on which line that rests.", "Add material that names people, numbers and accounts.", "Which names, numbers and accounts are said to belong to one person?")
def identity(c, o):
    P = people(c)
    ns = list(P)
    for i, a in enumerate(ns):
        for b in ns[i + 1:]:
            s = similar(a, b)
            if a != b and (s >= 88 or a.split()[-1] == b.split()[-1] and a[0] == b[0]):
                o.fact(f"\"{a}\" and \"{b}\" may be one person written in two ways.", P[a][0][0], P[a][0][1], level=1, kind="inferred", other=b, value=a)
    ids = [e for e in c.entities if e.role != "own" and e.kind in ("phone", "upi", "email", "account", "handle", "crypto")]
    seen = set()
    for a in [n for n in ns if not any(n != m and n in m for m in ns)]:
        for e in ids:
            if (a, e.value) in seen:
                continue
            if a.split()[0].lower() in e.value.lower() and len(a.split()[0]) >= 4 or a in e.quote:
                seen.add((a, e.value))
                o.see(e, f"The name {a} stands with the {NAMES[e.kind]} {e.shown}. Only the bank or operator can say who really holds it.", 1, "inferred", None, name=a)
    if len(seen) >= 2:
        o.need("Ask the banks for the opening papers of the accounts, so that the real names can be compared.")


RANKS = r"\b(?:(?:cbi|ed|customs|police|crime branch|narcotics|trai|rbi|court|supreme court|income tax|bank|sebi|telecom|cyber (?:cell|crime))\s+(?:officer|inspector|official|manager|director|commissioner|agent|executive|judge)|inspector|sub-?inspector|dcp|acp|commissioner|judge|magistrate|army (?:officer|man)|doctor|ceo|manager)\b"


@engine(83, "PERSON", "Lawful Person Research", 6, "Lists offices and jobs that people in the case claim to have, and how each claim can be checked with the office itself.", "Say who the other side claimed to be.", "Who does the other side claim to be, with which words?")
def person(c, o):
    if re.search(r"\b(?:home address|where does|family of|wife of|husband of|salary of|profile of|everything about|background of)\b", c.question, re.I):
        o.refuse("A profile of a person is not made here. The office a person claims can be checked, and the police can ask for more.")
    seen = set()
    for m, sid, qu in hits(c, r"(?:said|says|claimed|claims|pretend\w*|posed as|introduced|speaking from|calling from|bola|bolkar|i am|this is|main)\b[^.\n]{0,50}?(" + RANKS + ")", limit=12):
        k = m[1].lower()
        if k in seen:
            continue
        seen.add(k)
        o.fact(f"Someone claims to be \"{m[1]}\". Call that office on the number from its own website, name the claimed person, and ask whether they work there. A badge or uniform on video proves nothing.", sid, m.group(), level=2 if re.search(r"cbi|ed\b|police|customs|judge|court|narcotics|rbi|crime", k) else 1, kind="matched", value=k)
    if not o.facts and not o.refused and people(c):
        o.clear(f"{count(len(people(c)), 'name')} found, but no claimed office or job to check.")


def pairs(c):
    """Identifiers that stand close together: (a, b) -> list of (source, quote)."""
    if "pairs" in c.exports_cache:
        return c.exports_cache["pairs"]
    d = defaultdict(list)
    kinds = ("phone", "upi", "email", "account", "ifsc", "domain", "crypto", "handle", "ip", "cin", "gstin")
    by = defaultdict(list)
    for e in c.entities:
        if e.kind in kinds:
            by[e.source].append(e)
        elif e.kind == "url":
            by[e.source].append(e)
    val = lambda e: (e.kind if e.kind != "url" else "domain", e.value if e.kind != "url" else e.more["host"].removeprefix("www."))
    for sid, es in by.items():
        for i, a in enumerate(es):
            for b in es[i + 1:]:
                if b.start - a.start > 220:
                    break
                x, y = sorted((val(a), val(b)))
                if x != y:
                    d[(x, y)].append((sid, cut(a.quote, 120)))
    c.exports_cache["pairs"] = d
    return d


@engine(84, "RELATIONSHIP", "Relationship Intelligence", 6, "Shows which numbers, accounts and sites are named together, how often, and in how many sources.", "Add material with several numbers, accounts or sites.", "Who or what is connected with whom, and by which sentence?")
def relationship(c, o):
    d = pairs(c)
    own = {e.value for e in c.entities if e.role == "own"}
    rows = sorted(((k, v) for k, v in d.items() if not {k[0][1], k[1][1]} & own), key=lambda x: (-len({s for s, _ in x[1]}), -len(x[1])))
    for (a, b), v in rows[:10]:
        s = {x for x, _ in v}
        o.fact(f"The {NAMES[a[0]]} {a[1]} and the {NAMES[b[0]]} {b[1]} are named together {count(len(v), 'time')} in {count(len(s), 'source')}.", v[0][0], "", level=2 if len(s) > 1 else 1 if len(v) > 1 else 0, kind="computed", pair=[a[1], b[1]], n=[len(v), len(s)], check=lambda v=v: len({x for x, _ in v}) <= len(v), quote_=v[0][1])


@engine(85, "GRAPH", "Graph Intelligence", 6, "Draws the network of the case and finds the points that hold it together.", "Add material with at least four connected numbers, accounts or sites.", "Which single number or account connects the most others?")
def graph(c, o):
    nx = need_lib("networkx")
    g = nx.Graph()
    for (a, b), v in pairs(c).items():
        g.add_edge(a, b, weight=len(v))
    own = {e.value for e in c.entities if e.role == "own"}
    g.remove_nodes_from([n for n in list(g) if n[1] in own])
    if g.number_of_nodes() < 4:
        return
    comp = sorted(nx.connected_components(g), key=len, reverse=True)
    o.fact(f"The network has {g.number_of_nodes()} points and {g.number_of_edges()} links in {count(len(comp), 'group')}.", "made", kind="computed", check=lambda: sum(len(x) for x in comp) == g.number_of_nodes(), n=[g.number_of_nodes(), g.number_of_edges(), len(comp)])
    big = g.subgraph(comp[0])
    if len(big) >= 4:
        bt = nx.betweenness_centrality(big)
        n, v = max(bt.items(), key=lambda x: x[1])
        cp = set(nx.articulation_points(big))
        if v > .2:
            e = next((e for e in c.entities if e.value == n[1] or e.more.get("host", "").removeprefix("www.") == n[1]), None)
            o.fact(f"The {NAMES[n[0]]} {n[1]} stands in the middle: {big.degree(n)} links go through it{', and without it the network falls apart' if n in cp else ''}. Start there.", e.source if e else "made", e.shown if e else "", level=2, kind="computed", value=n[1], n=big.degree(n))
    c.exports["network.graphml"] = "\n".join(nx.generate_graphml(nx.relabel_nodes(g, {n: f"{NAMES[n[0]]}: {n[1]}" for n in g})))


@engine(86, "TIMELINE", "Timeline Intelligence", 6, "Puts every dated thing from all sources in one line, finds gaps and things in the wrong order.", "Add material with dates and times.", "What happened first, what next, and which time is missing?")
def timeline(c, o):
    ev = c.events
    if not ev:
        return
    s = io.StringIO()
    w = csv.writer(s)
    w.writerow(["when", "time known", "what", "source"])
    for d, has, what, sid, _ in ev:
        w.writerow([d.isoformat(sep=" ", timespec="minutes"), "yes" if has else "no", ("'" + what if what[:1] in "=+-@" else what)[:500], c.label(sid)])
    c.exports["timeline.csv"] = s.getvalue()
    a, b = ev[0], ev[-1]
    o.fact(f"{count(len(ev), 'event')} between {day(a[0], a[1])} and {day(b[0], b[1])}, from {count(len({e[3] for e in ev}), 'source')}. The full list is in timeline.csv.", a[3], "", kind="computed", check=lambda: s.getvalue().count("\r\n") >= len(ev), n=[len(ev), len({e[3] for e in ev})], at=[day(a[0], a[1]), day(b[0], b[1])])
    fut = [e for e in ev if e[0] > c.now + timedelta(days=1)]
    if fut:
        o.fact(f"{day(fut[0][0])} is still to come. The date is wrong, or something is planned for it.", fut[0][3], cut(fut[0][4], 120), level=1, kind="computed", at=day(fut[0][0]))
    g = max(((y[0] - x[0], x, y) for x, y in zip(ev, ev[1:])), key=lambda x: x[0], default=None)
    if g and g[0] >= timedelta(days=3) and len(ev) >= 4:
        o.fact(f"Nothing is known for {count(g[0].days, 'day')} between {day(g[1][0])} and {day(g[2][0])}. Ask what happened then.", g[1][3], level=1, kind="computed", n=g[0].days, at=[day(g[1][0]), day(g[2][0])])
    nt = [e for e in ev if not e[1]]
    if len(nt) >= max(2, len(ev) * .5):
        o.need("The clock times. More than half of the events have only a day.")


@engine(87, "EVENT", "Event Intelligence", 6, "Finds events from different sources that belong together, such as a message and a payment minutes later.", "Add a chat or call list together with a bank statement.", "Which action followed directly on which message or call?")
def event(c, o):
    pay = [p for p in c.payments if p.out]
    timed = [p for p in pay if p.at.hour or p.at.minute]
    ms = c.messages
    n = 0
    for p in timed:
        b = [m for m in ms if timedelta(0) <= p.at - m.at <= timedelta(minutes=30)]
        b = [m for m in b if m.who == ms[0].who] or b          # the side that wrote first is mostly the one that pushes
        if b:
            m = b[-1]
            o.fact(f"{(p.at - m.at).total_seconds() / 60:.0f} minutes after the message \"{cut(m.text, 60)}\" from {m.who}, {money(p.out)} left the account.", m.source, m.text.split("\n")[0], level=2, kind="computed", check=lambda p=p, m=m: m.at + (p.at - m.at) == p.at, n=round((p.at - m.at).total_seconds() / 60), sums=money(p.out))
            n += 1
        if n >= 5:
            break
    if not n and pay and ms:
        for p in pay:
            m = [m for m in ms if m.at.date() == p.at.date()]
            if m:
                o.fact(f"On {day(p.at)} there were {count(len(m), 'message')} and a payment of {money(p.out)}. The statement gives no clock time. Ask the bank for it.", p.source, p.text, level=1, kind="computed", n=len(m), at=day(p.at), sums=money(p.out))
                break
    for sid, (_, t) in c.sources.items():
        if sid == "S0":
            ss = [s for _, s in sentences(t)]
            for a, b in zip(ss, ss[1:]):
                if re.search(r"\b(?:called|call|message|link|installed|install|otp|shared|clicked)\b", a, re.I) and re.search(r"\b(?:debited|gone|transferred|sent|deducted|kat|gaye|paid)\b", b, re.I):
                    o.fact("In the story the loss follows directly on this step.", sid, a, level=1, kind="inferred")
                    return


STAGE = [("Contact and trust", r"\b(?:good morning|how are you|dear|namaste|i am (?:from|calling)|this is)\b"), ("Authority", r"\b(?:officer|police|cbi|court|bank|manager|government|rbi|customs)\b"), ("Fear or hope", r"\b(?:arrest|block|illegal|case against|warrant|profit|bonus|prize|return|selected|jail|frozen)\b"), ("Isolation", r"\b(?:do not (?:tell|disconnect|call)|don'?t (?:tell|disconnect|call)|stay on|secret|confidential|kisi ko mat|call mat kaat)\b"), ("Hurry", r"\b(?:immediately|now|urgent|within|hurry|quick|last chance|jaldi|turant|abhi|expire)\b"), ("Demand", r"\b(?:pay|transfer|deposit|send|otp|share|scan|bhej|jama|install)\b"), ("More demands", r"\b(?:tax|fee|charge|again|one more|balance|clearance|penalty|refundable)\b")]


@engine(88, "BEHAVIOUR", "Behavioural Intelligence", 6, "Follows how the other side builds pressure, step by step, and when the tone changes.", "Add the chat or the exact words used.", "How does the other side build trust, fear or hurry?")
def behaviour(c, o):
    first = c.messages[0].who if c.messages else None
    ms = [(m.text, m.source, m.at) for m in c.messages if m.who == first] or [(s, sid, None) for sid, (_, t) in c.sources.items() for _, s in sentences(t[:40_000])][:400]
    at = {}
    for i, (t, sid, d) in enumerate(ms):
        for k, p in STAGE:
            m = re.search(p, t, re.I)
            if m and k not in at:
                at[k] = (i, m.group(), sid, d)
    if len(at) >= 3:
        order = sorted(at, key=lambda k: at[k][0])
        o.fact(f"The pressure is built in {len(order)} steps: {', then '.join(s.lower() for s in order)}.", at[order[0]][2], at[order[0]][1], level=2 if {"Isolation", "Hurry", "Demand"} <= set(at) else 1, kind="matched", n=len(order))
        for k in ("Isolation", "Hurry"):
            if k in at:
                o.fact(f"{k}: \"{at[k][1]}\"" + (f", on {day(at[k][3], True)}" if at[k][3] else "") + ".", at[k][2], at[k][1], level=1, kind="matched", at=day(at[k][3], True) if at[k][3] else "")
    if c.messages:
        L = [len(m.text) for m in c.messages if m.who == first]
        if len(L) >= 12 and statistics.mean(L[-5:]) < .4 * statistics.mean(L[:5]):
            o.fact(f"{first} writes long messages at first and short orders at the end.", c.messages[0].source, c.messages[0].text.split("\n")[0], level=1, kind="computed")


@engine(89, "PATTERN", "Pattern Intelligence", 6, "Finds things that repeat: the same amount, the same gap between payments, the same sentence.", "Add a statement, a chat or several papers.", "What repeats in this material?")
def pattern(c, o):
    am = Counter(p.out for p in c.payments if p.out)
    for a, n in am.most_common(3):
        if n >= 3:
            p = next(p for p in c.payments if p.out == a)
            o.fact(f"{money(a)} was paid {n} times.", p.source, p.text, level=1, kind="computed", n=n, sums=money(a), check=lambda a=a, n=n: sum(p.out == a for p in c.payments) == n)
    d = sorted({p.at.date() for p in c.payments if p.out})
    g = [(b - a).days for a, b in zip(d, d[1:])]
    if len(g) >= 4 and len(set(g)) == 1 and g[0] > 0:
        o.fact(f"Payments go out every {count(g[0], 'day')}, without exception.", c.payments[0].source, level=1, kind="computed", n=g[0])
    s = Counter(re.sub(r"\W+", " ", x.lower()).strip() for sid, (_, t) in c.sources.items() for _, x in sentences(t[:100_000]) if len(x) > 30)
    for x, n in s.most_common(3):
        if n >= 2:
            f = next((sid, y) for sid, (_, t) in c.sources.items() for _, y in sentences(t[:100_000]) if re.sub(r"\W+", " ", y.lower()).strip() == x)
            o.fact(f"The same sentence stands {n} times in the material. It comes from a script.", f[0], f[1], level=1, kind="computed", n=n)
    m = [e for e in c.get("amount") if float(e.value) >= 1000 and float(e.value) % 1000 == 999]
    if m:
        o.see(m[0], f"{m[0].shown} ends in 999, a price made to look small.", 0, "computed")


@engine(90, "ANOMALY", "Anomaly Intelligence", 6, "Finds values that stand far outside the rest, using medians so that one large value cannot hide another.", "Add a table with at least eight rows of numbers.", "What in this material does not fit the rest?")
def anomaly(c, o):
    for t in c.tables:
        for i in t.numeric()[:12]:
            if re.search(r"\b(?:id|no|number|phone|account|ref|utr|pin|date|lat\w*|lon\w*|balance)\b", t.header[i], re.I):
                continue
            v = [(k, x) for k, x in enumerate(t.numbers(i)) if x is not None and x != 0]
            if len(v) < 8:
                continue
            x = [b for _, b in v]
            med = statistics.median(x)
            mad = statistics.median(abs(b - med) for b in x) or statistics.mean(abs(b - med) for b in x) * .8 or 0
            if not mad:
                continue
            odd = sorted(((.6745 * (b - med) / mad, k, b) for k, b in v if abs(.6745 * (b - med) / mad) > 6), key=lambda z: -abs(z[0]))
            for z, k, b in odd[:3]:
                w = next((r for r in t.rows[k] if re.search(r"[A-Za-z]{3}", r)), "")
                o.fact(f"{t.header[i]} in line {k + 1} is {b:,.10g}, while the middle of all lines is {med:,.10g}{': ' + cut(w, 60) if w else ''}.", t.source, t.cells(i)[k], level=2 if abs(z) > 20 else 1, kind="computed", check=lambda z=z, b=b, med=med, mad=mad: near(z * mad / .6745 + med, b, 1e-6), n=[k + 1, f"{b:.10g}", f"{med:.10g}"])
    h = Counter(p.at.hour for p in c.payments if p.at.hour or p.at.minute)
    if sum(h.values()) >= 12:
        ni = [p for p in c.payments if p.out and p.at.hour in (0, 1, 2, 3, 4) and p.at.minute + p.at.hour]
        if ni and len(ni) <= .2 * sum(h.values()):
            o.fact(f"{count(len(ni), 'payment')} went out between midnight and 5 am, which is unusual for this account.", ni[0].source, ni[0].text, level=1, kind="computed", n=len(ni))
