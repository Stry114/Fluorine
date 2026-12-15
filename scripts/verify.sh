#!/bin/zsh
set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
cache_root="${TMPDIR:-/private/tmp}/fluorine-build"

cd "$project_root"

CLANG_MODULE_CACHE_PATH="$cache_root/clang" \
SWIFTPM_MODULECACHE_OVERRIDE="$cache_root/swift" \
swift run \
    --package-path "$project_root" \
    --scratch-path "$project_root/.build" \
    --cache-path "$cache_root/swiftpm" \
    --disable-sandbox \
    FluorineVerify
