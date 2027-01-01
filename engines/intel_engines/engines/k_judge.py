"""127 to 140: these engines judge what the others found. They run last, also after 141 to 147."""
import statistics
from collections import Counter, defaultdict
from datetime import timedelta

from ..core import gate
from ..core.extract import NAMES
from ..core.search import Index
from ..core.text import first_date, sentences, words
from .b_cyber import base, indicators, official, scam_patterns
from .c_money import HEAR, UNSURE
from .common import *
from .g_people import pairs, pdf_date

OK = ("confirmed", "probable")


def grades(c):
    """Every source on the two-part scale: A to F for the source, 1 to 6 for what it says."""
    if "grades" in c.exports_cache:
        return c.exports_cache["grades"]
    out = {}
    bad = Counter(f.source for f in c.results if f.level == 2 and f.engine in ("PDF", "FORENSIC", "IMINT", "FININT", "AUDINT", "EMAIL", "DOCINT") and f.grade in OK)
    for sid, (label, t) in c.sources.items():
        f = next((x for x in c.files if x.id == sid), None)
        why = []
        if f is None:
            s, why = "C", ["a person's own account, usually honest but from memory"]
            if len(re.findall(HEAR, t, re.I)) > 2:
                s, why = "D", ["much of it was only heard"]
        elif f.kind == "email" and re.search(r"dkim=pass", str(f.meta.get("headers")), re.I):
            s, why = "B", ["an original email whose checks passed"]
        elif f.kind in ("pcap", "pcapng", "exe", "apk", "wav") or f.meta.get("exif", {}).get("Model"):
            s, why = "B", ["an original file"]
        elif f.tables or f.meta.get("chat") or f.kind in ("json", "email"):
            s, why = "C", ["an export that could have been edited"]
        elif f.kind in ("image", "pdf", "docx"):
            s, why = "D", ["a copy or picture without proof of origin"]
        else:
            s, why = "D", ["a text without proof of origin"]
        if bad[sid]:
            s, why = "E", why + ["signs of a change were found in it"]
        ids = {(e.kind, e.value) for e in c.entities if e.source == sid and e.kind not in ("amount", "date", "freq")}
        also = sum(len(c.by_value.get(k, ())) > 1 for k in ids)
        n = 5 if bad[sid] else 2 if also >= 2 else 3 if also else 6 if not ids else 4 if re.search(UNSURE, t, re.I) and f is None else 3
        out[sid] = (s, n, why, also)
    c.exports_cache["grades"] = out
    return out


SW = {"A": "fully reliable", "B": "usually reliable", "C": "fairly reliable", "D": "not usually reliable", "E": "unreliable", "F": "cannot be judged"}
NW = {1: "confirmed by others", 2: "probably true", 3: "possibly true", 4: "doubtful", 5: "improbable", 6: "cannot be judged"}


@engine(127, "SOURCE", "Source Intelligence", 10, "Grades every source on the scale that investigators use: A to F for the source, 1 to 6 for what it says.", "Add at least one source.", "Who is behind each source, and what do they gain?", last=True)
def source(c, o):
    for sid, (s, n, why, also) in grades(c).items():
        o.fact(f"{c.label(sid)[0].upper() + c.label(sid)[1:]}: {s}{n}. The source is {SW[s]} ({listing(why)}). What it says is {NW[n]}{', because ' + count(also, 'detail') + ' also ' + ('stands' if also == 1 else 'stand') + ' in another source' if also else ''}.", sid, level=2 if s == "E" else 0, kind="inferred", grade=f"{s}{n}", n=also)


@engine(128, "PROVENANCE", "Provenance Intelligence", 10, "Writes down where each file came from, what its own data says about its making, and what is missing in the chain.", "Add the original files.", "How did each paper or file reach the person who gave it?", last=True)
def provenance(c, o):
    for f in c.files:
        i, k, x = f.meta.get("info", {}), f.meta.get("core") or {}, f.meta.get("exif", {})
        made = i.get("CreationDate") or k.get("created") or x.get("DateTimeOriginal") or (str(f.meta["at"]) if f.meta.get("at") else "")
        by = i.get("Creator") or i.get("Producer") or k.get("creator") or " ".join(filter(None, (x.get("Make"), x.get("Model")))) if isinstance(i, dict) else ""
        made = next((day(d) for d in [pdf_date(made) or first_date(str(made).replace(":", "-", 2))[0]] if d), "") if made else ""
        o.fact(f"{f.name}: taken in on {day(c.now, True)} with the fingerprint {f.sha256[:16]}..." + (f", made on {made}" if made else ", with no date of making inside") + (f" by {cut(str(by), 50)}" if by else "") + ".", f.id, level=0 if made else 1, kind="observed", at=day(c.now, True), made=made)
    if c.files:
        o.need("For every file: who saved it, on which device, on which day, and who had it since. Write it down now.")


@engine(129, "EVIDENCE", "Evidence Intelligence", 10, "Checks whether the evidence would hold: originals, complete, unchanged, and with the certificate that the law asks for.", "Add the files that should serve as evidence.", "Which claim of the case has no paper behind it yet?", last=True)
def evidence(c, o):
    n = len(c.files)
    if not n:
        o.need("Files. So far the case rests only on the story.")
        return
    shots = [f for f in c.images if not f.meta.get("exif", {}).get("Model")]
    if shots:
        o.fact(f"{count(len(shots), 'picture is', 'pictures are')} without camera data, such as screenshots. They count little alone. Add the export, statement or original file behind them.", shots[0].id, level=1, kind="matched", n=len(shots))
    bad = [f for f in c.results if f.level == 2 and f.engine in ("PDF", "FORENSIC", "FININT", "AUDINT", "DOCINT") and f.source != "S0" and f.grade in OK and re.search(r"changed|does not add up|cut out|hides|not match|lacks", f.text)]
    if bad:
        o.fact(f"{count(len({b.source for b in bad}), 'file')} should not be used before a doubt is settled: {listing([f'{b.source} ({b.id})' for b in bad], 5)}.", "made", level=2, kind="computed", ids=[b.id for b in bad], n=len({b.source for b in bad}))
    un = [f for f in c.files if f.note]
    for f in un[:3]:
        o.fact(f"{f.name} was not read: {f.note}", f.id, level=1)
    o.need("The certificate under section 63 of the Bharatiya Sakshya Adhiniyam for every electronic record, with its SHA-256 fingerprint. Keep the original device and file unchanged.")


@engine(130, "HYPOTHESIS", "Hypothesis Intelligence", 10, "Sets several explanations against each other and asks which findings speak against each. The one with the least against it stands first.", "Describe the case.", "Which other explanation would also fit all facts?", last=True)
def hypothesis(c, o):
    p = scam_patterns(c)
    t = c.text.lower()
    H = [(f"It is the fraud \"{x[0]['name']}\"", x) for x in p[:3] if x[1] >= 5]
    if not H:
        return
    fs = [f for f in c.results if f.level and f.grade in OK]
    sig = {s["id"] for s, _, _ in [w for x in p for w in x[2]]}
    rows = []
    for name, x in H:
        mine = {s["id"] for s, _, _ in x[2]}
        rows.append((name, len(sig - mine), len(mine), x[2][0]))
    # Two plain explanations that are easily forgotten.
    ok = [f for f in fs if f.engine in ("DOMAININT", "GOVINT", "BRAND", "EMAIL", "LEGALINT", "WEBINT") and f.level == 2]
    rows.append(("It is a real firm or office that behaved badly", len(ok) + 2 * bool(re.search(r"arrest|otp|safe account", t)), 0, None))
    rows.append(("It is a quarrel between people who know each other", 2 * (not re.search(r"\b(?:friend|brother|partner|relative|neighbour|husband|wife|dost|rishtedar)\b", t)) + len(ok), 0, None))
    rows.sort(key=lambda r: (r[1], -r[2]))
    for i, (n, against, pro, w) in enumerate(rows):
        o.fact(f"{n}: {count(against, 'point')} against it" + (f", {pro} for it" if pro else "") + "." + (" It stands first for now." if not i else ""), w[2] if w else "made", w[1] if w and w[1] in c.sources.get(w[2], ("", ""))[1] else "", level=1 if not i else 0, kind="inferred", n=[against, pro])
    if len(H) > 1:
        a, b = H[0][1], H[1][1]
        d = [s["label"] for s, _, _ in a[2] if s["id"] not in {z["id"] for z, _, _ in b[2]}]
        if d:
            o.need(f"To tell \"{a[0]['name']}\" from \"{b[0]['name']}\", make sure of this: {cut(d[0], 160)}")


@engine(131, "CONTRADICTION", "Contradiction Intelligence", 10, "Compares amounts, days and references across all sources and shows where they disagree.", "Add the story together with a statement, chat or receipt.", "Which two statements in this material cannot both be true?", last=True)
def contradiction(c, o):
    story = [e for e in c.entities if e.source == "S0"]
    out = [p for p in c.payments if p.out]
    if out:
        a = {p.out for p in out}
        s = sum(p.out for p in out)
        for e in story:
            if e.kind == "amount" and e.more.get("currency") == "INR" and float(e.value) >= 100:
                v = float(e.value)
                near_ = c.text[max(0, e.start - 70):e.start + 70]
                if re.search(r"\b(?:sent|paid|transfer\w*|debited|bheja|bheje|gaye|deposited|jama|lost|total)\b", near_, re.I) and v not in a and not near(v, s, .005) and not any(near(v, x + y, .001) for x in a for y in a):
                    o.see(e, f"The story says {money(v)} was paid, but no such payment stands in the statement. It may have gone from another account, or the amount is wrong.", 2, "computed", lambda v=v: all(abs(p.out - v) > .5 for p in out), sums=money(v))
        days = {p.at.date() for p in out}
        for e in story:
            if e.kind == "date":
                from datetime import date
                d = date.fromisoformat(e.value[:10])
                near_ = c.text[max(0, e.start - 60):e.start + 120]
                lo, hi = min(p.at.date() for p in c.payments), max(p.at.date() for p in c.payments)
                if re.search(r"\b(?:sent|paid|transfer\w*|debited|bheja|gaye|deposited)\b", near_, re.I) and lo <= d <= hi and d not in days:
                    o.see(e, f"The story puts a payment on {e.shown}, but the statement shows none on that day. The nearest is on {day(min(out, key=lambda p: abs((p.at.date() - d).days)).at)}.", 1, "computed", lambda d=d: d not in days, at=day(min(out, key=lambda p: abs((p.at.date() - d).days)).at))
        ref = " ".join(p.text for p in c.payments)
        for e in story:
            if e.kind == "utr" and e.value not in ref:
                o.see(e, f"The reference {e.shown} from the story stands nowhere in the statement.", 1, "matched")
    n = {}
    for e in c.get("phone", "account"):
        n.setdefault(re.sub(r"\D", "", e.value)[-10:], e)
    v = list(n)
    for i, a in enumerate(v):
        for b in v[i + 1:]:
            if len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1:
                ea, eb = n[a], n[b]
                if ea.source != eb.source or ea.start != eb.start:
                    o.see(ea, f"{ea.shown} and {eb.shown} differ in a single digit. One is probably a typing mistake.", 1, "computed", lambda a=a, b=b: sum(x == y for x, y in zip(a, b)) == len(a) - 1, other=eb.value)
    says = [(m, s) for m, s, _ in hits(c, r"\bi (?:did not|didn'?t|never) (?:share|give|tell|gave|told)[^.\n]{0,30}\botp\b", limit=1)]
    gave = [(m, s) for m, s, _ in hits(c, r"\b(?:i (?:shared|gave|told|entered)|maine)[^.\n]{0,30}\botp\b[^.\n]{0,20}", limit=1)]
    if says and gave:
        o.fact(f"One sentence says the OTP was not shared, another says \"{cut(gave[0][0].group(), 60)}\". Ask calmly which is right.", says[0][1], says[0][0].group(), level=2, kind="inferred", other=gave[0][0].group())
    if len(c.sources) > 1 and not o.facts:
        o.clear(f"{len(c.sources)} sources compared by amount, day and reference. No contradiction was found.")


@engine(132, "CORROBORATION", "Corroboration Intelligence", 10, "Finds what is said by two or more independent sources, and what rests on one alone.", "Add a second source.", "Which important claim rests on one voice alone?", last=True)
def corroboration(c, o):
    copies = Counter(f.sha256 for f in c.files)
    dup = {f.id for f in c.files if copies[f.sha256] > 1}
    rows = []
    for (k, v), s in c.by_value.items():
        s = gate.witnesses(c, sorted(x for x in s if x not in dup))
        if len(s) >= 2 and k in NAMES:
            rows.append((len(s), k, v, sorted(s)))
    own = {e.value for e in c.entities if e.role == "own"}
    rows = sorted([r for r in rows if r[2] not in own], reverse=True)
    for n, k, v, s in rows[:6]:
        e = next(e for e in c.entities if e.kind == k and e.value == v)
        o.see(e, f"The {NAMES[k]} {e.shown} is backed by {n} independent sources ({listing(s)}).", 1, "computed", lambda k=k, v=v, n=n: len(gate.witnesses(c, sorted({e.source for e in c.entities if e.kind == k and e.value == v}))) >= n, n=n, src=s)
    big = [e for e in c.get("upi", "account", "utr", "crypto") if len(c.by_value[(e.kind, e.value)]) == 1]
    if big and len(c.sources) > 1:
        o.fact(f"{count(len(big), 'payment detail rests', 'payment details rest')} on one source alone: {listing([e.shown for e in big], 4)}. Look for a second.", big[0].source, big[0].shown, level=1, kind="computed", n=len(big), v=[e.shown for e in big])


@engine(133, "DECEPTION", "Deception Intelligence", 10, "Collects signs that someone wants to mislead: false names, changed files, hidden texts, too perfect stories.", "Add material from the other side.", "Where does the material try to mislead its reader?", last=True)
def deception(c, o):
    G = {"a false name or address": ("DOMAININT", "BRAND", "GOVINT", "EMAIL", "PERSON", "LOCINT", "TRANSPORT"), "a changed or forged paper": ("PDF", "DOCINT", "IMINT", "FORENSIC", "LEGALINT", "CORPINT", "AIINT"), "something hidden": ("LLMINT", "WEBINT", "MALINT", "LANGINT"), "numbers that cannot be true": ("ECONINT", "TRADEINT", "RESEARCH", "MARKETINT", "ENVINT"), "voices that are not real": ("MEME", "REPUTATION")}
    got = {k: [f for f in c.results if f.engine in es and f.level == 2 and f.grade in OK] for k, es in G.items()}
    got = {k: v for k, v in got.items() if v}
    for k, v in got.items():
        o.fact(f"{k[0].upper() + k[1:]}: {v[0].text} ({listing([f.id for f in v], 4)})", v[0].source, v[0].quote, level=2, kind="inferred", ids=[f.id for f in v], value=v[0].data.get("value"), all=[f.data for f in v[:1]])
    if len(got) >= 3:
        o.fact(f"{len(got)} different kinds of deception come together. That is planned, not a mistake.", "made", level=2, kind="inferred", n=len(got))


@engine(134, "ATTRIBUTION", "Attribution Intelligence", 10, "Says how far the traces lead towards an origin, and where that ends. It names no culprit.", "Add material with technical traces.", "Which trace leads closest to a real person, and who can follow it?", last=True)
def attribution(c, o):
    rungs = [("upi", "The bank behind the UPI ID knows the account holder", 3), ("account", "The bank knows the account holder and the opening papers", 3), ("crypto", "The exchange that first receives the coins may know its customer", 2), ("phone", "The operator knows in whose name the SIM runs, which is often a stranger's", 2), ("ip", "The provider can name the line for an exact time", 2), ("email", "The mail provider holds sign-in addresses", 1), ("domain", "The registrar holds payment data of the buyer", 1), ("url", "The registrar and host hold data of the buyer", 1), ("handle", "The platform holds phone and sign-in data", 1)]
    got = [(w, k, e, n) for k, w, n in rungs for e in c.get(k)[:1] if not (k in ("domain", "url") and official(e.more.get("host", e.value)))]
    if not got:
        return
    for w, k, e, n in sorted(got, key=lambda x: -x[3])[:5]:
        o.see(e, f"{w}: {e.shown}. {'The strongest' if n == 3 else 'A middling' if n == 2 else 'A weak'} trace. Only police or a court can ask for it.", 1, "inferred")
    o.fact("How far it goes: the traces lead to accounts and lines, not to the person behind them. Mules and stolen names are common, so nobody may be named as the culprit on this basis.", "made", level=1, kind="inferred")


REL = {("upi", "phone"): "used with", ("ifsc", "account"): "belongs to branch", ("account", "ifsc"): "belongs to branch", ("domain", "ip"): "stands beside"}


def triples(c):
    """(thing, relation, thing, source, words) for the whole case."""
    out = []
    for (a, b), v in pairs(c).items():
        out.append((a, REL.get((a[0], b[0]), "named with"), b, v[0][0], v[0][1]))
    for p in c.payments:
        m = re.search(r"([\w.-]+@[a-z][a-z0-9]+)", p.text, re.I)
        if m:
            out.append((("payment", f"{money(p.out or p.into)} on {day(p.at)}"), "went to" if p.out else "came from", ("upi", m[1].lower()), p.source, p.text))
    for f in c.results:
        v = f.data.get("value")
        if v and f.level == 2 and f.grade in OK:
            k = next((e.kind for e in c.entities if e.value == v), None)
            if k:
                out.append(((k, v), "is marked by", ("finding", f"{f.id} {f.engine}"), f.source, f.text))
    return out


@engine(135, "KNOWLEDGE", "Knowledge Intelligence", 10, "Writes all facts as simple triples (thing, relation, thing), so that questions can be answered from them.", "Add material with connected details.", "Which facts are certain enough to keep as knowledge?", last=True)
def knowledge(c, o):
    t = triples(c)
    if not t:
        return
    c.exports["knowledge.json"] = json.dumps([{"from": {"kind": a[0], "value": a[1]}, "relation": r, "to": {"kind": b[0], "value": b[1]}, "source": s, "words": cut(w, 160)} for a, r, b, s, w in t], ensure_ascii=False, indent=1)
    n = Counter(x for a, _, b, _, _ in t for x in (a, b) if x[0] not in ("finding", "payment"))
    o.fact(f"{len(t)} connections are written down in knowledge.json." + (f" Most of them are about {n.most_common(1)[0][0][1]}." if n else ""), "made", kind="computed", check=lambda: len(json.loads(c.exports["knowledge.json"])) == len(t), n=len(t), value=n.most_common(1)[0][0][1] if n else None)


@engine(136, "KAG", "Knowledge-Augmented Intelligence", 10, "Answers a question by following connections in the case from one thing to the next, and gives the words for every step.", "Ask a question, or add material with payments and accounts.", "How is the first contact connected with the account that got the money?", last=True)
def kag(c, o):
    t = triples(c)
    if len(t) < 2:
        return
    g = defaultdict(list)
    for a, r, b, s, w in t:
        g[a].append((r, b, s, w))
        g[b].append(({"went to": "got", "came from": "paid"}.get(r, r), a, s, w))
    own = {e.value for e in c.entities if e.role == "own"}
    want = [n for n in g if n[1].lower() in (c.question or "").lower()]
    start = want[:1] or sorted((n for n in g if n[0] in ("phone", "domain", "handle", "email") and not official(n[1]) and n[1] not in own), key=lambda n: ("phone", "domain", "handle", "email").index(n[0]))[:1]
    goal = set(want[1:2]) or {n for n in g if n[0] == "payment"} or {n for n in g if n[0] in ("account", "crypto")}
    if not start or not goal:
        return
    prev, q_ = {start[0]: None}, [start[0]]
    end = None
    while q_ and not end:
        x = q_.pop(0)
        for r, y, s, w in g[x]:
            if y not in prev and y[0] != "finding":
                prev[y] = (x, r, s, w)
                q_.append(y)
                if y in goal:
                    end = y
                    break
    if end:
        path, x = [], end
        while prev[x]:
            p, r, s, w = prev[x]
            path.append((p, r, x, s, w))
            x = p
        path.reverse()
        o.fact("The way through the case: " + "; ".join(f"{a[1]} {r} {b[1]} ({s})" for a, r, b, s, _ in path) + ".", path[0][3], "", level=2 if end[0] == "payment" else 1, kind="inferred", check=lambda: all(any(z[1] == b for z in g[a]) for a, _, b, _, _ in path), steps=[[a[1], b[1]] for a, _, b, _, _ in path], n=len(path))


@engine(137, "RAG", "Retrieval-Grounded Intelligence", 10, "Finds the passages that answer a question and quotes them with their source. If nothing fits, it says so.", "Ask a question about the case.", "Which passages answer the question of the case?", last=True)
def rag(c, o):
    qn = c.question or c.title
    if len(words(qn)) < 1 or not c.sources:
        o.need("Type a question about the case, for example: Which account got the money?")
        return
    got = Index(c).find(qn, 4)
    ask = set(words(qn))
    good = [g for g in got if len(g[3]) >= max(1, len(ask) * .3) and g[0] >= .6 * got[0][0]]
    for s, sid, t, w in good:
        ss = max((x for _, x in sentences(t)), key=lambda x: len(set(words(x)) & ask), default=t)
        o.fact(f"On \"{cut(qn, 60)}\": {cut(ss, 240)}", sid, ss, level=1, kind="matched", score=s, fits=w)
    if not good:
        o.clear(f"Nothing in the material answers \"{cut(qn, 80)}\".")


@engine(138, "MULTIMODAL", "Multimodal Intelligence", 10, "Lays text, pictures, sound, video, tables and places side by side and checks that they tell one story.", "Add at least two different kinds of files.", "Do the pictures, sounds and texts fit together?", last=True)
def multimodal(c, o):
    k = Counter("text" if f.text and f.kind in ("text", "pdf", "docx", "email", "html") and not f.tables else "table" if f.tables else "picture" if f.kind == "image" else "sound" if f.kind in ("wav", "audio") else "video" if f.kind == "video" else f.kind for f in c.files)
    if c.text.strip():
        k["story"] += 1
    if len(k) < 2:
        return
    o.fact(f"The case speaks through {count(len(k), 'kind')} of material: {listing([f'{a} ({n})' for a, n in k.most_common()], 7)}.", "made", kind="computed", n=[len(k), *k.values()])
    said = [d for d, has, s, sid, _ in c.events if sid == "S0"]
    for f in c.images:
        m = re.match(r"(\d{4}):(\d\d):(\d\d)", f.meta.get("exif", {}).get("DateTimeOriginal", ""))
        if m and said:
            from datetime import datetime
            d = datetime(*map(int, m.groups()))
            g = min(abs(d - x).days for x in said)
            o.fact(f"{f.name} was taken {'on a day of the story' if g == 0 else count(g, 'day') + ' away from the nearest day of the story'}.", f.id, f.meta["exif"]["DateTimeOriginal"], level=0 if g <= 1 else 2 if g > 30 else 1, kind="computed", n=g)
    text = {w for sid, (_, t) in c.sources.items() for w in [t]}
    pic = [f for f in c.images if not f.text]
    if pic:
        o.need(f"Read what stands in {listing([f.name for f in pic], 3)} and add it as text. The engines read the data of a picture, not the words in it.")
    both = [(k_, v) for (k_, v), s in c.by_value.items() if len(s) >= 2 and len({(next((f.kind for f in c.files if f.id == x), "story")) for x in s}) >= 2]
    if both:
        e = next(e for e in c.entities if (e.kind, e.value) == both[0])
        o.see(e, f"The {NAMES[e.kind]} {e.shown} connects different kinds of material. That is strong, because each is hard to forge in the same way.", 1, "computed", None, n=len(both))


@engine(139, "FUSION", "Fusion Intelligence", 10, "Brings the findings of all engines together: which detail is marked by most fields, and what the whole picture is.", "Run it together with other engines.", "What is the one picture that all findings make together?", last=True)
def fusion(c, o):
    by = defaultdict(list)
    g = {e.code: e.group for e in __import__(__package__.rsplit(".", 1)[0] + ".core.registry", fromlist=["ENGINES"]).ENGINES.values()}
    for f in c.results:
        v = f.data.get("value")
        if v and f.level and f.grade in OK and f.engine not in ("SOURCE", "OSINT", "IOC"):
            by[str(v)].append(f)
    rows = sorted(((len({g[f.engine] for f in fs}), sum(f.level for f in fs), v, fs) for v, fs in by.items()), key=lambda r: (-r[0], -r[1]))
    for n, s, v, fs in rows[:4]:
        if len({f.engine for f in fs}) >= 2 and s >= 3:
            es = sorted({f.engine for f in fs})
            f = max(fs, key=lambda f: f.level)
            o.fact(f"{v} is marked by {len(es)} engines from {count(n, 'field')}: {listing(es, 6)}. Main reason: {cut(f.text, 150)}", f.source, f.quote, level=2 if n >= 2 else 1, kind="computed", value=v, n=[len(es), n], check=lambda fs=fs, es=es: len({x.engine for x in fs}) == len(es), main=f.text)
    G = Counter(g[f.engine] for f in c.results if f.level == 2 and f.grade in OK)
    if len(G) >= 2:
        o.fact(f"Important findings come from {len(G)} fields: {listing([f'{k} ({n})' for k, n in G.most_common()], 6)}.", "made", level=1, kind="computed", check=lambda: sum(G.values()) <= len(c.results), n=[len(G), *G.values()])


@engine(140, "DECISION", "Decision Intelligence", 10, "Turns the findings into choices with their reasons and their price. A person decides.", "Run it together with other engines.", "What has to be decided today, and by whom?", last=True)
def decision(c, o):
    F = lambda *e: [f for f in c.results if f.engine in e and f.level == 2 and f.grade in OK]
    D = []
    if F("CTINT"):
        D.append(("Call 112 now", F("CTINT"), "It costs a few minutes. Waiting can cost lives."))
    pay = c.get("upi", "account", "crypto", "utr")
    if pay and (F("SCAMINT", "FININT", "FRAUDINT", "PAYMENT", "ASSET") or F("TACTINT")):
        D.append(("Ask for a hold of the money: 1930 and the bank", F("ASSET", "FRAUDINT", "PAYMENT", "TACTINT", "SCAMINT"), "It is quick and free. With every hour less money is left."))
    if F("MALINT", "TECHINT", "PHONEINT", "CREDINT", "HOST"):
        D.append(("Cut the device off from the internet, then change passwords from another device", F("MALINT", "TECHINT", "PHONEINT", "CREDINT", "HOST"), "The device cannot be used for a while. Do not wipe it, because it is evidence."))
    if F("DOMAININT", "BRAND", "WEBINT", "GOVINT"):
        D.append(("Report the site or account to the firm whose name it uses, and to the host", F("DOMAININT", "BRAND", "WEBINT", "GOVINT"), "Save the page first. After it is closed, nothing can be seen."))
    if F("PDF", "DOCINT", "IMINT", "FORENSIC", "FININT") and c.files:
        w = [f for f in F("PDF", "DOCINT", "IMINT", "FORENSIC", "FININT") if re.search(r"changed|add up|hides|lacks|saved by|opened in an editor", f.text)]
        if w:
            D.append(("Do not use a doubtful file before its original is here", w, "It takes days. A forged paper can ruin the whole case."))
    if not D:
        return
    for i, (a, fs, p) in enumerate(D):
        o.fact(f"Choice {i + 1}: {a}. Because of {listing([f.id for f in fs], 4)}. {p}", fs[0].source if fs else "made", fs[0].quote if fs else "", level=2, kind="inferred", n=[i + 1, 112, 1930], ids=[f.id for f in fs])
    nf = [f for f in c.results if f.grade == "possible" and f.level == 2]
    if nf:
        o.need(f"Before you rely on {listing([f.id for f in nf], 4)}: a second source, because these are only leads.")
