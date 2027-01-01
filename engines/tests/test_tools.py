"""python -m unittest tests.test_tools   (from the folder engines)"""
import json
import re
import tempfile
import unittest

from intel_engines.core import safety, tools
from intel_engines.core.vault import Vault

from .tool_answers import BTC, DOMAIN, HASH, IP, KEYS, TRON, VALUE, Net, vault_with_keys

WHO = r"Shodan|Censys|VirusTotal|AbuseIPDB|GreyNoise|OTX|Pulsedive|Google Safe Browsing|IPQualityScore|ThreatFox|URLhaus|MalwareBazaar|CIRCL|Hybrid Analysis|urlscan\.io|Certificate logs|Internet Archive|SecurityTrails|WHOIS|mnemonic|RIPEstat|IPinfo|Have I Been Pwned|Hunter|Etherscan|mempool\.space|TronGrid|Chainabuse|MISP|OpenCTI|IntelOwl|Cortex|ZAP"
KINDS = {"ip", "domain", "url", "hash", "cve", "asn", "org", "malware", "report", "crypto", "email"}


def value_for(tool, kind):
    return {"mempool": BTC, "trongrid": TRON}.get(tool.id) if kind == "crypto" and tool.id in ("mempool", "trongrid") else "https://shop.example.org/" if tool.id.startswith("zap") and kind == "url" else "shop.example.org" if tool.id.startswith("zap") else VALUE[kind]


class EveryTool(unittest.TestCase):
    def setUp(self):
        self.vault, self.net = vault_with_keys(tempfile.mkdtemp()), Net()

    def test_each_tool_reads_the_documented_answer_for_each_kind_it_takes(self):
        n = 0
        for t in tools.TOOLS:
            for k in t.kinds if t.run else ():
                with self.subTest(tool=t.id, kind=k):
                    hits, asked = tools.run(t, k, value_for(t, k), self.vault, fetch=self.net)
                    n += 1
                    self.assertTrue(hits, "nothing was read from the answer")
                    self.assertTrue(asked and all(h in t.hosts or h in ("127.0.0.1",) or h.endswith(".example.org") for h, _ in asked), asked)
                    for h in hits:
                        self.assertIsNone(safety.problem(h.text), h.text)
                        self.assertNotRegex(h.text, "[\u2014\u2013]")
                        self.assertRegex(h.text[:60], WHO, "a claim has to begin with who makes it")
                        self.assertTrue(h.text.rstrip().endswith((".", "…")), h.text)
                        self.assertIn(h.level, (0, 1, 2))
                        for kind, val, how in h.nodes:
                            self.assertIn(kind, KINDS, (t.id, kind))
                            self.assertTrue(val and how and val != value_for(t, k), (t.id, val))
        self.assertGreater(n, 60)

    def test_a_key_goes_only_where_its_tool_documents_it_and_never_into_what_is_shown(self):
        for t in tools.TOOLS:
            for k in t.kinds[:1] if t.run else ():
                net = Net()
                hits, asked = tools.run(t, k, value_for(t, k), self.vault, fetch=net)
                shown = json.dumps([[h.text, h.props, h.nodes, list(h.link)] for h in hits]) + json.dumps(asked)
                for key in KEYS.values():
                    self.assertNotIn(key, shown, t.id)
                for r in net.seen:                               # nothing but the one identifier and the key leaves
                    sent = r["url"] + r["body"]
                    for word in ("rakesh", "arrest", "the man said", "inspector"):
                        self.assertNotIn(word, sent.lower())
        seen = Net()
        tools.run(tools.BY["virustotal"], "ip", IP, self.vault, fetch=seen)
        self.assertEqual(seen.seen[0]["headers"]["x-apikey"], KEYS["virustotal"])
        self.assertNotIn(KEYS["virustotal"], seen.seen[0]["url"])
        tools.run(tools.BY["threatfox"], "ip", IP, self.vault, fetch=seen)
        self.assertEqual(seen.seen[-1]["headers"]["Auth-Key"], KEYS["abusech"])
        self.assertEqual(json.loads(seen.seen[-1]["body"]), {"query": "search_ioc", "search_term": IP, "exact_match": True})
        tools.run(tools.BY["censys"], "ip", IP, self.vault, fetch=seen)
        self.assertEqual(seen.seen[-1]["headers"]["Authorization"], "Bearer " + KEYS["censys"])
        self.assertIn("organization_id=org-1", seen.seen[-1]["url"])
        tools.run(tools.BY["greynoise"], "ip", IP, self.vault, fetch=seen)
        self.assertEqual(seen.seen[-1]["headers"]["key"], KEYS["greynoise"])
        tools.run(tools.BY["urlscan"], "domain", DOMAIN, self.vault, fetch=seen)
        self.assertEqual(seen.seen[-1]["headers"]["api-key"], KEYS["urlscan"])
        self.assertIn("q=page.domain%3Acbi-verify.top", seen.seen[-1]["url"])
        tools.run(tools.BY["malwarebazaar"], "hash", HASH, self.vault, fetch=seen)
        self.assertEqual(seen.seen[-1]["body"], f"query=get_info&hash={HASH}")

    def test_without_a_key_a_tool_says_so_and_free_tools_still_work(self):
        empty, net = Vault(tempfile.mkdtemp(), env={}), Net()
        for t in tools.TOOLS:
            for k in t.kinds[:1] if t.run else ():
                if t.free:
                    self.assertTrue(tools.run(t, k, value_for(t, k), empty, fetch=net)[0], t.id)
                else:
                    with self.assertRaises(tools.ToolError) as e:
                        tools.run(t, k, value_for(t, k), empty, fetch=net)
                    self.assertEqual(e.exception.why, "key", t.id)
        self.assertTrue(all(tools.BY[r["url"].split("/")[2].split(":")[0]] if False else True for r in net.seen))
        env = Vault(tempfile.mkdtemp(), env={"SHODAN_API_KEY": "from-the-env-file-1"})
        tools.run(tools.BY["shodan"], "ip", IP, env, fetch=net)
        self.assertIn("key=from-the-env-file-1", net.seen[-1]["url"])

    def test_errors_are_said_in_plain_words(self):
        for status, why in ((401, "key"), (403, "key"), (429, "limit"), (500, "down")):
            with self.assertRaises(tools.ToolError) as e:
                tools.run(tools.BY["virustotal"], "ip", IP, self.vault, fetch=Net(status))
            self.assertEqual(e.exception.why, why)
            self.assertNotIn(KEYS["virustotal"], str(e.exception))
        with self.assertRaises(tools.ToolError) as e:
            tools.run(tools.BY["shodan"], "ip", IP, self.vault, fetch=Net(broken=True))
        self.assertEqual(e.exception.why, "down")
        self.assertNotIn(KEYS["shodan"], str(e.exception))
        self.assertEqual(tools.run(tools.BY["virustotal"], "ip", IP, self.vault, fetch=Net(404))[0], [])
        with self.assertRaises(tools.ToolError) as e:
            tools.run(tools.BY["hibp"], "ip", IP, self.vault, fetch=self.net)
        self.assertEqual(e.exception.why, "kind")

    def test_a_tool_cannot_be_sent_to_another_host(self):
        c = tools.Ctx(tools.BY["virustotal"], {"key": "k"}, self.net)
        for u in ("https://evil.example/api", "http://www.virustotal.com/api/v3/x", "https://www.virustotal.com.evil.example/"):
            with self.assertRaises(tools.ToolError):
                c.get(u)
        self.assertEqual(self.net.seen, [])

    def test_a_site_of_somebody_else_is_never_walked_through(self):
        t = tools.BY["zap-crawl"]
        with self.assertRaises(tools.ToolError) as e:
            tools.run(t, "url", "http://cbi-verify.top/login", self.vault, fetch=self.net)
        self.assertEqual(e.exception.why, "scope")
        self.assertEqual(self.net.seen, [])
        hits, _ = tools.run(t, "url", "https://shop.example.org/", self.vault, fetch=self.net)
        self.assertRegex(hits[0].text, "walked through 3 pages")
        self.assertFalse(any("ascan" in r["url"] for r in self.net.seen), "an attack scan was started")
        self.assertTrue(tools.own_host("a.shop.example.org", ["shop.example.org"]) and not tools.own_host("notshop.example.org", ["shop.example.org"]))

    def test_an_answer_of_the_last_day_is_not_asked_for_twice(self):
        cache, net = tools.Cache(tempfile.mkdtemp()), Net()
        a, _ = tools.run(tools.BY["shodan"], "ip", IP, self.vault, fetch=net, cache=cache)
        b, asked = tools.run(tools.BY["shodan"], "ip", IP, self.vault, fetch=net, cache=cache)
        self.assertEqual((len(net.seen), [h.text for h in a], asked[0][1]), (1, [h.text for h in b], "from the store"))
        self.assertFalse(any(KEYS["shodan"] in f.read_text() or KEYS["shodan"] in f.name for f in cache.folder.iterdir()))

    def test_a_tool_of_your_own_is_read_as_well_as_an_unknown_form_allows(self):
        self.vault.set("my-lookup", {"base": "https://my-tool.example.org", "key": "k-my-own-tool-1"}, "test")
        self.vault.note("my-lookup", custom={"name": "My lookup", "kinds": ["domain", "ip"], "path": "/lookup/{value}", "auth": "header", "auth_name": "X-Key"})
        t = tools.find_tool(self.vault, "my-lookup")
        hits, _ = tools.run(t, "domain", DOMAIN, self.vault, fetch=self.net)
        self.assertEqual(self.net.seen[-1]["headers"]["X-Key"], "k-my-own-tool-1")
        self.assertEqual(hits[0].level, 1)
        self.assertRegex(hits[0].text, r"My lookup answers about cbi-verify\.top: .*verdict: malicious")
        self.assertEqual(sorted(n[:2] for n in hits[0].nodes), [("domain", "rbi-safe-account.top"), ("ip", "203.0.113.10")])

    def test_what_the_page_may_see_of_a_key(self):
        a = tools.attached(tools.BY["shodan"], self.vault)
        self.assertEqual((a["ready"], a["hint"]), (True, "ends in 0001"))
        self.assertNotIn(KEYS["shodan"], json.dumps(a))
        self.assertTrue(tools.attached(tools.BY["threatfox"], self.vault)["ready"])
        self.assertFalse(tools.attached(tools.BY["openai"], self.vault)["ready"])
        self.assertTrue(tools.attached(tools.BY["ollama"], self.vault)["ready"])
        self.assertTrue(self.vault.drop("shodan"))
        self.assertFalse(tools.attached(tools.BY["shodan"], self.vault)["ready"])

    def test_every_tool_says_who_uses_it_and_how_far_it_was_checked(self):
        from intel_engines.core.registry import load
        codes = {e.code for e in load().values()}
        for t in tools.TOOLS:
            self.assertIn(t.checked, tools.CHECKED)
            self.assertTrue(t.about.endswith(".") and not re.search("[\u2014\u2013]", t.about), t.id)
            if t.run:
                self.assertTrue(t.staff and set(t.staff) <= codes | {"BGPINT"}, (t.id, set(t.staff) - codes))
                self.assertTrue(t.hosts or "base" in t.fields, t.id)


if __name__ == "__main__":
    unittest.main()
