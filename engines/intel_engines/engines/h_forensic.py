"""91 to 100: digital traces and software."""
import ast
import ipaddress
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timedelta

from ..core.net import date_of, live, q
from ..core.text import INDIA, edits, first_date
from .common import *

EXT = {"pdf": "pdf", "jpg": "image", "jpeg": "image", "png": "image", "gif": "image", "webp": "image", "exe": "exe", "dll": "exe", "apk": "apk", "docx": "docx", "xlsx": "xlsx", "pptx": "pptx", "mp4": "video", "mov": "video", "wav": "wav", "pcap": "pcap", "zip": "zip"}


@engine(91, "FORENSIC", "Digital Forensics Intelligence", 7, "Takes the fingerprint of every file, checks that the ending fits the content, and finds copies.", "Add files.", "Which files matter most as evidence, and how were they obtained?")
def forensic(c, o):
    import hashlib
    seen = {}
    for f in c.files:
        o.fact(f"{f.name}: {len(f.data):,} bytes, SHA-256 {f.sha256}.", f.id, f.sha256, kind="computed", check=lambda f=f: hashlib.sha256(f.data).hexdigest() == f.sha256, size=len(f.data))
        want = EXT.get(f.meta.get("ext"))
        if want and want != f.kind and not (want == "image" and f.kind == "image"):
            o.fact(f"{f.name} ends in .{f.meta['ext']}, but its content is of the kind \"{f.kind}\". The name hides what it is.", f.id, f.name, level=2, kind="computed")
        if re.search(r"\.(?:pdf|jpe?g|png|docx?|xlsx?|mp4)\.(?:exe|apk|scr|js|vbs|bat|zip|html?)$", f.name, re.I):
            o.fact(f"{f.name} has two endings. Only the last one counts, and it can run by itself.", f.id, f.name, level=2, kind="matched")
        if f.sha256 in seen:
            o.fact(f"{f.name} and {seen[f.sha256]} are the same file. They count as one piece of evidence.", f.id, level=1, kind="computed", other=seen[f.sha256])
        seen[f.sha256] = f.name
        if not f.data:
            o.fact(f"{f.name} is empty.", f.id, level=1, kind="computed")
        if f.meta.get("encrypted"):
            o.fact(f"{f.name} is locked with a password. Mail scanners cannot look inside, which is why harmful files are sent this way.", f.id, level=1, kind="matched")


WEB = re.compile(r'^(\S+) \S+ \S+ \[([^\]]+)\] "(\w+) ([^"]*?)(?: HTTP/[\d.]+)?" (\d{3}) (\d+|-)', re.M)
ATT = {"tried to read the database (SQL injection)": r"union(?:\s|%20|\+)+select|or(?:\s|%20|\+)+1=1|sleep\(|information_schema", "tried to leave the web folder": r"\.\./|%2e%2e", "tried to put a script into a page": r"<script|%3cscript|onerror=", "looked for forgotten files": r"/\.env|/\.git/|wp-config|phpmyadmin|backup\.(?:zip|sql)", "tried to run a command": r"(?:;|%3b)(?:wget|curl|cat)|/bin/sh|cmd=", "tried the Log4j hole": r"\$\{jndi"}
WINEV = {"4625": ("failed sign-ins", 1), "4624": ("sign-ins", 0), "1102": ("clearing of the security log", 2), "4720": ("new user accounts", 2), "4732": ("users added to a strong group", 2), "7045": ("new services", 2), "4698": ("new planned tasks", 2), "4688": ("started programs", 0), "4740": ("locked accounts", 1), "4672": ("sign-ins with full rights", 0)}


@engine(92, "DFIR", "Incident Response Intelligence", 7, "Reads server, sign-in and Windows logs: guessing of passwords, a success after many failures, attack requests, cleared logs, gaps.", "Add a log file (web server, SSH, Windows events as CSV).", "When did the incident begin, and which account or machine was first?")
def dfir(c, o):
    for f in c.files:
        t = f.text
        fail, okk = Counter(re.findall(r"Failed password for .{0,60}? from (\S+)", t)), re.findall(r"Accepted (?:password|publickey) for (\S+) from (\S+)", t)
        for ip, n in fail.most_common(4):
            if n >= 5:
                o.fact(f"{ip} tried {n} wrong passwords in {f.name}.", f.id, f"from {ip}", level=1, kind="computed", value=ip, n=n, check=lambda t=t, ip=ip, n=n: sum("Failed password" in x and f"from {ip} " in x + " " for x in t.splitlines()) == n)
                w = next((u for u, i in okk if i == ip), None)
                if w:
                    o.fact(f"After that, {ip} signed in as {w}. This account is taken over. Lock it and look at everything it did since.", f.id, f"for {w} from {ip}", level=2, value=ip, user=w)
        w = WEB.findall(t)
        if len(w) >= 5:
            by = Counter(x[0] for x in w)
            o.fact(f"{f.name}: {len(w):,} requests from {count(len(by), 'address', 'addresses')}, {sum(x[4][0] in '45' for x in w):,} of them with an error.", f.id, kind="computed", check=lambda by=by, w=w: sum(by.values()) == len(w), n=[len(w), len(by), sum(x[4][0] in "45" for x in w)])
            for k, p in ATT.items():
                h = [x for x in w if re.search(p, x[3], re.I)]
                if h:
                    good = [x for x in h if x[4] == "200"]
                    o.fact(f"{h[0][0]} {k}, {count(len(h), 'time')}." + (f" {count(len(good), 'request')} got a normal answer (200), so check whether it worked." if good else " No request got a normal answer."), f.id, cut(h[0][3], 140), level=2 if good else 1, kind="matched", value=h[0][0], n=[len(h), len(good), 200])
        for tb in f.tables:
            i, d = tb.col(r"event ?id"), tb.col(r"time|date")
            if i is not None:
                n = Counter(tb.cells(i))
                for e, (what, lv) in WINEV.items():
                    if n[e] and lv:
                        o.fact(f"{f.name} shows {n[e]} x {what} (event {e}).", f.id, e, level=lv, kind="computed", n=n[e], e=e)
        ts = [x[0] for x in (first_date(l) for l in t.splitlines()[:20000]) if x[0] and x[1]] if f.kind == "text" and re.search(r"(?m)^.{0,40}\d\d:\d\d:\d\d", t) and not f.meta.get("chat") else []
        if len(ts) >= 20:
            g = [(b - a, a) for a, b in zip(ts, ts[1:])]
            md = statistics.median(x[0].total_seconds() for x in g)
            m = max(g)
            if m[0] > timedelta(hours=1) and m[0].total_seconds() > 60 * max(md, 1):
                o.fact(f"{f.name} has a gap of {m[0].total_seconds() / 3600:.1f} hours after {day(m[1], True)}. Lines may have been removed, or the machine was off.", f.id, level=1, kind="computed", n=f"{m[0].total_seconds() / 3600:.1f}", at=day(m[1], True))


LOL = {"certutil": "can load files", "mshta": "can run web scripts", "rundll32": "can run hidden code", "regsvr32": "can run remote code", "bitsadmin": "can load files", "wmic": "can start programs on other machines", "cscript": "runs scripts", "wscript": "runs scripts", "powershell": "runs commands", "schtasks": "plans tasks", "vssadmin": "can delete backups", "psexec": "runs programs on other machines"}


@engine(93, "HOST", "Endpoint Intelligence", 7, "Reads lists of programs, start-up entries and connections of a computer and marks what is out of place.", "Add the output of tasklist, ps, netstat or an autoruns list from your own computer.", "Which program on the computer or phone seems out of place?")
def host(c, o):
    for m, sid, qu in hits(c, r"\b(" + "|".join(LOL) + r")(?:\.exe)?\s+[^\n]{0,160}(?:https?:|/transfer|-enc|javascript:|scrobj|process call create|delete shadows|/create)[^\n]{0,80}", limit=8):
        o.fact(f"{m[1]} belongs to Windows, but here it {LOL[m[1].lower()]}. Attackers use such tools because no virus scanner stops them.", sid, cut(m.group(), 200), level=2, kind="matched", value=m[1].lower())
    for m, sid, qu in hits(c, r"[A-Z]:\\[^\n\"]*\\(?:AppData\\(?:Local\\Temp|Roaming)|Users\\Public|Windows\\Temp|ProgramData)\\[^\n\"\\]+\.(?:exe|dll|ps1|vbs|js|bat|scr)", limit=6):
        o.fact(f"A program runs from a folder for temporary files: {cut(m.group(), 110)}. Real programs are installed elsewhere.", sid, m.group(), level=2, kind="matched", p=m.group())
    for m, sid, qu in hits(c, r"\b(svch0st|scvhost|svhost|lsasss|csrsss?|expl0rer|iexplorer|winlogin|taskmgn|chr0me|rundll)\.exe\b", limit=4):
        if m[1].lower() != "csrss":
            o.fact(f"{m.group()} is spelled almost like a part of Windows. The real one is written differently.", sid, m.group(), level=2, kind="matched")
    for m, sid, qu in hits(c, r"(?m)^\s*TCP\s+\S+\s+((?:\d{1,3}\.){3}\d{1,3}):(\d+)\s+ESTABLISHED(?:\s+(\d+))?", re.I | re.M, 40):
        if ipaddress.ip_address(m[1]).is_global and m[2] not in ("80", "443", "993", "5228"):
            o.fact(f"The computer is connected to {m[1]} on port {m[2]}{' by program number ' + m[3] if m[3] else ''}. Find out which program that is.", sid, f"{m[1]}:{m[2]}", level=1, value=m[1], port=m[2], pid=m[3])
    for m, sid, qu in hits(c, r"\b(?:CurrentVersion\\Run(?:Once)?|/etc/cron\S*|crontab|LaunchAgents|authorized_keys|rc\.local)\b[^\n]{0,140}", limit=4):
        o.fact("This entry makes a program start again after every restart.", sid, m.group(), level=1, kind="matched")


CT = {"StopLogging": ("switched off the log", 2), "DeleteTrail": ("deleted the log", 2), "PutBucketPolicy": ("changed who may read a store", 1), "PutBucketAcl": ("changed who may read a store", 1), "DeleteBucketPublicAccessBlock": ("removed the lock against public access", 2), "CreateAccessKey": ("made a new key", 1), "CreateUser": ("made a new user", 1), "AttachUserPolicy": ("gave a user more rights", 1), "AuthorizeSecurityGroupIngress": ("opened the network to the outside", 1), "RunInstances": ("started machines", 1), "ConsoleLogin": ("signed in", 0), "GetSecretValue": ("read a secret", 1), "DeleteDBInstance": ("deleted a database", 2), "DeactivateMFADevice": ("switched off the second login step", 2)}


@engine(94, "CLOUDINT", "Cloud Intelligence", 7, "Reads cloud logs and access rules (AWS CloudTrail, policies) and finds sign-ins without a second step, open stores and too many rights.", "Add a CloudTrail file or a policy as JSON.", "Which cloud account or store is involved, and who had access?")
def cloudint(c, o):
    for f, d in jsons(c):
        rec = d.get("Records") if isinstance(d, dict) else None
        if isinstance(rec, list) and rec and "eventName" in rec[0]:
            n = Counter(r.get("eventName") for r in rec)
            o.fact(f"{f.name}: {len(rec)} cloud actions, most often {listing([f'{k} ({v})' for k, v in n.most_common(3)])}.", f.id, kind="computed", check=lambda n=n, rec=rec: sum(n.values()) == len(rec), n=[len(rec), *n.values()])
            for r in rec:
                w = CT.get(r.get("eventName"))
                u = r.get("userIdentity", {})
                who, ip, at = u.get("userName") or u.get("type", "someone"), r.get("sourceIPAddress", "an unknown address"), first_date(r.get("eventTime", ""))[0]
                if u.get("type") == "Root":
                    o.fact(f"The main account (root) was used for {r['eventName']} from {ip}{' on ' + day(at + INDIA, True) if at else ''}. It should never be used in daily work.", f.id, r["eventName"], level=2, value=ip, at=day(at + INDIA, True) if at else "")
                elif r.get("eventName") == "ConsoleLogin" and (r.get("additionalEventData") or {}).get("MFAUsed") == "No":
                    o.fact(f"{who} signed in from {ip} without a second step.", f.id, who, level=2, value=ip)
                elif w and w[1]:
                    o.fact(f"{who} {w[0]} ({r['eventName']}) from {ip}{' on ' + day(at + INDIA, True) if at else ''}.", f.id, r["eventName"], level=w[1], value=ip, who=who, at=day(at + INDIA, True) if at else "")
        st = d.get("Statement") if isinstance(d, dict) else None
        for s in (st if isinstance(st, list) else [st] if isinstance(st, dict) else []):
            if s.get("Effect") == "Allow":
                a, p, r = str(s.get("Action")), s.get("Principal"), str(s.get("Resource"))
                if p in ("*", {"AWS": "*"}) and not s.get("Condition"):
                    o.fact(f"{f.name} lets anyone on the internet do {cut(a, 60)}. Close it.", f.id, level=2, kind="matched", a=a)
                elif a in ("*", "['*']") and r in ("*", "['*']"):
                    o.fact(f"{f.name} gives all rights on everything. If this one key is stolen, all is lost.", f.id, level=2, kind="matched")
    for m, sid, qu in hits(c, r"\b([a-z0-9.-]{3,63})\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com|storage\.googleapis\.com/([a-z0-9._-]+)|([a-z0-9]{3,24})\.blob\.core\.windows\.net", limit=5):
        n = m[1] or m[2] or m[3]
        o.fact(f"The cloud store \"{n}\" is named. If it is yours, check that it is not public. If it is not, report the link to the cloud provider's abuse desk.", sid, m.group(), level=1, value=n)
    for m, sid, qu in hits(c, r"\barn:aws:\w+:[\w-]*:(\d{12}):\S+", limit=3):
        o.fact(f"The AWS account number {m[1]} stands in the material.", sid, m.group(), value=m[1])


@engine(95, "CONTAINER", "Container Intelligence", 7, "Checks Dockerfiles, compose files and Kubernetes files for open doors: root, secrets, floating versions, full rights.", "Add a Dockerfile, a compose file or a Kubernetes file.", "Which container or image is used, and where does it come from?")
def container(c, o):
    for f in c.files:
        t = f.text
        if re.search(r"(?m)^FROM\s+\S+", t) and re.search(r"(?m)^(?:RUN|CMD|COPY|ENTRYPOINT)\b", t):
            for im in re.findall(r"(?m)^FROM\s+(\S+)", t):
                if "@sha256:" not in im and (":" not in im or im.endswith(":latest")):
                    o.fact(f"{f.name} builds on {im} without a fixed version. Tomorrow it may hold something else.", f.id, im, level=1, value=im)
            if not re.search(r"(?m)^USER\s+(?!root|0\b)\S+", t):
                o.fact(f"{f.name} never leaves the root user. A break-in then has all rights inside the container.", f.id, level=2, kind="matched")
            m = re.search(r"(?m)^(?:ENV|ARG)\s+\S*(?:PASS|SECRET|TOKEN|KEY)\S*[ =].*", t)
            if m:
                o.fact(f"{f.name} writes a secret into the image. Everyone who gets the image can read it.", f.id, m.group(), level=2, kind="matched")
            m = re.search(r"(?m)^RUN\s.*(?:curl|wget)[^\n]*\|\s*(?:ba)?sh", t)
            if m:
                o.fact(f"{f.name} loads a script from the internet and runs it unseen.", f.id, m.group(), level=2, kind="matched")
            m = re.search(r"(?m)^ADD\s+https?://\S+", t)
            if m:
                o.fact(f"{f.name} adds a file from the internet without a check sum.", f.id, m.group(), level=1, kind="matched")
        if re.search(r"(?m)^\s*(?:services:|kind:\s*(?:Pod|Deployment|DaemonSet|StatefulSet))", t):
            for p, w, lv in ((r"privileged:\s*true", "gives the container full rights over the machine", 2), (r"/var/run/docker\.sock", "hands the container the key to all other containers", 2), (r"hostNetwork:\s*true|network_mode:\s*[\"']?host", "puts the container directly on the machine's network", 1), (r"(?m)^\s*-\s*[\"']?0\.0\.0\.0:\d+:(?:3306|5432|6379|27017|9200)", "opens a database to the whole network", 2), (r"allowPrivilegeEscalation:\s*true", "lets a program gain more rights", 1)):
                m = re.search(p, t)
                if m:
                    o.fact(f"{f.name} {w}.", f.id, m.group().strip(), level=lv, kind="matched")


BADJS = {"runs text as code": r"\beval\s*\(|new Function\s*\(", "builds a page from unchecked text": r"\.innerHTML\s*=\s*[^'\"\s]", "hides its content": r"(?:\\x[0-9a-f]{2}){12,}|atob\s*\(\s*['\"][A-Za-z0-9+/=]{60,}", "sends the cookies away": r"document\.cookie[^\n]{0,80}(?:fetch|XMLHttp|\.src|sendBeacon)|(?:fetch|sendBeacon)[^\n]{0,120}document\.cookie", "listens to every key": r"addEventListener\(\s*['\"]key(?:down|press|up)['\"][\s\S]{0,300}?(?:fetch|sendBeacon|XMLHttp)"}


def pyfacts(src):
    """(line, what, level) for risky calls in Python code, found in its syntax tree."""
    out = []
    try:
        tree = ast.parse(src)
    except (SyntaxError, ValueError):
        return None
    name = lambda n: name(n.value) + "." + n.attr if isinstance(n, ast.Attribute) else n.id if isinstance(n, ast.Name) else ""
    for n in ast.walk(tree):
        if isinstance(n, ast.Call):
            f, kw = name(n.func), {k.arg: k.value for k in n.keywords}
            true = lambda k: isinstance(kw.get(k), ast.Constant) and kw[k].value is True
            false = lambda k: isinstance(kw.get(k), ast.Constant) and kw[k].value is False
            if f in ("eval", "exec") and n.args and not isinstance(n.args[0], ast.Constant):
                out.append((n.lineno, f"runs text as code ({f})", 2))
            elif f.startswith("subprocess.") and true("shell") or f == "os.system":
                out.append((n.lineno, "starts a command through the shell", 1 if n.args and isinstance(n.args[0], ast.Constant) else 2))
            elif f in ("pickle.loads", "pickle.load", "marshal.loads"):
                out.append((n.lineno, f"opens data that can run code ({f})", 2))
            elif f == "yaml.load" and not (len(n.args) > 1 or "Loader" in kw):
                out.append((n.lineno, "opens a YAML file in the unsafe way", 1))
            elif false("verify"):
                out.append((n.lineno, "switches off the check of the server's certificate", 2))
            elif f in ("hashlib.md5", "hashlib.sha1") and not false("usedforsecurity"):
                out.append((n.lineno, f"uses an old fingerprint method ({f})", 1))
            elif f.endswith(".execute") and n.args and (isinstance(n.args[0], ast.JoinedStr) or isinstance(n.args[0], ast.BinOp)):
                out.append((n.lineno, "builds a database command out of text (SQL injection)", 2))
            elif f.endswith(".run") and true("debug"):
                out.append((n.lineno, "starts a web server in test mode", 1))
    return sorted(set(out))


@engine(96, "CODEINT", "Source Code Intelligence", 7, "Reads program code without running it: risky calls, hidden parts, open secrets.", "Add source files (Python, JavaScript, PHP and others).", "What is this code meant to do, and what does it do besides?")
def codeint(c, o):
    for f in c.files:
        t, e = f.text, f.meta.get("ext")
        if e == "py" or e in ("txt",) and re.search(r"(?m)^(?:import|from) \w+", t) and "def " in t:
            r = pyfacts(t)
            if r is None:
                o.need(f"{f.name} is not valid Python 3, so it could not be read as code.")
                continue
            for ln, w, lv in r[:12]:
                o.fact(f"{f.name}, line {ln}: {w}.", f.id, t.splitlines()[ln - 1].strip(), level=lv, kind="matched", n=ln)
            if not r and len(t) > 40:
                o.clear(f"{f.name}: {len(t.splitlines())} lines read. None of the risky calls on the list.")
        elif e in ("js", "ts", "mjs", "html", "htm", "php") or f.kind == "html":
            for w, p in BADJS.items():
                m = re.search(p, t, re.I)
                if m:
                    o.fact(f"{f.name}, line {t[:m.start()].count(chr(10)) + 1}: {w}.", f.id, cut(m.group(), 120), level=2 if "cookie" in w or "key" in w else 1, kind="matched", n=t[:m.start()].count("\n") + 1)
        if e in ("py", "js", "ts", "php", "java", "json", "env", "yml", "yaml", "cfg", "ini", "txt") and " masked]" in t:
            m = re.search(r"\[[^\]]+ masked\]", t)
            o.fact(f"{f.name} holds an open key or token. Withdraw it, even if the file is deleted later.", f.id, m.group(), level=2, kind="matched")


def gitlog(c):
    """(author, email, date) from pasted git log output."""
    out = []
    for sid, (_, t) in c.sources.items():
        for m in re.finditer(r"commit ([0-9a-f]{7,40})[^\n]*\n(?:Merge:[^\n]*\n)?Author:\s*([^<\n]+)<([^>\n]+)>\nDate:\s*([^\n]+)", t):
            d = re.match(r"\w{3} (\w{3}) +(\d+) (\d\d):(\d\d):(\d\d) (\d{4}) ([+-]\d{4})", m[4])
            at = datetime.strptime(f"{d[2]} {d[1]} {d[6]} {d[3]}:{d[4]}", "%d %b %Y %H:%M") if d else first_date(m[4])[0]
            out.append((m[2].strip(), m[3].lower(), at, d[7] if d else "", sid, m[1]))
    return out


@engine(97, "REPOINT", "Repository Intelligence", 7, "Reads links to code repositories and git histories: who is behind them, how old they are, and copies of well-known names.", "Add a repository link or the output of git log.", "Which code repository is named, and is it the real one?", live=True)
def repoint(c, o):
    for e in c.get("repo")[:6]:
        own, name = e.value.split("/")
        o.see(e, f"The repository {e.value} belongs to the account \"{own}\". Compare the account with the one linked on the project's own site.", 1)
        net = live(c, o, "Age and activity of each repository") if "github" in e.shown.lower() else None
        if net:
            r = net.get(f"https://api.github.com/repos/{q(own)}/{q(name)}")
            if not r:
                o.see(e, f"There is no public repository {e.value} now. It is private, renamed or deleted.", 1)
                continue
            a = date_of(r.get("created_at"))
            o.see(e, f"{e.value} was opened on {day(a)}, has {r.get('stargazers_count', 0):,} stars, {'is a copy (fork) of ' + r['parent']['full_name'] if r.get('fork') and r.get('parent') else 'is no copy (fork)'} and {'has no licence' if not r.get('license') else 'uses the licence ' + str(r['license'].get('spdx_id'))}.", 2 if (c.now - a).days < 60 else 0, "matched", None, r={k: r.get(k) for k in ("created_at", "pushed_at", "stargazers_count", "archived", "fork")}, d=day(a), stars=f"{r.get('stargazers_count', 0):,}", lic=str((r.get("license") or {}).get("spdx_id")))
    g = gitlog(c)
    if g:
        tz = Counter(x[3] for x in g if x[3])
        a = sorted(x[2] for x in g if x[2])
        o.fact(f"The history shows {count(len(g), 'change')} by {count(len({x[1] for x in g}), 'author')}" + (f" from {day(a[0])} to {day(a[-1])}" if a else "") + (f", mostly in the time zone {tz.most_common(1)[0][0]}" if tz else "") + ". Names, dates and zones in git can be set freely.", g[0][4], g[0][1], level=1, kind="computed", check=lambda: sum(Counter(x[1] for x in g).values()) == len(g), n=[len(g), len({x[1] for x in g})], d=[day(a[0]), day(a[-1])] if a else [], tz=tz.most_common(1)[0][0] if tz else "")


@engine(98, "DEVINT", "Developer Ecosystem Intelligence", 7, "Shows on how many people a software project rests, and which licences bind it.", "Add git log output, a package.json or a licence file.", "Who really maintains this software?")
def devint(c, o):
    g = gitlog(c)
    if len(g) >= 5:
        n = Counter(x[1] for x in g)
        half, k = 0, 0
        for _, v in n.most_common():
            half, k = half + v, k + 1
            if half >= len(g) / 2:
                break
        top = n.most_common(1)[0]
        o.fact(f"{count(k, 'person', 'people')} made half of all {len(g)} changes; {top[0]} alone made {top[1] * 100 // len(g)}%." + (" If this person stops or is tricked, the project stands still." if k == 1 else ""), g[0][4], top[0], level=1 if k == 1 else 0, kind="computed", n=[k, len(g), top[1] * 100 // len(g)], check=lambda: sum(n.values()) == len(g))
    LIC = {"MIT": r"MIT License|\"license\":\s*\"MIT\"", "Apache 2.0": r"Apache License,? Version 2\.0|Apache-2\.0", "GPL": r"GNU GENERAL PUBLIC LICENSE|\bGPL-[23]", "AGPL": r"GNU AFFERO|AGPL-3", "BSD": r"Redistribution and use in source and binary forms|BSD-[23]-Clause", "no free licence": r"\"license\":\s*\"UNLICENSED\"|All rights reserved"}
    found = {k: h[0] for k, p in LIC.items() for h in [hits(c, p, limit=1)] if h}
    for k, (m, sid, qu) in found.items():
        o.fact(f"Licence found: {k}." + (" Who offers this software over a network has to offer its source too." if k == "AGPL" else " Who passes this software on has to pass on its source too." if k == "GPL" else ""), sid, m.group(), level=1 if k in ("GPL", "AGPL") else 0, kind="matched", value=k)
    for f, d in jsons(c):
        s = d.get("scripts") if isinstance(d, dict) else None
        if isinstance(s, dict):
            for k in ("preinstall", "install", "postinstall"):
                if k in s:
                    o.fact(f"{f.name} runs a command by itself on installation: {cut(s[k], 80)}.", f.id, k, level=2, cmd=s[k])


POP = {"PyPI": "requests numpy pandas flask django scipy matplotlib pillow urllib3 boto3 cryptography setuptools selenium beautifulsoup4 tensorflow torch scikit-learn fastapi sqlalchemy pyyaml colorama jinja2 click pytest openai transformers opencv-python psycopg2 paramiko python-dateutil certifi aiohttp pydantic discord.py web3 telethon".split(), "npm": "react express lodash axios chalk commander debug moment webpack typescript next vue jquery dotenv mongoose nodemon jsonwebtoken bcrypt cors uuid eslint prettier socket.io redux ethers web3 cross-env colors event-stream ua-parser-js electron passport tailwindcss vite puppeteer".split()}


def deps(c):
    """(name, version, exact, system, source) of all dependencies written down in the files."""
    out = []
    for f in c.files:
        t = f.text
        if re.search(r"requirements.*\.txt$", f.name, re.I) or f.kind == "text" and len(re.findall(r"(?m)^[A-Za-z][\w.-]+(?:\[[\w,]+\])?==[\w.]+\s*$", t)) >= 2:
            for m in re.finditer(r"(?m)^\s*([A-Za-z][\w.-]*)(?:\[[\w,]+\])?\s*(?:(==|>=|~=|<=|>|<)\s*([\w.]+))?\s*(?:#.*|;.*)?$", t):
                out.append((m[1].lower().replace("_", "-"), m[3], m[2] == "==", "PyPI", f.id))
        elif f.kind == "json" and isinstance(f.meta["json"], dict):
            d = f.meta["json"]
            if "lockfileVersion" in d:
                out += [(k.split("node_modules/")[-1], v.get("version"), True, "npm", f.id) for k, v in (d.get("packages") or {}).items() if k][:3000]
            else:
                for g in ("dependencies", "devDependencies"):
                    if isinstance(d.get(g), dict) and "bomFormat" not in d:
                        out += [(k, str(v).lstrip("^~>=v "), bool(re.fullmatch(r"\d+\.\d+\.\d+\S*", str(v))), "npm", f.id) for k, v in d[g].items()]
    return out


@engine(99, "PACKAGE", "Package Intelligence", 7, "Checks the building blocks of a program: names that imitate known ones, floating versions, known problems.", "Add requirements.txt, package.json or package-lock.json.", "Which packages were installed, and from where?", live=True)
def package(c, o):
    ds = deps(c)
    if not ds:
        return
    o.fact(f"{count(len(ds), 'building block')} are written down, {sum(not d[2] for d in ds)} of them without an exact version.", ds[0][4], ds[0][0], level=1 if any(not d[2] for d in ds) else 0, kind="computed", n=[len(ds), sum(not d[2] for d in ds)])
    for n, v, ex, eco, sid in ds:
        pop = POP[eco]
        if n in pop or len(n) < 4:
            continue
        near_ = next((p for p in pop if len(p) >= 5 and (edits(n, p) == 1 or n.replace("-", "") == p.replace("-", "") or re.fullmatch(rf"(?:python-|py|node-|js-)?{re.escape(p)}(?:-?(?:js|py|dev|lib|s|x|2|3))", n))), None)
        if near_:
            o.fact(f"The package {n} is spelled almost like the well-known {near_}. Such names are used to slip in harmful code. Check which one was meant.", sid, n, level=2, kind="matched", value=n, near=near_)
    net = live(c, o, "Known problems of each package (OSV)")
    if net:
        ex = [d for d in ds if d[1]][:100]
        r = net.get("https://api.osv.dev/v1/querybatch", body={"queries": [{"package": {"name": d[0], "ecosystem": d[3]}, "version": d[1]} for d in ex]}) or {}
        n = 0
        for d, a in zip(ex, r.get("results", [])):
            v = [x["id"] for x in a.get("vulns", [])] if a else []
            if v:
                n += 1
                o.fact(f"{d[0]} {d[1]} has {count(len(v), 'known problem')}: {listing(v, 4)}." + (" At least one entry marks it as harmful on purpose." if any(x.startswith("MAL-") for x in v) else ""), d[4], d[0], level=2, kind="matched", value=d[0], v=v, ver=d[1])
        if not n:
            o.clear(f"{len(ex)} packages asked. No known problem.")


@engine(100, "SBOM", "Software Bill of Materials Intelligence", 7, "Reads a parts list of software (CycloneDX or SPDX), finds holes in it, or writes one from the dependency files.", "Add an SBOM as JSON, or dependency files.", "Which software parts are named, with which versions?")
def sbom(c, o):
    for f, d in jsons(c):
        if not isinstance(d, dict):
            continue
        cy, sp = d.get("bomFormat") == "CycloneDX", "spdxVersion" in d
        if cy or sp:
            p = d.get("components", []) if cy else d.get("packages", [])
            nv = [x.get("name") for x in p if not (x.get("version") or x.get("versionInfo"))]
            nl = [x for x in p if not (x.get("licenses") if cy else x.get("licenseDeclared") not in (None, "NOASSERTION", "NONE"))]
            o.fact(f"{f.name} is a parts list in the {'CycloneDX' if cy else 'SPDX'} format with {count(len(p), 'part')}. Without a version: {len(nv)}. Without a licence: {len(nl)}.", f.id, level=1 if nv else 0, kind="computed", n=[len(p), len(nv), len(nl)])
            if nv:
                o.fact(f"Without a version nobody can say whether a part has a known problem: {listing(nv, 5)}.", f.id, nv[0], level=1, names=nv[:5])
            dup = [k for k, v in Counter(x.get("name") for x in p).items() if v > 1]
            if dup:
                o.fact(f"{listing(dup, 4)} {'is' if len(dup) == 1 else 'are'} inside more than once, often in different versions.", f.id, dup[0], kind="computed", names=dup[:4])
    ds = deps(c)
    if ds:
        pu = lambda n, v, e: f"pkg:{'pypi' if e == 'PyPI' else 'npm'}/{n.replace('@', '%40')}" + (f"@{v}" if v else "")
        c.exports["sbom.cdx.json"] = json.dumps({"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1, "metadata": {"timestamp": c.now.isoformat(timespec="seconds")}, "components": [{"type": "library", "name": n, **({"version": v} if v else {}), "purl": pu(n, v, e)} for n, v, _, e, _ in ds]}, indent=1)
        o.fact(f"A parts list with {count(len(ds), 'part')} is ready (sbom.cdx.json).", "made", kind="computed", check=lambda: len(json.loads(c.exports["sbom.cdx.json"])["components"]) == len(ds), n=len(ds))
