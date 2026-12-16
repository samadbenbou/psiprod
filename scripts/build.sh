#!/usr/bin/env bash
# Builds the React app and assembles a ready-to-upload public_html folder + zip for Hostinger.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist/public_html"

cd "$ROOT/frontend"
npm run build

rm -rf "$ROOT/dist"
mkdir -p "$OUT"
cp -a "$ROOT/backend/." "$OUT/"
cp -a "$ROOT/frontend/dist/." "$OUT/"
mv "$OUT/index.html" "$OUT/app.html"
mkdir -p "$OUT/install/seed" "$OUT/uploads"
cp "$ROOT/frontend/src/content/texts.json" "$ROOT/frontend/src/content/content.json" "$OUT/install/seed/"
rm -f "$OUT/api/config.php"

cd "$ROOT/dist"
rm -f psiprod-hostinger.zip
(cd public_html && zip -qr -X ../psiprod-hostinger.zip . -x '.DS_Store')
echo "Built: $ROOT/dist/psiprod-hostinger.zip ($(du -h psiprod-hostinger.zip | cut -f1))"
