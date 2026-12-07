"""Vercel function for GET /api/status."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import factcheck_core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # "outlets" is 0 if source_owners.json did not reach the deployment: state media would then not be recognised
        obj = {**factcheck_core.status_payload(), "outlets": len(factcheck_core.OWNERS)}
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
