"""Who may do what at this desk. Every person has a role, every role a set of rights, every outside tool a limit for the day,
and everything that changes something or leaves the computer is written into a log with the name of the person."""
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
import urllib.parse
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

from .store import HOME

RIGHTS = {
    "read": "See reports, boards, the team and the list of tools",
    "work": "Run cases and work on boards with what is on this computer",
    "lookup": "Ask public sources and attached tools, so that an identifier leaves the computer",
    "export": "Take reports and boards out as files",
    "delete": "Delete reports and boards",
    "tools": "Attach, change and remove tools and their keys, and set limits",
    "people": "Add and switch off people, change roles, and read the whole log",
}
ROLES = {
    "viewer": ("read",),
    "investigator": ("read", "work", "lookup", "export"),
    "lead": ("read", "work", "lookup", "export", "delete", "tools"),
    "owner": tuple(RIGHTS),
}
ORDER = list(ROLES)


@dataclass
class Person:
    name: str
    role: str
    id: int = 0

    def may(self, right):
        return right in ROLES.get(self.role, ())

    def at_least(self, role):
        return ORDER.index(self.role) >= ORDER.index(role) if role in ORDER and self.role in ORDER else False


class Denied(Exception):
    pass


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


class Desk:
    """People, the log and the count of questions to each tool, in one small database beside the reports."""
    def __init__(self, folder=None):
        self.file = Path(folder or HOME) / "desk.sqlite"
        self.file.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.db()) as d, d:
            d.execute("create table if not exists people(id integer primary key autoincrement, name text, role text, key text unique, made text, by text, off int default 0)")
            d.execute("create table if not exists log(id integer primary key autoincrement, at text, who text, role text, what text, detail text)")
            d.execute("create table if not exists used(day text, tool text, n int, primary key(day, tool))")
            d.execute("create table if not exists boards(id integer primary key autoincrement, name text, made text, changed text, by text, data text)")

    def db(self):
        return sqlite3.connect(self.file, timeout=10)

    # ---- people ----
    def who(self, token, machine, as_=""):
        """The person behind a key. The key of this computer is its owner, or stands for the person that the site names."""
        if token and hmac.compare_digest(token, machine):
            name, _, role = str(as_ or "").partition("|")
            name = " ".join(urllib.parse.unquote(name).split())          # the site writes the name so that any script fits into a header
            if name and role in ROLES and role != "owner":
                return Person(name[:80], role)                  # the site has checked this person and passes the role on
            return Person("Owner of this computer", "owner")
        if not token:
            return None
        with closing(self.db()) as d:
            r = d.execute("select id,name,role from people where key=? and off=0", (digest(token),)).fetchone()
        return Person(r[1], r[2], r[0]) if r else None

    def people(self):
        with closing(self.db()) as d:
            return [dict(zip(("id", "name", "role", "made", "by", "off"), r)) for r in d.execute("select id,name,role,made,by,off from people order by id")]

    def add(self, name, role, by):
        """A new person. The key is given back once and kept only as a fingerprint."""
        name = " ".join(str(name).split())[:80]
        if not name or role not in ROLES or role == "owner":
            raise ValueError("Give a name and one of the roles viewer, investigator or lead.")
        key = secrets.token_urlsafe(24)
        with closing(self.db()) as d, d:
            i = d.execute("insert into people(name,role,key,made,by) values(?,?,?,?,?)", (name, role, digest(key), now(), by)).lastrowid
        return i, key

    def change(self, i, *, role=None, off=None):
        if role is not None and (role not in ROLES or role == "owner"):
            raise ValueError("That role does not exist.")
        with closing(self.db()) as d, d:
            if role is not None:
                d.execute("update people set role=? where id=?", (role, i))
            if off is not None:
                d.execute("update people set off=? where id=?", (int(bool(off)), i))
            return d.execute("select changes()").fetchone()[0]

    # ---- the log ----
    def note(self, person, what, **detail):
        with closing(self.db()) as d, d:
            d.execute("insert into log(at,who,role,what,detail) values(?,?,?,?,?)", (now(), person.name if person else "nobody", person.role if person else "", what, json.dumps(detail, ensure_ascii=False)[:2000]))

    def log(self, n=200, who=None):
        with closing(self.db()) as d:
            return [dict(zip(("id", "at", "who", "role", "what"), r[:5]), detail=json.loads(r[5] or "{}")) for r in d.execute("select id,at,who,role,what,detail from log where ? is null or who=? order by id desc limit ?", (who, who, n))]

    # ---- limits ----
    def used(self, tool):
        with closing(self.db()) as d:
            r = d.execute("select n from used where day=? and tool=?", (time.strftime("%Y-%m-%d"), tool)).fetchone()
        return r[0] if r else 0

    def count(self, tool, n=1):
        with closing(self.db()) as d, d:
            d.execute("insert into used(day,tool,n) values(?,?,?) on conflict(day,tool) do update set n=n+excluded.n", (time.strftime("%Y-%m-%d"), tool, n))

    # ---- boards ----
    def boards(self):
        with closing(self.db()) as d:
            return [dict(zip(("id", "name", "made", "changed", "by"), r)) for r in d.execute("select id,name,made,changed,by from boards order by changed desc limit 200")]

    def board(self, i):
        with closing(self.db()) as d:
            r = d.execute("select id,name,made,changed,by,data from boards where id=?", (i,)).fetchone()
        return {**dict(zip(("id", "name", "made", "changed", "by"), r[:5])), "data": json.loads(r[5])} if r else None

    def save(self, i, name, data, by):
        text, name = json.dumps(data, ensure_ascii=False), " ".join(str(name or "Board without a name").split())[:120]
        if len(text) > 8_000_000:
            raise ValueError("This board is too large to keep. Take some details off it.")
        with closing(self.db()) as d, d:
            if i and d.execute("update boards set name=?, changed=?, by=?, data=? where id=?", (name, now(), by, text, i)).rowcount:
                return i
            return d.execute("insert into boards(name,made,changed,by,data) values(?,?,?,?,?)", (name, now(), now(), by, text)).lastrowid

    def drop(self, i):
        with closing(self.db()) as d, d:
            return d.execute("delete from boards where id=?", (i,)).rowcount


def now():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def allowed(tool, vault, desk, person):
    """May this person ask this tool now? Returns (yes or no, the reason, how many questions are left today)."""
    about = vault.about(tool.shares or tool.id)
    limit = int(about.get("limit") or tool.limit)
    left = max(0, limit - desk.used(tool.id))
    least = about.get("role") or "investigator"
    if not person.may("lookup") or not person.at_least(least):
        return False, f"Your role may not ask {tool.name}. It needs the role {least} or higher.", left
    if about.get("off"):
        return False, f"{tool.name} is switched off by the owner.", left
    if left <= 0:
        return False, f"The limit of {limit} questions a day for {tool.name} is used up. The owner can raise it on the tools page.", 0
    return True, "", left
