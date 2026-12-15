#!/usr/bin/env python3
"""Small static server for Fluorine Web with cache headers disabled.

Safari on iPad can keep stale JS/CSS when served by a plain static server.
Sending no-store here means a normal reload always picks up the latest files.
"""
import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = True


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    web_root = os.path.join(project_root, "web")
    os.chdir(web_root)
    with Server(("", port), Handler) as httpd:
        print(f"Fluorine Web: http://localhost:{port}/", flush=True)
        print("Cache-Control: no-store is enabled; refresh on iPad picks up new files.", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
