"""Serve the Isle Engine on http://localhost:5193 without browser caching.

Run from the repo folder:  python3 tools/serve.py [port]   (default 5193)
A plain `python3 -m http.server` lets Chrome cache the JS modules, so edits can look like they did nothing.
"""
import functools
import http.server
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    # a whole world loads about 80 modules at once: the default listen backlog (5) drops connections, so modules
    # failed to load ("Failed to fetch dynamically imported module"). Tiny Wood, Nov 24.
    request_queue_size = 256
    daemon_threads = True


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5193
    print(f"Isle Engine on http://localhost:{port}")
    # localhost only, so the dev server is not reachable from the rest of the network
    Server(("127.0.0.1", port), functools.partial(Handler, directory=str(ROOT))).serve_forever()
