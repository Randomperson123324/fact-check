"""The server: serves the page with its policy header, and only the check API beside it. No network, no keys."""
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock

import serve

NO_KEYS = {k: "" for k in ("TAVILY_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "ANTHROPIC_API_KEY")}


class Quiet(serve.Handler):
    def log_message(self, *a):
        pass


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def request(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(c.close)
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        return r.status, dict(r.getheaders()), r.read()

    def test_page_and_assets_are_served_with_the_policy(self):
        for path in ("/", "/check.js", "/tools.js", "/theme.js", "/prefs.js", "/style.css", "/tools.css", "/dropdown.css",
                     "/fonts/noto-serif-thai-thai.woff2"):
            status, headers, _ = self.request("GET", path)
            self.assertEqual(status, 200, path)
            self.assertIn("default-src 'self'", headers["Content-Security-Policy"], path)

    def test_files_outside_web_are_not_reachable(self):
        for path in ("/serve.py", "/../serve.py", "/%2e%2e/serve.py", "/source_owners.json"):
            self.assertEqual(self.request("GET", path)[0], 404, path)

    def test_status_answers_json(self):
        status, _, body = self.request("GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertIsNone(json.loads(body)["disabled"])

    def test_only_the_check_routes_take_a_post(self):
        self.assertEqual(self.request("POST", "/api/events", body=b"{}")[0], 404)

    def test_a_foreign_host_cannot_spend_the_keys(self):
        with mock.patch.dict(os.environ, NO_KEYS):
            status, _, _ = self.request("POST", "/api/analyze", body=json.dumps({"text": "x" * 40}).encode(),
                                        headers={"Host": "evil.example", "Content-Type": "application/json"})
        self.assertGreaterEqual(status, 400)

    def test_a_local_post_goes_through_to_the_engine(self):
        # no key: the engine answers with the labelled sample, so nothing is called or paid for
        with mock.patch.object(serve.factcheck_core, "have_key", return_value=False):
            status, _, body = self.request("POST", "/api/analyze", body=json.dumps({"text": "ข้อความทดสอบ " * 5}).encode(),
                                           headers={"Content-Type": "application/json"})
        out = json.loads(body)
        self.assertEqual(status, 200)
        self.assertTrue(out["demo"])
        self.assertIn("check", out)
        self.assertIn("compare", out)

    def test_a_listed_public_host_is_accepted(self):
        body = json.dumps({"text": "x" * 40}).encode()
        headers = {"Host": "check.example.com", "Content-Type": "application/json"}
        with mock.patch.object(serve.factcheck_core, "have_key", return_value=False):
            self.assertEqual(self.request("POST", "/api/analyze", body=body, headers=headers)[0], 403)
            with mock.patch.dict(os.environ, {"PRISM_ALLOWED_HOSTS": " Check.Example.com , "}):
                self.assertEqual(self.request("POST", "/api/analyze", body=body, headers=headers)[0], 200)


class EnvFile(unittest.TestCase):
    def test_reads_values_without_overriding(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"PRISM_T_KEPT": "from-environment"}):
            path = os.path.join(d, ".env")
            with open(path, "w", encoding="utf-8-sig") as f:
                f.write('# note\nPRISM_T_NEW="a=b"\nPRISM_T_KEPT=from-file\nPRISM_T_EMPTY=\n')
            serve.load_env(path)
            self.assertEqual(os.environ["PRISM_T_NEW"], "a=b")
            self.assertEqual(os.environ["PRISM_T_KEPT"], "from-environment")
            self.assertNotIn("PRISM_T_EMPTY", os.environ)
        serve.load_env(os.path.join(d, "missing"))


if __name__ == "__main__":
    unittest.main()
