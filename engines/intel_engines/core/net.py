"""Live lookups. Off unless switched on. Only the hosts below can be asked, and only the one identifier in question is sent:
no story, no name of a private person, no phone number, no UPI ID, no account. Lists of names are downloaded and compared here."""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .registry import Missing

# host -> (what it is asked, whether its answer was checked against its documentation when this was written)
HOSTS = {
    "rdap.org": ("Registration data of a domain or IP address", False),
    "crt.sh": ("Certificates given out for a domain", False),
    "www.cisa.gov": ("Vulnerabilities known to be used in attacks", True),
    "api.first.org": ("Likelihood that a vulnerability is used (EPSS)", True),
    "services.nvd.nist.gov": ("Vulnerability records", True),
    "api.osv.dev": ("Known problems of a software package", True),
    "check.torproject.org": ("List of Tor exits", False),
    "earthquake.usgs.gov": ("Earthquakes", False),
    "archive-api.open-meteo.com": ("Weather of a past day", False),
    "api.crossref.org": ("Papers by DOI", False),
    "api.worldbank.org": ("Country figures", False),
    "api.github.com": ("Public code repositories", False),
    "pypi.org": ("Python packages", True),
    "registry.npmjs.org": ("JavaScript packages", False),
    "ifsc.razorpay.com": ("Bank branch of an IFSC", True),
    "api.postalpincode.in": ("Post offices of a PIN code", False),
    "api.gdeltproject.org": ("News headlines", False),
    "sanctionslistservice.ofac.treas.gov": ("United States sanctions list", True),
    "scsanctions.un.org": ("United Nations sanctions list", False),
    "blockstream.info": ("Bitcoin address totals", False),
    "huggingface.co": ("Public AI models", False),
    "api.gleif.org": ("Company records by LEI", False),
    "stat.ripe.net": ("The network that announces an IP address", False),
}
WHY_OFF = "Live lookups are switched off."


class Net:
    def __init__(self, folder=None, fetch=None, resolver=None):
        self.folder = Path(folder or os.environ.get("ENGINES_DATA", Path.home() / ".intel-engines")) / "cache"
        self.fetch, self.resolver, self.log, self.memory = fetch or self._http, resolver, [], {}

    def _http(self, url, body, headers, limit):
        r = urllib.request.Request(url, data=body, headers={"User-Agent": "fraud-intelligence-engines/1.1 (research)", "Accept": "application/json, */*", **headers})

        class Same(urllib.request.HTTPRedirectHandler):       # a redirect may not lead out of the list
            def redirect_request(self, req, fp, code, msg, hdrs, newurl):
                h = urllib.parse.urlsplit(newurl)
                if h.scheme != "https" or (h.hostname not in HOSTS and "rdap" not in (h.hostname or "")):
                    raise urllib.error.URLError("redirect to a host that is not on the list")
                return super().redirect_request(req, fp, code, msg, hdrs, newurl)
        with urllib.request.build_opener(Same).open(r, timeout=15) as x:
            return x.read(limit)

    def get(self, url, *, body=None, headers=None, days=1, limit=12_000_000, raw=False):
        """The answer as data (or text with raw=True). None when the host says it knows nothing of this."""
        host = urllib.parse.urlsplit(url).hostname
        if host not in HOSTS or not url.startswith("https://"):
            raise Missing(f"{host} is not on the list of hosts.", "live")
        key = url + (json.dumps(body, sort_keys=True) if body else "")
        if key in self.memory:
            return self.memory[key]
        import hashlib
        spot = self.folder / (hashlib.sha256(key.encode()).hexdigest()[:40] + ".txt")
        text = None
        if self.folder.is_dir() and spot.exists() and time.time() - spot.stat().st_mtime < days * 86400:
            text = spot.read_text("utf-8")
            self.log.append((host, "from the store"))
        else:
            try:
                got = self.fetch(url, json.dumps(body).encode() if body else None, {**({"Content-Type": "application/json"} if body else {}), **(headers or {})}, limit)
                text = got.decode("utf-8", "replace") if isinstance(got, bytes) else got
                self.log.append((host, "asked"))
            except urllib.error.HTTPError as e:
                self.log.append((host, f"answered {e.code}"))
                if e.code in (400, 404):
                    self.memory[key] = None
                    return None
                raise Missing(f"{host} answered with an error ({e.code}).", "live") from None
            except Exception as e:
                self.log.append((host, "not reached"))
                raise Missing(f"{host} could not be reached ({type(e).__name__}).", "live") from None
            try:
                self.folder.mkdir(parents=True, exist_ok=True)
                spot.write_text(text, "utf-8")
            except OSError:
                pass
        try:
            data = text if raw else json.loads(text)
        except ValueError:
            raise Missing(f"{host} sent something that is not readable.", "live") from None
        self.memory[key] = data
        return data

    def dns(self, name, kind="A"):
        """Records as text. An empty list means: asked, and there are none."""
        self.log.append(("DNS", kind))
        if self.resolver:
            return self.resolver(name, kind)
        try:
            import dns.exception
            import dns.resolver
        except ImportError:
            raise Missing("Install dnspython for DNS lookups.") from None
        try:
            return [(r.to_text().strip('"').replace('" "', ""), a.rrset.ttl) for a in [dns.resolver.resolve(name, kind, lifetime=6)] for r in a]
        except (dns.resolver.NoAnswer, dns.resolver.NXDOMAIN):
            return []
        except dns.exception.DNSException as e:
            raise Missing(f"The name server did not answer ({type(e).__name__}).", "live") from None


def live(case, out, what):
    """The connection, or None after noting what was not looked up."""
    if case.live and case.net:
        return case.net
    out.offline(what)
    return None


def q(s):
    return urllib.parse.quote(str(s), safe="")


def date_of(s):
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)", str(s or ""))
    from datetime import datetime
    return datetime(int(m[1]), int(m[2]), int(m[3])) if m else None
