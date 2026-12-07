"""The Vercel functions and config, run offline with no keys."""
import http.client
import importlib.util
import json
import os
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location("vercel_" + name, HERE / "api" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ANALYZE, STATUS = load("analyze"), load("status")


def call(module, method, path, body=None, headers=None):
    class Quiet(module.handler):
        def log_message(self, *a):
            pass

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    c = http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=5)
    try:
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        return r.status, json.loads(r.read())
    finally:
        c.close()
        httpd.shutdown()
        httpd.server_close()


class Functions(unittest.TestCase):
    def post(self, host):
        body = json.dumps({"text": "x" * 40}).encode()
        return call(ANALYZE, "POST", "/api/analyze", body, {"Host": host, "Content-Type": "application/json"})

    def test_status_sees_the_outlet_register(self):
        status, out = call(STATUS, "GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertGreater(out["outlets"], 0)

    def test_only_this_projects_addresses_are_accepted(self):
        env = {"VERCEL_PROJECT_PRODUCTION_URL": "my-check.vercel.app", "PRISM_ALLOWED_HOSTS": "check.example.com",
               "VERCEL_URL": "", "VERCEL_BRANCH_URL": ""}
        with mock.patch.dict(os.environ, env), mock.patch.object(ANALYZE.factcheck_core, "have_key", return_value=False):
            for host in ("my-check.vercel.app", "check.example.com"):
                status, out = self.post(host)
                self.assertEqual(status, 200, host)
                self.assertTrue(out["demo"])
            self.assertEqual(self.post("other.vercel.app")[0], 403)

    def test_config_matches_the_local_server_policy(self):
        config = json.loads((HERE / "vercel.json").read_text(encoding="utf-8"))
        headers = {h["key"]: h["value"] for h in config["headers"][0]["headers"]}
        self.assertIn(headers["Content-Security-Policy"], (HERE / "serve.py").read_text(encoding="utf-8"))
        self.assertEqual(config["outputDirectory"], "web")
        self.assertIn("source_owners.json", config["functions"]["api/*.py"]["includeFiles"])


if __name__ == "__main__":
    unittest.main()
