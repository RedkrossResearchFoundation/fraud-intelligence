"""The desk as pages and an interface on this computer. Nobody else in the network can open it.

Pages   /  cases      /board  the investigation board      /tools  tools, people and the log
Every call needs a key in the header X-Engines-Token: the key of this computer (its owner), or the key of a person the owner added.
The site passes its own signed-in person on in X-Engines-As (name|role), which only works together with the key of this computer.

GET  /api/state                  who you are, employees, AI, libraries, kinds, machines
POST /api/run                    {text, question, title, ref, own[], files[{name, data(base64)}], engines[], mode, live, tools, ai, model, deep, all, keep}
                                 tools: true lets each employee ask the tools that are attached. Left out, no tool is asked
                                 answers with one JSON object per line: a step after each engine, then the report
POST /api/ask                    {id, question}   JARVIS answers from a report that is kept
GET  /api/runs?ref=   /api/runs/7   /api/runs/7.md     DELETE /api/runs/7
GET  /api/tools                  every tool, whether it is attached, its limit and who may use it
POST /api/tools/attach|detach|test|custom|own|ai      GET /api/tools/models?id=
GET  /api/ways?kind=             what can be done with a detail of this kind
POST /api/add                    {text, kind}     the details in a typed or pasted text
POST /api/transform              {kind, value, own, sure, live, run[]}    one line per step
POST /api/board/advise|ask|export|import          GET /api/boards  /api/boards/3  /api/boards/from-run/7    POST /api/boards   DELETE /api/boards/3
GET  /api/people   POST /api/people   POST /api/people/change       GET /api/log"""
import base64
import binascii
import importlib.util
import json
import os
import re
import secrets
import sys
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from xml.etree import ElementTree

from . import VERSION
from .core import board, iam, tools
from .core.ai import AI, NoAI, from_tool, models, state
from .core.case import Case
from .core.jarvis import ask
from .core.net import HOSTS
from .core.registry import GROUPS, load
from .core.run import MODES, compare, markdown, work
from .core.store import Store, now, usual
from .core.vault import Vault
from .names import listed

WEB, PUBLIC = Path(__file__).parent / "web", Path(__file__).resolve().parents[2] / "public"
PAGES = {"/": "index.html", "/board": "board.html", "/tools": "tools.html"}
FILES = {**{p: (WEB / f, "text/html") for p, f in PAGES.items()}, **{f"/{n}": (WEB / n, "text/javascript" if n.endswith(".js") else "text/css") for n in ("engines.js", "engines.css", "kit.js", "board.js", "board.css", "tools.js")},
         "/app.css": (PUBLIC / "app.css", "text/css"), "/theme.js": (PUBLIC / "theme.js", "text/javascript"), "/crest.png": (PUBLIC / "crest.png", "image/png"), "/sample.json": (WEB / "sample.json", "application/json")}
LIBS = {"phonenumbers": "phone numbers", "PIL": "pictures", "numpy": "sound and pictures", "pypdf": "PDF files", "openpyxl": "Excel files", "networkx": "networks", "pefile": "Windows programs", "dns": "DNS lookups", "rapidfuzz": "comparing names"}
MAX = 80 * 1024 * 1024
CSP = "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
TRY = {"ip": "8.8.8.8", "domain": "example.com", "url": "https://example.com/", "hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "email": "test@example.com", "asn": "AS15169", "phone": "+14155552671", "crypto": "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"}
TRY_COIN = {"etherscan": "0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae", "trongrid": "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", "chainabuse": "0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae"}
busy = threading.Lock()


class Stop(Exception):
    """An answer that ends the request: a status and words for the person."""
    def __init__(self, code, text):
        super().__init__(text)
        self.code = code


def catalogue():
    t = listed()
    return [{"no": e.no, "code": e.code, "title": t[e.no]["title"], "name": e.name, "about": e.about, "group": e.group, "needs": e.needs, "live": e.live, "last": e.last, "limit": e.limit} for e in load().values()]


def chart(vault=None):
    """The whole team, whether it works on this case or not, each employee with its skills and its tools from outside."""
    from .core.workforce import CHIEF, NOT_BUILT, staff
    people, out = staff()[0], []
    uses = {}
    for t in tools.catalogue(vault) if vault else tools.TOOLS:
        for c in t.staff:
            uses.setdefault(c, []).append({"id": t.id, "name": t.name, "ready": tools.attached(t, vault)["ready"] if vault else t.free})
    for d in staff()[1]:
        out.append({"name": d["name"], "manager": d["manager"], "mission": d["mission"], "teams": [{"name": t["name"], "lead": t["lead"], "staff": [{"no": people[c].no, "code": c, "also": people[c].also, "tools": people[c].tools, "never": people[c].never, "works_on": people[c].works_on, "outside": uses.get(c, [])} for c in t["staff"]]} for t in d["teams"]]})
    return {"chief": CHIEF, "departments": out, "not_built": [{"name": k, "about": v} for k, v in NOT_BUILT.items()]}


def token_of(folder):
    """One token per folder. It is made once and can be read only by the owner of this computer's account."""
    if os.environ.get("ENGINES_TOKEN"):
        return os.environ["ENGINES_TOKEN"]
    f = Path(folder) / "token"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as h:
            h.write(secrets.token_urlsafe(32))
    return f.read_text().strip()


def ai_in_use(vault, fixed=None, model=None, off=False):
    """The AI for checks: the one chosen on the tools page, else a free model on this computer."""
    if off:
        return AI({**os.environ, "ENGINES_AI": "off"})
    if fixed is not None:
        return fixed
    name = vault.setting("use_ai", default="")
    t = tools.BY.get(name) if name else None
    if t and t.ai and tools.attached(t, vault)["ready"]:
        f = tools.secrets(t, vault)
        return AI({**os.environ, **from_tool(t, {**f, **({"model": model} if model and t.ai["kind"] == "ollama" else {})}, vault.about(name).get("outside_yes") is True)})
    return AI({**os.environ, "OLLAMA_MODEL": str(model)[:120]} if model else None)


def run_request(b, store, step, ai=None, net=None, vault=None, desk=None, person=None, fetch=None, cache=None):
    """One run as it was asked for. Raises ValueError with a plain reason."""
    files = []
    for f in b.get("files") or []:
        try:
            files.append((str(f["name"])[:200], base64.b64decode(f["data"], validate=True)))
        except (KeyError, TypeError, binascii.Error):
            raise ValueError("A file did not arrive whole. Add it again.") from None
    text = str(b.get("text") or "")
    if not text.strip() and not files:
        raise ValueError("Write what happened, or add a file.")
    c = Case(text, files, own=[str(x) for x in b.get("own") or []][:50], live=bool(b.get("live")), now=now(), title=str(b.get("title") or ""), question=str(b.get("question") or ""), ref=str(b.get("ref") or ""))
    c.past = store.past()
    if vault is not None and b.get("tools") is True:                  # attached tools are asked only when the run says so in so many words
        c.outside = {"vault": vault, "desk": desk, "person": person, "fetch": fetch, "cache": cache}
    ai = ai_in_use(vault or Vault(store.path), ai, b.get("model"), b.get("ai") is False)
    r = work(c, b.get("engines") or None, ai, mode=str(b.get("mode") or "balanced"), deep=bool(b.get("deep")), net=net, ai_limit=1000 if b.get("all") else None, step=step)
    old = next((store.get(x["id"]) for x in store.list(c.ref)[:1]), None) if c.ref else None
    if old:
        r["changed"] = compare(old, r)
    if b.get("keep", True):
        r["id"] = store.add(r, list(c.exports_cache.get("mine", {})))
    return r


class Handler(BaseHTTPRequestHandler):
    server_version, sys_version, protocol_version = "engines", "", "HTTP/1.1"
    store = token = port = ai = net = desk = vault = cache = fetch = None
    sign_in = False

    def log_message(self, *a):
        pass

    def send(self, code, body, kind="application/json", more=None):
        d = body if isinstance(body, bytes) else (json.dumps(body, ensure_ascii=False) if kind == "application/json" else body).encode()
        self.send_response(code)
        for k, v in {"Content-Type": f"{kind}; charset=utf-8" if not kind.startswith("image") else kind, "Content-Length": len(d), "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", **(more or {})}.items():
            self.send_header(k, str(v))
        self.end_headers()
        self.wfile.write(d)

    def who(self, right=None):
        """The person who asks. Only this computer, only by its own name (a foreign site cannot pretend to be this address), only with a key."""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
        if host not in ("127.0.0.1", "localhost", "::1"):
            raise Stop(403, "Open this page as http://127.0.0.1.")
        if right is None:
            return None
        p = self.desk.who(self.headers.get("X-Engines-Token") or "", self.token, self.headers.get("X-Engines-As") or "")
        if not p:
            raise Stop(401, "The key is missing or wrong. Load the page again, or enter your key.")
        if not p.may(right):
            raise Stop(403, f"Your role ({p.role}) may not do this. It needs the right to: {iam.RIGHTS[right][0].lower() + iam.RIGHTS[right][1:]}.")
        return p

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX:
            self.close_connection = True
            raise Stop(413, "That is more than 60 MB. Add the most important files only.")
        raw = self.rfile.read(n)
        self.who()                                       # the host is checked before anything is read as data
        try:
            b = json.loads(raw or b"{}")
            if not isinstance(b, dict):
                raise ValueError
        except ValueError:
            raise Stop(400, "The request could not be read.") from None
        return b

    def handle_one(self, fn):
        try:
            fn()
        except Stop as e:
            self.send(e.code, {"error": str(e)})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:                           # a fault here must not take the desk down, and must be said
            if os.environ.get("ENGINES_DEBUG"):
                import traceback
                traceback.print_exc()
            try:
                if self.__dict__.get("streaming"):
                    self.wfile.write((json.dumps({"type": "error", "error": f"The desk stopped at this step ({type(e).__name__})."}) + "\n").encode())
                else:
                    self.send(500, {"error": f"The desk stopped at this step ({type(e).__name__}). Start it again if it happens twice."})
            except OSError:
                pass

    def do_GET(self):
        self.handle_one(self.get)

    def do_POST(self):
        self.handle_one(self.post)

    def do_DELETE(self):
        self.handle_one(self.delete)

    # ---- reading ----
    def get(self):
        u = urlsplit(self.path)
        arg = lambda k: (parse_qs(u.query).get(k) or [""])[0]
        if u.path in FILES:
            self.who()
            f, kind = FILES[u.path]
            if not f.exists():
                return self.send(404, "not here", "text/plain")
            d = f.read_bytes()
            if u.path in PAGES:
                d = d.replace(b"__TOKEN__", b"" if self.sign_in else self.token.encode())
            return self.send(200, d, kind, {"Content-Security-Policy": CSP, "X-Frame-Options": "DENY"} if u.path in PAGES else None)
        p = self.who("read")
        if u.path == "/api/state":
            ai = ai_in_use(self.vault, self.ai)
            return self.send(200, {"version": VERSION, "me": {"name": p.name, "role": p.role, "rights": list(iam.ROLES[p.role])}, "engines": catalogue(), "groups": GROUPS, "modes": [{"name": k, "say": v["say"]} for k, v in MODES.items()], "staff": chart(self.vault),
                                   "ai": state(ai), "libraries": [{"name": k, "for": v, "here": importlib.util.find_spec(k) is not None} for k, v in LIBS.items()], "hosts": [{"host": h, "for": w, "checked": ok} for h, (w, ok) in HOSTS.items()],
                                   "kinds": [{"kind": k, "name": v, "ask": k in board.ASK, "personal": k in board.PERSONAL} for k, v in board.KINDS.items()], "machines": board.MACHINES, "runs": len(self.store.list()), "history": [{k: h[k] for k in ("seconds", "mode", "employees", "ai", "live", "tools", "files")} for h in self.store.history(40)], "tools_ready": sum(tools.attached(t, self.vault)["ready"] for t in tools.catalogue(self.vault) if t.run)})
        if u.path == "/api/status":
            return self.send(200, self.status(p))
        if u.path == "/api/runs":
            return self.send(200, {"runs": self.store.list(arg("ref") or None)})
        if u.path.startswith("/api/runs/"):
            n = u.path.rsplit("/", 1)[1]
            r = self.store.get(int(n.removesuffix(".md"))) if n.removesuffix(".md").isdigit() else None
            if not r:
                raise Stop(404, "This report is not here any more.")
            if n.endswith(".md"):
                self.who("export")
                return self.send(200, markdown(r), "text/markdown")
            return self.send(200, {**r, "id": int(n)})
        if u.path == "/api/tools":
            return self.send(200, self.tool_list(p))
        if u.path == "/api/tools/models":
            self.who("tools")
            t = tools.BY.get(arg("id"))
            if not t or not t.ai:
                raise Stop(404, "This AI is not known.")
            try:
                return self.send(200, {"models": models(t, tools.secrets(t, self.vault))})
            except Exception as e:
                raise Stop(502, f"{t.name} did not give a list of its models ({type(e).__name__}). Write the name of the model by hand.") from None
        if u.path == "/api/ways":
            if arg("kind") not in board.KINDS:
                raise Stop(400, "This kind of detail is not known.")
            return self.send(200, {"ways": board.ways(arg("kind"), self.vault, self.desk, p)})
        if u.path == "/api/boards":
            return self.send(200, {"boards": self.desk.boards()})
        if u.path.startswith("/api/boards/from-run/"):
            r = self.store.get(int(u.path.rsplit("/", 1)[1])) if u.path.rsplit("/", 1)[1].isdigit() else None
            if not r:
                raise Stop(404, "This report is not here any more.")
            return self.send(200, board.from_report(r))
        if u.path.startswith("/api/boards/"):
            b = self.desk.board(int(u.path.rsplit("/", 1)[1])) if u.path.rsplit("/", 1)[1].isdigit() else None
            if not b:
                raise Stop(404, "This board is not here any more.")
            return self.send(200, b)
        if u.path == "/api/people":
            self.who("people")
            return self.send(200, {"people": self.desk.people(), "roles": [{"role": r, "rights": [iam.RIGHTS[x] for x in rs]} for r, rs in iam.ROLES.items()]})
        if u.path == "/api/log":
            return self.send(200, {"log": self.desk.log(300, None if p.may("people") else p.name), "all": p.may("people")})
        raise Stop(404, "Not found.")

    def status(self, p):
        """Where the desk stands: what works now, how fast this computer is, and what was done lately."""
        ai, hist, cat = ai_in_use(self.vault, self.ai), self.store.history(40), [t for t in tools.catalogue(self.vault) if t.run]
        ready = [t for t in cat if tools.attached(t, self.vault)["ready"]]
        tests = [(t, self.vault.about(t.id).get("test")) for t in cat]
        typical = []
        for mode in MODES:                                # the middle of the runs of each kind, whatever else was switched on
            for with_ai in (False, True):
                got = sorted(h["seconds"] for h in hist if h["mode"] == mode and bool(h["ai"]) == with_ai and h["seconds"])
                if got:
                    typical.append({"mode": mode, "ai": with_ai, "seconds": got[len(got) // 2], "runs": len(got), "fastest": got[0], "slowest": got[-1]})
        return {"version": VERSION, "python": sys.version.split()[0], "employees": len(load()), "ai": state(ai), "ai_outside": bool(getattr(ai, "outside", False)),
                "tools": {"of": len(cat), "usable": len(ready), "free": sum(t.free for t in ready), "with_key": sum(not t.free for t in ready), "need_key": len(cat) - len(ready),
                          "tested": sum(bool(x) for _, x in tests), "answered": sum(bool(x and x["ok"]) for _, x in tests), "failed": [{"id": t.id, "name": t.name, "say": x["say"], "at": x["at"]} for t, x in tests if x and not x["ok"]][:20],
                          "used_today": sum(self.desk.used(t.id) for t in cat)},
                "missing": [f"{k} ({v})" for k, v in LIBS.items() if importlib.util.find_spec(k) is None],
                "runs": {"kept": len(self.store.list(n=100000)), "last": hist[:8], "typical": typical},
                "boards": len(self.desk.boards()), "people": len(self.desk.people()) if p.may("people") else None, "sign_in": bool(self.sign_in), "data": str(self.store.path) if p.may("tools") else "", "now": iam.now()}

    def tool_list(self, p):
        out = []
        for t in tools.catalogue(self.vault):
            a, about = tools.attached(t, self.vault), self.vault.about(t.shares or t.id)
            ok, why, left = iam.allowed(t, self.vault, self.desk, p) if t.run else (True, "", 0)
            out.append({"id": t.id, "name": t.name, "group": t.group, "about": t.about, "kinds": [board.KINDS.get(k, k) for k in t.kinds], "fields": list(t.fields), "free": t.free, "checked": t.checked, "checked_say": tools.CHECKED[t.checked], "docs": t.docs, "get_key": t.get_key, "env": t.env, "shares": t.shares, "note": t.note,
                        "staff": list(t.staff), "own_only": t.own_only, "runs": bool(t.run), "ai": bool(t.ai), "local": bool(t.ai and t.ai["local"]), "ready": a["ready"], "has_key": a["has_key"], "hint": a["hint"] if p.may("tools") else "", "shown": a["shown"] if p.may("tools") else {},
                        "limit": int(about.get("limit") or t.limit), "used": self.desk.used(t.id), "role": about.get("role") or "investigator", "off": bool(about.get("off")), "outside_yes": about.get("outside_yes") is True, "allowed": ok, "why": why, "custom": t.id.startswith("my-"), "plan": tools.plan(t), "test": self.vault.about(t.id).get("test")})
        return {"tools": out, "beside": tools.BESIDE, "own": self.vault.setting("own", default=[]), "use_ai": self.vault.setting("use_ai", default=""), "can": p.may("tools"), "owner": p.role == "owner", "roles": [r for r in iam.ORDER if r != "owner"]}

    # ---- changing ----
    def post(self):
        b, path = self.body(), urlsplit(self.path).path
        route = {"/api/run": self.p_run, "/api/ask": self.p_ask, "/api/tools/attach": self.p_attach, "/api/tools/detach": self.p_detach, "/api/tools/test": self.p_test, "/api/tools/custom": self.p_custom, "/api/tools/own": self.p_own, "/api/tools/ai": self.p_ai,
                 "/api/add": self.p_add, "/api/transform": self.p_transform, "/api/board/advise": self.p_advise, "/api/board/ask": self.p_board_ask, "/api/board/export": self.p_export, "/api/board/import": self.p_bring, "/api/tools/check": self.p_check, "/api/tools/import": self.p_import, "/api/boards": self.p_save, "/api/people": self.p_person, "/api/people/change": self.p_change}.get(path)
        if not route:
            raise Stop(404, "Not found.")
        route(b)

    def lines(self):
        """Starts an answer that is sent line by line, and gives the function that sends one."""
        self.send_response(200)
        for k, v in (("Content-Type", "application/x-ndjson; charset=utf-8"), ("Cache-Control", "no-store"), ("Connection", "close"), ("X-Content-Type-Options", "nosniff")):
            self.send_header(k, v)
        self.end_headers()
        self.close_connection = self.streaming = True

        def say(x):
            self.wfile.write((json.dumps(x, ensure_ascii=False) + "\n").encode())
            self.wfile.flush()
        return say

    def p_run(self, b):
        p = self.who("lookup" if b.get("live") or b.get("tools") is True else "work")
        if not busy.acquire(blocking=False):
            raise Stop(409, "A run is already going on. Wait until it is done.")
        try:
            say = self.lines()
            try:
                r = run_request(b, self.store, say, self.ai, self.net, self.vault, self.desk, p, self.fetch, self.cache)
                self.desk.note(p, "ran a case", ref=r["ref"], title=r["title"], mode=r["mode"]["name"], live=r["live"], findings=r["counts"]["findings"], ai=r["ai"]["model"] or "none", hosts=sorted({x[0][0] for x in r["asked_hosts"]}))
                say({"type": "done", "report": r})
            except ValueError as e:
                say({"type": "error", "error": str(e)})
        finally:
            busy.release()

    def p_ask(self, b):
        self.who("read")
        r = self.store.get(int(b["id"])) if str(b.get("id", "")).isdigit() else None
        if not r:
            raise Stop(404, "This report is not here any more.")
        self.send(200, ask(r, str(b.get("question") or "")[:500], ai_in_use(self.vault, self.ai)))

    def tool(self, b, ai_too=True):
        t = tools.find_tool(self.vault, str(b.get("id") or ""))
        if not t or t.ai and not ai_too:
            raise Stop(404, "This tool is not known.")
        return t

    def p_attach(self, b):
        p, t = self.who("tools"), self.tool(b)
        f = {k: str(v) for k, v in (b.get("fields") or {}).items() if k in (*t.fields, "wait") and isinstance(v, (str, int, float))}
        home = tools.BY.get(t.shares, t) if t.shares else t
        if f.get("base") and not re.match(r"https?://[\w.\-\[\]:]+(?:/[^\s]*)?$", f["base"]):
            raise Stop(400, "The address must begin with http:// or https://.")
        if f.get("base", "").startswith("http://") and not tools._near(f["base"]):
            raise Stop(400, "An address outside this computer and network must begin with https://, so that the key is not sent in the open.")
        if b.get("outside_yes") is not None and t.ai:
            if p.role != "owner":
                raise Stop(403, "Only the owner may allow case text to go to an AI outside this computer.")
            self.vault.note(home.id, outside_yes=b["outside_yes"] is True)
        if f:
            self.vault.set(home.id, f, p.name)
        more = {k: v for k, v in (("limit", max(1, min(100_000, int(b["limit"]))) if str(b.get("limit", "")).isdigit() else None), ("role", b.get("role") if b.get("role") in iam.ORDER[:3] else None), ("off", bool(b["off"]) if "off" in b else None)) if v is not None}
        if more:
            self.vault.note(home.id, **more)
        self.desk.note(p, "changed a tool", tool=t.id, fields=sorted(f), **more)                     # which fields changed, never what stands in them
        self.send(200, self.tool_list(p))

    def p_detach(self, b):
        p, t = self.who("tools"), self.tool(b)
        self.vault.drop(tools.BY.get(t.shares, t).id if t.shares else t.id)
        self.desk.note(p, "removed a tool", tool=t.id)
        self.send(200, self.tool_list(p))

    def test(self, t, p):
        """One harmless question to one tool or AI model. Says whether it answered and how long that took, and keeps the result for the status."""
        began, at = time.perf_counter(), iam.now()
        took = lambda: round((time.perf_counter() - began) * 1000)
        if t.ai:
            ai = AI({**os.environ, **from_tool(t, tools.secrets(t, self.vault), self.vault.about(t.id).get("outside_yes") is True)}) if self.ai is None else self.ai
            if not ai.ready:
                r = {"ok": False, "say": ai.why}
            else:
                try:
                    a = ai.ask("You answer only in JSON.", 'Reply with exactly this: {"ok": true}', {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"]}, 60)
                    self.desk.note(p, "tested a tool", tool=t.id, ok=True)
                    r = {"ok": isinstance(a, dict), "say": f"{ai.model} answered in the form that the checks need." if isinstance(a, dict) and a.get("ok") is True else f"{ai.model} answered, but not in the form that was asked for. Its checks may be weak."}
                except NoAI as e:
                    r = {"ok": False, "say": f"No usable answer: {e}"}
        elif not t.kinds:
            return {"ok": tools.attached(t, self.vault)["has_key"], "say": "The key is kept. Test one of the tools that use it.", "ms": 0}
        else:
            kind, asked = t.kinds[0], t
            value = TRY_COIN.get(t.id, TRY.get(kind, "example.com"))
            if t.id.startswith("zap"):
                mine = self.vault.setting("own", default=[])
                value = f"https://{mine[0]}/" if mine else "https://example.com/"
                asked = tools.BY["zap"]
            x = board.by_tool(asked.id, kind, value, vault=self.vault, desk=self.desk, person=p, fetch=self.fetch, cache=None)
            r = {"ok": x["ok"], "say": (f"It answered about {value}: " + x["facts"][0]["text"]) if x["ok"] else x["error"], "why": x.get("why", "")}
        r["ms"] = took()
        self.vault.note(t.id, test={"ok": bool(r["ok"]), "at": at, "ms": r["ms"], "say": str(r["say"])[:200]})
        return r

    def p_test(self, b):
        p, t = self.who("tools"), self.tool(b)
        self.send(200, self.test(t, p))

    def usable(self, p, ids=None):
        """The tools that can be tested now: attached or free, switched on, and not bound to a site of your own."""
        out = []
        for t in tools.catalogue(self.vault):
            if t.run and not t.own_only and (ids is None or t.id in ids) and tools.attached(t, self.vault)["ready"] and iam.allowed(t, self.vault, self.desk, p)[0]:
                if t.id != "zap" or self.vault.setting("own", default=[]):
                    out.append(t)
        return out

    def check_all(self, say, p, todo):
        began, good = time.perf_counter(), 0
        for n, t in enumerate(todo, 1):
            r = self.test(t, p)
            good += bool(r["ok"])
            say({"type": "check", "id": t.id, "name": t.name, "ok": bool(r["ok"]), "say": r["say"], "why": r.get("why", ""), "ms": r["ms"], "done": n, "of": len(todo)})
        return {"ok": good, "failed": len(todo) - good, "ms": round((time.perf_counter() - began) * 1000)}

    def p_check(self, b):
        """One tap: read the keys that stand in .env.local once more, then ask every usable tool one test question."""
        p = self.who("tools")
        settings()
        ids = {str(x) for x in b.get("ids")} if isinstance(b.get("ids"), list) else None
        todo = self.usable(p, ids)
        say = self.lines()
        say({"type": "plan", "of": len(todo), "usual_ms": sum((self.vault.about(t.id).get("test") or {}).get("ms") or 0 for t in todo)})
        end = self.check_all(say, p, todo)
        self.desk.note(p, "tested every usable tool", tools=len(todo), ok=end["ok"], failed=end["failed"])
        say({"type": "done", **end, "state": self.tool_list(p)})

    def p_import(self, b):
        """Keys from any text. A first call (dry) says what was found and for which tool; the second attaches what the person agreed to and tests it."""
        p = self.who("tools")
        rows = tools.detect(b.get("text"), self.vault)
        if b.get("dry", True):
            return self.send(200, {"found": [{k: v for k, v in r.items() if k != "_key"} for r in rows], "choices": [{"id": t.id, "name": t.name} for t in tools.TOOLS if "key" in t.fields and not t.shares]})
        pick, done = b.get("pick") if isinstance(b.get("pick"), dict) else {}, []
        for r in rows:
            name = str(pick.get(str(r["n"]), r["tool"] or ""))
            t = tools.BY.get(name)
            if not t or "key" not in t.fields:
                continue
            self.vault.set(t.shares or t.id, {"key": r["_key"]}, p.name)
            done.append(t)
        self.desk.note(p, "attached keys found in a text", tools=[t.id for t in done], left_out=len(rows) - len(done))
        say = self.lines()
        say({"type": "attached", "tools": [{"id": t.id, "name": t.name} for t in done], "left_out": len(rows) - len(done)})
        mine = {t.shares or t.id for t in done}
        todo = [t for t in self.usable(p) if (t.shares or t.id) in mine] if b.get("test", True) else []
        say({"type": "plan", "of": len(todo), "usual_ms": 0})
        end = self.check_all(say, p, todo)
        say({"type": "done", **end, "state": self.tool_list(p)})

    def p_custom(self, b):
        p = self.who("tools")
        name, base = " ".join(str(b.get("name") or "").split())[:60], str(b.get("base") or "").strip().rstrip("/")
        kinds = [k for k in b.get("kinds") or [] if k in board.ASK]
        path = str(b.get("path") or "").strip()
        if not name or not kinds or not re.match(r"https?://[\w.\-\[\]:]+(?:/[^\s]*)?$", base) or not path.startswith("/") or "{value}" not in path or b.get("auth") not in ("header", "bearer", "query", "none"):
            raise Stop(400, "Give a name, an address that begins with https://, a path that begins with / and holds {value}, at least one kind of detail, and where the key goes.")
        if base.startswith("http://") and not tools._near(base):
            raise Stop(400, "An address outside this computer and network must begin with https://.")
        i = "my-" + (re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40] or "tool")
        self.vault.set(i, {"base": base, **({"key": str(b["key"])} if b.get("key") else {})}, p.name)
        self.vault.note(i, custom={"name": name, "about": " ".join(str(b.get("about") or "").split())[:200], "kinds": kinds, "path": path[:300], "auth": b["auth"], "auth_name": re.sub(r"[^\w-]", "", str(b.get("auth_name") or "Authorization"))[:60]})
        self.desk.note(p, "added a tool of their own", tool=i, host=urlsplit(base).hostname, kinds=kinds)
        self.send(200, self.tool_list(p))

    def p_own(self, b):
        p = self.who("tools")
        hosts = sorted({h for h in (re.sub(r"^\w+://", "", str(x)).split("/")[0].split(":")[0].lower().strip(". ") for x in b.get("hosts") or []) if re.fullmatch(r"[a-z0-9.-]{3,200}", h) and "." in h})[:100]
        self.vault.setting("own", hosts)
        self.desk.note(p, "changed the list of own systems", hosts=hosts)
        self.send(200, self.tool_list(p))

    def p_ai(self, b):
        p = self.who("tools")
        name = str(b.get("id") or "")
        t = tools.BY.get(name)
        if name and (not t or not t.ai or not tools.attached(t, self.vault)["ready"]):
            raise Stop(400, "Attach this AI first: it needs a model, and a key unless it runs on this computer.")
        if t and not t.ai["local"] and t.ai["kind"] != "ollama" and self.vault.about(name).get("outside_yes") is not True:
            raise Stop(400, "This AI is outside your computer. The owner has to allow case text to go there first, with the tick on its card.")
        self.vault.setting("use_ai", name)
        self.desk.note(p, "chose the AI for checks", ai=name or "the free model on this computer")
        self.send(200, self.tool_list(p))

    def p_add(self, b):
        self.who("work")
        got = board.recognise(b.get("text"), str(b.get("kind") or ""))
        self.send(200, {"nodes": [{"id": board.nid(k, v), "kind": k, "value": v, "label": v, "shown": shown} for k, v, shown in got]})

    def p_transform(self, b):
        p = self.who("work")
        kind, value, live = str(b.get("kind") or ""), str(b.get("value") or "")[:600], bool(b.get("live"))
        got = board.recognise(value, kind)
        if kind not in board.ASK or not got:
            raise Stop(400, "This detail could not be read as its kind, so nothing can be asked about it.")
        value = got[0][1]
        runs = [str(x) for x in b.get("run") or []][:40]
        if live and not p.may("lookup"):
            raise Stop(403, "Your role may not ask public sources. Switch them off, or ask a lead.")
        say = self.lines()
        past = self.store.past()
        for name in runs:
            began = time.perf_counter()
            if name == "PARTS":
                r = {"ok": True, "status": "ran", "error": "", **board.parts(kind, value), "type": "code", "name": "Take it apart"}
            elif name == "TEAM":
                r = {**board.by_team(kind, value, live=live, net=self.net, past=past), "type": "code", "name": "The whole team"}
            elif tools.find_tool(self.vault, name):
                r = {**board.by_tool(name, kind, value, vault=self.vault, desk=self.desk, person=p, own=bool(b.get("own")), sure=bool(b.get("sure")), fetch=self.fetch, cache=self.cache), "type": "tool", "name": tools.find_tool(self.vault, name).name}
            else:
                r = {**board.by_employee(name, kind, value, live=live, net=self.net, past=past), "type": "employee", "name": name}
            if r.get("ok") and r.get("asked") and r["type"] != "tool":
                self.desk.note(p, "asked public sources", by=name, kind=kind, value=value, hosts=r["asked"])
            say({**r, "type": "result", "sort": r["type"], "id": name, "at": iam.now(), "ms": round((time.perf_counter() - began) * 1000)})
        say({"type": "done"})

    def p_advise(self, b):
        p = self.who("read")
        self.send(200, board.advise(b.get("board") or {}, self.vault, self.desk, p))

    def p_board_ask(self, b):
        self.who("read")
        bd = b.get("board") or {}
        facts = [{"id": f"N{i + 1}.{j + 1}", "text": f"{n.get('label')}: {f.get('text')}", "quote": str(n.get("value") or ""), "grade": f.get("grade") if f.get("grade") in ("confirmed", "probable", "possible") else "possible", "level": int(f.get("level") or 0), "type": str(f.get("type") or "claim"), "state": "partly supported"} for i, n in enumerate(bd.get("nodes") or []) for j, f in enumerate((n.get("facts") or [])[:20]) if isinstance(f, dict) and f.get("text")]
        self.send(200, ask({"findings": facts[:1500]}, str(b.get("question") or "")[:500], ai_in_use(self.vault, self.ai)))

    def p_export(self, b):
        p = self.who("export")
        bd, form = {"nodes": [n for n in (b.get("board") or {}).get("nodes") or [] if isinstance(n, dict) and n.get("kind") in board.KINDS and n.get("id")], "edges": [e for e in (b.get("board") or {}).get("edges") or [] if isinstance(e, dict)]}, str(b.get("format") or "")
        if form == "tables":
            data, names = board.to_tables(bd)
            out = {"name": "board-tables.zip", "type": "application/zip", "data": board.b64(data), "say": f"{len(names) - 1} tables and a note on how to import them."}
        elif form == "graphml":
            out = {"name": "board.graphml", "type": "application/xml", "text": board.to_graphml(bd)}
        elif form == "stix":
            out = {"name": "board.stix.json", "type": "application/json", "text": board.to_stix(bd)}
        else:
            raise Stop(400, "This form is not known.")
        self.desk.note(p, "took a board out", format=form, details=len(bd["nodes"]))
        self.send(200, out)

    def p_bring(self, b):
        p = self.who("work")
        try:
            data = base64.b64decode(str(b.get("data") or ""), validate=True)
            out = board.bring_in(str(b.get("name") or "file"), data)
        except (binascii.Error, ValueError, KeyError, zipfile.BadZipFile, ElementTree.ParseError) as e:
            raise Stop(400, f"This file could not be read ({str(e)[:120] or type(e).__name__}).") from None
        self.desk.note(p, "brought a file onto a board", name=str(b.get("name"))[:120], details=len(out["nodes"]))
        self.send(200, out)

    def p_save(self, b):
        p = self.who("work")
        data = b.get("data") if isinstance(b.get("data"), dict) else {}
        try:
            i = self.desk.save(int(b["id"]) if str(b.get("id", "")).isdigit() else 0, b.get("name"), {"nodes": data.get("nodes") or [], "edges": data.get("edges") or [], "log": (data.get("log") or [])[-400:]}, p.name)
        except ValueError as e:
            raise Stop(400, str(e)) from None
        self.send(200, {"id": i, "boards": self.desk.boards()})

    def p_person(self, b):
        p = self.who("people")
        try:
            i, key = self.desk.add(b.get("name"), str(b.get("role") or ""), p.name)
        except ValueError as e:
            raise Stop(400, str(e)) from None
        self.desk.note(p, "added a person", name=str(b.get("name"))[:80], role=b.get("role"))
        self.send(200, {"id": i, "key": key, "people": self.desk.people()})

    def p_change(self, b):
        p = self.who("people")
        try:
            n = self.desk.change(int(b.get("id") or 0), role=b.get("role"), off=b.get("off"))
        except ValueError as e:
            raise Stop(400, str(e)) from None
        self.desk.note(p, "changed a person", id=b.get("id"), role=b.get("role"), off=b.get("off"))
        self.send(200, {"changed": n, "people": self.desk.people()})

    def delete(self):
        self.who()
        path = urlsplit(self.path).path
        p = self.who("delete")
        n = path.rsplit("/", 1)[1]
        if path.startswith("/api/runs/"):
            d = self.store.drop(int(n)) if n.isdigit() else 0
        elif path.startswith("/api/boards/"):
            d = self.desk.drop(int(n)) if n.isdigit() else 0
        else:
            raise Stop(404, "Not found.")
        self.desk.note(p, "deleted", thing=path.split("/")[2], id=n, found=bool(d))
        self.send(200, {"deleted": d})


def make(port=8140, store=None, ai=None, net=None, vault=None, fetch=None):
    s = store or Store()
    h = type("H", (Handler,), {"store": s, "token": token_of(s.path), "port": port, "ai": ai, "net": net, "desk": iam.Desk(s.path), "vault": vault or Vault(s.path), "cache": tools.Cache(s.path) if fetch is None else None, "fetch": fetch, "sign_in": os.environ.get("ENGINES_SIGN_IN", "").lower() in ("1", "on", "yes", "true")})
    load()
    return ThreadingHTTPServer(("127.0.0.1", port), h)


def settings():
    """Takes over where Ollama listens, and keys of tools, from the site's own settings, when nothing else is set."""
    f = Path(__file__).resolve().parents[2] / ".env.local"
    names = {"OLLAMA_HOST", "OLLAMA_MODEL", "ENGINES_TOKEN", "ENGINES_PORT", "ENGINES_SIGN_IN", *(t.env for t in tools.TOOLS if t.env)}
    for ln in f.read_text("utf-8", "replace").splitlines() if f.is_file() else []:
        k, _, v = ln.partition("=")
        v = v.strip().strip("\"'")
        if k.strip() in names and v and v != "auto":
            os.environ.setdefault(k.strip(), v)


def main(port=None, browser=True):
    settings()
    port = port or int(os.environ.get("ENGINES_PORT") or 8140)
    try:
        s = make(port)
    except OSError:
        print(f"Port {port} is in use. The desk may already be running: http://127.0.0.1:{port}")
        return 1
    ai, v = ai_in_use(s.RequestHandlerClass.vault), s.RequestHandlerClass.vault
    n = sum(tools.attached(t, v)["ready"] for t in tools.catalogue(v) if t.run)
    print(f"\n  {len(load())} AI employees are ready: http://127.0.0.1:{port}\n    Board   http://127.0.0.1:{port}/board\n    Tools   http://127.0.0.1:{port}/tools   ({n} usable now)\n  AI check: {ai.model + ' (' + ai.label + ')' if ai.ready else ai.why}\n  Only this computer can open the pages. Press Ctrl+C to stop.\n", flush=True)
    if browser:
        import webbrowser
        threading.Timer(.6, webbrowser.open, (f"http://127.0.0.1:{port}",)).start()
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped.")
    return 0
