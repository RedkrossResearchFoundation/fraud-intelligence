"""1 to 10: open sources and signals."""
import io
import statistics
import struct
import wave
from collections import Counter
from datetime import datetime, timedelta

from ..core import checks
from ..core.extract import NAMES, host_of
from ..core.net import live, q
from ..core.text import INDIA
from .common import *

EDITORS = re.compile(r"photoshop|gimp|canva|snapseed|picsart|pixlr|lightroom|affinity|paint\.net|inshot|remini|faceapp|midjourney|dall|stable diffusion|firefly|comfyui", re.I)
SHORT = set("bit.ly tinyurl.com t.co goo.gl is.gd cutt.ly rb.gy ow.ly shorturl.at tiny.cc s.id t.ly bitly.ws rebrand.ly lnkd.in wa.link".split())
OFFICIAL = {
    "phone": ("Report a fraud call or message (Sanchar Saathi, Chakshu)", "https://sancharsaathi.gov.in/"),
    "upi": ("Check a suspect UPI ID, number or account (National Cyber Crime Reporting Portal)", "https://cybercrime.gov.in/"),
    "account": ("Check a suspect UPI ID, number or account (National Cyber Crime Reporting Portal)", "https://cybercrime.gov.in/"),
    "cin": ("Company master data (Ministry of Corporate Affairs)", "https://www.mca.gov.in/"),
    "gstin": ("Search a taxpayer by GSTIN", "https://services.gst.gov.in/services/searchtp"),
    "domain": ("Registration data (RDAP lookup of ICANN)", "https://lookup.icann.org/"),
    "url": ("Registration data (RDAP lookup of ICANN)", "https://lookup.icann.org/"),
    "cve": ("National Vulnerability Database", "https://nvd.nist.gov/vuln/search"),
    "cnr": ("Case status by CNR (eCourts)", "https://services.ecourts.gov.in/"),
    "crypto": ("Reports of misuse of a crypto address (Chainabuse)", "https://www.chainabuse.com/"),
    "doi": ("Paper by DOI", "https://www.doi.org/"),
    "lei": ("Company by LEI (GLEIF)", "https://search.gleif.org/"),
}


@engine(1, "OSINT", "Open Source Intelligence", 0, "Lists everything in the case that can be checked in public sources, and where to check it officially.", "Add a story or a file with a number, link, address or name.", "Which claims in this material could be checked in an official public source?")
def osint(c, o):
    got = c.get(*NAMES)
    kinds = Counter(e.kind for e in got if e.kind not in ("amount", "date", "freq"))
    if not kinds:
        return
    # one Counter, one hand count: the two have to agree
    o.fact(f"The material holds {count(sum(kinds.values()), 'identifier')} that can be checked: {listing([f'{n} x {NAMES[k]}' for k, n in kinds.most_common()], 9)}.", "made", kind="computed", check=lambda: sum(1 for e in got if e.kind in kinds) == sum(kinds.values()), numbers=[*kinds.values(), sum(kinds.values())])
    shared = [(k, v, s) for (k, v), s in c.by_value.items() if len(s) >= 2 and k in NAMES]
    for k, v, s in sorted(shared, key=lambda x: -len(x[2]))[:8]:
        e = next(x for x in c.entities if x.kind == k and x.value == v)
        o.see(e, f"The {NAMES[k]} {e.shown} stands in {len(s)} separate sources: {listing(sorted(s))}.", 1 if e.role != "own" else 0, places=sorted(s), n=len(s))
    bad = [e for e in got if e.valid is False]
    for e in bad[:6]:
        o.see(e, f"{e.shown} looks like a {NAMES[e.kind]}, but its check digit is wrong. It is mistyped or made up.", 1, "computed")
    for k in kinds:
        if k in OFFICIAL:
            o.link(*OFFICIAL[k])


EPOCH = {"X (Twitter)": lambda i: (i >> 22) + 1288834974657, "Discord": lambda i: (i >> 22) + 1420070400000, "TikTok": lambda i: (i >> 32) * 1000, "LinkedIn": lambda i: i >> 22}


@engine(2, "SOCMINT", "Social Media Intelligence", 0, "Reads links to posts and groups: which platform, what kind of link, and when a post was made, worked out from its number.", "Add links to posts, profiles or groups, or a text with usernames.", "Which accounts or groups are named, and what do they claim to be?")
def socmint(c, o):
    for e in c.get("postid"):
        ms = EPOCH[e.more["site"]](int(e.value))
        at = datetime(1970, 1, 1) + timedelta(milliseconds=ms) + INDIA
        if datetime(2006, 1, 1) < at < c.now + timedelta(days=2):
            back = lambda i=int(e.value), m=ms, s=e.more["site"]: abs(EPOCH[s](((m - EPOCH[s](0)) << 22) if s != "TikTok" else (m // 1000) << 32) - m) < 1000
            o.see(e, f"The {e.more['site']} post {e.value} was made on {day(at, True)} India time. The time is part of the post's number, so it cannot be changed later.", 1, "computed", back, at=at.isoformat())
    for e in c.get("url"):
        h, u = e.more["host"].removeprefix("www."), e.value
        if h in ("t.me", "telegram.me"):
            o.see(e, f"{e.shown} is a Telegram {'private invite. Only members see the group, so save the member list and messages now' if 'me/+' in u or 'me/joinchat' in u else 'channel, group or account link'}.", 1)
        elif h == "chat.whatsapp.com":
            o.see(e, f"{e.shown} is an invite to a WhatsApp group. The admin can close it at any time. Save the group's name, description and admins now.", 1)
        elif h in ("wa.me", "api.whatsapp.com"):
            m = re.search(r"(?:me/|phone=)\+?(\d{8,15})", u)
            if m:
                o.see(e, f"The link opens a WhatsApp chat with +{m[1]}.", 1)
    for e in c.get("handle"):
        if re.search(r"official|support|help|care|service|govt|gov|bank|police|verified|desk|admin", e.value):
            o.see(e, f"The username @{e.value} uses a word that makes it look official. A username proves nothing. Compare it with the account named on the organisation's own website.", 1)
    plat = Counter(p for p, r in {"WhatsApp": r"whats ?app", "Telegram": r"telegram", "Instagram": r"insta(?:gram)?\b", "Facebook": r"facebook|\bfb\b", "X": r"\btwitter\b", "YouTube": r"you ?tube", "LinkedIn": r"linked ?in", "Signal": r"\bsignal app\b", "Snapchat": r"snap ?chat"}.items() for _ in re.finditer(r, c.all_text, re.I))
    if plat and not o.facts:
        p, n = plat.most_common(1)[0]
        m, sid, qu = hits(c, p.replace("App", " ?app") if p != "X" else "twitter")[0]
        o.fact(f"The contact ran over {listing([k for k, _ in plat.most_common()])}. Ask for the profile link or the exported chat, not only a screenshot.", sid, qu)


BRANDS = ["paytm", "phonepe", "gpay", "googlepay", "bhim", "sbi", "onlinesbi", "hdfc", "icici", "axisbank", "kotak", "pnb", "canara", "bankofbaroda", "rbi", "npci", "sebi", "amazon", "flipkart", "myntra", "meesho", "netflix", "whatsapp", "facebook", "instagram", "telegram", "google", "microsoft", "apple", "irctc", "indiapost", "dhl", "fedex", "bluedart", "delhivery", "fastag", "uidai", "aadhaar", "incometax", "epfo", "cbi", "police", "cybercrime", "parivahan", "vahan", "lic", "jio", "airtel", "bsnl", "zerodha", "groww", "upstox", "angelone", "binance", "coinbase", "wazirx", "coindcx", "metamask", "trustwallet", "paypal", "ups", "usps", "tatapower", "adani", "bses", "msedcl", "mahadiscom"]


@engine(3, "WEBINT", "Web Intelligence", 0, "Reads links and saved web pages: forms that ask for secrets, data sent to another site, hidden redirects, shared tracking codes.", "Add a link, or a web page saved as an HTML file.", "What does the page or link ask the visitor to do or to type in?")
def webint(c, o):
    for e in c.get("url"):
        u, h = e.value, e.more["host"]
        why = [w for w, ok in {
            "the address is a bare number instead of a name": re.fullmatch(r"[\d.]+", h), "there is an @ in it, and only what follows it counts": "@" in u.split("/")[2] if "://" in u and len(u.split("/")) > 2 else False,
            "it is a short link that hides the real address": h.removeprefix("www.") in SHORT, "it is not encrypted (http)": u.startswith("http://"),
            "it downloads an app file (APK)": re.search(r"\.apk(?:$|\?)", u, re.I), "the name is written in look-alike letters (punycode)": "xn--" in h,
            "it has many parts before the real name": h.count(".") >= 4, "the path asks for a login, KYC or a payment": re.search(r"(?:login|signin|kyc|verify|update|refund|claim|unlock|pay)", "/".join(u.split("?")[0].split("/")[3:]), re.I)}.items() if ok]
        if why:
            o.see(e, f"{e.shown}: {listing(why, 4)}.", 2 if any("APK" in w or "bare" in w or "@" in w for w in why) else 1, reasons=why)
    for f in [f for f in c.files if f.kind == "html" or f.kind == "email" and f.meta.get("html")]:
        t = f.text if f.kind == "html" else f.meta["html"]
        origin = re.search(r"saved from url=\(\d+\)(\S+)", t)
        base = host_of(origin[1]) if origin else None
        if base:
            o.fact(f"The page {f.name} was saved from {base}.", f.id, origin[0], value=base)
        for m in re.finditer(r"(?is)<form\b([^>]*)>(.*?)(?:</form>|$)", t):
            act = re.search(r"action\s*=\s*[\"']?([^\"'\s>]+)", m[1], re.I)
            names = " ".join(re.findall(r"(?:name|id|placeholder|type)\s*=\s*[\"']?([^\"'>]+)", m[2], re.I))
            asks = [n for n, r in {"password": r"passw", "OTP": r"\botp\b|one.?time", "PIN": r"\bm?pin\b|atm", "CVV": r"cvv|cvc", "card number": r"card.?(?:no|num)", "Aadhaar": r"aadha", "PAN": r"\bpan\b", "account number": r"acc(?:oun)?t.?(?:no|num)"}.items() if re.search(r, names, re.I)]
            if asks:
                o.fact(f"A form on {f.name} asks for: {listing(asks)}. No real bank page asks for an OTP, PIN and card data together.", f.id, m.group()[:120], level=2, asks=asks)
            if act and "://" in act[1] and base and not host_of(act[1]).endswith(base.removeprefix("www.")):
                o.fact(f"What is typed into {f.name} is sent to another site: {host_of(act[1])}.", f.id, act[1], level=2, value=host_of(act[1]))
        ids = {k: sorted(set(re.findall(r, t))) for k, r in {"Google Analytics": r"\b(?:UA-\d{4,10}-\d{1,4}|G-[A-Z0-9]{8,12})\b", "Tag Manager": r"\bGTM-[A-Z0-9]{5,9}\b", "Meta pixel": r"fbq\(['\"]init['\"],\s*['\"](\d{10,18})"}.items()}
        for k, v in ids.items():
            for x in v[:3]:
                o.fact(f"{f.name} carries the {k} code {x}. Sites with the same code are run by the same people, so search other cases for it.", f.id, x, level=1, value=x)
        if re.search(r"<meta[^>]+http-equiv=[\"']?refresh", t, re.I):
            m = re.search(r"<meta[^>]+http-equiv=[\"']?refresh[^>]*>", t, re.I)
            o.fact(f"{f.name} sends the visitor on to another address by itself.", f.id, m.group(), level=1)
        ob = [w for w in ("eval(atob(", "unescape(", "String.fromCharCode(", "document.write(atob(") if w in t.replace(" ", "")]
        if ob:
            o.fact(f"{f.name} hides part of its code ({listing(ob)}).", f.id, level=1, kind="matched", ob=ob)
        title = re.search(r"(?is)<title>(.*?)</title>", t)
        if title and base:
            b = next((b for b in BRANDS if b in re.sub(r"\W", "", title[1].lower()) and len(b) > 3), None)
            if b and b not in base:
                o.fact(f"The page calls itself \"{cut(title[1], 60)}\", but it stood on {base}.", f.id, title[1], level=2, value=base)
    if c.get("url") and not o.facts:
        o.clear(f"{count(len(c.get('url')), 'link')} looked at. Nothing in the addresses themselves stands out. That does not make them safe.")


PIN1 = {"1": "Delhi, Haryana, Punjab, Himachal Pradesh, Jammu and Kashmir, Ladakh or Chandigarh", "2": "Uttar Pradesh or Uttarakhand", "3": "Rajasthan, Gujarat, Daman and Diu or Dadra and Nagar Haveli", "4": "Maharashtra, Goa, Madhya Pradesh or Chhattisgarh", "5": "Telangana, Andhra Pradesh or Karnataka", "6": "Tamil Nadu, Kerala, Puducherry or Lakshadweep", "7": "West Bengal, Odisha, the North East, Sikkim or Andaman and Nicobar", "8": "Bihar or Jharkhand", "9": "the Army Postal Service"}


def places(c):
    """All points of the case: (name, (lat, lon), entity or None, source, quote)."""
    out = [(e.shown, coord(e), e.source, e.shown) for e in c.get("coord")]
    for f in c.images:
        if f.meta.get("gps"):
            out.append((f"the place stored in {f.name}", tuple(f.meta["gps"]), f.id, ""))
    for e in c.get("url"):
        m = re.search(r"(?:@|[?&]q=|[?&]ll=|/place/)(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})", e.value)
        if m:
            out.append((f"the map link {cut(e.shown, 40)}", (float(m[1]), float(m[2])), e.source, m[0]))
    seen, uniq = set(), []
    for p in out:
        k = (round(p[1][0], 4), round(p[1][1], 4))
        if k not in seen:
            seen.add(k)
            uniq.append(p)
    return uniq


@engine(4, "GEOINT", "Geospatial Intelligence", 0, "Reads coordinates, map links, picture locations and PIN codes, and works out distances between them.", "Add coordinates, a map link, a photo with location data or an address with a PIN code.", "Which places are named, and do they fit together?")
def geoint(c, o):
    ps = places(c)
    for name, p, sid, qu in ps[:8]:
        inside = 6 <= p[0] <= 37.5 and 68 <= p[1] <= 97.6
        o.fact(f"{name[0].upper() + name[1:]} is at {p[0]:.5f}, {p[1]:.5f}. That is {'within the frame of India' if inside else 'outside India'}.", sid, qu, level=0 if inside else 1, value=f"{p[0]:.6f},{p[1]:.6f}", lat=f"{p[0]:.5f}", lon=f"{p[1]:.5f}")
        o.link(f"Open {p[0]:.4f}, {p[1]:.4f} on the map", f"https://www.openstreetmap.org/?mlat={p[0]:.5f}&mlon={p[1]:.5f}#map=15/{p[0]:.5f}/{p[1]:.5f}")
    for i in range(len(ps)):
        for j in range(i + 1, min(len(ps), i + 5)):
            d = km(ps[i][1], ps[j][1])
            o.fact(f"From {ps[i][0]} to {ps[j][0]} it is {d:,.1f} km in a straight line.", "made", kind="computed", level=1 if d > 50 else 0, check=lambda a=ps[i][1], b=ps[j][1], d=d: near(km2(a, b), d, 1e-3, .05), km=round(d, 1), names=[ps[i][0], ps[j][0]])
    for e in c.get("pin"):
        o.see(e, f"PIN code {e.value} belongs to {PIN1[e.value[0]]}.", 0, "matched")
        net = live(c, o, "The post office of a PIN code") if c.live else None
        if net:
            r = net.get(f"https://api.postalpincode.in/pincode/{e.value}")
            po = (r or [{}])[0].get("PostOffice") or []
            if po:
                o.see(e, f"PIN code {e.value}: {po[0]['District']}, {po[0]['State']} ({count(len(po), 'post office')}).", 0, "matched", answer=po[0], n=len(po))
            else:
                o.see(e, f"The post office list knows no PIN code {e.value}.", 1, "matched")


def dhash(im, size=8):
    g = im.convert("L").resize((size + 1, size))
    px = list(g.tobytes())
    return sum((px[r * (size + 1) + k] > px[r * (size + 1) + k + 1]) << (r * size + k) for r in range(size) for k in range(size))


@engine(5, "IMINT", "Imagery Intelligence", 0, "Checks pictures: camera data, editing programs, copies of the same picture, and areas that were changed later.", "Add a picture as the original file, not a screenshot of it.", "Does the material describe a picture, and what is the picture said to prove?")
def imint(c, o):
    if not c.images:
        return
    need_lib("PIL", "Pillow")
    import numpy as np
    from PIL import Image, ImageChops
    seen = {}
    for f in c.images:
        if not f.meta.get("size"):
            o.need(f.note or f"{f.name} could not be opened.")
            continue
        ex, info, (w, h) = f.meta.get("exif", {}), f.meta.get("info", {}), f.meta["size"]
        soft = " ".join([ex.get("Software", ""), info.get("Software", ""), info.get("parameters", "")[:60], info.get("software", "")])
        m = EDITORS.search(soft)
        if m:
            o.fact(f"{f.name} was saved by the program \"{cut(soft.strip(), 60)}\". The picture was opened in an editor or made by one.", f.id, m.group(), level=2, soft=soft)
        if ex.get("Make") or ex.get("Model"):
            o.fact(f"{f.name} says it was taken with {ex.get('Make', '')} {ex.get('Model', '')}".strip() + (f" on {ex['DateTimeOriginal']}" if ex.get("DateTimeOriginal") else "") + ". Such data can be changed, so compare it with the story.", f.id, ex.get("Model") or ex.get("Make"))
        a, b = ex.get("DateTimeOriginal"), ex.get("DateTime")
        if a and b and a[:16] != b[:16]:
            o.fact(f"{f.name} was taken on {a} and saved again on {b}.", f.id, b, level=1)
        if f.meta.get("gps"):
            o.fact(f"{f.name} holds the place where it was taken: {f.meta['gps'][0]}, {f.meta['gps'][1]}.", f.id, level=1, gps=f.meta["gps"])
        if not ex and f.meta["format"] == "JPEG":
            o.fact(f"{f.name} has no camera data. Chat apps remove it. Ask for the original file from the phone.", f.id, kind="matched")
        if max(w, h) / min(w, h) > 1.7 and w in (720, 750, 828, 1080, 1125, 1170, 1179, 1206, 1220, 1240, 1242, 1284, 1290, 1320, 1440) and not ex.get("Model"):
            o.fact(f"{f.name} is {w} x {h}, the size of a phone screen. It is probably a screenshot, which anyone can fake. Ask for the source: the app, the statement or the email.", f.id, level=1, kind="matched", w=w, h=h)
        try:
            im = Image.open(io.BytesIO(f.data)).convert("RGB")
        except Exception as e:
            o.need(f"{f.name} is damaged, so only its data was read ({type(e).__name__}). Ask for the original again.")
            continue
        k = dhash(im)
        for g, (kg, sg) in seen.items():
            d = bin(k ^ kg).count("1")
            if d <= 6:
                same = f.sha256 == sg
                o.fact(f"{f.name} and {g} show {'exactly the same file' if same else 'nearly the same picture (' + str(d) + ' of 64 marks differ)'}.", f.id, level=1, kind="computed", check=lambda a=k, b=kg, d=d: sum(((a >> i) ^ (b >> i)) & 1 for i in range(64)) == d, d=d, other=g)
        seen[f.name] = (k, f.sha256)
        if f.meta["format"] == "JPEG" and min(w, h) >= 128:
            # Error level: saved once more, an area that was pasted in later changes differently from the rest.
            s = im if max(w, h) <= 2000 else im.crop((0, 0, min(w, 2000), min(h, 2000)))
            buf = io.BytesIO()
            s.save(buf, "JPEG", quality=90)
            diff = np.asarray(ImageChops.difference(s, Image.open(buf)), dtype=np.float32).max(axis=2)
            bh, bw = diff.shape[0] // 32, diff.shape[1] // 32
            t = diff[:bh * 32, :bw * 32].reshape(bh, 32, bw, 32).mean(axis=(1, 3))
            med = float(np.median(t))
            mad = float(np.median(abs(t - med))) or .05
            odd = (t - med) / (1.4826 * mad)
            n = int((odd > 8).sum())
            if 2 <= n <= t.size * .12 and float(t.max()) > 6 and med < 3:
                y, x = np.unravel_index(int(odd.argmax()), odd.shape)
                o.fact(f"{f.name}: {n} of {t.size} squares changed far more than the rest when saved again, strongest near {x * 32}, {y * 32}. Text or parts may have been put in later. Look there with your own eyes.", f.id, level=1, kind="inferred", squares=n, of=int(t.size), x=int(x * 32), y=int(y * 32))


def atoms(d, a=0, b=None, depth=0):
    b = len(d) if b is None else b
    while a + 8 <= b:
        n, k = struct.unpack(">I", d[a:a + 4])[0], d[a + 4:a + 8]
        head = 8
        if n == 1 and a + 16 <= b:
            n, head = struct.unpack(">Q", d[a + 8:a + 16])[0], 16
        n = n or b - a
        if n < head:
            return
        yield k, a + head, min(b, a + n)
        if k in (b"moov", b"trak", b"mdia", b"udta", b"minf", b"stbl") and depth < 6:
            yield from atoms(d, a + head, min(b, a + n), depth + 1)
        a += n


@engine(6, "VIDINT", "Video Intelligence", 0, "Reads the inside of a video file: when it was made, how long it is, which program saved it.", "Add the video file itself (MP4 or MOV).", "What do people say about the video call or the video?")
def vidint(c, o):
    vids = [f for f in c.files if f.kind == "video"]
    for f in vids:
        d, hd = f.data, []
        for k, a, b in atoms(d):
            if k == b"mvhd":
                v = d[a]
                made, mod = struct.unpack(">QQ", d[a + 4:a + 20]) if v else struct.unpack(">II", d[a + 4:a + 12])
                sc, du = struct.unpack(">IQ", d[a + 20:a + 32]) if v else struct.unpack(">II", d[a + 12:a + 20])
                sec = du / sc if sc else 0
                hd.append(1)
                at = lambda s: datetime(1904, 1, 1) + timedelta(seconds=s) + INDIA
                if made > 2082844800:
                    o.fact(f"{f.name} says it was made on {day(at(made), True)} India time and runs {sec:.0f} seconds.", f.id, level=1, kind="computed", check=lambda m=made: near(m - 2082844800, (at(m) - INDIA - datetime(1970, 1, 1)).total_seconds()), at=str(at(made)), sec=round(sec))
                    if mod > made + 60:
                        o.fact(f"{f.name} was saved again on {day(at(mod), True)}, after it was made.", f.id, level=1, kind="computed", at=str(at(mod)))
                else:
                    o.fact(f"{f.name} runs {sec:.0f} seconds and holds no date. Chat apps and converters remove it. Ask for the original.", f.id, kind="computed", sec=round(sec))
        m = re.search(rb"Lavf[\d.]+|HandBrake [\d.]+|CapCut|InShot|Adobe Premiere[^\0]{0,20}|com\.apple\.quicktime\.software|OBS|Zoom", d[:200_000] + d[-200_000:])
        if m:
            o.fact(f"{f.name} was written by {m.group().decode('latin-1')}. A phone camera does not leave this mark, so the file was converted, cut or recorded from a screen.", f.id, m.group().decode("latin-1"), level=1)
        g = re.search(rb"\xa9xyz.{4}([+-]\d+\.\d+)([+-]\d+\.\d+)", d)
        if g:
            o.fact(f"{f.name} holds the place where it was filmed: {float(g[1])}, {float(g[2])}.", f.id, level=1, gps=[float(g[1]), float(g[2])])
        if not hd and not o.facts:
            o.need(f"{f.name} is not an MP4 or MOV file, or it is cut off. Only its fingerprint is kept.")


def sound(f):
    """Samples from -1 to 1 and the rate of a WAV file."""
    np = need_lib("numpy")
    with wave.open(io.BytesIO(f.data)) as w:
        n, ch, sw, rate = min(w.getnframes(), w.getframerate() * 1800), w.getnchannels(), w.getsampwidth(), w.getframerate()
        raw = w.readframes(n)
    raw = raw[:len(raw) // (sw * ch) * (sw * ch)]              # a recording that was cut off ends in the middle of a sample
    if sw not in (1, 2, 4):
        raise Missing(f"{f.name}: only 8, 16 and 32 bit sound is read.")
    x = np.frombuffer(raw, {1: "u1", 2: "<i2", 4: "<i4"}[sw]).astype(np.float32)
    x = (x - 128) / 128 if sw == 1 else x / float(2 ** (8 * sw - 1))
    return x.reshape(-1, ch).mean(axis=1), rate


@engine(7, "AUDINT", "Audio Intelligence", 0, "Measures a recording: length, level, gaps, cuts, telephone sound and mains hum.", "Add a recording as a WAV file. Other formats: convert a copy to WAV first.", "What was said on the call, and who is said to have spoken?")
def audint(c, o):
    np = None
    for f in [f for f in c.files if f.kind == "audio"]:
        o.need(f"{f.name}: convert a copy to WAV to have it measured. Keep the original.")
    for f in [f for f in c.files if f.kind == "wav"]:
        np = np or need_lib("numpy")
        x, r = sound(f)
        if len(x) < r / 4:
            continue
        sec, rms = len(x) / r, float(np.sqrt((x ** 2).mean()))
        db = 20 * math.log10(max(rms, 1e-6))
        o.fact(f"{f.name} runs {sec:.1f} seconds at {r:,} samples a second. Its mean level is {db:.0f} dB below full.", f.id, kind="computed", check=lambda x=x, d=db: near(10 * math.log10(max(float(np.dot(x, x)) / len(x), 1e-12)), d, 1e-2, .05), sec=round(sec, 1), rate=r, db=round(db))
        fr = x[:len(x) // 480 * 480].reshape(-1, 480)
        z = (np.abs(fr).max(axis=1) == 0)
        run = 0
        gaps = []
        for i, v in enumerate([*z, False]):
            if v:
                run += 1
            else:
                if run * 480 / r >= .12 and i - run > 0 and i < len(z):
                    gaps.append(((i - run) * 480 / r, run * 480 / r))
                run = 0
        if gaps:
            o.fact(f"{f.name} has {count(len(gaps), 'stretch', 'stretches')} of total silence, the first at {gaps[0][0]:.1f} seconds for {gaps[0][1]:.1f} seconds. A microphone always picks up some noise, so sound was cut out or muted there.", f.id, level=2, kind="computed", at=[round(g[0], 1) for g in gaps[:5]], len=[round(g[1], 1) for g in gaps[:5]], n=len(gaps))
        clip = float((np.abs(x) > .985).mean())
        if clip > .001:
            o.fact(f"{f.name} is too loud in {clip * 100:.1f}% of its length. Words may be lost there.", f.id, kind="computed", share=round(clip * 100, 1))
        n = 4096
        w = np.hanning(n)
        k = max(1, min(400, len(x) // n))
        sp = np.mean([np.abs(np.fft.rfft(x[i * n:(i + 1) * n] * w)) ** 2 for i in range(k) if (i + 1) * n <= len(x)], axis=0) if len(x) >= n else np.abs(np.fft.rfft(x)) ** 2
        fq = np.fft.rfftfreq(2 * (len(sp) - 1), 1 / r)
        tot = sp.sum() or 1
        if r >= 16000 and rms > .001 and sp[fq > 4000].sum() / tot < 1e-5:
            o.fact(f"{f.name} holds almost nothing above 4,000 Hz. That is the sound of a normal phone call, not of a recording in the room.", f.id, level=1, kind="computed", hz=4000)
        for hum in (50, 60):
            i = int(round(hum / (fq[1] or 1)))
            if 2 < i < len(sp) - 8 and sp[i - 1:i + 2].max() > 60 * np.median(sp[max(1, i - 12):i + 12]) and sp[i - 1:i + 2].max() / tot > 1e-4:
                o.fact(f"{f.name} has a hum near {hum} Hz, the frequency of the mains in {'India, Europe and most of Asia' if hum == 50 else 'North America, parts of South America, Japan, Korea, Taiwan and the Philippines'}. It fits a recording made on mains power there.", f.id, level=1, kind="inferred", hz=hum)
                break
        jump = np.abs(np.diff(x))
        j = np.where(jump > max(.35, 25 * float(np.median(jump) + 1e-6)))[0]
        if 0 < len(j) < 20:
            o.fact(f"{f.name} jumps suddenly at {j[0] / r:.2f} seconds. It can be a cut, a click or a dropped connection. Listen there.", f.id, level=1, kind="inferred", at=round(j[0] / r, 2))


@engine(8, "SIGINT", "Signals Intelligence", 0, "Reads details of radio signals and mobile networks that are written in the case: recording files, call signs, network codes, IMEI numbers.", "Add a SigMF file of your own recording, a network code (MCC and MNC), an IMEI or a call sign.", "Which radio or mobile network details are mentioned?")
def sigint(c, o):
    for f, d in jsons(c):
        g = d.get("global") if isinstance(d, dict) else None
        if isinstance(g, dict) and any(k.startswith("core:") for k in g):
            cap = (d.get("captures") or [{}])[0]
            rate, fr = g.get("core:sample_rate"), cap.get("core:frequency")
            o.fact(f"{f.name} describes a radio recording: {si(rate, 'samples per second') if rate else 'no sample rate'}, {'centre ' + si(fr, 'Hz') if fr else 'no frequency'}, format {g.get('core:datatype', 'not given')}" + (f", started {cap['core:datetime']}" if cap.get("core:datetime") else "") + ".", f.id, kind="matched", rate=si(rate, "") if rate else "", fr=si(fr, "") if fr else "", raw=cap)
            if rate and fr:
                o.fact(f"It covers {si(fr - rate / 2, 'Hz')} to {si(fr + rate / 2, 'Hz')}.", f.id, kind="computed", check=lambda: near((fr + rate / 2) - (fr - rate / 2), rate), lo=si(fr - rate / 2, ""), hi=si(fr + rate / 2, ""))
    for m, sid, qu in hits(c, r"\bIMEI[^\d\n]{0,14}(\d{2}[ -]?\d{6}[ -]?\d{6}[ -]?\d)\b"):
        d = re.sub(r"\D", "", m[1])
        ok = checks.luhn(d)
        o.fact(f"The IMEI {d} {'has a correct check digit' if ok else 'has a wrong check digit, so it is mistyped or changed'}. Its first eight digits ({d[:8]}) name the phone model.", sid, m[1], level=0 if ok else 2, kind="computed", check=lambda d=d, ok=ok: (sum(sum(divmod(int(x) * (1 + (i % 2)), 10)) for i, x in enumerate(d)) % 10 == 0) == ok, value=d, tac=d[:8])
        o.link("Block or check a lost phone (CEIR, Sanchar Saathi)", "https://sancharsaathi.gov.in/")
    for m, sid, qu in hits(c, r"\bMCC\W{0,3}(\d{3})\b(?:\W{1,4}MNC\W{0,3}(\d{2,3}))?"):
        o.fact(f"Network code {m[1]}{'-' + m[2] if m[2] else ''} belongs to {'India' if m[1] in ('404', '405', '406') else 'a network outside India'}.", sid, m.group(), level=0 if m[1] in ("404", "405", "406") else 1, kind="matched", value=m[1])
    for m, sid, qu in hits(c, r"\bcall ?sign\W{1,3}((?:A[TUVW]|V[TUVW]|8[TUVWXY]|[A-Z]{1,2}|\d[A-Z])\d[A-Z0-9]{1,4})\b"):
        o.fact(f"The call sign {m[1]} {'uses a prefix given to India' if re.match(r'(?i)A[TUVW]|V[TUVW]|8[T-Y]', m[1]) else 'uses a prefix of another country'}.", sid, m[1], kind="matched", value=m[1])


@engine(9, "COMINT", "Communications Intelligence", 0, "Counts who called or wrote to whom, when and how often, from your own call list, SMS list or exported chat.", "Add an exported chat, or a call or SMS list as CSV.", "Who starts the contact, and who pushes for a quick answer?")
def comint(c, o):
    for f in [f for f in c.files if f.meta.get("chat")]:
        ms = [m for m in f.meta["chat"] if m.at and m.who]
        who = Counter(m.who for m in ms)
        o.fact(f"{f.name}: {count(len(ms), 'message')} between {day(ms[0].at, True)} and {day(ms[-1].at, True)}. {listing([f'{w}: {n}' for w, n in who.most_common()], 4)}.", f.id, kind="computed", check=lambda ms=ms, who=who: sum(who.values()) == len(ms), n=[len(ms), *who.values()], at=[day(ms[0].at, True), day(ms[-1].at, True)], who=list(who))
        o.fact(f"{ms[0].who} wrote first, on {day(ms[0].at, True)}.", f.id, ms[0].text.split("\n")[0], level=1, at=day(ms[0].at, True))
        top = who.most_common(1)[0][0]
        run = best = 1
        for a, b in zip(ms, ms[1:]):
            run = run + 1 if a.who == b.who and b.at - a.at < timedelta(minutes=10) else 1
            best = max(best, run)
        if best >= 5:
            o.fact(f"Up to {best} messages in a row came from one side within minutes. That is pressure.", f.id, level=1, kind="computed", n=best)
        gone = [m for m in ms if re.search(r"this message was deleted|you deleted this message|message deleted", m.text, re.I)]
        if gone:
            o.fact(f"{count(len(gone), 'message was', 'messages were')} deleted in {f.name}. The time and sender still show.", f.id, gone[0].text, level=1, n=len(gone))
        night = [m for m in ms if m.who == top and (m.at.hour >= 23 or m.at.hour < 5)]
        if len(night) >= 3:
            o.fact(f"{top} wrote {len(night)} messages between 11 pm and 5 am.", f.id, night[0].text.split("\n")[0], level=1, n=len(night))
    for t in c.tables:
        d, num, dur = t.col(r"date|time"), t.col(r"number|phone|mobile|caller|contact|address"), t.col(r"duration|sec")
        if num is None or d is None or dur is None:
            continue
        rows = [(r[num], t.numbers(dur)[i] or 0) for i, r in enumerate(t.rows) if num < len(r) and r[num]]
        n = Counter(a for a, _ in rows)
        sec = Counter()
        for a, s in rows:
            sec[a] += s
        a, k = n.most_common(1)[0]
        o.fact(f"{t.name}: {count(len(rows), 'call')} with {count(len(n), 'number')}. Most often {a}: {k} times, {sec[a] / 60:.0f} minutes in all.", t.source, a, level=1, kind="computed", check=lambda: sum(n.values()) == len(rows), n=[len(rows), len(n), k, round(sec[a] / 60)], value=a)
        long = max(rows, key=lambda r: r[1])
        if long[1] >= 3600:
            o.fact(f"The longest call lasted {long[1] / 3600:.1f} hours, with {long[0]}. Keeping someone on the line for hours is a sign of a \"digital arrest\".", t.source, long[0], level=2, kind="computed", h=round(long[1] / 3600, 1), value=long[0])
        ring = [a for a, s in rows if s <= 3]
        if len(ring) >= 5 and len(set(ring)) >= 5:
            o.fact(f"{len(ring)} calls lasted 3 seconds or less, from {len(set(ring))} numbers. That fits automatic calling.", t.source, level=1, kind="computed", n=[len(ring), len(set(ring))])
    for m, sid, qu in hits(c, r"\b([A-Z]{2})-([A-Z0-9]{6})(?:-([PSTG]))?\b", 0, 6):
        what = {"P": "advertising", "S": "service", "T": "transaction", "G": "government"}.get(m[3] or "", "")
        o.fact(f"{m.group()} is a registered SMS sender name in India{', marked as ' + what if what else ''}. Sender names can still be misused, so check the text itself.", sid, m.group(), kind="matched", value=m.group())
    if not o.facts and re.search(r"\bcall(?:ed)?\b|phone|chat", c.text, re.I):
        o.need("Export the chat from the app, and the call list from the phone or the operator's app, and add both.")


def pulse(c):
    """Radar parameters written in the case, in Hz, seconds, watts."""
    g = lambda p: next(((float(m[1].replace(",", "")) * {"k": 1e3, "m": 1e6, "g": 1e9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "n": 1e-9, "": 1}.get((m[2] or "").lower() if (m[2] or "") != "m" or "hz" in m.group().lower() or "w" in m.group().lower()[-2:] else "milli", 1e-3), sid, m.group()) for m, sid, _ in hits(c, p)), None)
    return {"prf": g(r"\b(?:PRF|pulse repetition (?:frequency|rate))\W{0,5}(?:of |is )?([\d.,]+)\s*([kM]?)Hz"), "pw": g(r"\b(?:PW|pulse ?width|pulse length)\W{0,5}(?:of |is )?([\d.,]+)\s*([munµμ]?)s(?:ec)?\b"), "power": g(r"\bpeak power\W{0,5}(?:of |is )?([\d.,]+)\s*([kM]?)W\b"), "freq": g(r"\b(?:RF|carrier|centre frequency|center frequency|radar frequency|operating frequency)\W{0,5}(?:of |is )?([\d.,]+)\s*([kMG]?)Hz")}


C = 299792458.0


@engine(10, "ELINT", "Electronic Intelligence", 0, "Works out what pulse parameters written in the case mean: range, resolution and share of time on air.", "Write the parameters into the case, for example PRF 1000 Hz and pulse width 1 us.", "Which technical values of a radar or transmitter are given?")
def elint(c, o):
    p = pulse(c)
    if not p["prf"] and not p["pw"]:
        return
    if p["prf"]:
        v, sid, qu = p["prf"]
        r = C / (2 * v) / 1000
        o.fact(f"With {si(v, 'Hz')} pulse repetition, echoes are clear up to {r:,.1f} km. Beyond that, distances can be mistaken.", sid, qu, kind="computed", check=lambda: near(2 * r * 1000 / C, 1 / v), r=round(r, 1), v=si(v, ""))
    if p["pw"]:
        w, sid, qu = p["pw"]
        o.fact(f"A plain pulse of {w * 1e6:.3g} millionths of a second separates two objects that are at least {C * w / 2:,.0f} m apart.", sid, qu, kind="computed", check=lambda: near((C * w / 2) * 2 / C, w), w=f"{w * 1e6:.3g}", m=round(C * w / 2))
    if p["prf"] and p["pw"]:
        d = p["prf"][0] * p["pw"][0]
        if d >= 1:
            o.fact("The two values cannot both be right: the pulse would be longer than the time between pulses.", p["pw"][1], p["pw"][2], level=1, kind="computed")
        else:
            o.fact(f"The transmitter is on air {d * 100:.3g}% of the time" + (f", so the mean power is {si(d * p['power'][0], 'W')}" if p["power"] else "") + ".", "made", kind="computed", d=f"{d * 100:.3g}", mean=si(d * p["power"][0], "") if p["power"] else "")
