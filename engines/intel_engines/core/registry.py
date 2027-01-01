"""The engines sign up here. An engine is a function that reads a case and writes findings with their proof."""
import re
import time
import traceback
from dataclasses import dataclass, field

from . import safety
from .text import cut

ENGINES = {}
GROUPS = ["Open sources and signals", "Cyber", "Money and companies", "State, law and security", "Sky, sea and earth", "Media and language", "Documents and people", "Forensics and software", "AI, data and science", "Risk and industry", "Judging the evidence"]


@dataclass
class Engine:
    no: int
    code: str
    name: str
    group: str
    about: str
    needs: str
    ask: str
    live: bool
    last: bool
    run: object

    @property
    def limit(self):
        return safety.LIMITS.get(self.code)


@dataclass
class Finding:
    engine: str
    no: int
    text: str
    source: str = "S0"              # where the proof stands: S0, E1, or made
    quote: str = ""                 # exact words from that source
    kind: str = "observed"          # observed, computed, matched, inferred
    level: int = 0                  # 0 for information, 1 look at this, 2 important
    data: dict = field(default_factory=dict)
    check: object = None            # works the result out a second time; True or False
    by: str = "code"                # code or ai
    id: str = ""
    sources: list = field(default_factory=list)
    witnesses: int = 1              # how many of these sources are independent of one another
    checks: list = field(default_factory=list)
    grade: str = ""
    ai: dict | None = None
    also: list = field(default_factory=list)
    type: str = ""                  # fact, observation, claim, inference, hypothesis, choice
    state: str = ""                 # supported, partly supported, disputed, inconclusive, unsupported
    via: str = ""                   # the employee who handed the trace over


class Missing(Exception):
    """A library or a live answer that is not there. The run says so and goes on."""
    def __init__(self, what, why="library"):
        super().__init__(what)
        self.what, self.why = what, why


class Out:
    def __init__(self, engine):
        self.engine, self.facts, self.needs, self.links, self.looked, self.refused, self.blocked = engine, [], [], [], [], None, []

    def fact(self, text, source="S0", quote="", kind="observed", level=0, check=None, **data):
        if len(self.facts) < 40 and not any(f.text == cut(text, 420) and f.quote == cut(quote, 300) for f in self.facts):
            self.facts.append(Finding(self.engine.code, self.engine.no, cut(text, 420), source, cut(quote, 300), kind, level, data, check))

    def see(self, e, text, level=0, kind="observed", check=None, **data):
        """A finding about one entity: its own words are the proof."""
        self.fact(text, e.source, "" if e.more.get("looked_up") else e.shown, kind, level, check, value=e.value, **data)

    def need(self, text):
        if text not in self.needs:
            self.needs.append(text)

    def link(self, label, url):
        if (label, url) not in self.links and len(self.links) < 12:
            self.links.append((label, url))

    def clear(self, text):
        """The material was there, was looked at, and nothing stood out."""
        self.looked.append(cut(text, 300))

    def refuse(self, text):
        self.refused = text

    def offline(self, what):
        if what not in self.blocked:
            self.blocked.append(what)


def engine(no, code, name, group, about, needs="", ask="", live=False, last=False):
    def add(fn):
        assert no not in ENGINES and code not in {e.code for e in ENGINES.values()}, f"{no} {code} twice"
        ENGINES[no] = Engine(no, code, name, GROUPS[group], about, needs, ask or f"What in this material matters for {name.lower()}?", live, last, fn)
        return fn
    return add


def load():
    from .. import engines  # noqa: F401  the modules sign up when they are imported
    return ENGINES


def pick(which=None):
    """All, or those named by number, code or group."""
    load()
    if not which:
        return [ENGINES[n] for n in sorted(ENGINES)]
    from .workforce import who
    want = {str(w).strip().lower() for w in which} | {(who(w) or "").lower() for w in which}
    return [e for n, e in sorted(ENGINES.items()) if str(n) in want or e.code.lower() in want or e.group.lower() in want or e.code.lower().split("/")[0] in want]


def run_one(e, case):
    out, t = Out(e), time.perf_counter()
    status, error = None, None
    try:
        e.run(case, out)
    except Missing as m:
        (out.offline if m.why == "live" else out.need)(m.what)
        status = "needs_live" if m.why == "live" else "needs_library"
    except Exception as x:  # one broken engine must not stop the others
        status, error = "failed", f"{type(x).__name__}: {str(x)[:160]}"
        if case.__dict__.get("debug"):
            traceback.print_exc()
    if out.facts:
        status = "ran" if status != "failed" else "failed"
    elif not status:
        status = "refused" if out.refused else "needs_live" if out.blocked and not out.looked else "clear" if out.looked else "no_material"
    if status == "no_material" and not out.needs and e.needs:
        out.need(e.needs)
    return {"no": e.no, "code": e.code, "name": e.name, "group": e.group, "status": status, "error": error, "ms": round((time.perf_counter() - t) * 1000), "facts": out.facts, "needs": out.needs, "links": out.links, "looked": out.looked, "refused": out.refused, "blocked": out.blocked, "limit": e.limit}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
