"""Stand-ins for an AI model, so that the checks can be tested without one."""
import re

from intel_engines.core.verify import CONTROLS

TRUE = {t: ok for t, _, ok in CONTROLS}


def rows(prompt):
    return re.findall(r"(?m)^(Q\d+)\. (.+)\n   Proof[^:]*: \"(.*)\"$", prompt)


def honest(system, prompt, schema):
    """Answers the test questions rightly and everything else by comparing words."""
    if "answers" in schema["properties"]:
        out = []
        for i, t, q in rows(prompt):
            v = ("supported" if TRUE[t] else "contradicted") if t in TRUE else "supported" if set(re.findall(r"\w{4,}", t.lower())) & set(re.findall(r"\w{4,}", q.lower())) else "cannot_tell"
            out.append({"id": i, "verdict": v, "why": "The words show it.", "settle": "The bank's answer."})
        return {"answers": out}
    if "points" in schema["properties"]:
        m = re.search(r"\[(S0|E\d+)\] <<<(.{20,90}?)[.!]", prompt, re.S)
        return {"points": [{"says": "The material names a call or payment that matters here.", "quote": m[2], "source": m[1]}, {"says": "A made-up thing about Rs 99,999.", "quote": "these words stand nowhere at all", "source": "S0"}] if m else []}
    f = re.findall(r"(?m)^(F\d+)\. (.+) \([\w, ]+\)$", prompt)
    return {"sentences": [{"text": f[0][1][:200], "facts": [f[0][0]]}, {"text": "The caller is a criminal and took Rs 9,99,999.", "facts": [f[0][0]]}, {"text": "Nobody knows more.", "facts": ["F9999"]}]}


def yes(system, prompt, schema):
    """An AI that agrees with everything. Its answers must not count."""
    if "answers" in schema["properties"]:
        return {"answers": [{"id": i, "verdict": "supported", "why": "Yes."} for i, _, _ in rows(prompt)]}
    return {"points": []} if "points" in schema["properties"] else {"sentences": []}


def broken(system, prompt, schema):
    return "I am sorry, I can not do that."


def strict(system, prompt, schema):
    """Finds everything contradicted, apart from the test questions."""
    return {"answers": [{"id": i, "verdict": ("supported" if TRUE[t] else "contradicted") if t in TRUE else "contradicted", "why": "The words say something else about +91 99999 99999."} for i, t, _ in rows(prompt)]} if "answers" in schema["properties"] else {"points": [], "sentences": []}
