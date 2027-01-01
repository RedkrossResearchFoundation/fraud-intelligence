"""Finds identifiers in a text. A pattern alone is not enough: where a number has a check digit it is used, and where
two kinds of number look alike (a phone, an account, a payment reference) the words around it decide."""
import ipaddress
import re
from dataclasses import dataclass, field

from . import checks
from .text import amounts, around, dates

TLDS = set("com net org info biz in co io app dev online site shop store xyz top club live vip icu link click work fun space website tech ai me tv cc ru cn uk us de fr au ca jp br za ng pk bd lk np ae sg hk my id th vn ph kr tw eu ch nl se no fi dk pl cz at be es it pt gr ie il tr sa qa om kw eg ke gh tz ug edu gov mil int bank insure finance loan money credit cash pay support help services center digital agency solutions group world today news media blog wiki cloud host email chat social gdn pro mobi name asia cfd sbs buzz rest lol pics quest bond cyou monster beauty hair skin autos boats homes onion zip mov page foundation example test invalid localhost local".split())
FILE_EXT = set("apk exe pdf doc docx xls xlsx csv txt jpg jpeg png gif mp4 mp3 zip rar js py html htm php json xml bat ps1 dll sys log eml wav".split())
UPI_BANKS = "ybl ibl axl okaxis okhdfcbank okicici oksbi paytm ptyes ptaxis pthdfc ptsbi apl yapl rapl upi axisb axisbank icici hdfcbank hdfcbankjd sbi pnb barodampay cnrb idfcbank idfcfirst kotak indus yesbank yesbankltd rbl federal fbl jupiteraxis waaxis wahdfcbank waicici wasbi airtel jio postbank freecharge mobikwik ikwik slice superyes naviaxis tapicici trans cmsidfc abfspay aubank citi dbs hsbc boi uboi unionbank centralbank cbin indianbank iob uco mahb psb kbl kvb sib tmb dlb equitas ujjivan utkarsh fincare bandhan nsdl".split()
UPI_BANKS = set(UPI_BANKS)


@dataclass
class Entity:
    kind: str
    value: str                     # one spelling, for comparing
    shown: str                     # as it was written
    source: str                    # id of the source it came from
    quote: str = ""                # the words around it
    start: int = 0
    valid: object = None           # True, False, or None when the number has no check digit
    role: str = "other"            # other, own (belongs to the person who was cheated), public
    more: dict = field(default_factory=dict)


NAMES = {"phone": "phone number", "upi": "UPI ID", "account": "account number", "ifsc": "IFSC", "utr": "payment reference", "email": "email address", "url": "link", "domain": "domain", "ip": "IP address", "hash": "file hash", "cve": "vulnerability number", "crypto": "crypto address", "handle": "username", "amount": "amount", "date": "date", "coord": "coordinates", "pin": "PIN code", "gstin": "GSTIN", "cin": "company number (CIN)", "lei": "LEI", "container": "container number", "imo": "IMO number", "mmsi": "MMSI", "aircraft": "aircraft registration", "plate": "vehicle number", "vin": "vehicle identification number", "onion": "onion address", "mac": "MAC address", "doi": "DOI", "arxiv": "arXiv number", "orcid": "ORCID", "issn": "ISSN", "isbn": "ISBN", "patent": "patent number", "cnr": "court case number (CNR)", "parcel": "parcel number", "eway": "e-way bill number", "iban": "IBAN", "repo": "code repository", "package": "app package", "asn": "network number (ASN)", "txid": "crypto transaction", "freq": "radio frequency", "postid": "post or message number"}
GENERIC = {  # kind -> (pattern, check)
    "cve": (r"\bCVE-\d{4}-\d{4,7}\b", None), "gstin": (r"\b\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b", checks.gstin), "cin": (r"\b[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b", None),
    "lei": (r"\b[0-9A-Z]{4}[0-9A-Z]{14}\d{2}\b", checks.lei), "container": (r"\b[A-Z]{3}[UJZ][ -]?\d{6}[ -]?\d\b", checks.container), "imo": (r"\bIMO[ .:-]*(?:no\.?\s*)?(\d{7})\b", checks.imo),
    "mmsi": (r"\bMMSI[ .:-]*(\d{9})\b", None), "aircraft": (r"\bVT-[A-Z]{3}\b", None), "vin": (r"\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{11}\d{6}\b", None),
    "plate": (r"\b(?:A[NPRS]|BR|C[GHT]|D[DLN]|G[AJ]|H[PR]|J[HK]|K[AL]|L[AD]|M[HLNPZ]|NL|O[DR]|P[BY]|RJ|SK|T[GNRS]|U[AKP]|WB)[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b|\b\d{2}[ -]?BH[ -]?\d{4}[ -]?[A-HJ-NP-Z]{1,2}\b", None),
    "mac": (r"\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b", None), "doi": (r"\b10\.\d{4,9}/[^\s\"<>,;]+[^\s\"<>,;.)]", None), "arxiv": (r"\barXiv:\s*(\d{4}\.\d{4,5})(?:v\d+)?\b", None),
    "orcid": (r"\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b", checks.orcid), "issn": (r"\bISSN[ :-]*(\d{4}-?\d{3}[\dXx])\b", checks.issn), "isbn": (r"\bISBN(?:-1[03])?[ :-]*((?:97[89][ -]?)?\d[\d -]{8,12}[\dXx])\b", checks.isbn),
    "patent": (r"\b(?:US|EP|WO|CN|JP|GB|DE|KR)[ -]?(?:\d{4}/)?\d{6,11}[ -]?[ABUTS]\d?\b|\bIN[ -]?\d{6}\b(?=.{0,20}patent)", None), "cnr": (r"\b[A-Z]{4}\d{12}\b", None), "parcel": (r"\b[A-Z]{2}\d{9}[A-Z]{2}\b", checks.s10),
    "eway": (r"\be-?way\s*bill[^\d\n]{0,14}(\d{4}[ -]?\d{4}[ -]?\d{4})\b", None), "iban": (r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b", checks.iban), "asn": (r"\bAS\d{2,10}\b", None),
    "hash": (r"\b(?:[0-9a-fA-F]{64}|[0-9a-fA-F]{40}|[0-9a-fA-F]{32})\b", None), "package": (r"\b(?:com|in|org|net|io|co)\.[a-z][a-z0-9_]{1,30}(?:\.[a-z][a-z0-9_]{1,30}){1,4}\b(?!\.?(?:com|in|org)\b)", None),
}
ORDER = ["patent", "cnr"]
_c = {k: (re.compile(p, re.I if k in ("cve", "imo", "mmsi", "arxiv", "issn", "isbn", "eway") else 0), f) for k, (p, f) in GENERIC.items()}
EMAIL = re.compile(r"(?<![\w.+-])([\w.+-]{1,64}@(?:[a-z0-9-]+\.)+[a-z]{2,24})(?![\w@])", re.I)
UPI = re.compile(r"(?<![\w.+-])([a-z0-9][\w.-]{1,63}@[a-z][a-z0-9]{1,24})(?![\w@-]|\.[a-z0-9])", re.I)
URL = re.compile(r"\b(?:h[tx]{2}ps?|ftp)://[^\s<>\"')\]]+|\bwww\.[^\s<>\"')\]]+", re.I)
DOMAIN = re.compile(r"(?<![\w@.-])((?:[a-z0-9\u0900-\u097f\u0400-\u04ff](?:[a-z0-9\u0900-\u097f\u0400-\u04ff-]{0,61}[a-z0-9\u0900-\u097f\u0400-\u04ff])?\.)+(?:xn--[a-z0-9-]+|[a-z]{2,24}))(?![\w@-])", re.I)
IP4 = re.compile(r"(?<![\d.])((?:\d{1,3}\.){3}\d{1,3})(?![\d.]*\d)")
IP6 = re.compile(r"(?<![\w:])((?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4})(?![\w:])", re.I)
CRYPTO = re.compile(r"\b(?:0x[0-9a-fA-F]{40}|bc1[0-9a-z]{11,87}|T[1-9A-HJ-NP-Za-km-z]{33}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\b")
TXID = re.compile(r"\b0x[0-9a-fA-F]{64}\b")
HANDLE = re.compile(r"(?<![\w@.])@([a-z0-9_][a-z0-9_.]{2,31})(?![\w@])", re.I)
COORD = re.compile(r"(?<![\d.])(-?\d{1,2}\.\d{3,8})\s*°?\s*([NS])?\s*[,;/ ]\s*(-?\d{1,3}\.\d{3,8})\s*°?\s*([EW])?(?!\d|\.\d)")
DMS = re.compile(r"(\d{1,2})[°\s]\s*(\d{1,2})['′\s]\s*(\d{1,2}(?:\.\d+)?)[\"″]?\s*([NS])[,\s]+(\d{1,3})[°\s]\s*(\d{1,2})['′\s]\s*(\d{1,2}(?:\.\d+)?)[\"″]?\s*([EW])", re.I)
ONION = re.compile(r"\b[a-z2-7]{16}(?:[a-z2-7]{40})?\.onion\b", re.I)
FREQ = re.compile(r"\b(\d+(?:\.\d+)?)\s*(hz|khz|mhz|ghz)\b", re.I)
REF = re.compile(r"\b(?:[A-Z]{4}[A-Z0-9]\d{16,17}|[A-Z]{4}[NRH]\d{10,14})\b")
PIN = re.compile(r"(?:pin\s*(?:code)?\s*[:-]?\s*|(?<=[a-z)])\s*(?:[-–]\s*|,\s+))([1-9]\d{2}\s?\d{3})(?![\d.,/]*\d)", re.I)
REPO = re.compile(r"\b(?:github|gitlab|bitbucket)\.(?:com|org)/([\w.-]+)/([\w.-]+?)(?:\.git)?(?=[/\s?#\"')]|$)", re.I)
POST = [("X (Twitter)", re.compile(r"(?:twitter|x)\.com/\w+/status/(\d{15,20})", re.I)), ("Discord", re.compile(r"discord(?:app)?\.com/channels/\d+/\d+/(\d{17,20})", re.I)), ("TikTok", re.compile(r"tiktok\.com/@[\w.]+/video/(\d{18,20})", re.I)), ("LinkedIn", re.compile(r"linkedin\.com/\S*?(?:activity|share|ugcPost)[:-](\d{19})", re.I))]


def refang(t):
    """hxxp and [.] are how analysts write harmful links so that nobody clicks them by accident."""
    return re.sub(r"\[\.\]|\(\.\)|\[dot\]|\{\.\}", ".", re.sub(r"\bhxxp", "http", t, flags=re.I), flags=re.I).replace("[:]", ":").replace("[@]", "@")


def host_of(url):
    h = re.sub(r"^\w+://", "", url).split("/")[0].split("?")[0].split("#")[0]
    return h.rsplit("@", 1)[-1].split(":")[0].lower().strip(".")


def norm_phone(raw, region="IN"):
    """+919876543210, or None. The library knows the numbering plan of every country; without it only India is known."""
    try:
        import phonenumbers as p
        n = p.parse(raw, region)
        if p.is_possible_number(n) and p.is_valid_number(n):
            return p.format_number(n, p.PhoneNumberFormat.E164)
        return None
    except ImportError:
        d = re.sub(r"\D", "", raw)
        d = d[-10:] if len(d) in (11, 12, 13) and d.lstrip("0").startswith(("91", d[-10:])) else d
        return "+91" + d if re.fullmatch(r"[6-9]\d{9}", d) else ("+" + d if raw.strip().startswith("+") and 8 <= len(d) <= 15 else None)
    except Exception:
        return None


def find(text, source="S0", year=None, region="IN"):
    """All entities in one text, in the order they stand. Overlaps are settled by asking the most certain kinds first."""
    t, out, used = refang(text), [], []

    def add(kind, value, m, shown=None, valid=None, take=True, **more):
        a, b = m if isinstance(m, tuple) else m.span()
        if take and any(a < y and b > x for x, y in used):
            return False
        if take:
            used.append((a, b))
        out.append(Entity(kind, value, (shown or t[a:b]).strip(), source, around(t, a, b), a, valid, more=more))
        return True
    near = lambda a, n=26: t[max(0, a - n):a].lower()

    for m in REPO.finditer(t):
        add("repo", f"{m[1]}/{m[2]}".lower(), m, m.group(), take=False)
    for site, p in POST:
        for m in p.finditer(t):
            add("postid", m[1], m, m[1], take=False, site=site)
    for m in URL.finditer(t):
        u = m.group().rstrip(".,;:!?")
        add("url", u, (m.start(), m.start() + len(u)), u, host=host_of(u))
    for m in ONION.finditer(t):
        add("onion", m.group().lower(), m, valid=checks.onion_v3(m.group()) if len(m.group()) == 62 else False)
    for m in EMAIL.finditer(t):
        add("email", m[1].lower(), m)
    for m in UPI.finditer(t):
        bank = m[1].lower().split("@")[1]
        if bank in UPI_BANKS or re.search(r"upi|gpay|google pay|phonepe|paytm|bhim|paid|sent|send|pay |transfer|went|₹|rs\.?\s", near(m.start(), 60)):
            add("upi", m[1].lower(), m, bank_known=bank in UPI_BANKS)
    for m in TXID.finditer(t):
        add("txid", m.group().lower(), m)
    for m in CRYPTO.finditer(t):
        c = checks.crypto(m.group())
        if c and (c[1] or m.group().startswith(("0x", "bc1", "T"))):
            add("crypto", m.group() if not m.group().startswith("0x") else m.group().lower(), m, valid=c[1], chain=c[0])
    for k in ["cve", "doi", "arxiv", "orcid", "issn", "isbn", "imo", "mmsi", "eway", "gstin", "cin", "cnr", "parcel", "container", "lei", "iban", "mac", "hash", "patent", "vin", "aircraft", "plate", "asn", "package"]:
        p, f = _c[k]
        for m in p.finditer(t):
            v = re.sub(r"[\s-]", "", (m[1] if m.groups() and m[1] else m.group())).upper() if k not in ("doi", "package", "mac", "hash", "cve", "arxiv", "orcid") else (m[1] if k == "arxiv" else m.group().upper() if k == "cve" else m.group())
            v = v.lower() if k in ("hash", "package", "mac", "doi") else v
            ok = f(v) if f else None
            if k in ("lei", "iban") and not ok:
                continue
            if k == "vin" and not re.search(r"vin|chassis|vehicle|car|engine|frame", near(m.start(), 50)):
                continue
            add(k, v, m, valid=ok)
    for m in re.finditer(r"\b([A-Z]{4}0[A-Z0-9]{6})\b", t):
        add("ifsc", m[1], m)
    for m in REF.finditer(t):
        add("utr", m.group(), m)
    for m in IP4.finditer(t):
        try:
            ip = ipaddress.ip_address(m[1])
            if not re.search(r"\b(?:version|ver\.?|v)\s*$", near(m.start(), 10)):
                add("ip", str(ip), m)
        except ValueError:
            pass
    for m in IP6.finditer(t):
        try:
            if m[1].count(":") >= 2 and re.search(r"[0-9a-f]", m[1], re.I):
                add("ip", str(ipaddress.ip_address(m[1])), m)
        except ValueError:
            pass
    for d, has_time, a, b, w in dates(t, year):
        add("date", d.isoformat(timespec="minutes") if has_time else d.date().isoformat(), (a, b), w)
    for m in COORD.finditer(t):
        la, lo = float(m[1]) * (-1 if m[2] == "S" else 1), float(m[3]) * (-1 if m[4] == "W" else 1)
        if abs(la) <= 90 and abs(lo) <= 180:
            add("coord", f"{la:.6f},{lo:.6f}", m)
    for m in DMS.finditer(t):
        la = (int(m[1]) + int(m[2]) / 60 + float(m[3]) / 3600) * (-1 if m[4].upper() == "S" else 1)
        lo = (int(m[5]) + int(m[6]) / 60 + float(m[7]) / 3600) * (-1 if m[8].upper() == "W" else 1)
        add("coord", f"{la:.6f},{lo:.6f}", m)
    for m in FREQ.finditer(t):
        add("freq", str(float(m[1]) * {"hz": 1, "khz": 1e3, "mhz": 1e6, "ghz": 1e9}[m[2].lower()]), m)
    for v, cur, a, b, w in amounts(t):
        add("amount", str(v), (a, b), w, currency=cur)
    for m in re.finditer(r"(?<![\w.@/+-])\+?\d(?:[ ().-]{0,2}\d){8,17}(?![\w@/-]|\.\d)", t):
        raw, d, n = m.group(), re.sub(r"\D", "", m.group()), near(m.start())
        ref = re.search(r"utr|rrn|ref|txn|transaction|trans\.? ?id|upi", n)
        acc = re.search(r"\ba/?c\b|acc(?:oun)?t|khata|खाता", n)
        if len(d) == 12 and ref and not raw.startswith("+"):
            add("utr", d, m)
        elif acc and 9 <= len(d) <= 18 and not raw.startswith("+"):
            add("account", d, m)
        else:
            p = norm_phone(raw, region)
            if p:
                add("phone", p, m)
            elif len(d) == 12 and not raw.startswith("+") and " " not in raw:
                add("utr", d, m, sure=False)
            elif 11 <= len(d) <= 18 and raw == d:
                add("account", d, m, sure=False)
    for m in PIN.finditer(t):
        add("pin", re.sub(r"\s", "", m[1]), (m.start(1), m.end(1)))
    for m in DOMAIN.finditer(t):
        h = m[1].lower()
        last = h.rsplit(".", 1)[-1]
        if (last in TLDS or last.startswith("xn--")) and not (last in FILE_EXT and h.count(".") == 1) and not re.fullmatch(r"[\d.]+", h):
            add("domain", h.removeprefix("www."), m)
    for m in HANDLE.finditer(t):
        add("handle", m[1].lower().rstrip("."), m, m.group().rstrip("."))
    out.sort(key=lambda e: e.start)
    return out
