"""Vercel function for POST /api/analyze. The same engine as serve.py; the keys come from the project's environment settings."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import json
import os
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import factcheck_core  # noqa: E402


def allowed_hosts():
    """This project's own Vercel addresses, plus custom domains listed in PRISM_ALLOWED_HOSTS."""
    names = [os.environ.get(k, "") for k in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL")]
    names += os.environ.get("PRISM_ALLOWED_HOSTS", "").split(",")
    return tuple(n.strip().lower() for n in names if n.strip())


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        status, obj = factcheck_core.handle_post("/api/analyze", self.headers, self.rfile, allowed_hosts())
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
