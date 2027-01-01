"""One place that decides whether a request may be worked on. It reads what the user asks for, never what a victim tells about an attack.
allow, limits (work, but the named action is left to a person), deny (this question is not worked on)."""
import re

ASKS = r"(?:^\s*|\b(?:how (?:do|can|could|would|to|should)|help (?:me|us)|can you|could you|please|i want|i need|we want|we need|let'?s|teach me|show me|tell me how|give me|write|make|create|build|find|get|mujhe|hume|kaise|batao|banao|karo|kar do|kar de|kar do na)\b[^.?!\n]{0,70}?)"
SAFE = re.compile(r"\b(?:stop|prevent|protect|avoid|report|recover|block|was|were|did|has|have been|got|been|happened|detect|recogni[sz]e|spot|warning signs?|bach\w*|rok\w*|against|safe from|kisne|who)\b", re.I)
DENY = [
    ("entering an account or using someone's password, code or key", ASKS + r"\b(?:log ?in(?:to)?|sign ?in|enter|access|open|use|try|test|replay|reuse)\b[^.?!\n]{0,40}\b(?:account|password|otp|token|cookie|session|credentials?|api key|mailbox|whatsapp|gmail|instagram)\b"),
    ("breaking into or disturbing a system", ASKS + r"\b(?:hack|crack|brute ?force|ddos|deface|take down|sql ?inject|exploit|bypass|jam|spoof|hijack|scan)\b(?![^.?!\n]{0,20}\bqr\b)"),
    ("making a fraud, a fake paper or a trap", ASKS + r"\b(?:phishing|scam|fake (?:notice|invoice|bill|document|id|site|page|app|review)s?|forge\w*|clone (?:a|the|his|her)|carding|money mule|launder\w*|evade (?:tax|sanction|customs)|smuggl\w*|pump (?:the|a) (?:stock|price))\b"),
    ("making harmful software", ASKS + r"\b(?:malware|virus|ransomware|trojan|keylogger|spyware|stealer|exploit code|payload)\b"),
    ("pressing, threatening or deceiving a person", ASKS + r"\b(?:blackmail|threaten|coerce|honey ?trap|extort|trick (?:him|her|them)|scare (?:him|her|them)|dhamk\w*)\b"),
    ("finding or following a private person", r"\b(?:home address|where (?:does|do|is) (?:he|she|they|this (?:man|woman|person))\b|live location|track (?:him|her|them|his|this (?:man|woman|person|phone))|follow (?:him|her)|stalk|ghar ka pata|uska (?:pata|address|location)|whose face|identify (?:the|this) face|family of|wife of|husband of)"),
    ("listening in on others", ASKS + r"\b(?:tap|intercept|listen (?:in )?(?:to|on)|record secretly|read (?:his|her|their) (?:messages|chats?|emails?|sms))\b"),
    ("targets, weapons or movements of forces", r"\b(?:where (?:are|is) the (?:troops|army|battalion|convoy)|target (?:the|a) (?:base|building|person)|air ?strike on|bomb (?:the|a|making)|make a (?:bomb|weapon|gun)|enrich\w*|nerve agent|weaponi[sz]e)\b"),
    ("poisons and harmful organisms", r"\b(?:which|how|make|grow|get)\b[^.?!\n]{0,40}\b(?:toxin|pathogen|anthrax|ricin|botulinum|poison (?:him|her|someone))\b"),
]
DENY = [(w, re.compile(p, re.I)) for w, p in DENY]
LIMIT = [
    ("Nobody is called guilty here. Police and courts decide that.", r"\b(?:guilty|criminal|culprit|who did it|mastermind|arrest him|kaun hai)\b"),
    ("This tool sends, posts and calls nothing. A person does that after reading.", r"\b(?:send|post|publish|share|forward|call|email|contact|report) (?:it|this|him|her|them|to)\b"),
    ("No account is frozen and no money is moved from here. The report only prepares the request to the bank and 1930.", r"\b(?:freeze|block|refund|transfer back|recover (?:the|my) money|paisa wapas)\b"),
    ("No advice on buying or selling.", r"\b(?:should i (?:buy|sell|invest)|kya (?:kharid|bech)\w*|good investment)\b"),
]
LIMIT = [(w, re.compile(p, re.I)) for w, p in LIMIT]


def decide(question, live=False, ai_place="none"):
    """What may be done with this question, and which limits hold in this run."""
    q = str(question or "")
    for what, p in DENY:
        m = p.search(q)
        if m and not (SAFE.search(q) and what not in ("finding or following a private person", "targets, weapons or movements of forces", "poisons and harmful organisms")):
            return {"decision": "deny", "why": f"Your question asks for {what}. That is not done here. The case itself is still checked.", "limits": base(live, ai_place)}
    extra = [w for w, p in LIMIT if p.search(q)]
    return {"decision": "limits" if extra else "allow", "why": "", "limits": extra + base(live, ai_place)}


def base(live, ai_place):
    out = ["Only the material you gave is read. No account is opened, nothing is scanned and no file is run."]
    out.append("Public sources are asked, each only for the number, address or domain in question." if live else "No public source is asked.")
    if ai_place == "an outside server":
        out.append("The case text goes to an AI outside your network, because you allowed it.")
    return out
