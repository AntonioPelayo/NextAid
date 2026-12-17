#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# One-time setup for a fresh clone or new worktree: installs deps, ensures a
# local .env exists, and gets the Prisma client + database in sync with the
# schema. Run scripts/dev-run.sh afterwards to start the app.

if [[ ! -f .env ]]; then
  echo "No .env found — copying .env.example..."
  cp .env.example .env
fi

npm install
npx prisma generate
npx prisma migrate dev
