#!/usr/bin/env bash
# Container entry: install exact dependencies when the lockfile changed, then serve.
set -euo pipefail
cd /app
if [ ! -f node_modules/.lock-hash ] || [ "$(sha256sum package-lock.json)" != "$(cat node_modules/.lock-hash)" ]; then
  npm ci --no-audit
  sha256sum package-lock.json > node_modules/.lock-hash
fi
exec npx vite
