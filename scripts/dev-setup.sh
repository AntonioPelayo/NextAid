#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

npm install
npx prisma migrate dev
npm run dev
