"""The investigation board: details as points, what connects them as lines, and the ways to get from one detail to the next.
A way is either an employee (code on this computer, plus public sources if they are switched on) or an attached tool.
Every line keeps who found it and when. Nothing is added that no step produced."""
import base64
import csv
import io
import ipaddress
import json
import re
import urllib.parse
import uuid
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from . import files as rd
from . import gate, verify, workforce
from .case import Case
from .extract import NAMES, find
from .net import Net
from .registry import ENGINES, load, run_one
from .text import count, cut, listing
from .tools import ToolError, catalogue, find_tool
from .tools import run as ask_tool

# Kinds that can stand on a board. The first group can be asked about, the second only holds what was found.
ASK = ["phone", "upi", "account", "ifsc", "utr", "email", "url", "domain", "ip", "hash", "crypto", "txid", "handle", "cve", "asn", "gstin", "cin", "package", "repo", "onion"]
PERSONAL = {"phone", "email", "upi", "account", "handle", "utr", "ifsc"}     # these go to an outside service only when a person asks for it by hand
HOLD = {"org": "organisation or network owner", "malware": "malware family", "report": "threat report", "alias": "name that someone claimed", "note": "note"}
KINDS = {**{k: NAMES[k] for k in ASK}, **HOLD}
# A value alone is not always read as its kind, so it is put into the words that people use for it.
PHRASE = {"account": "a/c {}", "utr": "UTR {}", "ifsc": "IFSC {}", "handle": "@{}", "upi": "paid to UPI {}", "repo": "github.com/{}"}
# Employees who compare several details with each other or need a whole case. Alone with one detail they have nothing to say.
NEEDS_MORE = {"RELATIONSHIP", "GRAPH", "COUNTERINT", "IDENTITY", "ACTOR", "LOCINT", "INFRAINT", "GEOINT", "MAPINT", "CTI", "IOC", "ORGINT", "USERNAME", "OSINT", "TTP", "KNOWLEDGE", "TIMELINE", "EVENT"}
HOW = {("domain", "ip"): "points to", ("url", "domain"): "is on", ("url", "ip"): "is on", ("email", "domain"): "uses the domain", ("ip", "domain"): "has the name", ("url", "url"): "leads to", ("domain", "domain"): "is connected with", ("ifsc", "org"): "is a branch of"}


def recognise(text, kind=""):
    """The details in a typed or pasted text, as (kind, value, as written). With a kind given, the text is read as that kind."""
    text = str(text or "").strip()[:20_000]
    if kind in HOLD:
        return [(kind, cut(" ".join(text.split()), 200), cut(text, 200))] if text else []
    if kind in ASK:
        got = [e for e in find(PHRASE.get(kind, "{}").format(text.lstrip("@") if kind == "handle" else text)) if e.kind == kind]
        return [(kind, got[0].value, got[0].shown)] if got else []
    seen, out = set(), []
    for e in find(text):
        if e.kind in ASK and (e.kind, e.value) not in seen:
            seen.add((e.kind, e.value))
            out.append((e.kind, e.value, e.shown))
    # a link also names its site, which is found by taking the link apart, so it is not added twice
    hosts = {e.more.get("host") for e in find(text) if e.kind == "url"}
    return [x for x in out if not (x[0] == "domain" and x[1] in hosts)][:200]


def employees_for(kind):
    """The employees who work on this kind of detail by themselves. The judges of findings are not among them."""
    load()
    people = workforce.staff()[0]
    return [ENGINES[p.no] for p in sorted(people.values(), key=lambda p: p.no) if kind in p.works_on and not ENGINES[p.no].last and p.code not in NEEDS_MORE]


def parts(kind, value):
    """What a detail says about itself, without asking anyone."""
    from ..engines.b_cyber import CHEAP, FREE, base, official
    nodes, props, facts = [], {}, []
    say = lambda t, lv=0: facts.append({"text": t, "level": lv, "type": "fact", "grade": "confirmed"})
    if kind == "url":
        u = urllib.parse.urlsplit(value)
        h = (u.hostname or "").removeprefix("www.")
        try:
            nodes.append(("ip", str(ipaddress.ip_address(h)), "is on"))
            say(f"The link uses a bare address, {h}, instead of a name. Real firms almost never do that.", 1)
        except ValueError:
            if h:
                nodes.append(("domain", h, "is on"))
        if u.scheme == "http":
            say("The link is not encrypted (http). Whatever is typed there can be read on the way.", 1)
        if "@" in u.netloc:
            say(f"The link has an @ in front of its real site. What stands before the @ is only for show: it goes to {h}.", 2)
        inner = re.findall(r"https?%3A%2F%2F[^&]+|(?<==)https?://[^&]+", u.query)
        for x in inner[:3]:
            nodes.append(("url", urllib.parse.unquote(x), "passes on to"))
        props.update({k: v for k, v in (("site", h), ("path", cut(u.path, 80) if u.path not in ("", "/") else "")) if v})
    elif kind == "email":
        d = value.split("@")[1]
        if d in FREE:
            props["mailbox"] = f"free mail at {d}"
            say(f"{value} is a free mailbox at {d}. Anyone can open one under any name.", 0)
        else:
            nodes.append(("domain", d, "uses the domain"))
    elif kind == "domain":
        b = base(value)
        if b != value:
            nodes.append(("domain", b, "is a name under"))
        end = value.rsplit(".", 1)[-1]
        if official(value):
            say(f"{value} is an official address known to this tool.", 0)
        elif end in CHEAP:
            say(f"The ending .{end} is cheap and often used for short-lived sites. That alone proves nothing.", 0)
        if value.startswith("xn--") or ".xn--" in value:
            try:
                say(f"{value} is written in other letters than it seems: it shows as {value.encode().decode('idna')}.", 2)
            except UnicodeError:
                pass
    elif kind == "upi":
        props["handle"] = "@" + value.split("@")[1]
    elif kind == "ifsc":
        props["bank code"] = value[:4]
        if value[4] != "0":
            say(f"{value} does not have the form of an IFSC: its fifth sign must be a zero.", 1)
    elif kind == "phone":
        try:
            import phonenumbers as p
            from phonenumbers import carrier, geocoder, number_type
            n = p.parse(value)
            kinds = {0: "a fixed line", 1: "a mobile line", 2: "a fixed or mobile line", 3: "a toll-free number", 4: "a premium-rate number", 6: "an internet phone number (VoIP)", 7: "a personal number", 9: "a number of a company exchange"}
            props.update({k: v for k, v in (("country", geocoder.description_for_number(n, "en")), ("first operator", carrier.name_for_number(n, "en")), ("line", kinds.get(number_type(n), "").removeprefix("a ").removeprefix("an "))) if v})
            if props.get("first operator"):
                say(f"{value} was first given out by {props['first operator']}. Numbers move between operators, so the present one can differ.", 0)
            if p.region_code_for_number(n) != "IN":
                say(f"{value} is a number from {props.get('country') or 'abroad'}. Offices and banks in India do not call from foreign numbers.", 1)
        except Exception:
            pass
    elif kind == "crypto":
        from . import checks
        c = checks.crypto(value)
        if c:
            props["chain"] = c[0]
            if c[1] is False:
                say(f"{value[:12]}… fails the check sum of {c[0]}. It may be mistyped.", 1)
    elif kind == "hash":
        props["kind of fingerprint"] = {32: "MD5", 40: "SHA-1", 64: "SHA-256"}.get(len(value), "")
    elif kind == "ip":
        ip = ipaddress.ip_address(value)
        props["address"] = "inside a home or office network" if ip.is_private else "of this computer itself" if ip.is_loopback else "public"
        if ip.version == 6 and (ip.ipv4_mapped or ip.sixtofour or ip.teredo):
            nodes.append(("ip", str(ip.ipv4_mapped or ip.sixtofour or ip.teredo[1]), "carries inside"))
    return {"facts": facts, "nodes": [{"kind": k, "value": v, "how": h} for k, v, h in nodes], "props": props}


def one_case(kind, value, live, net, past, now):
    c = Case(PHRASE.get(kind, "{}").format(value), [], live=live, now=now or datetime.now())
    c.past = list(past or ())
    if live:
        c.net = net or Net()
    return c if any(x.kind == kind and x.value == value for x in c.entities) else None


def by_team(kind, value, *, live=False, net=None, past=(), now=None):
    """The chief calls everyone who has something to say about this one detail, as in a case run."""
    from .ai import AI
    from .run import work
    c = one_case(kind, value, live, net, past, now)
    if c is None:
        return {"ok": False, "error": f"{value} could not be read as {NAMES.get(kind, kind)}."}
    r = work(c, None, AI({"ENGINES_AI": "off"}), mode="balanced", net=c.net)
    last = {e.code for e in ENGINES.values() if e.last}
    facts = [{"text": f["text"], "level": f["level"], "type": f["type"], "grade": f["grade"], "by": f["engine"]} for f in r["findings"] if f["grade"] != "doubtful" and f["engine"] not in last | NEEDS_MORE]
    nodes = [{"kind": k, "value": v, "how": HOW.get((kind, k), "leads to")} for h in r["handovers"] for k, v, _ in recognise(h["what"])[:1] if (k, v) != (kind, value)]
    return {"ok": True, "status": "ran" if facts else "clear", "error": "", "facts": facts, "nodes": nodes, "props": {}, "links": [x for e in r["engines"] for x in e["links"]][:10],
            "blocked": list(dict.fromkeys(b for e in r["engines"] for b in e["blocked"]))[:6], "asked": sorted({h for h, w in c.net.log if w != "from the store"}) if c.net else [], "called": r["counts"]["engines"]}


def by_employee(code, kind, value, *, live=False, net=None, past=(), now=None):
    """One employee looks at one detail, exactly as in a case run, and says what it finds."""
    from .run import hand_over
    e = next((x for x in load().values() if x.code == code), None)
    if not e or e.last:
        return {"ok": False, "error": "This employee does not work on single details."}
    c = one_case(kind, value, live, net, past, now)
    if c is None:
        return {"ok": False, "error": f"{value} could not be read as {NAMES.get(kind, kind)}."}
    for p in ("entities", "tables", "payments", "messages", "events", "hosts", "by_value"):
        getattr(c, p)
    c.results, c.runs = [], {}
    r = run_one(e, c)
    proof = verify.Proof(c)
    for n, f in enumerate(r["facts"], 1):
        f.id = f"F{n}"
        verify.by_code(proof, f)
        c.results.append(f)
    verify.by_sources(c, c.results)
    for f in c.results:
        verify.grade(f)
        gate.sort(c, f)
    new, _ = hand_over(c, c.results, [])
    good = [f for f in c.results if f.grade != "doubtful"]
    props = {}
    for f in good:
        props.update({k: str(v)[:120] for k, v in f.data.items() if k in ("owner", "country", "registered", "bank", "branch", "city", "operator", "chain") and v})
    return {"ok": True, "status": r["status"], "error": r["error"] or "", "refused": r["refused"] or "",
            "facts": [{"text": f.text, "level": f.level, "type": f.type, "grade": f.grade} for f in good],
            "nodes": [{"kind": x.kind, "value": x.value, "how": HOW.get((kind, x.kind), "leads to")} for x in new if x.kind in KINDS],
            "props": props, "links": [list(x) for x in r["links"]], "blocked": r["blocked"], "needs": r["needs"] if not good else [],
            "asked": sorted({h for h, w in c.net.log if w != "from the store"}) if c.net else []}


def by_tool(name, kind, value, *, vault, desk, person, own=False, sure=False, fetch=None, cache=None):
    """One attached tool is asked about one detail. Rights, the limit of the day and the log are handled here."""
    from .iam import allowed
    t = find_tool(vault, name)
    if not t or not t.run:
        return {"ok": False, "error": "This tool is not known."}
    ok, why, left = allowed(t, vault, desk, person)
    if not ok:
        return {"ok": False, "error": why, "why": "right", "left": left}
    if own and not sure:
        return {"ok": False, "why": "own", "error": f"This detail is marked as yours. Asking {t.name} sends it out of this computer. Ask again to send it anyway."}
    try:
        hits, asked = ask_tool(t, kind, value, vault, fetch=fetch, cache=cache)
    except ToolError as e:
        desk.note(person, "tool failed", tool=t.id, kind=kind, why=e.why)
        return {"ok": False, "error": str(e), "why": e.why, "left": left}
    fresh = sum(w != "from the store" for _, w in asked)
    if fresh:
        desk.count(t.id, 1)
    desk.note(person, "asked a tool", tool=t.id, kind=kind, value=value, hosts=sorted({h for h, _ in asked}), fresh=bool(fresh))
    props = {}
    for h in hits:
        props.update({k: v for k, v in h.props.items() if v})
    return {"ok": True, "status": "ran" if hits else "clear", "error": "", "left": left - bool(fresh),
            "facts": [{"text": h.text, "level": h.level, "type": "claim", "grade": "possible"} for h in hits] or [{"text": f"{t.name} knows nothing about this.", "level": 0, "type": "observation", "grade": "possible"}],
            "nodes": [{"kind": k, "value": v, "how": how} for h in hits for k, v, how in h.nodes if k in KINDS],
            "props": props, "links": [list(h.link) for h in hits if h.link], "asked": sorted({h for h, _ in asked})}


def ways(kind, vault, desk, person):
    """Everything that can be done with a detail of this kind: by code, by an employee, by a tool."""
    from .iam import allowed
    from .tools import attached
    out = [{"id": "PARTS", "type": "code", "name": "Take it apart", "about": "What the detail says about itself. Nothing is asked.", "free": True, "ready": True},
           {"id": "TEAM", "type": "code", "name": "Ask the whole team", "about": "The chief calls every employee who has something to say about this detail.", "free": True, "ready": True, "live": True}] if kind in ASK else []
    people = workforce.staff()[0]
    for e in employees_for(kind):
        out.append({"id": e.code, "type": "employee", "name": e.name, "about": e.about, "free": True, "ready": True, "live": e.live, "team": people[e.code].team})
    for t in catalogue(vault):
        if kind in t.kinds and t.run:
            a = attached(t, vault)
            ok, why, left = allowed(t, vault, desk, person)
            out.append({"id": t.id, "type": "tool", "name": t.name, "about": t.about, "free": t.free and not a["has_key"], "ready": a["ready"], "allowed": ok, "why": "" if ok else why, "left": left, "own_only": t.own_only, "group": t.group})
    return out


MACHINES = [
    {"id": "free", "name": "Follow every free trace", "about": "Runs every employee and every free tool on each new detail, two steps deep. Public sources are asked only if you switched them on.", "depth": 2, "most": 40, "which": "free"},
    {"id": "all", "name": "Follow every trace with all attached tools", "about": "The same, and the tools you attached are asked too. Each question counts against the limit of the day.", "depth": 2, "most": 30, "which": "all"},
    {"id": "site", "name": "Footprint of a site", "about": "From a link or domain to its address, the other names on that address, its age and its saved copies.", "depth": 3, "most": 40, "run": {"url": ["PARTS", "WEBINT", "wayback", "urlscan", "urlhaus", "safebrowsing", "virustotal"], "domain": ["PARTS", "DOMAININT", "DNS", "BRAND", "crtsh", "wayback", "mnemonic", "virustotal", "threatfox"], "ip": ["PARTS", "IP", "internetdb", "ripestat", "greynoise", "mnemonic", "abuseipdb", "shodan"]}},
    {"id": "money", "name": "Where the money went", "about": "From a UPI ID, account, IFSC or wallet to the bank, the branch and the next wallets.", "depth": 2, "most": 30, "run": {"upi": ["PARTS", "PAYMENT", "FININT", "ASSET"], "account": ["PAYMENT", "ASSET"], "ifsc": ["PARTS", "PAYMENT"], "utr": ["PAYMENT"], "crypto": ["PARTS", "CRYPTOINT", "mempool", "trongrid", "etherscan", "chainabuse"]}},
    {"id": "sender", "name": "Who is behind a message", "about": "From an email address or phone number to its domain, mail protection, operator and known leaks.", "depth": 2, "most": 25, "run": {"email": ["PARTS", "EMAIL", "GOVINT", "hunter", "hibp"], "phone": ["PARTS", "PHONEINT", "ipqs"], "domain": ["PARTS", "DNS", "DOMAININT", "crtsh"], "handle": ["USERNAME", "SOCMINT"]}},
    {"id": "file", "name": "What a file is", "about": "From a file fingerprint to its name, its family and where it was handed out.", "depth": 2, "most": 25, "run": {"hash": ["PARTS", "MALINT", "hashlookup", "malwarebazaar", "threatfox", "urlhaus", "virustotal", "hybrid"], "url": ["PARTS", "urlhaus"], "domain": ["PARTS", "threatfox"]}},
]


# ---- A board from a finished case ----
def nid(kind, value):
    return f"{kind}:{value}"


def from_report(r):
    """The details and connections of a case report, as the start of a board."""
    nodes, edges, by = {}, [], {}
    for f in r["findings"]:
        v = str(f["data"].get("value") or "")
        if v and f["grade"] != "doubtful":
            by.setdefault(v, []).append({"text": f["text"], "level": f["level"], "type": f["type"], "grade": f["grade"], "by": f["engine"], "at": r["made"]})
    names = {}
    for n in r["graph"]["nodes"]:
        if n["kind"] in KINDS:
            names[n["id"]] = nid(n["kind"], n["label"])
            nodes[names[n["id"]]] = {"id": names[n["id"]], "kind": n["kind"], "value": n["label"], "label": n["label"], "x": n["x"], "y": n["y"], "own": n["own"], "flag": "", "note": "", "props": {}, "facts": by.get(n["label"], [])[:12], "ran": []}
    for k in r["keys"]:
        i = nid(k["kind"], k["value"])
        if k["kind"] in KINDS and i not in nodes:
            nodes[i] = {"id": i, "kind": k["kind"], "value": k["value"], "label": k["value"], "own": False, "flag": "", "note": "", "props": {}, "facts": by.get(k["value"], [])[:12], "ran": []}
    for e in r["graph"]["edges"]:
        if e["from"] in names and e["to"] in names:
            edges.append({"from": names[e["from"]], "to": names[e["to"]], "how": e["relation"], "by": "case run", "at": e["first"] or r["made"], "state": e["state"]})
    return {"name": r["title"] or f"Case {r.get('ref') or ''}".strip(), "nodes": list(nodes.values()), "edges": edges, "log": [{"at": r["made"], "who": "case run", "what": f"Started from the report of {r['made'][:10]}."}]}


# ---- What the board shows, and what to do next ----
def advise(board, vault=None, desk=None, person=None):
    nodes, edges = {n["id"]: n for n in board.get("nodes", [])}, board.get("edges", [])
    deg, near = Counter(), defaultdict(set)
    for e in edges:
        if e["from"] in nodes and e["to"] in nodes:
            deg[e["from"]] += 1
            deg[e["to"]] += 1
            near[e["from"]].add(e["to"])
            near[e["to"]].add(e["from"])
    say = []
    hot = [n for n in nodes.values() if any(f.get("level") == 2 for f in n.get("facts", []))]
    if hot:
        say.append({"text": f"{count(len(hot), 'detail')} carry an important finding: {listing([n['label'] for n in hot], 5)}.", "nodes": [n["id"] for n in hot[:12]], "level": 2})
    for i, n in sorted(nodes.items(), key=lambda x: -deg[x[0]])[:3]:
        if deg[i] >= 3:
            say.append({"text": f"{n['label']} is connected with {deg[i]} other details. It holds this board together.", "nodes": [i], "level": 1})
    for i, n in nodes.items():                     # two sites on one address, two wallets paying one wallet: shared things
        if n["kind"] in ("ip", "crypto", "upi", "account", "phone", "email") and not n.get("own"):
            same = [nodes[x] for x in near[i] if nodes[x]["kind"] in ("domain", "url", "crypto", "upi", "account") and not nodes[x].get("own")]
            if len(same) >= 2 and len({s["kind"] for s in same}) == 1 and n["kind"] != same[0]["kind"]:
                say.append({"text": f"{listing([s['label'] for s in same], 4)} share the {KINDS[n['kind']]} {n['label']}. Things that share one are often run by the same people, but a rented server can host strangers too.", "nodes": [i, *[s["id"] for s in same[:6]]], "level": 1})
    seen, groups = set(), 0
    for i in nodes:
        if i not in seen:
            groups += 1
            todo = [i]
            while todo:
                x = todo.pop()
                if x not in seen:
                    seen.add(x)
                    todo += near[x] - seen
    if groups > 1 and len(nodes) > 2:
        say.append({"text": f"The board falls into {groups} parts that nothing connects yet.", "nodes": [], "level": 0})
    weak = sum(e.get("state") == "candidate" for e in edges)
    if edges:
        say.append({"text": f"{weak} of {count(len(edges), 'connection')} were seen only once or come from one tool. Treat them as leads.", "nodes": [], "level": 0})
    step = []
    if vault is not None:
        for i, n in sorted(nodes.items(), key=lambda x: (-max([f.get("level", 0) for f in x[1].get("facts", [])] or [0]), -deg[x[0]])):
            if n.get("own") or n["kind"] not in ASK:
                continue
            # the whole team stands for each single employee, so employees are not counted one by one
            open_ = [w for w in ways(n["kind"], vault, desk, person) if w["ready"] and w.get("allowed", True) and w["type"] != "employee" and not w.get("own_only") and w["id"] not in n.get("ran", [])]
            free = [w for w in open_ if w["type"] != "tool" or w["free"]]
            if free:
                step.append({"node": i, "run": [w["id"] for w in free][:8], "text": f"{n['label']}: {count(len(free), 'free step')} not tried yet, for example {listing([w['name'] for w in free], 3)}."})
            elif open_:
                step.append({"node": i, "run": [w["id"] for w in open_][:4], "text": f"{n['label']}: {listing([w['name'] for w in open_], 3)} can still be asked."})
            if len(step) >= 6:
                break
    if not nodes:
        say.append({"text": "The board is empty. Type or paste a number, link, address or wallet above, or open a case.", "nodes": [], "level": 0})
    return {"says": say[:10], "next": step}


# ---- Taking a board out ----
MALTEGO = {"domain": ("maltego.Domain", "Domain"), "ip": ("maltego.IPv4Address", "IPv4 Address"), "email": ("maltego.EmailAddress", "Email Address"), "phone": ("maltego.PhoneNumber", "Phone Number"), "url": ("maltego.URL", "URL"), "hash": ("maltego.Hash", "Hash"), "asn": ("maltego.AS", "AS"), "org": ("maltego.Company", "Company"), "handle": ("maltego.Alias", "Alias"), "alias": ("maltego.Alias", "Alias")}


def maltego(kind):
    return MALTEGO.get(kind, ("maltego.Phrase", "Phrase"))


def to_graphml(board):
    keys = [("kind", "node"), ("value", "node"), ("flag", "node"), ("own", "node"), ("note", "node"), ("how", "edge"), ("by", "edge"), ("at", "edge"), ("state", "edge")]
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">'] + [f'<key id="{k}" for="{w}" attr.name="{k}" attr.type="string"/>' for k, w in keys] + ['<graph edgedefault="directed">']
    ids = {n["id"]: f"n{i}" for i, n in enumerate(board["nodes"])}
    for n in board["nodes"]:
        out.append(f'<node id="{ids[n["id"]]}">' + "".join(f'<data key="{k}">{escape(str(n.get(k, "") if k != "own" else bool(n.get("own"))))}</data>' for k in ("kind", "value", "flag", "own", "note")) + "</node>")
    for i, e in enumerate(board["edges"]):
        if e["from"] in ids and e["to"] in ids:
            out.append(f'<edge id="e{i}" source="{ids[e["from"]]}" target="{ids[e["to"]]}">' + "".join(f'<data key="{k}">{escape(str(e.get(k, "")))}</data>' for k in ("how", "by", "at", "state")) + "</edge>")
    return "\n".join(out + ["</graph>", "</graphml>"])


def to_tables(board):
    """One table for each pair of kinds, so that a program which wants one kind in each column can read them (Maltego does)."""
    nodes, tables = {n["id"]: n for n in board["nodes"]}, defaultdict(list)
    for e in board["edges"]:
        a, b = nodes.get(e["from"]), nodes.get(e["to"])
        if a and b:
            tables[(maltego(a["kind"])[1], maltego(b["kind"])[1])].append((a["value"], b["value"], e.get("how", "")))
    linked = {x for e in board["edges"] for x in (e["from"], e["to"])}
    for n in board["nodes"]:
        if n["id"] not in linked:
            tables[(maltego(n["kind"])[1], "")].append((n["value"], "", ""))
    files = {}
    for (a, b), rows in sorted(tables.items()):
        s = io.StringIO()
        w = csv.writer(s, lineterminator="\r\n")
        w.writerow([a, b, "Link"] if b else [a])
        for r in sorted(set(rows)):
            w.writerow([safe(x) for x in (r if b else r[:1])])
        files[re.sub(r"[^A-Za-z0-9]+", "-", f"{a} to {b}" if b else f"{a} alone").strip("-").lower() + ".csv"] = s.getvalue()
    files["READ-ME.txt"] = ("Each file is one table with two kinds of detail and the words of the link between them.\r\n\r\nIn Maltego: Import, then Import Graph from Table. Choose one file, tick that the first row holds the headings,\r\nmap each of the first two columns to the entity type that its heading names, and connect column 1 to column 2.\r\nRepeat for the next file and choose to add to the same graph.\r\n\r\nThe same files open in Excel, LibreOffice and Gephi.\r\n")
    z = io.BytesIO()
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as f:
        for name, text in files.items():
            f.writestr(name, text)
    return z.getvalue(), sorted(files)


def safe(v):
    """A cell that a spreadsheet will not run as a formula."""
    v = str(v)
    return "'" + v if v[:1] in "=+-@\t\r" else v


SCO = {"domain": lambda v: {"type": "domain-name", "value": v}, "url": lambda v: {"type": "url", "value": v}, "email": lambda v: {"type": "email-addr", "value": v}, "ip": lambda v: {"type": "ipv6-addr" if ":" in v else "ipv4-addr", "value": v},
       "hash": lambda v: {"type": "file", "hashes": {{32: "MD5", 40: "SHA-1", 64: "SHA-256"}.get(len(v), "SHA-256"): v}}, "asn": lambda v: {"type": "autonomous-system", "number": int(re.sub(r"\D", "", v) or 0)}}
SPACE = uuid.UUID("00abedb4-aa42-466c-9c01-fed23315a9b7")


def to_stix(board, now=None):
    t = (now or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    ids, obs = {}, []
    for n in board["nodes"]:
        if n["kind"] in SCO:
            o = SCO[n["kind"]](n["value"])
            o = {"type": o["type"], "spec_version": "2.1", "id": f"{o['type']}--{uuid.uuid5(SPACE, json.dumps({k: v for k, v in o.items() if k != 'type'}, sort_keys=True))}", **{k: v for k, v in o.items() if k != "type"}}
        else:
            o = {"type": "note" if n["kind"] != "malware" else "malware", "spec_version": "2.1", "id": f"{'malware' if n['kind'] == 'malware' else 'note'}--{uuid.uuid5(uuid.NAMESPACE_URL, n['id'])}", "created": t, "modified": t}
            o.update({"name": n["value"], "is_family": True} if n["kind"] == "malware" else {"abstract": f"{KINDS.get(n['kind'], n['kind'])}: {n['value']}", "content": n.get("note") or n["value"], "object_refs": []})
        ids[n["id"]] = o["id"]
        obs.append(o)
    for o in obs:
        if o["type"] == "note" and not o["object_refs"]:
            o["object_refs"] = [o["id"]]
    for e in board["edges"]:
        if e["from"] in ids and e["to"] in ids:
            obs.append({"type": "relationship", "spec_version": "2.1", "id": f"relationship--{uuid.uuid5(uuid.NAMESPACE_URL, e['from'] + e.get('how', '') + e['to'])}", "created": t, "modified": t, "relationship_type": "related-to", "description": f"{e.get('how', '')} (found by {e.get('by', 'a person')}, {e.get('state', 'candidate')})", "source_ref": ids[e["from"]], "target_ref": ids[e["to"]]})
    return json.dumps({"type": "bundle", "id": f"bundle--{uuid.uuid4()}", "objects": obs}, indent=1)


# ---- Bringing in what other programs saved ----
def add_to(nodes, edges, a, b=None, how="stands beside", by="file"):
    for k, v in (a, b) if b else (a,):
        nodes.setdefault(nid(k, v), {"kind": k, "value": v})
    if b and a != b:
        edges.add((nid(*a), nid(*b), how, by))


def ents(text, most=12):
    out, seen = [], set()
    for e in find(str(text)[:4000]):
        if e.kind in ASK and (e.kind, e.value) not in seen:
            seen.add((e.kind, e.value))
            out.append((e.kind, e.value))
    return out[:most]


def read_file(name, data):
    """(details, connections, what was read) from a file that another program saved."""
    nodes, edges, low = {}, set(), name.lower()
    text = data[:12_000_000].decode("utf-8", "replace")
    if low.endswith(".mtgx"):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            inner = next((n for n in z.namelist() if n.lower().endswith(".graphml")), None)
            text = z.read(inner).decode("utf-8", "replace") if inner and z.getinfo(inner).file_size < 30_000_000 else ""
        low = "x.graphml"
    if low.endswith((".graphml", ".xml")) and "<" in text[:2000]:
        if re.search(r"<!DOCTYPE|<!ENTITY", text[:4000], re.I):
            raise ValueError("This XML file declares its own entities, which is not read for safety.")
        root = ElementTree.fromstring(text)
        tag = lambda e: e.tag.rsplit("}", 1)[-1]
        if tag(root) == "nmaprun":
            for h in root.iter("host"):
                ip = next((a.get("addr") for a in h.iter("address") if a.get("addrtype") in ("ipv4", "ipv6")), None)
                if not ip or (h.find("status") is not None and h.find("status").get("state") != "up"):
                    continue
                open_ = [f"{p.get('portid')}/{p.get('protocol')} {(p.find('service').get('name') if p.find('service') is not None else '')} {(p.find('service').get('product') or '' if p.find('service') is not None else '')}".strip() for p in h.iter("port") if p.find("state") is not None and p.find("state").get("state") == "open"]
                add_to(nodes, edges, ("ip", ip))
                nodes[nid("ip", ip)]["props"] = {"open ports (Nmap)": ", ".join(open_[:40])}
                for n in h.iter("hostname"):
                    for k, v in ents(n.get("name") or ""):
                        add_to(nodes, edges, ("ip", ip), (k, v), "has the name", "Nmap")
            return nodes, edges, f"an Nmap result with {count(len(nodes), 'detail')}"
        ids = {}
        for n in root.iter():
            if tag(n) == "node":
                d = {(x.get("key") or ""): (x.text or "") for x in n if tag(x) == "data"}
                ent = next((x for x in n.iter() if tag(x) == "MaltegoEntity"), None)
                if ent is not None:                                   # a graph saved by Maltego
                    val = next((v.text for v in ent.iter() if tag(v) == "Value" and v.text), "")
                    kind = {v[0]: k for k, v in MALTEGO.items()}.get(ent.get("type"), "")
                    got = recognise(val, kind if kind in ASK else "") or recognise(val) or ([("org" if "Company" in str(ent.get("type")) or "Organization" in str(ent.get("type")) else "note", cut(val, 200), val)] if val else [])
                elif d.get("kind") in KINDS and d.get("value"):       # a graph saved here
                    got = [(d["kind"], d["value"], d["value"])]
                else:
                    got = recognise(" ".join(d.values()))[:1]
                if got:
                    ids[n.get("id")] = got[0][:2]
                    add_to(nodes, edges, got[0][:2])
        for e in root.iter():
            if tag(e) == "edge" and e.get("source") in ids and e.get("target") in ids:
                d = {(x.get("key") or ""): (x.text or "") for x in e if tag(x) == "data"}
                label = next((v.text for v in e.iter() if tag(v) == "Value" and v.text), "") or d.get("how") or "is connected with"
                add_to(nodes, edges, ids[e.get("source")], ids[e.get("target")], cut(label, 60), "graph file")
        return nodes, edges, f"a graph with {count(len(nodes), 'detail')}"
    if low.endswith(".json") or text.lstrip()[:1] in "{[":
        try:
            d = json.loads(text)
        except ValueError:
            d = None
        if isinstance(d, dict) and isinstance(d.get("nodes"), list) and isinstance(d.get("edges"), list):
            for n in d["nodes"]:
                if isinstance(n, dict) and n.get("kind") in KINDS and n.get("value"):
                    add_to(nodes, edges, (n["kind"], str(n["value"])))
                    nodes[nid(n["kind"], str(n["value"]))].update({k: n[k] for k in ("note", "flag", "own", "props", "facts") if k in n})
            for e in d["edges"]:
                if isinstance(e, dict) and e.get("from") in nodes and e.get("to") in nodes:
                    edges.add((e["from"], e["to"], cut(str(e.get("how") or "is connected with"), 60), cut(str(e.get("by") or "file"), 40)))
            return nodes, edges, f"a board with {count(len(nodes), 'detail')}"
        if isinstance(d, dict) and d.get("type") == "bundle":
            ids = {}
            for o in d.get("objects") or []:
                if not isinstance(o, dict):
                    continue
                v = o.get("value") or next(iter((o.get("hashes") or {}).values()), None) or (f"AS{o['number']}" if o.get("type") == "autonomous-system" and o.get("number") else None)
                got = ents(v or o.get("pattern") or "")[:1] or ([("malware", cut(str(o["name"]), 120))] if o.get("type") == "malware" and o.get("name") else [])
                if got:
                    ids[o.get("id")] = got[0]
                    add_to(nodes, edges, got[0])
            for o in d.get("objects") or []:
                if isinstance(o, dict) and o.get("type") == "relationship" and o.get("source_ref") in ids and o.get("target_ref") in ids:
                    add_to(nodes, edges, ids[o["source_ref"]], ids[o["target_ref"]], str(o.get("relationship_type") or "related-to").replace("-", " "), "STIX file")
            return nodes, edges, f"a STIX bundle with {count(len(nodes), 'detail')}"
        if isinstance(d, dict) and isinstance(d.get("site"), list):                # a report saved by ZAP
            for s in d["site"]:
                for k, v in ents(str(s.get("@name") or ""))[:1]:
                    add_to(nodes, edges, (k, v))
                    al = s.get("alerts") or []
                    nodes[nid(k, v)]["facts"] = [{"text": f"ZAP report: {a.get('name') or a.get('alert')}, risk {str(a.get('riskdesc') or '').split(' ')[0].lower() or 'unknown'}, on {count(int(a.get('count') or 1), 'page')}.", "level": {"High": 2, "Medium": 1}.get(str(a.get("riskdesc") or "").split(" ")[0], 0), "type": "claim", "grade": "possible", "by": "ZAP report"} for a in al[:15] if isinstance(a, dict)]
            return nodes, edges, f"a ZAP report about {count(len(nodes), 'site')}"
    f = rd.read(name, data, "E1")
    spider = next((t for t in f.tables if {"type", "module", "source", "data"} <= {str(h).strip().lower() for h in t.header}), None)
    if spider:                                                                     # a scan saved by SpiderFoot: each line says where a detail came from
        h = [str(x).strip().lower() for x in spider.header]
        for r in spider.rows[:20_000]:
            a, b = ents(r[h.index("source")], 1), ents(r[h.index("data")], 3)
            for x in b:
                add_to(nodes, edges, a[0] if a else x, x if a else None, cut(str(r[h.index("type")]).replace("_", " ").lower(), 50), "SpiderFoot")
        return nodes, edges, f"a SpiderFoot result with {count(len(nodes), 'detail')}"
    rows = [" ".join(map(str, r)) for t in f.tables for r in t.rows[:20_000]] or f.text.splitlines()[:20_000]
    for n, line in enumerate(rows, 1):
        got = ents(line, 6)
        for x in got:
            add_to(nodes, edges, got[0], x if x != got[0] else None, f"stands in the same line ({n})", cut(name, 40))
        if len(nodes) > 1500:
            break
    return nodes, edges, f"{count(len(nodes), 'detail')} from the text of the file"


def bring_in(name, data):
    nodes, edges, what = read_file(str(name)[:200], data)
    out = [{"id": i, "kind": n["kind"], "value": n["value"], "label": n["value"], "own": bool(n.get("own")), "flag": n.get("flag") or "", "note": cut(str(n.get("note") or ""), 2000), "props": n.get("props") or {}, "facts": (n.get("facts") or [])[:20], "ran": []} for i, n in list(nodes.items())[:1500]]
    keep = {n["id"] for n in out}
    return {"nodes": out, "edges": [{"from": a, "to": b, "how": how, "by": by, "at": "", "state": "candidate"} for a, b, how, by in sorted(edges) if a in keep and b in keep][:6000], "what": what}


def b64(data):
    return base64.b64encode(data).decode()
