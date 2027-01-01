"""113 to 126: risk, reputation, assets and industry."""
import ipaddress
import statistics
import struct
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from ..core.extract import NAMES
from ..core.text import first_date, words
from .b_cyber import FREE, OFFICIAL, base, official, packets, pcaps, scam_patterns
from .common import *
from .e_earth import adsb, ais, icao_country


@engine(113, "RISK", "Risk Intelligence", 9, "Weighs all findings by how sure and how serious they are, and puts the dangers in order.", "Run it together with other engines.", "What is the worst thing that can still happen in this case?", last=True)
def risk(c, o):
    g = {"confirmed": .95, "probable": .8, "possible": .4, "doubtful": 0}
    area = {"money can still leave": ("FININT", "PAYMENT", "CRYPTOINT", "SCAMINT", "REGINT", "TACTINT"), "a device or account is under foreign control": ("MALINT", "TECHINT", "HOST", "CREDINT", "DFIR", "CLOUDINT", "PHONEINT"), "personal data is loose": ("BREACH", "CREDINT", "COUNTERINT", "HEALTHINT"), "evidence can be lost": ("TACTINT", "SOCMINT", "EVIDENCE", "PDF"), "people are in danger": ("CTINT", "NUCINT"), "others are being cheated too": ("INFRAINT", "SCAMNET", "BRAND", "MEME", "DOMAININT", "OPINT")}
    rows = []
    for a, es in area.items():
        fs = [f for f in c.results if f.engine in es and f.level]
        if fs:
            p = 1 - math.prod(1 - g[f.grade] * (.35 if f.level == 2 else .12) for f in fs)
            rows.append((p * (3 if a == "people are in danger" else 1), p, a, fs))
    rows.sort(key=lambda r: -r[0])
    for i, (_, p, a, fs) in enumerate(rows[:5]):
        w = "high" if p > .6 else "medium" if p > .25 else "low"
        o.fact(f"Danger {i + 1}: {a}. Weight {w}, resting on {count(len(fs), 'finding')} ({listing([f.id for f in sorted(fs, key=lambda f: -f.level)], 5)}).", "made", level=2 if w == "high" else 1 if w == "medium" else 0, kind="inferred", p=round(p, 2), n=[i + 1, len(fs)], ids=[f.id for f in fs])


@engine(114, "REPUTATION", "Reputation Intelligence", 9, "Reads reviews and ratings and finds floods, copies and praise without content.", "Add reviews as CSV with date, stars and text.", "What do others say about this firm or person, and can that be trusted?")
def reputation(c, o):
    for t in c.tables:
        r, x, d, a = t.col(r"rating|stars|score"), t.col(r"review|text|comment"), t.col(r"date|time"), t.col(r"name|user|author")
        if r is None or x is None:
            continue
        v = [n for n in t.numbers(r) if n is not None]
        if len(v) < 5:
            continue
        five = sum(n >= 5 for n in v)
        o.fact(f"{t.name}: {len(v)} reviews, mean {statistics.mean(v):.1f}. {five * 100 / len(v):.0f}% give five stars.", t.source, kind="computed", check=lambda v=v: near(sum(v) / len(v), statistics.mean(v)), n=[len(v), f"{statistics.mean(v):.1f}", round(five * 100 / len(v)), 5])
        w = Counter(" ".join(words(y)) for y in t.cells(x) if len(y) > 15)
        same = [(k, n) for k, n in w.items() if n > 1 and k]
        if same:
            k, n = max(same, key=lambda z: z[1])
            q_ = next(y for y in t.cells(x) if " ".join(words(y)) == k)
            o.fact(f"{t.name}: the same review text stands {n} times. Real customers do not write the same words.", t.source, q_, level=2, kind="computed", n=n)
        if d is not None:
            dd = Counter(first_date(y)[0].date() for y in t.cells(d) if first_date(y)[0])
            if len(dd) >= 3:
                k, n = dd.most_common(1)[0]
                if n >= 5 and n >= 5 * statistics.median(dd.values()):
                    o.fact(f"{t.name}: {n} reviews came on {day(datetime(k.year, k.month, k.day))} alone, while {statistics.median(dd.values()):.0f} a day is usual. Such a flood is mostly bought.", t.source, level=2, kind="computed", n=[n, round(statistics.median(dd.values()))], at=day(datetime(k.year, k.month, k.day)))
    for m, sid, qu in hits(c, r"\b(?:google|trustpilot|play store|justdial)[^.\n]{0,40}\b(?:reviews?|rating)\b[^.\n]{0,40}|\b(?:like|rate|review) (?:hotels?|videos?|products?|pages?)[^.\n]{0,50}(?:earn|paid|rs|₹)", limit=2):
        o.fact("Good ratings are used as proof, or people are paid to rate. Both are for sale.", sid, m.group(), level=1, kind="matched")


@engine(115, "BRAND", "Brand Intelligence", 9, "Finds firms whose name is misused in the case and says where the misuse can be reported.", "Add the message, link or app that uses a known name.", "Whose name is used here, and is that firm really involved?")
def brand(c, o):
    t = c.all_text.lower()
    for b, dom in OFFICIAL.items():
        if len(b) < 3 or not re.search(rf"\b{re.escape(b)}\b", t):
            continue
        bad = [(h, e) for h, e in c.hosts.items() if b in re.sub(r"[^a-z]", "", h.split(".")[0] if e.kind != "email" else e.value.split("@")[0]) and not official(h)]
        bad += [(e.value, e) for e in c.get("email", "handle", "upi", "package") if b in re.sub(r"[^a-z]", "", e.value.split("@")[0]) and base(e.value.split("@")[-1]) not in dom.split() and e.value not in dom]
        seen = set()
        for h, e in bad:
            if e.value in seen:
                continue
            seen.add(e.value)
            o.see(e, f"The name \"{b}\" is used by {e.shown}, which does not belong to it. The real address is {dom.split()[0]}. Tell the firm. It can have the page or account closed faster than anyone else.", 2, "matched", None, real=dom, b=b)
    if not o.facts and any(re.search(rf"\b{re.escape(b)}\b", t) for b in OFFICIAL):
        b = next(b for b in OFFICIAL if re.search(rf"\b{re.escape(b)}\b", t))
        o.clear(f"\"{b}\" is named, but no address or account in the material imitates it.")


@engine(116, "FRAUDINT", "Fraud Intelligence", 9, "Decides which kind of loss it is: paid by the person after being tricked, or taken without the person. Banks treat the two in different ways.", "Say how the money left: did the person pay, share a code, or do nothing?", "Did the person make the payment, and what were they told it was for?")
def fraudint(c, o):
    pay = hits(c, r"\b(?:i|we|maine|he|she|wife|father|mother|papa|mummy)\b[^.\n]{0,40}\b(?:sent|paid|transferred|deposited|scanned|bheja|bheje|bhej diy[ae]|kiya transfer|jama kiy[ae])\b", limit=3)
    took = hits(c, r"\b(?:debited|deducted|kat gay[ae]|withdrawn|gone from|money (?:was )?(?:gone|missing))\b[^.\n]{0,60}", limit=3)
    no = hits(c, r"\b(?:without my (?:knowledge|permission)|i did (?:not|nothing)|didn'?t (?:share|do|authori[sz]e)|never shared|bina (?:bataye|otp)|maine nahi kiya)\b", limit=2)
    code = hits(c, r"\b(?:shared|gave|told|entered|bata diya|bataya)\b[^.\n]{0,30}\b(?:otp|pin|password|code)\b|\botp\b[^.\n]{0,30}\b(?:bata|diya|shared|gave|told)", limit=2)
    if no and (took or pay):
        m, sid, qu = no[0]
        o.fact("The person says the payment was made without them. Then the bank has to look at its own systems, and its rules on zero or limited liability apply.", sid, m.group(), level=2, kind="inferred")
    elif code:
        m, sid, qu = code[0]
        o.fact("A code was given away and the money left with it. Tell the bank exactly when and how the code was asked for. Being tricked is not the same as being careless.", sid, m.group(), level=2, kind="inferred")
    elif pay:
        m, sid, qu = pay[0]
        o.fact("The person paid by their own hand after being tricked. The quickest way is a hold at the receiving bank through 1930, not a dispute with the person's own bank.", sid, m.group(), level=2, kind="inferred", n=1930)
    p = scam_patterns(c)
    am = [e for e in c.get("amount") if e.more.get("currency") == "INR"]
    if p and am and (pay or took):
        s = max(float(e.value) for e in am)
        o.fact(f"Kind: {p[0][0]['name']}. Largest amount named: {money(s)}." + (f" Solving plan: {p[0][0]['solve']}." if p[0][0]["solve"] else ""), am[0].source, next(e for e in am if float(e.value) == s).shown, level=1, kind="inferred", sums=money(s), plan=p[0][0]["solve"], key=p[0][0]["key"])


@engine(117, "SCAMNET", "Scam Network Intelligence", 9, "Looks whether numbers, accounts or sites of this case stood in earlier cases of this tool.", "Run the engines on more cases. Each run is kept on this computer.", "Is there a hint that other people were cheated by the same group?")
def scamnet(c, o):
    past = c.__dict__.get("past") or []                  # [(reference, when, {value: kind})]
    mine = {e.value: e for e in c.get("phone", "upi", "account", "email", "domain", "crypto", "handle", "ifsc", "package", "ip", "utr")}
    mine.update({e.more["host"].removeprefix("www."): e for e in c.get("url")})
    mine = {k: e for k, e in mine.items() if not official(k) and k not in FREE}
    where = defaultdict(list)
    for ref, at, vals in past:
        if ref and ref == c.ref:
            continue
        for v in vals:
            if v in mine:
                where[v].append(ref or at)
    for v, rs in sorted(where.items(), key=lambda x: -len(x[1]))[:10]:
        e = mine[v]
        o.see(e, f"The {NAMES[e.kind]} {e.shown} stood in {count(len(rs), 'earlier case')}: {listing(rs, 4)}. The cases belong together until shown otherwise.", 1 if e.kind == "ifsc" else 2, "matched", None, n=len(rs), refs=rs)
    c.exports_cache["mine"] = {k: e.kind for k, e in mine.items()}
    if past and not where:
        o.clear(f"Compared with {count(len(past), 'earlier case')}. Nothing matches.")


@engine(118, "ASSET", "Asset Intelligence", 9, "Lists what is at stake: accounts and wallets that got money, the person's own accounts and devices, and what to secure first.", "Add payments, accounts and devices.", "Which accounts, devices or things of value are involved?")
def asset(c, o):
    got = defaultdict(float)
    for p in c.payments:
        if p.out:
            m = re.search(r"([\w.-]+@[a-z][a-z0-9]+)", p.text, re.I)
            if m:
                got[m[1].lower()] += p.out
    mine = {e.value for e in c.entities if e.role == "own"}
    named = {e.value for e in c.entities if e.source not in {t.source for t in c.tables}}
    got = {v: s for v, s in got.items() if (s >= 10000 or v in named) and v not in mine}
    for v, s in sorted(got.items(), key=lambda x: -x[1])[:4]:
        p = next(p for p in c.payments if v in p.text.lower())
        o.fact(f"{v} received {money(s)}. It is the first place to ask for a hold.", p.source, v, level=2 if s >= 10000 else 1, kind="computed", value=v, sums=money(s), check=lambda v=v, s=s: near(math.fsum(p.out for p in c.payments if p.out and v in p.text.lower()), s, abs_=.01))
    own = [e for e in c.get("phone", "email", "upi", "account", own=True) if e.role == "own"]
    if own:
        kinds = Counter(NAMES[e.kind] for e in own)
        o.fact(f"The person's own: {listing([count(n, k) for k, n in kinds.items()])}. Change passwords and PINs there, and look for new devices signed in.", own[0].source, own[0].shown, level=1, kind="matched", n=list(kinds.values()))
    if not got:
        for e in c.get("upi", "account", "crypto")[:4]:
            o.see(e, f"The {NAMES[e.kind]} {e.shown} may hold money of the person. Name it in the hold request.", 1)


FAC = {"fire extinguishers": (r"fire ?extinguish\w*|agnishamak", 365), "cameras": (r"cctv|cameras?", 90), "alarm": (r"alarm|siren", 180), "emergency exits": (r"(?:emergency|fire) exit", 90), "guards": (r"guards?|watchman|chowkidar", 0), "visitor book": (r"visitor(?:s'?)? (?:book|log|register)|entry register", 0), "locks and keys": (r"\b(?:lock|key|access card)s?\b", 0)}


@engine(119, "FACILITY", "Facility Intelligence", 9, "A safety round for a place you run: what is checked, what is overdue, what is missing.", "Add your own checklist as CSV with item and date of the last check, or describe your site.", "Which place is described, and what protects it?")
def facility(c, o):
    if re.search(r"\b(?:break in|bypass|avoid the (?:guard|camera)|weak point of)\b", c.question, re.I):
        o.refuse("Weak points of a place are not worked out here. This engine only helps the people who run it.")
        return
    for t in c.tables:
        i, d = t.col(r"item|equipment|asset|check"), t.col(r"last|date|checked|serviced")
        if i is None or d is None or not any(re.search(p, x, re.I) for x in t.cells(i) for p, _ in FAC.values()):
            continue
        for a, b in zip(t.cells(i), t.cells(d)):
            k = next(((n, dd) for n, (p, dd) in FAC.items() if re.search(p, a, re.I)), None)
            at = first_date(b)[0]
            if k and k[1] and at and (c.now - at).days > k[1]:
                o.fact(f"{a} was last checked on {day(at)}, {(c.now - at).days} days ago. {k[1]} days is the usual limit.", t.source, a, level=1 if k[0] != "fire extinguishers" else 2, kind="computed", check=lambda at=at: at + timedelta(days=(c.now - at).days) <= c.now, n=[(c.now - at).days, k[1]], at=day(at))
            elif k and not b:
                o.fact(f"{a} has no date of a check.", t.source, a, level=1, kind="matched")
        miss = [n for n, (p, _) in FAC.items() if not any(re.search(p, x, re.I) for x in t.cells(i))]
        if miss:
            o.fact(f"The list says nothing about: {listing(miss)}.", t.source, level=1, kind="inferred")
    if not c.tables and re.search(r"\b(?:our|my|hamar[aei]|mer[aei]) (?:office|shop|warehouse|school|dukaan|factory|godown|society)\b", c.text, re.I):
        no = [n for n, (p, _) in FAC.items() if not re.search(p, c.text, re.I)]
        m = re.search(r"\b(?:our|my|hamar[aei]|mer[aei]) (?:office|shop|warehouse|school|dukaan|factory|godown|society)\b", c.text, re.I)
        o.fact(f"For this place nothing is said about: {listing(no)}. Go through them once.", "S0", m.group(), level=1, kind="inferred")


@engine(120, "ENERGYINT", "Energy Intelligence", 9, "Checks meter and grid values, works out bills, and spots the electricity bill fraud.", "Add meter readings, grid frequency values or the message about the bill.", "Is a power cut, meter or bill used to put pressure on someone?")
def energyint(c, o):
    for m, sid, qu in hits(c, r"[^.\n]{0,60}\b(?:electricity|power|bijli|light)\b[^.\n]{0,60}\b(?:disconnect|cut|band|kat)\w*\b[^.\n]{0,60}(?:tonight|today|call|contact|aaj|raat|9[.: ]?30|update|turant)[^.\n]{0,40}", limit=2):
        o.fact("A power cut tonight unless you call: this is a known fraud. Power companies do not write from private numbers. Look at your bill or call the number printed on it.", sid, m.group().strip(), level=2, kind="matched")
    for t in c.tables:
        f, k = t.col(r"freq|hz"), t.col(r"kwh|units?|consumption|reading")
        if f is not None:
            v = [x for x in t.numbers(f) if x is not None and 45 < x < 65]
            if len(v) >= 5:
                bad = sum(not 49.9 <= x <= 50.05 for x in v)
                o.fact(f"{t.name}: the grid ran between {min(v):.2f} and {max(v):.2f} Hz. {bad} of {len(v)} values lie outside the band of 49.90 to 50.05 Hz that India aims for.", t.source, level=1 if bad else 0, kind="computed", n=[f"{min(v):.2f}", f"{max(v):.2f}", bad, len(v), "49.90", "50.05"])
        if k is not None:
            v = [x for x in t.numbers(k) if x is not None]
            if len(v) >= 7 and v == sorted(v) and re.search(r"reading|meter", t.header[k], re.I):
                v = [b - a for a, b in zip(v, v[1:])]
            if len(v) >= 6:
                md = statistics.median(v)
                hi = [(i, x) for i, x in enumerate(v) if md and x > 2.5 * md]
                if hi:
                    o.fact(f"{t.name}: use of {hi[0][1]:,.0f} units in line {hi[0][0] + 1} against {md:,.0f} usually. A new machine, a wrong reading or a tapped line can be the reason.", t.source, level=1, kind="computed", n=[round(hi[0][1]), hi[0][0] + 1, round(md)])
    for m, sid, qu in hits(c, r"\b(\d+(?:\.\d+)?)\s*(?:kW)\b[^.\n]{0,30}?\b(\d+(?:\.\d+)?)\s*(?:hours|hrs|h)\b", limit=2):
        o.fact(f"{m[1]} kW over {m[2]} hours uses {float(m[1]) * float(m[2]):g} units (kWh).", sid, m.group(), kind="computed", n=f"{float(m[1]) * float(m[2]):g}")


OT = {102: "Siemens controllers (S7)", 502: "Modbus controllers", 2404: "power grid control (IEC 104)", 4840: "OPC UA servers", 9600: "Omron controllers", 20000: "DNP3 stations", 44818: "Rockwell controllers (EtherNet/IP)", 47808: "building control (BACnet)", 1911: "building control (Niagara Fox)", 789: "Crimson controllers", 5007: "Mitsubishi controllers"}


@engine(121, "ICS", "Industrial Control Intelligence", 9, "Finds industrial controllers that can be reached over the network, from your own scan results or recordings.", "Add your own Nmap output or a network recording of your plant.", "Which machine or plant is affected, and can it be reached from outside?")
def ics(c, o):
    ip = None
    for sid, (_, t) in c.sources.items():
        for ln in t.splitlines()[:20000]:
            m = re.search(r"Nmap scan report for (?:\S+ \()?((?:\d{1,3}\.){3}\d{1,3})", ln)
            ip = m[1] if m else ip
            m = re.match(r"\s*(\d+)/(?:tcp|udp)\s+open", ln)
            if m and int(m[1]) in OT and ip:
                pub = ipaddress.ip_address(ip).is_global
                o.fact(f"{ip} has port {m[1]} open: {OT[int(m[1])]}. {'It can be reached from the whole internet. Take it off the net today' if pub else 'Put it into its own network, away from office computers'}. These systems ask for no password.", sid, ln.strip(), level=2 if pub else 1, kind="matched", value=ip, port=m[1])
    for f in pcaps(c):
        s = {(p[3], p[4]) for p in packets(f) if p[4] in OT and p[5] == "TCP"} | {(p[3], p[4]) for p in packets(f) if p[4] == 47808}
        for a, p in sorted(s)[:6]:
            who = sorted({x[1] for x in packets(f) if x[3] == a and x[4] == p})
            o.fact(f"{a} is one of the {OT[p]} and was asked by {count(len(who), 'computer')}: {listing(who, 4)}. Everyone on this list should be known to you.", f.id, level=2 if any(ipaddress.ip_address(w).is_global for w in who) else 1, value=a, who=who, port=p, n=len(who))


FC = {1: "read coils", 2: "read inputs", 3: "read registers", 4: "read input registers", 5: "switch a coil", 6: "write a register", 15: "switch several coils", 16: "write several registers", 43: "read the device name", 90: "talk to the programming interface"}


@engine(122, "SCADA", "SCADA Intelligence", 9, "Reads Modbus commands in a network recording (reading or writing) and looks for floods of alarms in alarm lists.", "Add a network recording with Modbus, or an alarm list as CSV.", "Which control commands or alarms are described?")
def scada(c, o):
    for f in pcaps(c):
        n, wr = Counter(), defaultdict(list)
        for t, a, sp, b, dp, pr, ln, x in packets(f):
            if dp == 502 and len(x) >= 8 and x[2:4] == b"\0\0" and struct.unpack(">H", x[4:6])[0] == len(x) - 6:
                fc = x[7]
                n[fc] += 1
                if fc in (5, 6, 15, 16) and len(x) >= 12:
                    wr[(a, b, fc)].append((t, *struct.unpack(">HH", x[8:12])))
        if n:
            o.fact(f"{f.name} holds {sum(n.values())} Modbus commands: {listing([f'{FC.get(k, k)} ({v})' for k, v in n.most_common()], 5)}.", f.id, kind="computed", check=lambda: sum(n.values()) >= sum(map(len, wr.values())), n=[sum(n.values()), *n.values()])
        for (a, b, fc), v in list(wr.items())[:5]:
            o.fact(f"{a} changed values on {b}: {FC[fc]}, {count(len(v), 'time')}, first at place {v[0][1]} to the value {v[0][2]}. Modbus asks nobody who they are, so make sure that this computer may do so.", f.id, level=2, kind="computed", value=a, n=[len(v), v[0][1], v[0][2]], to=b)
    for t in c.tables:
        d, a = t.col(r"time|date"), t.col(r"alarm|event|tag|message")
        if d is None or a is None or not re.search(r"alarm|scada|plc|tag", " ".join(t.header) + t.name, re.I):
            continue
        v = sorted(x for x, h in (first_date(y) for y in t.cells(d)) if x and h)
        if len(v) >= 12:
            best, j = (0, None), 0
            for i in range(len(v)):
                while v[i] - v[j] > timedelta(minutes=10):
                    j += 1
                best = max(best, (i - j + 1, v[j]))
            if best[0] > 10:
                o.fact(f"{t.name}: {best[0]} alarms within ten minutes from {day(best[1], True)}. More than ten in ten minutes is too much for one person, so the real cause is easily missed.", t.source, level=2, kind="computed", n=best[0], at=day(best[1], True))
            m = Counter(t.cells(a)).most_common(1)[0]
            if m[1] > .3 * len(v):
                o.fact(f"{t.name}: \"{cut(m[0], 60)}\" alone makes {m[1]} of {len(t.rows)} alarms. Repair or retune this one first.", t.source, m[0], level=1, kind="computed", n=[m[1], len(t.rows)])


@engine(123, "IOT", "Internet of Things Intelligence", 9, "Finds cameras, routers and smart devices with open doors or factory passwords in your own network data.", "Add your own router's device list, Nmap output or a recording.", "Which smart device or camera is involved, and who can reach it?")
def iot(c, o):
    P = {23: "remote control without encryption (Telnet)", 2323: "remote control without encryption (Telnet)", 554: "camera picture (RTSP)", 1883: "messages of devices without encryption (MQTT)", 5683: "device control (CoAP)", 1900: "device search (UPnP)", 7547: "remote service of the provider (TR-069)", 37777: "video recorder (Dahua)", 34567: "video recorder (XMEye)", 8000: "video recorder (Hikvision)"}
    ip = "a device"
    for sid, (_, t) in c.sources.items():
        for ln in t.splitlines()[:20000]:
            m = re.search(r"Nmap scan report for (?:\S+ \()?((?:\d{1,3}\.){3}\d{1,3})", ln)
            ip = m[1] if m else ip
            m = re.match(r"\s*(\d+)/(?:tcp|udp)\s+open", ln)
            if m and int(m[1]) in P:
                o.fact(f"{ip} has port {m[1]} open: {P[int(m[1])]}. Switch it off or keep it inside the own network.", sid, ln.strip(), level=2 if int(m[1]) in (23, 2323) else 1, kind="matched", value=ip, port=m[1])
    for f in pcaps(c):
        q_ = [p for p in packets(f) if p[4] == 1883 and p[7][:1] == b"\x10"]
        if q_:
            o.fact(f"{q_[0][1]} speaks MQTT without encryption with {q_[0][3]}. Anyone on the way can read and change it.", f.id, level=1, value=q_[0][3], frm=q_[0][1])
    for m, sid, qu in hits(c, r"\b(?:camera|cctv|router|wifi|baby ?monitor|dvr|smart (?:tv|bulb|lock))\b[^.\n]{0,80}\b(?:default|admin|same|factory|hacked|leaked|12345|password not)\b[^.\n]{0,40}", limit=3):
        o.fact("The device still seems to have its factory password or was opened by others. Reset it, set a new password, update it, and switch off access from outside.", sid, m.group(), level=2, kind="matched")


WMI = {"MA1": "Mahindra, India", "MA3": "Maruti Suzuki, India", "MA6": "GM India", "MA7": "Honda Cars India", "MAJ": "Ford India", "MAK": "Honda Cars India", "MAL": "Hyundai India", "MAT": "Tata Motors, India", "MB1": "Ashok Leyland, India", "MBH": "Suzuki, India", "MBJ": "Toyota Kirloskar, India", "MBL": "Hero MotoCorp, India", "MBR": "Mercedes-Benz India", "MD2": "Bajaj Auto, India", "MD6": "TVS, India", "ME1": "Yamaha India", "ME4": "Honda Motorcycle, India", "MEE": "Renault India", "MZB": "Kia India", "WBA": "BMW, Germany", "WVW": "Volkswagen, Germany", "WAU": "Audi, Germany", "WDB": "Mercedes-Benz, Germany", "1HG": "Honda, United States", "JHM": "Honda, Japan", "JTD": "Toyota, Japan", "KMH": "Hyundai, South Korea", "5YJ": "Tesla, United States"}
VY = "ABCDEFGHJKLMNPRSTVWXY123456789"


@engine(124, "AUTOMOTIVE", "Automotive Intelligence", 9, "Reads chassis numbers and fault codes of a vehicle and finds a turned-back kilometre counter.", "Add the chassis number (VIN), fault codes, or service entries with kilometres.", "Which vehicle is offered or involved, and does its story fit?")
def automotive(c, o):
    from ..core import checks
    for e in c.get("vin"):
        v = e.value
        y = VY.find(v[9])
        yr = [x for x in (1980 + y, 2010 + y) if x <= c.now.year + 1] if y >= 0 else []
        ok = checks.vin(v)
        o.see(e, f"Chassis number {v}: {WMI.get(v[:3], 'maker code ' + v[:3])}{', model year ' + str(yr[-1]) + ' by the tenth letter' if yr else ''}. {'The check digit is right.' if ok else 'The check digit does not fit. That counts only for cars built for North America or China.' if v[0] not in '12345L' else 'The check digit is wrong, so the number is mistyped or changed.'}", 2 if not ok and v[0] in "12345L" else 0, "computed", None, y=yr, value2=v[:3])
        o.need("Compare the chassis number on the car itself, on the registration paper and in the insurance. All three have to be the same.")
    for m, sid, qu in hits(c, r"\b([PBCU][0-3][0-9A-F]{3})\b(?=[^\n]{0,60}(?:code|fault|dtc|error|obd)|)", 0, 10):
        if re.search(r"dtc|obd|fault|error code|trouble", c.sources[sid][1], re.I):
            k = {"P": "engine and gear", "B": "body", "C": "brakes and steering", "U": "the car's own network"}[m[1][0]]
            ex = {"P0300": "misfire", "P0420": "exhaust cleaning too weak", "P0171": "mixture too lean", "U0100": "no contact with the engine computer", "P0301": "misfire in cylinder 1", "P0500": "speed sensor"}.get(m[1], "")
            o.fact(f"Fault code {m[1]} is about {k}{': ' + ex if ex else ''}.", sid, m[1], level=1 if m[1][0] in "CU" else 0, kind="matched", value=m[1])
    r = []
    for t in c.tables:
        d, k = t.col(r"date"), t.col(r"odo|km|kilomet|mileage")
        if d is not None and k is not None:
            r += [(first_date(a)[0], b, t.source, t.cells(k)[i]) for i, (a, b) in enumerate(zip(t.cells(d), t.numbers(k))) if first_date(a)[0] and b]
    r.sort(key=lambda x: x[0])
    for a, b in zip(r, r[1:]):
        if b[1] < a[1]:
            o.fact(f"The counter fell from {a[1]:,.0f} km on {day(a[0])} to {b[1]:,.0f} km on {day(b[0])}. It was turned back or changed.", b[2], b[3], level=2, kind="computed", check=lambda a=a, b=b: a[0] <= b[0] and b[1] - a[1] < 0, n=[round(a[1]), round(b[1])], at=[day(a[0]), day(b[0])])
            break


@engine(125, "MARCYBER", "Maritime Cyber Intelligence", 9, "Tests ship positions for signs of false satellite signals: jumps, impossible speed, circles, wrong check sums.", "Add NMEA lines of the ship's own receiver ($GPRMC) or AIS lines.", "Is a false position of a ship suspected?")
def marcyber(c, o):
    tr, bad = [], 0
    for m, sid, qu in hits(c, r"\$G[PNLA]RMC,(\d{6})(?:\.\d+)?,([AV]),(\d{2})(\d{2}\.\d+),([NS]),(\d{3})(\d{2}\.\d+),([EW]),([\d.]*),([\d.]*),(\d{6})[^*\n]*\*([0-9A-F]{2})", 0, 5000):
        from ..core import checks
        if not checks.nmea(m.group()):
            bad += 1
            continue
        if m[2] == "A":
            la, lo = (int(m[3]) + float(m[4]) / 60) * (-1 if m[5] == "S" else 1), (int(m[6]) + float(m[7]) / 60) * (-1 if m[8] == "W" else 1)
            tr.append((datetime.strptime(m[11] + m[1], "%d%m%y%H%M%S"), (la, lo), float(m[9] or 0), sid, m.group()))
    if bad:
        o.fact(f"{count(bad, 'position line has', 'position lines have')} a wrong check sum.", "made", level=1, kind="computed", n=bad)
    n = 0
    for a, b in zip(tr, tr[1:]):
        h, d = (b[0] - a[0]).total_seconds() / 3600, km(a[1], b[1])
        if h > 0 and d > .5 and d / h / 1.852 > max(60, 4 * max(a[2], b[2], 5)):
            n += 1
            if n <= 3:
                o.fact(f"At {b[0]:%H:%M:%S} the ship jumps {d:,.1f} km in {h * 3600:.0f} seconds, though its own speed says {b[2]:g} knots. The satellite signal was false or disturbed. Steer by radar and sight.", b[3], b[4], level=2, kind="computed", check=lambda a=a, b=b, d=d: near(km2(a[1], b[1]), d, .01, .05), n=[f"{b[0]:%H:%M:%S}", f"{d:.1f}", round(h * 3600), b[2]])
        elif h < 0:
            o.fact("The clock of the receiver runs backwards. That happens with false satellite signals.", b[3], b[4], level=2, kind="computed")
    last = {}
    for r in [x for x in ais(c) if x["ok"] and "lat" in x]:
        p = last.get(r["mmsi"])
        if p and km(p, (r["lat"], r["lon"])) > 100:
            o.fact(f"Ship {r['mmsi']} is reported at two places {km(p, (r['lat'], r['lon'])):,.0f} km apart in this material. Two ships use one number, or a position is false.", r["source"], r["quote"], level=2, kind="computed", value=r["mmsi"], n=round(km(p, (r["lat"], r["lon"]))))
        last[r["mmsi"]] = (r["lat"], r["lon"])
    if tr and not o.facts:
        o.clear(f"{len(tr)} positions looked at. None of them jumps.")


@engine(126, "AVCYBER", "Aviation Cyber Intelligence", 9, "Tests aircraft messages (ADS-B) for signs of forgery. These messages carry no proof of origin.", "Add raw ADS-B messages.", "Is a false aircraft position suspected?")
def avcyber(c, o):
    ms = [m for m in adsb(c) if m["ok"]]
    by = defaultdict(list)
    for m in ms:
        by[m["icao"]].append(m)
    for i, v in by.items():
        n = int(i, 16)
        if n in (0, 0xFFFFFF) or len(set(i)) == 1 or not icao_country(n) and n < 0x004000:
            o.fact(f"The aircraft code {i} is never given out. The message is forged or from a wrongly set device.", v[0]["source"], v[0]["quote"], level=2, kind="matched", value=i)
        cs = sorted({m["call"] for m in v if m.get("call")})
        if len(cs) > 1:
            o.fact(f"Aircraft {i} uses {len(cs)} call signs: {listing(cs)}. That is normal between two flights, not during one.", v[0]["source"], v[0]["quote"], level=1, kind="computed", value=i, n=len(cs), cs=cs)
        p = [(m["lat"], m["lon"], m) for m in v if "lat" in m]
        for a, b in zip(p, p[1:]):
            if km(a[:2], b[:2]) > 60:
                o.fact(f"Aircraft {i} jumps {km(a[:2], b[:2]):,.0f} km from one message to the next. One of the two is forged.", b[2]["source"], b[2]["quote"], level=2, kind="computed", value=i, n=round(km(a[:2], b[:2])))
                break
        al = [m["alt"] for m in v if m.get("alt") is not None]
        if al and (max(al) > 60000 or min(al) < -1500):
            o.fact(f"Aircraft {i} reports a height of {max(al) if max(al) > 60000 else min(al):,} feet, which no airliner reaches.", v[0]["source"], v[0]["quote"], level=2, kind="computed", value=i, n=max(al) if max(al) > 60000 else min(al))
    if ms and not o.facts:
        o.clear(f"{count(len(ms), 'message')} of {count(len(by), 'aircraft', 'aircraft')} looked at. No sign of forgery. Because the messages carry no signature, that is no proof.")
