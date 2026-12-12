#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/model.py
export electron_config_cache="$PWD/.cache/electron" NODE_USE_ENV_PROXY=1
npm ci
node node_modules/electron/install.js
npm run build
