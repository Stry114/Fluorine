#!/bin/zsh
set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
cache_root="${TMPDIR:-/private/tmp}/fluorine-web-parity"
binary="$cache_root/parity"

cd "$project_root"
mkdir -p "$cache_root" .build/webparity-cache

node web/tests/make-fixture.mjs

TMPDIR=/tmp swiftc -O -module-cache-path "$project_root/.build/webparity-cache" \
    Sources/FluorineCore/Models.swift \
    Sources/FluorineCore/ParagraphPlanner.swift \
    Sources/FluorineCore/StrokeGeometry.swift \
    Sources/FluorineCore/GlyphMetricsNormalizer.swift \
    Sources/FluorineCore/ImportedFont.swift \
    Sources/FluorineCore/TrueTypeFontBuilder.swift \
    Tools/WebParity/main.swift \
    -o "$binary"

"$binary" \
    web/tests/fixtures/input.json \
    web/tests/fixtures/expected.json \
    web/tests/fixtures/expected.ttf
