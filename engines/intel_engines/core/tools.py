"""Tools from outside that an employee can ask about one identifier: Shodan, Censys, VirusTotal, abuse.ch, a ZAP on this computer, and more.
A tool is asked only when a person attached it and asks for it, and only the one identifier goes out: no story, no file, no name.
Every answer is read by code into short sentences that begin with who says so, because what a service says is a claim and not a fact.
Nothing here scans, crawls or tests a system of somebody else."""
import base64
import hashlib
import ipaddress
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from .ai import _near
from .store import HOME
from .text import count, cut, day, listing

UA = "fraud-intelligence-engines/1.2 (research)"
BOTH, ASKED, MEMORY = "both", "request", "memory"       # how far a tool was compared with its own documents on 27 December 2026
CHECKED = {BOTH: "Request and answer were compared with its documents.", ASKED: "The request was compared with its documents. The answer is read with care.", MEMORY: "Written from memory of its documents. Try it once before you rely on it."}
q = lambda s: urllib.parse.quote(str(s), safe="")


class ToolError(Exception):
    """why: key (not attached or not accepted), limit, down, scope, kind."""
    def __init__(self, why, text):
        super().__init__(text)
        self.why = why


@dataclass
class Hit:
    text: str
    level: int = 0                                   # 0 information, 1 look at this, 2 important
    nodes: list = field(default_factory=list)        # (kind, value, how it is connected)
    props: dict = field(default_factory=dict)        # small details for the side panel
    link: tuple = ()                                 # (label, address) for a person to open


@dataclass
class Tool:
    id: str
    name: str
    group: str
    about: str
    kinds: tuple = ()
    run: object = None
    hosts: tuple = ()                                # the only hosts it may talk to
    fields: tuple = ("key",)                         # what a person enters: key, secret, base, org, model, more
    free: bool = False                               # answers without a key
    checked: str = MEMORY
    docs: str = ""
    get_key: str = ""                                # where a person gets a key
    env: str = ""                                    # a key may also stand in .env.local under this name
    shares: str = ""                                 # uses the key of this other tool
    staff: tuple = ()                                # the employees who use it
    own_only: bool = False                           # works only on sites in the list of own systems
    limit: int = 200                                 # questions a day unless the owner sets another number
    ai: dict = None                                  # for AI models: how they are spoken to
    note: str = ""


# What a key costs, as far as known when this was written. Plans change: the provider's own page decides.
NO_KEY, ACCOUNT, PAID, YOURS = "Needs no key.", "A free account gives a key, as far as known. Check its page.", "Needs a paid plan, as far as known. Check its page.", "You run it yourself, so the key comes from your own installation."
PAID_ONLY = {"hibp"}


class Cache:
    """Answers of the last day, so that a paid tool is not asked twice for the same thing."""
    def __init__(self, folder=None):
        self.folder = Path(folder or HOME) / "answers"

    def spot(self, key):
        return self.folder / (hashlib.sha256(key.encode()).hexdigest()[:40] + ".txt")

    def get(self, key, days=1):
        f = self.spot(key)
        try:
            return f.read_text("utf-8") if time.time() - f.stat().st_mtime < days * 86400 else None
        except OSError:
            return None

    def put(self, key, text):
        try:
            self.folder.mkdir(parents=True, exist_ok=True)
            self.spot(key).write_text(text, "utf-8")
        except OSError:
            pass


def http(method, url, headers, body):
    """(status, text). Follows no redirect to another host."""
    host = urllib.parse.urlsplit(url).hostname

    class Same(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            if urllib.parse.urlsplit(newurl).hostname != host:
                raise urllib.error.URLError("redirect to another host")
            return super().redirect_request(req, fp, code, msg, hdrs, newurl)
    r = urllib.request.Request(url, data=body, method=method, headers=headers)
    opener = urllib.request.build_opener(Same, *([urllib.request.ProxyHandler({})] if _near(url) else []))
    try:
        with opener.open(r, timeout=25) as x:
            return x.status, x.read(6_000_000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read(20_000).decode("utf-8", "replace")


class Ctx:
    def __init__(self, tool, secrets, fetch=None, cache=None):
        self.tool, self.s, self.fetch, self.cache, self.asked = tool, secrets, fetch or http, cache, []
        self.key = secrets.get("key", "")

    @property
    def base(self):
        b = (self.s.get("base") or "").rstrip("/")
        if "base" in self.tool.fields and not b:
            raise ToolError("key", f"Enter the address of your {self.tool.name}.")
        return b

    def call(self, method, url, *, params=None, headers=None, data=None, form=None, raw=False, days=1, none=(404,)):
        """The answer as data, or None when the tool says it knows nothing of this."""
        if params:
            url += ("&" if "?" in url else "?") + urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
        u = urllib.parse.urlsplit(url)
        own = urllib.parse.urlsplit(self.s.get("base") or "").hostname if "base" in self.tool.fields else None
        if u.hostname not in self.tool.hosts and u.hostname != own or u.scheme != "https" and not _near(url):
            raise ToolError("down", f"{u.hostname} is not an address of {self.tool.name}.")
        body = json.dumps(data).encode() if data is not None else urllib.parse.urlencode(form).encode() if form else None
        head = {"User-Agent": UA, "Accept": "application/json", **({"Content-Type": "application/json"} if data is not None else {"Content-Type": "application/x-www-form-urlencoded"} if form else {}), **(headers or {})}
        key = f"{self.tool.id}|{method}|{url}|{(body or b'').decode()}"
        text = self.cache.get(key, days) if self.cache and days else None
        if text is None:
            try:
                code, text = self.fetch(method, url, head, body)
            except ToolError:
                raise
            except Exception as e:
                self.asked.append((u.hostname, "not reached"))
                raise ToolError("down", f"{u.hostname} could not be reached ({type(e).__name__}).") from None
            self.asked.append((u.hostname, "asked" if code < 400 else f"answered {code}"))
            if code in none:
                return None
            if code in (401, 403):
                raise ToolError("key", f"{self.tool.name} did not accept the key." if self.key else f"{self.tool.name} wants a key for this.")
            if code in (402, 429):
                raise ToolError("limit", f"{self.tool.name} says the limit of your plan is reached. Try again later.")
            if code >= 400:
                raise ToolError("down", f"{self.tool.name} answered with an error ({code}).")
            if self.cache and days:
                self.cache.put(key, text)
        else:
            self.asked.append((u.hostname, "from the store"))
        if raw:
            return text
        try:
            return json.loads(text)
        except ValueError:
            raise ToolError("down", f"{self.tool.name} sent something that is not readable.") from None

    def get(self, url, **k):
        return self.call("GET", url, **k)

    def post(self, url, **k):
        return self.call("POST", url, **k)


# ---- Small helpers for reading answers ----
def g(d, *path, default=None):
    for p in path:
        d = d.get(p) if isinstance(d, dict) else d[p] if isinstance(d, list) and isinstance(p, int) and -len(d) <= p < len(d) else None
        if d is None:
            return default
    return d


def when(v):
    """A day from seconds since 1970, or from a date written out."""
    try:
        if isinstance(v, (int, float)) or str(v).isdigit():
            return day(datetime.fromtimestamp(int(v) / (1000 if int(v) > 2e11 else 1), timezone.utc))
        m = re.match(r"(\d{4})-(\d\d)-(\d\d)", str(v))
        return day(datetime(int(m[1]), int(m[2]), int(m[3]))) if m else ""
    except (ValueError, OverflowError, OSError):
        return ""


HOSTNAME = re.compile(r"(?=.{4,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,23}", re.I)


def node(kind, value, how):
    """A clean (kind, value, relation), or None when the value is not what it claims to be."""
    v = str(value or "").strip()
    try:
        if kind == "ip":
            v = str(ipaddress.ip_address(v))
        elif kind == "domain":
            v = v.lower().rstrip(".").removeprefix("*.").removeprefix("www.")
            if not HOSTNAME.fullmatch(v):
                return None
        elif kind == "hash":
            v = v.lower()
            if not re.fullmatch(r"[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64}", v):
                return None
        elif kind == "cve":
            v = v.upper()
            if not re.fullmatch(r"CVE-\d{4}-\d{4,7}", v):
                return None
        elif kind == "asn":
            v = "AS" + re.sub(r"\D", "", v)
            if v == "AS":
                return None
        elif kind == "url" and not re.match(r"https?://", v, re.I):
            return None
    except ValueError:
        return None
    return (kind, cut(v, 300), how) if v else None


def nodes(kind, values, how, most=25):
    seen, out = set(), []
    for v in values or []:
        n = node(kind, v, how)
        if n and n[1] not in seen:
            seen.add(n[1])
            out.append(n)
    return out[:most]


RISKY = {21: "FTP", 23: "Telnet", 445: "Windows file sharing", 502: "Modbus for machines", 1883: "MQTT", 2375: "Docker without a lock", 3306: "MySQL", 3389: "remote desktop", 5432: "PostgreSQL", 5900: "VNC", 6379: "Redis", 9200: "Elasticsearch", 11211: "memcached", 27017: "MongoDB"}
TAGS = {"vpn": "a VPN exit", "proxy": "a proxy", "tor": "a Tor node", "cdn": "part of a delivery network that many sites share", "cloud": "a rented cloud server", "honeypot": "a trap set up by researchers", "c2": "a control server of malware", "compromised": "taken over by someone", "malware": "linked to malware", "self-signed": "using a certificate it signed itself", "eol-os": "running an operating system that gets no more repairs", "eol-product": "running software that gets no more repairs", "database": "a database open to the internet", "iot": "a small connected device", "ics": "industrial control equipment", "scanner": "a machine that scans the internet"}


def verdict(name, v, stats):
    """One sentence for a count of scanners, as VirusTotal gives it."""
    bad, odd, n = int(stats.get("malicious", 0)), int(stats.get("suspicious", 0)), sum(int(x) for x in stats.values() if isinstance(x, (int, float)))
    if bad + odd == 0:
        return Hit(f"{name}: none of {n} scanners marks {cut(v, 80)}. That is no proof that it is safe, new sites are often unknown.", 0)
    return Hit(f"{name}: {bad} of {n} scanners call {cut(v, 80)} harmful" + (f" and {odd} call it suspicious." if odd else "."), 2 if bad >= 3 else 1, props={"harmful by": f"{bad} of {n}"})


def ports(name, v, ps):
    ps = sorted({int(p) for p in ps if str(p).isdigit()})
    if not ps:
        return []
    out = [Hit(f"{name} has seen {count(len(ps), 'open port')} on {v}: {listing(ps, 12)}.", 0, props={"open ports": ", ".join(map(str, ps[:40]))})]
    risky = [p for p in ps if p in RISKY]
    if risky:
        out.append(Hit(f"{name}: open on {v} and often misused: {listing([f'{p} ({RISKY[p]})' for p in risky], 5)}.", 1))
    return out


# ---- Hosts as the internet sees them ----
def internetdb(c, k, v):
    d = c.get(f"https://internetdb.shodan.io/{q(v)}")
    if not d or "ip" not in d:
        return []
    out = ports("Shodan", v, d.get("ports") or [])
    names = nodes("domain", d.get("hostnames"), "has the name")
    if names:
        out.append(Hit(f"Shodan knows {count(len(names), 'name')} for {v}: {listing([n[1] for n in names], 5)}.", 0, names))
    tags = [TAGS[t] for t in d.get("tags") or [] if TAGS.get(t)]
    if tags:
        out.append(Hit(f"Shodan marks {v} as {listing(tags, 4)}.", 2 if {"c2", "compromised", "malware"} & set(d.get("tags") or []) else 1, props={"marks": ", ".join(d["tags"])}))
    cves = nodes("cve", d.get("vulns"), "may be affected by", 12)
    if cves:
        out.append(Hit(f"Shodan: the software versions seen on {v} have {count(len(d['vulns']), 'known weakness', 'known weaknesses')}, for example {listing([n[1] for n in cves], 3)}. This comes from version numbers. Nobody tested it.", 1, cves))
    return out


def shodan(c, k, v):
    if k == "domain":
        d = c.get(f"https://api.shodan.io/dns/domain/{q(v)}", params={"key": c.key})
        if not d:
            return []
        sub = nodes("domain", [f"{s}.{v}" for s in d.get("subdomains") or [] if s and s != "www"], "is a name under", 30)
        ips = nodes("ip", [r.get("value") for r in d.get("data") or [] if r.get("type") in ("A", "AAAA") and not r.get("subdomain")], "points to", 8)
        out = [Hit(f"Shodan knows {count(len(d.get('subdomains') or []), 'name')} under {v}" + (f", for example {listing([n[1] for n in sub], 5)}." if sub else "."), 0, sub + ips)] if sub or ips else []
        return out
    d = c.get(f"https://api.shodan.io/shodan/host/{q(v)}", params={"key": c.key, "minify": "true"})
    if not d:
        return []
    out = ports("Shodan", v, d.get("ports") or [])
    who = d.get("org") or d.get("isp")
    if who:
        out.append(Hit(f"Shodan: {v} belongs to the network of {who}" + (f" in {d['country_name']}" if d.get("country_name") else "") + ".", 0, [n for n in [node("asn", d.get("asn"), "is in the network"), node("org", who, "is run by")] if n], {"network": who, "country": d.get("country_name") or d.get("country_code") or ""}))
    names = nodes("domain", (d.get("hostnames") or []) + (d.get("domains") or []), "has the name", 15)
    if names:
        out.append(Hit(f"Shodan knows {count(len(names), 'name')} for {v}: {listing([n[1] for n in names], 5)}.", 0, names))
    tags = [TAGS[t] for t in d.get("tags") or [] if TAGS.get(t)]
    if tags:
        out.append(Hit(f"Shodan marks {v} as {listing(tags, 4)}.", 1))
    cves = nodes("cve", d.get("vulns"), "may be affected by", 12)
    if cves:
        out.append(Hit(f"Shodan lists {count(len(d['vulns']), 'known weakness', 'known weaknesses')} for the software on {v}, for example {listing([n[1] for n in cves], 3)}. This comes from version numbers. Nobody tested it.", 1, cves))
    if d.get("last_update"):
        out.append(Hit(f"Shodan last looked at {v} on {when(d['last_update'])}. Older data may no longer be true.", 0))
    return out


def censys(c, k, v):
    d = c.get(f"https://api.platform.censys.io/v3/global/asset/host/{q(v)}", params={"organization_id": c.s.get("org")}, headers={"Authorization": f"Bearer {c.key}", "Accept": "application/vnd.censys.api.v3.host.v1+json"})
    r = g(d, "result", "resource") or g(d, "result") or d or {}
    if not r:
        return []
    sv = r.get("services") or []
    out = ports("Censys", v, [s.get("port") for s in sv if isinstance(s, dict)])
    soft = sorted({" ".join(x for x in (w.get("vendor"), w.get("product"), w.get("version")) if x) for s in sv if isinstance(s, dict) for w in s.get("software") or [] if isinstance(w, dict)} - {""})
    if soft:
        out.append(Hit(f"Censys names the software on {v}: {listing(soft, 6)}.", 0, props={"software": ", ".join(soft[:12])}))
    a = r.get("autonomous_system") or {}
    if a.get("name"):
        out.append(Hit(f"Censys: {v} is in the network of {a['name']}" + (f" in {g(r, 'location', 'country')}" if g(r, "location", "country") else "") + ".", 0, [n for n in [node("asn", a.get("asn"), "is in the network"), node("org", a["name"], "is run by")] if n]))
    names = nodes("domain", (g(r, "dns", "names") or []) + (g(r, "dns", "reverse_dns", "names") or []), "has the name", 15)
    if names:
        out.append(Hit(f"Censys knows {count(len(names), 'name')} for {v}: {listing([n[1] for n in names], 5)}.", 0, names))
    lab = [x.get("value") if isinstance(x, dict) else x for x in r.get("labels") or []]
    if lab:
        out.append(Hit(f"Censys labels {v}: {listing(lab, 6)}.", 1 if any(re.search(r"c2|malware|phish|compromis", str(x), re.I) for x in lab) else 0))
    return out or generic(c.tool.name, v, d)


# ---- Reputation ----
def virustotal(c, k, v):
    path = {"ip": "ip_addresses", "domain": "domains", "hash": "files", "url": "urls"}[k]
    ident = base64.urlsafe_b64encode(v.encode()).decode().rstrip("=") if k == "url" else q(v)
    a = g(c.get(f"https://www.virustotal.com/api/v3/{path}/{ident}", headers={"x-apikey": c.key}), "data", "attributes")
    if not a:
        return []
    out = [verdict("VirusTotal", v, a.get("last_analysis_stats") or {})]
    if a.get("as_owner"):
        out.append(Hit(f"VirusTotal: {v} is in the network of {a['as_owner']}" + (f" ({a['country']})" if a.get("country") else "") + ".", 0, [n for n in [node("asn", a.get("asn"), "is in the network"), node("org", a["as_owner"], "is run by")] if n]))
    if a.get("creation_date"):
        new = time.time() - int(a["creation_date"]) < 90 * 86400
        out.append(Hit(f"VirusTotal: {v} was registered on {when(a['creation_date'])}" + (f" with {a['registrar']}" if a.get("registrar") else "") + (". It is less than three months old." if new else "."), 1 if new else 0, props={"registered": when(a["creation_date"]), "registrar": a.get("registrar") or ""}))
    fam = g(a, "popular_threat_classification", "suggested_threat_label")
    if fam:
        out.append(Hit(f"VirusTotal: scanners name this file {fam}.", 2, [node("malware", fam, "is called")]))
    if a.get("meaningful_name") or a.get("type_description"):
        out.append(Hit(f"VirusTotal knows this file as {a.get('meaningful_name') or 'a file'}" + (f" ({a['type_description']})" if a.get("type_description") else "") + (f", first seen on {when(a['first_submission_date'])}." if a.get("first_submission_date") else "."), 0))
    if a.get("last_final_url") and a["last_final_url"] != v:
        out.append(Hit(f"VirusTotal: the link ends at {cut(a['last_final_url'], 120)}.", 1, [n for n in [node("url", a["last_final_url"], "leads to")] if n]))
    ips = nodes("ip", [r.get("value") for r in a.get("last_dns_records") or [] if r.get("type") in ("A", "AAAA")], "points to", 8)
    if ips:
        out.append(Hit(f"VirusTotal: {v} pointed to {listing([n[1] for n in ips], 4)} when it was last looked at.", 0, ips))
    return out


def virustotal_dns(c, k, v):
    d = c.get(f"https://www.virustotal.com/api/v3/{'ip_addresses' if k == 'ip' else 'domains'}/{q(v)}/resolutions", params={"limit": 20}, headers={"x-apikey": c.key})
    rows = [x.get("attributes") or {} for x in (g(d, "data") if isinstance(g(d, "data"), list) else []) if isinstance(x, dict)]
    if not rows:
        return []
    if k == "ip":
        ns = nodes("domain", [r.get("host_name") for r in rows], "was served from here", 20)
        return [Hit(f"VirusTotal has seen {count(g(d, 'meta', 'count', default=len(rows)), 'name')} on {v}, for example {listing([n[1] for n in ns], 5)}. Sites that share an address are not always run by the same people.", 1 if len(rows) < 30 else 0, ns)] if ns else []
    ns = nodes("ip", [r.get("ip_address") for r in rows], "was served from", 20)
    return [Hit(f"VirusTotal has seen {v} on {count(len(ns), 'address', 'addresses')} since {when(min(r.get('date') or 0 for r in rows) or '')}: {listing([n[1] for n in ns], 5)}.", 0, ns)] if ns else []


def abuseipdb(c, k, v):
    a = g(c.get("https://api.abuseipdb.com/api/v2/check", params={"ipAddress": v, "maxAgeInDays": 90}, headers={"Key": c.key}), "data")
    if not a:
        return []
    s, n = int(a.get("abuseConfidenceScore") or 0), int(a.get("totalReports") or 0)
    out = [Hit(f"AbuseIPDB: {count(n, 'report')} about {v} in the last 90 days from {count(int(a.get('numDistinctUsers') or 0), 'reporter')}. Its score is {s} of 100." if n else f"AbuseIPDB: nobody reported {v} in the last 90 days.", 2 if s >= 75 else 1 if s >= 25 else 0, props={"abuse score": f"{s} of 100", "reports": str(n)})]
    if a.get("isp") or a.get("usageType"):
        out.append(Hit(f"AbuseIPDB: {v} belongs to {a.get('isp') or 'an unnamed provider'}" + (f" ({a['usageType']})" if a.get("usageType") else "") + (f" in {a['countryCode']}" if a.get("countryCode") else "") + ".", 0, [n for n in [node("org", a.get("isp"), "is run by")] if n]))
    if a.get("isTor"):
        out.append(Hit(f"AbuseIPDB: {v} is a Tor exit. The real address behind it is hidden.", 2))
    return out


def greynoise(c, k, v):
    d = c.get(f"https://api.greynoise.io/v3/community/{q(v)}", headers={"key": c.key} if c.key else None)
    if not d or not (d.get("noise") or d.get("riot")):
        return [Hit(f"GreyNoise has not seen {v} scanning the internet. If it turned up in your logs, it may have aimed at you.", 1)]
    if d.get("riot"):
        return [Hit(f"GreyNoise: {v} belongs to a common service, {d.get('name') or 'unnamed'}. Traffic to it is normally harmless.", 0, props={"service": d.get("name") or ""})]
    cl = d.get("classification") or "unknown"
    return [Hit(f"GreyNoise: {v} scans the whole internet, last seen on {when(d.get('last_seen')) or 'an unknown day'}. It is rated {cl}" + (f" ({d['name']})." if d.get("name") and d["name"] != "unknown" else "."), 2 if cl == "malicious" else 0, props={"internet scanner": cl}, link=("GreyNoise page", d["link"]) if str(d.get("link", "")).startswith("https://") else ())]


OTX = {"ip": "IPv4", "domain": "domain", "hash": "file", "url": "url"}


def otx(c, k, v):
    t = "IPv6" if k == "ip" and ":" in v else OTX[k]
    d = c.get(f"https://otx.alienvault.com/api/v1/indicators/{t}/{q(v)}/general", headers={"X-OTX-API-KEY": c.key} if c.key else None)
    ps = g(d, "pulse_info", "pulses", default=[])
    if not ps:
        return []
    fam = sorted({f.get("display_name") for p in ps for f in p.get("malware_families") or [] if isinstance(f, dict) and f.get("display_name")})
    who = sorted({p["adversary"] for p in ps if p.get("adversary")})
    out = [Hit(f"OTX: {cut(v, 80)} stands in {count(g(d, 'pulse_info', 'count', default=len(ps)), 'threat report')}, for example \"{cut(ps[0].get('name', ''), 90)}\".", 2 if fam or len(ps) >= 3 else 1, [node("report", cut(p.get("name", ""), 110), "is named in") for p in ps[:5] if p.get("name")], {"threat reports": str(len(ps))})]
    if fam:
        out.append(Hit(f"OTX: the reports link it to {listing(fam, 5)}.", 2, [node("malware", f, "is linked to") for f in fam[:6]]))
    if who:
        out.append(Hit(f"OTX: writers of these reports name the group {listing(who, 3)}. A name in a report is a claim, not proof of who did it.", 1))
    return out


def pulsedive(c, k, v):
    d = c.get("https://pulsedive.com/api/info.php", params={"indicator": v, "key": c.key})
    if not d or d.get("error"):
        return []
    risk = str(d.get("risk") or "unknown")
    th = [t.get("name") for t in d.get("threats") or [] if isinstance(t, dict) and t.get("name")]
    return [Hit(f"Pulsedive rates {cut(v, 80)} as {risk} risk" + (f" and links it to {listing(th, 4)}." if th else "."), {"critical": 2, "high": 2, "medium": 1}.get(risk, 0), [node("malware", t, "is linked to") for t in th[:5]], {"risk": risk})]


def safebrowsing(c, k, v):
    body = {"client": {"clientId": "fraud-intelligence", "clientVersion": "1.2"}, "threatInfo": {"threatTypes": ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"], "platformTypes": ["ANY_PLATFORM"], "threatEntryTypes": ["URL"], "threatEntries": [{"url": v if k == "url" else f"http://{v}/"}]}}
    d = c.post("https://safebrowsing.googleapis.com/v4/threatMatches:find", params={"key": c.key}, data=body) or {}
    kinds = sorted({m.get("threatType", "").replace("_", " ").lower() for m in d.get("matches") or []} - {""})
    words = {"social engineering": "a page that tricks people (phishing)", "malware": "a page that spreads malware", "unwanted software": "a page that pushes unwanted software", "potentially harmful application": "a harmful app"}
    return [Hit(f"Google Safe Browsing lists {cut(v, 90)} as {listing([words.get(x, x) for x in kinds], 3)}.", 2, props={"Safe Browsing": ", ".join(kinds)})] if kinds else [Hit(f"Google Safe Browsing does not list {cut(v, 90)}. New pages are often not listed yet.", 0)]


# ---- abuse.ch: one key for three services ----
def threatfox(c, k, v):
    body = {"query": "search_hash", "hash": v} if k == "hash" else {"query": "search_ioc", "search_term": v, "exact_match": True}
    d = c.post("https://threatfox-api.abuse.ch/api/v1/", data=body, headers={"Auth-Key": c.key}) or {}
    rows = d.get("data") if d.get("query_status") == "ok" and isinstance(d.get("data"), list) else []
    if not rows:
        return []
    fam = sorted({r.get("malware_printable") for r in rows if r.get("malware_printable")})
    r = rows[0]
    return [Hit(f"ThreatFox lists {cut(v, 80)} as {r.get('threat_type_desc') or r.get('threat_type') or 'a trace of malware'}" + (f" of {listing(fam, 3)}" if fam else "") + f", first seen on {when(r.get('first_seen')) or 'an unknown day'}. The reporter is {r.get('confidence_level', '?')} per cent sure.", 2, [node("malware", f, "is linked to") for f in fam[:5]], {"malware": ", ".join(fam)}, ("ThreatFox entry", f"https://threatfox.abuse.ch/ioc/{r['id']}/") if str(r.get("id", "")).isdigit() else ())]


def urlhaus(c, k, v):
    h = {"Auth-Key": c.key}
    if k == "hash":
        d = c.post("https://urlhaus-api.abuse.ch/v1/payload/", form={("sha256_hash" if len(v) == 64 else "md5_hash"): v}, headers=h) or {}
        if d.get("query_status") != "ok":
            return []
        us = nodes("url", [u.get("url") for u in d.get("urls") or []], "was handed out at", 10)
        return [Hit(f"URLhaus knows this file" + (f" as {d['signature']}" if d.get("signature") else "") + f". It was handed out at {count(int(d.get('url_count') or len(us)), 'address', 'addresses')}.", 2, us + ([node("malware", d["signature"], "is called")] if d.get("signature") else []))]
    if k == "url":
        d = c.post("https://urlhaus-api.abuse.ch/v1/url/", form={"url": v}, headers=h) or {}
        if d.get("query_status") != "ok":
            return []
        files = nodes("hash", [p.get("response_sha256") for p in d.get("payloads") or []], "handed out the file", 8)
        return [Hit(f"URLhaus lists this link as {str(d.get('threat') or 'malware').replace('_', ' ')}, added on {when(d.get('date_added'))}. It is {d.get('url_status') or 'of unknown state'} now.", 2, files, {"URLhaus": d.get("url_status") or ""}, ("URLhaus entry", d["urlhaus_reference"]) if str(d.get("urlhaus_reference", "")).startswith("https://") else ())]
    d = c.post("https://urlhaus-api.abuse.ch/v1/host/", form={"host": v}, headers=h) or {}
    if d.get("query_status") != "ok" or not d.get("urls"):
        return []
    on = sum(u.get("url_status") == "online" for u in d["urls"])
    return [Hit(f"URLhaus has {count(int(d.get('url_count') or len(d['urls'])), 'malware link')} on {v}. {on} of the newest {len(d['urls'])} are still online.", 2, nodes("url", [u.get("url") for u in d["urls"]], "hosts", 10))]


def malwarebazaar(c, k, v):
    d = c.post("https://mb-api.abuse.ch/api/v1/", form={"query": "get_info", "hash": v}, headers={"Auth-Key": c.key}) or {}
    r = g(d, "data", 0) if d.get("query_status") == "ok" else None
    if not r:
        return []
    return [Hit(f"MalwareBazaar holds this file as {r.get('signature') or 'malware without a family name'}" + (f", called {cut(r['file_name'], 60)}" if r.get("file_name") else "") + f" ({r.get('file_type') or 'unknown type'}), first seen on {when(r.get('first_seen'))}.", 2, [n for n in [node("malware", r.get("signature"), "is called"), node("hash", r.get("sha256_hash"), "is the same file as")] if n and n[1] != v], {"malware": r.get("signature") or "", "tags": ", ".join(r.get("tags") or [])})]


def hashlookup(c, k, v):
    d = c.get(f"https://hashlookup.circl.lu/lookup/{ {32: 'md5', 40: 'sha1', 64: 'sha256'}[len(v)] }/{v}")
    if not d or not (d.get("FileName") or d.get("ProductCode")):
        return []
    return [Hit(f"CIRCL knows this file as {cut(str(d.get('FileName')), 70)}" + (f" from {g(d, 'ProductCode', 'ProductName')}" if g(d, "ProductCode", "ProductName") else "") + ". It is part of published software, which speaks against malware.", 0, props={"known file": str(d.get("FileName") or "")})]


def hybrid(c, k, v):
    d = c.get(f"https://www.hybrid-analysis.com/api/v2/overview/{q(v)}", headers={"api-key": c.key, "User-Agent": "Falcon Sandbox"})
    if not d or not d.get("sha256"):
        return []
    ver = str(d.get("verdict") or "no verdict")
    return [Hit(f"Hybrid Analysis ran this file in a sandbox: {ver}" + (f", score {d['threat_score']} of 100" if d.get("threat_score") is not None else "") + (f", family {d['vx_family']}." if d.get("vx_family") else "."), 2 if ver == "malicious" else 1 if ver == "suspicious" else 0, [n for n in [node("malware", d.get("vx_family"), "is called")] if n], {"sandbox": ver})]


# ---- Web pages and domains ----
def urlscan(c, k, v):
    host = urllib.parse.urlsplit(v).hostname if k == "url" else v
    d = c.get("https://urlscan.io/api/v1/search", params={"q": f'page.ip:"{v}"' if k == "ip" else f"page.domain:{host}", "size": 30}, headers={"api-key": c.key} if c.key else None) or {}
    rows = d.get("results") or []
    if not rows:
        return []
    days = sorted(str(g(r, "task", "time") or "") for r in rows if g(r, "task", "time"))
    if k == "ip":
        ns = nodes("domain", [g(r, "page", "domain") for r in rows], "was served from here", 20)
        return [Hit(f"urlscan.io saw {count(len(ns), 'site')} on {v}: {listing([n[1] for n in ns], 5)}.", 1, ns)] if ns else []
    ips = nodes("ip", [g(r, "page", "ip") for r in rows], "was served from", 8)
    out = [Hit(f"urlscan.io holds {count(int(d.get('total') or len(rows)), 'saved visit')} of {host}, from {when(days[0])} to {when(days[-1])}." if days else f"urlscan.io holds {count(len(rows), 'saved visit')} of {host}.", 0, ips, {"first saved": when(days[0]) if days else ""}, ("Newest saved visit", f"https://urlscan.io/result/{rows[0]['_id']}/") if re.fullmatch(r"[0-9a-f-]{36}", str(rows[0].get("_id", ""))) else ())]
    titles = sorted({str(g(r, "page", "title")) for r in rows if g(r, "page", "title")})
    if titles:
        out.append(Hit(f"urlscan.io: the page called itself {listing([chr(34) + cut(t, 60) + chr(34) for t in titles], 3)}.", 0))
    lands = nodes("domain", [g(r, "page", "domain") for r in rows if g(r, "page", "domain") and g(r, "page", "domain") != host and not str(g(r, "page", "domain")).endswith("." + host)], "sent visitors on to", 6)
    if lands:
        out.append(Hit(f"urlscan.io: visitors of {host} ended up on {listing([n[1] for n in lands], 4)}.", 1, lands))
    return out


def crtsh(c, k, v):
    rows = c.get("https://crt.sh/", params={"q": v, "output": "json"}, days=3) or []
    rows = [r for r in rows if isinstance(r, dict)]
    if not rows:
        return []
    names = sorted({n.strip().lower() for r in rows for n in str(r.get("name_value", "")).split("\n")} - {v, "www." + v, ""})
    first = min((str(r.get("not_before") or "9") for r in rows), default="")
    ns = nodes("domain", [n for n in names if n.endswith("." + v)], "is a name under", 30)
    young = first[:4].isdigit() and (datetime.now() - datetime(int(first[:4]), int(first[5:7]), int(first[8:10]))).days < 60
    out = [Hit(f"Certificate logs: the first certificate for {v} was made on {when(first)}" + (". The site is younger than two months." if young else "."), 1 if young else 0, props={"first certificate": when(first)})]
    if ns:
        out.append(Hit(f"Certificate logs name {count(len([n for n in names if n.endswith('.' + v)]), 'further name')} under {v}, for example {listing([n[1] for n in ns], 5)}.", 0, ns))
    return out


def wayback(c, k, v):
    host = urllib.parse.urlsplit(v).hostname if k == "url" else v
    rows = c.get("https://web.archive.org/cdx/search/cdx", params={"url": host, "output": "json", "limit": 1, "fl": "timestamp,original"}, days=3) or []
    if len(rows) < 2:
        return [Hit(f"The Internet Archive never saved {host}. Either the site is very new or nobody linked to it.", 1)]
    t = str(rows[1][0])
    return [Hit(f"The Internet Archive first saved {host} on {when(f'{t[:4]}-{t[4:6]}-{t[6:8]}')}. It existed at least since then.", 0, props={"first archived": when(f"{t[:4]}-{t[4:6]}-{t[6:8]}")}, link=("Saved copies", f"https://web.archive.org/web/*/{host}"))]


def securitytrails(c, k, v):
    d = c.get(f"https://api.securitytrails.com/v1/history/{q(v)}/dns/a", headers={"APIKEY": c.key}) or {}
    rows = d.get("records") or []
    if not rows:
        return []
    ips = nodes("ip", [x.get("ip") for r in rows for x in r.get("values") or []], "was served from", 20)
    orgs = sorted({o for r in rows for o in r.get("organizations") or []})
    return [Hit(f"SecurityTrails: {v} moved between {count(len(ips), 'address', 'addresses')} since {when(min(str(r.get('first_seen') or '9') for r in rows))}" + (f", at {listing(orgs, 4)}." if orgs else "."), 1 if len(ips) >= 5 else 0, ips)]


def whoisxml(c, k, v):
    r = g(c.get("https://www.whoisxmlapi.com/whoisserver/WhoisService", params={"apiKey": c.key, "domainName": v, "outputFormat": "JSON"}), "WhoisRecord") or {}
    made = r.get("createdDate") or g(r, "registryData", "createdDate")
    if not made and not r.get("registrarName"):
        return []
    age = r.get("estimatedDomainAge")
    out = [Hit(f"WHOIS: {v} was registered on {when(made) or 'an unknown day'}" + (f" with {r['registrarName']}" if r.get("registrarName") else "") + (". It is less than three months old." if isinstance(age, int) and age < 90 else "."), 1 if isinstance(age, int) and age < 90 else 0, [n for n in [node("org", r.get("registrarName"), "was registered with")] if n], {"registered": when(made)})]
    ns = nodes("domain", g(r, "nameServers", "hostNames") or [], "uses the name server", 6)
    if ns:
        out.append(Hit(f"WHOIS: its name servers are {listing([n[1] for n in ns], 4)}.", 0, ns))
    return out


def mnemonic(c, k, v):
    rows = g(c.get(f"https://api.mnemonic.no/pdns/v3/{q(v)}", params={"limit": 50}), "data", default=[])
    rows = [r for r in rows if isinstance(r, dict) and str(r.get("rrtype", "")).lower() in ("a", "aaaa")]
    if not rows:
        return []
    if k == "ip":
        ns = nodes("domain", [r.get("query") for r in rows], "was served from here", 25)
        return [Hit(f"Passive DNS of mnemonic: {count(len(ns), 'name')} pointed to {v}, for example {listing([n[1] for n in ns], 5)}.", 1 if len(ns) < 30 else 0, ns)] if ns else []
    ns = nodes("ip", [r.get("answer") for r in rows], "was served from", 20)
    return [Hit(f"Passive DNS of mnemonic: {v} pointed to {listing([n[1] for n in ns], 5)}, first seen on {when(min(r.get('firstSeenTimestamp') or 0 for r in rows) or '')}.", 0, ns)] if ns else []


# ---- Networks ----
def ripestat(c, k, v):
    if k == "asn":
        d = g(c.get("https://stat.ripe.net/data/as-overview/data.json", params={"resource": v}), "data") or {}
        return [Hit(f"RIPEstat: {v} is {d['holder']}" + ("." if d.get("announced") else ". It announces nothing at the moment."), 0, [node("org", d["holder"], "is run by")], {"network": d["holder"]})] if d.get("holder") else []
    d = g(c.get("https://stat.ripe.net/data/prefix-overview/data.json", params={"resource": v}), "data") or {}
    a = (d.get("asns") or [{}])[0]
    out = []
    if a.get("asn"):
        out.append(Hit(f"RIPEstat: {v} is announced inside {d.get('resource') or 'a block'} by AS{a['asn']}, {a.get('holder') or 'unnamed'}.", 0, [n for n in [node("asn", a["asn"], "is in the network"), node("org", a.get("holder"), "is run by")] if n], {"network": a.get("holder") or "", "block": d.get("resource") or ""}))
    elif d:
        out.append(Hit(f"RIPEstat: nobody announces {v} at the moment. Traffic from it can be forged or come from a hijacked block.", 1))
    ab = g(c.get("https://stat.ripe.net/data/abuse-contact-finder/data.json", params={"resource": v}), "data", "abuse_contacts") or []
    if ab:
        out.append(Hit(f"RIPEstat: misuse of {v} is reported to {listing(ab, 2)}.", 0, props={"report misuse to": ", ".join(ab[:2])}))
    return out


def ipinfo(c, k, v):
    d = c.get(f"https://ipinfo.io/{q(v)}/json", params={"token": c.key}) or {}
    if not d.get("org") and not d.get("country"):
        return []
    m = re.match(r"(AS\d+)\s+(.+)", str(d.get("org") or ""))
    out = [Hit(f"IPinfo: {v} belongs to {m[2] if m else d.get('org') or 'an unnamed network'}, placed in {listing([x for x in (d.get('city'), d.get('region'), d.get('country')) if x], 3) or 'an unknown place'}. The place of an address is that of the provider, not of a person.", 0, [n for n in [node("asn", m[1], "is in the network") if m else None, node("org", m[2] if m else None, "is run by")] if n], {"network": d.get("org") or "", "country": d.get("country") or ""})]
    p = d.get("privacy") or {}
    hid = [w for k_, w in (("vpn", "a VPN"), ("proxy", "a proxy"), ("tor", "Tor"), ("relay", "a relay"), ("hosting", "a rented server")) if p.get(k_)]
    if hid:
        out.append(Hit(f"IPinfo marks {v} as {listing(hid, 4)}. The person behind it is hidden.", 1))
    return out


# ---- Leaks, email, phone ----
def hibp(c, k, v):
    rows = c.get(f"https://haveibeenpwned.com/api/v3/breachedaccount/{q(v)}", params={"truncateResponse": "false"}, headers={"hibp-api-key": c.key, "user-agent": "fraud-intelligence-engines"}) or []
    rows = [r for r in rows if isinstance(r, dict) and not r.get("IsSensitive")]
    if not rows:
        return [Hit(f"Have I Been Pwned knows no leak with {v}.", 0)]
    kinds = sorted({x for r in rows for x in r.get("DataClasses") or []})
    return [Hit(f"Have I Been Pwned: {v} stands in {count(len(rows), 'known leak')}: {listing([r.get('Title') or r.get('Name') for r in rows], 5)}. Leaked there: {listing(kinds, 6)}. Passwords used on those sites should be changed everywhere.", 1, props={"leaks": str(len(rows)), "newest leak": max(str(r.get("BreachDate") or "") for r in rows)})]


def hunter(c, k, v):
    d = g(c.get("https://api.hunter.io/v2/email-verifier", params={"email": v, "api_key": c.key}), "data") or {}
    if not d.get("status"):
        return []
    words = {"valid": "exists", "invalid": "does not exist", "accept_all": "may exist: its server accepts every name", "webmail": "is a free webmail address", "disposable": "is a throwaway address", "unknown": "could not be checked"}
    return [Hit(f"Hunter: the address {v} {words.get(d['status'], d['status'])}." + (" Its text looks typed at random." if d.get("gibberish") else ""), 1 if d["status"] in ("invalid", "disposable") or d.get("gibberish") else 0, props={"mailbox": d["status"]})]


def ipqs(c, k, v):
    part = {"ip": "ip", "phone": "phone", "email": "email", "url": "url"}[k]
    d = c.get(f"https://ipqualityscore.com/api/json/{part}/{q(c.key)}/{q(v)}") or {}
    if d.get("success") is False or not d:
        return []
    s = d.get("fraud_score", d.get("risk_score"))
    lv = 2 if isinstance(s, (int, float)) and s >= 85 else 1 if isinstance(s, (int, float)) and s >= 60 else 0
    if k == "phone":
        bits = [w for w, ok in (("internet telephony (VoIP)", d.get("VOIP")), ("prepaid", d.get("prepaid")), ("reported for abuse lately", d.get("recent_abuse"))) if ok]
        return [Hit(f"IPQualityScore: {v} is a {d.get('line_type') or 'phone'} line of {d.get('carrier') or 'an unnamed operator'}" + (f" in {d['country']}" if d.get("country") else "") + (f", {listing(bits, 3)}" if bits else "") + f". Risk {s} of 100.", lv, [n for n in [node("org", d.get("carrier"), "is run by")] if n], {"operator": d.get("carrier") or "", "line": d.get("line_type") or ""})]
    if k == "email":
        bits = [w for w, ok in (("a throwaway address", d.get("disposable")), ("found in leaks", d.get("leaked")), ("reported for abuse lately", d.get("recent_abuse"))) if ok]
        return [Hit(f"IPQualityScore: {v} is {'a working mailbox' if d.get('valid') else 'not a working mailbox'}" + (f", {listing(bits, 3)}" if bits else "") + f". Risk {s} of 100.", lv, props={"mail risk": f"{s} of 100"})]
    if k == "url":
        bits = [w for w, ok in (("phishing", d.get("phishing")), ("malware", d.get("malware")), ("suspicious", d.get("suspicious"))) if ok]
        return [Hit(f"IPQualityScore rates {cut(v, 80)} at risk {s} of 100" + (f": {listing(bits, 3)}." if bits else "."), 2 if d.get("phishing") or d.get("malware") else lv, [n for n in [node("ip", d.get("ip_address"), "was served from")] if n])]
    bits = [w for w, ok in (("a proxy", d.get("proxy")), ("a VPN", d.get("vpn")), ("Tor", d.get("tor")), ("reported for abuse lately", d.get("recent_abuse"))) if ok]
    return [Hit(f"IPQualityScore: {v} of {d.get('ISP') or 'an unnamed provider'} has risk {s} of 100" + (f" and is {listing(bits, 4)}." if bits else "."), lv, [n for n in [node("org", d.get("ISP"), "is run by")] if n], {"risk": f"{s} of 100"})]


# ---- Crypto ----
def coins(n, unit, places=8):
    return f"{n:,.{places}f}".rstrip("0").rstrip(".") + " " + unit


def etherscan(c, k, v):
    if not v.startswith("0x"):
        raise ToolError("kind", "Etherscan knows addresses that begin with 0x.")
    P = {"chainid": c.s.get("chain") or "1", "address": v, "apikey": c.key}
    def ask(**more):
        d = c.get("https://api.etherscan.io/v2/api", params={**P, "module": "account", **more}) or {}
        if isinstance(d.get("result"), str) and re.search(r"api key|apikey", d["result"], re.I):
            raise ToolError("key", "Etherscan did not accept the key.")
        if isinstance(d.get("result"), str) and re.search(r"rate limit", d["result"], re.I):
            raise ToolError("limit", "Etherscan says the limit of your plan is reached. Try again later.")
        return d.get("result")
    bal, tx, tok = ask(action="balance", tag="latest"), ask(action="txlist", page=1, offset=25, sort="desc"), ask(action="tokentx", page=1, offset=25, sort="desc")
    tx, tok = [t for t in tx or [] if isinstance(t, dict)] if isinstance(tx, list) else [], [t for t in tok or [] if isinstance(t, dict)] if isinstance(tok, list) else []
    out = []
    if str(bal).isdigit():
        out.append(Hit(f"Etherscan: {v[:10]}… holds {coins(int(bal) / 1e18, 'coins of its chain', 6)} now" + (f" and shows {'at least ' if len(tx) == 25 else ''}{count(len(tx), 'transfer')}." if tx else " and shows no transfers."), 0, props={"balance": coins(int(bal) / 1e18, "", 6).strip()}))
    to = nodes("crypto", [t.get("to") for t in tx + tok if str(t.get("from", "")).lower() == v and t.get("to")], "sent to", 10)
    fr = nodes("crypto", [t.get("from") for t in tx + tok if str(t.get("to", "")).lower() == v and t.get("from")], "received from", 10)
    if tok:
        sym = sorted({t.get("tokenSymbol") for t in tok if t.get("tokenSymbol")})
        out.append(Hit(f"Etherscan: it moved tokens: {listing(sym, 5)}. Stable coins such as USDT are the usual way out for scam money.", 1 if {"USDT", "USDC"} & set(sym) else 0))
    if to or fr:
        out.append(Hit(f"Etherscan: money went on to {count(len(to), 'address', 'addresses')} and came from {count(len(fr), 'address', 'addresses')} in the newest transfers. An exchange among them can name its customer to police.", 1, to + fr))
    return out


def mempool(c, k, v):
    if v.startswith(("0x", "T")):
        raise ToolError("kind", "mempool.space knows Bitcoin addresses.")
    d = c.get(f"https://mempool.space/api/address/{q(v)}") or {}
    s = d.get("chain_stats") or {}
    if not s:
        return []
    got, out_ = int(s.get("funded_txo_sum") or 0) / 1e8, int(s.get("spent_txo_sum") or 0) / 1e8
    hits = [Hit(f"mempool.space: {v[:12]}… received {coins(got, 'BTC')} in {count(int(s.get('tx_count') or 0), 'transfer')} and still holds {coins(got - out_, 'BTC')}.", 1 if got else 0, props={"received": coins(got, "BTC"), "holds": coins(got - out_, "BTC")})]
    txs = c.get(f"https://mempool.space/api/address/{q(v)}/txs") or []
    to, fr = [], []
    for t in txs[:15] if isinstance(txs, list) else []:
        ins = [g(i, "prevout", "scriptpubkey_address") for i in t.get("vin") or []]
        outs = [o.get("scriptpubkey_address") for o in t.get("vout") or []]
        if v in ins:
            to += [a for a in outs if a and a != v]
        else:
            fr += [a for a in ins if a and a != v]
    to, fr = nodes("crypto", to, "sent to", 10), nodes("crypto", fr, "received from", 10)
    if to or fr:
        hits.append(Hit(f"mempool.space: in its newest transfers it paid {count(len(to), 'address', 'addresses')} and was paid by {count(len(fr), 'address', 'addresses')}. One payment often has several inputs of one owner.", 1, to + fr))
    return hits


def trongrid(c, k, v):
    if not v.startswith("T"):
        raise ToolError("kind", "TronGrid knows addresses that begin with T.")
    rows = g(c.get(f"https://api.trongrid.io/v1/accounts/{q(v)}/transactions/trc20", params={"limit": 30}, headers={"TRON-PRO-API-KEY": c.key} if c.key else None), "data", default=[])
    rows = [r for r in rows if isinstance(r, dict)]
    if not rows:
        return [Hit(f"TronGrid shows no token transfers for {v[:10]}….", 0)]
    amt = lambda r: int(r.get("value") or 0) / 10 ** int(g(r, "token_info", "decimals", default=6) or 6)
    usdt = [r for r in rows if g(r, "token_info", "symbol") == "USDT"]
    into, out_ = sum(amt(r) for r in usdt if r.get("to") == v), sum(amt(r) for r in usdt if r.get("from") == v)
    to, fr = nodes("crypto", [r.get("to") for r in rows if r.get("from") == v], "sent to", 10), nodes("crypto", [r.get("from") for r in rows if r.get("to") == v], "received from", 10)
    return [Hit(f"TronGrid: in its newest {len(rows)} token transfers {v[:10]}… got {into:,.0f} USDT and sent {out_:,.0f} USDT, between {when(min(r.get('block_timestamp') or 0 for r in rows))} and {when(max(r.get('block_timestamp') or 0 for r in rows))}.", 1 if into or out_ else 0, to + fr, {"USDT in": f"{into:,.0f}", "USDT out": f"{out_:,.0f}"})]


def chainabuse(c, k, v):
    tok = base64.b64encode(f"{c.key}:{c.key}".encode()).decode()
    rows = c.get("https://api.chainabuse.com/v0/reports", params={"address": v, "perPage": 20}, headers={"Authorization": f"Basic {tok}"}) or []
    rows = [r for r in (rows.get("reports") if isinstance(rows, dict) else rows) or [] if isinstance(r, dict)]
    if not rows:
        return []
    cats = sorted({str(r.get("scamCategory") or "").replace("_", " ").lower() for r in rows} - {""})
    return [Hit(f"Chainabuse: {count(len(rows), 'person', 'people')} reported {v[:12]}… as a scam address" + (f" ({listing(cats, 4)})." if cats else "."), 2, props={"scam reports": str(len(rows))})]


# ---- Platforms you run yourself ----
def misp(c, k, v):
    rows = g(c.post(f"{c.base}/attributes/restSearch", data={"returnFormat": "json", "value": v, "limit": 50}, headers={"Authorization": c.key}), "response", "Attribute", default=[])
    rows = [r for r in rows if isinstance(r, dict)]
    if not rows:
        return []
    ev = {str(g(r, "Event", "id") or r.get("event_id")): cut(str(g(r, "Event", "info") or f"event {r.get('event_id')}"), 110) for r in rows}
    return [Hit(f"Your MISP holds {cut(v, 80)} in {count(len(ev), 'event')}: {listing(list(ev.values()), 3)}." + (" It is marked for blocking." if any(r.get("to_ids") for r in rows) else ""), 2 if any(r.get("to_ids") for r in rows) else 1, [node("report", t, "is named in") for t in list(ev.values())[:6]], {"MISP events": str(len(ev))})]


def opencti(c, k, v):
    body = {"query": "query Find($s: String){ stixCyberObservables(search: $s, first: 10){ edges{ node{ id entity_type observable_value x_opencti_score } } } }", "variables": {"s": v}}
    rows = [e.get("node") or {} for e in g(c.post(f"{c.base}/graphql", data=body, headers={"Authorization": f"Bearer {c.key}"}), "data", "stixCyberObservables", "edges", default=[])]
    rows = [r for r in rows if str(r.get("observable_value", "")).lower() == v.lower()] or rows[:1]
    if not rows or not rows[0]:
        return []
    s = rows[0].get("x_opencti_score")
    return [Hit(f"Your OpenCTI knows {cut(v, 80)} as {rows[0].get('entity_type') or 'an observable'}" + (f" with score {s} of 100." if s is not None else "."), 2 if isinstance(s, int) and s >= 70 else 1, props={"OpenCTI score": str(s)})]


OWL = {"ip": "ip", "domain": "domain", "url": "url", "hash": "hash"}


def intelowl(c, k, v):
    h = {"Authorization": f"Token {c.key}"}
    want = [a.strip() for a in (c.s.get("more") or "").split(",") if a.strip()]
    job = c.post(f"{c.base}/api/analyze_observable", data={"observable_name": v, "observable_classification": OWL.get(k, "generic"), "analyzers_requested": want, "connectors_requested": [], "tlp": "AMBER", "runtime_configuration": {}}, headers=h, days=0) or {}
    jid = job.get("job_id")
    if not jid:
        raise ToolError("down", "IntelOwl did not start a job.")
    d = {}
    for _ in range(30):
        d = c.get(f"{c.base}/api/jobs/{int(jid)}", headers=h, days=0) or {}
        if str(d.get("status", "")).startswith(("reported", "failed", "killed")):
            break
        time.sleep(float(c.s.get("wait", 2)))
    ok = [r for r in d.get("analyzer_reports") or [] if r.get("status") == "SUCCESS" and r.get("report")]
    out = [Hit(f"Your IntelOwl asked {count(len(d.get('analyzer_reports') or []), 'analyzer')} about {cut(v, 80)}. {len(ok)} answered: {listing([r.get('name') for r in ok], 8)}.", 0)]
    for r in ok[:12]:
        out += generic(f"IntelOwl, {r.get('name')}", v, r["report"], most=2)
    return out


def cortex(c, k, v):
    h, t = {"Authorization": f"Bearer {c.key}"}, {"ip": "ip", "domain": "domain", "url": "url", "hash": "hash", "email": "mail"}.get(k, "other")
    have = [a for a in c.get(f"{c.base}/api/analyzer/type/{t}", headers=h, days=0) or [] if isinstance(a, dict)]
    want = {a.strip().lower() for a in (c.s.get("more") or "").split(",") if a.strip()}
    if not want:
        return [Hit(f"Your Cortex has {count(len(have), 'analyzer')} for this kind: {listing([a.get('name') for a in have], 12)}. Write the ones to use into the field \"Analyzers\" of this tool, so that no paid service is asked by accident.", 0)]
    out = []
    for a in [a for a in have if str(a.get("name", "")).lower() in want][:6]:
        job = c.post(f"{c.base}/api/analyzer/{q(a['id'])}/run", data={"data": v, "dataType": t, "tlp": 2, "message": ""}, headers=h, days=0) or {}
        r = c.get(f"{c.base}/api/job/{q(job.get('id', ''))}/waitreport", params={"atMost": "1minute"}, headers=h, days=0) or {}
        for x in g(r, "report", "summary", "taxonomies", default=[]) or g(r, "report", "summaries", "taxonomies", default=[]):
            out.append(Hit(f"Cortex, {a['name']}: {x.get('namespace')} {x.get('predicate')} is {x.get('value')}.", {"malicious": 2, "suspicious": 1}.get(x.get("level"), 0)))
        arts = g(r, "report", "artifacts", default=[])
        ns = [n for n in (node({"ip": "ip", "domain": "domain", "url": "url", "hash": "hash", "fqdn": "domain"}.get(x.get("dataType"), ""), x.get("data"), "was found with") for x in arts[:20] if isinstance(x, dict)) if n and n[0]]
        if ns:
            out.append(Hit(f"Cortex, {a['name']}: {count(len(ns), 'further trace')} came out of the analysis.", 0, ns))
    return out


# ---- Testing your own site with a ZAP on this computer ----
RISK = {"High": 2, "Medium": 1, "Low": 0, "Informational": 0}


def zap_alerts(c, v):
    host = urllib.parse.urlsplit(v if "://" in v else "https://" + v)
    rows = []
    for scheme in ([host.scheme] if "://" in v else ["https", "http"]):
        rows += g(c.get(f"{c.base}/JSON/core/view/alerts/", params={"baseurl": f"{scheme}://{host.netloc}", "start": 0, "count": 500}, headers={"X-ZAP-API-Key": c.key}, days=0), "alerts", default=[])
    by = {}
    for r in rows:
        if isinstance(r, dict):
            by.setdefault((r.get("alert") or r.get("name") or "?", r.get("risk") or "Low"), []).append(r)
    return host.netloc, sorted(by.items(), key=lambda x: (-RISK.get(x[0][1], 0), -len(x[1])))


def zap(c, k, v):
    site, groups = zap_alerts(c, v)
    if not groups:
        return [Hit(f"Your ZAP has no findings for {site}. It only knows sites that were opened through it.", 0)]
    out = [Hit(f"Your ZAP holds {count(len(groups), 'kind')} of finding for {site}: {sum(r == 'High' for (_, r), _ in groups)} high, {sum(r == 'Medium' for (_, r), _ in groups)} medium.", 2 if any(r == "High" for (_, r), _ in groups) else 1)]
    for (name, risk), rs in groups[:12]:
        out.append(Hit(f"ZAP, {risk.lower()} risk: {name}, on {count(len(rs), 'page')}" + (f" (CWE-{rs[0]['cweid']})" if str(rs[0].get("cweid", "")).isdigit() and int(rs[0]["cweid"]) > 0 else "") + (f". {cut(re.sub(r'<[^>]+>', ' ', str(rs[0].get('solution') or '')).strip(), 160)}" if rs[0].get("solution") else "."), RISK.get(risk, 0)))
    return out


def zap_crawl(c, k, v):
    """Walks through the pages of a site of your own and lets ZAP read them. It sends no attack."""
    url = v if "://" in v else f"https://{v}/"
    h = {"X-ZAP-API-Key": c.key}
    sid = g(c.get(f"{c.base}/JSON/spider/action/scan/", params={"url": url, "maxChildren": 200, "recurse": "true", "subtreeOnly": "true"}, headers=h, days=0), "scan")
    if sid is None:
        raise ToolError("down", "ZAP did not start. Is the address inside the site it may visit?")
    for _ in range(90):
        if int(g(c.get(f"{c.base}/JSON/spider/view/status/", params={"scanId": sid}, headers=h, days=0), "status", default=100)) >= 100:
            break
        time.sleep(float(c.s.get("wait", 2)))
    for _ in range(60):
        if int(g(c.get(f"{c.base}/JSON/pscan/view/recordsToScan/", headers=h, days=0), "recordsToScan", default=0)) == 0:
            break
        time.sleep(float(c.s.get("wait", 2)))
    n = len(g(c.get(f"{c.base}/JSON/spider/view/results/", params={"scanId": sid}, headers=h, days=0), "results", default=[]))
    return [Hit(f"ZAP walked through {count(n, 'page')} of {urllib.parse.urlsplit(url).netloc} and read them without sending any attack.", 0)] + zap(c, k, v)


# ---- Any other tool: read whatever comes back ----
def flat(o, path="", depth=0):
    if isinstance(o, dict) and depth < 6:
        for key, val in list(o.items())[:60]:
            yield from flat(val, f"{path}.{key}".lstrip("."), depth + 1)
    elif isinstance(o, list) and depth < 6:
        for val in o[:40]:
            yield from flat(val, path, depth + 1)
    elif isinstance(o, (str, int, float, bool)) and o not in ("", None):
        yield path, o


WORDS = re.compile(r"malicious|phish|malware|fraud|scam|abuse|risk|score|threat|verdict|blacklist|blocklist|spam|botnet|suspicious|reputation|category|classification|country|org|isp|registrar|created|first_?seen|last_?seen|ports?$|title|status", re.I)


def alarming(path, val):
    leaf = path.rsplit(".", 1)[-1]
    if re.search(r"harmless|undetected|clean|benign|safe", leaf, re.I):
        return False
    if re.search(r"malicious|phish|malware|fraud|scam|botnet|blacklist", leaf, re.I):
        return val is True or not isinstance(val, bool) and isinstance(val, (int, float)) and val > 0 or isinstance(val, str) and val.strip().lower() not in ("false", "0", "no", "none", "clean", "")
    return isinstance(val, str) and len(val) < 60 and bool(re.search(r"malicious|phish|malware|fraud|scam|botnet", val, re.I)) and bool(re.search(r"threat|verdict|class|categor|result|label|tags?$|risk", leaf, re.I))


def generic(name, v, d, most=6):
    """For an answer whose form is not known: the values that sound like a judgment, and every identifier in it."""
    from .extract import find
    pairs = list(flat(d))
    if not pairs:
        return []
    seen, said = {}, []
    for p, val in pairs:
        leaf = p.rsplit(".", 1)[-1]
        if WORDS.search(leaf) and len(str(val)) <= 80 and leaf not in seen:
            seen[leaf] = val
            said.append(f"{leaf.replace('_', ' ')}: {val}")
    bad = any(alarming(p, val) for p, val in pairs)
    text = " ".join(str(val) for _, val in pairs if isinstance(val, str))[:60_000]
    ns, got = [], set()
    for e in find(text):
        if e.kind in ("ip", "domain", "url", "hash", "cve", "email", "crypto", "asn") and e.value.lower() != str(v).lower() and (e.kind, e.value) not in got and len(ns) < 20:
            got.add((e.kind, e.value))
            ns.append((e.kind, e.value, "is named with"))
    out = [Hit(f"{name} answers about {cut(str(v), 60)}: {'; '.join(said[:most])}." if said else f"{name} answered about {cut(str(v), 60)} with {count(len(pairs), 'value')}. None of them reads like a judgment.", 1 if bad else 0, ns)]
    return out


def custom_run(spec):
    def run(c, k, v):
        url = c.base + str(spec.get("path") or "/{value}").replace("{value}", q(v)).replace("{kind}", q(k))
        how, name = spec.get("auth") or "header", spec.get("auth_name") or "Authorization"
        head = {name: c.key} if how == "header" and c.key else {"Authorization": f"Bearer {c.key}"} if how == "bearer" and c.key else {}
        d = c.call("GET", url, params={name: c.key} if how == "query" and c.key else None, headers=head)
        return generic(c.tool.name, v, d) if d is not None else []
    return run


# ---- The catalogue ----
NET, REP, MAL, WEB, LEAK, COIN, OWN, TEST, AIS, MINE = "Hosts as the internet sees them", "Reputation of addresses and links", "Malware and files", "Web pages, domains and networks", "Leaks, mailboxes and phone lines", "Crypto", "Platforms you run yourself", "Testing your own systems", "AI models", "Your own tools"
T = Tool
TOOLS = [
    T("internetdb", "Shodan InternetDB", NET, "Open ports, names and known weaknesses of an address, as Shodan last saw them. Free, no key.", ("ip",), internetdb, ("internetdb.shodan.io",), (), True, BOTH, "https://internetdb.shodan.io/", staff=("IP", "INFRAINT", "IOT", "ICS")),
    T("shodan", "Shodan", NET, "Ports, software, network owner and names of an address, and the names under a domain.", ("ip", "domain"), shodan, ("api.shodan.io",), checked=ASKED, docs="https://developer.shodan.io/api", get_key="https://account.shodan.io/", env="SHODAN_API_KEY", staff=("IP", "INFRAINT", "IOT", "ICS", "DNS"), limit=100),
    T("censys", "Censys", NET, "Services, software and names of an address from the Censys Platform.", ("ip",), censys, ("api.platform.censys.io",), ("key", "org"), checked=ASKED, docs="https://docs.censys.com/reference/get-started", get_key="https://platform.censys.io/", env="CENSYS_API_TOKEN", staff=("IP", "INFRAINT", "ICS"), limit=50, note="Enter a Personal Access Token as the key and your organisation ID."),
    T("virustotal", "VirusTotal", REP, "How many scanners call an address, domain, link or file harmful, with age and network.", ("ip", "domain", "url", "hash"), virustotal, ("www.virustotal.com",), checked=BOTH, docs="https://docs.virustotal.com/reference/overview", get_key="https://www.virustotal.com/gui/my-apikey", env="VT_API_KEY", staff=("IOC", "MALINT", "DOMAININT", "WEBINT", "IP", "CTI"), limit=400),
    T("virustotal-dns", "VirusTotal, other names and addresses", REP, "Which names an address served and which addresses a domain used, by VirusTotal's passive DNS.", ("ip", "domain"), virustotal_dns, ("www.virustotal.com",), checked=BOTH, docs="https://docs.virustotal.com/reference/ip-resolutions", shares="virustotal", staff=("DNS", "INFRAINT"), limit=100),
    T("abuseipdb", "AbuseIPDB", REP, "Reports by network owners about an address, with a score.", ("ip",), abuseipdb, ("api.abuseipdb.com",), docs="https://docs.abuseipdb.com/", get_key="https://www.abuseipdb.com/account/api", env="ABUSEIPDB_API_KEY", staff=("IP", "IOC"), limit=900),
    T("greynoise", "GreyNoise Community", REP, "Whether an address scans the whole internet, or belongs to a common service. Works without a key for a few questions a day.", ("ip",), greynoise, ("api.greynoise.io",), free=True, checked=BOTH, docs="https://docs.greynoise.io/docs/using-the-greynoise-community-api", get_key="https://viz.greynoise.io/account/api-key", env="GREYNOISE_API_KEY", staff=("IP", "IOC"), limit=50),
    T("otx", "AlienVault OTX", REP, "Threat reports of the community that name an address, domain, link or file.", ("ip", "domain", "url", "hash"), otx, ("otx.alienvault.com",), free=True, docs="https://otx.alienvault.com/api", get_key="https://otx.alienvault.com/api", env="OTX_API_KEY", staff=("CTI", "IOC", "ACTOR", "MALINT")),
    T("pulsedive", "Pulsedive", REP, "A risk rating and linked threats for an address, domain or link.", ("ip", "domain", "url"), pulsedive, ("pulsedive.com",), docs="https://pulsedive.com/api/", get_key="https://pulsedive.com/account", env="PULSEDIVE_API_KEY", staff=("CTI", "IOC"), limit=50),
    T("safebrowsing", "Google Safe Browsing", REP, "Whether Google lists a link as phishing or malware. The link is sent to Google.", ("url", "domain"), safebrowsing, ("safebrowsing.googleapis.com",), docs="https://developers.google.com/safe-browsing/v4/lookup-api", get_key="https://console.cloud.google.com/apis/library/safebrowsing.googleapis.com", env="SAFE_BROWSING_API_KEY", staff=("WEBINT", "BRAND", "SCAMINT"), limit=2000),
    T("ipqs", "IPQualityScore", REP, "A fraud score for an address, a phone line, a mailbox or a link.", ("ip", "phone", "email", "url"), ipqs, ("ipqualityscore.com",), docs="https://www.ipqualityscore.com/documentation/overview", get_key="https://www.ipqualityscore.com/user/settings", env="IPQS_API_KEY", staff=("PHONEINT", "FRAUDINT", "IP"), limit=150),
    T("threatfox", "ThreatFox (abuse.ch)", MAL, "Whether an address, domain, link or file is a known trace of malware.", ("ip", "domain", "url", "hash"), threatfox, ("threatfox-api.abuse.ch",), checked=BOTH, docs="https://threatfox.abuse.ch/api/", get_key="https://auth.abuse.ch/", env="ABUSECH_AUTH_KEY", shares="abusech", staff=("IOC", "MALINT", "CTI")),
    T("urlhaus", "URLhaus (abuse.ch)", MAL, "Links and hosts that hand out malware, and where a file was handed out.", ("url", "domain", "ip", "hash"), urlhaus, ("urlhaus-api.abuse.ch",), checked=ASKED, docs="https://urlhaus.abuse.ch/api/", shares="abusech", staff=("WEBINT", "MALINT", "IOC")),
    T("malwarebazaar", "MalwareBazaar (abuse.ch)", MAL, "Whether a file is known malware, with its family and first sighting.", ("hash",), malwarebazaar, ("mb-api.abuse.ch",), checked=ASKED, docs="https://bazaar.abuse.ch/api/", shares="abusech", staff=("MALINT", "IOC")),
    T("abusech", "abuse.ch (one key for ThreatFox, URLhaus and MalwareBazaar)", MAL, "The free Auth-Key of abuse.ch. Attach it here once, and the three tools above work.", (), None, (), docs="https://abuse.ch/blog/community-first/", get_key="https://auth.abuse.ch/", env="ABUSECH_AUTH_KEY"),
    T("hashlookup", "CIRCL hashlookup", MAL, "Whether a file is part of published software, which speaks against malware. Free, no key.", ("hash",), hashlookup, ("hashlookup.circl.lu",), (), True, docs="https://www.circl.lu/services/hashlookup/", staff=("MALINT", "FORENSIC")),
    T("hybrid", "Hybrid Analysis", MAL, "What a sandbox saw when it ran a file.", ("hash",), hybrid, ("www.hybrid-analysis.com",), docs="https://www.hybrid-analysis.com/docs/api/v2", get_key="https://www.hybrid-analysis.com/my-account?tab=%23api-key-tab", env="HYBRID_API_KEY", staff=("MALINT",)),
    T("urlscan", "urlscan.io", WEB, "Saved visits of a site: when it was seen, from which address it came, what it called itself. Only searches; it sends no new visit.", ("domain", "url", "ip"), urlscan, ("urlscan.io",), free=True, checked=BOTH, docs="https://docs.urlscan.io/apis/urlscan-openapi/search", get_key="https://urlscan.io/user/profile/", env="URLSCAN_API_KEY", staff=("WEBINT", "DOMAININT", "BRAND", "INFRAINT"), limit=100),
    T("crtsh", "Certificate logs (crt.sh)", WEB, "When the first certificate of a domain was made, and which other names stand under it. Free, no key.", ("domain",), crtsh, ("crt.sh",), (), True, docs="https://crt.sh/", staff=("DOMAININT", "INFRAINT", "DNS")),
    T("wayback", "Internet Archive", WEB, "Since when a site exists in the archive. Free, no key.", ("domain", "url"), wayback, ("web.archive.org",), (), True, docs="https://archive.org/help/wayback_api.php", staff=("WEBINT", "DOMAININT", "PROVENANCE")),
    T("securitytrails", "SecurityTrails", WEB, "The addresses a domain used over the years.", ("domain",), securitytrails, ("api.securitytrails.com",), docs="https://docs.securitytrails.com/", get_key="https://securitytrails.com/app/account/credentials", env="SECURITYTRAILS_API_KEY", staff=("DNS", "INFRAINT"), limit=40),
    T("whoisxml", "WhoisXML API", WEB, "Registration day, registrar and name servers of a domain. Names of private persons are not read.", ("domain",), whoisxml, ("www.whoisxmlapi.com",), docs="https://whois.whoisxmlapi.com/documentation/making-requests", get_key="https://user.whoisxmlapi.com/products", env="WHOISXML_API_KEY", staff=("DOMAININT",), limit=100),
    T("mnemonic", "Passive DNS of mnemonic", WEB, "Which names pointed to an address, and where a name pointed. Free, no key, a few questions a minute.", ("domain", "ip"), mnemonic, ("api.mnemonic.no",), (), True, docs="https://docs.mnemonic.no/display/public/API/Passive+DNS+Overview", staff=("DNS", "INFRAINT"), limit=100),
    T("ripestat", "RIPEstat", WEB, "Which network announces an address, who runs it, and where misuse is reported. Free, no key.", ("ip", "asn"), ripestat, ("stat.ripe.net",), (), True, docs="https://stat.ripe.net/docs/data-api/api-endpoints/", staff=("BGPINT", "IP", "NETINT")),
    T("ipinfo", "IPinfo", WEB, "Network and rough place of an address.", ("ip",), ipinfo, ("ipinfo.io",), docs="https://ipinfo.io/developers", get_key="https://ipinfo.io/account/token", env="IPINFO_TOKEN", staff=("IP", "GEOINT"), limit=1000),
    T("hibp", "Have I Been Pwned", LEAK, "In which known leaks an email address stands. Use it for your own addresses and those of the person you help.", ("email",), hibp, ("haveibeenpwned.com",), docs="https://haveibeenpwned.com/API/v3", get_key="https://haveibeenpwned.com/API/Key", env="HIBP_API_KEY", staff=("BREACH", "CREDINT", "EMAIL"), limit=300),
    T("hunter", "Hunter email check", LEAK, "Whether a mailbox exists, and whether it is a throwaway address.", ("email",), hunter, ("api.hunter.io",), docs="https://hunter.io/api-documentation/v2", get_key="https://hunter.io/api-keys", env="HUNTER_API_KEY", staff=("EMAIL", "IDENTITY"), limit=40),
    T("etherscan", "Etherscan (Ethereum and other 0x chains)", COIN, "Balance, newest transfers and tokens of an address that begins with 0x. One key works for more than fifty chains.", ("crypto",), etherscan, ("api.etherscan.io",), ("key", "chain"), checked=ASKED, docs="https://docs.etherscan.io/v2-migration", get_key="https://etherscan.io/apidashboard", env="ETHERSCAN_API_KEY", staff=("CRYPTOINT", "FININT", "ASSET"), limit=1000, note="Chain: 1 for Ethereum (usual), 56 for BNB Smart Chain, 137 for Polygon."),
    T("mempool", "mempool.space (Bitcoin)", COIN, "What a Bitcoin address received and where it paid. Free, no key.", ("crypto",), mempool, ("mempool.space",), (), True, docs="https://mempool.space/docs/api/rest", staff=("CRYPTOINT", "FININT", "ASSET")),
    T("trongrid", "TronGrid (USDT on Tron)", COIN, "The newest token transfers of an address that begins with T. Works without a key.", ("crypto",), trongrid, ("api.trongrid.io",), free=True, docs="https://developers.tron.network/reference/get-trc20-transaction-info-by-account-address", get_key="https://www.trongrid.io/", env="TRONGRID_API_KEY", staff=("CRYPTOINT", "FININT", "ASSET")),
    T("chainabuse", "Chainabuse", COIN, "Reports by victims about a crypto address.", ("crypto",), chainabuse, ("api.chainabuse.com",), docs="https://docs.chainabuse.com/", get_key="https://www.chainabuse.com/", env="CHAINABUSE_API_KEY", staff=("CRYPTOINT", "SCAMNET"), limit=100),
    T("misp", "MISP", OWN, "Looks an identifier up in the MISP of your own team.", ("ip", "domain", "url", "hash", "email", "crypto", "phone", "upi", "account"), misp, (), ("base", "key"), docs="https://www.misp-project.org/openapi/", staff=("CTI", "IOC", "ACTOR", "SCAMNET")),
    T("opencti", "OpenCTI", OWN, "Looks an identifier up in the OpenCTI of your own team.", ("ip", "domain", "url", "hash", "email", "crypto"), opencti, (), ("base", "key"), docs="https://docs.opencti.io/latest/deployment/integrations/", staff=("CTI", "IOC", "ACTOR")),
    T("intelowl", "IntelOwl", OWN, "Hands an identifier to your own IntelOwl, which asks its many analyzers at once.", ("ip", "domain", "url", "hash"), intelowl, (), ("base", "key", "more"), docs="https://intelowlproject.github.io/docs/IntelOwl/usage/", staff=("CTI", "IOC", "MALINT"), limit=50, note="Analyzers: leave empty for all that your IntelOwl allows at amber, or name them with commas."),
    T("cortex", "Cortex", OWN, "Runs the analyzers you name on your own Cortex.", ("ip", "domain", "url", "hash", "email"), cortex, (), ("base", "key", "more"), docs="https://docs.strangebee.com/cortex/api/api-guide/", staff=("CTI", "IOC", "MALINT"), limit=50, note="Analyzers: the names to use, with commas. Without a name it only lists what is there."),
    T("zap", "ZAP, what it found", TEST, "Reads the findings that a ZAP on this computer already holds for a site. It sends nothing to the site.", ("url", "domain"), zap, (), ("base", "key"), checked=ASKED, docs="https://www.zaproxy.org/docs/api/", staff=("VULNINT", "WEBINT"), limit=500, note="Address: where your ZAP listens, usually http://127.0.0.1:8080. The key stands in ZAP under Options, API."),
    T("zap-crawl", "ZAP, walk through my own site", TEST, "Lets ZAP open the pages of a site of your own and read them for weak points. No attack is sent. Works only for sites in your list of own systems.", ("url", "domain"), zap_crawl, (), ("base", "key"), checked=ASKED, docs="https://www.zaproxy.org/docs/api/", shares="zap", staff=("VULNINT",), own_only=True, limit=20),
]
OPENAI = lambda i, name, base, where, env="", local=False, checked=MEMORY: T(i, name, AIS, f"An AI model at {where}." if not local else f"An AI model on this computer or in your network, through {name}.", (), None, (), ("base", "model") if local else ("key", "model"), free=local, checked=checked, env=env, ai={"kind": "openai", "base": base, "local": local})
TOOLS += [
    T("ollama", "Ollama", AIS, "A free AI model on this computer. Nothing leaves it. It is found by itself when it runs.", (), None, (), ("model",), True, BOTH, "https://docs.ollama.com/api", ai={"kind": "ollama", "base": "", "local": True}),
    OPENAI("lmstudio", "LM Studio", "http://127.0.0.1:1234/v1", "", local=True),
    OPENAI("ownserver", "Your own model server (llama.cpp, vLLM, LocalAI, Jan)", "", "", local=True),
    OPENAI("openai", "OpenAI", "https://api.openai.com/v1", "OpenAI", "OPENAI_API_KEY"),
    T("anthropic", "Anthropic (Claude)", AIS, "An AI model at Anthropic.", (), None, (), ("key", "model"), env="ANTHROPIC_API_KEY", docs="https://docs.claude.com/en/api/messages", ai={"kind": "anthropic", "base": "https://api.anthropic.com/v1", "local": False}),
    OPENAI("gemini", "Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "Google", "GEMINI_API_KEY", checked=ASKED),
    OPENAI("groq", "Groq", "https://api.groq.com/openai/v1", "Groq", "GROQ_API_KEY"),
    OPENAI("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", "OpenRouter, which passes it on to many model makers", "OPENROUTER_API_KEY"),
    OPENAI("mistral", "Mistral", "https://api.mistral.ai/v1", "Mistral", "MISTRAL_API_KEY"),
    OPENAI("deepseek", "DeepSeek", "https://api.deepseek.com/v1", "DeepSeek", "DEEPSEEK_API_KEY"),
    OPENAI("xai", "xAI (Grok)", "https://api.x.ai/v1", "xAI", "XAI_API_KEY"),
    OPENAI("together", "Together AI", "https://api.together.xyz/v1", "Together AI", "TOGETHER_API_KEY"),
    OPENAI("fireworks", "Fireworks AI", "https://api.fireworks.ai/inference/v1", "Fireworks AI", "FIREWORKS_API_KEY"),
    OPENAI("cerebras", "Cerebras", "https://api.cerebras.ai/v1", "Cerebras", "CEREBRAS_API_KEY"),
    OPENAI("nvidia", "NVIDIA NIM", "https://integrate.api.nvidia.com/v1", "NVIDIA", "NVIDIA_API_KEY"),
    OPENAI("huggingface", "Hugging Face", "https://router.huggingface.co/v1", "Hugging Face, which passes it on to a model host", "HF_TOKEN"),
    OPENAI("otherai", "Another AI service that speaks the common chat form", "", "an address you enter"),
]
TOOLS[-1].fields = ("base", "key", "model")
BY = {t.id: t for t in TOOLS}
# Tools that are not attached through a key, and what is offered instead. Said openly, so that nobody looks for a button.
BESIDE = [
    {"name": "Maltego", "how": "A board goes out as a table that Maltego imports, and the folder engines/maltego holds a local transform, so that every employee here can be run from inside Maltego."},
    {"name": "SpiderFoot, Nmap, ZAP reports, MISP and STIX files", "how": "Their saved results are read: put the file on a board with \"Bring in a file\"."},
    {"name": "Social Links", "how": "Not built in. Its main use is finding people and faces, and this desk does not look up private persons. For domains, wallets or other technical traces it can be attached as a tool of your own."},
    {"name": "Nmap, masscan, sqlmap, Metasploit and other tools that scan or attack", "how": "Not built in. This desk never scans or tests a system of somebody else. What Shodan, Censys and urlscan.io already saw is read instead. Your own site can be checked with ZAP."},
]


def customs(vault):
    """Tools that the owner described himself: an address, where the key goes, which kinds it takes."""
    out = []
    for name in vault.names():
        s = vault.about(name).get("custom")
        if name.startswith("my-") and isinstance(s, dict):
            out.append(T(name, cut(str(s.get("name") or name), 60), MINE, cut(str(s.get("about") or "A tool that you attached yourself. Its answer is read as well as code can read an unknown form."), 200), tuple(k for k in s.get("kinds") or [] if isinstance(k, str))[:20], custom_run(s), (), ("base", "key"), free=s.get("auth") == "none", staff=tuple(s.get("staff") or ())[:10], limit=int(s.get("limit") or 200)))
    return out


def catalogue(vault):
    return TOOLS + customs(vault)


def find_tool(vault, name):
    return BY.get(name) or next((t for t in customs(vault) if t.id == name), None)


def secrets(tool, vault):
    """The fields a tool works with: its own, or those of the tool whose key it shares."""
    main = BY.get(tool.shares) if tool.shares else None
    s = vault.get(tool.shares or tool.id, tool.env or (main.env if main else ""))
    if main and not s.get("key") and main.shares:                    # threatfox -> abusech
        s = {**vault.get(main.shares, BY[main.shares].env), **s}
    return s


def plan(tool):
    """One line on what a key for this tool costs."""
    if tool.id.startswith("my-"):
        return "Your own tool."
    if tool.ai:
        return "Runs on this computer. Free." if tool.ai["local"] else "An account with the provider is needed. Most charge by use, some have a free allowance. Check its page."
    if tool.group == OWN or tool.id.startswith("zap"):
        return YOURS
    return PAID if (tool.shares or tool.id) in PAID_ONLY else NO_KEY if tool.free else ACCOUNT


# ---- Finding keys in any text: a notes file, a .env file, the text of a mail ----
ALIASES = {"shodan": ["shodan"], "censys": ["censys"], "virustotal": ["virustotal", "virus total", "vt api"], "abuseipdb": ["abuseipdb", "abuse ipdb"], "greynoise": ["greynoise", "grey noise"], "otx": ["otx", "alienvault", "alien vault", "levelblue"],
           "pulsedive": ["pulsedive"], "safebrowsing": ["safe browsing", "safebrowsing"], "ipqs": ["ipqs", "ipqualityscore", "ip quality score"], "abusech": ["abuse.ch", "abusech", "abuse ch", "threatfox", "urlhaus", "malwarebazaar", "malware bazaar"],
           "hybrid": ["hybrid analysis", "hybrid api", "falcon sandbox"], "urlscan": ["urlscan"], "securitytrails": ["securitytrails", "security trails"], "whoisxml": ["whoisxml", "whois xml"], "ipinfo": ["ipinfo"],
           "hibp": ["hibp", "haveibeenpwned", "have i been pwned"], "hunter": ["hunter.io", "hunter api", "hunter key"], "etherscan": ["etherscan"], "trongrid": ["trongrid", "tron grid", "tron pro"], "chainabuse": ["chainabuse"],
           "openai": ["openai", "open ai"], "anthropic": ["anthropic", "claude api"], "gemini": ["gemini api", "gemini key", "google ai", "generative language"], "groq": ["groq"], "openrouter": ["openrouter", "open router"], "mistral": ["mistral ai", "mistral api", "mistral.ai"], "deepseek": ["deepseek"],
           "xai": ["xai", "x.ai", "grok"], "together": ["together ai", "together.ai", "togetherai", "together api"], "fireworks": ["fireworks ai", "fireworks.ai", "fireworks api"], "cerebras": ["cerebras"], "nvidia": ["nvidia", "nvapi"], "huggingface": ["huggingface", "hugging face", "hf token"]}
STARTS = [("sk-ant-", ["anthropic"]), ("sk-or-", ["openrouter"]), ("gsk_", ["groq"]), ("hf_", ["huggingface"]), ("xai-", ["xai"]), ("nvapi-", ["nvidia"]), ("csk-", ["cerebras"]), ("AIza", ["gemini", "safebrowsing"]), ("sk-", ["openai", "deepseek"])]
NOT_KEYS = re.compile(r"ADMIN_TOKEN|ENGINES_TOKEN|IP_HASH_SALT|DATABASE|POSTGRES|LOCAL_DB|PASSWORD|PASSWD|SESSION|COOKIE", re.I)
KEYISH = re.compile(r"(?<![A-Za-z0-9_\-./@:])[A-Za-z0-9][A-Za-z0-9_\-]{15,199}(?![A-Za-z0-9_\-@])")
NAMED = re.compile(r"""^\s*(?:export\s+|set\s+)?["']?([A-Za-z][A-Za-z0-9_.\- ]{1,60}?)["']?\s*[=:]\s*["']?([^\s"',;]{8,400})["']?\s*[,;]?\s*$""")


def looks_like_key(v):
    """Long enough, mixed enough, and not a link, an address, a sentence or a plain number."""
    v = str(v)
    return 16 <= len(v) <= 400 and not v.isdigit() and not v.isalpha() and "://" not in v and "@" not in v and not v.startswith(("http", "www.")) and (len(set(v)) >= 8) and (any(c.isdigit() for c in v) or "-" in v or "_" in v)


def which_tool(words):
    """The tools whose name stands in these words as a word of its own, the longest name first."""
    low = re.sub(r"[_\-]+", " ", str(words).lower())
    hits = [(len(a), t) for t, names in ALIASES.items() for a in names if re.search(rf"(?<![a-z0-9]){re.escape(a)}(?![a-z0-9])", low)]
    return list(dict.fromkeys(t for _, t in sorted(hits, reverse=True)))


def detect(text, vault=None):
    """Keys in a text, each with the tool it belongs to where that can be told. A key is never tried on a service to find out whose it is:
    that would hand it to a stranger. Where the text does not say, the person chooses. Returns rows without the keys' own text."""
    text, found, seen = str(text or "")[:200_000], [], set()

    def add(key, tool, options, why):
        key = key.strip().strip("\"'`,;")
        if key in seen or not looks_like_key(key):
            return
        if tool and tool not in BY:
            tool = None
        seen.add(key)
        found.append({"key": key, "tool": tool, "options": list(dict.fromkeys(o for o in options if o in BY)), "why": why})

    def by_start(key):
        return next((list(tools_) for start, tools_ in STARTS if key.startswith(start)), [])
    lines = text.splitlines()
    for i, ln in enumerate(lines):
        m = NAMED.match(ln)
        if m and NOT_KEYS.search(m[1]):                  # the keys of this project itself, and passwords, are nobody's API key
            continue
        if m:
            name, value = m[1].strip(), m[2]
            env = next((t.shares or t.id for t in TOOLS if t.env and t.env.lower() == name.lower().replace(" ", "_")), None)
            named = env or next(iter(which_tool(name)), None)
            if named:
                add(value, named, [], f"It stands under the name {name[:40]}.")
                continue
            if re.search(r"key|token|secret|api", name, re.I) and looks_like_key(value):
                starts = by_start(value)
                add(value, starts[0] if len(starts) == 1 else None, starts, f"It stands under the name {name[:40]}, which names no tool." + (" Its first letters fit." if starts else ""))
                continue
        for k in KEYISH.finditer(ln):                    # a key in a sentence: the name of the tool stands before it, on this line or the one above
            key = k.group()
            above = lines[i - 1] if i else ""                 # the line above counts only as a heading ("Your Shodan key:"), never when it holds a key itself
            before = (above if len(above) < 90 and not NAMED.match(above) and not KEYISH.search(above) else "") + " " + ln[:k.start()]
            near, starts = which_tool(before[-160:]), by_start(key)
            if starts and (len(starts) == 1 or near and near[0] in starts):
                add(key, near[0] if near and near[0] in starts else starts[0], starts, "Its first letters are those of this provider.")
            elif near:
                add(key, near[0], near[:4], "The name of the tool stands before it.")
            elif starts:
                add(key, None, starts, "Its first letters fit more than one provider.")
    out = []
    for n, f in enumerate(found[:60]):
        t = BY.get(f["tool"]) if f["tool"] else None
        have = bool(vault and t and secrets(t, vault).get("key"))
        out.append({"n": n, "tool": f["tool"], "name": t.name if t else "", "options": [{"id": o, "name": BY[o].name} for o in f["options"]], "why": f["why"], "hint": f"ends in {f['key'][-4:]}", "length": len(f["key"]), "have": have, "_key": f["key"]})
    return out


def attached(tool, vault):
    """Whether a tool can be used now, and what the page may show about its key."""
    s = secrets(tool, vault)
    if tool.ai:
        ready = tool.ai["kind"] == "ollama" or bool((s.get("key") or tool.ai["local"]) and (s.get("base") or tool.ai["base"]) and s.get("model"))
    else:
        ready = bool(tool.run) and all(s.get(f) for f in tool.fields if f == "base" or f == "key" and not tool.free)
    return {"ready": ready, "has_key": bool(s.get("key")), "hint": vault.hint(s["key"]) if s.get("key") else "", "shown": {f: s[f] for f in ("base", "org", "chain", "model", "more") if s.get(f)}}


def own_host(host, mine):
    host = (host or "").lower().strip(".")
    return any(host == m or host.endswith("." + m) for m in (str(x).lower().strip(". ") for x in mine or []) if m)


def run(tool, kind, value, vault, *, fetch=None, cache=None):
    """Asks one tool about one identifier. Returns (hits, what was asked)."""
    if kind not in tool.kinds or not tool.run:
        raise ToolError("kind", f"{tool.name} does not take this kind of detail.")
    s = secrets(tool, vault)
    if not attached(tool, vault)["ready"]:
        raise ToolError("key", f"{tool.name} is not attached yet.")
    if tool.own_only:
        host = urllib.parse.urlsplit(value if "://" in value else "https://" + value).hostname
        if not own_host(host, vault.setting("own", default=[])):
            raise ToolError("scope", f"{host} is not in your list of own systems. This tool opens pages of a site, so it runs only where you are allowed to test.")
    c = Ctx(tool, s, fetch, cache)
    try:
        hits = tool.run(c, kind, value) or []
        for h in hits:                                    # a detail is never connected with itself, and never twice in one answer
            h.nodes = list(dict.fromkeys(n for n in h.nodes if n and str(n[1]).lower() != str(value).lower()))
        return hits, c.asked
    except ToolError:
        raise
    except (KeyError, TypeError, ValueError, AttributeError, IndexError) as e:
        raise ToolError("down", f"{tool.name} answered in a form that could not be read ({type(e).__name__}).") from None
