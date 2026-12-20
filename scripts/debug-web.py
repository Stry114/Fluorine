#!/usr/bin/env python3
"""Run Fluorine Web locally with Chrome DevTools and live reload.

Unlike scripts/serve-web.py (which is the plain LAN/iPad server), this is a
one-command desktop debug loop:

* serve web/ on loopback with cache headers disabled;
* launch a dedicated, isolated Chromium profile with DevTools open;
* reload the page through the Chrome DevTools Protocol when web/ changes.

Only Python's standard library and a Chromium-based browser are required.
Press Ctrl-C in this terminal (or close the debug browser) to stop everything.
"""
from __future__ import annotations

import argparse
import base64
import errno
import hashlib
import http.server
import json
import os
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = ROOT / "web"
DEFAULT_PORT = 8090
DEFAULT_PROFILE = ROOT / ".build" / "web-debug-profile"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
POLL_INTERVAL = 0.3
RELOAD_DEBOUNCE = 0.25


class DebugError(Exception):
    """An error we can report without a Python traceback."""


class WebSocketError(Exception):
    pass


class WebSocketClosed(WebSocketError):
    pass


def log(message=""):
    print(message, flush=True)


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    """Serve the static site without letting Safari or Chrome keep stale JS."""

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


class WebServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def create_server(port):
    handler = partial(NoCacheHandler, directory=str(WEB_ROOT))
    try:
        return WebServer(("127.0.0.1", port), handler)
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE:
            raise DebugError(
                f"端口 {port} 已被占用；换一个端口，例如 --port {port + 1}。"
            ) from exc
        raise DebugError(f"无法监听 127.0.0.1:{port}：{exc}") from exc


def browser_candidates():
    """Yield likely Chromium executables on the current platform."""
    if sys.platform == "darwin":
        names = (
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
            "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
        )
        for name in names:
            yield name
        for name in (
            "Google Chrome.app/Contents/MacOS/Google Chrome",
            "Chromium.app/Contents/MacOS/Chromium",
            "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ):
            yield str(Path.home() / "Applications" / name)
    elif sys.platform == "win32":
        for var in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            base = os.environ.get(var)
            if base:
                yield str(Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe")
                yield str(Path(base) / "Microsoft" / "Edge" / "Application" / "msedge.exe")
    else:
        for name in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"):
            yield name


def resolve_browser(explicit):
    requested = explicit or os.environ.get("FLUORINE_BROWSER")
    if requested:
        path = Path(requested).expanduser()
        if path.is_file() and os.access(path, os.X_OK):
            return path
        found = shutil.which(requested)
        if found:
            return Path(found)
        raise DebugError(
            f"找不到可执行的 Chromium 浏览器：{requested}\n"
            "请用 --browser 指定 Chrome/Chromium/Edge 的路径，或用 --serve-only 只启动服务。"
        )

    for candidate in browser_candidates():
        path = Path(candidate).expanduser()
        if path.is_file() and os.access(path, os.X_OK):
            return path
        found = shutil.which(candidate)
        if found:
            return Path(found)

    raise DebugError(
        "没有找到 Chrome / Chromium / Edge。\n"
        "请安装一个 Chromium 内核浏览器，或用 --browser 指定路径，或用 --serve-only 只启动服务。"
    )


def resolve_profile(args):
    if args.fresh:
        return Path(tempfile.mkdtemp(prefix="fluorine-web-debug-")), True
    path = Path(args.profile).expanduser().resolve() if args.profile else DEFAULT_PROFILE
    return path, False


def check_profile_location(profile):
    try:
        profile.relative_to(WEB_ROOT)
    except ValueError:
        return
    raise DebugError("浏览器配置目录不能放在 web/ 内，否则保存文件时自动刷新会反复触发。")


def cleanup_transient_profile(profile):
    """Remove only the temporary directory created by tempfile.mkdtemp."""
    if profile is None:
        return
    temp_root = Path(tempfile.gettempdir()).resolve()
    try:
        is_ours = profile.resolve().parent == temp_root and profile.name.startswith("fluorine-web-debug-")
    except OSError:
        is_ours = False
    if is_ours:
        shutil.rmtree(profile, ignore_errors=True)


def launch_browser(browser, url, profile, headless):
    command = [str(browser)]
    if headless:
        command += ["--headless=new", "--disable-gpu"]
    else:
        command += ["--auto-open-devtools-for-tabs"]

    command += [
        f"--user-data-dir={profile}",
        "--remote-debugging-port=0",
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-default-apps",
        "--disable-extensions",
        "--window-size=1440,1000",
    ]
    if os.environ.get("FLUORINE_CHROME_NO_SANDBOX") == "1":
        command.append("--no-sandbox")
    command.append(url)

    try:
        return subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
        )
    except OSError as exc:
        raise DebugError(f"无法启动浏览器 {browser}：{exc}") from exc


def marker_signature(profile):
    """Return a value that changes when Chrome rewrites DevToolsActivePort."""
    try:
        path = profile / "DevToolsActivePort"
        stat = path.stat()
        return (stat.st_mtime_ns, stat.st_size, path.read_bytes())
    except OSError:
        return None


def read_devtools_port(profile):
    try:
        lines = (profile / "DevToolsActivePort").read_text(encoding="utf-8").splitlines()
        if lines:
            return int(lines[0])
    except (OSError, ValueError):
        pass
    return None


def get_json(url, timeout=1.0):
    # A fresh opener ignores HTTP(S)_PROXY, which otherwise can intercept
    # requests to Chrome's loopback-only DevTools endpoint.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(url, timeout=timeout) as response:
        return json.load(response)


def list_targets(devtools_port):
    targets = get_json(f"http://127.0.0.1:{devtools_port}/json/list")
    if not isinstance(targets, list):
        raise OSError("Chrome returned a non-list target response")
    return targets


def wait_for_devtools(profile, process, before_signature, timeout=20.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        returncode = process.poll()
        if returncode is not None:
            raise DebugError(
                f"Chrome 启动后立即退出（退出码 {returncode}）。\n"
                "如果之前的调试 Chrome 还占用这个配置目录，请先关闭它，或者加 --fresh 使用全新配置。"
            )
        signature = marker_signature(profile)
        if signature is not None and signature != before_signature:
            port = read_devtools_port(profile)
            if port is not None:
                try:
                    list_targets(port)
                    return port
                except (OSError, ValueError):
                    # Chrome may still be writing the port file; try again.
                    pass
        time.sleep(0.1)
    raise DebugError(
        "等待 Chrome 调试端口超时。请确认 Chrome 窗口已打开，或加 --fresh 重试。"
    )


def is_app_target(target, app_port):
    if target.get("type") != "page":
        return False
    parsed = urllib.parse.urlsplit(target.get("url", ""))
    return (
        parsed.scheme in ("http", "https")
        and parsed.hostname in ("127.0.0.1", "localhost")
        and parsed.port == app_port
    )


def find_page_target(devtools_port, app_port):
    for target in list_targets(devtools_port):
        if is_app_target(target, app_port) and target.get("webSocketDebuggerUrl"):
            return target
    return None


def wait_for_page_target(devtools_port, app_port, process, timeout=15.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise DebugError(
                "Chrome 在打开页面后立即退出。请加 --fresh 重试，或检查 Chrome 是否可用。"
            )
        try:
            target = find_page_target(devtools_port, app_port)
        except (OSError, ValueError):
            target = None
        if target is not None:
            return target
        time.sleep(0.15)
    raise DebugError("Chrome 已启动，但没有找到 Fluorine 页面目标；请查看 Chrome 窗口后重试。")


class WebSocket:
    """Tiny RFC 6455 client — just enough for one CDP request."""

    def __init__(self, url, timeout=5.0):
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme != "ws" or not parsed.hostname:
            raise WebSocketError(f"不支持的 WebSocket 地址：{url}")
        host = parsed.hostname
        port = parsed.port or 80
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query

        sock = socket.create_connection((host, port), timeout=timeout)
        sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        request = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n"
            "\r\n"
        )
        try:
            sock.sendall(request.encode("ascii"))
            response = bytearray()
            while b"\r\n\r\n" not in response:
                chunk = sock.recv(4096)
                if not chunk:
                    raise WebSocketError("WebSocket 握手时连接已断开")
                response.extend(chunk)
                if len(response) > 65536:
                    raise WebSocketError("WebSocket 握手响应过大")

            header, extra = bytes(response).split(b"\r\n\r\n", 1)
            lines = header.decode("iso-8859-1").split("\r\n")
            status_parts = lines[0].split(" ", 2)
            if len(status_parts) < 2 or status_parts[1] != "101":
                raise WebSocketError(f"WebSocket 握手失败：{lines[0]}")
            headers = {}
            for line in lines[1:]:
                if ":" in line:
                    name, value = line.split(":", 1)
                    headers[name.strip().lower()] = value.strip()
            expected_accept = base64.b64encode(
                hashlib.sha1((key + WS_GUID).encode("ascii")).digest()
            ).decode("ascii")
            if headers.get("sec-websocket-accept") != expected_accept:
                raise WebSocketError("WebSocket 握手校验失败")
        except Exception:
            sock.close()
            raise

        self.sock = sock
        self._buffer = bytearray(extra)

    def _read_exact(self, count):
        while len(self._buffer) < count:
            chunk = self.sock.recv(max(4096, count - len(self._buffer)))
            if not chunk:
                raise WebSocketError("WebSocket 连接已断开")
            self._buffer.extend(chunk)
        data = bytes(self._buffer[:count])
        del self._buffer[:count]
        return data

    def _send_frame(self, opcode, payload):
        length = len(payload)
        header = bytearray([0x80 | opcode])
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        mask = os.urandom(4)
        header.extend(mask)
        masked = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def send_text(self, text):
        self._send_frame(0x1, text.encode("utf-8"))

    def recv_text(self):
        fragments = []
        message_opcode = None
        while True:
            first, second = self._read_exact(2)
            finished = bool(first & 0x80)
            opcode = first & 0x0F
            masked = bool(second & 0x80)
            length = second & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._read_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._read_exact(8))[0]
            mask = self._read_exact(4) if masked else None
            payload = self._read_exact(length)
            if mask:
                payload = bytes(byte ^ mask[index % 4] for index, byte in enumerate(payload))

            if opcode == 0x9:  # ping
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # pong
                continue
            if opcode == 0x8:  # close
                raise WebSocketClosed("Chrome 关闭了 DevTools 连接")
            if opcode in (0x1, 0x2):
                if message_opcode is not None:
                    raise WebSocketError("收到不完整的分片 WebSocket 消息")
                message_opcode = opcode
                fragments = [payload]
            elif opcode == 0x0:
                if message_opcode is None:
                    raise WebSocketError("收到意外的 WebSocket 续帧")
                fragments.append(payload)
            else:
                raise WebSocketError(f"未知 WebSocket opcode: {opcode}")

            if finished:
                data = b"".join(fragments)
                if message_opcode == 0x1:
                    return data.decode("utf-8")
                return data

    def close(self):
        sock = getattr(self, "sock", None)
        if sock is None:
            return
        try:
            self._send_frame(0x8, b"")
        except OSError:
            pass
        self.sock = None
        try:
            sock.close()
        except OSError:
            pass


def reload_page(devtools_port, app_port):
    """Ask one page target to reload, bypassing the HTTP cache."""
    try:
        target = find_page_target(devtools_port, app_port)
    except (OSError, ValueError) as exc:
        return False, f"无法读取 Chrome 页面目标（{exc}）"
    if target is None:
        return False, "没有找到 Fluorine 页面（可能已关闭）"

    websocket = None
    try:
        websocket = WebSocket(target["webSocketDebuggerUrl"])
        websocket.send_text(
            json.dumps({"id": 1, "method": "Page.reload", "params": {"ignoreCache": True}})
        )
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            message = json.loads(websocket.recv_text())
            if message.get("id") != 1:
                continue
            if "error" in message:
                return False, str(message["error"])
            return True, ""
        return False, "等待 Page.reload 响应超时"
    except (OSError, WebSocketError, ValueError) as exc:
        return False, str(exc)
    finally:
        if websocket is not None:
            websocket.close()


def snapshot_web():
    """Map every web/ file to a change token (mtime + size)."""
    snapshot = {}
    for path in WEB_ROOT.rglob("*"):
        if path.name == ".DS_Store":
            continue
        try:
            if path.is_file():
                stat = path.stat()
                snapshot[path.relative_to(WEB_ROOT).as_posix()] = (stat.st_mtime_ns, stat.st_size)
        except OSError:
            continue
    return snapshot


def format_changed_names(names):
    ordered = sorted(names)
    shown = "、".join(ordered[:4])
    if len(ordered) > 4:
        shown += f" 等 {len(ordered)} 个文件"
    return shown


def watch_web(devtools_port, app_port, stop_event):
    """Reload the page after edits settle; no page script or HTTP injection."""
    previous = snapshot_web()
    pending = False
    pending_since = 0.0
    pending_names = set()

    while not stop_event.wait(POLL_INTERVAL):
        current = snapshot_web()
        changes = {
            name
            for name in previous.keys() | current.keys()
            if previous.get(name) != current.get(name)
        }
        if changes:
            # Keep waiting until writes stop, so a save/editor rename does not
            # reload a half-written file.
            previous = current
            pending = True
            pending_since = time.monotonic()
            pending_names.update(changes)
            continue
        if pending and time.monotonic() - pending_since >= RELOAD_DEBOUNCE:
            reloaded, reason = reload_page(devtools_port, app_port)
            names = format_changed_names(pending_names)
            if reloaded:
                log(f"↻ 已自动刷新：{names}")
            else:
                log(f"自动刷新失败（{reason}）；请在 Chrome 中手动刷新。")
            pending = False
            pending_names.clear()


def terminate_process(process):
    if process is None or process.poll() is not None:
        return
    try:
        process.terminate()
        process.wait(timeout=5)
    except ProcessLookupError:
        pass
    except subprocess.TimeoutExpired:
        try:
            process.kill()
            process.wait(timeout=5)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            pass


def stop_server(server, thread):
    if server is None:
        return
    server.shutdown()
    server.server_close()
    if thread is not None:
        thread.join(timeout=2)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Fluorine Web 本地调试：禁用缓存、打开 Chrome DevTools，并在 web/ 文件变化后自动刷新。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "示例：\n"
            "  ./scripts/debug-web.sh                  # 保留调试进度，修改文件后自动刷新\n"
            "  ./scripts/debug-web.sh --fresh          # 全新配置（每次进入首次引导）\n"
            "  ./scripts/debug-web.sh --port 8091      # 换一个本地端口\n"
            "  ./scripts/debug-web.sh --serve-only     # 只启动无缓存服务，不打开 Chrome\n"
        ),
    )
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, metavar="PORT",
                        help=f"本地 HTTP 端口（默认 {DEFAULT_PORT}）")
    parser.add_argument("--fresh", action="store_true",
                        help="使用临时浏览器配置目录，退出时删除（全新首次引导和 IndexedDB 状态）")
    parser.add_argument("--profile", metavar="DIR",
                        help=f"指定浏览器配置目录（默认 {DEFAULT_PROFILE.relative_to(ROOT)}）")
    parser.add_argument("--no-watch", action="store_true", help="禁用 web/ 文件变化后的自动刷新")
    parser.add_argument("--serve-only", action="store_true", help="只启动无缓存静态服务，不启动 Chrome")
    parser.add_argument("--browser", metavar="EXE",
                        help="Chrome/Chromium/Edge 可执行文件；也可用环境变量 FLUORINE_BROWSER")
    parser.add_argument("--headless", action="store_true",
                        help="以无界面 Chrome 运行（用于自动化验证；不会打开可见的 DevTools）")
    args = parser.parse_args(argv)
    if not 1 <= args.port <= 65535:
        parser.error("--port 必须在 1 到 65535 之间")
    if args.fresh and args.profile:
        parser.error("--fresh 和 --profile 不能同时使用")
    return args


def run(args):
    server = None
    server_thread = None
    browser_process = None
    profile = None
    transient_profile = False
    stop_event = threading.Event()

    try:
        server = create_server(args.port)
        server_thread = threading.Thread(
            target=server.serve_forever,
            kwargs={"poll_interval": 0.2},
            name="fluorine-http",
            daemon=True,
        )
        server_thread.start()
        url = f"http://127.0.0.1:{args.port}/"
        log(f"Fluorine Web 本地调试：{url}")

        if args.serve_only:
            log("仅本地服务模式（Cache-Control: no-store），按 Ctrl-C 停止。")
            while True:
                time.sleep(3600)

        browser = resolve_browser(args.browser)
        profile, transient_profile = resolve_profile(args)
        check_profile_location(profile)
        try:
            profile.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            raise DebugError(f"无法创建浏览器配置目录 {profile}：{exc}") from exc

        profile_note = "临时，退出后删除" if transient_profile else "已保留调试进度"
        log(f"浏览器：{browser}")
        log(f"配置目录：{profile}（{profile_note}）")
        log("自动刷新：" + ("关闭（--no-watch）" if args.no_watch else "开（修改 web/ 后自动刷新）"))

        before_signature = marker_signature(profile)
        browser_process = launch_browser(browser, url, profile, args.headless)
        devtools_port = wait_for_devtools(profile, browser_process, before_signature)
        wait_for_page_target(devtools_port, args.port, browser_process)
        log(f"Chrome DevTools 已就绪（调试端口 {devtools_port}）。按 Ctrl-C 停止。")

        if not args.no_watch:
            watcher = threading.Thread(
                target=watch_web,
                args=(devtools_port, args.port, stop_event),
                name="fluorine-watch",
                daemon=True,
            )
            watcher.start()

        while browser_process.poll() is None:
            time.sleep(0.25)
        log("浏览器已关闭，正在停止本地调试服务。")
        return 0
    except KeyboardInterrupt:
        log("\n正在停止本地调试服务。")
        return 130
    except DebugError as exc:
        print(f"错误：{exc}", file=sys.stderr, flush=True)
        return 1
    finally:
        stop_event.set()
        terminate_process(browser_process)
        stop_server(server, server_thread)
        if transient_profile:
            cleanup_transient_profile(profile)


def main(argv=None):
    def interrupt(signum, frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupt)
    args = parse_args(argv)
    return run(args)


if __name__ == "__main__":
    sys.exit(main())
