#!/bin/zsh
set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
chrome="${FLUORINE_CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
port="${FLUORINE_WEB_PORT:-8765}"
profile="$(mktemp -d "${TMPDIR:-/private/tmp}/fluorine-web-chrome.XXXXXX")"
output="$(mktemp "${TMPDIR:-/private/tmp}/fluorine-web-smoke.XXXXXX.html")"

if [[ ! -x "$chrome" ]]; then
  echo "SKIP: Chrome not found at $chrome" >&2
  exit 0
fi

cd "$project_root"
python3 -m http.server "$port" --directory web >/dev/null 2>&1 &
server_pid=$!
cleanup() {
  kill "$server_pid" 2>/dev/null || true
  rm -rf "$profile" "$output"
}
trap cleanup EXIT
sleep 1

flags=(
  --headless=new
  --disable-gpu
  --disable-breakpad
  --disable-crash-reporter
  --no-first-run
  --no-default-browser-check
  --user-data-dir="$profile"
  --virtual-time-budget=10000
  --dump-dom
)
if [[ "${FLUORINE_CHROME_NO_SANDBOX:-0}" == "1" ]]; then
  flags+=(--no-sandbox)
fi

"$chrome" "${flags[@]}" "http://127.0.0.1:$port/tests/browser-smoke.html" > "$output" 2>/dev/null || true
if ! grep -q 'data-done="1"' "$output"; then
  echo "FAIL: browser smoke test did not finish" >&2
  exit 1
fi
if ! grep -q 'data-failed="0"' "$output"; then
  echo "FAIL: browser smoke test reported failures" >&2
  grep -o 'FAIL: [^<]*' "$output" >&2 || true
  exit 1
fi
echo "OK: browser smoke test (core, FontFace, DOCX, font import)"
