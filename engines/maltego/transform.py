#!/usr/bin/env python3
"""A local transform for Maltego: one detail goes to the AI employees on this computer, and what they find comes back as entities.

Maltego starts this file by itself, with the value of the chosen entity as the last words:

    python transform.py --kind domain --run free   example.org   "fqdn=example.org"

  --kind   what the value is: domain, ip, url, email, phone, hash, crypto, asn, handle ... Left out: the desk finds the kind.
  --run    which steps to run, with commas: PARTS (take it apart), TEAM (the whole team), the code of one employee (DNS, WEBINT ...),
           the id of a tool (internetdb, shodan, virustotal ...), or one of two words:
             free   code, team and every free tool        all   the same, and every tool you attached (counts against its limit of the day)
  --live   also ask the public sources that the employees know

It needs the desk to be running (start.bat or start.sh) and reads its key from engines/.local/token. Only this computer is asked.
Standard library only, so any Python 3.8 or newer can run it. See README.md in this folder for the setup in Maltego."""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

TYPES = {"domain": "maltego.Domain", "ip": "maltego.IPv4Address", "email": "maltego.EmailAddress", "phone": "maltego.PhoneNumber", "url": "maltego.URL", "hash": "maltego.Hash",
         "asn": "maltego.AS", "org": "maltego.Company", "handle": "maltego.Alias", "alias": "maltego.Alias"}


def desk(path, body=None, port=None, key=None):
    port = port or int(os.environ.get("ENGINES_PORT") or 8140)
    key = key or os.environ.get("ENGINES_TOKEN") or (Path(__file__).resolve().parents[1] / ".local" / "token").read_text().strip()
    r = urllib.request.Request(f"http://127.0.0.1:{port}{path}", json.dumps(body).encode() if body is not None else None, {"X-Engines-Token": key, "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=300) as x:
        return [json.loads(ln) for ln in x.read().decode("utf-8", "replace").splitlines() if ln.strip()]


def entity(kind, value, how):
    t = TYPES.get(kind, "maltego.Phrase")
    more = f'<Field Name="link#maltego.link.label" DisplayName="Label" MatchingRule="loose">{escape(how)}</Field>'
    if kind == "url":                                    # Maltego keeps the address of a URL entity in a field of its own
        more += f'<Field Name="url" DisplayName="URL" MatchingRule="strict">{escape(value)}</Field><Field Name="short-title" DisplayName="Title" MatchingRule="loose">{escape(value[:60])}</Field>'
    if t == "maltego.Phrase":
        more += f'<Field Name="kind" DisplayName="Kind" MatchingRule="loose">{escape(kind)}</Field>'
    return f"<Entity Type={quoteattr(t)}><Value>{escape(value)}</Value><Weight>100</Weight><AdditionalFields>{more}</AdditionalFields></Entity>"


def answer(entities, notes):
    said = "".join(f"<UIMessage MessageType={quoteattr(level)}>{escape(text[:900])}</UIMessage>" for level, text in notes[:40])
    return f"<MaltegoMessage><MaltegoTransformResponseMessage><Entities>{''.join(entities)}</Entities><UIMessages>{said}</UIMessages></MaltegoTransformResponseMessage></MaltegoMessage>"


def work(value, kind="", run="PARTS,TEAM", live=False, port=None, key=None):
    """Returns (entities, notes). Every fault ends as a note, so Maltego always gets an answer it can read."""
    try:
        if not kind:
            found = desk("/api/add", {"text": value}, port, key)[0]["nodes"]
            if not found:
                return [], [("PartialError", "The desk found no number, link, address or wallet in this value. Give --kind in the transform's parameters.")]
            kind, value = found[0]["kind"], found[0]["value"]
        steps = [s.strip() for s in run.split(",") if s.strip()]
        if steps and steps[0].lower() in ("free", "all"):
            ways = desk(f"/api/ways?kind={kind}", None, port, key)[0]["ways"]
            steps = [w["id"] for w in ways if w["ready"] and w.get("allowed", True) and not w.get("own_only") and (w["type"] == "code" or w["type"] == "tool" and (steps[0].lower() == "all" or w["free"]))]
        rows = desk("/api/transform", {"kind": kind, "value": value, "run": steps, "live": bool(live)}, port, key)
    except urllib.error.HTTPError as e:
        try:
            why = json.loads(e.read().decode()).get("error")
        except ValueError:
            why = ""
        return [], [("PartialError", why or f"The desk answered with an error ({e.code}).")]
    except (OSError, ValueError, KeyError) as e:
        return [], [("FatalError", f"The desk of the AI employees does not answer ({type(e).__name__}). Start it with start.bat or start.sh and leave that window open.")]
    entities, notes, seen = [], [], set()
    for r in rows:
        if r.get("type") != "result":
            continue
        if not r.get("ok"):
            notes.append(("PartialError", f"{r.get('name')}: {r.get('error')}"))
            continue
        for f in r.get("facts") or []:
            notes.append(("Inform", f"{r.get('name')}: {f.get('text')} ({f.get('type')}, {f.get('grade')})"))
        for n in r.get("nodes") or []:
            if (n["kind"], n["value"]) not in seen:
                seen.add((n["kind"], n["value"]))
                entities.append(entity(n["kind"], str(n["value"]), str(n.get("how") or "leads to")))
    if not entities and not notes:
        notes.append(("Inform", "Nothing was found about this value."))
    return entities, notes


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--kind", default="")
    p.add_argument("--run", default="PARTS,TEAM")
    p.add_argument("--live", action="store_true")
    p.add_argument("value")
    p.add_argument("fields", nargs="?", default="")        # Maltego sends the entity's fields here. They are not needed.
    a = p.parse_args(argv)
    out = answer(*work(a.value, a.kind, a.run, a.live))
    sys.stdout.buffer.write(out.encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
