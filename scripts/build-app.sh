#!/bin/zsh
set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
build_dir="$project_root/.build-release"
app_dir="$project_root/dist/Fluorine.app"
cache_root="${TMPDIR:-/private/tmp}/fluorine-build"

cd "$project_root"

CLANG_MODULE_CACHE_PATH="$cache_root/clang" \
SWIFTPM_MODULECACHE_OVERRIDE="$cache_root/swift" \
swift build \
    -c release \
    --product Fluorine \
    --scratch-path "$build_dir" \
    --cache-path "$cache_root/swiftpm" \
    --disable-sandbox

mkdir -p "$app_dir/Contents/MacOS" "$app_dir/Contents/Resources"
cp "$build_dir/release/Fluorine" "$app_dir/Contents/MacOS/Fluorine"
cp "$project_root/Resources/Info.plist" "$app_dir/Contents/Info.plist"

if command -v codesign >/dev/null 2>&1; then
    # Keep a stable designated requirement across rebuilds. A plain ad-hoc
    # signature binds the requirement to the executable cdhash, which makes
    # macOS discard Accessibility permission every time the binary changes.
    codesign \
        --force \
        --sign - \
        --identifier com.fluorine.handwriting \
        --requirements '=designated => identifier "com.fluorine.handwriting"' \
        "$app_dir"
fi

echo "Built: $app_dir"
