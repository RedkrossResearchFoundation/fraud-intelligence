"""The list of employees: the 140 as they were given (number, title, meaning) and the seven added from the wider catalogue."""
import json
from functools import lru_cache
from pathlib import Path


@lru_cache
def listed():
    return {x["no"]: x for x in json.loads((Path(__file__).parent / "data" / "list.json").read_text("utf-8"))}
