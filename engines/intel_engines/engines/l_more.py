"""141 to 147: seven employees from the wider catalogue that were missing: routes between networks, searches, search operators,
advertisements, marketplaces, job adverts and complaints. They read the material and prepare steps. None of them opens a site."""
import ipaddress
import urllib.parse
from collections import defaultdict

from ..core.net import live, q
from ..core.text import first_date as _first
from .b_cyber import base, official
from .common import *

PRIVATE_AS = lambda n: 64512 <= n <= 65534 or 4200000000 <= n <= 4294967294 or n in (0, 23456, 65535)
def first_date(t, year=None):
    d = _first(t, year)
    return d[0] if isinstance(d, tuple) else d


ROUTE = re.compile(r"(?m)^[\s*>sdhirSRbe]{0,6}(\d{1,3}(?:\.\d{1,3}){3}/\d{1,2})\s+(?:\d{1,3}(?:\.\d{1,3}){3}\s+)?((?:\d{1,10}\s+){1,40})[ie?]\s*$")
DUMP = re.compile(r"(?m)^TABLE_DUMP2?\|[^|\n]*\|[^|\n]*\|[^|\n]*\|[^|\n]*\|([0-9a-fA-F:./]+)\|([\d {}.,]+)\|")
PATHWORD = re.compile(r"(?im)\b(\d{1,3}(?:\.\d{1,3}){3}/\d{1,2})\b[^\n]{0,60}?\b(?:as[ _-]?path|path)\b[:= ]+((?:(?:AS)?\d{1,10}[ ,>]+){0,40}(?:AS)?\d{1,10})")


def routes(c):
    """(block, path of network numbers, source, the line) from pasted route tables."""
    out = []
    for sid, (_, t) in c.sources.items():
        for m in DUMP.finditer(t[:600_000]):
            out.append((m[1], [int(x) for x in re.findall(r"\d+", m[2])], sid, m.group().strip()))
        for m in PATHWORD.finditer(t[:600_000]):
            out.append((m[1], [int(x) for x in re.findall(r"\d+", m[2])], sid, m.group().strip()))
        for m in ROUTE.finditer(t[:600_000]):
            p = m[2].split()
            while len(p) > 1 and p[0] in ("0", "100", "32768"):         # the usual metric, preference and weight stand before the path
                p.pop(0)
            out.append((m[1], [int(x) for x in p], sid, m.group().strip()))
    seen, uniq = set(), []
    for r in out:
        if (r[0], tuple(r[1])) not in seen and r[1]:
            seen.add((r[0], tuple(r[1])))
            uniq.append(r)
    return uniq[:400]


@engine(141, "BGPINT", "BGP and Routing Intelligence", 1, "Reads route tables: which network announces a block of addresses, by which way, and whether two networks claim the same block.", "Add the output of a route table (show ip bgp, or a bgpdump line), or an IP address with live lookups on.", "Which network carries the addresses of this case, and did the way to them change?", live=True)
def bgpint(c, o):
    rs = routes(c)
    by = defaultdict(list)
    for block, path, sid, line in rs:
        by[block].append((path, sid, line))
    for block, rows in by.items():
        origins = sorted({p[-1] for p, _, _ in rows})
        path, sid, line = rows[0]
        if len(origins) > 1:
            o.fact(f"{block} is announced by two networks, AS{origins[0]} and AS{origins[1]}. That can be planned, or one of them took the block over. Ask the owner of the block which is right.", sid, line, level=2, kind="computed", check=lambda rows=rows: len({p[-1] for p, _, _ in rows}) > 1, value=block, origins=[f"AS{x}" for x in origins])
        else:
            o.fact(f"{block} is announced by AS{origins[0]}, reached over {count(len(dict.fromkeys(path)), 'network')}.", sid, line, kind="computed", check=lambda path=path, n=origins[0]: path[-1] == n, value=block, origins=[f"AS{origins[0]}"])
        odd = [n for n in dict.fromkeys(path) if PRIVATE_AS(n)]
        if odd:
            o.fact(f"The way to {block} goes through AS{odd[0]}, a number that is reserved for private use and should not appear on the internet.", sid, line, level=1, kind="computed", value=block, odd=[f"AS{x}" for x in odd])
        most = max(path.count(n) for n in set(path))
        if most >= 3:
            o.fact(f"One network stands {most} times in the way to {block}. Its owner makes this way look long on purpose, so that traffic takes another one.", sid, line, kind="computed", value=block, n=most)
        try:
            net_ = ipaddress.ip_network(block, strict=False)
            if net_.is_private or net_.is_reserved or net_.is_loopback:
                o.fact(f"{block} is a block for private networks or for examples. It should never be announced to the internet.", sid, line, level=1, kind="computed", value=block)
            for other, rows2 in by.items():
                o2 = ipaddress.ip_network(other, strict=False)
                if other != block and net_.version == o2.version and net_.subnet_of(o2) and rows2[0][0][-1] != path[-1]:
                    o.fact(f"{block} lies inside {other}, but another network announces it (AS{path[-1]} instead of AS{rows2[0][0][-1]}). Traffic follows the smaller block. This is how addresses are taken over.", sid, line, level=2, kind="computed", value=block, inside=other, origins=[f"AS{path[-1]}", f"AS{rows2[0][0][-1]}"])
        except ValueError:
            pass
    ips = [e for e in c.get("ip") if not ipaddress.ip_address(e.value).is_private][:5]
    asns = c.get("asn")[:5]
    if ips or asns:
        net = live(c, o, "The network that announces each address")
        if net:
            for e in ips:
                d = (net.get(f"https://stat.ripe.net/data/prefix-overview/data.json?resource={q(e.value)}") or {}).get("data") or {}
                a = (d.get("asns") or [{}])[0]
                if a.get("asn"):
                    o.see(e, f"{e.value} lies in {d.get('resource')}, announced by AS{a['asn']} ({a.get('holder') or 'no name given'}). Its owner can say which customer used the address at a given time, but only to police.", 1, "matched", None, block=d.get("resource"), origins=[f"AS{a['asn']}"], owner=a.get("holder"))
                elif d:
                    o.see(e, f"Nobody announces {e.value} at the moment. Traffic that claims to come from it can be forged.", 1, "matched")
            for e in asns:
                d = (net.get(f"https://stat.ripe.net/data/as-overview/data.json?resource={q(e.value)}") or {}).get("data") or {}
                if d.get("holder"):
                    o.see(e, f"{e.value} is the network of {d['holder']}.", 0, "matched", None, owner=d["holder"])
    if rs and not o.facts:
        o.clear(f"{count(len(rs), 'route')} read. Nothing stands out.")


SPELL = lambda p: [p[3:], f"{p[3:8]} {p[8:]}", p] if p.startswith("+91") and len(p) == 13 else [p, p.lstrip("+")]
ASKS = {"phone": "fraud OR scam OR complaint", "upi": "fraud OR scam", "email": "scam OR fraud", "domain": "scam OR fake OR review", "crypto": "scam OR report", "handle": "scam OR fake", "account": ""}


def search_link(words):
    return "https://duckduckgo.com/?q=" + urllib.parse.quote(words)


@engine(142, "SEARCHINT", "Search Intelligence", 0, "Prepares the searches for every number, address and site of the other side, in all the ways they are commonly written. A person opens them.", "Add a phone number, payment ID, email address, site or wallet of the other side.", "Which details of the other side could other victims have written about in public?")
def searchint(c, o):
    done = 0
    for e in c.get("phone", "upi", "email", "crypto", "handle")[:10] + [x for x in c.hosts.values() if not official(x.more.get("host") or x.value.split("@")[-1])][:4]:
        k = "domain" if e.kind in ("url", "domain") or e.kind == "email" and e not in c.get("email") else e.kind
        v = base(e.more.get("host") or e.value) if k == "domain" and e.kind == "url" else e.value
        if k == "email" and v.split("@")[1] in ("gmail.com", "yahoo.com", "outlook.com", "hotmail.com") or k != "email":
            forms = SPELL(v) if k == "phone" else [v]
            words = " OR ".join(f'"{x}"' for x in forms) + (f" {ASKS[k]}" if ASKS.get(k) else "")
            o.see(e, f"Search for the {NAMES_.get(k, k)} {e.shown}" + (f" in its {len(forms)} common spellings" if len(forms) > 1 else "") + f": {words}", 0, "computed", lambda v=v, words=words, forms=forms: all(x in words for x in forms), words=words)
            o.link(f"Search for {cut(e.shown, 40)}", search_link(words))
            done += 1
    if done:
        o.fact(f"{count(done, 'search', 'searches')} prepared. Nothing was sent: a search engine learns the detail only when a person opens the link. Other victims often post such numbers on complaint boards and social media.", "made", kind="computed", check=lambda: done == len([f for f in o.facts if f.data.get("words")]), n=done)
        o.need("Open the prepared searches and add what you find as a file or text. Save pages before they are taken down.")


NAMES_ = {"phone": "phone number", "upi": "UPI ID", "email": "email address", "domain": "site", "crypto": "wallet address", "handle": "username"}
OPS = {"site": "only pages of this site", "inurl": "pages with this word in their address", "intitle": "pages with this word in their title", "intext": "pages with this word in their text", "filetype": "files of this kind", "ext": "files of this kind", "cache": "the copy the search engine kept", "related": "sites the search engine thinks are alike", "before": "pages older than this day", "after": "pages newer than this day"}


@engine(143, "DORKINT", "Search Operator Intelligence", 0, "Explains search operators in the material, and builds exact searches that find copies of a fake page, other mentions of a site, and what your own site shows to everyone.", "Add a site of the other side, a saved page, or a search phrase with operators such as site: or intitle:.", "Which exact search would find other copies of this page or text?")
def dorkint(c, o):
    for m, sid, qu in hits(c, r"\b(site|inurl|intitle|intext|filetype|ext|cache|related|before|after):(\"[^\"\n]{1,80}\"|[^\s\"]{1,80})", limit=8):
        o.fact(f"The search word {m.group()} asks for {OPS[m[1].lower()]}: {m[2].strip(chr(34))}.", sid, m.group(), kind="matched")
    sites = [h for h in dict.fromkeys(base(h) for h in c.hosts if not official(h) and not h.endswith(".onion"))][:3]
    for h in sites:
        e = next(v for k, v in c.hosts.items() if base(k) == h)
        o.see(e, f"For {h}: what a search engine holds of it (site:{h}), and who else writes about it (\"{h}\" -site:{h}).", 0, "computed", lambda h=h: h.count(".") >= 1, dorks=[f"site:{h}", f'"{h}" -site:{h}'])
        o.link(f"Pages of {h} in the search index", search_link(f"site:{h}"))
        o.link(f"Who else names {h}", search_link(f'"{h}" -site:{h}'))
    for f in c.files:
        t = re.search(r"(?is)<title[^>]*>\s*([^<]{8,90}?)\s*</title>", f.text if f.kind != "html" else f.data[:200_000].decode("utf-8", "replace"))
        if t:
            title = " ".join(t[1].split())
            not_ = " ".join(f"-site:{h}" for h in sites[:2])
            o.fact(f"Copies of the saved page carry the same title. Search: intitle:\"{title}\" {not_}".strip(), f.id, title, level=1, kind="computed", check=lambda title=title, f=f: title.lower()[:20] in " ".join(f.data[:200_000].decode("utf-8", "replace").lower().split()), dorks=[f'intitle:"{title}" {not_}'.strip()])
            o.link("Other pages with the same title", search_link(f'intitle:"{title}" {not_}'.strip()))
    mine = [d for d in c.own if re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,24}", d)][:2]
    for d in mine:
        o.fact(f"For your own site {d}: files that should not be public (site:{d} filetype:sql OR filetype:env OR filetype:log OR filetype:bak) and open folders (site:{d} intitle:\"index of\"). Close what you find, then ask the search engine to remove it.", "made", level=1, kind="computed", check=lambda d=d: d in c.own, value=d, dorks=[f"site:{d} filetype:sql OR filetype:env OR filetype:log OR filetype:bak", f'site:{d} intitle:"index of"'])
        o.link(f"Files of {d} that should not be public", search_link(f"site:{d} filetype:sql OR filetype:env OR filetype:log OR filetype:bak"))
    if sites or mine:
        o.need("Open the prepared searches by hand. Do not open or download files found on a site of somebody else.")


CLICK = {"fbclid": "Facebook or Instagram", "gclid": "Google", "gbraid": "Google", "wbraid": "Google", "msclkid": "Microsoft Bing", "ttclid": "TikTok", "twclid": "X (Twitter)", "li_fat_id": "LinkedIn", "sccid": "Snapchat", "igshid": "Instagram"}
PROMISE = r"\b(?:guaranteed|assured|fixed|sure[- ]shot|risk[- ]free|100 ?%)\b[^.\n]{0,40}\b(?:returns?|profits?|income|earnings?)\b|\b(?:double|triple)\s+your\s+(?:money|investment)\b|\b\d{1,3}\s?%\s+(?:daily|weekly|monthly|per (?:day|week|month))\b|\bpaisa double\b"


@engine(144, "ADINT", "Advertising Intelligence", 5, "Reads how an advertisement brought someone to a page: the click marks in a link, the campaign names, the promises of the advert, and the entries of an ad library.", "Add the link exactly as it was opened, a screenshot text of the advert, or an entry from an ad library.", "Did an advertisement bring the person to this page, and on which platform did it run?")
def adint(c, o):
    for e in c.get("url")[:20]:
        qs = urllib.parse.parse_qs(urllib.parse.urlsplit(e.value).query)
        marks = [(k, CLICK[k]) for k in qs if k in CLICK]
        utm = {k[4:]: cut(v[0], 60) for k, v in qs.items() if k.startswith("utm_") and v and v[0]}
        host = e.more.get("host") or ""
        if marks:
            o.see(e, f"The link to {host} carries a click mark of {marks[0][1]} ({marks[0][0]}). The person came through an advert or post there. {marks[0][1]} can say who paid for it, to police.", 1, "computed", lambda e=e, k=marks[0][0]: k + "=" in e.value, platform=marks[0][1])
        if utm:
            o.see(e, f"The link names its campaign: {listing([f'{k} {v}' for k, v in utm.items()], 4)}. The same campaign name on another site points to the same advertiser.", 1 if utm.get("medium", "").lower() in ("paid", "cpc", "ppc", "ads", "paid_social") else 0, "computed", lambda e=e: "utm_" in e.value, utm=utm)
        if (marks or utm) and host and not official(host):
            o.link(f"Adverts for {base(host)} in the Meta Ad Library", "https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=IN&q=" + urllib.parse.quote(base(host)))
            o.link(f"Adverts for {base(host)} at Google", "https://adstransparency.google.com/?region=IN&domain=" + urllib.parse.quote(base(host)))
    ad = hits(c, r"\b(?:sponsored|advert(?:isement)?|promoted|ad library|paid partnership|vigyapan|विज्ञापन)\b", limit=2)
    for m, sid, qu in hits(c, PROMISE, limit=3):
        o.fact(f"{'The advert' if ad else 'The text'} promises a fixed or guaranteed gain: \"{cut(m.group(), 70)}\". No honest investment can promise that, and SEBI forbids it.", sid, m.group(), level=2, kind="matched")
    for m, sid, qu in hits(c, r"\bLibrary ID[:\s]+(\d{12,20})\b", limit=3):
        o.fact(f"The advert has the library number {m[1]}. With it the platform can find the advertiser, the dates and the money spent.", sid, m.group(), level=1, value=m[1])
        o.link("This advert in the Meta Ad Library", f"https://www.facebook.com/ads/library/?id={m[1]}")
    for m, sid, qu in hits(c, r"\bStarted running on\s+([^\n.]{6,24})", limit=2):
        d = first_date(m[1], c.year)
        if d:
            o.fact(f"The advert has been running since {day(d)}. Everyone who clicked since then may be affected.", sid, m.group(), kind="computed", check=lambda d=d, t=m[1]: first_date(t, c.year) == d)
    if o.facts:
        o.need("Report the advert on the platform itself, with its library number or a screenshot. Platforms take adverts down faster than sites.")


SIGNS_MARKET = [
    (r"\b(?:scan|scanned)\b[^.\n]{0,50}\b(?:qr|code)\b[^.\n]{0,60}\b(?:receive|get|credit|payment|paisa|amount)|\bqr\b[^.\n]{0,40}\bto (?:receive|get)\b|\bqr code\b[^.\n]{0,30}\b(?:scan karo|scan kar)", 2, "A QR code or a payment request never brings money in. Scanning it and typing the PIN sends money out."),
    (r"\b(?:army|cisf|bsf|crpf|air ?force|navy|defence|military)\b[^.\n]{0,60}\b(?:posted|transfer|transferred|officer|jawan|canteen|camp)\b", 2, "The other side says it is in the army or a force and was posted away. This story is used so that nobody asks to meet."),
    (r"\b(?:advance|token|booking)\s+(?:amount|payment|money)\b|\b(?:pay|send)\b[^.\n]{0,20}\b(?:advance|token)\b", 1, "Money is asked before the goods were seen. Pay only on handing over, at a public place."),
    (r"\b(?:courier|transport|delivery|shipping|packing|gate ?pass|insurance)\s+(?:charges?|fees?|amount)\b", 1, "A fee for courier, transport or a gate pass is asked. In real sales the buyer collects, or the platform's own delivery is used."),
    (r"\b(?:whatsapp|telegram)\b[^.\n]{0,30}\b(?:me|karo|number|chat|message|contact)\b|\b(?:contact|message|chat)\b[^.\n]{0,20}\bon (?:whatsapp|telegram)\b", 1, "The talk was moved off the marketplace to WhatsApp or Telegram, where the platform cannot see or stop it."),
    (r"\b(?:sent|paid|transferred)\b[^.\n]{0,30}\b(?:extra|double|twice|by mistake|galti se)\b[^.\n]{0,60}\b(?:refund|return|send back|wapas)\b", 2, "The other side says it paid too much and wants the difference back. No money came: the message that showed it was made up."),
    (r"\b(?:urgent sale|shifting abroad|leaving (?:the )?country|transfer ho gaya)\b", 0, "A hurried sale is named as the reason for a low price."),
]
LISTING = re.compile(r"\bolx\.in/(?:[\w-]+/)*item/[\w-]*?iid-(\d{6,12})|\bfacebook\.com/marketplace/item/(\d{8,20})|\bquikr\.com/[\w/-]*?-(\d{7,12})\b|\bolx\.in/item/[\w-]+-ID(\w{5,12})", re.I)


@engine(145, "MARKETPLACEINT", "Marketplace Intelligence", 9, "Reads a sale on a marketplace: the listing, and the well-known tricks against buyers and sellers.", "Add the chat with the buyer or seller, or the link of the listing.", "Who asked for money first in this sale, and by which trick?")
def marketplaceint(c, o):
    place = hits(c, r"\b(?:olx|quikr|facebook marketplace|marketplace|cardekho|cars24|99acres|magicbricks|nobroker|second[- ]hand|used (?:car|bike|phone|sofa|fridge))\b", limit=1)
    for m, sid, qu in hits(c, LISTING.pattern, limit=4):
        i = next(x for x in m.groups() if x)
        o.fact(f"The listing has the number {i}. With it the marketplace can find the account, its phone number and its other listings, for police.", sid, m.group(), level=1, value=i)
    found = 0
    for p, lv, text in SIGNS_MARKET:
        for m, sid, qu in hits(c, p, limit=1):
            if place or lv == 2:
                o.fact(text, sid, m.group(), level=lv, kind="matched")
                found += 1
    if found >= 2:
        o.need("Report the listing inside the marketplace app, so that the account is closed for the next person as well.")
    elif place and not o.facts:
        o.clear("A sale on a marketplace is described. None of the usual tricks was found in the words.")


SIGNS_JOB = [
    (r"\b(?:registration|joining|training|processing|security|verification|id ?card|kit|laptop|uniform)\s+(?:fees?|charges?|deposit|amount)\b|\brefundable deposit\b|\bfee\b[^.\n]{0,20}\b(?:rs\.?|₹|inr)\s?\d", 2, "A fee before the job is asked. Real employers never take money from the people they hire."),
    (r"\b(?:lik(?:e|ing)|subscrib\w+|review\w*|rat(?:e|ing)|follow\w*)\b[^.\n]{0,40}\b(?:videos?|youtube|hotels?|products?|google maps?|channels?|reels?)\b[^.\n]{0,60}\b(?:earn|paid|payment|rs\.?|₹|commission|task)|\b(?:prepaid|merchant|vip)\s+tasks?\b", 2, "Pay is offered for tiny tasks such as liking videos or writing reviews. After a few small payouts a deposit is asked for a larger task, and that money is lost."),
    (r"\b(?:earn|income|salary)\b[^.\n]{0,30}(?:rs\.?|₹|inr)?\s?\d[\d,]{2,}\s?(?:-|to)\s?(?:rs\.?|₹)?\s?\d[\d,]{2,}\s?(?:daily|per day|a day|/ ?day|roz)\b|\b(?:daily|per day)\b[^.\n]{0,20}(?:rs\.?|₹)\s?\d{4,}", 1, "The pay named is far above what such work earns in a day."),
    (r"\b(?:no interview|without interview|direct (?:joining|selection)|instant joining|no experience|no qualification)\b", 1, "Hiring without an interview or any check is promised."),
    (r"\b(?:hr|recruit\w*|hiring|careers?|jobs?)[\w.]*@(?:gmail|yahoo|outlook|hotmail|rediffmail)\.com\b", 1, "The recruiter writes from a free mailbox. Firms hire from their own domain."),
    (r"\b(?:contact|message|apply|join)\b[^.\n]{0,30}\b(?:whatsapp|telegram)\b|\b(?:whatsapp|telegram)\b[^.\n]{0,20}\b(?:hr|group|channel)\b", 1, "The whole hiring runs over WhatsApp or Telegram."),
    (r"\b(?:send|share|submit)\b[^.\n]{0,40}\b(?:aadhaar|pan card|passbook|bank details|cancelled cheque|otp)\b", 1, "Identity papers or bank details are asked before any contract. They are used to open accounts in the person's name."),
    (r"\b(?:cambodia|myanmar|laos|thailand|dubai|vietnam)\b[^.\n]{0,80}\b(?:data entry|customer (?:support|service)|call cent(?:er|re)|digital marketing|crypto)\b|\b(?:tourist|visit) visa\b[^.\n]{0,60}\b(?:job|work|employment)\b", 2, "A desk job abroad on a tourist visa is offered. People are held in scam compounds this way. Check the agent on the government's eMigrate list before any travel, and never hand over the passport."),
]


@engine(146, "JOBINT", "Job Advert Intelligence", 9, "Reads a job advert, an offer or a recruiter's chat for the signs of a fake job, a task scam or a job that ends in a scam compound abroad.", "Add the job advert, the offer letter or the chat with the recruiter.", "What did the recruiter ask the person to pay or hand over before any work?")
def jobint(c, o):
    job = hits(c, r"\b(?:job|vacancy|hiring|recruit\w*|work from home|part[- ]time|offer letter|naukri|नौकरी|joining|placement|internship)\b", limit=1)
    n = 0
    for p, lv, text in SIGNS_JOB:
        for m, sid, qu in hits(c, p, limit=1):
            if job or lv == 2:
                o.fact(text, sid, m.group(), level=lv, kind="matched")
                n += 1
    for e in c.get("phone")[:6]:
        if job and not e.value.startswith("+91"):
            o.see(e, f"The recruiter's number {e.shown} is not an Indian number, although the job is offered in India.", 1, "computed", lambda e=e: not e.value.startswith("+91"))
    if n >= 2:
        o.need("Look the firm up on its own website and call the number given there. A real opening is confirmed by the firm itself.")
    elif job and not o.facts:
        o.clear("A job offer is described. None of the usual signs of a fake job was found in the words.")


@engine(147, "COMPLAINTINT", "Complaint Intelligence", 9, "Reads lists of complaints and complaint numbers: which number, account or site turns up in several complaints, how much was lost in total, and over which days.", "Add a list of complaints as a table, or a text with acknowledgement or FIR numbers.", "Which detail of the other side stands in more than one complaint?")
def complaintint(c, o):
    for m, sid, qu in hits(c, r"\b(?:acknowledge?ment|ack\.?|ncrp|complaint)\s*(?:no\.?|number|id|#)?\s*[:\-]?\s*(\d{13,16})\b", limit=4):
        o.fact(f"The complaint has the acknowledgement number {m[1]}. Its state can be followed on cybercrime.gov.in, and the bank needs it for a hold.", sid, m.group(), level=1, value=m[1])
    for m, sid, qu in hits(c, r"\bFIR\s*(?:no\.?|number)?\s*[:\-]?\s*(\d{1,5}\s?/\s?(?:19|20)\d{2})\b", limit=3):
        o.fact(f"An FIR is named: number {m[1]}. Ask for a copy. It is free for the complainant.", sid, m.group(), level=1, value=m[1])
    for t in c.tables:
        if not any(re.search(r"complain|victim|ack|grievance|ticket|report|fir\b", str(h), re.I) for h in [t.name, *t.header]):
            continue
        amount, when = t.col(r"amount|loss|lost|rs|value"), t.col(r"date|time|reported|created")
        seen, money_, days = defaultdict(set), defaultdict(float), defaultdict(list)
        for i, r in enumerate(t.rows[:20_000]):
            line = " ".join(map(str, r))
            for e in find_(line):
                if e.kind in ("phone", "upi", "account", "email", "domain", "url", "crypto", "handle") and e.value.lower() not in c.own:
                    seen[(e.kind, e.value)].add(i)
                    try:
                        money_[(e.kind, e.value)] += float(re.sub(r"[^\d.]", "", str(r[amount])) or 0) if amount is not None and amount < len(r) else 0
                    except ValueError:
                        pass
                    d = first_date(str(r[when]), c.year) if when is not None and when < len(r) else None
                    if d:
                        days[(e.kind, e.value)].append(d)
        o.fact(f"{t.name or 'The table'} holds {count(len(t.rows), 'complaint')}.", t.source, kind="computed", check=lambda t=t: len(t.rows) > 0, n=len(t.rows))
        for (k, v), rows in sorted(seen.items(), key=lambda x: -len(x[1]))[:6]:
            if len(rows) >= 2:
                d = sorted(days[(k, v)])
                o.fact(f"{v} stands in {len(rows)} complaints" + (f", with {money(money_[(k, v)])} lost in total" if money_[(k, v)] else "") + (f", between {day(d[0])} and {day(d[-1])}" if len(d) >= 2 else "") + ". Complaints that share a detail should be worked on together.", t.source, v, level=2, kind="computed", check=lambda t=t, v=v, n=len(rows): sum(v.lower() in " ".join(map(str, r)).lower().replace(" ", "") or v.lower() in " ".join(map(str, r)).lower() for r in t.rows) >= n, value=v, n=len(rows), sums=money(money_[(k, v)]))


def find_(text):
    from ..core.extract import find
    return find(text)
