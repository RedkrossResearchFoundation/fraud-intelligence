"""Keeps the reports of earlier runs on this computer, and answers in which of them a number stood before."""
import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

HOME = Path(os.environ.get("ENGINES_DATA") or Path(__file__).resolve().parents[2] / ".local")


class Store:
    def __init__(self, folder=None):
        self.path = Path(folder or HOME)
        self.path.mkdir(parents=True, exist_ok=True)
        self.file = self.path / "runs.sqlite"
        with closing(self.db()) as d, d:
            d.execute("create table if not exists runs(id integer primary key autoincrement, ref text, title text, made text, level int, lead text, report text, vals text)")
            if "meta" not in [r[1] for r in d.execute("pragma table_info(runs)")]:       # added in 1.3.0: how long a run took and what it was made of
                d.execute("alter table runs add column meta text")

    def db(self):
        return sqlite3.connect(self.file, timeout=10)

    def add(self, report, values):
        with closing(self.db()) as d, d:
            return d.execute("insert into runs(ref,title,made,level,lead,report,vals,meta) values(?,?,?,?,?,?,?,?)", (report["ref"], report["title"], report["made"], report["level"], report["lead"], json.dumps(report, ensure_ascii=False), json.dumps(values), json.dumps(shape(report)))).lastrowid

    def history(self, n=40):
        """The newest runs first, each with what it was made of and how long it took. Runs kept by an older version have no such record."""
        with closing(self.db()) as d:
            rows = d.execute("select id,ref,title,made,meta from runs where meta is not null order by id desc limit ?", (n,)).fetchall()
        return [{"id": i, "ref": ref, "title": title, "made": made, **json.loads(meta)} for i, ref, title, made, meta in rows]

    def list(self, ref=None, n=100):
        with closing(self.db()) as d:
            return [dict(zip(("id", "ref", "title", "made", "level", "lead"), r)) for r in d.execute("select id,ref,title,made,level,lead from runs where ? is null or ref=? order by id desc limit ?", (ref, ref, n))]

    def get(self, i):
        with closing(self.db()) as d:
            r = d.execute("select report from runs where id=?", (i,)).fetchone()
        return json.loads(r[0]) if r else None

    def drop(self, i):
        with closing(self.db()) as d, d:
            return d.execute("delete from runs where id=?", (i,)).rowcount

    def past(self):
        """(reference, when, its numbers) of every earlier run. A case that was run twice counts once."""
        out = {}
        with closing(self.db()) as d:
            for i, ref, made, vals in d.execute("select id,ref,made,vals from runs order by id"):
                out[ref or f"run {i}"] = (ref or f"run {i}", made, json.loads(vals))
        return list(out.values())


def now():
    return datetime.now().replace(microsecond=0)


def shape(report):
    """What decides how long a run takes, and how long this one took."""
    return {"seconds": round(float(report.get("seconds") or 0), 2), "mode": (report.get("mode") or {}).get("name", ""), "employees": (report.get("counts") or {}).get("engines", 0), "findings": (report.get("counts") or {}).get("findings", 0),
            "ai": bool((report.get("ai") or {}).get("ready")), "live": bool(report.get("live")), "tools": sum(x.get("questions", 0) for x in (report.get("outside") or {}).get("asked", [])), "files": len(report.get("sources") or [])}


def usual(history, mode, ai=False, live=False, tools=False):
    """How long a run like this took before on this computer: the middle of the nearest earlier runs, or None when there is nothing to learn from."""
    same = [h["seconds"] for h in history if h.get("mode") == mode and bool(h.get("ai")) == bool(ai) and bool(h.get("live")) == bool(live) and bool(h.get("tools")) == bool(tools) and h.get("seconds")]
    near = [h["seconds"] for h in history if bool(h.get("ai")) == bool(ai) and h.get("seconds")]
    got, exact = (same, True) if same else (near, False)
    if not got:
        return None
    got = sorted(got[:9])
    return {"seconds": got[len(got) // 2], "runs": len(got), "exact": exact}
