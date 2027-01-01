"""One case: the story, the files, and everything that is read out of them once, for all engines."""
import re
from collections import defaultdict
from datetime import datetime
from functools import cached_property

from . import files as rd
from .extract import find
from .text import clock, dates, redact, sentences

OWN = re.compile(r"\b(?:my|mera|meri|mere|our|hamara|hamari|own|maine apne|मेरा|मेरी|मेरे)\b[^.;,\n]{0,28}$", re.I)


class Case:
    def __init__(self, text="", files=(), *, own=(), live=False, now=None, title="", question="", ref=""):
        self.text = redact(str(text or ""))[:200_000]
        self.title, self.question, self.ref = redact(title)[:200], redact(question)[:600], str(ref)[:60]
        self.live, self.now = bool(live), now or datetime.now()
        self.files = [f if isinstance(f, rd.File) else rd.read(f[0], f[1], f"E{i + 1}") for i, f in enumerate(files)][:60]
        self.own = {re.sub(r"\s", "", str(v)).lower() for v in own if v}
        self.exports, self.exports_cache = {}, {}                             # file name -> text that an engine made for the user to keep
        self.net = None                               # set by the runner when live lookups are allowed

    @cached_property
    def sources(self):
        """id -> (what it is called, its text). S0 is the story."""
        out = {"S0": ("the story", self.text)} if self.text.strip() else {}
        out.update({f.id: (f"{f.id}, {f.name}", f.text) for f in self.files})
        return out

    def label(self, sid):
        return self.sources[sid][0] if sid in self.sources else sid

    @cached_property
    def year(self):
        return self.now.year

    @cached_property
    def entities(self):
        out = []
        for sid, (_, t) in self.sources.items():
            f = next((x for x in self.files if x.id == sid), None)
            if f and f.kind in ("exe", "elf", "dex", "pcap", "wav"):
                continue
            for e in find(t[:200_000], sid, self.year):
                if e.value.lower() in self.own or (e.kind in ("phone", "upi", "email", "account", "handle") and sid == "S0" and OWN.search(t[max(0, e.start - 60):e.start])):
                    e.role = "own"
                out.append(e)
        for sid, u in [(f.id, u) for f in self.files for u in f.meta.get("uris", [])]:
            out += [e for e in find(u, sid) if e.kind == "url"]
        return out

    def get(self, *kinds, own=False):
        """One entity per value, the first time it was seen."""
        seen, out = set(), []
        for e in self.entities:
            if e.kind in kinds and (own or e.role != "own") and (e.kind, e.value) not in seen:
                seen.add((e.kind, e.value))
                out.append(e)
        return out

    def where(self, kind, value):
        return sorted({e.source for e in self.entities if e.kind == kind and e.value == value})

    @cached_property
    def hosts(self):
        """Every host name once, with the entity it came from. Links, plain domains and the part after @ in emails."""
        out = {}
        for e in self.entities:
            h = e.more.get("host") if e.kind == "url" else e.value if e.kind in ("domain", "onion") else e.value.split("@")[1] if e.kind == "email" else None
            if h and not re.fullmatch(r"[\d.]+", h):
                out.setdefault(h.removeprefix("www."), e)
        return out

    @cached_property
    def all_text(self):
        return "\n".join(t for _, t in self.sources.values())

    @cached_property
    def tables(self):
        return [t for f in self.files for t in f.tables]

    @cached_property
    def payments(self):
        return sorted((p for t in self.tables for p in rd.payments_of(t)), key=lambda p: (p.at, p.row))

    @cached_property
    def messages(self):
        return sorted((m for f in self.files for m in f.meta.get("chat", []) if m.at and m.who), key=lambda m: m.at)

    @cached_property
    def emails(self):
        return [f for f in self.files if f.kind == "email"]

    @cached_property
    def images(self):
        return [f for f in self.files if f.kind == "image"]

    @cached_property
    def events(self):
        """(when, has a time, what, source, quote) from every source, in order."""
        out = []
        for sid, (_, t) in self.sources.items():
            f = next((x for x in self.files if x.id == sid), None)
            if f and (f.tables or f.meta.get("chat") or f.kind in ("email", "json", "html", "xml")):
                continue
            last = None
            for _, s in sentences(t[:60_000])[:600]:
                ds = list(dates(s, self.year))
                if ds:
                    d, has = ds[0][0], ds[0][1]
                    c = clock(s)
                    if not has and c:
                        d, has = d.replace(hour=c[0], minute=c[1]), True
                    last = d
                    out.append((d, has, s, sid, s))
                elif last and clock(s):
                    h, m = clock(s)
                    out.append((last.replace(hour=h, minute=m), True, s, sid, s))
        for p in self.payments:
            who = f"{p.out:,.2f} out" if p.out else f"{p.into:,.2f} in"
            out.append((p.at, bool(p.at.hour or p.at.minute), f"Bank entry: {who}. {p.text}", p.source, p.text))
        for m in self.messages:
            out.append((m.at, True, f"{m.who}: {m.text}", m.source, m.text.split("\n")[0]))
        for f in self.emails:
            if f.meta.get("at"):
                h = dict((k.lower(), v) for k, v in f.meta["headers"])
                out.append((f.meta["at"], True, f"Email from {h.get('from', '')}: {h.get('subject', '')}", f.id, h.get("subject", "")))
        for f in self.images:
            d = f.meta.get("exif", {}).get("DateTimeOriginal")
            m = re.match(r"(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)", d or "")
            if m:
                out.append((datetime(*map(int, m.groups())), True, f"Picture {f.name} was taken, by its own data.", f.id, d))
        return sorted(out, key=lambda e: (e[0], not e[1]))

    @cached_property
    def by_value(self):
        """value -> the set of sources that name it."""
        d = defaultdict(set)
        for e in self.entities:
            if e.kind not in ("amount", "date", "freq", "pin"):
                d[(e.kind, e.value)].add(e.source)
        return d
