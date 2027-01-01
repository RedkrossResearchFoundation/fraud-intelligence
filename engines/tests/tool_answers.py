"""Stand-ins for the outside tools: answers in the form that each one documents, so that the readers can be tested without a key and
without the internet. Nothing here was sent by the real services."""
import json
import urllib.parse

IP, DOMAIN, URL, EMAIL, PHONE, ASN = "203.0.113.9", "cbi-verify.top", "http://cbi-verify.top/login", "cbi.help@gmail.com", "+919876543210", "AS64500"
HASH = "094fd325049b8a9cf6d3e5ef2a6d4cc6a567d7d49c35f8bb8dd9e3c6acf3d78d"
ETH, BTC, TRON = "0x52908400098527886e0f7030069857d2e4169ee7", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
OTHER = "0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae"
VALUE = {"ip": IP, "domain": DOMAIN, "url": URL, "email": EMAIL, "phone": PHONE, "asn": ASN, "hash": HASH, "crypto": ETH, "upi": "cbi.verify@ybl", "account": "123456789012"}
STATS = {"harmless": 60, "malicious": 7, "suspicious": 2, "undetected": 20, "timeout": 0}
ALERT = lambda name, risk, url, cwe: {"alert": name, "name": name, "risk": risk, "confidence": "Medium", "url": url, "param": "", "evidence": "", "cweid": str(cwe), "wascid": "15", "solution": "<p>Set the header on every page.</p>", "pluginId": "10038"}
# (a piece of the address, the answer). The first that fits is taken.
ANSWERS = [
    ("internetdb.shodan.io/", {"cpes": ["cpe:/a:f5:nginx:1.18.0"], "hostnames": ["mail.cbi-verify.top"], "ip": IP, "ports": [22, 80, 443, 3389], "tags": ["cloud", "self-signed"], "vulns": ["CVE-2021-23017"]}),
    ("api.shodan.io/dns/domain/", {"domain": DOMAIN, "subdomains": ["www", "pay", "mail"], "data": [{"subdomain": "", "type": "A", "value": IP}, {"subdomain": "pay", "type": "A", "value": "203.0.113.10"}]}),
    ("api.shodan.io/shodan/host/", {"ip_str": IP, "org": "Example Hosting Ltd", "isp": "Example Hosting", "asn": ASN, "country_name": "Netherlands", "country_code": "NL", "hostnames": [DOMAIN], "domains": [DOMAIN], "ports": [80, 443], "tags": ["cloud"], "vulns": ["CVE-2021-23017"], "last_update": "2026-12-20T10:00:00.000000"}),
    ("api.platform.censys.io/v3/global/asset/host/", {"result": {"resource": {"ip": IP, "location": {"country": "Netherlands"}, "autonomous_system": {"asn": 64500, "name": "EXAMPLE-HOSTING"}, "services": [{"port": 443, "protocol": "HTTP", "software": [{"vendor": "F5", "product": "nginx", "version": "1.18.0"}]}, {"port": 22, "protocol": "SSH"}], "dns": {"names": ["pay.cbi-verify.top"]}, "labels": [{"value": "LOGIN_PAGE"}]}}}),
    ("www.virustotal.com/api/v3/ip_addresses/203.0.113.9/resolutions", {"data": [{"attributes": {"date": 1765000000, "host_name": "pay.cbi-verify.top", "ip_address": IP, "resolver": "VirusTotal"}}, {"attributes": {"date": 1766000000, "host_name": "rbi-safe-account.top", "ip_address": IP}}], "meta": {"count": 2}}),
    ("www.virustotal.com/api/v3/domains/cbi-verify.top/resolutions", {"data": [{"attributes": {"date": 1765000000, "host_name": DOMAIN, "ip_address": IP}}], "meta": {"count": 1}}),
    ("www.virustotal.com/api/v3/ip_addresses/", {"data": {"type": "ip_address", "attributes": {"as_owner": "Example Hosting Ltd", "asn": 64500, "country": "NL", "last_analysis_stats": STATS, "reputation": -12}}}),
    ("www.virustotal.com/api/v3/domains/", {"data": {"type": "domain", "attributes": {"creation_date": 1796000000, "registrar": "Cheap Names Inc", "last_analysis_stats": STATS, "last_dns_records": [{"type": "A", "value": IP, "ttl": 300}]}}}),
    ("www.virustotal.com/api/v3/files/", {"data": {"type": "file", "attributes": {"meaningful_name": "KYC_update.apk", "type_description": "Android", "first_submission_date": 1765000000, "last_analysis_stats": STATS, "popular_threat_classification": {"suggested_threat_label": "trojan.smsspy/banker"}}}}),
    ("www.virustotal.com/api/v3/urls/", {"data": {"type": "url", "attributes": {"last_final_url": "http://rbi-safe-account.top/pay", "last_analysis_stats": STATS, "title": "CBI verification"}}}),
    ("api.abuseipdb.com/api/v2/check", {"data": {"ipAddress": IP, "abuseConfidenceScore": 87, "totalReports": 41, "numDistinctUsers": 12, "countryCode": "NL", "isp": "Example Hosting Ltd", "usageType": "Data Center/Web Hosting/Transit", "isTor": False, "lastReportedAt": "2026-12-20T08:00:00+00:00"}}),
    ("api.greynoise.io/v3/community/", {"ip": IP, "noise": True, "riot": False, "classification": "malicious", "name": "unknown", "link": "https://viz.greynoise.io/ip/203.0.113.9", "last_seen": "2026-12-18", "message": "Success"}),
    ("otx.alienvault.com/api/v1/indicators/", {"pulse_info": {"count": 2, "pulses": [{"name": "Digital arrest phishing kit, December 2026", "tags": ["phishing"], "malware_families": [{"display_name": "SpyNote"}], "adversary": ""}, {"name": "Fake CBI pages", "malware_families": [], "adversary": "Example Group"}]}}),
    ("pulsedive.com/api/info.php", {"indicator": DOMAIN, "risk": "high", "threats": [{"name": "Phishing kit"}], "feeds": []}),
    ("safebrowsing.googleapis.com/v4/threatMatches:find", {"matches": [{"threatType": "SOCIAL_ENGINEERING", "platformType": "ANY_PLATFORM", "threat": {"url": URL}}]}),
    ("ipqualityscore.com/api/json/phone/", {"success": True, "valid": True, "fraud_score": 90, "recent_abuse": True, "VOIP": True, "prepaid": False, "carrier": "Example Telecom", "line_type": "VOIP", "country": "IN"}),
    ("ipqualityscore.com/api/json/email/", {"success": True, "valid": True, "disposable": False, "fraud_score": 70, "recent_abuse": True, "leaked": True}),
    ("ipqualityscore.com/api/json/url/", {"success": True, "unsafe": True, "phishing": True, "malware": False, "suspicious": True, "risk_score": 95, "ip_address": IP}),
    ("ipqualityscore.com/api/json/ip/", {"success": True, "fraud_score": 88, "ISP": "Example Hosting Ltd", "proxy": True, "vpn": True, "tor": False, "recent_abuse": True}),
    ("threatfox-api.abuse.ch/api/v1/", {"query_status": "ok", "data": [{"id": "41", "ioc": "203.0.113.9:443", "threat_type": "botnet_cc", "threat_type_desc": "a control server of a botnet", "malware_printable": "SpyNote", "confidence_level": 75, "first_seen": "2026-12-10 08:00:00 UTC", "tags": ["apk"]}]}),
    ("urlhaus-api.abuse.ch/v1/url/", {"query_status": "ok", "urlhaus_reference": "https://urlhaus.abuse.ch/url/3481371/", "url_status": "online", "threat": "malware_download", "date_added": "2026-12-12 09:00:00 UTC", "payloads": [{"file_type": "apk", "signature": "SpyNote", "response_sha256": HASH}]}),
    ("urlhaus-api.abuse.ch/v1/host/", {"query_status": "ok", "url_count": "2", "urls": [{"url": "http://cbi-verify.top/kyc.apk", "url_status": "online", "threat": "malware_download"}, {"url": "http://cbi-verify.top/old.apk", "url_status": "offline"}]}),
    ("urlhaus-api.abuse.ch/v1/payload/", {"query_status": "ok", "signature": "SpyNote", "url_count": "1", "urls": [{"url": "http://cbi-verify.top/kyc.apk"}]}),
    ("mb-api.abuse.ch/api/v1/", {"query_status": "ok", "data": [{"sha256_hash": HASH, "file_name": "KYC_update.apk", "file_type": "apk", "signature": "SpyNote", "first_seen": "2026-12-11 10:00:00", "tags": ["apk", "signed"]}]}),
    ("hashlookup.circl.lu/lookup/", {"FileName": "./usr/bin/ls", "FileSize": "138208", "ProductCode": {"ProductName": "Ubuntu"}, "source": "NSRL"}),
    ("www.hybrid-analysis.com/api/v2/overview/", {"sha256": HASH, "verdict": "malicious", "threat_score": 100, "vx_family": "Trojan.SpyNote", "type": "Android"}),
    ("urlscan.io/api/v1/search", {"total": 3, "results": [{"_id": "9626f773-9ffb-4cfb-89d3-30b120fc8011", "task": {"time": "2026-12-15T10:00:00.000Z", "url": URL}, "page": {"domain": DOMAIN, "ip": IP, "asn": ASN, "country": "NL", "url": URL, "title": "CBI verification portal"}}, {"_id": "9626f773-9ffb-4cfb-89d3-30b120fc8012", "task": {"time": "2026-12-11T10:00:00.000Z", "url": URL}, "page": {"domain": "rbi-safe-account.top", "ip": "203.0.113.10"}}]}),
    ("crt.sh/", [{"name_value": "cbi-verify.top\nwww.cbi-verify.top", "not_before": "2024-03-02T00:00:00", "issuer_name": "C=US, O=Let's Encrypt"}, {"name_value": "pay.cbi-verify.top", "not_before": "2024-03-05T00:00:00"}]),
    ("web.archive.org/cdx/search/cdx", [["timestamp", "original"], ["20240310120000", "http://cbi-verify.top/"]]),
    ("api.securitytrails.com/v1/history/", {"records": [{"first_seen": "2024-03-02", "last_seen": "2026-12-20", "organizations": ["Example Hosting Ltd"], "values": [{"ip": IP}, {"ip": "203.0.113.10"}]}]}),
    ("www.whoisxmlapi.com/whoisserver/WhoisService", {"WhoisRecord": {"createdDate": "2024-03-01T10:00:00Z", "registrarName": "Cheap Names Inc", "estimatedDomainAge": 1000, "nameServers": {"hostNames": ["ns1.example-dns.com", "ns2.example-dns.com"]}, "registrant": {"name": "A Private Person", "organization": "Privacy Service"}}}),
    ("api.mnemonic.no/pdns/v3/203", {"responseCode": 200, "count": 2, "data": [{"rrtype": "a", "query": "pay.cbi-verify.top", "answer": IP, "firstSeenTimestamp": 1765000000000, "lastSeenTimestamp": 1766000000000}, {"rrtype": "a", "query": "rbi-safe-account.top", "answer": IP, "firstSeenTimestamp": 1765000000000}]}),
    ("api.mnemonic.no/pdns/v3/", {"responseCode": 200, "count": 1, "data": [{"rrtype": "a", "query": DOMAIN, "answer": IP, "firstSeenTimestamp": 1765000000000}]}),
    ("stat.ripe.net/data/as-overview/", {"data": {"resource": "64500", "holder": "EXAMPLE-HOSTING - Example Hosting Ltd", "announced": True}}),
    ("stat.ripe.net/data/prefix-overview/", {"data": {"resource": "203.0.113.0/24", "announced": True, "asns": [{"asn": 64500, "holder": "EXAMPLE-HOSTING - Example Hosting Ltd"}]}}),
    ("stat.ripe.net/data/abuse-contact-finder/", {"data": {"abuse_contacts": ["abuse@example-hosting.example"]}}),
    ("ipinfo.io/", {"ip": IP, "city": "Amsterdam", "region": "North Holland", "country": "NL", "org": "AS64500 Example Hosting Ltd", "privacy": {"vpn": True, "hosting": True}}),
    ("haveibeenpwned.com/api/v3/breachedaccount/", [{"Name": "ExampleShop", "Title": "Example Shop", "BreachDate": "2023-05-01", "PwnCount": 100000, "DataClasses": ["Email addresses", "Passwords", "Phone numbers"]}, {"Name": "OtherSite", "Title": "Other Site", "BreachDate": "2025-02-10", "DataClasses": ["Email addresses"]}]),
    ("api.hunter.io/v2/email-verifier", {"data": {"status": "webmail", "result": "risky", "score": 60, "disposable": False, "webmail": True, "gibberish": False}}),
    ("api.etherscan.io/v2/api?chainid=1&address=0x52908400098527886e0f7030069857d2e4169ee7&apikey=k-etherscan&module=account&action=balance", {"status": "1", "message": "OK", "result": "1500000000000000000"}),
    ("action=txlist", {"status": "1", "message": "OK", "result": [{"hash": "0x" + "a" * 64, "from": ETH, "to": OTHER, "value": "500000000000000000", "timeStamp": "1765000000"}]}),
    ("action=tokentx", {"status": "1", "message": "OK", "result": [{"from": OTHER, "to": ETH, "value": "25000000000", "tokenSymbol": "USDT", "tokenDecimal": "6", "timeStamp": "1765000000"}]}),
    ("mempool.space/api/address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq/txs", [{"txid": "b" * 64, "status": {"block_time": 1765000000}, "vin": [{"prevout": {"scriptpubkey_address": BTC, "value": 50000}}], "vout": [{"scriptpubkey_address": "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", "value": 40000}]}]),
    ("mempool.space/api/address/", {"address": BTC, "chain_stats": {"funded_txo_count": 3, "funded_txo_sum": 150000000, "spent_txo_count": 2, "spent_txo_sum": 100000000, "tx_count": 5}}),
    ("api.trongrid.io/v1/accounts/", {"success": True, "data": [{"transaction_id": "c" * 64, "token_info": {"symbol": "USDT", "decimals": 6}, "block_timestamp": 1765000000000, "from": "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7", "to": TRON, "value": "2500000000"}, {"transaction_id": "d" * 64, "token_info": {"symbol": "USDT", "decimals": 6}, "block_timestamp": 1765100000000, "from": TRON, "to": "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7", "value": "2400000000"}]}),
    ("api.chainabuse.com/v0/reports", [{"id": "1", "scamCategory": "PIG_BUTCHERING", "createdAt": "2026-12-01"}, {"id": "2", "scamCategory": "PHISHING"}]),
    ("/attributes/restSearch", {"response": {"Attribute": [{"id": "9", "event_id": "12", "type": "domain", "value": DOMAIN, "to_ids": True, "Event": {"id": "12", "info": "Digital arrest campaign, week 50"}}]}}),
    ("/graphql", {"data": {"stixCyberObservables": {"edges": [{"node": {"id": "x", "entity_type": "Domain-Name", "observable_value": DOMAIN, "x_opencti_score": 80}}]}}}),
    ("/api/analyze_observable", {"job_id": 7, "status": "accepted", "analyzers_running": ["Classic_DNS", "URLhaus"]}),
    ("/api/jobs/7", {"id": 7, "status": "reported_without_fails", "analyzer_reports": [{"name": "URLhaus", "status": "SUCCESS", "report": {"query_status": "ok", "threat": "malware_download", "host": DOMAIN, "blacklists": {"spamhaus_dbl": "abused_legit_malware"}}}, {"name": "Classic_DNS", "status": "SUCCESS", "report": {"observable": DOMAIN, "resolutions": [{"data": IP}]}}, {"name": "Broken", "status": "FAILED", "report": {}}]}),
    ("/api/analyzer/type/", [{"id": "a1", "name": "AbuseIPDB_1_0"}, {"id": "a2", "name": "MaxMind_GeoIP_4_0"}]),
    ("/api/analyzer/a1/run", {"id": "job9", "status": "Waiting"}),
    ("/api/job/job9/waitreport", {"status": "Success", "report": {"summary": {"taxonomies": [{"level": "malicious", "namespace": "AbuseIPDB", "predicate": "Score", "value": "87"}]}, "artifacts": [{"dataType": "domain", "data": "pay.cbi-verify.top"}]}}),
    ("/JSON/core/view/alerts/", {"alerts": [ALERT("Content Security Policy (CSP) Header Not Set", "Medium", "https://shop.example.org/", 693), ALERT("Content Security Policy (CSP) Header Not Set", "Medium", "https://shop.example.org/cart", 693), ALERT("SQL Injection", "High", "https://shop.example.org/item?id=1", 89), ALERT("Server Leaks Version Information", "Low", "https://shop.example.org/", 200)]}),
    ("/JSON/spider/action/scan/", {"scan": "0"}),
    ("/JSON/spider/view/status/", {"status": "100"}),
    ("/JSON/pscan/view/recordsToScan/", {"recordsToScan": "0"}),
    ("/JSON/spider/view/results/", {"results": ["https://shop.example.org/", "https://shop.example.org/cart", "https://shop.example.org/item?id=1"]}),
    ("my-tool.example.org/lookup/", {"query": DOMAIN, "verdict": "malicious", "risk_score": 91, "category": "phishing", "related": [{"domain": "rbi-safe-account.top", "ip": "203.0.113.10"}], "first_seen": "2026-12-01"}),
]
KEYS = {"shodan": "k-shodan-0000001", "censys": "k-censys-0000001", "virustotal": "k-virustotal-01", "abuseipdb": "k-abuseipdb-001", "greynoise": "k-greynoise-001", "otx": "k-otx-000000001", "pulsedive": "k-pulsedive-001", "safebrowsing": "k-safebrowse-01", "ipqs": "k-ipqs-00000001", "abusech": "k-abusech-00001", "hybrid": "k-hybrid-000001", "urlscan": "k-urlscan-00001", "securitytrails": "k-sectrails-001", "whoisxml": "k-whoisxml-0001", "ipinfo": "k-ipinfo-000001", "hibp": "k-hibp-00000001", "hunter": "k-hunter-000001", "etherscan": "k-etherscan", "trongrid": "k-trongrid-0001", "chainabuse": "k-chainabuse-01", "misp": "k-misp-00000001", "opencti": "k-opencti-00001", "intelowl": "k-intelowl-0001", "cortex": "k-cortex-000001", "zap": "k-zap-000000001"}
BASES = {"misp": "https://misp.example.org", "opencti": "https://opencti.example.org", "intelowl": "https://intelowl.example.org", "cortex": "https://cortex.example.org", "zap": "http://127.0.0.1:8080"}


class Net:
    """Answers like the services would, and keeps what was asked."""
    def __init__(self, status=None, broken=False):
        self.seen, self.status, self.broken = [], status, broken

    def __call__(self, method, url, headers, body):
        self.seen.append({"method": method, "url": url, "headers": headers, "body": (body or b"").decode()})
        if self.broken:
            raise OSError("no route to host")
        if self.status:
            return self.status, "{}"
        u = urllib.parse.urlsplit(url)
        where = f"{u.hostname}{u.path}?{u.query}"
        for piece, answer in ANSWERS:
            if piece in where:
                return 200, json.dumps(answer)
        return 404, "{}"


def vault_with_keys(folder):
    from intel_engines.core.vault import Vault
    v = Vault(folder, env={})
    for name, key in KEYS.items():
        v.set(name, {"key": key, **({"base": BASES[name]} if name in BASES else {}), **({"org": "org-1"} if name == "censys" else {}), **({"more": "AbuseIPDB_1_0"} if name == "cortex" else {}), **({"wait": "0"} if name in ("intelowl", "zap") else {})}, "test")
    v.setting("own", ["shop.example.org"])
    return v
