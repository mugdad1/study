#!/usr/bin/env python3
"""No-cache static server for study.

Serves the study directory with Cache-Control: no-store on every response,
so the browser never serves stale JS/CSS/HTML from any cache.
"""
import http.server
import sys
import os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
HOST = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def guess_type(self, path):
        # .md gets no charset from the stdlib guess, and the browser then
        # falls back to a legacy encoding (mojibake) — declare UTF-8.
        ctype = super().guess_type(path)
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            return ctype + "; charset=utf-8"
        return ctype

    def log_message(self, format, *args):
        pass  # suppress log output

if __name__ == "__main__":
    os.chdir(ROOT)
    server = http.server.ThreadingHTTPServer((HOST, PORT), NoCacheHandler)
    print(f"study: no-cache server → http://{HOST}:{PORT}/", flush=True)
    server.serve_forever()