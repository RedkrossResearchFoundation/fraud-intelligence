"""Small things that several engines need."""
import json
import math
import re
from functools import lru_cache
from pathlib import Path

from ..core.registry import Missing, engine
from ..core.text import around, count, cut, day, listing, money

DATA = Path(__file__).resolve().parent.parent / "data"


@lru_cache
def matrix():
    return json.loads((DATA / "matrix.json").read_text("utf-8"))


@lru_cache
def tables():
    return json.loads((DATA / "tables.json").read_text("utf-8"))


def need_lib(name, pip=None):
    try:
        return __import__(name)
    except ImportError:
        raise Missing(f"Install {pip or name} for this engine: pip install {pip or name}") from None


def km(a, b):
    """Great-circle distance in kilometres."""
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


def km2(a, b):
    """The same distance by vectors, used as the second check."""
    p = lambda x: (math.cos(math.radians(x[0])) * math.cos(math.radians(x[1])), math.cos(math.radians(x[0])) * math.sin(math.radians(x[1])), math.sin(math.radians(x[0])))
    return 6371.0088 * math.acos(max(-1, min(1, sum(i * j for i, j in zip(p(a), p(b))))))


def near(a, b, rel=1e-3, abs_=1e-6):
    return math.isclose(a, b, rel_tol=rel, abs_tol=abs_)


def hits(case, pattern, flags=re.I, limit=40, only=None):
    """(match, source, quote) for a pattern over all sources."""
    p, out = re.compile(pattern, flags), []
    for sid, (_, t) in case.sources.items():
        if only and sid not in only:
            continue
        for m in p.finditer(t[:400_000]):
            out.append((m, sid, around(t, m.start(), m.end(), 60)))
            if len(out) >= limit:
                return out
    return out


def cap(s):
    return s[:1].upper() + s[1:]


def a_(s):
    """The word with "a" or "an" before it."""
    return ("An " if s[:1].lower() in "aeio" else "A ") + s


def si(v, unit):
    for f, p in ((1e9, "G"), (1e6, "M"), (1e3, "k")):
        if abs(v) >= f:
            return f"{v / f:.4g} {p}{unit}"
    return f"{v:.4g} {unit}"


def coord(e):
    return tuple(map(float, e.value.split(",")))


def jsons(case):
    return [(f, f.meta["json"]) for f in case.files if f.kind == "json"]


def walk(o, path=""):
    """Every key and value inside a JSON document."""
    if isinstance(o, dict):
        for k, v in o.items():
            yield f"{path}.{k}".lstrip("."), k, v
            yield from walk(v, f"{path}.{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o[:5000]):
            yield from walk(v, f"{path}[{i}]")


__all__ = ["Missing", "engine", "around", "count", "cut", "day", "listing", "money", "matrix", "tables", "need_lib", "km", "km2", "near", "hits", "si", "cap", "a_", "coord", "jsons", "walk", "re", "math", "json"]
