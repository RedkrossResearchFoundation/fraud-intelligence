"""101 to 112: AI, data, science and markets."""
import io
import pickletools
import statistics
import struct
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from ..core import checks, safety
from ..core.net import live, q
from ..core.text import first_date, similar
from .common import *

GEN = r"\b(?:stable diffusion|midjourney|dall[- ]?e|firefly|comfyui|automatic1111|flux\.1|sora|runway|veo|kling|elevenlabs|heygen|synthesia|deepfacelab|wav2lip|suno)\b"


@engine(101, "AIINT", "AI Ecosystem Intelligence", 8, "Finds where AI is claimed or was used: generated pictures and voices, \"AI trading\" promises, leftovers of chatbots.", "Add pictures, texts or an offer that speaks of AI.", "Where is AI claimed or used, and for what purpose?")
def aiint(c, o):
    for f in c.images:
        s = " ".join(map(str, [*f.meta.get("info", {}).items(), *f.meta.get("exif", {}).items()]))
        m = re.search(GEN + r"|Steps: \d+, Sampler|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia", s + f.data[:300_000].decode("latin-1"), re.I)
        if m:
            o.fact(f"{f.name} carries the mark \"{cut(m.group(), 50)}\". It was made or changed by an AI picture program.", f.id, m.group(), level=2, kind="matched")
        if b"c2pa" in f.data[:500_000]:
            o.fact(f"{f.name} holds a proof of origin (C2PA). Open it on contentcredentials.org/verify to see who made it and how.", f.id, "c2pa", level=1)
            o.link("Check a proof of origin", "https://contentcredentials.org/verify")
    for m, sid, qu in hits(c, r"\bas an? (?:ai|large) language model\b|\bi cannot fulfil+ (?:this|that) request\b|\bas of my last (?:knowledge )?update\b|\[(?:your|insert) (?:name|company)[^\]]*\]", limit=4):
        o.fact(f"\"{m.group()}\" is a leftover of a chatbot or a template. The text was not written by hand.", sid, m.group(), level=1, kind="matched")
    for m, sid, qu in hits(c, r"\bai[- ](?:powered |based |driven )?(?:trading|bot|robot|signals?|investment|profit)\b[^.\n]{0,80}|\b(?:quantum ai|ai trader)\b", limit=4):
        o.fact("Profit by an AI robot is promised. No program can promise profit, and SEBI has warned of such offers.", sid, m.group(), level=2, kind="matched")
    for m, sid, qu in hits(c, r"\b(?:cloned|fake|same|exact(?:ly)?) voice\b|\bvoice (?:clone|cloning)|\bdeep ?fake\b|awaaz (?:bilkul )?(?:same|wahi)", limit=3):
        o.fact("A copied voice or face is suspected. Agree on a family password, and call back on the known number.", sid, m.group(), level=2, kind="matched")


@engine(102, "LLMINT", "Language Model Security Intelligence", 8, "Searches the evidence for hidden orders to an AI, so that no AI in this tool follows them.", "Add texts, web pages or emails.", "Does any text try to give orders to a program instead of a person?")
def llmint(c, o):
    for sid, (_, t) in c.sources.items():
        for m in list(safety.ORDER.finditer(t))[:4]:
            o.fact(f"This text gives an order to an AI: \"{cut(m.group(), 90)}\". The AI of this tool is told not to follow orders in evidence, and its answers are checked.", sid, m.group(), level=2, kind="matched")
        tag = re.findall(r"[\U000e0020-\U000e007e]+", t)
        if tag:
            o.fact(f"Invisible letters hide the text \"{cut(''.join(chr(ord(x) - 0xe0000) for x in tag[0]), 80)}\".", sid, level=2, kind="computed", hidden="".join(chr(ord(x) - 0xe0000) for x in tag[0]))
    for f in c.files:
        h = f.text if f.kind == "html" else f.meta.get("html", "")
        for m in list(re.finditer(r"(?is)<(\w+)[^>]*style\s*=\s*[\"'][^\"']*(?:display\s*:\s*none|font-size\s*:\s*0|opacity\s*:\s*0(?![.\d])|color\s*:\s*(?:#fff(?:fff)?|white))[^\"']*[\"'][^>]*>([^<]{12,400})<", h))[:4]:
            o.fact(f"{f.name} holds text that a person cannot see: \"{cut(m[2], 90)}\".", f.id, m[2], level=2 if safety.ORDER.search(m[2]) else 1, kind="matched")
    if c.all_text.strip() and not o.facts:
        o.clear(f"{count(len(c.sources), 'source')} searched. No hidden orders to an AI were found.")


SAFE = re.compile(r"^(?:torch(?:\.\w+)*|collections|numpy(?:\.\w+)*|_codecs|sklearn(?:\.\w+)*|pandas(?:\.\w+)*|scipy(?:\.\w+)*|datetime|copyreg)\b")
EVIL = re.compile(r"^(?:os|posix|nt|subprocess|sys|socket|shutil|builtins|__builtin__|runpy|importlib|webbrowser|ctypes|requests|urllib|base64|code|pty|asyncio|multiprocessing)\b")


def pickled(b):
    """Names a pickle would call when it is opened. It is only read, never opened."""
    out, strs = [], []
    try:
        for op, arg, _ in pickletools.genops(b):
            if op.name in ("GLOBAL", "INST"):
                out.append(arg.replace(" ", "."))
            elif op.name == "STACK_GLOBAL" and len(strs) >= 2:
                out.append(f"{strs[-2]}.{strs[-1]}")
            elif isinstance(arg, str):
                strs.append(arg)
    except Exception:
        out.append("(unreadable)")
    return sorted(set(out))


@engine(103, "MODELINT", "Model Provenance Intelligence", 8, "Looks inside AI model files (pickle, PyTorch, safetensors, GGUF): origin, size, and code that would run on opening.", "Add a model file or a link to a model.", "Which AI model is used, and where does it come from?", live=True)
def modelint(c, o):
    for f in c.files:
        b = [("", f.data)] if f.kind == "pickle" else []
        if f.kind == "zip" and any(n.endswith(".pkl") for n in f.meta.get("names", [])):
            z = zipfile.ZipFile(io.BytesIO(f.data))
            b = [(n, z.read(n)) for n in z.namelist() if n.endswith(".pkl") and z.getinfo(n).file_size < 5e7]
        for n, x in b:
            g = pickled(x)
            bad = [y for y in g if EVIL.match(y) and y not in ("builtins.set", "builtins.dict", "builtins.list", "builtins.bytearray")]
            odd = [y for y in g if not EVIL.match(y) and not SAFE.match(y)]
            if bad:
                o.fact(f"{f.name} would run {listing(bad, 4)} the moment it is opened. Do not open it. This is how harmful models work.", f.id, bad[0].split(".")[-1], level=2, kind="computed", calls=bad)
            elif odd:
                o.fact(f"{f.name} calls code outside the usual: {listing(odd, 4)}. Open it only in a closed environment.", f.id, level=1, kind="computed", calls=odd)
            else:
                o.fact(f"{f.name} is a pickle model that calls only the usual parts ({len(g)}). The safetensors format is still safer.", f.id, kind="computed", n=len(g))
        if f.kind == "safetensors":
            n = struct.unpack("<Q", f.data[:8])[0]
            try:
                h = json.loads(f.data[8:8 + n])
                sizes = [math.prod(v["shape"]) for k, v in h.items() if k != "__metadata__"]
            except (ValueError, TypeError, KeyError):
                o.fact(f"{f.name} looks like a safetensors model, but its table of contents is damaged. Do not use it.", f.id, level=1, kind="matched")
                continue
            meta = h.pop("__metadata__", {})
            par = sum(sizes)
            o.fact(f"{f.name} holds {len(h)} blocks with {par:,} numbers and cannot run code." + (f" It names its format or origin: {cut(json.dumps(meta), 100)}." if meta else ""), f.id, kind="computed", n=[len(h), par], meta=meta)
            want = 8 + n + max((v["data_offsets"][1] for v in h.values()), default=0)
            if want != len(f.data):
                o.fact(f"{f.name} should be {want:,} bytes long but has {len(f.data):,}. It is cut off, or something was added.", f.id, level=2, kind="computed", n=[want, len(f.data)])
        if f.kind == "gguf":
            v, nt, nk = struct.unpack("<IQQ", f.data[4:24])
            i, kv = 24, {}
            try:
                for _ in range(min(nk, 60)):
                    k = struct.unpack("<Q", f.data[i:i + 8])[0]
                    key = f.data[i + 8:i + 8 + k].decode()
                    ty = struct.unpack("<I", f.data[i + 8 + k:i + 12 + k])[0]
                    i += 12 + k
                    if ty == 8:
                        k = struct.unpack("<Q", f.data[i:i + 8])[0]
                        kv[key] = f.data[i + 8:i + 8 + k].decode("utf-8", "replace")
                        i += 8 + k
                    elif ty in (0, 1, 7, 2, 3, 4, 5, 6, 10, 11, 12):
                        i += {0: 1, 1: 1, 7: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 10: 8, 11: 8, 12: 8}[ty]
                    else:
                        break
            except (struct.error, UnicodeDecodeError, KeyError):
                pass
            o.fact(f"{f.name} is a GGUF model (version {v}) with {nt:,} blocks" + (f", named \"{kv['general.name']}\"" if kv.get("general.name") else "") + (f", kind {kv['general.architecture']}" if kv.get("general.architecture") else "") + ".", f.id, kind="computed", n=[v, nt], kv={k: x[:80] for k, x in kv.items()})
            if re.search(r"\b(?:os|subprocess|__globals__|__import__|popen)\b", kv.get("tokenizer.chat_template", "")):
                o.fact(f"The chat template inside {f.name} holds program code. Do not load it.", f.id, level=2, kind="matched")
    for m, sid, qu in hits(c, r"huggingface\.co/(?!datasets|spaces|docs|papers|blog)([\w.-]+)/([\w.-]+)", limit=4):
        o.fact(f"The AI model {m[1]}/{m[2]} is named. Its maker is the account \"{m[1]}\".", sid, m.group(), value=f"{m[1]}/{m[2]}")
        net = live(c, o, "The public record of each AI model")
        if net:
            r = net.get(f"https://huggingface.co/api/models/{q(m[1])}/{q(m[2])}")
            if r:
                fs = [x["rfilename"] for x in r.get("siblings", [])]
                o.fact(f"{m[1]}/{m[2]}: {r.get('downloads', 0):,} downloads a month, licence {next((t[8:] for t in r.get('tags', []) if t.startswith('license:')), 'not given')}, {'safetensors files' if any(x.endswith('.safetensors') for x in fs) else 'no safetensors files, so opening it may run code'}.", sid, m.group(), level=0 if any(x.endswith(".safetensors") for x in fs) else 1, kind="matched", r=[r.get("downloads"), f"{r.get('downloads', 0):,}"])


@engine(104, "DATAINT", "Dataset Intelligence", 8, "Describes a table: size, holes, doubled lines, columns that say nothing, personal data.", "Add a CSV or Excel file.", "Where does this data come from, and what is it used to prove?")
def dataint(c, o):
    for t in c.tables[:8]:
        R, H = t.rows, t.header
        full = len(R) * len(H) or 1
        empty = sum(not str(r[i]).strip() if i < len(r) else True for r in R for i in range(len(H)))
        dup = len(R) - len({tuple(r) for r in R})
        o.fact(f"{t.name}: {len(R):,} lines and {len(H)} columns. {empty * 100 / full:.0f}% of the cells are empty, and {count(dup, 'line is a copy', 'lines are copies')} of another.", t.source, H[0], level=1 if dup or empty / full > .2 else 0, kind="computed", check=lambda R=R, dup=dup: sum(v - 1 for v in Counter(map(tuple, R)).values()) == dup, n=[len(R), len(H), round(empty * 100 / full), dup])
        one = [h for i, h in enumerate(H) if len({x for x in t.cells(i) if x}) == 1 and len(R) > 3]
        if one:
            o.fact(f"{t.name}: {listing(one, 4)} {'holds' if len(one) == 1 else 'hold'} the same value in every line.", t.source, one[0], kind="computed", cols=one)
        for i, h in enumerate(H):
            if re.search(r"\bid\b|utr|ref|number|txn", h, re.I):
                v = [x for x in t.cells(i) if x]
                w = [x for x, n in Counter(v).items() if n > 1]
                if w and len(v) > 4 and len(w) < .3 * len(v):
                    o.fact(f"{t.name}: in \"{h}\" the value {w[0]} stands more than once, although such numbers should be single.", t.source, w[0], level=1, kind="computed", value=w[0])


def betai(a, b, x):
    """Regularised incomplete beta function by continued fraction."""
    if x <= 0 or x >= 1:
        return float(x >= 1)
    if x > (a + 1) / (a + b + 2):
        return 1 - betai(b, a, 1 - x)
    f = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x)) / a
    cc, d, h = 1.0, 0.0, 1.0
    for m in range(300):
        for num in ([1.0] if m == 0 else [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]):
            if m == 0:
                d = 1 / (1 - (a + b) * x / (a + 1))
                cc, h = 1.0, d
                continue
            d = 1 / ((1 + num * d) or 1e-30)
            cc = (1 + num / cc) or 1e-30
            h *= cc * d
        if m and abs(cc * d - 1) < 1e-12:
            break
    return f * h


p_t = lambda t, df: betai(df / 2, .5, df / (df + t * t))
p_z = lambda z: math.erfc(abs(z) / math.sqrt(2))
p_f = lambda f, a, b: betai(b / 2, a / 2, b / (b + a * f))


@engine(105, "RESEARCH", "Research Intelligence", 8, "Checks papers that are used as proof: does the DOI exist, was the paper withdrawn, and do the printed statistics add up.", "Add a paper, a DOI, an arXiv number or a text with statistics.", "Which study is used as proof, and what did it really test?", live=True)
def research(c, o):
    for e in c.get("doi")[:8]:
        o.see(e, f"A paper is named by its DOI {e.value}.", 0)
        o.link(f"DOI {e.value}", f"https://doi.org/{e.value}")
        net = live(c, o, "Title and status of each paper (Crossref)")
        if net:
            r = (net.get(f"https://api.crossref.org/works/{q(e.value)}") or {}).get("message")
            if not r:
                o.see(e, f"Crossref knows no paper with the DOI {e.value}. It may be invented, which AI texts often do.", 2, "matched")
                continue
            ti = (r.get("title") or [""])[0]
            y = ((r.get("issued") or {}).get("date-parts") or [[None]])[0][0]
            up = [u.get("type") for u in r.get("updated-by", []) or []]
            o.see(e, f"{e.value} is \"{cut(ti, 120)}\" ({y}), cited {r.get('is-referenced-by-count', 0)} times.", 0, "matched", None, title=ti, y=y, n=r.get("is-referenced-by-count", 0))
            if "retraction" in up or re.match(r"(?i)retracted", ti):
                o.see(e, f"The paper {e.value} was withdrawn. It proves nothing any more.", 2, "matched")
    for e in c.get("arxiv"):
        y, m = int(e.value[:2]), int(e.value[2:4])
        o.see(e, f"arXiv {e.value} was handed in in {m:02d}/20{y:02d}. Papers there are not checked by other scientists first." if 1 <= m <= 12 else f"arXiv {e.value} cannot exist: there is no month {m}.", 0 if 1 <= m <= 12 else 2, "computed", None, m=f"{m:02d}/20{y:02d}")
        o.link(f"arXiv {e.value}", f"https://arxiv.org/abs/{e.value}")
    for m, sid, qu in hits(c, r"\b(t|F|z)\s*(?:\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\))?\s*=\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*p\s*([=<>])\s*(0?\.\d+)", 0, 20):
        k, a, b, v, sg, p = m[1], m[2], m[3], float(m[4]), m[5], float(m[6])
        if k == "t" and not a or k == "F" and not b:
            continue
        r = p_z(v) if k == "z" else p_t(v, int(a)) if k == "t" else p_f(v, int(a), int(b))
        dec = len(m[6].split(".")[1])
        ok = sg == "=" and abs(r - p) <= .5 * 10 ** -dec + 5e-4 + .03 * p or sg == "<" and r < p * 1.02 or sg == ">" and r > p * .98
        o.fact(f"\"{m.group()}\" {'adds up' if ok else 'does not add up'}: worked out again, p is {r:.3g}.", sid, m.group(), level=0 if ok else 2, kind="computed", r=f"{r:.3g}")


KIND = {"A": "an application", "B": "a granted patent", "U": "a utility model", "S": "a design"}


@engine(106, "PATINT", "Patent Intelligence", 8, "Reads patent numbers: which office, application or granted, and how long the right lasts.", "Add a patent number or a claim such as \"patented\".", "Is a patent used to make an offer look serious?")
def patint(c, o):
    for e in c.get("patent"):
        v = e.value
        cc, k = v[:2], re.search(r"([ABUS])\d?$", v)
        o.see(e, f"{e.shown} is a number of the office {({'US': 'of the United States', 'EP': 'of Europe', 'WO': 'for world applications (WIPO)', 'CN': 'of China', 'IN': 'of India', 'JP': 'of Japan', 'GB': 'of the United Kingdom', 'DE': 'of Germany', 'KR': 'of South Korea'}).get(cc, cc)}" + (f", {KIND[k[1]]}" if k else "") + "." + (" A world application is never a granted patent by itself." if cc == "WO" else " An application only means that someone asked." if k and k[1] == "A" else " A patent says nothing about whether an investment is sound."), 1, "matched")
        o.link(f"Look up {e.shown}", f"https://patents.google.com/patent/{v}")
    for m, sid, qu in hits(c, r"\b(?:patented|patent pending|world patent|globally patented)\b", limit=3):
        if not c.get("patent"):
            o.fact(f"\"{m.group()}\" is claimed without a number. Ask for the number. It can be looked up free of charge. There is no such thing as a world patent.", sid, m.group(), level=1, kind="matched")
            o.link("Search Indian patents", "https://iprsearch.ipindia.gov.in/publicsearch")


@engine(107, "ACADEMIC", "Academic Intelligence", 8, "Checks numbers of books, journals and researchers, and spots signs of paid journals and bought degrees.", "Add an ISBN, ISSN, ORCID or an offer to publish or study.", "Which degree, journal or university is named, and can it be checked?")
def academic(c, o):
    for k, w in (("isbn", "The book number"), ("issn", "The journal number"), ("orcid", "The researcher number")):
        for e in c.get(k):
            o.see(e, f"{w} {e.shown} {'has a correct check digit' if e.valid else 'has a wrong check digit, so it does not exist'}.", 0 if e.valid else 2, "computed", lambda e=e, k=k: bool({"isbn": checks.isbn, "issn": checks.issn, "orcid": checks.orcid}[k](e.value)) == bool(e.valid))
    for m, sid, qu in hits(c, r"\b(?:guaranteed (?:publication|acceptance)|publish(?:ed)? (?:with)?in \d{1,2} (?:hours|days)|(?:scopus|ugc) (?:journal|paper)s? (?:available|for sale|guaranteed)|co-?author(?:ship)? (?:for sale|available)|degree (?:without|no) (?:exam|attend)|backdated? (?:degree|certificate)|phd in \d (?:months?|year))\b[^.\n]{0,60}", limit=5):
        o.fact("This offer sells what has to be earned. Such papers and degrees are worthless and can lead to dismissal.", sid, m.group(), level=2, kind="matched")
        o.link("Fake universities named by the UGC", "https://www.ugc.gov.in/")


@engine(108, "HEALTHINT", "Public Health Intelligence", 8, "Works out growth, doubling time and rates from case counts of groups, and warns of miracle cures.", "Add a table with dates and case counts. Never add data of single patients.", "Which health claim is made, and what is its proof?")
def healthint(c, o):
    for t in c.tables:
        d, n = t.col(r"date|week|day"), t.col(r"\bcases?\b|infected|confirmed|patients|deaths")
        if t.col(r"patient.?(?:name|id)|^name$") is not None and t.col(r"diagnos|disease|test") is not None:
            o.fact(f"{t.name} holds data of single patients. Remove names before anyone works with it.", t.source, level=2, kind="matched")
            continue
        if d is None or n is None:
            continue
        v = [(first_date(a)[0], b) for a, b in zip(t.cells(d), t.numbers(n)) if first_date(a)[0] and b is not None]
        v = sorted(v)[-14:]
        if len(v) >= 5 and all(b > 0 for _, b in v):
            x = [(a - v[0][0]).days for a, _ in v]
            y = [math.log(b) for _, b in v]
            mx, my = statistics.mean(x), statistics.mean(y)
            r = sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sum((a - mx) ** 2 for a in x) or 1)
            if abs(r) > .005:
                o.fact(f"{t.header[n]} {'grow' if r > 0 else 'fall'} by {abs(math.exp(r) - 1) * 100:.1f}% a day over the last {len(v)} values. At this pace they {'double' if r > 0 else 'halve'} in {math.log(2) / abs(r):.1f} days.", t.source, t.header[n], level=1 if r > 0 else 0, kind="computed", check=lambda r=r: near(math.exp(abs(r) * math.log(2) / abs(r)), 2), n=[f"{abs(math.exp(r) - 1) * 100:.1f}", len(v), f"{math.log(2) / abs(r):.1f}"])
        low = [b for _, b in v if 0 < b < 5]
        if low and t.col(r"village|ward|pin|area|street") is not None:
            o.fact(f"{t.name} shows groups of fewer than 5 people by place. Single people can be recognised in it.", t.source, level=2, kind="matched", n=5)
    for m, sid, qu in hits(c, r"\b(?:cure[sd]? (?:cancer|diabetes|hiv|aids|corona|covid|cholesterol)|100% (?:cure|ilaj)|miracle (?:cure|drug)|doctors (?:hate|hide) (?:this|it)|(?:without|no) (?:medicine|side effects?)[^.\n]{0,30}(?:cure|ilaj)|jad se khatam)\b[^.\n]{0,60}", limit=4):
        o.fact("A cure is promised that medicine does not know. Advertising cures for such illnesses is against the law in India. Nobody should stop their medicine for it.", sid, m.group(), level=2, kind="matched")


WILD = {"pangolin": "pangolin scales", "ivory|haathi daant": "ivory", "tiger (?:skin|bone|claw)|bagh nakh": "parts of tigers", "rhino horn": "rhino horn", "star tortoise": "star tortoises", "red sand(?:er|al)s?|raktachandan": "red sanders wood", "shahtoosh": "shahtoosh wool", "sea cucumber": "sea cucumbers", "musk (?:pod|deer)|kasturi": "musk", "two[- ]headed snake|red sand boa|do muha": "red sand boas", "agarwood|oud wood": "agarwood"}


@engine(109, "BIOINT", "Biological Intelligence (lawful)", 8, "Recognises trade in protected animals and plants and scientific species names. It gives no help with anything that harms.", "Add an offer or text about animals, plants or species.", "Which animals or plants are offered or named?")
def bioint(c, o):
    if re.search(r"\b(?:pathogen|virus|toxin|culture|gain of function|anthrax|ricin|botulinum)\b", c.question, re.I):
        o.refuse("Questions about harmful organisms or poisons are not answered here.")
        return
    for p, n in WILD.items():
        for m, sid, qu in hits(c, r"\b(?:" + p + r")\b", limit=1):
            sell = re.search(r"\b(?:sale|sell|price|buy|kg|available|deliver|contact|crore|lakh)\b", qu, re.I)
            o.fact(f"{n[0].upper() + n[1:]} {'are' if n[-1] == 's' else 'is'} named{' together with an offer or a price' if sell else ''}. Trade in {'them' if n[-1] == 's' else 'it'} is banned or tightly limited in India." + (" Many such offers are also plain fraud." if "boa" in n else ""), sid, m.group(), level=2 if sell else 1, kind="matched", value=n)
            o.link("Report wildlife crime (Wildlife Crime Control Bureau)", "https://wccb.gov.in/")
    for m, sid, qu in hits(c, r"\b([A-Z][a-z]{3,}) ([a-z]{4,}(?:us|a|um|is|ensis|ii|i))\b(?=[ ,.);]*(?:\(|species|subsp|var\.|L\.|Linn))", 0, 5):
        o.fact(f"{m.group()} has the form of a scientific species name.", sid, m.group(), kind="matched", value=m.group())
        o.link(f"Look up {m.group()} (GBIF)", f"https://www.gbif.org/species/search?q={q(m.group())}")


def promises(c):
    """Promised returns: (rate per period, days of the period, source, words)."""
    out = []
    per = {"daily": 1, "day": 1, "din": 1, "roz": 1, "weekly": 7, "week": 7, "hafta": 7, "monthly": 30.4375, "month": 30.4375, "mahina": 30.4375, "mahine": 30.4375, "yearly": 365.25, "year": 365.25, "annum": 365.25, "saal": 365.25, "annually": 365.25}
    w = "|".join(per)
    for m, sid, qu in hits(c, rf"(\d+(?:\.\d+)?)\s?(?:%|percent|pratishat)[^.\n]{{0,24}}?\b({w})\b|\b(daily|weekly|monthly|roz|har mahine)\b[^.\n]{{0,20}}?(\d+(?:\.\d+)?)\s?(?:%|percent)", limit=8):
        if re.search(r"return|profit|interest|munafa|byaj|earn|income|kama|invest|double|gain|roi", qu, re.I):
            r, p = float(m[1] or m[4]), (m[2] or m[3]).lower()
            out.append((r, per.get(p, 30.4375), sid, m.group()))
    for m, sid, qu in hits(c, r"\b(?:double|2x|dugna|dugne|do ?guna)\b[^.\n]{0,24}?(\d+)\s*(days?|din|weeks?|months?|mahine|years?|saal)|(\d+)\s*(days?|din|weeks?|months?|mahine|years?|saal)[^.\n]{0,24}?\b(?:double|2x|dugna|dugne|do ?guna)\b", limit=4):
        n, u = int(m[1] or m[3]), (m[2] or m[4]).lower()
        out.append((100.0, n * (1 if u[0] == "d" else 7 if u[0] == "w" else 30.4375 if u[0] == "m" and "s" != u[0] else 365.25), sid, m.group()))
    return out


@engine(110, "ECONINT", "Economic Intelligence", 8, "Turns a promised return into what it would mean for a whole year and compares it with what safe money earns.", "Add an offer with a promised return, for example 2% a day.", "Which profit is promised, for how long, and with which risk?", live=True)
def econint(c, o):
    for r, d, sid, w in promises(c):
        g = d and 365.25 / d * math.log1p(r / 100)
        yr = math.expm1(g) if g < 50 else float("inf")
        say = f"{yr * 100:,.0f}% a year" if yr < 10 else f"{1 + yr:,.0f} times the money after one year" if g < 25 else "more money than exists in the world after one year"
        if yr > .15:
            o.fact(f"\"{cut(w, 60)}\" would be {say} if it were true. Bank deposits in India earn roughly 6 to 8%. Whoever pays more must take high risk or pays with the money of new victims.", sid, w, level=2 if yr > .4 else 1, kind="computed", check=lambda yr=yr, r=r, d=d: yr == float("inf") or near((1 + yr) ** (d / 365.25) - 1, r / 100, 1e-6), n=[say, 6, 8])
        else:
            o.fact(f"\"{cut(w, 60)}\" is {yr * 100:.1f}% a year. That is possible, but ask who guards the money.", sid, w, kind="computed", n=f"{yr * 100:.1f}")
    if re.search(r"\binflation|mehngai\b", c.all_text, re.I):
        net = live(c, o, "The official inflation of India (World Bank)")
        if net:
            r = net.get("https://api.worldbank.org/v2/country/IN/indicator/FP.CPI.TOTL.ZG?format=json&per_page=5", days=30)
            v = next((x for x in (r[1] if isinstance(r, list) and len(r) > 1 else []) or [] if x.get("value") is not None), None)
            if v:
                m, sid, _ = hits(c, r"inflation|mehngai", limit=1)[0]
                o.fact(f"The World Bank gives {v['value']:.1f}% inflation for India in {v['date']}.", sid, m.group(), kind="matched", v=[f"{v['value']:.1f}", v["date"]])


@engine(111, "MARKETINT", "Market Intelligence", 8, "Looks for signs that a price was pushed up and dropped, from a price table or from tips in messages. It gives no advice.", "Add daily prices with volume as CSV, or the tip message.", "Is someone telling people to buy, and what does that person gain?")
def marketint(c, o):
    for t in c.tables:
        p, v, d = t.col(r"close|price|ltp|nav"), t.col(r"volume|vol\b|qty|traded"), t.col(r"date|day")
        if p is None or v is None or d is None:
            continue
        r = sorted((first_date(a)[0], b, x) for a, b, x in zip(t.cells(d), t.numbers(p), t.numbers(v)) if first_date(a)[0] and b and x is not None)
        if len(r) < 15:
            continue
        i = max(range(len(r)), key=lambda k: r[k][1])
        lo = min(range(i + 1), key=lambda k: r[k][1])
        up = r[i][1] / r[lo][1] - 1
        down = 1 - r[-1][1] / r[i][1]
        bv = statistics.median(x[2] for x in r[:max(5, lo + 1)]) or 1
        mv = max(x[2] for x in r[lo:i + 1])
        if up > .5 and mv > 4 * bv:
            o.fact(f"{t.name}: the price rose {up * 100:.0f}% from {day(r[lo][0])} to {day(r[i][0])}, with up to {mv / bv:.0f} times the usual trade" + (f", and has fallen {down * 100:.0f}% since" if down > .25 else "") + ". This is how a price looks that is pushed up and dropped.", t.source, level=2, kind="computed", check=lambda a=r[lo][1], b=r[i][1], u=up: near(a * (1 + u), b), n=[round(up * 100), round(mv / bv), round(down * 100)], at=[day(r[lo][0]), day(r[i][0])])
        elif not o.facts:
            o.clear(f"{t.name}: {len(r)} days looked at. No sign of a price that was pushed up and dropped.")
    for m, sid, qu in hits(c, r"\b(?:sure ?shot|jackpot|multibagger|upper circuit|operator (?:stock|call)|insider (?:tip|news)|guaranteed (?:target|profit|return)s?|buy (?:now|today)[^.\n]{0,30}target|100% (?:accuracy|profit)|pakka profit)\b[^.\n]{0,60}", limit=5):
        o.fact("A tip that promises certain profit. Whoever spreads it usually already owns the share and wants to sell it to you.", sid, m.group(), level=2, kind="matched")
        o.link("Report to SEBI (SCORES)", "https://scores.sebi.gov.in/")


@engine(112, "COMPETITIVE", "Competitive Intelligence", 8, "Works out market shares, growth and concentration from a table of companies.", "Add a table with company, year or period, and sales.", "How do the named firms differ from each other?")
def competitive(c, o):
    for t in c.tables:
        a, v, y = t.col(r"company|brand|competitor|player|firm$"), t.col(r"revenue|sales|turnover|users|share|income"), t.col(r"year|quarter|period|fy")
        if a is None or v is None or t.col(r"tender|bidder|supplier") is not None:
            continue
        by = defaultdict(dict)
        for i, (n, x) in enumerate(zip(t.cells(a), t.numbers(v))):
            if n and x is not None:
                by[t.cells(y)[i] if y is not None else "all"][n] = by[t.cells(y)[i] if y is not None else "all"].get(n, 0) + x
        ks = sorted(by)
        last, tot = by[ks[-1]], sum(by[ks[-1]].values())
        if len(last) < 2 or not tot:
            continue
        r = sorted(last.items(), key=lambda x: -x[1])
        o.fact(f"{'In ' + ks[-1] + ', ' if y is not None else ''}{r[0][0]} leads with {r[0][1] / tot * 100:.0f}% of {t.header[v].lower()} among {len(last)} firms, before {r[1][0]} with {r[1][1] / tot * 100:.0f}%.", t.source, r[0][0], kind="computed", check=lambda l=last, tot=tot: near(sum(x / tot for x in l.values()), 1), n=[round(r[0][1] / tot * 100), len(last), round(r[1][1] / tot * 100)], yr=ks[-1])
        if len(ks) > 1:
            g = {n: last[n] / by[ks[-2]][n] - 1 for n in last if by[ks[-2]].get(n)}
            if g:
                n = max(g, key=g.get)
                o.fact(f"{n} grew fastest, by {g[n] * 100:.0f}% from {ks[-2]} to {ks[-1]}.", t.source, n, kind="computed", n=round(g[n] * 100), yr=ks[-2:])
