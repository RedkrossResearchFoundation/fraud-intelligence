"""From a finding to a fact. Three things are kept apart: how sure a finding is (grade), what kind of statement it is (fact, observation,
claim of a source, inference, hypothesis), and whether its sources are independent. The AI can take trust away. It can never add a witness."""
import re

from .text import words

ORIGIN = {"person": "the person who told it", "bank": "the bank", "mail": "the mail servers", "machine": "a device", "paper": "a document"}


def origin(c, sid):
    """Where a source comes from in the end. Two sources with one origin are not two witnesses."""
    f = next((x for x in c.files if x.id == sid), None)
    if f is None or f.meta.get("chat") or f.kind == "text" and not f.tables:
        log = f is not None and not f.meta.get("chat") and re.search(r"(?m)^\S{0,30}\d\d:\d\d:\d\d.*(?:sshd|kernel|GET|POST|HTTP)|Nmap scan|!AIVD|\$G[PN]", f.text)
        return "machine" if log else "person"
    if any(re.search(r"debit|credit|balance|narration|withdraw", " ".join(t.header), re.I) for t in f.tables):
        return "bank"
    if f.kind == "email":
        return "mail"
    if f.kind == "image":
        return "machine" if f.meta.get("exif", {}).get("Model") else "person"
    if f.kind in ("pdf", "docx", "pptx"):
        return "paper"
    return "machine" if f.kind in ("pcap", "pcapng", "apk", "exe", "elf", "wav", "video", "audio", "json", "xml") else "person"


def shingles(t):
    w = words(t)[:6000]
    return {tuple(w[i:i + 4]) for i in range(len(w) - 3)}


def independence(c):
    """For every pair of sources: dependent (a copy), partly (one origin), independent, or unknown (too little text to compare)."""
    if "pairs_of_sources" in c.exports_cache:
        return c.exports_cache["pairs_of_sources"]
    ids, sh, out = list(c.sources), {s: shingles(t) for s, (_, t) in c.sources.items()}, {}
    sha = {f.id: f.sha256 for f in c.files}
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            small = min(len(sh[a]), len(sh[b]))
            if a in sha and sha.get(a) == sha.get(b):
                s, why = "dependent", "the same file"
            elif small >= 8 and len(sh[a] & sh[b]) / small >= .5:
                s, why = "dependent", "one repeats the words of the other"
            elif origin(c, a) == origin(c, b):
                s, why = "partly", f"both come from {ORIGIN[origin(c, a)]}"
            else:
                s, why = "independent", f"{ORIGIN[origin(c, a)]} and {ORIGIN[origin(c, b)]}"
            out[(a, b)] = out[(b, a)] = (s, why)
    c.exports_cache["pairs_of_sources"] = out
    return out


def witnesses(c, sources):
    """The most sources out of these that are independent of one another."""
    p, keep = independence(c), []
    for s in sources:
        if s in c.sources and all(p.get((s, k), ("unknown", ""))[0] == "independent" for k in keep):
            keep.append(s)
    return keep


STATE = {"confirmed": "supported", "probable": "partly supported", "possible": "inconclusive", "doubtful": "unsupported"}


def sort(c, f):
    """What kind of statement it is, and its state. Only what passed code and a second, independent check is called a fact."""
    against = (f.ai or {}).get("verdict") == "contradicted"
    if f.engine == "DECISION":
        kind = "choice"
    elif f.data.get("tool"):
        kind = "claim"                                   # an outside service says so
    elif f.engine == "HYPOTHESIS" or f.by == "ai":
        kind = "hypothesis"
    elif f.kind == "inferred":
        kind = "inference"
    elif f.grade == "confirmed" and not against and f.kind in ("observed", "computed", "matched"):
        kind = "fact"
    elif f.kind == "observed" and f.source in c.sources and origin(c, f.source) in ("person", "mail", "paper"):
        kind = "claim"                                   # the engine read it somewhere; that it stands there is not that it is true
    else:
        kind = "observation"
    f.type, f.state = kind, "disputed" if against else STATE[f.grade]


REVIEW = [
    (("CTINT",), "There is a threat to life. Call 112 now. Do not wait for this report."),
    (("ATTRIBUTION", "IDENTITY", "PERSON", "USERNAME", "ACTOR"), "Names, numbers and accounts were connected. Before anyone is named to others, a person has to check that it is the right one."),
    (("SANCTIONS",), "A name is close to one on a sanctions list. A trained person compares date of birth, country and address."),
    (("FRAUDINT", "SCAMINT", "DECEPTION"), "Signs of fraud are not a verdict. A complaint is written and signed by a person."),
    (("REGINT", "LEGALINT"), "Time limits and sections of law should be confirmed by the bank or a lawyer."),
]


def review(c, results):
    """What a person has to look at before this report is used."""
    out = [t for es, t in REVIEW if any(f.engine in es and f.level and f.grade != "doubtful" for f in results)]
    n = [f.id for f in results if f.state == "disputed"]
    if n:
        out.insert(0, f"The AI disagrees with {', '.join(n[:6])}{' and more' if len(n) > 6 else ''}. Read the proof yourself.")
    bad = [f.id for f in results if f.grade == "doubtful"]
    if bad:
        out.append(f"{', '.join(bad[:6])} failed a check and must not be used.")
    return out


def supervisors(c, results, removed):
    """Two short reports on the work itself: is it proven, and did it keep to the rules?"""
    n = len(results) or 1
    proof = sum(bool(f.quote) or f.kind == "computed" or bool(f.data) for f in results)
    q = [f"{proof} of {len(results)} findings carry their own proof.", f"{sum(f.type == 'fact' for f in results)} are facts, {sum(f.type == 'observation' for f in results)} observations, {sum(f.type == 'claim' for f in results)} claims of a source, {sum(f.type == 'inference' for f in results)} inferences and {sum(f.type == 'hypothesis' for f in results)} hypotheses."]
    two = sum(len(witnesses(c, f.sources)) > 1 for f in results)
    q.append(f"{two} stand on two or more independent sources." if two else "None stands on two independent sources yet.")
    r = [f"{removed} codes, passwords or numbers of cards and papers were taken out before the work began." if removed else "No code, password or card number stood in the material."]
    r.append("What left this computer: " + (", ".join(sorted({h for h, w in c.net.log if w != "from the store"})) or "nothing") + "." if c.net else "Nothing left this computer through the engines.")
    return {"quality": q, "rules": r, "share": round(proof / n, 2)}
