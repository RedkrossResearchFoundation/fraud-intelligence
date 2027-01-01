#!/bin/sh
# Starts the AI employees (the Python engines) alone, on Mac and Linux. Windows: double-click start-engines.bat instead.
# The first start makes a private folder for Python packages inside engines/ and installs them there. Nothing else on the computer is changed.
cd "$(dirname "$0")/engines" || exit 1
for p in python3.13 python3.12 python3.11 python3.10 python3 python; do
  if command -v "$p" >/dev/null 2>&1 && "$p" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then PY=$p; break; fi
done
if [ -z "$PY" ]; then
  echo "Python 3.10 or newer is needed. Install it from https://www.python.org/downloads/ and run this again."
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  echo "First start: preparing Python. This takes a minute."
  "$PY" -m venv .venv || { echo "The Python folder could not be made. On Debian or Ubuntu run: sudo apt install python3-venv"; rm -rf .venv; exit 1; }
fi
if ! cmp -s requirements.txt .venv/installed.txt; then
  if .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt; then cp requirements.txt .venv/installed.txt
  else echo "Some packages could not be installed. The engines start anyway and say what is missing."; fi
fi
exec .venv/bin/python -m intel_engines "$@"
