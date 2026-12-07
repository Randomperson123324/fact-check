"""Local server for the news check page: static files from web/ and the check API.

The API keys are read from this process's environment and never reach the browser.
    python serve.py [--port 8769]
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import gzip
import io
import json
import logging
from urllib.parse import urlsplit

import factcheck_core

API_POSTS = ("/api/analyze", "/api/check", "/api/compare")


class Handler(SimpleHTTPRequestHandler):
    GZIP_STATIC = {".html", ".js", ".css", ".svg", ".json", ".txt"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(Path(__file__).parent / "web"), **kw)

    def send_head(self):
        """Gzip small text assets; HTML/JS/CSS are most of the weight on a phone."""
        path = Path(self.translate_path(self.path))
        if path.is_dir() and self.path.split("?", 1)[0].endswith("/"):
            path = path / "index.html"
        if (self.command in ("GET", "HEAD") and path.suffix.lower() in self.GZIP_STATIC
                and path.is_file() and not self.headers.get("Range")
                and "gzip" in self.headers.get("Accept-Encoding", "").lower()):
            try:
                raw = path.read_bytes()
            except OSError:
                return super().send_head()
            body = gzip.compress(raw, 6, mtime=0)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(str(path)))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Last-Modified", self.date_time_string(path.stat().st_mtime))
            self.send_header("Vary", "Accept-Encoding")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            return None if self.command == "HEAD" else io.BytesIO(body)
        return super().send_head()

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        headers = [("Content-Type", "application/json; charset=utf-8"),
                   ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")]
        if "gzip" in self.headers.get("Accept-Encoding", "").lower():
            body = gzip.compress(body, 6)
            headers += [("Content-Encoding", "gzip"), ("Vary", "Accept-Encoding")]
        self.send_response(status)
        for key, value in headers:
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlsplit(self.path).path == "/api/status":
            self.send_json(factcheck_core.status_payload())
        else:
            super().do_GET()

    def do_POST(self):
        """The check calls paid APIs with the server's keys, so only a loopback Host is accepted."""
        path = urlsplit(self.path).path
        if path not in API_POSTS:
            self.send_json({"error": "Not found"}, 404)
            return
        port = self.server.server_address[1]
        status, obj = factcheck_core.handle_post(path, self.headers, self.rfile, (f"127.0.0.1:{port}", f"localhost:{port}"))
        self.send_json(obj, status)

    def end_headers(self):
        self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        super().end_headers()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8769)
    p.add_argument("--host", default="127.0.0.1", help="Bind address. Loopback by default")
    args = p.parse_args()
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        logging.warning("Binding to %s: there is no authentication. Others who can reach this port can read the page, "
                        "and anything that gets past the Host check spends your API quota.", args.host)
    print(f"http://127.0.0.1:{args.port}/")
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
