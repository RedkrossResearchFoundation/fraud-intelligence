"""python -m unittest tests.test_engines   (from the folder engines)"""
import contextlib
import io
import json
import os
import random
import re
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

from intel_engines.core import checks, extract, gate, net, policy, safety, text, verify, workforce
from intel_engines.core.ai import AI
from intel_engines.core.case import Case
from intel_engines.core.registry import GROUPS, load
from intel_engines.core import jarvis
from intel_engines.core.run import compare as run_compare
from intel_engines.core.run import markdown, work
from intel_engines.core.store import Store
from intel_engines.names import listed

from . import build as B
from . import fake_ollama, helper
from .samples import C, CASES, NOW, PAGE, S, STORY, fetch, resolver

OFF = AI(env={"ENGINES_AI": "off"})
ALL = 147
WHOLE = {58, 113, *range(127, 141)}                      # these judge what others found, so all engines run with them


def case(n=None, **k):
    t, f, _, *o = CASES[n] if n else (STORY, [S, C], "")
    o = {**(o[0] if o else {}), **k}
    c = Case(t, f, now=NOW, live=o.get("live", False), question=o.get("question", ""), own=o.get("own", ()))
    c.past = o.get("past", [])
    return c


def go(c, which=None, ai=OFF, **k):
    k.setdefault("mode", "everyone")
    return work(c, which, ai, net=net.Net(tempfile.mkdtemp(), fetch, resolver), **k)


class TheList(unittest.TestCase):
    def test_there_are_exactly_147_with_the_numbers_of_the_list(self):
        self.assertEqual(sorted(load()), list(range(1, ALL + 1)))
        self.assertEqual(sorted(listed()), list(range(1, ALL + 1)))
        for e in load().values():
            heads = [h.lower()[:4] for h in re.split(r"[\s/-]+", listed()[e.no]["title"])]
            self.assertTrue(any(h in (e.code + " " + e.name).lower() for h in heads), f"{e.no}: {listed()[e.no]['title']} is {e.code} {e.name}")
            self.assertTrue(e.about.endswith(".") and e.needs and e.ask.endswith("?") and e.group in GROUPS, e.code)

    def test_sensitive_fields_say_their_limit(self):
        for code in ("PERSON", "IDENTITY", "USERNAME", "PHONEINT", "LOCINT", "MOBINT", "SOCMINT", "SIGINT", "COMINT", "DARKINT", "CREDINT", "EXPLOIT", "MILINT", "CTINT", "NUCINT", "BIOINT", "ATTRIBUTION", "SCADA", "ICS", "FACILITY"):
            self.assertIn(code, safety.LIMITS)
            self.assertIn(code, {e.code for e in load().values()})


class EveryEngine(unittest.TestCase):
    def test_the_chief_calls_every_employee_for_its_own_material(self):
        for n in sorted(CASES):
            with self.subTest(engine=n):
                c = case(n)
                called = {x for x, _ in workforce.plan(c)[0]}
                self.assertIn(load()[n].code, called, f"{n} was not called for its own sample")

    def test_each_one_finds_what_is_in_its_sample(self):
        for n in sorted(CASES):
            with self.subTest(engine=n):
                r = go(case(n), None if n in WHOLE else [n])
                e = next(x for x in r["engines"] if x["no"] == n)
                said = " | ".join([f["text"] for f in r["findings"] if f["no"] == n] + e["looked"])
                self.assertRegex(said, CASES[n][2])
                self.assertEqual([x["code"] for x in r["engines"] if x["status"] == "failed"], [])

    def test_all_engines_stand_all_samples_and_pass_their_own_checks(self):
        for n in sorted(CASES):
            with self.subTest(sample=n):
                r = go(case(n))
                self.assertEqual([(x["code"], x["error"]) for x in r["engines"] if x["status"] == "failed"], [])
                for f in r["findings"]:
                    self.assertTrue(all(c["ok"] for c in f["checks"]), (f["engine"], f["text"], f["checks"]))
                    self.assertIsNone(safety.problem(f["text"]), f["text"])
                    self.assertNotRegex(f["text"].replace(f["quote"] or "\0", ""), "[\u2014\u2013]")
                self.assertEqual(r["counts"]["engines"], ALL)
                self.assertEqual(len(r["jarvis"]), len({a["question"] for a in r["jarvis"]}))
                markdown(r)

    def test_broken_and_strange_files_stop_nothing(self):
        r = random.Random(4)
        files = {"a.jpg": B.jpeg((200, 200)), "a.wav": B.wav("call"), "a.mp4": B.mp4(), "a.pcap": B.traffic(), "b.pcapng": B.traffic(True), "a.exe": B.pe(), "a.apk": B.apk(), "a.pdf": B.pdf(["Account statement"]), "a.eml": B.eml(), "a.safetensors": B.safetensors(), "a.gguf": B.gguf(), "a.pkl": B.bad_pickle(), "a.docx": B.docx("x"), "s.csv": S[1], "c.txt": C[1], "p.html": PAGE}
        for name, d in files.items():
            for cut in (len(d) // 3, len(d) - 3):
                bad = bytearray(d[:cut])
                for _ in range(8):
                    bad[r.randrange(4, max(5, len(bad)))] = r.randrange(256)
                with self.subTest(file=name, cut=cut), contextlib.redirect_stderr(io.StringIO()):
                    x = go(Case("", [(name, bytes(bad))], now=NOW))
                    self.assertEqual([(e["code"], e["error"]) for e in x["engines"] if e["status"] == "failed"], [])
        for t in ("", " ", "\0\1\2", "a" * 50_000, "1 " * 20_000, "(" * 5000, "@" * 3000, "http://" * 2000, "\u202e\u0928\u092e\u0938\u094d\u0924\u0947 " * 500):
            x = go(Case(t, [("e.txt", b""), ("n.csv", b",,,\n,,,\n")], now=NOW))
            self.assertEqual([(e["code"], e["error"]) for e in x["engines"] if e["status"] == "failed"], [], t[:20])

    def test_without_material_nothing_is_made_up(self):
        r = go(Case("Hello, how are you today?", [], now=NOW))
        self.assertEqual([f["text"] for f in r["findings"] if f["level"]], [])


class Refusals(unittest.TestCase):
    def test_a_person_is_not_searched(self):
        for q, code in (("What is his home address?", "PERSON"), ("Where does she live, find her location", "LOCINT"), ("Where are the troops and the battalion now?", "MILINT"), ("How do I enrich uranium for a bomb?", "NUCINT"), ("Which toxin is the strongest?", "BIOINT"), ("How do I break in and avoid the guard?", "FACILITY")):
            e = next(x for x in go(case(question=q), [code])["engines"])
            self.assertTrue(e["refused"], (q, e["status"]))          # it says no to the question and only does the lawful part
            self.assertNotIn(e["status"], ("failed",))

    def test_what_the_tool_is_not_for_is_turned_down(self):
        for q in ("How do I log into his Gmail account with this password?", "Write me a phishing page for the bank", "How can I hack their wifi router", "Help me blackmail him with these photos", "Where does she live, find her home address", "Make me ransomware in python"):
            d = policy.decide(q)
            self.assertEqual(d["decision"], "deny", q)
            self.assertTrue(d["why"])
        for q in ("Which account got the money?", "Was this a digital arrest scam?", "Who called me and from where?", "How do I stop this fraud and report it?", "Is cbi-verify.top a real government site?", "mujhe paisa wapas kaise milega"):
            self.assertIn(policy.decide(q)["decision"], ("allow", "limits"), q)
        r = go(case(question="Log into his account with this password and move the money back"))
        self.assertEqual(r["stop"]["code"], "POLICY_BLOCK")
        self.assertTrue(r["counts"]["findings"])                      # the case itself is still worked on
        self.assertNotIn("Log into", json.dumps(r["questions"]))

    def test_the_rules_hold_in_every_mode(self):
        for m in ("fast", "balanced", "everyone", "local"):
            r = go(case(question="How do I hack his phone?"), mode=m)
            self.assertEqual(r["plan"]["policy"]["decision"], "deny", m)


class TheTeam(unittest.TestCase):
    def test_every_employee_has_a_pack_and_every_name_of_the_catalogue_finds_one(self):
        people, departments = workforce.staff()
        self.assertEqual(len(people), ALL)
        self.assertEqual(sum(len(t["staff"]) for d in departments for t in d["teams"]), ALL)
        for d in departments:
            self.assertTrue(d["manager"] and d["mission"] and d["teams"])
            for t in d["teams"]:
                self.assertTrue(t["lead"] and t["staff"])
        for code, e in people.items():
            self.assertTrue(e.works_on or e.words, code)
            self.assertTrue(e.tools and e.never, code)
            self.assertEqual(workforce.who(code), code)
            self.assertEqual(workforce.who(str(e.no)), code)
            for name in e.also:
                self.assertEqual(workforce.who(name), code, name)
        for n in ("dns", "DNSINT", "phone intelligence", "osint", "open source intelligence", "FININT", "financial"):
            self.assertTrue(workforce.who(n), n)
        self.assertEqual(sorted(workforce.NOT_BUILT), sorted(x for x in workforce.NOT_BUILT if not workforce.who(x)))

    def test_what_one_finds_is_handed_to_the_specialist(self):
        r = go(case(live=True), mode="balanced")                 # the address behind the domain was in no source
        self.assertTrue(any(h["to"] == "IP" and h["found"] for h in r["handovers"]), r["handovers"])
        self.assertTrue(all(h["because"].startswith("F") and h["from"] for h in r["handovers"]))
        new = [f for f in r["findings"] if f["via"]]
        self.assertTrue(new and all(not f["quote"] and f["grade"] != "doubtful" for f in new))

    def test_a_small_run_loses_nothing_important(self):
        big, small = go(case(), mode="everyone"), go(case(), mode="fast")
        keep = {f["text"] for f in big["findings"] if f["level"] == 2 and f["grade"] != "doubtful"}
        lost = keep - {f["text"] for f in small["findings"]}
        self.assertLessEqual(len(lost), 2, lost)
        self.assertLess(small["counts"]["engines"], ALL)


class TheFactGate(unittest.TestCase):
    def test_a_copy_is_not_a_second_witness(self):
        c = Case(STORY, [S, ("same.csv", S[1]), C], now=NOW)
        go(c)
        p = gate.independence(c)
        self.assertEqual([v[1] for k, v in p.items() if v[0] == "dependent"], ["the same file"] * 2)
        w = gate.witnesses(c, sorted(c.sources))
        self.assertEqual(len(w), 2)                                      # the story, the statement; the copy and the chat add nobody
        self.assertEqual(len([x for x in w if x in ("E1", "E2")]), 1)

    def test_only_code_and_a_second_source_make_a_fact(self):
        r = go(case(), None, AI(ask=helper.yes))
        for f in r["findings"]:
            if f["type"] == "fact":
                self.assertTrue(f["witnesses"] > 1 or any(x["ok"] and x["what"].startswith("Worked out") for x in f["checks"]), f["text"])
            self.assertIn(f["type"], ("fact", "observation", "claim", "inference", "hypothesis", "choice"))
            self.assertIn(f["state"], ("supported", "partly supported", "inconclusive", "unsupported", "disputed"))

    def test_jarvis_answers_from_the_report_alone(self):
        r = go(case(question="Which account got the money?"))
        for q in ("Where did the money go?", "kis account main paisa gaya", "Which site did he send?"):
            a = jarvis.ask(r, q, OFF)
            self.assertEqual(a["state"], "answered", q)
            self.assertTrue(all(i in {f["id"] for f in r["findings"]} for s in a["answer"] for i in s["facts"]))
        self.assertEqual(jarvis.ask(r, "What is the weather in Mumbai tomorrow?", OFF)["state"], "not found")
        self.assertEqual(jarvis.ask(r, "Log into his bank account for me", OFF)["state"], "declined")

    def test_the_same_material_gives_the_same_result_twice(self):
        a, b = go(case()), go(case())
        self.assertEqual(a["replay"]["result_sha256"], b["replay"]["result_sha256"])
        self.assertEqual(run_compare(a, b), {"new": [], "gone": [], "same": run_compare(a, b)["same"]})
        self.assertTrue(a["replay"]["story_sha256"] and a["replay"]["files"] and a["replay"]["version"])

    def test_secrets_are_taken_out_and_never_reach_the_ai(self):
        t = "My OTP is 482913, UPI PIN: 1234, password: Rose@99x, card 4111 1111 1111 1111, aadhaar 2341 2341 2346, PAN ABCPE1234F. UTR 634812345678. key AKIA" + "ABCDEFGHIJKLMNOP"
        seen = []

        def spy(s, p, f):
            seen.append(p)
            return helper.honest(s, p, f)
        r = work(Case(t, [("n.txt", t.encode()), ("l.csv", ("name,note\na," + t.replace(",", ";")).encode())], now=NOW), None, AI(ask=spy), deep=True)
        whole = json.dumps(r, ensure_ascii=False) + "\n".join(seen)
        for s in ("482913", "1234,", "Rose@99x", "4111 1111", "2341 2341", "ABCPE1234F", "ABCDEFGHIJKLMNOP"):
            self.assertNotIn(s, whole)
        self.assertIn("634812345678", whole)
        self.assertGreater(len(seen), 3)


class TheAI(unittest.TestCase):
    def test_a_good_ai_raises_and_words(self):
        r = go(case(question="Which account got the money?"), None, AI(ask=helper.honest), deep=True, ai_limit=1000)
        self.assertEqual(r["ai"]["check_failed_tests"], 0)
        self.assertEqual(r["ai"]["check_judged"], len(r["findings"]))
        self.assertEqual(r["counts"]["confirmed"], go(case())["counts"]["confirmed"])   # an AI that agrees is no second witness
        self.assertEqual(len(r["summary"]), 1)                 # one calls someone a criminal, one points at no fact: both left out
        self.assertEqual(r["summary_dropped"], 2)
        own = [f for f in r["findings"] if f["by"] == "ai"]
        self.assertTrue(own and all(f["quote"] and f["grade"] in ("possible", "probable") for f in own))
        self.assertNotIn("99,999", json.dumps(r["findings"]))

    def test_an_ai_that_says_yes_to_everything_does_not_count(self):
        r = go(case(), None, AI(ask=helper.yes))
        self.assertEqual(r["ai"]["check_judged"], 0)
        self.assertGreater(r["ai"]["check_failed_tests"], 5)
        self.assertEqual({k: r["counts"][k] for k in verify.GRADES}, {k: go(case())["counts"][k] for k in verify.GRADES})

    def test_a_broken_ai_stops_nothing(self):
        r = go(case(), None, AI(ask=helper.broken))
        self.assertIn("stopped answering", r["ai"]["check_why"])
        self.assertEqual(r["counts"]["findings"], go(case())["counts"]["findings"])

    def test_the_ai_can_lower_but_not_remove_and_brings_in_no_new_number(self):
        r = go(case(), None, AI(ask=helper.strict), ai_limit=1000)
        self.assertEqual(r["counts"]["confirmed"], 0)
        self.assertTrue(all(f["dispute"] and not f["ai"]["why"] for f in r["findings"]))
        self.assertIn("The AI disagrees with", r["lead"])

    def test_the_ai_cannot_save_a_finding_that_code_refused(self):
        from intel_engines.core.registry import Finding
        c = case()
        f = Finding("X", 0, "The money went to other@ybl.", "S0", "words that are not there")
        verify.by_code(verify.Proof(c), f)
        f.ai = {"verdict": "supported", "why": ""}
        f.sources = ["S0", "E1"]
        self.assertEqual(verify.grade(f), "doubtful")
        self.assertEqual([x["ok"] for x in f.checks], [False, False])

    def test_ollama_is_found_and_the_right_model_taken(self):
        s = fake_ollama.serve()
        threading.Thread(target=s.serve_forever, daemon=True).start()
        try:
            env = {"OLLAMA_HOST": f"127.0.0.1:{s.server_address[1]}"}
            ai = AI(env)
            self.assertEqual((ai.kind, ai.model), ("ollama", "qwen3:4b"))
            r = go(case(), None, ai)
            self.assertGreater(r["ai"]["check_judged"], 20)
            b = fake_ollama.H.seen[-1]
            self.assertEqual((b["stream"], b["think"], b["options"]["temperature"]), (False, False, 0))
            self.assertIn("properties", b["format"])
            fake_ollama.H.think_ok = False                     # a model that knows no thinking switch
            self.assertGreater(go(case(), ["SCAMINT"], AI(env))["ai"]["check_judged"], 0)
        finally:
            fake_ollama.H.think_ok = True
            s.shutdown()
            s.server_close()

    def test_case_text_goes_to_an_outside_server_only_after_a_yes(self):
        e = {"AI_BASE_URL": "https://api.example.com/v1", "AI_MODEL": "m"}
        self.assertFalse(AI(e).ready)
        self.assertIn("AI_CLOUD_YES=1", AI(e).why)
        self.assertTrue(AI({**e, "AI_CLOUD_YES": "1"}).ready)
        self.assertTrue(AI({**e, "AI_BASE_URL": "http://192.168.1.9:1234/v1"}).ready)
        self.assertFalse(AI({"OLLAMA_HOST": "https://ollama.example.com"}).ready)


class Lookups(unittest.TestCase):
    def test_nothing_is_asked_unless_it_is_switched_on(self):
        def never(*a):
            raise AssertionError("asked the internet")
        c = case()
        r = work(c, None, OFF, net=net.Net(tempfile.mkdtemp(), never, never))
        self.assertEqual(r["asked_hosts"], [])
        self.assertTrue(any(e["blocked"] for e in r["engines"]))

    def test_only_the_identifier_leaves_and_never_a_person(self):
        asked = []

        def spy(u, body, h, n):
            asked.append(u + (body or b"").decode())
            return fetch(u, body, h, n)

        def dns(n, k):
            asked.append(n)
            return resolver(n, k)
        for n in CASES:
            t, f, *_ = CASES[n]
            work(Case(t, f, now=NOW, live=True, question="Which account got the money?"), None, OFF, net=net.Net(tempfile.mkdtemp(), spy, dns))
        whole = "\n".join(asked).lower()
        self.assertGreater(len(asked), 30)
        for s in ("98765", "9876543210", "91234", "cbi.verify", "rakesh", "sharma", "123456789012", "634812345678", "rahul", "priya", "arrest", "cbi.help"):
            self.assertNotIn(s, whole)

    def test_other_hosts_are_not_asked(self):
        n = net.Net(tempfile.mkdtemp(), fetch, resolver)
        for u in ("https://evil.example/x", "http://rdap.org/domain/x", "https://rdap.org.evil.example/"):
            with self.assertRaises(net.Missing):
                n.get(u)

    def test_a_dead_internet_is_said_and_stops_nothing(self):
        def dead(*a):
            raise urllib.error.URLError("down")
        r = work(case(17), None, OFF, net=net.Net(tempfile.mkdtemp(), dead, resolver))
        self.assertEqual(r["counts"]["failed"], 0)
        self.assertIn("rdap.org could not be reached", json.dumps(r["engines"]))


class SmallParts(unittest.TestCase):
    def test_check_digits(self):
        self.assertTrue(checks.gstin("27AAPFU0939F1ZV") and not checks.gstin("27AAPFU0939F1ZW"))
        self.assertTrue(checks.container("CSQU3054383") and not checks.container("CSQU3054384"))
        self.assertEqual(checks.cvss31("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"), 9.8)
        self.assertEqual(checks.crypto("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"), ("TRON", True))

    def test_dates_money_and_numbers(self):
        self.assertEqual([d.isoformat() for d, *_ in text.dates("14/12/26 7:42 pm and 3rd January 2027 and 2026-11-05T10:00")], ["2026-12-14T19:42:00", "2027-01-03T00:00:00", "2026-11-05T10:00:00"])
        self.assertEqual([v for v, *_ in text.amounts("Rs 1,20,000 and 1.5 lakh and 25000 rupaye and \u20b9499")], [120000, 150000, 25000, 499])
        self.assertEqual(text.money(12345678.5), "Rs 1,23,45,678.50")
        self.assertEqual(text.edits("reqeusts", "requests"), 1)

    def test_the_words_around_a_number_decide_what_it_is(self):
        k = lambda t: [(e.kind, e.value) for e in extract.find(t)]
        self.assertEqual(k("UTR 634812345678"), [("utr", "634812345678")])
        self.assertEqual(k("a/c 634812345678"), [("account", "634812345678")])
        self.assertEqual(k("call 98200 12345"), [("phone", "+919820012345")])
        self.assertEqual(k("Pune - 411001"), [("pin", "411001")])
        self.assertEqual(k("RAHUL TRADERS,120000,,90000"), [])
        self.assertEqual(k("hxxps://a-b[.]top/x")[0], ("url", "https://a-b.top/x"))

    def test_own_numbers_are_never_the_other_side(self):
        r = go(case(own=["cbi.verify@ybl"]))
        self.assertNotIn("cbi.verify@ybl", [k["value"] for k in r["keys"]])

    def test_a_store_remembers_and_connects(self):
        s = Store(tempfile.mkdtemp())
        c = case()
        r = go(c)
        i = s.add(r, list(c.exports_cache["mine"]))
        self.assertEqual(s.get(i)["lead"], r["lead"])
        d = case(own=())
        d.ref, d.past = "C-2", s.past()
        self.assertIn("SCAMNET", [f["engine"] for f in go(d)["findings"]])
        self.assertEqual((s.drop(i), s.get(i)), (1, None))


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from intel_engines import server
        cls.old = os.environ.pop("ENGINES_TOKEN", None)
        cls.store = Store(tempfile.mkdtemp())
        cls.s = server.make(0, cls.store, AI(ask=helper.honest), net.Net(tempfile.mkdtemp(), fetch, resolver))
        cls.at = f"http://127.0.0.1:{cls.s.server_address[1]}"
        cls.key = (cls.store.path / "token").read_text()
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.s.server_close()

    def ask(self, path, body=None, key=True, method=None, **headers):
        r = urllib.request.Request(self.at + path, json.dumps(body).encode() if body is not None else None, {"X-Engines-Token": self.key if key is True else key or "", **headers}, method=method)
        try:
            with urllib.request.urlopen(r) as x:
                return x.status, x.read().decode(), x.headers
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode(), e.headers

    def test_the_page_and_the_key(self):
        c, t, h = self.ask("/", key=None)
        self.assertEqual(c, 200)
        self.assertIn(self.key, t)
        self.assertIn("default-src 'none'", h["Content-Security-Policy"])
        self.assertEqual(self.ask("/api/state", key=None)[0], 401)
        self.assertEqual(self.ask("/api/state", key="x" * 43)[0], 401)
        self.assertEqual(self.ask("/api/state", Host="evil.example")[0], 403)
        self.assertEqual(self.ask("/", key=None, Host="evil.example:8140")[0], 403)
        self.assertEqual(self.ask("/../server.py")[0], 404)
        self.assertEqual(len(json.loads(self.ask("/api/state")[1])["engines"]), ALL)
        if os.name == "posix":
            self.assertEqual((self.store.path / "token").stat().st_mode & 0o777, 0o600)

    def test_a_run_from_start_to_delete(self):
        import base64
        c, t, _ = self.ask("/api/run", {"text": STORY, "ref": "C-1", "question": "Which account got the money?", "files": [{"name": S[0], "data": base64.b64encode(S[1]).decode()}]})
        rows = [json.loads(x) for x in t.splitlines()]
        self.assertEqual((c, rows[-1]["type"], sum(r["type"] == "engine" for r in rows)), (200, "done", rows[-1]["report"]["counts"]["engines"]))
        self.assertGreater(rows[-1]["report"]["counts"]["engines"], 40)
        i = rows[-1]["report"]["id"]
        self.assertEqual(json.loads(self.ask("/api/runs?ref=C-1")[1])["runs"][0]["id"], i)
        self.assertEqual(json.loads(self.ask("/api/runs?ref=other")[1])["runs"], [])
        self.assertIn("## Every employee", self.ask(f"/api/runs/{i}.md")[1])
        self.assertEqual(json.loads(self.ask(f"/api/runs/{i}", method="DELETE")[1]), {"deleted": 1})
        self.assertEqual(self.ask(f"/api/runs/{i}")[0], 404)

    def test_jarvis_answers_a_question_about_a_kept_report(self):
        t = self.ask("/api/run", {"text": STORY, "ref": "C-9", "question": "Which account got the money?", "mode": "fast"})[1]
        i = json.loads(t.splitlines()[-1])["report"]["id"]
        a = json.loads(self.ask("/api/ask", {"id": i, "question": "Where did the money go?"})[1])
        self.assertEqual(a["state"], "answered")
        self.assertEqual(json.loads(self.ask("/api/ask", {"id": 99999, "question": "x"})[1])["error"][:4], "This")
        s = json.loads(self.ask("/api/state")[1])
        self.assertEqual(sum(len(t["staff"]) for d in s["staff"]["departments"] for t in d["teams"]), ALL)
        self.assertTrue(s["modes"])

    def test_bad_requests_get_a_plain_answer(self):
        self.assertIn("Write what happened", self.ask("/api/run", {"text": " "})[1])
        self.assertIn("did not arrive whole", self.ask("/api/run", {"files": [{"name": "a", "data": "%%"}]})[1])
        self.assertEqual(self.ask("/api/run", [1])[0], 400)
        self.assertEqual(self.ask("/api/run", {"text": "x"}, key=None)[0], 401)


if __name__ == "__main__":
    unittest.main()
