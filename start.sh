#!/bin/sh
# One-step setup and start for Mac and Linux. Windows: double-click start.bat instead.
# This one window starts the site and the AI employees (the Python engines). start-engines.sh starts the employees alone.
# Free to run: no account, no key, no payment.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 or newer is needed. Install the LTS version from https://nodejs.org and run this again."
  exit 1
fi
major=$(node -p "process.versions.node.split('.')[0]")
if [ "$major" -lt 22 ]; then
  echo "Node.js 22 or newer is needed. This is $(node -v). Install the LTS version from https://nodejs.org and run this again."
  exit 1
fi
exec node scripts/setup.mjs "$@"
