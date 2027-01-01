"""Finds the parts of the material that fit a question (BM25). Nothing leaves this computer."""
import math
from collections import Counter

from .text import sentences, words


class Index:
    def __init__(self, case, size=420):
        self.parts = []                              # (source, text, start)
        for sid, (_, t) in case.sources.items():
            buf, at = "", 0
            for pos, s in sentences(t[:300_000]):
                if buf and len(buf) + len(s) > size:
                    self.parts.append((sid, buf, at))
                    buf = ""
                if not buf:
                    at = pos
                buf = f"{buf} {s}".strip()
            if buf:
                self.parts.append((sid, buf, at))
        self.tf = [Counter(words(t)) for _, t, _ in self.parts]
        self.len = [sum(c.values()) for c in self.tf]
        self.avg = sum(self.len) / max(1, len(self.len))
        self.df = Counter(w for c in self.tf for w in c)

    def find(self, question, n=6):
        """[(score, source, text, words that fit)] best first."""
        ask, out, N = set(words(question)), [], len(self.parts)
        for i, c in enumerate(self.tf):
            hit = [w for w in ask if w in c]
            s = sum(math.log(1 + (N - self.df[w] + .5) / (self.df[w] + .5)) * c[w] * 2.2 / (c[w] + 1.2 * (.25 + .75 * self.len[i] / max(1, self.avg))) for w in hit)
            if s > 0:
                out.append((round(s, 3), self.parts[i][0], self.parts[i][1], hit))
        return sorted(out, key=lambda x: -x[0])[:n]

    def best(self, question, room):
        """The best parts that fit into the room, and the start of every source, in reading order."""
        first = {}
        for i, (sid, _, _) in enumerate(self.parts):
            first.setdefault(sid, i)
        order = [self.parts.index(p) for _, sid, t, _ in self.find(question, 40) for p in self.parts if p[0] == sid and p[1] == t][:40]
        keep, used = set(), 0
        for i in [*order[:12], *first.values(), *order[12:], *range(len(self.parts))]:
            if i not in keep and used + len(self.parts[i][1]) <= room:
                keep.add(i)
                used += len(self.parts[i][1])
        return [(self.parts[i][0], self.parts[i][1]) for i in sorted(keep)]
