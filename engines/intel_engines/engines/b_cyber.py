"""11 to 27: cyber."""
import csv
import io
import ipaddress
import statistics
import struct
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from ..core import checks
from ..core.extract import host_of
from ..core.net import date_of, live, q
from ..core.text import INDIA, KEYS, edits
from .a_open import BRANDS
from .common import *

OFFICIAL = {"sbi": "sbi.co.in onlinesbi.sbi sbi.bank.in", "onlinesbi": "onlinesbi.sbi", "hdfcbank": "hdfcbank.com hdfcbank.bank.in", "icicibank": "icicibank.com icici.bank.in", "axisbank": "axisbank.com axis.bank.in", "kotak": "kotak.com kotak.bank.in", "pnbindia": "pnbindia.in pnb.bank.in", "bankofbaroda": "bankofbaroda.in bankofbaroda.bank.in", "canarabank": "canarabank.com canarabank.bank.in", "rbi": "rbi.org.in", "npci": "npci.org.in", "sebi": "sebi.gov.in", "paytm": "paytm.com paytm.in", "phonepe": "phonepe.com", "amazon": "amazon.in amazon.com", "flipkart": "flipkart.com", "myntra": "myntra.com", "meesho": "meesho.com", "netflix": "netflix.com", "whatsapp": "whatsapp.com", "facebook": "facebook.com", "instagram": "instagram.com", "telegram": "telegram.org", "google": "google.com google.co.in", "microsoft": "microsoft.com", "apple": "apple.com", "irctc": "irctc.co.in irctc.com", "indiapost": "indiapost.gov.in", "dhl": "dhl.com", "fedex": "fedex.com", "bluedart": "bluedart.com", "delhivery": "delhivery.com", "uidai": "uidai.gov.in", "incometax": "incometax.gov.in", "epfindia": "epfindia.gov.in", "cybercrime": "cybercrime.gov.in", "parivahan": "parivahan.gov.in", "licindia": "licindia.in", "jio": "jio.com", "airtel": "airtel.in", "zerodha": "zerodha.com", "groww": "groww.in", "upstox": "upstox.com", "angelone": "angelone.in", "binance": "binance.com", "coinbase": "coinbase.com", "wazirx": "wazirx.com", "coindcx": "coindcx.com", "metamask": "metamask.io", "trustwallet": "trustwallet.com", "paypal": "paypal.com"}
GOOD = {d for v in OFFICIAL.values() for d in v.split()} | set("gmail.com outlook.com yahoo.com yahoo.co.in hotmail.com icloud.com rediffmail.com protonmail.com proton.me live.com github.com youtube.com x.com twitter.com linkedin.com wikipedia.org gov.in nic.in t.me wa.me redkross.org.in".split())
FREE = set("gmail.com outlook.com yahoo.com yahoo.co.in hotmail.com icloud.com rediffmail.com protonmail.com proton.me live.com aol.com mail.com yandex.com gmx.com zoho.com tutanota.com".split())
CHEAP = set("top xyz club online site icu live vip cfd sbs buzz rest bond cyou quest monster shop click link work fun space website lol pics hair skin beauty autos boats homes info cc ru cn tk ml ga cf gq".split())
TWO = {"co.in", "gov.in", "nic.in", "org.in", "net.in", "ac.in", "edu.in", "res.in", "bank.in", "fin.in", "co.uk", "org.uk", "gov.uk", "ac.uk", "com.au", "com.br", "co.za", "com.cn", "com.sg", "co.jp", "com.pk", "com.bd", "com.np", "com.my", "com.hk"}


def base(h):
    p = h.split(".")
    return ".".join(p[-3:]) if len(p) >= 3 and ".".join(p[-2:]) in TWO else ".".join(p[-2:])


def official(h):
    return base(h) in GOOD or h in GOOD or h.endswith((".gov.in", ".nic.in", ".bank.in"))


STAGES = [("Finding the target", r"\b(?:leaked list|knew my (?:name|details|address)|already knew|scann?(?:ed|ing) (?:our|the) (?:site|port|network)|recon)"), ("Getting in", r"\b(?:phishing|clicked (?:on )?(?:the|a) link|link par click|opened the attachment|password (?:was )?(?:guessed|leaked)|vpn login|exploit)"), ("Running something", r"\b(?:installed|install kiya|apk|ran the file|macro|powershell|script)"), ("Staying there", r"\b(?:accessibility|remote access|anydesk|teamviewer|new admin|scheduled task|startup|persist)"), ("Taking secrets", r"\b(?:otp|pin|password|credential|cookie|token|keylog)"), ("Moving on inside", r"\b(?:lateral|other (?:servers|computers)|domain controller|rdp)\b"), ("Taking data out", r"\b(?:data (?:was )?(?:stolen|copied|leaked|uploaded)|exfiltrat|uploaded to)"), ("Taking the money or doing harm", r"\b(?:debited|transferred|money (?:was )?(?:gone|taken|sent)|encrypted|ransom|paise (?:kat|gaye|chale)|sent (?:rs|₹|inr))")]


@engine(11, "CYBINT", "Cyber Intelligence", 1, "Places what happened on the steps of an attack and shows which step has no evidence yet.", "Describe what was clicked, installed or taken over.", "At which moment did the attacker get in, and what did they do next?")
def cybint(c, o):
    seen = {}
    for n, p in STAGES:
        h = hits(c, p, limit=3)
        if h:
            seen[n] = h[0]
    if len(seen) < 2:
        return
    for n, (m, sid, qu) in seen.items():
        o.fact(f"Step \"{n}\": the material says \"{cut(m.group(), 60)}\".", sid, m.group(), kind="matched", level=1)
    gap = [n for n, _ in STAGES[1:] if n not in seen and n not in ("Moving on inside",)]
    if gap:
        o.fact(f"There is nothing yet about: {listing(gap)}. Ask for it, because each step leaves its own traces.", "made", kind="inferred")


def indicators(c):
    """What can be put into a blocking list, with the reason. Never the person's own numbers and never official addresses."""
    out = []
    for e in c.get("domain", "url", "ip", "hash", "email", "crypto", "onion"):
        h = e.more.get("host") if e.kind == "url" else e.value.split("@")[1] if e.kind == "email" else e.value
        if e.kind in ("domain", "url") and official(h) or e.kind == "email" and (official(h) and h not in FREE):
            continue
        if e.kind == "ip":
            ip = ipaddress.ip_address(e.value)
            if not ip.is_global:
                continue
        out.append(e)
    return out


defang = lambda s: re.sub(r"^http", "hxxp", str(s)).replace(".", "[.]").replace("@", "[@]")


@engine(12, "CTI", "Cyber Threat Intelligence", 1, "Reads threat reports in the STIX format and writes the indicators of this case as a STIX 2.1 file for other tools.", "Add a STIX file, or material with links, domains, IP addresses or file hashes.", "Which technical traces could warn other people about the same attack?")
def cti(c, o):
    for f, d in jsons(c):
        if isinstance(d, dict) and d.get("type") == "bundle" and isinstance(d.get("objects"), list):
            k = Counter(x.get("type") for x in d["objects"] if isinstance(x, dict))
            o.fact(f"{f.name} is a STIX bundle with {count(sum(k.values()), 'object')}: {listing([f'{n} x {t}' for t, n in k.most_common()], 6)}.", f.id, kind="computed", check=lambda: sum(k.values()) == len([x for x in d["objects"] if isinstance(x, dict)]), n=[*k.values(), sum(k.values())])
            now = c.now.replace(tzinfo=None).isoformat()
            old = [x for x in d["objects"] if x.get("valid_until") and x["valid_until"] < now]
            if old:
                o.fact(f"{count(len(old), 'indicator')} in {f.name} {'has' if len(old) == 1 else 'have'} run out. Do not block by old entries without a new look.", f.id, old[0]["valid_until"], level=1, n=len(old))
    ind = [e for e in indicators(c) if e.kind in ("domain", "url", "ip", "hash", "email", "crypto")]
    if ind:
        t = c.now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        esc = lambda s: s.replace("\\", "\\\\").replace("'", "\\'")
        pat = {"domain": "[domain-name:value = '{}']", "url": "[url:value = '{}']", "email": "[email-addr:value = '{}']", "crypto": "[x-crypto-address:value = '{}']"}
        ob = []
        for e in ind:
            p = f"[file:hashes.'{ {32: 'MD5', 40: 'SHA-1', 64: 'SHA-256'}[len(e.value)] }' = '{e.value}']" if e.kind == "hash" else f"[{'ipv6' if ':' in e.value else 'ipv4'}-addr:value = '{e.value}']" if e.kind == "ip" else pat[e.kind].format(esc(e.value))
            ob.append({"type": "indicator", "spec_version": "2.1", "id": f"indicator--{uuid.uuid5(uuid.NAMESPACE_URL, e.kind + e.value)}", "created": t, "modified": t, "name": e.value, "description": "Named in a fraud case. Not proven harmful by itself.", "indicator_types": ["unknown"], "pattern": p, "pattern_type": "stix", "valid_from": t, "confidence": 30})
        c.exports["indicators.stix.json"] = json.dumps({"type": "bundle", "id": f"bundle--{uuid.uuid4()}", "objects": ob}, indent=1)
        o.fact(f"{count(len(ob), 'trace')} of this case {'is' if len(ob) == 1 else 'are'} ready as a STIX 2.1 file (indicators.stix.json) with low confidence, so that nobody blocks them unseen.", "made", kind="computed", check=lambda: len(json.loads(c.exports["indicators.stix.json"])["objects"]) == len(ind), n=len(ob))


@engine(13, "TECHINT", "Technical Intelligence", 1, "Reads devices, apps, versions and browser strings in the material and spots remote-control tools.", "Add a login notice, a user agent, app names or device details.", "Which devices, apps and versions are named, and which of them belong to the attacker?")
def techint(c, o):
    for m, sid, qu in hits(c, r"Mozilla/5\.0 \([^)]{5,200}\)[^\n\"]{0,200}", 0, 8):
        ua = m.group()
        osn = next((n for n, p in [("Android", r"Android ([\d.]+)"), ("iPhone", r"iPhone OS ([\d_]+)"), ("Windows", r"Windows NT ([\d.]+)"), ("Mac", r"Mac OS X ([\d_.]+)"), ("Linux", r"Linux")] if re.search(p, ua)), "an unknown system")
        br = re.search(r"(Edg|OPR|SamsungBrowser|CriOS|Chrome|Firefox|FxiOS|Version)/([\d.]+)", ua)
        o.fact(f"A browser string names {osn}{' and ' + {'Edg': 'Edge', 'OPR': 'Opera', 'CriOS': 'Chrome', 'FxiOS': 'Firefox', 'Version': 'Safari'}.get(br[1], br[1]) + ' ' + br[2].split('.')[0] if br else ''}. Compare it with the devices the person really owns.", sid, cut(ua, 200), level=1, ver=br[2].split(".")[0] if br else "")
        if re.search(r"HeadlessChrome|PhantomJS|python-requests|curl/|Selenium", ua):
            o.fact("This browser string belongs to an automatic program, not to a person.", sid, cut(ua, 200), level=2)
    for m, sid, qu in hits(c, r"\b(any ?desk|team ?viewer|quick ?support|rustdesk|airdroid|ultraviewer|ammyy|screen ?connect|supremo|alpemix|zoho assist|iperius|hoptodesk)\b"):
        o.fact(f"{m[1]} was used. It lets another person see and control the device. Its own log holds the partner's ID and the times, so save it before the app is removed.", sid, m[1], level=2, kind="matched", value=m[1].lower().replace(" ", ""))
    for m, sid, qu in hits(c, r"\b(?:android|ios|windows)\s(?:version\s)?(\d{1,2}(?:\.\d+)*)\b", limit=5):
        o.fact(f"A device runs {m.group()}.", sid, m.group())


# ---- Network recordings ----
def packets(f):
    """(time, src, sport, dst, dport, protocol, length, payload) from pcap and pcapng."""
    if "pk" in f.meta:
        return f.meta["pk"]
    d, out = f.data, []

    def frame(ts, link, p):
        if link == 1:
            t, p = p[12:14], p[14:]
            while t in (b"\x81\x00", b"\x88\xa8"):
                t, p = p[2:4], p[4:]
        elif link == 113:
            t, p = p[14:16], p[16:]
        elif link == 276:
            t, p = p[0:2], p[20:]
        else:
            t = b"\x08\x00" if p[:1] and p[0] >> 4 == 4 else b"\x86\xdd"
            p = p[4:] if link == 0 else p
        if t == b"\x08\x00" and len(p) >= 20:
            h, pr, a, b, n = (p[0] & 15) * 4, p[9], p[12:16], p[16:20], struct.unpack(">H", p[2:4])[0]
            body = p[h:n] if n >= h else p[h:]
        elif t == b"\x86\xdd" and len(p) >= 40:
            pr, a, b, n, body = p[6], p[8:24], p[24:40], struct.unpack(">H", p[4:6])[0] + 40, p[40:]
        else:
            return
        s = t_ = 0
        pay = b""
        if pr in (6, 17) and len(body) >= 8:
            s, t_ = struct.unpack(">HH", body[:4])
            pay = body[(body[12] >> 4) * 4:] if pr == 6 and len(body) > 12 else body[8:]
        out.append((ts, str(ipaddress.ip_address(a)), s, str(ipaddress.ip_address(b)), t_, {6: "TCP", 17: "UDP", 1: "ICMP", 58: "ICMP"}.get(pr, str(pr)), n, pay[:1500]))
    if f.kind == "pcap":
        e = "<" if d[:4] in (b"\xd4\xc3\xb2\xa1", b"\x4d\x3c\xb2\xa1") else ">"
        div = 1e9 if d[:4] in (b"\x4d\x3c\xb2\xa1", b"\xa1\xb2\x3c\x4d") else 1e6
        link, i = struct.unpack(e + "I", d[20:24])[0] & 0xffff, 24
        while i + 16 <= len(d) and len(out) < 300_000:
            s, u, n, _ = struct.unpack(e + "IIII", d[i:i + 16])
            frame(s + u / div, link, d[i + 16:i + 16 + n])
            i += 16 + n
    else:
        i, e, links, res = 0, "<", [], []
        while i + 12 <= len(d) and len(out) < 300_000:
            if d[i:i + 4] == b"\x0a\x0d\x0d\x0a":
                e = "<" if d[i + 8:i + 12] == b"\x4d\x3c\x2b\x1a" else ">"
                links, res = [], []
            k, n = struct.unpack(e + "II", d[i:i + 8])
            if n < 12:
                break
            b = d[i + 8:i + n - 4]
            if k == 1:
                links.append(struct.unpack(e + "H", b[:2])[0])
                r, j = 1e6, 8
                while j + 4 <= len(b):
                    oc, ol = struct.unpack(e + "HH", b[j:j + 4])
                    if oc == 0:
                        break
                    if oc == 9:
                        r = 2 ** (b[j + 4] & 127) if b[j + 4] & 128 else 10 ** b[j + 4]
                    j += 4 + (ol + 3) // 4 * 4
                res.append(r)
            elif k == 6 and len(b) >= 20:
                x, hi, lo, cl, _ = struct.unpack(e + "IIIII", b[:20])
                frame(((hi << 32) | lo) / res[x], links[x], b[20:20 + cl])
            i += n
    f.meta["pk"] = out
    return out


def dns_name(p):
    """The name asked for in a DNS packet."""
    if len(p) < 17 or p[4:6] == b"\0\0":
        return None
    i, parts = 12, []
    while i < len(p) and p[i] and p[i] < 64:
        parts.append(p[i + 1:i + 1 + p[i]].decode("latin-1"))
        i += 1 + p[i]
    return ".".join(parts).lower() or None


def sni(p):
    """The site name a browser sends in the clear when it opens an encrypted connection."""
    if p[:1] != b"\x16" or len(p) < 50 or p[5] != 1:
        return None
    m = re.search(rb"\x00\x00.{2}.{2}\x00(.{2})", p[43:], re.S)
    i = p.find(b"\x00\x00", 60)
    while 0 <= i < len(p) - 9:
        l1, l2, t, n = struct.unpack(">HHBH", p[i + 2:i + 9])
        if t == 0 and l1 == l2 + 2 and n + 3 == l2 and i + 9 + n <= len(p) and re.fullmatch(rb"[a-zA-Z0-9.-]{4,}", p[i + 9:i + 9 + n]):
            return p[i + 9:i + 9 + n].decode().lower()
        i = p.find(b"\x00\x00", i + 1)
    return None if m is None else None


def pcaps(c):
    return [f for f in c.files if f.kind in ("pcap", "pcapng")]


@engine(14, "NETINT", "Network Intelligence", 1, "Reads a network recording: who spoke with whom, which sites were opened, and connections that repeat like a clock.", "Add a network recording (pcap or pcapng) of your own network.", "Which network connections or addresses are described?")
def netint(c, o):
    for f in pcaps(c):
        pk = packets(f)
        if not pk:
            o.need(f"{f.name} holds no readable internet traffic.")
            continue
        vol, conv = Counter(), defaultdict(list)
        for t, a, sp, b, dp, pr, n, pay in pk:
            vol[tuple(sorted((a, b)))] += n
            if dp and (dp < 1024 or dp in (1433, 3306, 3389, 4444, 5555, 8000, 8080, 8443, 9001)) or not sp:
                conv[(a, b, dp, pr)].append((t, n))
        o.fact(f"{f.name}: {count(len(pk), 'packet')} in {pk[-1][0] - pk[0][0]:,.0f} seconds between {count(len({x for p in pk for x in (p[1], p[3])}), 'address', 'addresses')}. The most data flowed between {vol.most_common(1)[0][0][0]} and {vol.most_common(1)[0][0][1]}.", f.id, kind="computed", check=lambda: sum(vol.values()) == sum(p[6] for p in pk), n=[len(pk), round(pk[-1][0] - pk[0][0]), len({x for p in pk for x in (p[1], p[3])})], top=vol.most_common(1)[0][0])
        for (a, b, dp, pr), v in conv.items():
            # Starts of a connection: packets that follow a pause of more than 2 seconds.
            st = [t for i, (t, _) in enumerate(v) if i == 0 or t - v[i - 1][0] > 2]
            if len(st) >= 6:
                gap = [y - x for x, y in zip(st, st[1:])]
                mean = statistics.mean(gap)
                if mean >= 5 and statistics.pstdev(gap) / mean < .12:
                    o.fact(f"{a} contacted {b} on port {dp} {len(st)} times, every {mean:.0f} seconds. A steady beat like this fits a program that reports to its controller, but also harmless updates.", f.id, level=2, kind="computed", check=lambda st=st, m=mean: near((st[-1] - st[0]) / (len(st) - 1), m), value=b, n=[len(st), round(mean), dp], frm=a)
        names = Counter(x for p in pk if p[4] == 53 for x in [dns_name(p[7])] if x) + Counter(x for p in pk if p[4] in (443, 8443) for x in [sni(p[7])] if x)
        for h, n in names.most_common(6):
            o.fact(f"A device in {f.name} asked for {h} ({count(n, 'time')}).", f.id, level=0 if official(h) else 1, value=h, n=n)
        long = [h for h in names if max(map(len, h.split("."))) > 45]
        if len(long) >= 5:
            o.fact(f"{len(long)} name requests have very long parts, for example under {base(long[0])}. Data can be smuggled out that way.", f.id, level=2, kind="matched", value=base(long[0]), n=len(long))
        clear = [p for p in pk if p[4] in (21, 23, 80, 110, 143) and re.search(rb"(?i)pass(?:word|wd)?=|^PASS |Authorization: Basic", p[7])]
        if clear:
            o.fact(f"A password went over the network unencrypted to {clear[0][3]} (port {clear[0][4]}). Change it now.", f.id, level=2, kind="matched", value=clear[0][3], port=clear[0][4])


@engine(15, "INFRAINT", "Internet and Infrastructure Intelligence", 1, "Groups sites, addresses and senders that seem to be run together, by name pattern, shared address or shared code.", "Add two or more links, domains or emails.", "Which sites, senders or numbers appear together or look alike?")
def infraint(c, o):
    hs = [h for h in c.hosts if not official(h)]
    bases = sorted({base(h) for h in hs})
    group = defaultdict(set)
    for h in hs:
        group[base(h)].add(h)
    for b, g in group.items():
        if len(g) >= 2:
            o.fact(f"{listing(sorted(g))} belong to one domain, {b}, so one owner controls them all.", c.hosts[sorted(g)[0]].source, c.hosts[sorted(g)[0]].shown, level=1, value=b, g=sorted(g))
    for i, a in enumerate(bases):
        for b in bases[i + 1:]:
            x, y = a.split(".")[0], b.split(".")[0]
            strip = lambda s: re.sub(r"[\d-]+", "", s)
            if len(strip(x)) >= 5 and (strip(x) == strip(y) or len(x) > 7 and edits(x, y) <= 2):
                e = next(v for k, v in c.hosts.items() if base(k) == a)
                o.fact(f"{a} and {b} are built by the same pattern. Look for more names of this kind.", e.source, a, level=1, kind="inferred", value=a, other=b)
    tr = defaultdict(set)
    for f in c.files:
        for x in re.findall(r"\b(?:UA-\d{4,10}-\d{1,4}|G-[A-Z0-9]{8,12}|GTM-[A-Z0-9]{5,9})\b", f.text):
            tr[x].add(f.id)
    for x, s in tr.items():
        if len(s) > 1:
            o.fact(f"The tracking code {x} stands in {len(s)} saved pages. They are run by the same people.", sorted(s)[0], x, level=2, value=x, n=len(s))
    if hs and not o.facts:
        o.clear(f"{count(len(hs), 'host')} compared. No shared pattern was found in this case.")


REC = re.compile(r"(?m)^([\w.-]+\.)\s+(\d+)\s+IN\s+(A|AAAA|MX|TXT|NS|CNAME|SOA)\s+(.+)$")


@engine(16, "DNS", "DNS Intelligence", 1, "Reads DNS records: where a name points, how short-lived the records are, and whether its email can be forged.", "Add a domain with live lookups on, or the output of the dig command.", "Which domain names are used, and what are they used for?", live=True)
def dnsint(c, o):
    rows = [(m[1].rstrip(".").lower(), int(m[2]), m[3], m[4].strip(), sid, m.group()) for sid, (_, t) in c.sources.items() for m in REC.finditer(t)]
    todo = [h for h in {base(h): 1 for h in c.hosts if not h.endswith(".onion")} if h not in {r[0] for r in rows}][:6]
    if todo and c.live and c.net:
        for h in todo:
            for k in ("A", "MX", "TXT", "NS"):
                rows += [(h, ttl, k, v, c.hosts.get(h, next(iter(c.hosts.values()))).source, "") for v, ttl in c.net.dns(h, k)]
            rows += [("_dmarc." + h, ttl, "TXT", v, c.hosts.get(h, next(iter(c.hosts.values()))).source, "") for v, ttl in c.net.dns("_dmarc." + h, "TXT")]
    elif todo:
        o.offline(f"DNS records of {listing(todo, 3)}")
    by = defaultdict(list)
    for r in rows:
        by[r[0]].append(r)
    for h, rs in by.items():
        if h.startswith("_dmarc."):
            continue
        a = [r for r in rs if r[2] in ("A", "AAAA")]
        if a:
            o.fact(f"{h} points to {listing([r[3] for r in a], 4)}.", a[0][4], a[0][5], level=1, value=h, ips=[r[3] for r in a])
        if len({r[3] for r in a}) >= 4 and min(r[1] for r in a) <= 300 and len({r[3].rsplit(".", 2)[0] for r in a}) >= 3:
            o.fact(f"{h} points to {len(a)} addresses in different networks for only {min(r[1] for r in a)} seconds at a time. Networks of hijacked devices do this, and so do large delivery networks.", a[0][4], a[0][5], level=1, kind="inferred", value=h, n=[len(a), min(r[1] for r in a)])
        tx = [r for r in rs if r[2] == "TXT" and "v=spf1" in r[3]]
        dm = [r for r in by.get("_dmarc." + h, []) if "v=DMARC1" in r[3]]
        if any(r[2] == "MX" for r in rs) or tx or dm:
            pol = re.search(r"\bp=(\w+)", dm[0][3])[1].lower() if dm and re.search(r"\bp=(\w+)", dm[0][3]) else None
            weak = [w for w, ok in {"no SPF record": not tx, "an SPF record that lets anyone send": bool(tx) and re.search(r"\+all|\?all", tx[0][3]), "no DMARC record": not dm, "a DMARC record that only watches": pol == "none"}.items() if ok]
            r = (tx or dm or rs)[0]
            o.fact(f"Email of {h}: {listing(weak)}. Others can forge its sender." if weak else f"Email of {h} is protected by SPF and DMARC (policy {pol}).", r[4], r[5], level=1 if weak else 0, kind="matched", value=h)


@engine(17, "DOMAININT", "Domain Intelligence", 1, "Compares domain names with real brands, spots look-alike letters and cheap endings, and reads the registration date.", "Add a link, domain or email address.", "Which organisation does the web address pretend to belong to?", live=True)
def domainint(c, o):
    done = set()
    for h, e in c.hosts.items():
        b = base(h)
        if b in done or h.endswith(".onion"):
            continue
        done.add(b)
        if official(h):
            if b not in FREE and not o.facts:
                o.clear(f"{h} is a known official address. Still check that the link really opened there.")
            continue
        name, end = b.split(".")[0], b.split(".")[-1]
        shown = name
        if name.startswith("xn--"):
            try:
                shown = name.encode().decode("idna")
            except UnicodeError:
                pass
            o.see(e, f"{b} is written in other letters than it seems (it shows as \"{shown}\"). Look-alike letters are a common trick.", 2, "computed", None, shown=shown)
        plain = re.sub(r"[^a-z]", "", shown.lower().translate(str.maketrans("0135@", "oiesa")).replace("rn", "m").replace("vv", "w"))
        why = None
        parts = re.split(r"[-\d.]+", h.lower())
        for br, doms in OFFICIAL.items():
            if br in parts or len(br) >= 5 and br in plain:
                why = f"uses the name \"{br}\", but the real address is {doms.split()[0]}"
            elif len(br) >= 6 and 0 < edits(plain, br) <= 1 + (len(br) > 9):
                why = f"is nearly the same as \"{br}\", whose real address is {doms.split()[0]}"
            if why:
                o.see(e, f"{h} {why}.", 2, "matched", None, real=doms)
                break
        if not why:
            w = [x for x in BRANDS if x in parts]
            if w:
                o.see(e, f"{h} carries the word \"{w[0]}\" but is not an address of that organisation known to this tool. Check it on the organisation's own site.", 1, "matched")
        if end in CHEAP:
            o.see(e, f"The ending .{end} is cheap and often used for short-lived sites. That alone proves nothing.", 1 if why else 0, "matched")
        if len(re.findall(r"\d", name)) >= 4 or name.count("-") >= 3:
            o.see(e, f"The name {b} is built from many digits or hyphens, as made by a program.", 1, "matched")
        net = live(c, o, "The registration date of each domain")
        if net:
            r = net.get(f"https://rdap.org/domain/{q(b)}", headers={"Accept": "application/rdap+json"})
            if r is None:
                o.see(e, f"The registry knows no domain {b}. It is not registered, or no longer.", 1)
                continue
            ev = {x.get("eventAction"): x.get("eventDate") for x in r.get("events", [])}
            made = date_of(ev.get("registration"))
            reg = next((v[3] for x in r.get("entities", []) if "registrar" in x.get("roles", []) for v in (x.get("vcardArray") or [0, []])[1] if v[0] == "fn"), None)
            if made:
                age = (c.now - made).days
                o.see(e, f"{b} was registered on {day(made)}, {count(age, 'day')} ago{' through ' + reg if reg else ''}.", 2 if age < 90 else 1 if age < 365 else 0, "computed", lambda m=made, a=age: m + timedelta(days=a) <= c.now < m + timedelta(days=a + 1), made=str(made), age=age, reg=reg)


@engine(18, "IP", "IP Intelligence", 1, "Says what kind of address an IP is, what is hidden inside it, and who runs the network.", "Add an IP address.", "Which IP addresses are named, and what did they do?", live=True)
def ipint(c, o):
    for e in c.get("ip")[:15]:
        ip = ipaddress.ip_address(e.value)
        if ip in ipaddress.ip_network("100.64.0.0/10") if ip.version == 4 else False:
            o.see(e, f"{ip} is shared by many customers of one provider. To find one of them, the provider needs the exact time and the port.", 1)
        elif ip.is_loopback or ip.is_private or ip.is_link_local:
            o.see(e, f"{ip} is an address inside a home or office network. It says nothing about who was outside.", 0)
        elif ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            o.see(e, f"{ip} is no address of a real computer.", 1)
        else:
            o.see(e, f"{ip} is a public address. Only the provider can name the customer, and only to police. The exact time with time zone is needed.", 1)
            if ip.version == 6 and ip.teredo:
                o.see(e, f"Inside {ip} stands another address, {ip.teredo[1]}: the real one behind a tunnel.", 2, "computed", None, inner=str(ip.teredo[1]))
            if ip.version == 6 and ip.sixtofour:
                o.see(e, f"Inside {ip} stands the address {ip.sixtofour}.", 2, "computed", None, inner=str(ip.sixtofour))
            net = live(c, o, "Tor list and network owner of each IP address")
            if net:
                ex = net.get("https://check.torproject.org/torbulkexitlist", raw=True) or ""
                if str(ip) in ex.split():
                    o.see(e, f"{ip} is on today's list of Tor exits. The real address behind it is hidden.", 2, "matched")
                r = net.get(f"https://rdap.org/ip/{ip}", headers={"Accept": "application/rdap+json"}) or {}
                if r.get("name"):
                    o.see(e, f"{ip} belongs to the network {r['name']}{' in ' + r['country'] if r.get('country') else ''}.", 1, "matched", None, owner=r["name"], country=r.get("country"))
            if e.value == str(ip) and not re.search(r"\d{1,2}:\d{2}", e.quote):
                o.need(f"The exact time with time zone for {ip}. Without it a provider cannot answer.")


API = {"VirtualAllocEx": "writes into other programs", "WriteProcessMemory": "writes into other programs", "CreateRemoteThread": "runs code inside other programs", "SetWindowsHookEx": "can read the keyboard", "GetAsyncKeyState": "can read the keyboard", "CryptEncrypt": "encrypts data", "InternetOpenUrl": "loads from the internet", "URLDownloadToFile": "loads files from the internet", "IsDebuggerPresent": "checks whether it is being examined", "GetClipboardData": "reads the clipboard", "BitBlt": "takes pictures of the screen"}
PERMS = {"BIND_ACCESSIBILITY_SERVICE": "can read the screen and press buttons", "RECEIVE_SMS": "reads incoming SMS, also OTPs", "READ_SMS": "reads all SMS", "SEND_SMS": "sends SMS", "SYSTEM_ALERT_WINDOW": "draws over other apps", "BIND_NOTIFICATION_LISTENER_SERVICE": "reads all notifications", "REQUEST_INSTALL_PACKAGES": "installs further apps", "CALL_PHONE": "makes calls", "READ_CONTACTS": "reads the contacts", "BIND_DEVICE_ADMIN": "can block its own removal", "READ_CALL_LOG": "reads the call list", "RECORD_AUDIO": "records sound", "MANAGE_EXTERNAL_STORAGE": "reads all files", "QUERY_ALL_PACKAGES": "sees all installed apps"}


def entropy(b):
    n = len(b)
    return -sum(v / n * math.log2(v / n) for v in Counter(b).values()) if n else 0


def strings16(b):
    """Texts in a binary Android manifest, which are stored as UTF-16 or UTF-8."""
    return set(x.decode("latin-1") for x in re.findall(rb"[\x20-\x7e]{4,}", b)) | set(x.decode("utf-16-le") for x in re.findall(rb"(?:[\x20-\x7e]\x00){4,}", b))


@engine(19, "MALINT", "Malware Intelligence", 1, "Looks inside programs, apps, documents and scripts without running them, and says what they are able to do.", "Add the suspicious file itself (APK, EXE, PDF, Office file or script).", "Which file or app was installed, and what happened afterwards?")
def malint(c, o):
    for f in c.files:
        if f.kind == "apk":
            s = strings16(f.meta.get("manifest", b""))
            has = sorted({p for p in PERMS if any(x.endswith(p) for x in s)})
            pk = next((x for x in s if re.fullmatch(r"[a-z][a-z0-9_]*(?:\.[a-z0-9_]+){1,5}", x) and not x.startswith(("android", "com.google", "androidx"))), None)
            o.fact(f"{f.name} is an Android app{' named ' + pk if pk else ''} with {count(len(f.meta.get('names', [])), 'file')} inside. Its fingerprint is {f.sha256[:16]}...", f.id, level=1, value=f.sha256, pk=pk, n=len(f.meta.get("names", [])))
            for p in has:
                o.fact(f"{f.name} {PERMS[p]} ({p}).", f.id, p, level=2 if p in ("BIND_ACCESSIBILITY_SERVICE", "RECEIVE_SMS", "READ_SMS", "BIND_DEVICE_ADMIN", "REQUEST_INSTALL_PACKAGES", "BIND_NOTIFICATION_LISTENER_SERVICE") else 1)
            if {"BIND_ACCESSIBILITY_SERVICE", "RECEIVE_SMS"} <= set(has) or {"READ_SMS", "SYSTEM_ALERT_WINDOW"} <= set(has):
                o.fact(f"{f.name} can see the screen and read OTPs at the same time. With that, payments can be made without the owner noticing.", f.id, level=2, kind="inferred")
            dex = b"".join(f.meta.get("dex", []))
            for u in sorted({x.decode() for x in re.findall(rb"https?://[\w.-]+\.[a-z]{2,}[\w./-]{0,60}", dex)})[:40]:
                h = host_of(u)
                if not re.search(r"android|google|apache|w3\.org|schema|xml|github|facebook|adobe|jetbrains|kotlin", h):
                    o.fact(f"{f.name} holds the address {defang(u)}.", f.id, level=1, value=h, url=u)
            if inner := [n for n in f.meta.get("names", []) if n.endswith((".apk", ".dex")) and not re.fullmatch(r"classes\d*\.dex", n)]:
                o.fact(f"{f.name} carries another app inside: {inner[0]}. The first app then only opens the door for the second.", f.id, inner[0], level=2)
        elif f.kind == "exe":
            pefile = need_lib("pefile")
            pe = pefile.PE(data=f.data, fast_load=False)
            t = datetime(1970, 1, 1) + timedelta(seconds=pe.FILE_HEADER.TimeDateStamp)
            o.fact(f"{f.name} is a Windows {'library' if pe.is_dll() else 'program'}. It says it was built on {day(t)}. That date can be set freely. Its fingerprint is {f.sha256[:16]}...", f.id, level=1, value=f.sha256, t=str(t))
            for s in pe.sections:
                en = entropy(s.get_data())
                if en > 7.2 and s.SizeOfRawData > 4096:
                    o.fact(f"{f.name}: the part {s.Name.rstrip(chr(0).encode()).decode('latin-1')} is packed or encrypted (disorder {en:.1f} of 8). Its real code shows only when it runs.", f.id, level=2, kind="computed", check=lambda s=s, en=en: near(s.get_entropy(), en, 1e-6), en=round(en, 1))
            im = {i.name.decode() for d in getattr(pe, "DIRECTORY_ENTRY_IMPORT", []) for i in d.imports if i.name}
            for k, w in API.items():
                hit = next((x for x in im if x.startswith(k)), None)
                if hit:
                    o.fact(f"{f.name} {w} ({hit}). Honest programs may do this too.", f.id, hit, level=1)
            if not pe.OPTIONAL_HEADER.DATA_DIRECTORY[4].Size:
                o.fact(f"{f.name} carries no signature of a maker.", f.id, level=1, kind="matched")
        elif f.kind == "pdf" and (f.meta.get("js") or f.meta.get("launch") or f.meta.get("embedded")):
            o.fact(f"{f.name} holds {listing([w for k, w in {'js': 'a script', 'launch': 'a command that starts a program', 'embedded': 'a hidden file'}.items() if f.meta.get(k)])}. A bill, notice or statement needs none of this.", f.id, level=2, kind="matched")
        elif f.kind in ("docx", "xlsx", "pptx") and (f.meta.get("macros") or f.meta.get("remote")):
            if f.meta.get("macros"):
                o.fact(f"{f.name} holds macros, which are small programs. Do not press \"Enable content\".", f.id, level=2, kind="matched")
            for u in [u for u in f.meta.get("remote", []) if re.search(r"\.dot|template|\.hta|\.rtf", u, re.I)][:3]:
                o.fact(f"{f.name} loads something from {defang(u)} when it is opened.", f.id, u, level=2, url=u)
        elif f.kind in ("text", "html") and f.meta.get("ext") in ("ps1", "bat", "cmd", "js", "vbs", "hta", "sh", "txt", "py", "html"):
            for n, p in {"a hidden (encoded) PowerShell command": r"powershell[^\n]{0,80}-(?:e|enc|encodedcommand)\b", "a download with a Windows tool": r"certutil[^\n]{0,60}-urlcache|bitsadmin[^\n]{0,60}/transfer|mshta\s+https?:", "a command loaded from the internet and run at once": r"\b(?:iex|invoke-expression)\b[^\n]{0,80}(?:http|download)|curl[^\n|]{0,120}\|\s*(?:ba)?sh", "switching off virus protection": r"Set-MpPreference[^\n]{0,60}Disable|DisableRealtimeMonitoring"}.items():
                m = re.search(p, f.text, re.I)
                if m:
                    o.fact(f"{f.name} holds {n}.", f.id, m.group(), level=2)
    if any(f.kind in ("apk", "exe", "elf", "pdf", "docx", "xlsx") for f in c.files) and not o.facts:
        o.clear("The files were looked at without running them. Nothing harmful was found. New malware can still be missed.")


def cves(c):
    return c.get("cve")[:20]


@engine(20, "VULNINT", "Vulnerability Intelligence", 1, "Reads vulnerability numbers and scores, and works the score out again from its parts.", "Add a CVE number, a scan report or a CVSS vector.", "Which software and versions are affected, and are they in use?", live=True)
def vulnint(c, o):
    for m, sid, qu in hits(c, r"CVSS:3\.[01]/(?:[A-Z]{1,2}:[A-Z]/?){8,}"):
        s = checks.cvss31(m.group().rstrip("/"))
        if s is not None:
            said = re.search(r"\b(?:score|base)\D{0,12}(\d{1,2}\.\d)\b", qu, re.I)
            o.fact(f"The vector {m.group().rstrip('/')} gives a score of {s} of 10{', not ' + said[1] + ' as the text says' if said and float(said[1]) != s else ''}.", sid, m.group(), level=2 if s >= 7 else 1, kind="computed", score=s)
    for e in cves(c):
        y = int(e.value.split("-")[1])
        o.see(e, f"{e.value} names a weakness numbered in {y}{'. It is old, so a repair has most likely existed for years' if c.now.year - y >= 3 else ''}.", 1, year=y)
        net = live(c, o, "The official record of each vulnerability")
        if net:
            r = net.get(f"https://services.nvd.nist.gov/rest/json/cves/2.0?cveId={e.value}") or {}
            v = (r.get("vulnerabilities") or [{}])[0].get("cve")
            if not v:
                o.see(e, f"The national database holds no record of {e.value}. The number may be made up or not yet published.", 1)
                continue
            d = next((x["value"] for x in v.get("descriptions", []) if x.get("lang") == "en"), "")
            mt = next((v["metrics"][k][0]["cvssData"] for k in ("cvssMetricV31", "cvssMetricV30", "cvssMetricV40") if v.get("metrics", {}).get(k)), None)
            o.see(e, f"{e.value}: {cut(d, 220)}" + (f" Score {mt['baseScore']}." if mt else ""), 2 if mt and mt["baseScore"] >= 7 else 1, "matched", (lambda mt=mt: checks.cvss31(mt["vectorString"]) == mt["baseScore"]) if mt and mt["vectorString"].startswith("CVSS:3") else None, record=d[:400], score=mt and mt["baseScore"])


@engine(21, "EXPLOIT", "Exploitation Intelligence", 1, "Says which weakness to repair first: those already used in attacks, then those likely to be used.", "Add CVE numbers and switch live lookups on.", "Is there a sign that a weakness is already being used against someone?", live=True)
def exploit(c, o):
    cs = cves(c)
    if not cs:
        return
    net = live(c, o, "The lists of weaknesses already used in attacks (CISA KEV) and likely to be used (EPSS)")
    if not net:
        return
    kev = {x["cveID"]: x for x in (net.get("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json") or {}).get("vulnerabilities", [])}
    ep = {x["cve"]: x for x in (net.get("https://api.first.org/data/v1/epss?cve=" + ",".join(e.value for e in cs)) or {}).get("data", [])}
    order = sorted(cs, key=lambda e: (e.value not in kev, -float(ep.get(e.value, {}).get("epss", 0))))
    for i, e in enumerate(order):
        k, p = kev.get(e.value), float(ep.get(e.value, {}).get("epss", 0))
        if k:
            o.see(e, f"Repair {e.value} first ({k['vendorProject']} {k['product']}). It is on the list of weaknesses already used in attacks since {k['dateAdded']}{', also for ransomware' if k.get('knownRansomwareCampaignUse') == 'Known' else ''}.", 2, "matched", None, kev=k)
        elif e.value in ep:
            o.see(e, f"{e.value}: the chance of being attacked in the next 30 days is put at {p * 100:.1f}%.", 2 if p >= .1 else 0, "matched", None, epss=p, pct=f"{p * 100:.1f}")


ACTORS = {"Lazarus Group": "hidden cobra, apt38, bluenoroff, tradertraitor, andariel, zinc, diamond sleet", "Transparent Tribe": "apt36, mythic leopard, earth karkaddan", "SideCopy": "sidecopy", "SideWinder": "rattlesnake, razor tiger, t-apt-04", "Patchwork": "dropping elephant, apt-c-09, chinastrats", "Bitter": "t-apt-17, apt-c-08", "DoNot Team": "apt-c-35, donot", "Scattered Spider": "unc3944, octo tempest, 0ktapus, muddled libra", "FIN7": "carbon spider, sangria tempest", "Carbanak": "anunak", "LockBit": "lockbit", "ALPHV": "blackcat", "Cl0p": "clop, ta505, fin11", "Akira": "akira ransomware", "Black Basta": "blackbasta", "Qilin": "agenda ransomware", "RansomHub": "ransomhub", "Smishing Triad": "smishing triad", "Magecart": "magecart", "Kimsuky": "apt43, emerald sleet, velvet chollima", "APT28": "fancy bear, forest blizzard, sofacy", "APT29": "cozy bear, midnight blizzard, nobelium", "APT41": "winnti, brass typhoon, double dragon", "MuddyWater": "mango sandstorm, seedworm", "Volt Typhoon": "volt typhoon, bronze silhouette"}


@engine(22, "ACTOR", "Threat Actor Intelligence", 1, "Finds names of known attack groups under all their aliases, and sorts the traces into the four corners of the diamond model.", "Add a report or message that names a group or shows technical traces.", "Does anyone claim to belong to a group, and what would show whether that is true?")
def actor(c, o):
    for name, al in ACTORS.items():
        words = [name.lower(), *al.split(", ")]
        h = hits(c, r"\b(?:" + "|".join(re.escape(w) for w in words if len(w) > 5 or w.startswith(("apt", "fin"))) + r")\b", limit=1)
        if h:
            m, sid, qu = h[0]
            o.fact(f"The material names \"{m.group()}\", known in public reports as {name}. A name proves nothing. Others use such names to frighten.", sid, m.group(), level=1, kind="matched", value=name)
    ind = indicators(c)
    tools = [e for e in c.get("package")] + [f for f in c.files if f.kind in ("apk", "exe")]
    if o.facts or len(ind) >= 2:
        pay = c.get("upi", "account", "crypto")
        o.fact(f"Diamond model. Adversary: not known. Tools: {len(tools)}. Infrastructure: {count(len(ind), 'technical trace')} and {count(len(pay), 'payment address', 'payment addresses')}. Target: the person or firm in this case. The infrastructure is the best corner to go on from.", "made", kind="computed", n=[len(tools), len(ind), len(pay)])


@engine(23, "IOC", "Indicator Intelligence", 1, "Collects every technical trace, writes it so that nobody clicks it by accident, and makes a list for blocking.", "Add links, domains, IP addresses, email addresses or file hashes.", "Which technical details could be used to recognise the same attack elsewhere?")
def ioc(c, o):
    ind = indicators(c)
    for e in ind[:14]:
        n = len(c.where(e.kind, e.value))
        kind = {"hash": {32: "MD5", 40: "SHA-1", 64: "SHA-256"}.get(len(e.value), "hash")}.get(e.kind, e.kind)
        o.see(e, f"{kind}: {defang(e.value) if e.kind != 'hash' else e.value}. Seen in {count(n, 'source')}.", 1, n=n, safe=defang(e.value))
        if e.kind == "hash" and len(e.value) == 32:
            o.need("MD5 fingerprints can be forged. Ask for the SHA-256 of the same file.")
    for f in c.files:
        if f.kind in ("apk", "exe", "elf", "dex"):
            o.fact(f"File fingerprint of {f.name} (SHA-256): {f.sha256}.", f.id, f.sha256, level=1, value=f.sha256)
    if ind:
        s = io.StringIO()
        w = csv.writer(s)
        w.writerow(["type", "value", "written safely", "sources", "note"])
        for e in ind:
            v = e.value if e.value[:1] not in "=+-@" else "'" + e.value
            w.writerow([e.kind, v, defang(e.value), " ".join(c.where(e.kind, e.value)), "named in a case, not proven harmful"])
        c.exports["indicators.csv"] = s.getvalue()


ATTACK = {"T1566": ("Phishing", r"phishing|clicked (?:on )?(?:the|a) link|link (?:par )?click"), "T1204": ("User Execution", r"installed (?:the|an?|their) (?:app|file|apk)|app install|opened the (?:file|attachment)"), "T1219": ("Remote Access Tools", r"any ?desk|team ?viewer|quick ?support|rustdesk|screen ?connect"), "T1078": ("Valid Accounts", r"logged in with my|used my (?:password|login)|account (?:was )?accessed"), "T1486": ("Data Encrypted for Impact", r"files? (?:were |are |is |was )?(?:encrypted|locked)|ransom"), "T1657": ("Financial Theft", r"transferred|debited|money (?:was )?(?:sent|taken|stolen)|paise (?:gaye|kat)"), "T1111": ("Multi-Factor Authentication Interception", r"\botp\b"), "T1059": ("Command and Scripting Interpreter", r"powershell|cmd\.exe|wscript|bash -c"), "T1110": ("Brute Force", r"failed password|brute ?force|too many login"), "T1583": ("Acquire Infrastructure", r"fake (?:site|website|domain)"), "T1656": ("Impersonation", r"(?:said|says|claimed|claims|pretend\w*|posed|bola|bolkar)[^.\n]{0,40}(?:police|cbi|bank|rbi|officer|customs|company|support|trai|ed\b)")}


@engine(24, "TTP", "Tactics, Techniques and Procedures", 1, "Matches the story with the techniques of the fraud matrix and with MITRE ATT&CK.", "Describe step by step what happened.", "Which tricks were used, in which order?")
def ttp(c, o):
    m = matrix()
    ids = {t["id"]: t for t in m["techniques"]}
    pats = scam_patterns(c)
    if pats:
        p, score, h = pats[0]
        for t in [ids[i] for i in p["steps"] if i in ids][:20]:
            ws = sorted({w for w in re.findall(r"[a-z]{4,}", t["name"].lower()) if w not in ("with", "from", "into", "over", "that", "this", "through")}, key=t["name"].lower().find)
            got = [x[0] for w in ws for x in [hits(c, r"\b" + re.escape(w[:7]) + r"\w*", limit=1)] if x]
            if len(got) >= min(2, len(ws)):
                o.fact(f"{t['id']} {t['name']} ({t['tactic']}): the material speaks of {listing([chr(34) + g[0].group() + chr(34) for g in got])}.", got[0][1], got[0][0].group(), level=1, kind="inferred", value=t["id"])
    for tid, (n, p) in ATTACK.items():
        h = hits(c, p, limit=1)
        if h:
            o.fact(f"MITRE ATT&CK {tid}, {n}: \"{cut(h[0][0].group(), 50)}\".", h[0][1], h[0][0].group(), level=1, kind="matched", value=tid)
            o.link(f"{tid} {n}", f"https://attack.mitre.org/techniques/{tid}/")
    for x, sid, qu in hits(c, r"\bT\d{4}(?:\.\d{3})?\b", 0, 10):
        if x.group() not in ATTACK:
            o.fact(f"The material names technique {x.group()} itself.", sid, x.group(), value=x.group())


def norm(t):
    t = re.sub(r"[\u200b-\u200d\u2060\ufeff]", "", t.lower()).replace("’", "'")
    if re.search(r"[\u0900-\u097f]", t):
        for a, b in sorted(matrix()["hindi"], key=lambda x: -len(x[0])):
            t = t.replace(a, f" {b} ") if len(a) > 2 else re.sub(rf"(?<![\u0900-\u097f]){a}(?![\u0900-\u097f])", f" {b} ", t)
    return t


def scam_signs(c):
    """The checker's own warning signs, run over the story and texts: (sign, words, source)."""
    if "signs" in c.exports_cache:
        return c.exports_cache["signs"]
    out = []
    for sid, (_, t) in c.sources.items():
        f = next((x for x in c.files if x.id == sid), None)
        if f and (f.tables or f.kind in ("exe", "elf", "json", "xml", "pcap")):
            continue
        n = norm(t[:60_000])
        for s in matrix()["signs"]:
            for p in s["test"]:
                m = re.search(p, n)
                if m and not (s["negatable"] and re.search(r"\b(?:never|do not|don't|kabhi|mat|na|nahi)\b[^.]{0,40}$", n[max(0, m.start() - 45):m.start()] + m.group()[:0])):
                    out.append((s, m.group(), sid))
                    break
    c.exports_cache["signs"] = out
    return out


def scam_patterns(c):
    """Ranked fraud patterns by the warning signs they usually show: (pattern, score, signs)."""
    if "patterns" in c.exports_cache:
        return c.exports_cache["patterns"]
    by, sc, why = {p["key"]: p for p in matrix()["patterns"]}, Counter(), defaultdict(list)
    seen = set()
    for s, w, sid in scam_signs(c):
        if s["id"] in seen:
            continue
        seen.add(s["id"])
        for i, k in enumerate(s["patterns"]):
            sc[k] += s["weight"] * (1 if i == 0 else .6)
            why[k].append((s, w, sid))
    out = [(by[k], round(v, 1), why[k]) for k, v in sc.most_common() if k in by]
    c.exports_cache["patterns"] = out
    return out


@engine(25, "DARKINT", "Dark Web Intelligence", 1, "Checks onion addresses by their check sum and reads PGP blocks and market words in texts you have. It connects to nothing.", "Add a text that names an onion address or shows a PGP block.", "Does the material mention a dark-web site or an offer of stolen data?")
def darkint(c, o):
    for e in c.get("onion"):
        n = len(e.value) - 6
        o.see(e, f"{defang(e.value)} is {'a well-formed onion address' if e.valid else 'an onion address of the old kind, which stopped working in 2021' if n == 16 else 'no real onion address: its check sum is wrong'}.", 1, "computed", (lambda e=e: checks.onion_v3(e.value)) if e.valid else None, since=2021)
    for m, sid, qu in hits(c, r"-----BEGIN PGP (PUBLIC KEY BLOCK|MESSAGE|SIGNED MESSAGE)-----", 0):
        o.fact(f"There is a PGP {m[1].lower()} in the material. A public key stays the same across sites, so it can link two accounts better than a username.", sid, m.group(), level=1)
    for m, sid, qu in hits(c, r"\b(?:fullz|dumps? with pin|combo ?list|logs for sale|escrow|vendor shop|bank logs|cc shop|sim ?box|bulk sms route|corporate accounts? on rent|mule accounts?)\b", limit=6):
        o.fact(f"\"{m.group()}\" is a word used where stolen data and accounts are sold.", sid, m.group(), level=2, kind="matched")


CLASSES = {"name": r"^(?:full.?|first.?|last.?|customer.?)?name$|नाम", "phone number": r"phone|mobile|contact.?no", "email address": r"e.?mail", "address": r"address|city|pin.?code", "date of birth": r"dob|birth", "government ID": r"aadha|\bpan\b|passport|voter|licen", "bank data": r"account.?(?:no|num)|ifsc|bank", "card data": r"card|cvv|expiry", "password": r"passw|pwd|hash", "health data": r"diagnos|disease|blood|patient|medical", "location": r"\blat|\blon|gps", "income": r"salary|income"}


@engine(26, "BREACH", "Breach Intelligence", 1, "Reads the headings of a leaked or lost table: which kinds of personal data, how many people, and which duties follow.", "Add the headings or a sample of the table. Never upload a stolen list you have no right to hold.", "Whose data was exposed, and since when?")
def breach(c, o):
    for t in c.tables:
        if t.col(r"debit|credit|balance|narration") is not None:
            continue
        got = [k for k, p in CLASSES.items() if any(re.search(p, h, re.I) for h in t.header)]
        if len(got) >= 2 and ("phone number" in got or "email address" in got or "government ID" in got):
            i = t.col(r"e.?mail|mobile|phone|aadha")
            n = len({v for v in t.cells(i) if v})
            o.fact(f"{t.name} holds personal data of about {count(n, 'person', 'people')}: {listing(got, 8)}.", t.source, level=2, kind="computed", check=lambda t=t, i=i, n=n: len(set(filter(None, t.cells(i)))) == n, n=n)
            if set(got) & {"government ID", "bank data", "card data", "password", "health data"}:
                o.fact(f"It includes {listing(sorted(set(got) & {'government ID', 'bank data', 'card data', 'password', 'health data'}))}. With these, accounts can be opened or taken over. Warn the people first.", t.source, level=2, kind="matched")
            o.need("If this is your organisation's data: CERT-In asks for a report within 6 hours of noticing, and the data protection law asks you to tell the Data Protection Board and the people concerned. Let a lawyer confirm the dates.")
    for m, sid, qu in hits(c, r"\b(?:data ?breach|data (?:was |is |got )?leaked|leaked data(?:base)?|database (?:for sale|leaked)|(?:they|he|she) (?:already )?knew my (?:full )?(?:name|address|account|aadhaar|details)\w*)", limit=4):
        o.fact(f"The material points to leaked data: \"{cut(m.group(), 80)}\". Ask what exactly the caller knew. That shows where the list came from.", sid, m.group(), level=1, kind="matched")


@engine(27, "CREDINT", "Credential Exposure Intelligence", 1, "Finds keys, tokens and password hashes in the material, shows them masked, and says what to change.", "Add a config file, log, code or leak notice of your own.", "Which passwords or keys may be known to someone else?")
def credint(c, o):
    for m, sid, qu in hits(c, r"\[(" + "|".join(re.escape(n) for n, _ in KEYS) + r") (\S+) masked\]", 0, 15):
        o.fact(f"{a_(m[1])} ({m[2]}) stands openly in the material. {'Such a hash can be guessed offline. Change the password' if 'hash' in m[1] else 'Withdraw it now and make a new one. Deleting the text is not enough'}.", sid, m.group(), level=2, kind="matched")
    n = [(sid, len(re.findall(r"\S+@\S+:\[secret removed\]", t))) for sid, (_, t) in c.sources.items()]
    for sid, k in n:
        if k:
            dom = Counter(re.findall(r"@([\w.-]+):\[secret removed\]", c.sources[sid][1]))
            o.fact(f"{count(k, 'line')} with an email address and a password, most from {dom.most_common(1)[0][0]}. The passwords were removed when the file was opened. Ask those people to change them.", sid, level=2, kind="computed", check=lambda d=dom, k=k: sum(d.values()) == k, n=k)
    s = c.all_text
    k = s.count("[code removed]") + s.count("[secret removed]")
    if k and not o.facts:
        o.fact(f"{count(k, 'code or password', 'codes or passwords')} stood in the material and {'was' if k == 1 else 'were'} removed before anything else happened. Whoever received {'it' if k == 1 else 'them'} can use {'it' if k == 1 else 'them'}, so change {'it' if k == 1 else 'them'} now.", "made", level=2, kind="matched", n=k)
