"""python -m unittest tests.test_desk   (from the folder engines)
People and rights, attached tools, the board and the log, through the same interface that the pages use."""
import base64
import io
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import zipfile
from xml.etree import ElementTree

from intel_engines import server
from intel_engines.core import board, iam, net, tools
from intel_engines.core.ai import AI
from intel_engines.core.registry import load
from intel_engines.core.store import Store

from . import helper
from .samples import STORY, S, fetch, resolver
from .tool_answers import DOMAIN, IP, KEYS, URL, Net, vault_with_keys

NMAP = b"""<?xml version="1.0"?><nmaprun><host><status state="up"/><address addr="203.0.113.9" addrtype="ipv4"/><hostnames><hostname name="pay.cbi-verify.top"/></hostnames>
<ports><port protocol="tcp" portid="443"><state state="open"/><service name="https" product="nginx"/></port><port protocol="tcp" portid="22"><state state="closed"/></port></ports></host></nmaprun>"""
SPIDER = b"Updated,Type,Module,Source,F/P,Data\n2026-12-20,IP_ADDRESS,sfp_dnsresolve,cbi-verify.top,0,203.0.113.9\n2026-12-20,EMAILADDR,sfp_email,cbi-verify.top,0,support@cbi-verify.top\n"
BOARD = {"nodes": [{"id": "domain:cbi-verify.top", "kind": "domain", "value": DOMAIN, "label": DOMAIN, "facts": [{"text": "It was registered 26 days ago.", "level": 2, "grade": "probable"}], "ran": ["PARTS"]},
                   {"id": "domain:rbi-safe-account.top", "kind": "domain", "value": "rbi-safe-account.top", "label": "rbi-safe-account.top", "facts": []},
                   {"id": "ip:203.0.113.9", "kind": "ip", "value": IP, "label": IP, "facts": []},
                   {"id": "upi:=cmd@ybl", "kind": "upi", "value": "=cmd@ybl", "label": "=cmd@ybl", "facts": []}],
         "edges": [{"from": "domain:cbi-verify.top", "to": "ip:203.0.113.9", "how": "points to", "by": "DNS", "state": "candidate"}, {"from": "domain:rbi-safe-account.top", "to": "ip:203.0.113.9", "how": "points to", "by": "DNS", "state": "candidate"}]}


class Desk(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old = os.environ.pop("ENGINES_TOKEN", None)
        cls.folder = tempfile.mkdtemp()
        cls.store, cls.vault, cls.out = Store(cls.folder), vault_with_keys(cls.folder), Net()
        cls.s = server.make(0, cls.store, AI(ask=helper.honest), net.Net(tempfile.mkdtemp(), fetch, resolver), cls.vault, cls.out)
        cls.at = f"http://127.0.0.1:{cls.s.server_address[1]}"
        cls.key = (cls.store.path / "token").read_text()
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()
        cls.keys = {}
        for name, role in (("Vik", "viewer"), ("Asha", "investigator"), ("Leela", "lead")):
            cls.keys[role] = cls.call("/api/people", {"name": name, "role": role})[1]["key"]

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.s.server_close()

    @classmethod
    def call(cls, path, body=None, key=None, method=None, raw=False, **headers):
        r = urllib.request.Request(cls.at + path, json.dumps(body).encode() if body is not None else None, {"X-Engines-Token": cls.key if key is None else key, **headers}, method=method)
        try:
            with urllib.request.urlopen(r) as x:
                code, text = x.status, x.read().decode()
        except urllib.error.HTTPError as e:
            code, text = e.code, e.read().decode()
        if raw:
            return code, text
        rows = [json.loads(ln) for ln in text.splitlines() if ln.strip()]
        return code, rows[0] if len(rows) == 1 else rows

    def run_(self, kind, value, run, key=None, **more):
        code, rows = self.call("/api/transform", {"kind": kind, "value": value, "run": run, **more}, key)
        return code, ({r["id"]: r for r in rows if r.get("type") == "result"} if code == 200 else rows)

    # ---- people and rights ----
    def test_each_role_may_do_exactly_what_it_says(self):
        can = {"viewer": (200, 403, 403, 403, 403), "investigator": (200, 200, 403, 403, 403), "lead": (200, 200, 200, 200, 403)}
        for role, want in can.items():
            k = self.keys[role]
            got = (self.call("/api/state", key=k)[0], self.call("/api/transform", {"kind": "domain", "value": DOMAIN, "run": ["PARTS"]}, k)[0], self.call("/api/tools/own", {"hosts": ["shop.example.org"]}, k)[0],
                   self.call("/api/boards/999", key=k, method="DELETE")[0], self.call("/api/people", key=k)[0])
            self.assertEqual(got, want, role)
            self.assertEqual(self.call("/api/state", key=k)[1]["me"]["role"], role)
        self.assertEqual(self.call("/api/state")[1]["me"]["role"], "owner")
        self.assertEqual(self.call("/api/state", key="wrong-key-000000000000000000")[0], 401)
        self.assertEqual(self.call("/api/state", key="")[0], 401)
        self.assertIn("may not do this", self.call("/api/people", key=self.keys["lead"])[1]["error"])

    def test_the_site_can_pass_its_own_person_on_but_only_with_the_key_of_this_computer(self):
        self.assertEqual(self.call("/api/state", **{"X-Engines-As": "Ravi|viewer"})[1]["me"], {"name": "Ravi", "role": "viewer", "rights": ["read"]})
        self.assertEqual(self.call("/api/add", {"text": DOMAIN}, **{"X-Engines-As": "Ravi|viewer"})[0], 403)
        self.assertEqual(self.call("/api/state", key=self.keys["viewer"], **{"X-Engines-As": "Me|owner"})[1]["me"]["role"], "viewer")
        self.assertEqual(self.call("/api/state", **{"X-Engines-As": "Mallory|emperor"})[1]["me"]["role"], "owner")     # an unknown role is not a way up or down: the key decides

    def test_a_person_who_was_switched_off_is_out_at_once_and_a_key_is_shown_only_once(self):
        code, d = self.call("/api/people", {"name": "Temp", "role": "investigator"})
        self.assertEqual((code, len(d["key"]) >= 30), (200, True))
        self.assertNotIn(d["key"], json.dumps(self.call("/api/people")[1]))
        self.assertNotIn(d["key"], (self.store.path / "desk.sqlite").read_bytes().decode("latin-1"))
        self.assertEqual(self.call("/api/state", key=d["key"])[0], 200)
        self.call("/api/people/change", {"id": d["id"], "off": True})
        self.assertEqual(self.call("/api/state", key=d["key"])[0], 401)
        self.assertEqual(self.call("/api/people", {"name": "Boss", "role": "owner"})[0], 400)

    def test_another_site_cannot_use_the_desk(self):
        self.assertEqual(self.call("/api/state", Host="evil.example")[0], 403)
        self.assertEqual(self.call("/board", key="", raw=True, Host="evil.example:8140")[0], 403)
        code, page = self.call("/board", key="", raw=True)
        self.assertEqual(code, 200)
        self.assertIn(self.key, page)

    # ---- tools ----
    def test_no_answer_of_the_desk_ever_holds_a_key(self):
        seen = [self.call(p, raw=True)[1] for p in ("/api/tools", "/api/state", "/api/log", "/api/people", "/api/ways?kind=ip")]
        seen.append(self.call("/api/tools/test", {"id": "shodan"}, raw=True)[1])
        seen.append(self.call("/api/transform", {"kind": "ip", "value": IP, "run": ["shodan", "virustotal", "ipqs"]}, raw=True)[1])
        whole = "\n".join(seen)
        for k in KEYS.values():
            self.assertNotIn(k, whole)
        t = {x["id"]: x for x in self.call("/api/tools")[1]["tools"]}
        self.assertEqual((t["shodan"]["ready"], t["shodan"]["hint"], t["threatfox"]["ready"], t["groq"]["ready"]), (True, "ends in 0001", True, False))
        self.assertEqual({x["id"]: x for x in self.call("/api/tools", key=self.keys["viewer"])[1]["tools"]}["shodan"]["hint"], "")

    def test_attaching_testing_and_removing_a_tool(self):
        lead = self.keys["lead"]
        self.assertEqual(self.call("/api/tools/detach", {"id": "pulsedive"}, lead)[0], 200)
        self.assertFalse({x["id"]: x for x in self.call("/api/tools")[1]["tools"]}["pulsedive"]["ready"])
        _, r = self.run_("domain", DOMAIN, ["pulsedive"])
        self.assertIn("not attached", r["pulsedive"]["error"])
        self.call("/api/tools/attach", {"id": "pulsedive", "fields": {"key": "k-pulsedive-new1"}, "limit": 5, "role": "lead"}, lead)
        t = {x["id"]: x for x in self.call("/api/tools")[1]["tools"]}["pulsedive"]
        self.assertEqual((t["ready"], t["limit"], t["role"], t["hint"]), (True, 5, "lead", "ends in new1"))
        self.assertIn("needs the role lead", self.run_("domain", DOMAIN, ["pulsedive"], self.keys["investigator"])[1]["pulsedive"]["error"])
        self.assertTrue(self.run_("domain", DOMAIN, ["pulsedive"], lead)[1]["pulsedive"]["ok"])
        self.assertRegex(self.call("/api/tools/test", {"id": "pulsedive"}, lead)[1]["say"], "It answered about 8.8.8.8: Pulsedive rates")
        self.assertEqual(self.call("/api/tools/attach", {"id": "misp", "fields": {"base": "http://misp.example.org"}}, lead)[0], 400)      # a key would travel in the open
        self.assertEqual(self.call("/api/tools/attach", {"id": "misp", "fields": {"base": "javascript:alert(1)"}}, lead)[0], 400)

    def test_the_limit_of_the_day_holds(self):
        self.call("/api/tools/attach", {"id": "hunter", "limit": 2})
        a = self.run_("email", "one@acme-jobs.top", ["hunter"])[1]["hunter"]
        b = self.run_("email", "two@acme-jobs.top", ["hunter"])[1]["hunter"]
        c = self.run_("email", "three@acme-jobs.top", ["hunter"])[1]["hunter"]
        self.assertEqual((a["ok"], a["left"], b["ok"], b["left"], c["ok"]), (True, 1, True, 0, False))
        self.assertIn("limit of 2 questions a day", c["error"])

    def test_a_tool_of_your_own_and_your_own_systems(self):
        code, d = self.call("/api/tools/custom", {"name": "My lookup", "base": "https://my-tool.example.org", "key": "k-my-own-tool-1", "kinds": ["domain"], "path": "/lookup/{value}", "auth": "header", "auth_name": "X-Key"}, self.keys["lead"])
        self.assertEqual(code, 200)
        self.assertTrue(any(t["id"] == "my-my-lookup" and t["ready"] and t["custom"] for t in d["tools"]))
        r = self.run_("domain", DOMAIN, ["my-my-lookup"])[1]["my-my-lookup"]
        self.assertTrue(r["ok"] and r["nodes"] and "verdict: malicious" in r["facts"][0]["text"], r)
        self.assertEqual(self.call("/api/tools/custom", {"name": "Bad", "base": "ftp://x", "kinds": ["domain"], "path": "/{value}", "auth": "none"})[0], 400)
        self.assertEqual(self.call("/api/tools/custom", {"name": "Bad", "base": "https://x.example", "kinds": ["domain"], "path": "/fixed", "auth": "none"})[0], 400)
        self.call("/api/tools/own", {"hosts": ["https://Shop.Example.org/path", "not a host", "intranet"]})
        self.assertEqual(self.call("/api/tools")[1]["own"], ["shop.example.org"])
        self.assertIn("not in your list of own systems", self.run_("url", URL, ["zap-crawl"])[1]["zap-crawl"]["error"])
        self.assertTrue(self.run_("url", "https://shop.example.org/", ["zap-crawl"])[1]["zap-crawl"]["ok"])

    def test_case_text_goes_to_an_outside_ai_only_after_the_owner_said_yes(self):
        lead = self.keys["lead"]
        self.call("/api/tools/attach", {"id": "openai", "fields": {"key": "k-openai-00000001", "model": "some-model"}}, lead)
        self.assertIn("owner has to allow", self.call("/api/tools/ai", {"id": "openai"}, lead)[1]["error"])
        self.assertEqual(self.call("/api/tools/attach", {"id": "openai", "outside_yes": True}, lead)[0], 403)
        self.assertEqual(self.call("/api/tools/attach", {"id": "openai", "outside_yes": True})[0], 200)
        self.assertEqual(self.call("/api/tools/ai", {"id": "openai"}, lead)[1]["use_ai"], "openai")
        ai = server.ai_in_use(self.vault)
        self.assertEqual((ai.kind, ai.model, ai.outside), ("server", "some-model", True))
        self.call("/api/tools/attach", {"id": "openai", "outside_yes": False})
        self.assertFalse(server.ai_in_use(self.vault).ready)
        self.assertEqual(self.call("/api/tools/ai", {"id": ""})[1]["use_ai"], "")
        self.assertIn("Attach this AI first", self.call("/api/tools/ai", {"id": "groq"})[1]["error"])

    # ---- the board ----
    def test_details_are_recognised_and_every_way_gives_points_and_lines(self):
        got = self.call("/api/add", {"text": f"He called from 98765 43210, see {URL} and pay cbi.verify@ybl"})[1]["nodes"]
        self.assertEqual([n["id"] for n in got], ["phone:+919876543210", f"url:{URL}", "upi:cbi.verify@ybl"])
        self.assertEqual(self.call("/api/add", {"text": "Inspector Rakesh", "kind": "alias"})[1]["nodes"][0]["kind"], "alias")
        ways = {w["id"]: w for w in self.call("/api/ways?kind=domain")[1]["ways"]}
        self.assertTrue({"PARTS", "TEAM", "DNS", "DOMAININT", "crtsh", "virustotal", "shodan"} <= set(ways))
        self.assertNotIn("GRAPH", ways)
        code, r = self.run_("url", URL, ["PARTS", "WEBINT", "TEAM", "urlscan", "NOPE"], live=True)
        self.assertEqual(code, 200)
        self.assertEqual(r["PARTS"]["nodes"], [{"kind": "domain", "value": DOMAIN, "how": "is on"}])
        self.assertTrue(r["WEBINT"]["ok"] and r["TEAM"]["facts"] and all(f.get("by") for f in r["TEAM"]["facts"]))
        self.assertTrue(any(n["kind"] == "ip" for n in r["urlscan"]["nodes"]) and all(f["type"] == "claim" for f in r["urlscan"]["facts"]))
        self.assertFalse(r["NOPE"]["ok"])
        self.assertEqual(self.run_("domain", "not a domain at all", ["PARTS"])[0], 400)
        self.assertEqual(self.run_("alias", "Inspector Rakesh", ["PARTS"])[0], 400)                 # a name is never asked about

    def test_your_own_detail_goes_out_only_after_a_second_yes(self):
        r = self.run_("ip", IP, ["abuseipdb"], own=True)[1]["abuseipdb"]
        self.assertEqual((r["ok"], r["why"]), (False, "own"))
        self.assertTrue(self.run_("ip", IP, ["abuseipdb"], own=True, sure=True)[1]["abuseipdb"]["ok"])
        self.assertTrue(self.run_("ip", IP, ["IP", "PARTS"], own=True)[1]["IP"]["ok"])              # what stays on this computer needs no question

    def test_public_sources_need_the_right_to_look_things_up(self):
        self.assertEqual(self.run_("domain", DOMAIN, ["DNS"], **{"live": True, "key": None})[0], 200)
        code, d = self.call("/api/transform", {"kind": "domain", "value": DOMAIN, "run": ["DNS"], "live": True}, **{"X-Engines-As": "Ravi|viewer"})
        self.assertEqual(code, 403)

    def test_everything_that_leaves_the_computer_stands_in_the_log_with_a_name(self):
        self.run_("ip", IP, ["greynoise"], self.keys["investigator"])
        self.run_("domain", DOMAIN, ["DNS"], self.keys["investigator"], live=True)
        log = self.call("/api/log")[1]["log"]
        mine = [x for x in log if x["who"] == "Asha"]
        self.assertTrue(any(x["what"] == "asked a tool" and x["detail"]["tool"] == "greynoise" and x["detail"]["hosts"] == ["api.greynoise.io"] for x in mine))
        self.assertTrue(any(x["what"] == "asked public sources" and "DNS" in x["detail"]["hosts"] for x in mine))
        own = self.call("/api/log", key=self.keys["viewer"])[1]
        self.assertTrue(not own["all"] and all(x["who"] == "Vik" for x in own["log"]))

    def test_a_board_is_kept_opened_advised_and_deleted(self):
        inv, lead = self.keys["investigator"], self.keys["lead"]
        i = self.call("/api/boards", {"name": "Digital arrest", "data": BOARD}, inv)[1]["id"]
        self.assertEqual(self.call(f"/api/boards/{i}", key=self.keys["viewer"])[1]["data"]["edges"], BOARD["edges"])
        self.assertEqual(self.call("/api/boards", {"id": i, "name": "Digital arrest 2", "data": BOARD}, inv)[1]["id"], i)
        self.assertEqual(self.call("/api/boards")[1]["boards"][0]["name"], "Digital arrest 2")
        a = self.call("/api/board/advise", {"board": BOARD})[1]
        self.assertTrue(any("share the IP address 203.0.113.9" in s["text"] for s in a["says"]), a["says"])
        self.assertTrue(any("important finding" in s["text"] for s in a["says"]))
        self.assertTrue(a["next"] and a["next"][0]["run"] and "PARTS" not in next(x for x in a["next"] if x["node"] == "domain:cbi-verify.top")["run"])
        self.assertEqual(self.call("/api/board/ask", {"board": BOARD, "question": "When was it registered?"})[1]["state"], "answered")
        self.assertEqual(self.call("/api/board/ask", {"board": BOARD, "question": "What is the weather in Pune?"})[1]["state"], "not found")
        self.assertEqual(self.call(f"/api/boards/{i}", key=inv, method="DELETE")[0], 403)
        self.assertEqual(self.call(f"/api/boards/{i}", key=lead, method="DELETE")[1], {"deleted": 1})

    def test_a_case_run_becomes_a_board(self):
        rows = self.call("/api/run", {"text": STORY, "ref": "C-desk", "files": [{"name": S[0], "data": base64.b64encode(S[1]).decode()}], "mode": "fast", "ai": False})[1]
        i = rows[-1]["report"]["id"]
        b = self.call(f"/api/boards/from-run/{i}")[1]
        ids = {n["id"] for n in b["nodes"]}
        self.assertTrue({"upi:cbi.verify@ybl", "account:123456789012"} <= ids, ids)
        self.assertTrue(b["edges"] and all(e["from"] in ids and e["to"] in ids for e in b["edges"]))
        self.assertTrue(any(n["facts"] for n in b["nodes"]))
        self.assertTrue(any(x["what"] == "ran a case" and x["detail"]["ref"] == "C-desk" for x in self.call("/api/log")[1]["log"]))

    def test_a_board_goes_out_in_forms_that_other_programs_read(self):
        z = zipfile.ZipFile(io.BytesIO(base64.b64decode(self.call("/api/board/export", {"board": BOARD, "format": "tables"})[1]["data"])))
        self.assertEqual(sorted(z.namelist()), ["READ-ME.txt", "domain-to-ipv4-address.csv", "phrase-alone.csv"])
        self.assertEqual(z.read("domain-to-ipv4-address.csv").decode().splitlines(), ["Domain,IPv4 Address,Link", "cbi-verify.top,203.0.113.9,points to", "rbi-safe-account.top,203.0.113.9,points to"])
        self.assertEqual(z.read("phrase-alone.csv").decode().splitlines()[1], "'=cmd@ybl")                              # a spreadsheet must not run a cell as a formula
        g = ElementTree.fromstring(self.call("/api/board/export", {"board": BOARD, "format": "graphml"})[1]["text"])
        self.assertEqual((len([x for x in g.iter() if x.tag.endswith("node")]), len([x for x in g.iter() if x.tag.endswith("edge")])), (4, 2))
        s = json.loads(self.call("/api/board/export", {"board": BOARD, "format": "stix"})[1]["text"])
        kinds = [o["type"] for o in s["objects"]]
        self.assertEqual((kinds.count("domain-name"), kinds.count("ipv4-addr"), kinds.count("relationship")), (2, 1, 2))
        self.assertEqual(self.call("/api/board/export", {"board": BOARD, "format": "tables"}, self.keys["viewer"])[0], 403)

    def test_what_other_programs_saved_comes_onto_a_board(self):
        put = lambda name, data: self.call("/api/board/import", {"name": name, "data": base64.b64encode(data).decode()})
        n = put("scan.xml", NMAP)[1]
        self.assertEqual(({x["id"] for x in n["nodes"]}, n["edges"][0]["how"]), ({"ip:203.0.113.9", "domain:pay.cbi-verify.top"}, "has the name"))
        self.assertIn("443/tcp https nginx", next(x for x in n["nodes"] if x["kind"] == "ip")["props"]["open ports (Nmap)"])
        sp = put("spiderfoot.csv", SPIDER)[1]
        self.assertEqual(({(e["from"], e["to"], e["how"]) for e in sp["edges"]}, sp["what"][:19]), ({("domain:cbi-verify.top", "ip:203.0.113.9", "ip address"), ("domain:cbi-verify.top", "email:support@cbi-verify.top", "emailaddr")}, "a SpiderFoot result"))
        back = put("board.graphml", board.to_graphml(BOARD).encode())[1]
        self.assertEqual((len(back["nodes"]), len(back["edges"])), (4, 2))
        st = put("b.stix.json", board.to_stix(BOARD).encode())[1]
        self.assertEqual(len(st["edges"]), 2)
        txt = put("notes.txt", b"cbi-verify.top resolves to 203.0.113.9\nmail from cbi.help@gmail.com\n")[1]
        self.assertEqual([(e["from"], e["to"]) for e in txt["edges"]], [("domain:cbi-verify.top", "ip:203.0.113.9")])
        bomb = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><graphml><node id="n">&a;</node></graphml>'
        self.assertEqual(put("evil.graphml", bomb)[0], 400)
        self.assertEqual(put("broken.mtgx", b"not a zip")[0], 400)

    def test_a_maltego_local_transform_gets_entities_and_findings(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("maltego_transform", os.path.join(os.path.dirname(os.path.dirname(__file__)), "maltego", "transform.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        port = self.s.server_address[1]
        ents, notes = m.work(IP, "ip", "PARTS,internetdb,shodan", port=port, key=self.key)
        x = ElementTree.fromstring(m.answer(ents, notes))
        self.assertEqual(x.tag, "MaltegoMessage")
        got = {(e.get("Type"), e.findtext("Value")) for e in x.iter("Entity")}
        self.assertTrue({t for t, _ in got} & {"maltego.Domain", "maltego.Phrase"} and all(v for _, v in got), got)
        self.assertTrue(all(e.find("AdditionalFields/Field[@Name='link#maltego.link.label']") is not None for e in x.iter("Entity")))
        self.assertTrue(any("Shodan" in (u.text or "") and u.get("MessageType") == "Inform" for u in x.iter("UIMessage")))
        # the kind is found when it is left out, "free" picks the free steps, and a URL carries its address in a field of its own
        ents, notes = m.work(URL, "", "free", port=port, key=self.key)
        self.assertTrue(notes and not any(level == "FatalError" for level, _ in notes))
        self.assertIn('Name="url"', m.entity("url", "http://a.example/x?y=1&z=<2>", "leads to"))
        ElementTree.fromstring(m.answer([m.entity("url", "http://a.example/x?y=1&z=<2>", 'says "hi"')], [("Inform", "a < b & c")]))
        # a wrong key, a missing desk and an unreadable value all end as a note that Maltego can show
        self.assertEqual(m.work(IP, "ip", "PARTS", port=port, key="wrong")[1][0][0], "PartialError")
        self.assertEqual(m.work(IP, "ip", "PARTS", port=1, key="x")[1][0][0], "FatalError")
        self.assertEqual(m.work("nothing to see", "", "PARTS", port=port, key=self.key)[1][0][0], "PartialError")
        # a viewer may not run steps
        self.assertIn("role", m.work(IP, "ip", "PARTS", port=port, key=self.keys["viewer"])[1][0][1])

    def test_the_employees_ask_attached_tools_in_a_case_run_but_keep_personal_details_back(self):
        before = len(self.out.seen)
        rows = self.call("/api/run", {"text": STORY, "tools": True, "mode": "fast", "ai": False, "keep": False})[1]
        r = rows[-1]["report"]
        said = [f for f in r["findings"] if f["data"].get("tool")]
        self.assertTrue(said and all(f["type"] == "claim" and f["grade"] in ("possible", "probable") for f in said))
        self.assertTrue(any(f["grade"] == "probable" and f["data"]["agree"] >= 2 for f in said))
        self.assertTrue(r["outside"]["asked"] and "phone" in r["outside"]["kept_back"])
        sent = " ".join(x["url"] + x["body"] for x in self.out.seen[before:] if not any(h in x["url"] for h in ("misp.example", "opencti.example", "intelowl.example", "cortex.example"))).lower()
        for word in ("98765", "cbi.verify", "cbi.help", "123456789012", "rakesh", "arrest", "91234"):
            self.assertNotIn(word, sent)
        self.assertFalse(any("zap-crawl" in str(x) or "/spider/" in x["url"] for x in self.out.seen[before:]))
        for body in ({"live": True, "tools": True, "mode": "local"}, {"live": True, "mode": "fast"}, {"mode": "fast"}):      # a local run asks nobody, and without the word "tools" no tool is asked
            quiet = self.call("/api/run", {"text": STORY, "ai": False, "keep": False, **body})[1][-1]["report"]
            self.assertEqual((quiet["outside"]["asked"], [f for f in quiet["findings"] if f["data"].get("tool")]), ([], []), body)
        self.assertEqual(self.call("/api/run", {"text": STORY, "tools": True, "ai": False, "keep": False}, self.keys["viewer"])[0], 403)
        # what the person named as their own stays here, the other side is asked about
        before = len(self.out.seen)
        self.call("/api/run", {"text": "My own shop is myshop-own.example.org on 198.51.100.77. The caller sent http://cbi-verify.top/login.", "own": ["myshop-own.example.org", "198.51.100.77"], "tools": True, "mode": "fast", "ai": False, "keep": False})
        sent = " ".join(x["url"] + x["body"] for x in self.out.seen[before:])
        self.assertTrue("cbi-verify" in sent and "myshop-own" not in sent and "198.51.100.77" not in sent)

    def test_keys_in_any_text_find_their_tool_and_are_attached_and_tested(self):
        text = ("WHOISXML_API_KEY=at_Zx81kd92LLq0aa71bbcQQ12\nHi, welcome to IPinfo. Your IPinfo token is 4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a and it is active.\n"
                "ADMIN_TOKEN=Zq00MadeUpAdminTokenValue00Qz7w\nexport GROQ_API_KEY=" + "gsk_" + "1234567890abcdefghijABCDEFGHIJ1234567890abcdefgh\n"
                "one more: " + "AIza" + "SyA1234567890abcdefghijklmnopqrstuv\nMY_OTHER_KEY=Qq81kd92LLq0aa71bbc\nphone 919876543210123456\n")      # made-up keys, written in two parts so that no scanner takes them for real ones
        self.assertEqual(self.call("/api/tools/import", {"text": text}, self.keys["investigator"])[0], 403)
        code, raw = self.call("/api/tools/import", {"text": text}, raw=True)
        d = json.loads(raw)
        got = {r["tool"]: r for r in d["found"] if r["tool"]}
        self.assertEqual(set(got), {"whoisxml", "ipinfo", "groq"})
        self.assertTrue(got["ipinfo"]["hint"] == "ends in 6f5a" and got["whoisxml"]["have"])
        unsure = [r for r in d["found"] if not r["tool"]]
        self.assertEqual([[o["id"] for o in r["options"]] for r in unsure], [["gemini", "safebrowsing"], []])      # the person has to say whose these are
        for secret in ("Zx81kd92", "4f3a2b1c", "Zq00Made", "gsk_1234", "AIzaSyA1", "Qq81kd92"):                    # the answer names no key, and this project's own token is no API key
            self.assertNotIn(secret, raw)
        self.assertNotIn("Qz7w", raw)
        # nothing was attached by looking
        self.assertFalse({x["id"]: x for x in self.call("/api/tools")[1]["tools"]}["groq"]["has_key"])
        n = next(r["n"] for r in unsure if r["options"])
        code, rows = self.call("/api/tools/import", {"text": text, "dry": False, "pick": {str(n): "gemini", str(got["groq"]["n"]): ""}})
        self.assertEqual(sorted(t["id"] for t in rows[0]["tools"]), ["gemini", "ipinfo", "whoisxml"])              # groq was left out by the person, the unnamed key by nobody's choice
        checks = [r for r in rows if r["type"] == "check"]
        self.assertEqual({c["id"] for c in checks}, {"ipinfo", "whoisxml"})
        self.assertTrue(all(isinstance(c["ms"], int) and c["done"] <= c["of"] == 2 for c in checks))
        after = {x["id"]: x for x in rows[-1]["state"]["tools"]}
        self.assertTrue(after["gemini"]["has_key"] and not after["groq"]["has_key"] and after["ipinfo"]["hint"] == "ends in 6f5a" and after["ipinfo"]["test"]["at"])
        self.assertNotIn("4f3a2b1c", json.dumps(rows) + json.dumps(self.call("/api/log")[1]))
        for name in ("whoisxml", "ipinfo"):
            self.call("/api/tools/attach", {"id": name, "fields": {"key": KEYS[name]}})
        self.call("/api/tools/detach", {"id": "gemini"})
        # a text that names a tool beside a key of another line, or common words, attaches nothing wrong
        odd = tools.detect("Shodan is great.\nSHODAN_API_KEY=AbCdEf0123456789AbCdEf0123456789\nVT_API_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef\nWe put it all together: Zz91kd92LLq0aa71bbcQQ12\nhttps://example.com/reset?token=abcdefghijklmnop1234567890\n")
        self.assertEqual([(r["tool"], r["length"]) for r in odd], [("shodan", 32), ("virustotal", 64)])

    def test_one_tap_tests_every_usable_tool_and_says_how_long_each_took(self):
        self.assertEqual(self.call("/api/tools/check", {}, self.keys["investigator"])[0], 403)
        code, rows = self.call("/api/tools/check", {"ids": ["internetdb", "greynoise", "crtsh", "zap-crawl"]})
        self.assertEqual((rows[0]["type"], rows[0]["of"]), ("plan", 3))                                            # the walk through a site of your own is never part of a test
        checks = [r for r in rows if r["type"] == "check"]
        self.assertEqual([c["done"] for c in checks], [1, 2, 3])
        self.assertTrue(all(c["ok"] and isinstance(c["ms"], int) and c["say"] for c in checks))
        end = rows[-1]
        self.assertEqual((end["type"], end["ok"], end["failed"]), ("done", 3, 0))
        t = {x["id"]: x for x in end["state"]["tools"]}
        self.assertTrue(t["internetdb"]["test"]["ok"] and t["internetdb"]["plan"] == "Needs no key." and "paid" in t["hibp"]["plan"] and "free account" in t["shodan"]["plan"])
        self.assertIn("ms", self.call("/api/tools/test", {"id": "internetdb"})[1])
        st = self.call("/api/status")[1]
        self.assertTrue(st["tools"]["usable"] >= 3 and st["tools"]["answered"] >= 3 and st["employees"] == len(load()) and st["data"])
        self.assertEqual(self.call("/api/status", key=self.keys["viewer"])[1]["data"], "")                         # where the keys lie is not for everyone

    def test_every_step_and_every_run_says_how_long_it_took(self):
        _, r = self.run_("ip", IP, ["PARTS", "internetdb"])
        self.assertTrue(all(isinstance(x["ms"], int) and x["ms"] >= 0 for x in r.values()))
        rep = self.call("/api/run", {"text": STORY, "tools": True, "mode": "fast", "ai": False, "title": "timed"})[1][-1]["report"]
        t = rep["timing"]
        self.assertTrue(t["steps"] and abs(sum(x["seconds"] for x in t["steps"]) - t["seconds"]) < max(.5, t["seconds"] * .2), t)
        self.assertIn("The employees at work", [x["what"] for x in t["steps"]])
        self.assertTrue(t["tools"] and all(x["ms"] >= 0 and x["questions"] for x in t["tools"]))
        hist = self.call("/api/state")[1]["history"]
        self.assertTrue(hist and hist[0]["mode"] == "fast" and hist[0]["seconds"] == rep["seconds"] and hist[0]["tools"] > 0 and not hist[0]["ai"])
        self.assertTrue(self.call("/api/status")[1]["runs"]["last"][0]["title"] == "timed")
        from intel_engines.core.store import usual
        h = [{"mode": "fast", "ai": False, "live": False, "tools": 0, "seconds": x} for x in (2, 4, 30)] + [{"mode": "balanced", "ai": True, "live": False, "tools": 0, "seconds": 90}]
        self.assertEqual(usual(h, "fast"), {"seconds": 4, "runs": 3, "exact": True})
        self.assertEqual(usual(h, "everyone", ai=True), {"seconds": 90, "runs": 1, "exact": False})                # nothing like it yet: the nearest runs with an AI
        self.assertIsNone(usual([], "fast"))


class Rights(unittest.TestCase):
    def test_roles_only_grow(self):
        for a, b in zip(iam.ORDER, iam.ORDER[1:]):
            self.assertTrue(set(iam.ROLES[a]) < set(iam.ROLES[b]), (a, b))
        self.assertEqual(set(iam.ROLES["owner"]), set(iam.RIGHTS))

    def test_with_sign_in_switched_on_the_page_carries_no_key(self):
        os.environ["ENGINES_SIGN_IN"] = "1"
        try:
            st = Store(tempfile.mkdtemp())
            s = server.make(0, st, AI(env={"ENGINES_AI": "off"}))
            threading.Thread(target=s.serve_forever, daemon=True).start()
            page = urllib.request.urlopen(f"http://127.0.0.1:{s.server_address[1]}/").read().decode()
            self.assertNotIn((st.path / "token").read_text(), page)
            self.assertIn('name="engines-token" content=""', page)
            s.shutdown()
            s.server_close()
        finally:
            del os.environ["ENGINES_SIGN_IN"]

    def test_every_tool_that_runs_belongs_to_an_employee_that_exists(self):
        from intel_engines.core.registry import load
        codes = {e.code for e in load().values()}
        for t in tools.TOOLS:
            self.assertTrue(set(t.staff) <= codes, (t.id, set(t.staff) - codes))


if __name__ == "__main__":
    unittest.main()
