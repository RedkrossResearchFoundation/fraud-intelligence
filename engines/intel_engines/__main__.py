"""Command line.

python -m intel_engines                        starts the page on this computer
python -m intel_engines list                   all engines
python -m intel_engines run story.txt a.csv    runs all engines over a story and files
      --engines FININT,EMAIL   only these      --question "..."    --own 9820012345,me@ybl
      --mode fast|balanced|everyone|verification|local      how deep the team goes
      --live   ask public sources              --deep   the AI also looks for things itself
      --no-ai  check by code only              --all    the AI checks every finding
      --out folder   where the report goes (default: report)
python -m intel_engines check                  what is installed and which AI answers"""
import argparse
import importlib.util
import json
import sys
from pathlib import Path

from .core.ai import AI
from .core.case import Case
from .core.registry import load
from .core.jarvis import ask
from .core.run import MODES, markdown, work
from .core.store import Store, now


def main(argv=None):
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(prog="intel_engines", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("do", nargs="?", default="serve", choices=["serve", "list", "run", "check"])
    p.add_argument("files", nargs="*")
    p.add_argument("--engines", default="")
    p.add_argument("--question", default="")
    p.add_argument("--own", default="")
    p.add_argument("--ref", default="")
    p.add_argument("--out", default="report")
    p.add_argument("--mode", default="balanced", choices=sorted(MODES))
    p.add_argument("--ask", default="")
    p.add_argument("--port", type=int)
    for f in ("live", "deep", "no-ai", "all", "no-browser"):
        p.add_argument("--" + f, action="store_true")
    a = p.parse_args(argv)
    if a.do == "serve":
        from .server import main as serve
        return serve(a.port, not a.no_browser)
    if a.do == "list":
        from .names import listed
        for e in load().values():
            print(f"{e.no:3}  {e.code:13} {listed()[e.no]['title']}: {e.about}{' (live lookups help)' if e.live else ''}")
        return 0
    if a.do == "check":
        from .server import LIBS
        for k, v in LIBS.items():
            print(f"{'here   ' if importlib.util.find_spec(k) else 'missing'}  {k} ({v})")
        ai = AI()
        print(f"AI: {ai.model + ', ' + ai.label if ai.ready else ai.why}")
        print(f"Engines: {len(load())}")
        return 0
    if not a.files:
        p.error("Name at least one file.")
    text, files = "", []
    for i, f in enumerate(a.files):
        d = Path(f).read_bytes()
        if i == 0 and f.lower().endswith((".txt", ".md")):
            text = d.decode("utf-8", "replace")
        else:
            files.append((Path(f).name, d))
    c = Case(text, files, own=[x for x in a.own.split(",") if x], live=a.live, now=now(), title=Path(a.files[0]).stem, question=a.question, ref=a.ref)
    s = Store()
    c.past = s.past()
    ai = AI({"ENGINES_AI": "off"}) if a.no_ai else AI()
    err = lambda x: sys.stderr.isatty() and print(f"\r{x['type']}: {x['done']} of {x['of']}   ", end="", file=sys.stderr, flush=True)
    r = work(c, [x for x in a.engines.split(",") if x], ai, mode=a.mode, deep=a.deep, ai_limit=1000 if a.all else None, step=err)
    if sys.stderr.isatty():
        print(file=sys.stderr)
    s.add(r, list(c.exports_cache.get("mine", {})))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.md").write_text(markdown(r), "utf-8")
    (out / "report.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), "utf-8")
    for n, t in r["exports"].items():
        (out / n).write_text(t, "utf-8")
    by = {f["id"]: f for f in r["findings"]}
    print(r["lead"] + "\n")
    for i in r["top"]:
        print(f"  {by[i]['grade']:9} {by[i]['engine']:13} {by[i]['text']}")
    print()
    for x in r["jarvis"][:4]:
        print(f"  {x['question']} {x['answer']}")
    if a.ask:
        x = ask(r, a.ask, ai)
        print(f"\n  {a.ask}\n  " + ("\n  ".join(f"{s['text']} ({', '.join(s['facts'])})" for s in x["answer"]) or x["note"]))
    print(f"\nThe whole report is in {out / 'report.md'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
