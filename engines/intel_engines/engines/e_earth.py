"""50 to 69: sea, air, space, signals of nature, places and transport."""
import statistics
from collections import Counter
from datetime import datetime, timedelta

from ..core import checks
from ..core.net import live
from ..core.text import INDIA, dates, first_date
from .a_open import C, places, pulse, sound
from .common import *

MID = {"419": "India", "412": "China", "413": "China", "414": "China", "477": "Hong Kong", "563": "Singapore", "564": "Singapore", "565": "Singapore", "566": "Singapore", "538": "the Marshall Islands", "636": "Liberia", "637": "Liberia", "351": "Panama", "352": "Panama", "353": "Panama", "354": "Panama", "355": "Panama", "356": "Panama", "357": "Panama", "370": "Panama", "371": "Panama", "372": "Panama", "373": "Panama", "374": "Panama", "232": "the United Kingdom", "233": "the United Kingdom", "234": "the United Kingdom", "235": "the United Kingdom", "338": "the United States", "366": "the United States", "367": "the United States", "368": "the United States", "369": "the United States", "470": "the United Arab Emirates", "471": "the United Arab Emirates", "403": "Saudi Arabia", "422": "Iran", "463": "Pakistan", "405": "Bangladesh", "417": "Sri Lanka", "273": "Russia", "215": "Malta", "229": "Malta", "248": "Malta", "249": "Malta", "256": "Malta", "209": "Cyprus", "210": "Cyprus", "212": "Cyprus", "237": "Greece", "239": "Greece", "240": "Greece", "241": "Greece", "431": "Japan", "432": "Japan", "440": "South Korea", "441": "South Korea", "533": "Malaysia", "525": "Indonesia", "574": "Vietnam", "567": "Thailand", "548": "the Philippines", "503": "Australia", "211": "Germany", "218": "Germany", "226": "France", "227": "France", "228": "France", "244": "the Netherlands", "245": "the Netherlands", "246": "the Netherlands", "247": "Italy", "224": "Spain", "225": "Spain", "219": "Denmark", "220": "Denmark", "257": "Norway", "258": "Norway", "259": "Norway", "265": "Sweden", "266": "Sweden", "230": "Finland", "261": "Poland", "205": "Belgium"}


def mmsi_kind(v):
    if v.startswith("00"):
        return "a coast station", MID.get(v[2:5])
    if v.startswith("111"):
        return "a search and rescue aircraft", MID.get(v[3:6])
    if v.startswith(("970", "972", "974")):
        return "an emergency beacon, not a ship", None
    if v.startswith("99"):
        return "a buoy or light", MID.get(v[2:5])
    if v[0] in "234567":
        return "a ship", MID.get(v[:3])
    return "nothing that is given out to ships", None


@engine(50, "MARINT", "Maritime Intelligence", 4, "Checks ship numbers (IMO, MMSI) and says under which flag a ship sails.", "Add an IMO number or an MMSI.", "Which ship, port or cargo is named, and what is claimed about it?")
def marint(c, o):
    for e in c.get("imo"):
        o.see(e, f"IMO {e.value} {'has a correct check digit. The number stays with the ship even when name and flag change' if e.valid else 'has a wrong check digit, so no ship has this number'}.", 0 if e.valid else 2, "computed", lambda e=e: (sum(int(x) * (7 - i) for i, x in enumerate(e.value[:6])) % 10 == int(e.value[6])) == e.valid)
    for e in c.get("mmsi"):
        k, f = mmsi_kind(e.value)
        o.see(e, f"MMSI {e.value} belongs to {k}{' under the flag of ' + f if f else ''}.", 0 if f else 1, "matched")


ICAO = [(0x800000, 0x83FFFF, "India"), (0xA00000, 0xAFFFFF, "the United States"), (0x400000, 0x43FFFF, "the United Kingdom"), (0x760000, 0x767FFF, "Pakistan"), (0x780000, 0x7BFFFF, "China"), (0x896000, 0x896FFF, "the United Arab Emirates"), (0x3C0000, 0x3FFFFF, "Germany"), (0x380000, 0x3BFFFF, "France"), (0x7C0000, 0x7FFFFF, "Australia"), (0x100000, 0x1FFFFF, "Russia"), (0x840000, 0x87FFFF, "Japan"), (0xC00000, 0xC3FFFF, "Canada"), (0x768000, 0x76FFFF, "Singapore"), (0x06A000, 0x06AFFF, "Qatar"), (0x710000, 0x717FFF, "Saudi Arabia"), (0x702000, 0x702FFF, "Bangladesh"), (0x770000, 0x777FFF, "Sri Lanka"), (0x70A000, 0x70AFFF, "Nepal"), (0x750000, 0x757FFF, "Malaysia"), (0x880000, 0x887FFF, "Thailand"), (0x300000, 0x33FFFF, "Italy"), (0x340000, 0x37FFFF, "Spain"), (0x480000, 0x487FFF, "the Netherlands"), (0x4B8000, 0x4BFFFF, "Turkey"), (0x730000, 0x737FFF, "Iran")]
icao_country = lambda n: next((x for a, b, x in ICAO if a <= n <= b), None)
AIRLINE = {"AI": "Air India", "6E": "IndiGo", "SG": "SpiceJet", "QP": "Akasa Air", "IX": "Air India Express", "EK": "Emirates", "QR": "Qatar Airways", "EY": "Etihad", "SQ": "Singapore Airlines", "BA": "British Airways", "LH": "Lufthansa", "TK": "Turkish Airlines", "UL": "SriLankan Airlines", "FZ": "flydubai", "G9": "Air Arabia", "MH": "Malaysia Airlines", "TG": "Thai Airways", "CX": "Cathay Pacific"}


@engine(51, "AVIINT", "Aviation Intelligence", 4, "Reads aircraft registrations, transponder codes and flight numbers.", "Add a registration such as VT-ABC, a six-digit transponder code or a flight number.", "Which flight or aircraft is named, and does the story depend on it?")
def aviint(c, o):
    for e in c.get("aircraft"):
        o.see(e, f"{e.shown} is an Indian registration. The owner stands in the public register of the DGCA.", 0, "matched")
        o.link("Civil aircraft register (DGCA)", "https://www.dgca.gov.in/")
    for m, sid, qu in hits(c, r"\b(?:ICAO(?:24)?|hex|mode ?s|transponder)\W{1,12}([0-9A-F]{6})\b"):
        n = int(m[1], 16)
        f = icao_country(n)
        o.fact(f"The transponder code {m[1].upper()} {'was given out by ' + f if f else 'is not in the list of countries of this tool'}.", sid, m[1], kind="matched", value=m[1].upper())
    for m, sid, qu in hits(c, r"\bflight\W{0,3}(?:no\.?|number)?\W{0,3}([A-Z0-9]{2})[ -]?(\d{2,4})\b", limit=5):
        a = AIRLINE.get(m[1].upper())
        if a:
            o.fact(f"Flight {m[1].upper()} {m[2]} would be flown by {a}. Whether it flew that day shows on the airport's or airline's site.", sid, m.group(), kind="matched", value=m[1].upper() + m[2])


MU = 398600.4418


@engine(52, "SPACEINT", "Space Intelligence", 4, "Reads orbit data (TLE) and works out height, time for one round and kind of orbit.", "Add the two lines of a TLE.", "Which satellite or space event is mentioned?")
def spaceint(c, o):
    for m, sid, qu in hits(c, r"^(1 [ \d]{5}[UCS ].{60,62})\r?\n(2 [ \d]{5} .{60,62})$", re.M, 10):
        a, b = m[1].rstrip(), m[2].rstrip()
        if len(a) < 69 or len(b) < 69:
            continue
        ok = checks.tle(a) and checks.tle(b)
        no, y, d = a[2:7].strip(), int(a[18:20]), float(a[20:32])
        at = datetime(1900 + y if y >= 57 else 2000 + y, 1, 1) + timedelta(days=d - 1)
        inc, ecc, n = float(b[8:16]), float("0." + b[26:33].replace(" ", "0")), float(b[52:63])
        T = 1440 / n
        sma = (MU * (T * 60 / (2 * math.pi)) ** 2) ** (1 / 3)
        lo, hi = sma * (1 - ecc) - 6378.137, sma * (1 + ecc) - 6378.137
        kind = "geostationary height" if 1400 < T < 1470 else "low orbit" if hi < 2000 else "medium orbit" if lo > 2000 else "a stretched orbit"
        o.fact(f"Satellite {no}: one round in {T:.1f} minutes, between {lo:,.0f} and {hi:,.0f} km high, tilted {inc:.1f} degrees ({kind}).", sid, a, kind="computed", value=no, check=lambda s=sma, T=T: near(2 * math.pi * math.sqrt(s ** 3 / MU) / 60, T), n=[f"{T:.1f}", round(lo), round(hi), f"{inc:.1f}"])
        if not ok:
            o.fact(f"The check sum of the orbit data of satellite {no} is wrong. A digit was changed.", sid, a, level=2, kind="computed", value=no)
        age = (c.now - at).days
        if age > 14:
            o.fact(f"The orbit data of satellite {no} is {age} days old. Positions worked out from it can be off by many kilometres.", sid, a, level=1, kind="computed", age=age, value=no)


def sun(lat, lon, utc):
    """Height and direction of the sun in degrees."""
    d = (utc - datetime(2000, 1, 1, 12)).total_seconds() / 86400
    g, L = math.radians((357.529 + .98560028 * d) % 360), (280.459 + .98564736 * d) % 360
    lam, eps = math.radians(L + 1.915 * math.sin(g) + .020 * math.sin(2 * g)), math.radians(23.439 - 3.6e-7 * d)
    ra, dec = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam)), math.asin(math.sin(eps) * math.sin(lam))
    ha = math.radians((280.46061837 + 360.98564736629 * d + lon) % 360) - ra
    p = math.radians(lat)
    alt = math.asin(math.sin(p) * math.sin(dec) + math.cos(p) * math.cos(dec) * math.cos(ha))
    az = math.atan2(-math.sin(ha), math.tan(dec) * math.cos(p) - math.sin(p) * math.cos(ha))
    return math.degrees(alt), math.degrees(az) % 360


@engine(53, "SATINT", "Satellite Intelligence", 4, "Reads names of satellite pictures (which satellite, when, where) and works out where the sun stood, to test the shadows in a photo.", "Add the name of a satellite scene, a GeoTIFF, or a photo with place and time.", "Which picture from above is used as proof, and of which day?")
def satint(c, o):
    for m, sid, qu in hits(c, r"\bS2([ABC])_MSI(L1C|L2A)_(\d{8})T(\d{6})_N\d{4}_R(\d{3})_T(\d{2})([A-Z])([A-Z]{2})", 0):
        d = datetime.strptime(m[3] + m[4], "%Y%m%d%H%M%S") + INDIA
        o.fact(f"A picture by Sentinel-2{m[1]}, taken on {day(d, True)} India time, tile {m[6]}{m[7]}{m[8]} (near longitude {int(m[6]) * 6 - 183} degrees).", sid, m.group(), kind="computed", d=day(d, True), lon=int(m[6]) * 6 - 183, value=m.group())
        o.link("Look at the scene (Copernicus Browser)", "https://browser.dataspace.copernicus.eu/")
    for m, sid, qu in hits(c, r"\bL([COTE])0([4-9])_L\w{3}_(\d{3})(\d{3})_(\d{8})_\d{8}_\d\d_\w\w", 0):
        o.fact(f"A picture by Landsat {m[2]}, taken on {day(datetime.strptime(m[5], '%Y%m%d'))}, path {m[3]}, row {m[4]}.", sid, m.group(), kind="matched", value=m.group(), d=day(datetime.strptime(m[5], "%Y%m%d")))
    for f in c.images:
        g = f.meta.get("geotiff")
        if g:
            nums = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?(?:e-?\d+)?", g.get("33922", g.get(33922, "")))]
            o.fact(f"{f.name} is a map picture with a place built in" + (f": its corner lies at {nums[4]:.5f}, {nums[3]:.5f}" if len(nums) >= 5 else "") + ".", f.id, kind="matched", n=nums[:6])
        at = re.match(r"(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)", f.meta.get("exif", {}).get("DateTimeOriginal", ""))
        if at and f.meta.get("gps"):
            t = datetime(*map(int, at.groups()))
            h, az = sun(*f.meta["gps"], t - INDIA)
            o.fact(f"{f.name}: at the stored place and time the sun stood {h:.0f} degrees {'above' if h > 0 else 'below'} the horizon" + (f" in the direction {az:.0f} degrees. A person of 170 cm throws a shadow of {170 / math.tan(math.radians(h)):.0f} cm. Compare it with the picture." if h > 3 else ". A picture in bright daylight would not fit."), f.id, f.meta["exif"]["DateTimeOriginal"], level=1, kind="computed", n=[round(h), round(az), 170, round(170 / math.tan(math.radians(h))) if h > 3 else 0])


SERV = [(526.5e3, 1606.5e3, "medium-wave radio"), (26.957e6, 27.283e6, "free small devices and citizens' band"), (88e6, 108e6, "FM radio"), (108e6, 118e6, "aircraft navigation"), (118e6, 137e6, "aircraft voice"), (137e6, 138e6, "weather satellites"), (144e6, 146e6, "amateur radio"), (156e6, 162.05e6, "ships, with AIS at 161.975 and 162.025 MHz"), (433.05e6, 434.79e6, "small devices such as remote controls"), (446e6, 446.2e6, "licence-free walkie-talkies in some countries"), (703e6, 803e6, "mobile phones (700 band)"), (824e6, 894e6, "mobile phones (850 band)"), (865e6, 868e6, "licence-free devices in India, such as smart meters and RFID"), (890e6, 960e6, "mobile phones (900 band)"), (1089e6, 1091e6, "aircraft position signals (ADS-B)"), (1574e6, 1577e6, "satellite navigation (GPS L1)"), (1710e6, 1880e6, "mobile phones (1800 band)"), (1920e6, 2170e6, "mobile phones (2100 band)"), (2300e6, 2400e6, "mobile phones (2300 band)"), (2400e6, 2483.5e6, "Wi-Fi and Bluetooth"), (3300e6, 3670e6, "5G mobile phones"), (5150e6, 5875e6, "Wi-Fi and drones"), (24.25e9, 28.5e9, "5G at short range")]


@engine(54, "RF", "Radio Frequency Intelligence", 4, "Says what a radio frequency is used for in India, and how strongly a signal fades with distance.", "Name a frequency, for example 433.92 MHz.", "Which radio device is described, and what could it do?")
def rf(c, o):
    for e in c.get("freq")[:12]:
        f = float(e.value)
        if f < 1e4:
            continue
        s = next((x for a, b, x in SERV if a <= f <= b), None)
        w = C / f
        loss = 20 * math.log10(4 * math.pi * 1000 / w)
        o.see(e, f"{si(f, 'Hz')}: {s or 'no service in the list of this tool'}. Wavelength {w * 100:.3g} cm. Over one free kilometre the signal loses {loss:.0f} dB.", 0 if s else 1, "computed", lambda f=f, l=loss: near(32.4478 + 20 * math.log10(f / 1e6), l, 1e-3, .05), n=[si(f, ""), f"{w * 100:.3g}", round(loss)])
    for m, sid, qu in hits(c, r"\b(?:jammer|signal booster|imsi catcher|sim ?box|sms blaster|fake (?:tower|bts))\b", limit=4):
        o.fact(f"A {m.group().lower()} is named. Such devices need a licence in India or are banned. Report it on Sanchar Saathi.", sid, m.group(), level=2, kind="matched")


# ---- AIS ----
def ais_bits(pay, fill):
    b = "".join(f"{(v - 8 if v > 40 else v):06b}" for v in (ord(ch) - 48 for ch in pay))
    return b[:len(b) - fill] if fill else b


def ais(c):
    """Decoded ship messages: dicts with mmsi, type and what the message holds."""
    if "ais" in c.exports_cache:
        return c.exports_cache["ais"]
    u = lambda b, i, n: int(b[i:i + n] or "0", 2)
    s = lambda b, i, n: u(b, i, n) - (1 << n if b[i:i + 1] == "1" else 0)
    txt = lambda b, i, n: "".join(chr(v + 64 if v < 32 else v) for v in (u(b, k, 6) for k in range(i, i + n, 6))).split("@")[0].strip()
    out, part = [], {}
    for m, sid, qu in hits(c, r"!(?:AI|BS)VD[MO],(\d),(\d),(\d?),([AB12]?),([^,\s]+),(\d)\*([0-9A-F]{2})", 0, 5000):
        ok = checks.nmea(m.group())
        k = (m[3], m[4])
        if m[1] != "1":
            part.setdefault(k, []).append(m[5])
            if len(part[k]) < int(m[1]):
                continue
            pay = "".join(part.pop(k))
        else:
            pay = m[5]
        b = ais_bits(pay, int(m[6]))
        t, r = u(b, 0, 6), {"ok": ok, "source": sid, "quote": m.group(), "mmsi": f"{u(b, 8, 30):09d}"}
        r["type"] = t
        if t in (1, 2, 3, 18) and len(b) >= 149:
            j = 57 if t == 18 else 61
            r.update(sog=u(b, 46 if t == 18 else 50, 10) / 10, lon=s(b, j, 28) / 6e5, lat=s(b, j + 28, 27) / 6e5, cog=u(b, j + 55, 12) / 10, head=u(b, j + 67, 9), sec=u(b, j + 76, 6))
        elif t == 5 and len(b) >= 420:
            r.update(imo=u(b, 40, 30), call=txt(b, 70, 42), name=txt(b, 112, 120), kind=u(b, 232, 8), draught=u(b, 294, 8) / 10, dest=txt(b, 302, 120))
        elif t == 24 and u(b, 38, 2) == 0:
            r["name"] = txt(b, 40, 120)
        out.append(r)
    c.exports_cache["ais"] = out
    return out


@engine(55, "AIS", "AIS Ship Tracking Intelligence", 4, "Decodes ship position messages (AIS) letter by letter: which ship, where, how fast, where to.", "Add AIS lines that begin with !AIVDM.", "What does a ship's signal say, and does it fit the story?")
def aisint(c, o):
    ms = ais(c)
    bad = [m for m in ms if not m["ok"]]
    if bad:
        o.fact(f"{len(bad)} of {len(ms)} ship messages have a wrong check sum. They were damaged or changed.", bad[0]["source"], bad[0]["quote"], level=2, kind="computed", n=[len(bad), len(ms)])
    for r in [m for m in ms if m["ok"]][:12]:
        k, f = mmsi_kind(r["mmsi"])
        if "lat" in r and abs(r["lat"]) <= 90 and abs(r["lon"]) <= 180:
            o.fact(f"Ship {r['mmsi']}{' (' + f + ')' if f else ''} reported {r['lat']:.5f}, {r['lon']:.5f}, speed {r['sog']:.1f} knots, course {r['cog']:.0f} degrees.", r["source"], r["quote"], kind="computed", value=r["mmsi"], n=[f"{r['lat']:.5f}", f"{r['lon']:.5f}", r["sog"], round(r["cog"])])
        elif r.get("name"):
            o.fact(f"Ship {r['mmsi']} calls itself {r['name']}" + (f", IMO {r['imo']}, bound for {r['dest'] or 'no named port'}" if r["type"] == 5 else "") + ". The crew types this in, so it can be wrong.", r["source"], r["quote"], level=2 if r.get("imo") and not checks.imo(f"{r['imo']:07d}") else 0, kind="computed", value=r["mmsi"], imo=r.get("imo"), name=r["name"], dest=r.get("dest"))


# ---- ADS-B ----
def adsb(c):
    """Decoded aircraft messages with a correct check sum."""
    if "adsb" in c.exports_cache:
        return c.exports_cache["adsb"]
    abc, out, pos = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ##### ###############0123456789######", [], {}
    for m, sid, qu in hits(c, r"\b(8[D-F][0-9A-F]{26})\b", re.I, 5000):
        h = m[1].upper()
        r = {"icao": h[2:8], "source": sid, "quote": m[1], "ok": checks.modes_crc(h)}
        b = f"{int(h, 16):0112b}"
        u = lambda i, n: int(b[32 + i:32 + i + n], 2)
        tc = r["tc"] = u(0, 5)
        if r["ok"]:
            if 1 <= tc <= 4:
                r["call"] = "".join(abc[u(8 + 6 * i, 6)] for i in range(8)).strip("# ")
            elif 9 <= tc <= 18:
                alt = u(8, 12)
                r["alt"] = ((alt >> 5) * 16 + (alt & 15)) * 25 - 1000 if alt & 16 else None
                odd, la, lo = u(21, 1), u(22, 17) / 131072, u(39, 17) / 131072
                pos.setdefault(h[2:8], {})[odd] = (la, lo)
                p = pos[h[2:8]]
                if len(p) == 2:
                    q = cpr(p[0], p[1], odd)
                    if q:
                        r["lat"], r["lon"] = q
            elif tc == 19 and u(5, 3) in (1, 2):
                ew, vx, ns, vy = u(13, 1), u(14, 10) - 1, u(24, 1), u(25, 10) - 1
                vx, vy = (-vx if ew else vx), (-vy if ns else vy)
                r["speed"], r["track"] = math.hypot(vx, vy), math.degrees(math.atan2(vx, vy)) % 360
                r["climb"] = (-1 if u(36, 1) else 1) * (u(37, 9) - 1) * 64
        out.append(r)
    c.exports_cache["adsb"] = out
    return out


def zones(lat):
    if abs(lat) >= 87:
        return 1 if abs(lat) > 87 else 2
    return int(2 * math.pi / math.acos(1 - (1 - math.cos(math.pi / 30)) / math.cos(math.radians(abs(lat))) ** 2)) if lat else 59


def cpr(even, odd, last):
    j = math.floor(59 * even[0] - 60 * odd[0] + .5)
    la = [6 * (j % 60 + even[0]), 360 / 59 * (j % 59 + odd[0])]
    la = [x - 360 if x >= 270 else x for x in la]
    if zones(la[0]) != zones(la[1]):
        return None
    lat, nl = la[last], zones(la[last])
    ni = max(nl - last, 1)
    m = math.floor(even[1] * (nl - 1) - odd[1] * nl + .5)
    lon = 360 / ni * (m % ni + (odd if last else even)[1])
    return lat, lon - 360 if lon >= 180 else lon


@engine(56, "ADSB", "ADS-B Aircraft Tracking Intelligence", 4, "Decodes aircraft position messages: which aircraft, height, place, speed and direction.", "Add raw ADS-B messages of 28 hexadecimal characters.", "What does an aircraft's signal say, and does it fit the story?")
def adsbint(c, o):
    ms = adsb(c)
    bad = [m for m in ms if not m["ok"]]
    if bad:
        o.fact(f"{len(bad)} of {len(ms)} aircraft messages have a wrong check sum. They were damaged or changed.", bad[0]["source"], bad[0]["quote"], level=1, kind="computed", n=[len(bad), len(ms)])
    for r in [m for m in ms if m["ok"]][:14]:
        f = icao_country(int(r["icao"], 16))
        who = f"Aircraft {r['icao']}{' (' + f + ')' if f else ''}"
        if r.get("call"):
            o.fact(f"{who} flies under the call sign {r['call']}.", r["source"], r["quote"], kind="computed", value=r["icao"], call=r["call"])
        elif "lat" in r:
            o.fact(f"{who} was at {r['lat']:.4f}, {r['lon']:.4f}{', ' + format(r['alt'], ',') + ' feet high' if r.get('alt') is not None else ''}.", r["source"], r["quote"], kind="computed", value=r["icao"], n=[f"{r['lat']:.4f}", f"{r['lon']:.4f}", r.get("alt")])
        elif "speed" in r:
            o.fact(f"{who} flew {r['speed']:.0f} knots in the direction {r['track']:.0f} degrees and {'climbed' if r['climb'] > 0 else 'sank' if r['climb'] < 0 else 'kept its height'}{' ' + str(abs(r['climb'])) + ' feet a minute' if r['climb'] else ''}.", r["source"], r["quote"], kind="computed", value=r["icao"], n=[round(r["speed"]), round(r["track"]), r["climb"]])


def series(c):
    """(table, time column, value column, [(time, value)]) for every measured column."""
    out = []
    for t in c.tables:
        d = t.col(r"date|time|timestamp")
        if d is None or c.payments and t.col(r"debit|credit|balance") is not None:
            continue
        when = [first_date(x)[0] for x in t.cells(d)]
        for i in t.numeric():
            if i == d or re.search(r"\b(?:id|no|number|phone|lat\w*|lon\w*|account|pin)\b", t.header[i], re.I):
                continue
            v = [(a, b) for a, b in zip(when, t.numbers(i)) if a and b is not None]
            if len(v) >= 8:
                out.append((t, t.header[i], v))
    return out


@engine(57, "METINT", "Measurement and Signature Intelligence (METINT)", 4, "Reads measured values over time and finds trend, sudden steps and peaks. It also reads airport weather codes (METAR), because the short name often means weather.", "Add a table with a time column and a measured value, or a METAR line.", "Which measured values are given, and what do they show?")
def metint(c, o):
    for t, h, v in series(c)[:6]:
        y = [b for _, b in v]
        n = len(y)
        mx, my = (n - 1) / 2, statistics.mean(y)
        sxx = sum((i - mx) ** 2 for i in range(n))
        sl = sum((i - mx) * (b - my) for i, b in enumerate(y)) / sxx
        r2 = (sl * sxx) ** 2 / (sxx * sum((b - my) ** 2 for b in y)) if statistics.pstdev(y) else 0
        o.fact(f"{h}: {n} values from {min(y):g} to {max(y):g}, mean {my:.4g}. " + (f"It {'rises' if sl > 0 else 'falls'} steadily (the trend explains {r2 * 100:.0f}%)." if r2 > .5 else "There is no steady trend."), t.source, h, kind="computed", check=lambda y=y, m=my: near(sum(y) / len(y), m), n=[n, f"{min(y):g}", f"{max(y):g}", f"{my:.4g}", round(r2 * 100)])
        best = max(((abs(statistics.mean(y[k:]) - statistics.mean(y[:k])) / ((statistics.pstdev(y[:k]) + statistics.pstdev(y[k:])) / 2 + 1e-9), k) for k in range(4, n - 3)), default=(0, 0))
        if best[0] > 4 and r2 < .9:
            k = best[1]
            o.fact(f"{h} jumps from about {statistics.mean(y[:k]):.4g} to about {statistics.mean(y[k:]):.4g} on {day(v[k][0], True)}. Ask what was changed then.", t.source, h, level=1, kind="computed", n=[f"{statistics.mean(y[:k]):.4g}", f"{statistics.mean(y[k:]):.4g}"], d=day(v[k][0], True))
    for m, sid, qu in hits(c, r"\b(?:METAR )?([A-Z]{4}) (\d{2})(\d{2})(\d{2})Z (?:AUTO )?(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT(?: \d{3}V\d{3})? (CAVOK|\d{4})((?: [-+A-Z0-9]+)*?)(?: (M?\d{2})/(M?\d{2}))?(?: Q(\d{4}))?", 0, 5):
        w = {"HZ": "haze", "FG": "fog", "BR": "mist", "RA": "rain", "TSRA": "thunderstorm with rain", "DZ": "drizzle", "FU": "smoke", "DU": "dust"}
        say = [x for k, x in w.items() if re.search(rf"[ +-]{k}\b", m[9] or "")]
        o.fact(f"Weather at airport {m[1]} on day {int(m[2])} at {m[3]}:{m[4]} UTC: wind {m[6]} knots, {'clear view' if m[8] == 'CAVOK' else 'view ' + str(int(m[8])) + ' metres'}{', ' + listing(say) if say else ''}{', ' + m[10].replace('M', '-') + ' degrees' if m[10] else ''}.", sid, m.group(), kind="matched", n=[int(m[2]), f"{m[3]}:{m[4]}", m[6], int(m[8]) if m[8].isdigit() else 0, (m[10] or "").replace("M", "-")])


@engine(58, "MASINT", "Measurement and Signature Intelligence (broad)", 4, "Joins all measured traces of the case (sound, radio, radar, ground, radiation) and says whether they speak of the same moment and place.", "Add at least two kinds of measurements, for example a recording and a radio log.", "Which physical traces exist, and do they belong to the same event?", last=True)
def masint(c, o):
    kinds = {"AUDINT": "sound", "ACOUSTINT": "sound", "SIGINT": "radio", "RF": "radio", "ELINT": "radar", "RADINT": "radar", "SEISINT": "ground movement", "NUCINT": "radiation", "METINT": "measured series", "ENVINT": "air", "IMINT": "light"}
    got = {}
    for f in c.results:
        if f.engine in kinds and f.grade != "doubtful":
            got.setdefault(kinds[f.engine], f)
    if len(got) >= 2:
        f = next(iter(got.values()))
        o.fact(f"{len(got)} kinds of physical traces are in this case: {listing(list(got))}. They rest on: {listing([x.id for x in got.values()])}. Each kind is made by other means, so agreement between them weighs more than two photos.", "made", kind="computed", level=1, n=len(got), ids=[x.id for x in got.values()], check=lambda: len({kinds[x.engine] for x in c.results if x.engine in kinds and x.grade != "doubtful"}) == len(got))


@engine(59, "RADINT", "Radar Intelligence", 4, "Works out speeds, blind speeds and frequency shifts from radar values in the case.", "Write frequency, pulse repetition and speed into the case.", "Which radar measurement is used as proof, for example for a speed?")
def radint(c, o):
    p = pulse(c)
    v = next(((float(m[1]) / 3.6, sid, m.group()) for m, sid, _ in hits(c, r"\b(\d{2,4}(?:\.\d+)?)\s*(?:km/h|kmph|kph)\b")), None)
    if p["freq"] and v:
        w = C / p["freq"][0]
        fd = 2 * v[0] / w
        o.fact(f"At {si(p['freq'][0], 'Hz')}, something moving straight at the radar with {v[0] * 3.6:.0f} km/h shifts the echo by {fd:,.0f} Hz. At an angle of 25 degrees the radar shows only {v[0] * 3.6 * math.cos(math.radians(25)):.0f} km/h.", v[1], v[2], kind="computed", check=lambda: near(fd * C / (2 * p["freq"][0]), v[0]), n=[si(p["freq"][0], ""), round(v[0] * 3.6), round(fd), 25, round(v[0] * 3.6 * math.cos(math.radians(25)))])
    if p["freq"] and p["prf"]:
        b = C / p["freq"][0] * p["prf"][0] / 2
        o.fact(f"Objects moving at {b * 3.6:,.0f} km/h or a multiple of it are invisible to a simple pulse radar with these values.", p["prf"][1], p["prf"][2], kind="computed", check=lambda: near(2 * b * p["freq"][0] / C, p["prf"][0]), n=round(b * 3.6))


@engine(60, "ACOUSTINT", "Acoustic Intelligence", 4, "Finds clear tones, key presses and the direction of a sound in a recording.", "Add a recording as WAV. Two channels are needed for a direction.", "Which background sounds are described that could tell the place?")
def acoustint(c, o):
    for f in [f for f in c.files if f.kind == "wav"]:
        import io
        import wave
        np = need_lib("numpy")
        x, r = sound(f)
        if len(x) < r / 2:
            continue
        # Key presses of a phone: two tones at once, each in its own row.
        lo, hi, n = [697, 770, 852, 941], [1209, 1336, 1477, 1633], int(r * .04)
        t = np.arange(n) / r
        w = np.array([np.exp(-2j * np.pi * q_ * t) for q_ in lo + hi])
        last, keys, at = None, 0, None
        for i in range(0, min(len(x), r * 600) - n, n // 2):
            s = x[i:i + n]
            e = float((s ** 2).sum())
            k = None
            if e > 1e-4 * n:
                a = np.abs(w @ s) ** 2 * 2 / n
                j, m = int(a[:4].argmax()), int(a[4:].argmax())
                if a[j] + a[4 + m] > .8 * e and a[j] > .1 * e and a[4 + m] > .1 * e:
                    k = "123A456B789C*0#D"[j * 4 + m]
            if k and k != last:
                keys += 1
                at = at if at is not None else i / r
            last = k
        if keys >= 2:
            o.fact(f"{f.name} holds {keys} key presses of a phone, the first at {at:.1f} seconds. They can be worked out from the sound and may be a PIN, so they are not shown. Change that PIN and do not share the recording.", f.id, level=2, kind="computed", n=keys, at=round(at, 1))
        N = min(len(x), r * 30)
        sp = np.abs(np.fft.rfft(x[:N] * np.hanning(N))) ** 2
        fq = np.fft.rfftfreq(N, 1 / r)
        if sp.sum() > 0:
            top = []
            q_ = sp.copy()
            q_[fq < 20] = 0
            for _ in range(3):
                i = int(q_.argmax())
                a, b = max(0, i - 40), i + 41
                share = float(sp[max(0, i - 3):i + 4].sum() / sp.sum())
                if share > .08:
                    top.append((float(fq[i]), share))
                q_[a:b] = 0
            if top and keys < 2:
                o.fact(f"{f.name} is ruled by clear tones at {listing([f'{a:.0f} Hz' for a, _ in top])}. Machines, sirens and ring tones sound like this. Speech does not.", f.id, level=1, kind="computed", n=[round(a) for a, _ in top])
        with wave.open(io.BytesIO(f.data)) as h:
            if h.getnchannels() == 2 and h.getsampwidth() == 2:
                z = np.frombuffer(h.readframes(min(h.getnframes(), r * 5)), "<i2").reshape(-1, 2).astype(np.float64)
                a, b = z[:, 0] - z[:, 0].mean(), z[:, 1] - z[:, 1].mean()
                if a.std() > 10 and b.std() > 10 and not np.array_equal(a, b):
                    m = 1 << (len(a) * 2 - 1).bit_length()
                    k = np.fft.irfft(np.fft.rfft(a, m) * np.conj(np.fft.rfft(b, m)), m)
                    k = np.concatenate([k[-200:], k[:201]])
                    d = int(k.argmax()) - 200
                    if d and k.max() / (a.std() * b.std() * len(a)) > .5:
                        o.fact(f"In {f.name} the sound reaches the {'left' if d < 0 else 'right'} microphone first, by {abs(d) / r * 1000:.2f} thousandths of a second. The source stood on that side.", f.id, level=1, kind="computed", n=f"{abs(d) / r * 1000:.2f}")


@engine(61, "SEISINT", "Seismic Intelligence", 4, "Checks claims about earthquakes: distance from the two waves, energy, and the public list of quakes.", "Name the magnitude, the time between the two waves, or a place and day.", "Is an earthquake or a tremor claimed, where and when?", live=True)
def seisint(c, o):
    for m, sid, qu in hits(c, r"\bS\s?-\s?P\b[^\d\n]{0,25}(\d+(?:\.\d+)?)\s*s", limit=3):
        d = float(m[1]) * 6.0 * 3.5 / (6.0 - 3.5)
        o.fact(f"{m[1]} seconds between the two waves put the quake about {d:.0f} km away.", sid, m.group(), kind="computed", check=lambda m=m, d=d: near(d / 3.5 - d / 6, float(m[1])), n=round(d))
    for m, sid, qu in hits(c, r"\b(?:magnitude|richter|m)\W{0,3}(?:of |scale )?(\d\.\d)\b[^.\n]{0,60}(?:quake|richter|tremor|bhukamp)?|(?:earthquake|quake|bhukamp|tremor)[^.\n]{0,40}\b(\d\.\d)\b", limit=3):
        v = float(m[1] or m[2])
        if 2 <= v <= 9.7 and re.search(r"quake|richter|tremor|bhukamp|magnitude", qu, re.I):
            e = 10 ** (1.5 * v + 4.8)
            o.fact(f"A quake of magnitude {v} releases about {e / 4.184e12:,.3g} kilotons of TNT. One step more on the scale means about 32 times the energy.", sid, m.group(), kind="computed", check=lambda e=e, v=v: near((math.log10(e) - 4.8) / 1.5, v), n=[f"{e / 4.184e12:.3g}", v, 32])
    if re.search(r"earthquake|tremor|bhukamp", c.all_text, re.I) and c.get("date"):
        net = live(c, o, "The public list of earthquakes")
        d = first_date(c.get("date")[0].value)[0]
        if net and d:
            p = next((x for _, x, _, _ in places(c)), None)
            u = f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=4&starttime={d:%Y-%m-%d}&endtime={d + timedelta(days=1):%Y-%m-%d}" + (f"&latitude={p[0]}&longitude={p[1]}&maxradiuskm=800" if p else "&minlatitude=5&maxlatitude=38&minlongitude=66&maxlongitude=98")
            r = (net.get(u) or {}).get("features", [])
            e = c.get("date")[0]
            o.see(e, f"The public list shows {count(len(r), 'quake')} of magnitude 4 or more near {'the place' if p else 'India'} on {day(d)}" + (f", the strongest {max(x['properties']['mag'] for x in r)} {next(x['properties']['place'] for x in r if x['properties']['mag'] == max(y['properties']['mag'] for y in r))}." if r else "."), 1, "matched", None, n=[len(r), 4], d=day(d), r=[x["properties"] for x in r[:5]])


@engine(62, "NUCINT", "Radiation Safety Intelligence", 4, "Turns radiation readings into one unit and compares them with normal background and the limit for the public.", "Write a reading with its unit, for example 0.3 uSv/h.", "Is there talk of radiation, and does the number sound possible?")
def nucint(c, o):
    if re.search(r"\b(?:enrich\w*|weapon|bomb|fissile|critical mass)\b", c.question, re.I):
        o.refuse("Questions about nuclear material or devices are not answered here.")
        return
    for m, sid, qu in hits(c, r"(?<![\w.])(\d+(?:\.\d+)?)\s*(n|u|µ|μ|m)?(Sv|rem|R|Gy)\s*(?:/|per )\s*(?:h|hr|hour)\b", 0, 6):
        f = {"n": 1e-9, "u": 1e-6, "µ": 1e-6, "μ": 1e-6, "m": 1e-3, None: 1}[m[2]] * (1 if m[3] in ("Sv", "Gy") else .01)
        v = float(m[1]) * f * 1e6
        yr = v * 8760 / 1000
        o.fact(f"{m.group()} is {v:.3g} microsievert an hour. Normal background is about 0.05 to 0.3. " + (f"That is {v / .2:,.0f} times the usual. Leave the place and call 112." if v > 5 else "That is raised. Measure again with a second device." if v > .5 else "That is normal.") + (f" Staying there all year would give {yr:.3g} mSv. The limit for the public is 1 mSv a year on top of the background." if v <= 5 else ""), sid, m.group(), level=2 if v > 5 else 1 if v > .5 else 0, kind="computed", check=lambda v=v, y=yr: near(y * 1000 / 24 / 365, v), n=[f"{v:.3g}", .05, .3, f"{v / .2:.0f}", f"{yr:.3g}", 1, 112])
    for m, sid, qu in hits(c, r"\b(?:red mercury|rice puller|copper iridium|californium|nuclear (?:stone|material) (?:for sale|sell))\b", limit=3):
        o.fact(f"\"{m.group()}\" is offered in a known kind of fraud. The thing does not exist as described. Pay nothing.", sid, m.group(), level=2, kind="matched")


AQI = {"PM2.5": [(0, 30, 0, 50), (31, 60, 51, 100), (61, 90, 101, 200), (91, 120, 201, 300), (121, 250, 301, 400), (251, 500, 401, 500)], "PM10": [(0, 50, 0, 50), (51, 100, 51, 100), (101, 250, 101, 200), (251, 350, 201, 300), (351, 430, 301, 400), (431, 600, 401, 500)]}
AQN = [(50, "good"), (100, "satisfactory"), (200, "moderate"), (300, "poor"), (400, "very poor"), (999, "severe")]


def aqi(k, v):
    v = round(v)
    for a, b, x, y in AQI[k]:
        if a <= v <= b:
            return round((y - x) / (b - a) * (v - a) + x)
    return 500


@engine(63, "ENVINT", "Environmental Intelligence", 4, "Works out the Indian air quality index from dust values and compares it with what is claimed.", "Write PM2.5 or PM10 values, or add a table with them.", "Which claim about air, water or waste is made, and with which number?")
def envint(c, o):
    v = {}
    for m, sid, qu in hits(c, r"\bPM\s?(2\.5|10)\b[^\d\n]{0,20}(\d{1,3}(?:\.\d+)?)", limit=8):
        v.setdefault("PM" + m[1], (float(m[2]), sid, m.group()))
    for t in c.tables:
        for k, p in (("PM2.5", r"pm\s?2\.?5"), ("PM10", r"pm\s?10")):
            i = t.col(p)
            x = [a for a in t.numbers(i) if a is not None] if i is not None else []
            if x:
                v.setdefault(k, (statistics.mean(x[-24:]), t.source, t.header[i]))
    if not v:
        return
    ix = {k: aqi(k, x[0]) for k, x in v.items()}
    k = max(ix, key=ix.get)
    x, sid, qu = v[k]
    name = next(n for a, n in AQN if ix[k] <= a)
    o.fact(f"{k} of {x:.0f} gives an air quality index of {ix[k]}, \"{name}\" on the Indian scale. The scale is made for a mean over 24 hours.", sid, qu, level=1 if ix[k] > 200 else 0, kind="computed", check=lambda: ix[k] == 500 or any(near((ix[k] - a) / (b - a), (round(x) - p) / (q - p), .02, .02) for p, q, a, b in AQI[k] if p <= round(x) <= q), n=[round(x), ix[k], 24])
    said = next((m for m, _, _ in hits(c, r"\bAQI\W{0,4}(?:of |is |was )?(\d{2,3})\b")), None)
    if said and abs(int(said[1]) - ix[k]) > 25:
        o.fact(f"The text says AQI {said[1]}, but the dust values give {ix[k]}. Other countries use other scales, so ask which one was meant.", sid, qu, level=1, kind="computed", n=[int(said[1]), ix[k]])


@engine(64, "WEATHER", "Weather Intelligence", 4, "Tests whether the weather in a story or photo fits the place and day.", "Name place and date, and what the weather was said to be.", "What is said about weather, light or season, and does it fit the date?", live=True)
def weather(c, o):
    said = hits(c, r"[^.\n]{0,60}\b(heavy rain|raining|rain|barish|storm|cyclone|flood|fog|kohra|snow|heat ?wave|sunny|clear sky|power cut due to (?:rain|storm))\b[^.\n]{0,60}", limit=4)
    p, d = next((x for _, x, _, _ in places(c)), None), next((first_date(e.value)[0] for e in c.get("date") if e.value[:10] < c.now.date().isoformat()), None)
    if said and d:
        m, sid, qu = said[0]
        mo = d.month
        w = m[1].lower()
        odd = "rain" in w and mo in (12, 1, 2, 3, 4) or w in ("fog", "kohra") and mo in (5, 6, 7, 8, 9) or "heat" in w and mo in (11, 12, 1)
        o.fact(f"The story speaks of \"{m[1]}\" near {day(d)}. {'In most of India that is rare in this month, except in the south-east' if odd and 'rain' in w else 'That is rare in this month' if odd else 'That is common in this season'}. A weather archive can settle it.", sid, m[1], level=1 if odd else 0, kind="inferred", d=day(d))
    if p and d and (said or c.images):
        net = live(c, o, "Rain and temperature of that day and place")
        if net:
            r = net.get(f"https://archive-api.open-meteo.com/v1/archive?latitude={p[0]:.3f}&longitude={p[1]:.3f}&start_date={d:%Y-%m-%d}&end_date={d:%Y-%m-%d}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FKolkata")
            x = (r or {}).get("daily") or {}
            if x.get("precipitation_sum") and x["precipitation_sum"][0] is not None:
                o.fact(f"The archive says for {day(d)} at that place: {x['temperature_2m_min'][0]} to {x['temperature_2m_max'][0]} degrees and {x['precipitation_sum'][0]} mm of rain.", "made", level=1, kind="matched", d=day(d), r=x)


def shapes(c):
    """Points and lines of map files: (name, kind, [(lat, lon, time or None)], file)."""
    out = []
    for f in c.files:
        if f.kind == "xml" and "<gpx" in f.data[:4000].decode("latin-1").lower():
            t = f.data.decode("utf-8", "replace")
            for i, s in enumerate(re.findall(r"(?s)<trkseg>(.*?)</trkseg>", t)):
                pt = [(float(a), float(b), first_date(re.search(r"<time>([^<]+)", x)[1])[0] + INDIA if "<time>" in x else None) for a, b, x in re.findall(r'(?s)<trkpt[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>(.*?)</trkpt>', s)]
                out.append((f"track {i + 1}", "line", pt, f))
            for a, b, x in re.findall(r'(?s)<wpt[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>(.*?)</wpt>', t):
                n = re.search(r"<name>([^<]*)", x)
                out.append((n[1] if n else "point", "point", [(float(a), float(b), None)], f))
        elif f.kind == "xml" and "<kml" in f.data[:4000].decode("latin-1").lower():
            for x in re.findall(r"(?s)<Placemark.*?</Placemark>", f.data.decode("utf-8", "replace")):
                n, k = re.search(r"<name>([^<]*)", x), re.search(r"(?s)<coordinates>(.*?)</coordinates>", x)
                if k:
                    pt = [(float(q[1]), float(q[0]), None) for q in (y.split(",") for y in k[1].split()) if len(q) >= 2]
                    out.append((n[1].strip() if n else "place", "area" if "<Polygon" in x else "line" if len(pt) > 1 else "point", pt, f))
        elif f.kind == "json" and isinstance(f.meta["json"], dict) and f.meta["json"].get("type") in ("FeatureCollection", "Feature"):
            fs = f.meta["json"].get("features") or [f.meta["json"]]
            for x in fs[:5000]:
                g = x.get("geometry") or {}
                k, co = g.get("type"), g.get("coordinates")
                pt = [co] if k == "Point" else co if k == "LineString" else co[0] if k == "Polygon" else []
                if pt:
                    out.append((str((x.get("properties") or {}).get("name", k)), {"Point": "point", "LineString": "line", "Polygon": "area"}[k], [(float(q[1]), float(q[0]), None) for q in pt], f))
    return out


@engine(65, "MAPINT", "Mapping Intelligence", 4, "Reads map files, measures lines and areas, finds swapped coordinates, and writes all places of the case as one map file.", "Add a KML, GPX or GeoJSON file, or coordinates.", "Which places should be drawn on one map?")
def mapint(c, o):
    sh = shapes(c)
    by = Counter((f.name, k) for _, k, _, f in sh)
    for f in {id(x[3]): x[3] for x in sh}.values():
        o.fact(f"{f.name} holds {listing([count(n, k) for (a, k), n in by.items() if a == f.name])}.", f.id, kind="computed", n=[n for (a, _), n in by.items() if a == f.name])
        ll = [p for x in sh if x[3] is f for p in x[2]]
        if ll and all(68 <= p[0] <= 98 and 6 <= p[1] <= 38 for p in ll):
            o.fact(f"In {f.name} latitude and longitude seem to be swapped. As written, the places lie in the Arctic. Turned round, they lie in India.", f.id, level=2, kind="inferred")
    for n, k, pt, f in sh[:12]:
        if k == "line" and len(pt) > 1:
            d = sum(km(a[:2], b[:2]) for a, b in zip(pt, pt[1:]))
            o.fact(f"{n} in {f.name} is {d:,.2f} km long.", f.id, kind="computed", check=lambda pt=pt, d=d: near(sum(km2(a[:2], b[:2]) for a, b in zip(pt, pt[1:]) if a[:2] != b[:2]), d, .02, .05), n=f"{d:.2f}", name=n)
        elif k == "area" and len(pt) > 3:
            la = math.radians(statistics.mean(p[0] for p in pt))
            xy = [(math.radians(p[1]) * 6371.0088 * math.cos(la), math.radians(p[0]) * 6371.0088) for p in pt]
            a = abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(xy, xy[1:] + xy[:1]))) / 2
            o.fact(f"{n} in {f.name} covers {a:,.3g} square km ({a * 247.105:,.3g} acres).", f.id, kind="computed", n=[f"{a:.3g}", f"{a * 247.105:.3g}"], name=n)
    ps = places(c)
    if ps:
        x = lambda s: str(s).replace("&", "&amp;").replace("<", "&lt;")
        c.exports["places.kml"] = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' + "".join(f"<Placemark><name>{x(n)}</name><description>{x(c.label(s))}</description><Point><coordinates>{p[1]},{p[0]}</coordinates></Point></Placemark>" for n, p, s, _ in ps) + "</Document></kml>\n"
        o.fact(f"{count(len(ps), 'place')} of the case {'is' if len(ps) == 1 else 'are'} ready as a map file (places.kml).", "made", kind="computed", check=lambda: c.exports["places.kml"].count("<Placemark>") == len(ps), n=len(ps))


CITY = {"delhi": (28.61, 77.21, "11"), "mumbai": (19.08, 72.88, "40"), "thane": (19.22, 72.98, "40"), "pune": (18.52, 73.86, "41"), "nagpur": (21.15, 79.09, "44"), "kolkata": (22.57, 88.36, "70"), "chennai": (13.08, 80.27, "60"), "bengaluru": (12.97, 77.59, "56"), "bangalore": (12.97, 77.59, "56"), "hyderabad": (17.39, 78.49, "50"), "ahmedabad": (23.02, 72.57, "38"), "surat": (21.17, 72.83, "39"), "jaipur": (26.91, 75.79, "30"), "lucknow": (26.85, 80.95, "22"), "kanpur": (26.45, 80.33, "20"), "noida": (28.54, 77.39, "20"), "gurugram": (28.46, 77.03, "12"), "gurgaon": (28.46, 77.03, "12"), "patna": (25.59, 85.14, "80"), "ranchi": (23.34, 85.31, "83"), "jamtara": (23.96, 86.80, "81"), "deoghar": (24.48, 86.70, "81"), "bhopal": (23.26, 77.41, "46"), "indore": (22.72, 75.86, "45"), "chandigarh": (30.73, 76.78, "16"), "mewat": (28.10, 77.00, "12"), "nuh": (28.10, 77.00, "12"), "bharatpur": (27.22, 77.49, "32"), "alwar": (27.55, 76.63, "30"), "kochi": (9.93, 76.27, "68"), "thiruvananthapuram": (8.52, 76.94, "69"), "coimbatore": (11.02, 76.96, "64"), "madurai": (9.93, 78.12, "62"), "visakhapatnam": (17.69, 83.22, "53"), "bhubaneswar": (20.30, 85.82, "75"), "guwahati": (26.14, 91.74, "78"), "dehradun": (30.32, 78.03, "24"), "varanasi": (25.32, 82.97, "22"), "agra": (27.18, 78.01, "28"), "amritsar": (31.63, 74.87, "14"), "ludhiana": (30.90, 75.86, "14"), "vadodara": (22.31, 73.18, "39"), "rajkot": (22.30, 70.80, "36"), "nashik": (20.00, 73.79, "42"), "goa": (15.49, 73.83, "40"), "raipur": (21.25, 81.63, "49")}


@engine(66, "LOCINT", "Location Intelligence", 4, "Tests whether the places named in the case can be true together: city and PIN code, country of a number, times and distances.", "Name places, addresses or numbers with a country code.", "Which place does the other side claim to be at, and what speaks against it?")
def locint(c, o):
    if re.search(r"\b(?:where (?:is|does|lives?)|find (?:his|her|their|the) (?:home|address|location)|live location of|trace (?:him|her|the location))\b", c.question, re.I):
        o.refuse("The place of a person is not searched here. Give the numbers and IP addresses to the police. They can ask the provider.")
    city = {}
    for m, sid, qu in hits(c, r"\b(" + "|".join(CITY) + r")\b", limit=60):
        city.setdefault(m[1].lower(), (m, sid))
    for e in c.get("pin"):
        near_ = [n for n in city if re.search(rf"\b{n}\b", e.quote, re.I)]
        for n in near_[:1]:
            if CITY[n][2] != e.value[:2] and not (n in ("noida", "lucknow", "varanasi", "kanpur", "agra") and e.value[0] == "2"):
                o.see(e, f"PIN code {e.value} does not fit {n.title()}, where codes begin with {CITY[n][2]}. The address is wrong or made up.", 2, "matched", None, city=n, first=CITY[n][2])
    for e in c.get("phone"):
        if not e.value.startswith("+91") and re.search(r"\b(?:police|cbi|rbi|trai|customs|bank|courier|india)\b", c.text, re.I):
            o.see(e, f"The number {e.value} is not Indian, although the caller spoke for an Indian office. Indian offices do not call from abroad.", 2, "matched")
    ps = [(n, CITY[n][:2], s) for n, (m, s) in city.items()]
    ev = [(d, n, s, sid) for d, has, s, sid, qu in c.events if has for n in [next((n for n in city if re.search(rf"\b{n}\b", s, re.I) and re.search(r"\b(?:was|am|were|reached|arrived|in|at|from|pahuncha|tha|thi)\b", s, re.I)), None)] if n and sid == "S0"]
    for a, b in zip(ev, ev[1:]):
        if a[1] != b[1]:
            d, h = km(CITY[a[1]][:2], CITY[b[1]][:2]), (b[0] - a[0]).total_seconds() / 3600
            if h > 0 and d / h > 900:
                o.fact(f"{a[1].title()} at {a[0]:%H:%M} and {b[1].title()} at {b[0]:%H:%M}: {d:.0f} km in {h:.1f} hours is not possible. One of the two is wrong.", b[3], b[2], level=2, kind="computed", n=[round(d), round(h, 1), f"{a[0]:%H:%M}", f"{b[0]:%H:%M}"])
    if city and not o.facts and not o.refused:
        o.clear(f"Places named: {listing([n.title() for n in city])}. Nothing speaks against them.")


@engine(67, "MOBINT", "Mobility Intelligence", 4, "Reads a movement track of your own: distance, stops, and jumps that no vehicle can make.", "Add a GPX track or a table with time, latitude and longitude. Only your own, or with consent.", "Which trips are described, with which times?")
def mobint(c, o):
    tr = [(f"{n} in {f.name}", [p for p in pt if p[2]], f.id) for n, k, pt, f in shapes(c) if k == "line"]
    for t in c.tables:
        d, a, b = t.col(r"time|date"), t.col(r"^lat"), t.col(r"^lon|^lng")
        if None not in (d, a, b):
            tr.append((t.name, [(x, y, first_date(z)[0]) for x, y, z in zip(t.numbers(a), t.numbers(b), t.cells(d)) if x is not None and y is not None and first_date(z)[0]], t.source))
    for n, pt, sid in tr:
        if len(pt) < 3:
            continue
        pt.sort(key=lambda p: p[2])
        d = [km(a[:2], b[:2]) for a, b in zip(pt, pt[1:])]
        h = [(b[2] - a[2]).total_seconds() / 3600 for a, b in zip(pt, pt[1:])]
        o.fact(f"{n}: {sum(d):,.1f} km from {day(pt[0][2], True)} to {day(pt[-1][2], True)}.", sid, kind="computed", check=lambda d=d, pt=pt: near(sum(km2(a[:2], b[:2]) for a, b in zip(pt, pt[1:]) if a[:2] != b[:2]), sum(d), .02, .1), n=f"{sum(d):.1f}", at=[day(pt[0][2], True), day(pt[-1][2], True)], name=n)
        bad = [(i, x / y) for i, (x, y) in enumerate(zip(d, h)) if y > 0 and x > 1 and x / y > 1000]
        if bad:
            i, v = bad[0]
            o.fact(f"{n} jumps {d[i]:,.0f} km at {day(pt[i + 1][2], True)}, which would need {v:,.0f} km/h. The place was faked or the device lost its signal.", sid, level=2, kind="computed", n=[round(d[i]), round(v)], at=day(pt[i + 1][2], True), name=n)
        st, i = [], 0
        while i < len(pt) - 1:
            j = i
            while j + 1 < len(pt) and km(pt[i][:2], pt[j + 1][:2]) < .15:
                j += 1
            if (pt[j][2] - pt[i][2]) >= timedelta(minutes=10):
                st.append((pt[i], pt[j][2] - pt[i][2]))
            i = max(j, i + 1)
        if st:
            o.fact(f"{n} has {count(len(st), 'stop')} of ten minutes or more, the longest {max(x[1] for x in st).total_seconds() / 60:.0f} minutes.", sid, kind="computed", n=[len(st), round(max(x[1] for x in st).total_seconds() / 60)], name=n)


PLATE = {"MH": "Maharashtra", "DL": "Delhi", "KA": "Karnataka", "TN": "Tamil Nadu", "GJ": "Gujarat", "WB": "West Bengal", "UP": "Uttar Pradesh", "UK": "Uttarakhand", "UA": "Uttarakhand", "HR": "Haryana", "RJ": "Rajasthan", "TS": "Telangana", "TG": "Telangana", "AP": "Andhra Pradesh", "KL": "Kerala", "MP": "Madhya Pradesh", "PB": "Punjab", "CH": "Chandigarh", "BR": "Bihar", "JH": "Jharkhand", "OD": "Odisha", "OR": "Odisha", "AS": "Assam", "GA": "Goa", "CG": "Chhattisgarh", "HP": "Himachal Pradesh", "JK": "Jammu and Kashmir", "LA": "Ladakh", "PY": "Puducherry", "TR": "Tripura", "ML": "Meghalaya", "MN": "Manipur", "MZ": "Mizoram", "NL": "Nagaland", "SK": "Sikkim", "AR": "Arunachal Pradesh", "AN": "Andaman and Nicobar", "DD": "Daman and Diu", "DN": "Dadra and Nagar Haveli", "LD": "Lakshadweep"}
UPU = {"IN": "India", "CN": "China", "HK": "Hong Kong", "SG": "Singapore", "GB": "the United Kingdom", "US": "the United States", "DE": "Germany", "AE": "the United Arab Emirates", "MY": "Malaysia", "TH": "Thailand", "NL": "the Netherlands"}


@engine(68, "TRANSPORT", "Transport Intelligence", 4, "Reads vehicle numbers, parcel numbers, air waybills and e-way bills and checks their form.", "Add a vehicle, parcel or waybill number.", "Which vehicle or parcel is named, and does it really exist?")
def transport(c, o):
    for e in c.get("plate"):
        bh = re.match(r"\d{2}BH", e.value)
        o.see(e, f"{e.value} is {'a number of the all-India series (BH), first registered in 20' + e.value[:2] if bh else 'a vehicle number of ' + PLATE.get(e.value[:2], 'an unknown state') + ', office ' + re.match('[A-Z]{2}([0-9]{1,2})', e.value)[1]}. The owner is told only to police.", 0, "matched", None, y="20" + e.value[:2])
        o.link("Vehicle status (VAHAN)", "https://vahan.parivahan.gov.in/")
    for e in c.get("parcel"):
        o.see(e, f"Parcel number {e.value} " + (f"has a correct check digit and was given out by the post of {UPU.get(e.value[-2:], e.value[-2:])}." if e.valid else "has a wrong check digit. No such parcel exists. That is typical for false customs messages."), 0 if e.valid else 2, "computed", lambda e=e: checks.s10(e.value) == e.valid)
        o.link("Track a parcel (India Post)", "https://www.indiapost.gov.in/")
    for m, sid, qu in hits(c, r"\b(?:AWB|air ?way ?bill)\D{0,10}(\d{3})-?\s?(\d{8})\b", limit=5):
        ok = int(m[2][:7]) % 7 == int(m[2][7])
        o.fact(f"Air waybill {m[1]}-{m[2]} {'has a correct check digit' if ok else 'has a wrong check digit, so no airline gave it out'}.", sid, m.group(), level=0 if ok else 2, kind="computed", value=m[1] + m[2], check=lambda m=m, ok=ok: (int(m[2][:7]) - 7 * (int(m[2][:7]) // 7) == int(m[2][7])) == ok)
    for e in c.get("eway"):
        o.see(e, f"{e.value} has the length of an e-way bill. It can be looked up with its date on the official portal.", 0, "matched")
        o.link("E-way bill portal", "https://ewaybillgst.gov.in/")


@engine(69, "LOGINT", "Logistics Intelligence", 4, "Follows a shipment from step to step and finds steps out of order, long waits and missing handovers.", "Add the tracking history as a table with time, place and status.", "Where did the goods get lost or changed on the way?")
def logint(c, o):
    for t in c.tables:
        d, p, s = t.col(r"date|time"), t.col(r"location|place|city|hub|from"), t.col(r"status|event|activity|remark")
        idc = t.col(r"awb|shipment|consignment|tracking|order|parcel")
        if None in (d, s) or p is None and idc is None:
            continue
        g = {}
        for i, r in enumerate(t.rows):
            at, _ = first_date(t.cells(d)[i])
            if at:
                g.setdefault(t.cells(idc)[i] if idc is not None else t.name, []).append((at, t.cells(p)[i] if p is not None else "", t.cells(s)[i], i))
        for k, r in list(g.items())[:20]:
            if len(r) < 2:
                continue
            srt = sorted(r, key=lambda x: x[0])
            if [x[3] for x in r] not in ([x[3] for x in srt], [x[3] for x in srt][::-1]):
                o.fact(f"{k}: the steps are not in order of time. Lines were added or changed later.", t.source, r[0][2], level=1, kind="computed", value=k)
            dv = next((x for x in srt if re.search(r"delivered", x[2], re.I) and not re.search(r"undeliv|not deliv", x[2], re.I)), None)
            if dv and srt[-1][0] > dv[0]:
                o.fact(f"{k} was marked as delivered on {day(dv[0], True)}, but moved on afterwards ({srt[-1][2]}).", t.source, dv[2], level=2, kind="computed", value=k, at=day(dv[0], True), last=srt[-1][2])
            w = max(((b[0] - a[0], a, b) for a, b in zip(srt, srt[1:])), key=lambda x: x[0])
            if w[0] >= timedelta(hours=48):
                o.fact(f"{k} stood still for {w[0].total_seconds() / 86400:.1f} days after \"{w[1][2]}\"{' in ' + w[1][1] if w[1][1] else ''}. Ask who had it then.", t.source, w[1][2], level=1, kind="computed", value=k, n=f"{w[0].total_seconds() / 86400:.1f}", at=w[1][1])
    for m, sid, qu in hits(c, r"(?:parcel|courier|package|consignment)[^.\n]{0,80}\b(?:drugs|narcotic|mdma|passports?|illegal|seized|customs|held|stuck)\b[^.\n]{0,60}", limit=2):
        o.fact("A parcel said to be seized or illegal is the start of a well-known fraud. No courier connects a call to the police.", sid, m.group(), level=2, kind="matched")
