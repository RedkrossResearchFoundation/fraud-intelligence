"""70 to 76: media and language."""
import csv
import io
import statistics
from collections import Counter, defaultdict

from ..core.extract import host_of
from ..core.net import live, q
from ..core.text import first_date, sentences, words
from .b_cyber import base, official
from .common import *

CLICK = r"(?:you won'?t believe|shocking|breaking[ !:]|must (?:watch|read|share)|share (?:this )?(?:before|with|maximum|as much)|forward(?:ed)? (?:this|as received|many times)|before it(?:'s| is) deleted|media won'?t (?:tell|show)|viral kar|sabko bhej|jaldi share|100% true|doctors hate)"


def texts(c):
    """Longer texts of the case that are no tables: (source, text)."""
    return [(s, t) for s, (_, t) in c.sources.items() if len(t) > 80 and not next((f.tables for f in c.files if f.id == s), None)]


@engine(70, "MEDIAINT", "Media Intelligence", 5, "Looks at how a text or article is made: source named or not, headline against content, wording that pushes people to share.", "Add an article, post or forwarded message.", "What does this text want its reader to do or feel?")
def mediaint(c, o):
    h = hits(c, CLICK, limit=6)
    if h:
        o.fact(f"{listing([chr(34) + cut(m.group(), 50) + chr(34) for m, _, _ in h])}: such words push the reader to act or share before thinking.", h[0][1], h[0][0].group(), level=1, kind="matched")
    for sid, t in texts(c):
        if not re.search(r"\b(?:news|report|according|sources?|breaking|published|reporter|agency|article)\b", t, re.I):
            continue
        by = re.search(r"\b(?:by|reporter|written by)\s+([A-Z][a-z]+ [A-Z][a-z]+)", t)
        d = first_date(t[:1500])[0]
        miss = [w for w, ok in {"an author": by, "a date": d, "a link to its source": re.search(r"https?://", t)}.items() if not ok]
        if miss:
            o.fact(f"{cap(c.label(sid))} is written like news but names {listing(['no ' + m.split(' ', 1)[1] for m in miss])}.", sid, t[:60].split("\n")[0], level=1, kind="matched")
        caps = sum(x.isupper() for x in t) / max(1, sum(x.isalpha() for x in t))
        ex = t.count("!")
        if caps > .3 or ex > len(t) / 200 and ex >= 3:
            o.fact(f"{cap(c.label(sid))} shouts: " + listing([w for w, ok in ((f"{caps * 100:.0f}% capital letters", caps > .3), (count(ex, "exclamation mark"), ex >= 3)) if ok]) + ".", sid, kind="computed", level=1, n=[round(caps * 100), ex])


@engine(71, "NEWSINT", "News Intelligence", 5, "Groups headlines that tell the same story, finds who had it first, and searches public news for the case's words.", "Add a list of headlines as CSV with date and source, or switch live lookups on.", "Which news event does this refer to?", live=True)
def newsint(c, o):
    for t in c.tables:
        h, d, s = t.col(r"title|headline"), t.col(r"date|time|published"), t.col(r"source|site|publisher|outlet|url")
        if h is None:
            continue
        rows = [(set(words(x)), x, first_date(t.cells(d)[i])[0] if d is not None else None, t.cells(s)[i] if s is not None else "") for i, x in enumerate(t.cells(h)) if x]
        used, k = set(), 0
        for i, a in enumerate(rows):
            if i in used:
                continue
            g = [i] + [j for j in range(i + 1, len(rows)) if j not in used and a[0] and len(a[0] & rows[j][0]) / len(a[0] | rows[j][0]) >= .45]
            used.update(g)
            if len(g) >= 2:
                k += 1
                dated = [rows[j] for j in g if rows[j][2]]
                f = min(dated, key=lambda r: r[2]) if dated else None
                o.fact(f"{len(g)} headlines tell the same story: \"{cut(a[1], 90)}\"." + (f" The first is from {f[3] or 'an unnamed source'} on {day(f[2])}. If the others copied it, they are one source, not {len(g)}." if f else ""), t.source, a[1], level=1, kind="computed", n=len(g), at=day(f[2]) if f else "", src=f and f[3])
    key = [w for w, _ in Counter(w for w in words(c.title + " " + c.question)).most_common(4) if len(w) > 3]
    if key:
        net = live(c, o, "Public news headlines about the title of this case")
        if net:
            r = (net.get(f"https://api.gdeltproject.org/api/v2/doc/doc?query={q(' '.join(key))}&mode=artlist&maxrecords=25&format=json&timespan=3months") or {}).get("articles", [])
            dom = Counter(x.get("domain") for x in r)
            if r:
                o.fact(f"{len(r)} public headlines of the last three months fit the words {listing(key)}, from {len(dom)} sites.", "made", kind="computed", check=lambda: sum(dom.values()) == len(r), n=[len(r), len(dom)])
                for x in r[:6]:
                    o.link(cut(x.get("title", ""), 90), x.get("url", ""))


@engine(72, "DISINFO", "Misinformation Intelligence", 5, "Picks out claims that name no source, use old pictures or impossible numbers, and says how each can be checked.", "Add a viral message or post.", "Which statement here is presented as fact without any proof?")
def disinfo(c, o):
    n = 0
    for sid, t in texts(c):
        for _, s in sentences(t[:60_000]):
            big = re.search(r"\b(?:\d+(?:\.\d+)?\s?(?:%|percent|crore|lakh|million|billion|people|deaths|cases))", s, re.I)
            src = re.search(r"\b(?:according to|said|report(?:ed)? by|study|survey|ministry|https?://|published)\b", s, re.I)
            vague = re.search(r"\b(?:experts say|scientists (?:say|have proved)|sources say|it is proven|everyone knows|nasa (?:has )?(?:said|confirmed)|unesco (?:has )?(?:declared|announced)|who (?:has )?(?:declared|confirmed))\b", s, re.I)
            if vague:
                o.fact("It points to an authority without saying who, when and where. Look on that organisation's own site.", sid, s, level=2, kind="matched")
                n += 1
            elif big and not src and not re.search(r"\b(?:i|my|me|mera|maine|rs|₹|inr|paid|sent)\b", s, re.I):
                o.fact("A figure without a source. Ask for the original count and the date.", sid, s, level=1, kind="matched")
                n += 1
            if n >= 8:
                return
    for m, sid, qu in hits(c, r"\b(?:old (?:photo|video|picture)|same (?:photo|video) (?:from|was)|photoshopped|morphed|deepfake|ai[- ]generated)\b", limit=3):
        o.fact("A doubt about a picture is raised here. Search the picture backwards for its first appearance, and look at the picture checks in this report.", sid, m.group(), level=1, kind="matched")
    if o.facts:
        o.link("PIB Fact Check", "https://www.pib.gov.in/factcheck.aspx")


def posts(c):
    """Posts from tables: (time, account, text, source)."""
    out = []
    for t in c.tables:
        x, a, d = t.col(r"^(?:text|post|tweet|message|content|caption|review)"), t.col(r"user|account|author|handle|name|from"), t.col(r"date|time|created")
        if x is None or a is None:
            continue
        for i, v in enumerate(t.cells(x)):
            if len(v) > 8:
                out.append((first_date(t.cells(d)[i])[0] if d is not None else None, t.cells(a)[i], v, t.source))
    return out


def near_same(a, b):
    x, y = (set(zip(w, w[1:], w[2:])) if len(w) > 4 else {tuple(w)} for w in (words(a), words(b)))
    return len(x & y) / max(1, len(x | y))


@engine(73, "NARRATIVE", "Narrative Intelligence", 5, "Follows one message through many posts: where it began, how fast it spread, how its words changed.", "Add posts as CSV with time, account and text.", "Which story is being told again and again, and what is its core?")
def narrative(c, o):
    ps = [p for p in posts(c)][:1500]
    left, k = list(range(len(ps))), 0
    while left and k < 4:
        i = left.pop(0)
        g = [i] + [j for j in left if near_same(ps[i][2], ps[j][2]) >= .4]
        left = [j for j in left if j not in g]
        if len(g) >= 3:
            k += 1
            d = sorted((ps[j] for j in g if ps[j][0]), key=lambda p: p[0])
            sp = f" It began with {d[0][1]} on {day(d[0][0], True)}, and half of the posts came within {(d[len(d) // 2][0] - d[0][0]).total_seconds() / 3600:.1f} hours." if len(d) >= 3 else ""
            o.fact(f"{len(g)} posts by {len({ps[j][1] for j in g})} accounts carry the same message: \"{cut(ps[i][2], 90)}\".{sp}", ps[i][3], ps[i][2], level=1, kind="computed", n=[len(g), len({ps[j][1] for j in g}), f"{(d[len(d) // 2][0] - d[0][0]).total_seconds() / 3600:.1f}" if len(d) >= 3 else ""], at=day(d[0][0], True) if d else "", who=d[0][1] if d else "")


@engine(74, "MEME", "Influence Pattern Intelligence", 5, "Finds groups of accounts that post the same text at nearly the same time.", "Add posts as CSV with time, account and text.", "Does it look as if many voices are really one?")
def meme(c, o):
    ps = [p for p in posts(c) if p[0]]
    by = defaultdict(list)
    for p in ps:
        by[" ".join(words(p[2]))].append(p)
    for k, g in by.items():
        g.sort(key=lambda p: p[0])
        ac = {p[1] for p in g}
        if len(ac) >= 3:
            best = max((sum(1 for y in g if 0 <= (y[0] - x[0]).total_seconds() <= 300) for x in g))
            if best >= 3:
                o.fact(f"{len(ac)} accounts posted exactly the same text, {best} of them within five minutes: \"{cut(g[0][2], 90)}\". People rarely do that by chance. Friends sharing one template can.", g[0][3], g[0][2], level=2, kind="computed", n=[len(ac), best])
    acc = Counter(p[1] for p in ps)
    if len(ps) >= 20:
        a, n = acc.most_common(1)[0]
        t = sorted(p[0] for p in ps if p[1] == a)
        gap = [(y - x).total_seconds() for x, y in zip(t, t[1:])]
        if n >= 8 and statistics.mean(gap) > 20 and statistics.pstdev(gap) / statistics.mean(gap) < .15:
            o.fact(f"{a} posts every {statistics.mean(gap) / 60:.0f} minutes like a clock. That is a program.", ps[0][3], a, level=2, kind="computed", n=round(statistics.mean(gap) / 60), value=a)


HING = set("hai hain kya nahi nahin aap mera meri mere tum karo karna kiya gaya paisa paise bhej bhejo jaldi abhi bahut kaise kyun mujhe hum tha thi raha rahi wala bhai didi sir ji haan accha theek khata".split())
SCRIPTS = {"Devanagari": r"[\u0900-\u097f]", "Bengali": r"[\u0980-\u09ff]", "Gurmukhi": r"[\u0a00-\u0a7f]", "Gujarati": r"[\u0a80-\u0aff]", "Tamil": r"[\u0b80-\u0bff]", "Telugu": r"[\u0c00-\u0c7f]", "Kannada": r"[\u0c80-\u0cff]", "Malayalam": r"[\u0d00-\u0d7f]", "Arabic or Urdu": r"[\u0600-\u06ff]", "Chinese": r"[\u4e00-\u9fff]", "Cyrillic": r"[\u0400-\u04ff]", "Latin": r"[A-Za-z]"}


@engine(75, "LANGINT", "Language Intelligence", 5, "Recognises scripts and languages, mixed Hindi and English, hidden letters and signs of machine translation.", "Add any text of the other side.", "Which language and which special phrases does the other side use?")
def langint(c, o):
    for sid, t in texts(c)[:8]:
        n = {k: len(re.findall(p, t)) for k, p in SCRIPTS.items()}
        tot = sum(n.values()) or 1
        top = [(k, v) for k, v in sorted(n.items(), key=lambda x: -x[1]) if v / tot > .02]
        w = re.findall(r"[a-z]+", t.lower())
        h = sum(x in HING for x in w) / max(1, len(w))
        lang = "Hinglish (Hindi in Latin letters)" if h > .06 else None
        if lang or len(top) > 1 or top and top[0][0] != "Latin":
            o.fact(f"{c.label(sid)[0].upper() + c.label(sid)[1:]} is written in {listing([f'{k} letters ({v * 100 / tot:.0f}%)' for k, v in top])}{', mostly ' + lang if lang else ''}.", sid, kind="computed", check=lambda n=n, tot=tot: sum(n.values()) == tot, n=[round(v * 100 / tot) for _, v in top])
        mix = re.findall(r"\b(?=\w*[A-Za-z])(?=\w*[\u0400-\u04ff\u0370-\u03ff])\w+\b", t)
        if mix:
            o.fact(f"The word \"{mix[0]}\" mixes letters of two scripts. That is done to pass filters.", sid, mix[0], level=2, kind="matched")
        z = len(re.findall(r"[\u200b-\u200d\u2060\ufeff]", t))
        if z > 2 and not re.search(r"[\u0900-\u0dff]", t):
            o.fact(f"{z} invisible characters are hidden in the text.", sid, level=1, kind="computed", n=z)
    for m, sid, qu in hits(c, r"\b(?:kindly (?:do the needful|revert|pay)|dear (?:customer|beneficiary|sir ?/ ?madam)|your good ?self|do not hesitate to transfer|we are hereby|you are hereby (?:directed|informed)|undersigned)\b", limit=5):
        o.fact(f"\"{m.group()}\" is a stock phrase. Search other cases for the same wording.", sid, m.group(), kind="matched")


FUNC = "the of and to in a is that it for on with as was at by be this are or from have not you we i he she they but will your my if so an can has been would there their what all when which our no".split()


def style(t):
    w = re.findall(r"[a-z']+", t.lower())
    n = max(1, len(w))
    s = [len(re.findall(r"[a-z']+", x.lower())) for _, x in sentences(t)] or [0]
    return [w.count(f) / n * 100 for f in FUNC] + [statistics.mean(s) / 5, statistics.mean(map(len, w)) if w else 0, t.count(",") / n * 100, t.count("!") / n * 100, len(set(w)) / n * 5]


@engine(76, "LINGINT", "Linguistic Intelligence", 5, "Compares how texts are written: common small words, sentence length, repeated mistakes. It hints at the same writer, never proves it.", "Add two or more longer texts of the other side.", "Do two texts share rare words, mistakes or habits?")
def lingint(c, o):
    by = {f"{f.name}: {w}": (" ".join(m.text for m in f.meta["chat"] if m.who == w), f.id) for f in c.files if f.meta.get("chat") for w in {m.who for m in f.meta["chat"] if m.who}}
    by.update({c.label(s): (t, s) for s, t in texts(c) if not next((f.meta.get("chat") for f in c.files if f.id == s), None)})
    by = {k: v for k, v in by.items() if len(re.findall(r"[A-Za-z']+", v[0])) >= 80}
    names = list(by)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            x, y = by[a][0], by[b][0]
            wx, wy = Counter(re.findall(r"[a-z']+", x.lower())), Counter(re.findall(r"[a-z']+", y.lower()))
            common = [w for w in wx if w in wy and len(w) > 3 and w not in FUNC]
            miss = [w for w in common if w in TYPO]
            tri = lambda t: {tuple(z) for w in [re.findall(r"[a-z']+", t.lower())] for z in zip(w, w[1:], w[2:], w[3:])}
            sh = tri(x) & tri(y)
            d = statistics.mean(abs(p - r) for p, r in zip(style(x), style(y)))
            if miss or len(sh) >= 3:
                o.fact(f"{a} and {b} share {'the same spelling mistakes (' + listing(miss, 3) + ')' if miss else ''}{' and ' if miss and len(sh) >= 3 else ''}{str(len(sh)) + ' runs of four words, such as ' + chr(34) + ' '.join(sorted(sh)[0]) + chr(34) if len(sh) >= 3 else ''}. One writer or one template is possible.", by[a][1], level=1, kind="inferred", n=len(sh), miss=miss, pair=[a, b], four=[" ".join(z) for z in sorted(sh)[:5]])
            elif d > 1.1:
                o.fact(f"{a} and {b} are written in different ways (distance {d:.2f}). They may come from different people.", by[a][1], kind="inferred", n=f"{d:.2f}", pair=[a, b])
    if by and not o.facts:
        o.clear(f"{count(len(by), 'text')} long enough to compare. Nothing special was found.")


TYPO = set("recieve recieved acount verfication verifcation imediately immediatly adress transfered occured seperate definately goverment sucessful succesful benificiary beneficary amout paymant payement cutomer custmer offical officier transection tranfer balence suspand blockd adhar aadhar recipt reciept kindley plese pleas urgnt maintainance".split())
