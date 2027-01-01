"""Who works here. The chief, the department managers, the team leads and the AI employees with their skill packs.
The packs are the text files in skills/. They say what an employee works on, with which shared tools, under which other names it is known, and
what it must never mix up. The work itself is done by the code in engines/; this file only decides who is called and why."""
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from .registry import ENGINES, GROUPS, load

FOLDER = Path(__file__).resolve().parent.parent / "skills"
CHIEF = "Chief Intelligence AI Manager"


@dataclass
class Employee:
    code: str
    no: int
    department: str
    manager: str
    team: str
    lead: str
    also: list = field(default_factory=list)
    works_on: list = field(default_factory=list)
    words: object = None
    tools: list = field(default_factory=list)
    never: list = field(default_factory=list)


@lru_cache
def staff():
    """All employees by code, read from the skill packs. A pack that names an unknown engine or misses a line stops the start."""
    load()
    codes, out, dep = {e.code: e for e in ENGINES.values()}, {}, []
    for f in sorted(FOLDER.glob("*.md")):
        d = {"name": "", "manager": "", "mission": "", "teams": []}
        e = None
        for n, ln in enumerate(f.read_text("utf-8").splitlines(), 1):
            k, _, v = ln.partition(": ")
            if ln.startswith("# "):
                d["name"] = ln[2:].strip()
            elif ln.startswith("## "):
                d["teams"].append({"name": ln[3:].strip(), "lead": "", "staff": []})
            elif ln.startswith("### "):
                c = ln[4:].strip()
                if c not in codes or c in out:
                    raise ValueError(f"{f.name}, line {n}: {c} is unknown or stands twice")
                e = out[c] = Employee(c, codes[c].no, d["name"], d["manager"], d["teams"][-1]["name"], d["teams"][-1]["lead"])
                d["teams"][-1]["staff"].append(c)
            elif k == "Manager":
                d["manager"] = v
            elif k == "Mission":
                d["mission"] = v
            elif k == "Lead":
                d["teams"][-1]["lead"] = v
            elif k == "Also":
                e.also = [x.strip() for x in v.split(",")]
            elif k == "Works on":
                e.works_on = [x.strip() for x in v.split(",")]
            elif k == "Words":
                e.words = re.compile(v, re.I)
            elif k == "Tools":
                e.tools = [x.strip() for x in v.split(",")]
            elif k == "Never mix up":
                e.never = [x.strip() for x in v.split(";")]
            elif ln.strip():
                raise ValueError(f"{f.name}, line {n}: this line is not understood: {ln[:60]}")
        dep.append(d)
    if set(out) != set(codes) or [d["name"] for d in dep] != GROUPS:
        raise ValueError(f"Skill packs and engines do not fit: {sorted(set(codes) ^ set(out))}")
    return out, dep


def plain(n):
    return re.sub(r"[^a-z0-9]", "", str(n).lower())


@lru_cache
def names():
    """Every name an employee is known by -> its code. Written out, shortened, with or without "intelligence"."""
    d, short = {}, {}
    for c, e in staff()[0].items():
        for n in (c, *e.also, ENGINES[e.no].name):
            k = plain(n)
            if d.setdefault(k, c) != c:
                raise ValueError(f"{n} stands for two employees")
            short.setdefault(re.sub(r"(?:intelligence|int)$", "", k) or k, c)
    return {**short, **d}


def who(name):
    """The code behind any name: DNSINT, dns, DNS Intelligence, 16."""
    s = str(name).strip()
    if s.isdigit() and int(s) in ENGINES:
        return ENGINES[int(s)].code
    d = names()
    return d.get(plain(s)) or d.get(re.sub(r"(?:intelligence|int)$", "", plain(s)))


# Names from the wider catalogue that nobody here does. The seven that stood here are employees 141 to 147 now.
NOT_BUILT = {}

# These two say nothing about the material itself, so alone they call nobody. The employee's own words have to stand in the case as well.
WEAK = {"question", "past"}


def inventory(c):
    """What lies on the table, in the same words that the skill packs use."""
    has = {e.kind for e in c.entities} | {"file:" + f.kind for f in c.files}
    add = lambda k, ok: ok and has.add(k)
    add("files", c.files)
    add("table", c.tables)
    add("payments", c.payments)
    add("chat", c.messages)
    add("mail", c.emails)
    add("story", len(c.text) >= 60)
    add("text", any(len(t) >= 15 for _, t in c.sources.values()))
    add("question", (c.question or c.title).strip())
    add("past", c.__dict__.get("past"))
    return has


def plan(c, everyone=False):
    """Whom the chief calls, and why. Returns [(code, reason)] and [(code, reason)] of those who stay at their desk."""
    has, text = inventory(c), c.all_text[:400_000] + " \n" + (c.question or "")
    call, stay = [], []
    for code, e in sorted(staff()[0].items(), key=lambda x: x[1].no):
        on = [w for w in e.works_on if w in has]
        strong = [w for w in on if w not in WEAK]
        m = e.words.search(text) if e.words else None
        if "findings" in e.works_on:
            call.append((code, "judges what the others find"))
        elif strong or on and m:
            call.append((code, "there is " + ", ".join(SAY.get(w, w.replace("file:", "a file of the kind ")) for w in (strong or on)[:3])))
        elif m and m.group().strip():
            call.append((code, f"the material says \"{m.group().strip()[:40]}\""))
        elif everyone:
            call.append((code, "everyone was called"))
        else:
            stay.append((code, ENGINES[e.no].needs))
    return call, stay


SAY = {"text": "a text", "files": "a file", "table": "a table", "payments": "a bank statement", "chat": "a chat", "mail": "an email", "story": "a story", "question": "a question", "past": "an earlier case", "phone": "a phone number", "upi": "a UPI ID", "account": "an account number", "ifsc": "an IFSC", "utr": "a payment reference", "email": "an email address", "url": "a link", "domain": "a domain", "ip": "an IP address", "hash": "a file fingerprint", "crypto": "a wallet address", "amount": "an amount", "date": "a date", "coord": "a place", "handle": "a username"}


def chart(called, runs=None):
    """The team of this run as a tree: departments, team leads, employees."""
    why, people, out = dict(called), staff()[0], []
    for d in staff()[1]:
        teams = []
        for t in d["teams"]:
            s = [{"no": people[c].no, "code": c, "why": why[c]} for c in t["staff"] if c in why]
            if s:
                teams.append({"name": t["name"], "lead": t["lead"], "staff": s})
        if teams:
            out.append({"name": d["name"], "manager": d["manager"], "mission": d["mission"], "teams": teams})
    return out


# ---- Handing over: what one employee finds goes to the specialist for it ----
SPECIALIST = {"domain": ["DOMAININT", "DNS", "BRAND"], "url": ["WEBINT", "DOMAININT", "BRAND"], "ip": ["IP"], "crypto": ["CRYPTOINT"], "email": ["DOMAININT", "GOVINT"], "cve": ["VULNINT", "EXPLOIT"], "container": ["TRADEINT"], "imo": ["MARINT"], "repo": ["REPOINT"], "onion": ["DARKINT"], "ifsc": ["PAYMENT"]}


def depth(e, libs=()):
    """How an employee really works. Nothing here is only a prompt."""
    return "own code and public sources" if e.live else "own code"
