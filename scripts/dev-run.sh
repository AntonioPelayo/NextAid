#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Launches the dev server. Assumes scripts/dev-setup.sh has already been run
# (deps installed, .env present, Prisma client generated, db migrated).
#
# The Turbopack dev persistence cache under .next/dev/cache corrupts easily
# (interrupted dev servers, back-to-back start/kill), producing a generic
# "Failed to open database" error on next boot. .next is disposable build
# output, so clean it by default; pass --keep-cache to skip when you know
# the cache is healthy and want a faster startup.
skip_clean=false
for arg in "$@"; do
  case "$arg" in
    --keep-cache) skip_clean=true ;;
  esac
done

if [[ "$skip_clean" == false ]]; then
  if pgrep -f "next dev" >/dev/null 2>&1; then
    echo "A 'next dev' process is already running — stop it before cleaning .next" >&2
    echo "(removing the cache while it's live corrupts the Turbopack persistence store)." >&2
    exit 1
  fi
  echo "Clearing .next build cache..."
  rm -rf .next
fi

npm run dev
