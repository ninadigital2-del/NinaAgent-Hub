#!/usr/bin/env bash
# Run every GEM Task Hub API test suite. Exits non-zero on any failure.
set -e
cd "$(dirname "$0")/.."
status=0
for f in test/*.test.js; do
  echo "== $f"
  node "$f" || status=1
done
exit $status
