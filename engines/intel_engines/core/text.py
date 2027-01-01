"""Dates, times, money and words. English, Hindi in both scripts. Indian order: the day comes first, times are India time."""
import re
from datetime import datetime, timedelta

from . import checks

MONTHS = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
_M = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
_TIME = r"(?:[ ,T]+(?:at\s+)?(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\.\d+)?\s*([ap])?\.?\s?m?\b\.?)?"
DATE = re.compile(rf"(?<![\d./-])(?:(\d{{4}})[-/.](\d{{1,2}})[-/.](\d{{1,2}})|(\d{{1,2}})[-/.](\d{{1,2}})[-/.](\d{{4}}|\d{{2}})|(\d{{1,2}})(?:st|nd|rd|th)?[\s-]+{_M}\.?,?[\s-]*(\d{{4}}|\d{{2}}(?![\d:.]))?|{_M}\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(\d{{4}})){_TIME}(?![\d/-])", re.I)
CLOCK = re.compile(r"(?<![\d:.,])(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s?m\b", re.I)


def dates(text, year=None):
    """Yields (datetime, has_time, start, end, words). A day without a year is used only when the year is given."""
    for m in DATE.finditer(text):
        g = m.groups()
        try:
            if g[0]:
                y, mo, d = int(g[0]), int(g[1]), int(g[2])
            elif g[3]:
                d, mo, y = int(g[3]), int(g[4]), int(g[5])
                if mo > 12 >= d:
                    d, mo = mo, d
            elif g[6]:
                d, mo, y = int(g[6]), MONTHS[g[7][:3].lower()], int(g[8]) if g[8] else year
            else:
                mo, d, y = MONTHS[g[9][:3].lower()], int(g[10]), int(g[11])
            if y is None:
                continue
            y += 2000 if y < 100 else 0
            h, mi, s = int(g[12] or 0), int(g[13] or 0), int(g[14] or 0)
            if g[15]:
                h = h % 12 + (12 if g[15].lower() == "p" else 0)
            if 1970 <= y <= 2100:
                yield datetime(y, mo, d, h, mi, s), bool(g[12]), m.start(), m.end(), m.group().strip(" ,")
        except (ValueError, KeyError):
            continue


def first_date(text, year=None):
    return next(((d, t) for d, t, *_ in dates(str(text), year)), (None, False))


def clock(text):
    m = CLOCK.search(text)
    if not m or not 1 <= int(m[1]) <= 12 or int(m[2] or 0) > 59:
        return None
    return int(m[1]) % 12 + (12 if m[3].lower() == "p" else 0), int(m[2] or 0)


def day(d, with_time=False):
    return f"{d.day} {d:%b %Y}" + (f", {d:%H:%M}" if with_time else "")


UNIT = {"thousand": 1e3, "k": 1e3, "hazar": 1e3, "hajar": 1e3, "हज़ार": 1e3, "हजार": 1e3, "lakh": 1e5, "lac": 1e5, "lakhs": 1e5, "लाख": 1e5, "crore": 1e7, "cr": 1e7, "करोड़": 1e7, "million": 1e6, "billion": 1e9}
AMOUNT = re.compile(r"(?:(₹|\brs\.?|\binr\b|\$|\busd\b|€)\s*)(\d[\d,]*(?:\.\d+)?)(?:\s*(thousand|k|hazar|hajar|हज़ार|हजार|lakhs?|lac|लाख|crore|cr|करोड़|million|billion)\b)?|(?<![\w.,/-])(\d[\d,]*(?:\.\d+)?)\s*(?:(thousand|hazar|hajar|हज़ार|हजार|lakhs?|lac|लाख|crore|करोड़)\b(?:\s*(?:rupees?|rupaye|रुपये))?|(?:rupees?|rupaye|rupay|रुपये|रुपए)(?!\w))", re.I)


def amounts(text):
    """Yields (value, currency, start, end, words)."""
    for m in AMOUNT.finditer(text):
        n = float((m[2] or m[4]).replace(",", ""))
        u = (m[3] or m[5] or "").lower()
        n *= UNIT.get(u, UNIT.get(u.rstrip("s"), 1))
        cur = "USD" if (m[1] or "").lower() in ("$", "usd") else "EUR" if m[1] == "€" else "INR"
        if n > 0:
            yield round(n, 2), cur, m.start(), m.end(), m.group().strip()


def money(n, cur="INR"):
    """12,34,567 in rupees, 1,234,567 in anything else."""
    sign, n = ("-" if n < 0 else ""), abs(n)
    whole, frac = str(int(n)), f"{n % 1:.2f}"[1:] if n % 1 else ""
    if cur == "INR":
        if len(whole) > 3:
            head, tail = whole[:-3], whole[-3:]
            whole = re.sub(r"(?<=\d)(?=(?:\d\d)+$)", ",", head) + "," + tail
        return f"{sign}Rs {whole}{frac}"
    return f"{sign}{ {'USD': '$', 'EUR': 'EUR '}.get(cur, cur + ' ') }{int(n):,}{frac}"


# ---- What is taken out before anything is kept, shown or given to an AI ----
SECRET = re.compile(r"\b((?:otp|one.?time.?(?:password|code)|m?pin(?!\s*-?\s*code)|upi pin|atm pin|cvv|cvc|ओटीपी|पिन)\b[^\n\d]{0,18}?|(?:password|passcode|पासवर्ड)\b\s*(?:is|was|hai|tha|:|=|-)?\s*)(\d{3,8})\b(?!\.\d)", re.I)
PASSWORD = re.compile(r"\b((?:password|passwd|pwd|passphrase|secret|token|api[_-]?key)\s*(?:is|=|:)\s*[\"']?)([^\s\"',;]{4,})", re.I)
LONG = re.compile(r"(?<![\w.@/-])\d(?:[ -]?\d){11,18}(?![\w@-])")
PAN = re.compile(r"(?<![A-Z0-9])[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z](?![A-Z0-9])")


KEYS = [("AWS access key", r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"), ("GitHub token", r"\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b"), ("Google API key", r"\bAIza[\w-]{35}\b"), ("Slack token", r"\bxox[abprs]-[\w-]{10,}\b"),
        ("Stripe live key", r"\b[sr]k_live_[A-Za-z0-9]{16,}\b"), ("Razorpay live key", r"\brzp_live_[A-Za-z0-9]{14}\b"), ("AI service key", r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b"), ("Telegram bot token", r"\b\d{8,10}:AA[\w-]{33}\b"),
        ("sign-in token (JWT)", r"\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}"), ("private key", r"-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY-----|\Z)"), ("password hash (bcrypt)", r"\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}"),
        ("password hash (SHA-512 crypt)", r"\$6\$[^\s$]{1,20}\$[./A-Za-z0-9]{86}"), ("password hash (Argon2)", r"\$argon2id?\$[^\s]{20,}")]
KEYS = [(n, re.compile(p)) for n, p in KEYS]
COMBO = re.compile(r"(?m)^(\s*[\w.+-]+@[\w.-]+\.[a-z]{2,24})[:;|](\S{4,64})\s*$", re.I)


def masked(name, v):
    return f"[{name} {re.sub(r'[^A-Za-z0-9_$-]', '', v)[:4]}..{re.sub(r'[^A-Za-z0-9]', '', v)[-2:]} masked]"


def redact(text):
    """Codes, PINs, passwords, keys, card numbers, Aadhaar and PAN. Payment references stay, because they are the evidence."""
    text = str(text)
    for name, p in KEYS:
        text = p.sub(lambda m: masked(name, "key" if "private" in name else m.group()), text)
    text = COMBO.sub(r"\1:[secret removed]", text)
    text = SECRET.sub(lambda m: m[1] + "[code removed]", text)
    text = PASSWORD.sub(lambda m: m[1] + "[secret removed]", text)

    def number(m):
        d = re.sub(r"\D", "", m.group())
        near = text[max(0, m.start() - 24):m.start()].lower()
        if len(d) in (15, 16) and d[0] in "3456" and checks.luhn(d) and not re.search(r"utr|ref|rrn|txn|awb|imei|imsi", near):
            return "[card number removed]"
        if len(d) == 12 and d[0] in "23456789" and checks.verhoeff(d) and (re.search(r"aadha+r|uid|आधार", near) or re.fullmatch(r"\d{4}[ -]\d{4}[ -]\d{4}", m.group())):
            return "[Aadhaar removed]"
        return m.group()
    return PAN.sub("[PAN removed]", LONG.sub(number, text))


# ---- Words ----
STOP = set("the a an and or of to in on for is was are were be been it this that with as at by from he she they i we you my our his her their not no but if so then there here have has had do did does will would can could me him them us your its who what when which how why all any one two about into over after before up down out very just also than too only more most some such own same rs inr hai hain tha thi the ka ki ke ko se me mein par aur ya nahi mera meri mere maine usne unhone kya kar karo gaya gayi ek got get gets which give gave given say says said".split())
WORD = re.compile(r"[a-z\u0900-\u097f][a-z\u0900-\u097f'’]+|\d{2,}", re.I)


def words(text):
    return [w for w in (m.group().lower() for m in WORD.finditer(text)) if w not in STOP]


def sentences(text):
    """(start, sentence) pairs."""
    out, pos = [], 0
    for m in re.finditer(r"(?<=[.!?।])\s+|\n+", text):
        s = text[pos:m.start()].strip()
        if s:
            out.append((pos, s))
        pos = m.end()
    if text[pos:].strip():
        out.append((pos, text[pos:].strip()))
    return out


def around(text, start, end, width=70):
    a, b = max(0, start - width), min(len(text), end + width)
    if a:
        a = text.find(" ", a, start) + 1 or a
    if b < len(text):
        b = max(text.rfind(" ", end, b), end)
    return re.sub(r"\s+", " ", text[a:b]).strip()


def cut(s, n=220):
    s = re.sub(r"\s+", " ", str(s)).strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + "…"


def count(n, one, many=None):
    return f"{n:,} {one if n == 1 else many or one + 's'}"


def listing(items, n=5):
    items = [str(i) for i in items]
    return ", ".join(items[:n]) + (f" and {len(items) - n} more" if len(items) > n else "")


def similar(a, b):
    """0 to 100: how alike two short texts are."""
    try:
        from rapidfuzz import fuzz
        return fuzz.token_sort_ratio(a.lower(), b.lower())
    except ImportError:
        import difflib
        s = lambda x: " ".join(sorted(x.lower().split()))
        return difflib.SequenceMatcher(None, s(a), s(b)).ratio() * 100


def edits(a, b):
    """Edit distance where two swapped neighbours count as one."""
    p2, p = None, list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        c = [i]
        for j, y in enumerate(b, 1):
            v = min(p[j] + 1, c[-1] + 1, p[j - 1] + (x != y))
            if p2 and i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                v = min(v, p2[j - 2] + 1)
            c.append(v)
        p2, p = p, c
    return p[-1]


INDIA = timedelta(hours=5, minutes=30)
