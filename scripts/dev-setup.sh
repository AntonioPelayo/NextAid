#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ "${1:-}" == "clean" ]]; then
  if pgrep -f "next dev" >/dev/null 2>&1; then
    echo "A 'next dev' process is already running — stop it before cleaning .next" >&2
    echo "(removing the cache while it's live corrupts the Turbopack persistence store)." >&2
    exit 1
  fi
  echo "Clearing .next build cache..."
  rm -rf .next
fi

npm install
npx prisma migrate dev
npm run dev
