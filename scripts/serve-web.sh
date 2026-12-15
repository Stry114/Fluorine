#!/bin/zsh
set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
port="${1:-8080}"

cd "$project_root/web"
echo "Fluorine Web: http://localhost:$port/"
echo "在 iPad 上可访问 http://<这台 Mac 的局域网 IP>:$port/ （局域网 HTTP 可写字和导出，但要离线安装 PWA 请使用 HTTPS 托管）。"
python3 "$project_root/scripts/serve-web.py" "$port"
