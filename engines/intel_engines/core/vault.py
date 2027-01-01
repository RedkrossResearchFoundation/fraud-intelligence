"""Keys of the attached tools, and the settings that go with them. They stay in one file on this computer.
The page never gets a key back: it sees only that one is there and its last four letters. Keys are never written into a report,
a log or the store of answers."""
import json
import os
import threading
import time
from pathlib import Path

from .store import HOME

LOCK = threading.Lock()


class Vault:
    def __init__(self, folder=None, env=None):
        self.file, self.env = Path(folder or HOME) / "keys.json", os.environ if env is None else env

    def _read(self):
        try:
            d = json.loads(self.file.read_text("utf-8"))
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    def _write(self, d):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.file.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)          # only this account may read it
        with os.fdopen(fd, "w", encoding="utf-8") as h:
            json.dump(d, h, ensure_ascii=False, indent=1)
        os.replace(tmp, self.file)

    def get(self, name, env_name=""):
        """The fields of one tool. A key in the environment (for example SHODAN_API_KEY in .env.local) counts when none was entered."""
        d = dict(self._read().get("tools", {}).get(name, {}).get("fields", {}))
        if not d.get("key") and env_name and self.env.get(env_name):
            d["key"] = self.env[env_name].strip()
        return d

    def set(self, name, fields, who=""):
        with LOCK:
            d = self._read()
            old = d.setdefault("tools", {}).get(name, {})
            keep = {k: v for k, v in old.get("fields", {}).items() if k not in fields}
            new = {k: str(v).strip()[:2000] for k, v in fields.items() if str(v).strip()}
            d["tools"][name] = {**old, "fields": {**keep, **new}, "at": time.strftime("%Y-%m-%d %H:%M"), "by": who}
            self._write(d)

    def drop(self, name):
        with LOCK:
            d = self._read()
            gone = d.get("tools", {}).pop(name, None)
            if d.get("use_ai") == name:
                d.pop("use_ai")
            self._write(d)
            return gone is not None

    def note(self, name, **more):
        """Things about a tool that are no secret: its limit a day, who may use it, a custom tool's description."""
        with LOCK:
            d = self._read()
            d.setdefault("tools", {}).setdefault(name, {"fields": {}}).update(more)
            self._write(d)

    def about(self, name):
        return {k: v for k, v in self._read().get("tools", {}).get(name, {}).items() if k != "fields"}

    def names(self):
        return list(self._read().get("tools", {}))

    def setting(self, name, value=None, default=None):
        """A setting for the whole desk: the sites that are your own, the AI in use."""
        if value is None:
            return self._read().get(name, default)
        with LOCK:
            d = self._read()
            d[name] = value
            self._write(d)
        return value

    @staticmethod
    def hint(key):
        """What the page may show of a key."""
        return "ends in " + key[-4:] if len(key) >= 12 else "is set"
