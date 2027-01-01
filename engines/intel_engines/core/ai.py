"""The AI behind the engines. By default a free model on this computer (Ollama). Any server that speaks the common chat format works too.

ENGINES_AI       ollama, server or off. Left unset: Ollama when it answers
OLLAMA_HOST      where Ollama listens (127.0.0.1:11434)
OLLAMA_MODEL     a model by name. Left unset, the best one that is downloaded and fits is taken
AI_BASE_URL, AI_API_KEY, AI_MODEL   a server with /chat/completions
AI_KIND=anthropic                   the server speaks the Messages form of Anthropic instead
AI_CLOUD_YES=1   needed before case text goes to a server that is not on this computer or in this network
An AI that was attached on the tools page is passed in through the same names (see from_tool)."""
import ipaddress
import json
import os
import re
import urllib.error
import urllib.request
from urllib.parse import urlsplit

# Families that follow a JSON form well, best first. Only used to choose among the models that are already there.
LIKED = ["qwen3", "gemma3", "gemma4", "llama3.3", "llama3.1", "mistral-small", "qwen2.5", "phi4", "mistral", "llama3.2", "gemma2", "deepseek-r1"]
NOT_CHAT = re.compile(r"embed|bge|minilm|rerank|vision-only|ocr|whisper|guard", re.I)


class NoAI(Exception):
    pass


def _near(url):
    h = urlsplit(url).hostname or ""
    if h in ("localhost", "host.docker.internal") or h.endswith((".local", ".localhost", ".internal")):
        return True
    try:
        ip = ipaddress.ip_address(h)
        return ip.is_loopback or ip.is_private
    except ValueError:
        return False


def _post(url, body, headers=None, timeout=180):
    r = urllib.request.Request(url, json.dumps(body).encode() if body is not None else None, {"Content-Type": "application/json", **(headers or {})})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({})) if _near(url) else urllib.request.build_opener()
    with opener.open(r, timeout=timeout) as x:
        return json.loads(x.read())


def pull_json(text):
    """The first JSON object or list in an answer, without the thinking part."""
    text = re.sub(r"(?s)<think>.*?</think>", "", text or "")
    for a, b in (("{", "}"), ("[", "]")):
        i, j = text.find(a), text.rfind(b)
        if 0 <= i < j:
            try:
                return json.loads(text[i:j + 1])
            except ValueError:
                continue
    raise ValueError("no JSON in the answer")


class AI:
    def __init__(self, env=None, ask=None, post=None):
        self.env, self.ask_, self.model, self.kind, self.why, self.calls, self.failed, self.post_ = env or os.environ, ask, None, None, "", 0, 0, post
        if ask:
            self.kind, self.model = "test", "stand-in"
            return
        want = (self.env.get("ENGINES_AI") or "").lower()
        if want == "off":
            self.why = "The AI is switched off."
            return
        base = (self.env.get("AI_BASE_URL") or "").rstrip("/")
        if want == "server" or base and want != "ollama":
            if not base or not self.env.get("AI_MODEL"):
                self.why = "Set AI_BASE_URL and AI_MODEL."
            elif not _near(base) and self.env.get("AI_CLOUD_YES") != "1":
                self.why = "This AI is outside your network. Case text goes there only after you allow it: tick the box on the tools page, or set AI_CLOUD_YES=1."
            else:
                self.kind, self.base, self.model = "server", base, self.env["AI_MODEL"]
            return
        host = (self.env.get("OLLAMA_HOST") or "127.0.0.1:11434").strip().replace("0.0.0.0", "127.0.0.1")
        self.base = (host if "://" in host else "http://" + host).rstrip("/")
        if urlsplit(self.base).port is None and "://" not in host:
            self.base += ":11434"
        if not _near(self.base) and self.env.get("AI_CLOUD_YES") != "1":
            self.why = "This Ollama is outside your network. Case text goes there only after you set AI_CLOUD_YES=1."
            return
        try:
            tags = _post(self.base + "/api/tags", None, timeout=3).get("models", [])
        except Exception:
            self.why = "No AI answers on this computer. Install Ollama and download a model, for example: ollama pull qwen3:4b"
            return
        self.kind, self.model = "ollama", self.env.get("OLLAMA_MODEL") or self.choose(tags)
        if not self.model:
            self.kind, self.why = None, "Ollama is there, but no model is downloaded. Run: ollama pull qwen3:4b"

    @staticmethod
    def memory():
        try:
            return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
        except (ValueError, OSError, AttributeError):
            try:
                import ctypes

                class M(ctypes.Structure):
                    _fields_ = [("n", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in ("total", "avail", "tp", "ap", "tv", "av", "x")]
                m = M()
                m.n = ctypes.sizeof(M)
                ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
                return m.total
            except Exception:
                return 8 * 2 ** 30

    def choose(self, tags):
        """The largest liked model that fits in about 60% of the memory. Models that run in the cloud are left out."""
        room = self.memory() * .6
        ok = [t for t in tags if not NOT_CHAT.search(t.get("name", "")) and "cloud" not in t.get("name", "") and not t.get("remote_host")]

        def rank(t):
            n = t["name"].split("/")[-1].lower()
            fam = next((i for i, f in enumerate(LIKED) if n.startswith(f)), len(LIKED))
            return (t.get("size", 0) <= room, -(fam // 3), t.get("size", 0) if t.get("size", 0) <= room else -t.get("size", 0))
        return max(ok, key=rank)["name"] if ok else None

    def server(self, system, prompt, schema, tokens):
        """A server that speaks the common chat form, or the form of Anthropic. Not every one knows every setting,
        so a setting that is turned down is left out the next time."""
        key, form = self.env.get("AI_API_KEY"), self.__dict__.setdefault("form", 0)
        told = system + " Answer with one JSON object of this form and nothing else: " + json.dumps(schema)
        if self.env.get("AI_KIND") == "anthropic":
            r = self.send(self.base + "/messages", {"model": self.model, "max_tokens": tokens, "system": told, "messages": [{"role": "user", "content": prompt}]}, {"x-api-key": key or "", "anthropic-version": "2023-06-01"})
            return pull_json("".join(b.get("text", "") for b in r.get("content", []) if isinstance(b, dict) and b.get("type") == "text"))
        forms = [{"type": "json_schema", "json_schema": {"name": "answer", "schema": schema}}, {"type": "json_object"}, None]
        for _ in range(5):
            f = forms[min(form, 2)]
            body = {"model": self.model, "messages": [{"role": "system", "content": system if form == 0 else told}, {"role": "user", "content": prompt}], **({} if self.__dict__.get("no_temp") else {"temperature": 0}), ("max_completion_tokens" if self.__dict__.get("new_tokens") else "max_tokens"): tokens, **({"response_format": f} if f else {})}
            try:
                r = self.send(self.base + "/chat/completions", body, {"Authorization": f"Bearer {key}"} if key else None)
                return pull_json(r["choices"][0]["message"]["content"])
            except urllib.error.HTTPError as e:
                if e.code not in (400, 404, 422):
                    raise
                said = e.read(4000).decode("utf-8", "replace").lower()
                if "temperature" in said and not self.__dict__.get("no_temp"):
                    self.no_temp = True
                elif "max_tokens" in said and not self.__dict__.get("new_tokens"):
                    self.new_tokens = True
                elif form < 2:
                    form = self.form = form + 1
                else:
                    raise
        raise ValueError("the server turned every form of the question down")

    def send(self, url, body, headers):
        try:
            return (self.post_ or _post)(url, body, headers)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                self.failed += 1
                raise NoAI("The AI service did not accept the key.") from None
            if e.code == 429:
                self.failed += 1
                raise NoAI("The AI service says its limit is reached. Try again later.") from None
            raise

    @property
    def ready(self):
        return bool(self.kind)

    @property
    def label(self):
        return {"ollama": "on this computer", "server": "your own server" if self.kind == "server" and _near(self.base) else "an outside server", "test": "a stand-in"}.get(self.kind, "none")

    @property
    def outside(self):
        return self.kind == "server" and not _near(self.base)

    def ask(self, system, prompt, schema, tokens=1400):
        """One question, one JSON answer that fits the schema. One second try, then NoAI."""
        if not self.kind:
            raise NoAI(self.why)
        last = ""
        for turn in range(2):
            self.calls += 1
            try:
                if self.kind == "test":
                    a = self.ask_(system, prompt, schema)
                    return a if isinstance(a, (dict, list)) else pull_json(a)
                msgs = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
                if self.kind == "ollama":
                    r = _post(self.base + "/api/chat", {"model": self.model, "messages": msgs, "stream": False, "format": schema, **({} if turn else {"think": False}), "keep_alive": "15m", "options": {"temperature": 0, "num_ctx": 8192, "num_predict": tokens}})
                    return pull_json(r["message"]["content"])
                return self.server(system, prompt, schema, tokens)
            except NoAI:
                raise
            except Exception as e:
                last = f"{type(e).__name__}: {str(e)[:120]}"
        self.failed += 1
        raise NoAI(last)


def from_tool(tool, fields, yes_outside=False):
    """The settings for an AI that was attached on the tools page."""
    if tool.ai["kind"] == "ollama":
        return {"ENGINES_AI": "ollama", **({"OLLAMA_MODEL": fields["model"]} if fields.get("model") else {})}
    return {"ENGINES_AI": "server", "AI_BASE_URL": fields.get("base") or tool.ai["base"], "AI_API_KEY": fields.get("key", ""), "AI_MODEL": fields.get("model", ""), "AI_KIND": tool.ai["kind"], "AI_CLOUD_YES": "1" if yes_outside else "", "AI_NAME": tool.name}


def models(tool, fields):
    """The names of the models that an attached AI offers, so that nobody has to guess one."""
    base, key = (fields.get("base") or tool.ai["base"] or "").rstrip("/"), fields.get("key", "")
    if tool.ai["kind"] == "ollama":
        base = AI({}).__dict__.get("base", "http://127.0.0.1:11434")
        return sorted(t.get("name", "") for t in _post(base + "/api/tags", None, timeout=4).get("models", []) if not NOT_CHAT.search(t.get("name", "")))
    head = {"x-api-key": key, "anthropic-version": "2023-06-01"} if tool.ai["kind"] == "anthropic" else {"Authorization": f"Bearer {key}"} if key else {}
    r = urllib.request.Request(base + "/models", headers={"Accept": "application/json", **head})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({})) if _near(base) else urllib.request.build_opener()
    with opener.open(r, timeout=12) as x:
        d = json.loads(x.read(4_000_000))
    return sorted({str(m.get("id") or m.get("name") or "") for m in (d.get("data") or d.get("models") or []) if isinstance(m, dict)} - {""})[:400]


def state(ai):
    return {"ready": ai.ready, "model": ai.model, "where": ai.label, "why": ai.why, "calls": ai.calls, "failed": ai.failed}
