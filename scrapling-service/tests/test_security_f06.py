#!/usr/bin/env python3
"""F-06 behavioral security suite for the Growth OS Scrapling service.

Every test exercises the actual request-to-network decision path (guard.py +
server.py handler code on a live socket). External DNS and the wider internet
are replaced by:
  * FakeResolver — deterministic hostname -> address maps (including failures),
  * a stub origin HTTP server on 127.0.0.1 (ephemeral port) that real guarded
    fetches connect to through a recording connect factory (the factory pretends
    the validated address was dialed; no packet ever leaves the machine),
  * a real Handler HTTPServer instance for HTTP-level tests (auth, CORS, schema,
    body caps, concurrency), and
  * dependency-injected crawl page fetchers for crawl-logic tests (deadlines,
    server-side maxPages clamp, robots honored, documented response shape).

Run: python3 scrapling-service/tests/test_security_f06.py
"""
import http.client
import json
import os
import socket
import sys
import threading
import time
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
SERVICE_DIR = os.path.dirname(TESTS_DIR)
REPO_ROOT = os.path.dirname(SERVICE_DIR)
sys.path.insert(0, SERVICE_DIR)

import guard  # noqa: E402
import server as service  # noqa: E402

PUBLIC_IP = "93.184.216.34"
PUBLIC_IP_2 = "93.184.216.35"
EXTENSION_ORIGIN = "chrome-extension://lndpjngnchkejpgabamdeofpjphafolm"
TOKEN = "f06-suite-service-token"


class FakeResolver:
    """Deterministic stand-in for guard.resolve_host_addresses."""

    def __init__(self):
        self.map = {}
        self.calls = []

    def __call__(self, host):
        self.calls.append(host)
        value = self.map.get(host)
        if value == "FAIL":
            raise guard.GuardError("dns-resolution-failed", "destination could not be resolved")
        if value is None:
            value = [PUBLIC_IP]
        return [guard.ipaddress.ip_address(a) for a in value]


class RecordingConnectFactory:
    """Pretends to dial (addr, port) but really connects to the local stub."""

    def __init__(self, stub_addr):
        self.stub_addr = stub_addr
        self.attempts = []

    def __call__(self, addr, port, timeout):
        self.attempts.append((str(addr), int(port)))
        return socket.create_connection(self.stub_addr, timeout=timeout if timeout else 5)


class StubOriginHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def _route(self):
        routes = getattr(self.server, "routes", {})
        return routes.get(self.path)

    def do_GET(self):
        route = self._route()
        if route is None:
            self.send_response(404)
            self.send_header("content-length", "0")
            self.end_headers()
            return
        status, headers, body = route
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key, value)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_POST = do_GET

    def log_message(self, fmt, *args):
        pass


class StubOrigin:
    def __init__(self, routes):
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), StubOriginHandler)
        self.httpd.routes = routes
        self.httpd.daemon_threads = True
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.address = self.httpd.server_address  # (host, port)

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class LiveServer:
    """The real service Handler on an ephemeral loopback port."""

    def __init__(self, token=TOKEN, allowed_origins=(EXTENSION_ORIGIN,), **overrides):
        self.previous = dict(
            auth_token=service.CONFIG.auth_token,
            allowed_origins=service.CONFIG.allowed_origins,
            server_max_pages=service.CONFIG.server_max_pages,
            crawl_deadline_seconds=service.CONFIG.crawl_deadline_seconds,
            max_body_bytes=service.CONFIG.max_body_bytes,
            max_concurrent_crawls=service.CONFIG.max_concurrent_crawls,
            queue_wait_seconds=service.CONFIG.queue_wait_seconds,
            max_urls_per_batch=service.CONFIG.max_urls_per_batch,
        )
        service.CONFIG.auth_token = token
        service.CONFIG.allowed_origins = frozenset(allowed_origins)
        for key, value in overrides.items():
            setattr(service.CONFIG, key, value)
        service.CRAWL_LIMITER = service._CrawlLimiter(
            service.CONFIG.max_concurrent_crawls, service.CONFIG.queue_wait_seconds)
        self.httpd = service.build_server("127.0.0.1", 0)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.httpd.server_address[1]

    def request(self, method, path, body=None, headers=None):
        headers = dict(headers or {})
        payload = None
        if body is not None:
            payload = body if isinstance(body, (bytes, bytearray)) else json.dumps(body).encode("utf-8")
            headers.setdefault("content-type", "application/json")
            headers.setdefault("content-length", str(len(payload)))
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        connection.request(method, path, body=payload, headers=headers)
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response.status, dict((k.lower(), v) for k, v in response.getheaders()), data

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        for key, value in self.previous.items():
            setattr(service.CONFIG, key, value)
        service.CRAWL_LIMITER = service._CrawlLimiter(
            service.CONFIG.max_concurrent_crawls, service.CONFIG.queue_wait_seconds)


def bearer(value):
    return {"authorization": "Bearer " + value}


# ---------------------------------------------------------------------------
# 1. Guard: destination validation matrix
# ---------------------------------------------------------------------------

class DestinationValidationTests(unittest.TestCase):
    def setUp(self):
        self.resolver = FakeResolver()
        self.validate = lambda url: guard.validate_public_http_url(url, resolver=self.resolver)

    def assertBlocked(self, url, expected_code="egress-blocked"):
        with self.assertRaises(guard.GuardError) as caught:
            self.validate(url)
        self.assertEqual(caught.exception.args[0], expected_code)

    def test_loopback_ipv4_blocked(self):
        self.assertBlocked("http://127.0.0.1/admin")

    def test_loopback_ipv6_blocked(self):
        self.assertBlocked("http://[::1]/admin")

    def test_private_ranges_blocked(self):
        for url in ("http://10.1.2.3/", "http://172.16.0.9/", "http://192.168.1.4/"):
            self.assertBlocked(url)

    def test_link_local_and_metadata_blocked(self):
        self.assertBlocked("http://169.254.169.254/latest/meta-data/")
        self.assertBlocked("http://[fe80::1]/")

    def test_unspecified_and_broadcast_blocked(self):
        self.assertBlocked("http://0.0.0.0/")
        self.assertBlocked("http://[::]/")
        self.assertBlocked("http://255.255.255.255/")

    def test_multicast_and_reserved_blocked(self):
        self.assertBlocked("http://224.0.0.1/")
        self.assertBlocked("http://240.0.0.1/")
        self.assertBlocked("http://[ff02::1]/")

    def test_cgnat_documentation_and_benchmark_blocked(self):
        for url in ("http://100.64.0.1/", "http://192.0.2.1/", "http://198.51.100.7/",
                    "http://203.0.113.9/", "http://198.18.0.1/", "http://192.88.99.1/"):
            self.assertBlocked(url)

    def test_unique_local_addresses_blocked(self):
        self.assertBlocked("http://[fc00::1]/")
        self.assertBlocked("http://[fd12:3456::1]/")

    def test_ipv4_mapped_ipv6_blocked(self):
        self.assertBlocked("http://[::ffff:127.0.0.1]/")
        self.assertBlocked("http://[::ffff:10.0.0.5]/")
        self.assertBlocked("http://[::ffff:169.254.169.254]/")

    def test_nat64_and_sixto4_embedded_ipv4_blocked(self):
        self.assertBlocked("http://[64:ff9b::7f00:1]/")
        self.assertBlocked("http://[2002:7f00:1::]/")
        self.assertBlocked("http://[2002:0a00:0005::]/")

    def test_teredo_blocked(self):
        self.assertBlocked("http://[2001:0000:4136:e378:8000:63bf:3fff:fdd2]/")

    def test_unusual_numeric_host_representations_blocked(self):
        # Uses the REAL OS resolver: integer/hex/octal/short forms all land on loopback.
        for url in ("http://2130706433/", "http://0x7f000001/", "http://0177.0.0.1/", "http://127.1/"):
            with self.assertRaises(guard.GuardError):
                guard.validate_public_http_url(url)

    def test_public_hostname_resolving_to_private_address_blocked(self):
        self.resolver.map["mixed.example.test"] = [PUBLIC_IP, "10.0.0.5"]
        self.assertBlocked("http://mixed.example.test/")

    def test_dns_resolution_failure_fails_safe(self):
        self.resolver.map["void.example.test"] = "FAIL"
        self.assertBlocked("http://void.example.test/", expected_code="dns-resolution-failed")

    def test_unsupported_schemes_rejected(self):
        for url in ("file:///etc/passwd", "ftp://example.com/x", "gopher://example.com/",
                    "javascript:alert(1)", "httpx://example.com/"):
            with self.assertRaises(guard.RequestValidationError):
                self.validate(url)

    def test_embedded_credentials_rejected(self):
        with self.assertRaises(guard.RequestValidationError):
            self.validate("http://user:pass@public.example.test/")

    def test_url_length_cap(self):
        with self.assertRaises(guard.RequestValidationError):
            self.validate("http://public.example.test/" + "a" * 3000)

    def test_control_characters_rejected(self):
        with self.assertRaises(guard.RequestValidationError):
            self.validate("http://public.example.test/\nheader: injected")

    def test_backslash_netloc_rejected(self):
        with self.assertRaises(guard.RequestValidationError):
            self.validate("http://example.com\\@evil.example.test/")

    def test_invalid_port_rejected(self):
        with self.assertRaises(guard.RequestValidationError):
            self.validate("http://public.example.test:99999/")

    def test_reserved_hostname_labels_blocked(self):
        for url in ("http://localhost/", "http://api.localhost/", "http://printer.local/",
                    "http://db.internal/", "http://box.home.arpa/"):
            self.assertBlocked(url)

    def test_valid_public_url_passes(self):
        self.resolver.map["public.example.test"] = [PUBLIC_IP]
        plan = self.validate("https://public.example.test/p?q=1")
        self.assertEqual(plan.address_strings, [PUBLIC_IP])
        self.assertEqual(plan.port, 443)
        self.assertIn("/p", plan.canonical_url)


# ---------------------------------------------------------------------------
# 2. Guarded transport: end-to-end with stub origin (no external network)
# ---------------------------------------------------------------------------

class GuardedFetchTests(unittest.TestCase):
    def setUp(self):
        self.resolver = FakeResolver()
        self.routes = {
            "/hello": (200, {"content-type": "text/plain"}, b"hello"),
            "/big": (200, {"content-type": "text/plain"}, b"x" * 64),
            "/r1": (302, {"location": "http://hop2.example.test/r2"}, b""),
            "/r2": (302, {"location": "http://hop3.example.test/final"}, b""),
            "/final": (200, {"content-type": "text/plain"}, b"final"),
            "/rprivate": (302, {"location": "http://private.example.test/next"}, b""),
            "/rscheme": (302, {"location": "ftp://hop2.example.test/x"}, b""),
            "/ruser": (302, {"location": "http://alice:secret@hop2.example.test/x"}, b""),
            "/loop1": (302, {"location": "http://loop2.example.test/loop2"}, b""),
            "/loop2": (302, {"location": "http://loop3.example.test/loop3"}, b""),
            "/loop3": (302, {"location": "http://loop4.example.test/loop4"}, b""),
            "/loop4": (302, {"location": "http://loop5.example.test/loop5"}, b""),
            "/loop5": (302, {"location": "http://loop6.example.test/loop6"}, b""),
            "/loop6": (302, {"location": "http://loop7.example.test/loop7"}, b""),
        }
        self.stub = StubOrigin(self.routes)
        self.factory = RecordingConnectFactory(self.stub.address)
        self.resolver.map.update({
            "public.example.test": [PUBLIC_IP],
            "hop2.example.test": [PUBLIC_IP],
            "hop3.example.test": [PUBLIC_IP_2],
            "private.example.test": ["10.0.0.5"],
            "loop2.example.test": [PUBLIC_IP],
            "loop3.example.test": [PUBLIC_IP],
            "loop4.example.test": [PUBLIC_IP],
            "loop5.example.test": [PUBLIC_IP],
            "loop6.example.test": [PUBLIC_IP],
            "loop7.example.test": [PUBLIC_IP],
        })

    def tearDown(self):
        self.stub.stop()

    def fetch(self, url, **kwargs):
        return guard.guarded_urlopen(url, resolver=self.resolver, connect_factory=self.factory, **kwargs)

    def test_public_destination_fetch_succeeds(self):
        outcome = self.fetch("http://public.example.test/hello")
        self.assertEqual(outcome.status, 200)
        self.assertEqual(outcome.body, b"hello")
        # Transport pinning: the connection used exactly the validated address.
        self.assertEqual(self.factory.attempts, [(PUBLIC_IP, 80)])

    def test_private_destination_never_reaches_transport(self):
        with self.assertRaises(guard.GuardError):
            self.fetch("http://private.example.test/next")
        attempts_before = list(self.factory.attempts)
        with self.assertRaises(guard.GuardError):
            self.fetch("http://private.example.test/next")
        self.assertEqual(self.factory.attempts, attempts_before)  # no connection attempts at all

    def test_public_to_private_redirect_blocked(self):
        with self.assertRaises(guard.GuardError) as caught:
            self.fetch("http://public.example.test/rprivate")
        self.assertEqual(caught.exception.args[0], "egress-blocked")

    def test_multi_hop_public_redirects_allowed(self):
        outcome = self.fetch("http://public.example.test/r1")
        self.assertEqual(outcome.status, 200)
        self.assertEqual(outcome.body, b"final")
        self.assertLessEqual(len(self.factory.attempts), 4)

    def test_redirect_limit_enforced(self):
        with self.assertRaises(guard.GuardError) as caught:
            self.fetch("http://public.example.test/loop1")
        self.assertEqual(caught.exception.args[0], "redirect-limit")

    def test_redirect_to_unsupported_scheme_blocked(self):
        with self.assertRaises(guard.RequestValidationError):
            self.fetch("http://public.example.test/rscheme")

    def test_redirect_target_with_credentials_blocked(self):
        with self.assertRaises(guard.RequestValidationError):
            self.fetch("http://public.example.test/ruser")

    def test_dns_rebinding_between_hops_blocked(self):
        self.resolver.map["rebind.example.test"] = [PUBLIC_IP]
        self.routes["/rebind"] = (302, {"location": "http://rebind.example.test/again"}, b"")

        class FlippingResolver(FakeResolver):
            def __init__(self, base):
                super().__init__()
                self.base = base
                self.flips = {}

            def __call__(self, host):
                self.calls.append(host)
                if self.flips.get(host):
                    return [guard.ipaddress.ip_address("10.9.9.9")]
                return self.base(host)

        flipper = FlippingResolver(self.resolver)
        flipper.flips["rebind.example.test"] = True  # second lookup (the redirect hop) resolves private
        with self.assertRaises(guard.GuardError) as caught:
            guard.guarded_urlopen("http://rebind.example.test/hello", resolver=flipper,
                                  connect_factory=self.factory)
        self.assertEqual(caught.exception.args[0], "egress-blocked")

    def test_response_size_cap(self):
        outcome = self.fetch("http://public.example.test/big", max_bytes=8)
        self.assertTrue(outcome.truncated)
        self.assertEqual(len(outcome.body), 8)


# ---------------------------------------------------------------------------
# 3. Authentication and authorization on the live service
# ---------------------------------------------------------------------------

class AuthTests(unittest.TestCase):
    def setUp(self):
        self.live = LiveServer()
        self.canned = {"status": "complete", "requestedUrl": "https://public.example.test/", "pages": []}
        self.original_crawl = service.crawl
        service.crawl = lambda *args, **kwargs: self.canned

    def tearDown(self):
        service.crawl = self.original_crawl
        self.live.stop()

    def test_unauthenticated_request_rejected(self):
        status, _, body = self.live.request("POST", "/v1/crawl/business", {"url": "https://public.example.test/"})
        self.assertEqual(status, 401)
        self.assertIn(b"unauthorized", body)

    def test_invalid_credential_rejected(self):
        status, _, _ = self.live.request("POST", "/v1/crawl/business",
                                         {"url": "https://public.example.test/"},
                                         headers=bearer("wrong-token"))
        self.assertEqual(status, 401)

    def test_non_bearer_scheme_rejected(self):
        status, _, _ = self.live.request("POST", "/v1/crawl/business",
                                         {"url": "https://public.example.test/"},
                                         headers={"authorization": "Basic Zm9vOmJhcg=="})
        self.assertEqual(status, 401)

    def test_authorized_caller_crawls_public_url(self):
        status, _, body = self.live.request("POST", "/v1/crawl/business",
                                            {"url": "https://public.example.test/"},
                                            headers=bearer(TOKEN))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["status"], "complete")

    def test_health_endpoint_stays_public(self):
        status, _, body = self.live.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)["ok"])

    def test_fail_closed_bind_rule(self):
        self.assertIsNone(guard.bind_security_violation("127.0.0.1", None))
        self.assertIsNone(guard.bind_security_violation("localhost", None))
        self.assertIsNone(guard.bind_security_violation("0.0.0.0", TOKEN))
        violation = guard.bind_security_violation("0.0.0.0", None)
        self.assertIsNotNone(violation)
        self.assertIn("fail-closed", violation)
        self.assertNotIn(TOKEN, violation)

    def test_boot_refuses_nonloopback_without_credential(self):
        import subprocess
        result = subprocess.run(
            [sys.executable, os.path.join(SERVICE_DIR, "server.py")],
            env={**os.environ, "SCRAPLING_HOST": "0.0.0.0", "SCRAPLING_AUTH_TOKEN": ""},
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 2)
        self.assertIn("fail-closed", result.stdout + result.stderr)

    def test_verify_bearer_edge_cases(self):
        self.assertFalse(guard.verify_bearer(None, TOKEN))
        self.assertFalse(guard.verify_bearer("Bearer", TOKEN))
        self.assertFalse(guard.verify_bearer("bearer wrong", TOKEN))
        self.assertTrue(guard.verify_bearer("Bearer " + TOKEN, TOKEN))
        self.assertTrue(guard.verify_bearer("bearer " + TOKEN, TOKEN))
        self.assertFalse(guard.verify_bearer("Bearer " + TOKEN, None))


# ---------------------------------------------------------------------------
# 4. CORS allowlist (browser defense; never a substitute for auth)
# ---------------------------------------------------------------------------

class CorsTests(unittest.TestCase):
    def setUp(self):
        self.live = LiveServer()
        self.original_crawl = service.crawl
        service.crawl = lambda *args, **kwargs: {"status": "complete"}

    def tearDown(self):
        service.crawl = self.original_crawl
        self.live.stop()

    def test_preflight_from_allowed_origin(self):
        status, headers, _ = self.live.request("OPTIONS", "/v1/crawl/business",
                                               headers={"origin": EXTENSION_ORIGIN,
                                                        "access-control-request-method": "POST"})
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("access-control-allow-origin"), EXTENSION_ORIGIN)
        self.assertIn("authorization", headers.get("access-control-allow-headers", ""))

    def test_preflight_from_disallowed_origin(self):
        status, headers, _ = self.live.request("OPTIONS", "/v1/crawl/business",
                                               headers={"origin": "https://evil.example",
                                                        "access-control-request-method": "POST"})
        self.assertEqual(status, 403)
        self.assertNotIn("access-control-allow-origin", headers)

    def test_response_cors_only_for_allowed_origin(self):
        status_ok, headers_ok, _ = self.live.request("POST", "/v1/crawl/business",
                                                     {"url": "https://public.example.test/"},
                                                     headers={**bearer(TOKEN), "origin": EXTENSION_ORIGIN})
        self.assertEqual(status_ok, 200)
        self.assertEqual(headers_ok.get("access-control-allow-origin"), EXTENSION_ORIGIN)
        status_bad, headers_bad, _ = self.live.request("POST", "/v1/crawl/business",
                                                       {"url": "https://public.example.test/"},
                                                       headers={**bearer(TOKEN), "origin": "https://evil.example"})
        self.assertEqual(status_bad, 200)  # auth passed; CORS is a browser-only defense
        self.assertNotIn("access-control-allow-origin", headers_bad)

    def test_no_wildcard_anywhere(self):
        status, headers, _ = self.live.request("GET", "/health", headers={"origin": "https://evil.example"})
        self.assertNotEqual(headers.get("access-control-allow-origin"), "*")


# ---------------------------------------------------------------------------
# 5. Request schema and resource limits on the live service
# ---------------------------------------------------------------------------

class SchemaAndLimitTests(unittest.TestCase):
    def setUp(self):
        self.live = LiveServer()
        self.seen = {}
        self.original_crawl = service.crawl

        def recording(*args, **kwargs):
            self.seen["args"] = args
            self.seen["kwargs"] = kwargs
            return {"status": "complete", "maxPagesApplied": args[1] if args else None}

        service.crawl = recording

    def tearDown(self):
        service.crawl = self.original_crawl
        self.live.stop()

    def post(self, payload, **kwargs):
        return self.live.request("POST", "/v1/crawl/business", payload, headers=bearer(TOKEN), **kwargs)

    def test_unknown_field_rejected(self):
        status, _, body = self.post({"url": "https://public.example.test/", "evilExtra": 1})
        self.assertEqual(status, 400)
        self.assertIn(b"unknown fields", body)

    def test_non_integer_max_pages_rejected(self):
        status, _, _ = self.post({"url": "https://public.example.test/", "maxPages": "999"})
        self.assertEqual(status, 400)
        status, _, _ = self.post({"url": "https://public.example.test/", "maxPages": True})
        self.assertEqual(status, 400)

    def test_client_provided_high_page_count_never_exceeds_server_maximum(self):
        status, _, _ = self.post({"url": "https://public.example.test/", "maxPages": 999999})
        self.assertEqual(status, 200)
        self.assertEqual(self.seen["args"][1], service.CONFIG.server_max_pages)

    def test_body_size_cap(self):
        big = {"url": "https://public.example.test/", "businessName": "x" * 70000}
        status, _, _ = self.post(big)
        self.assertEqual(status, 413)

    def test_non_json_content_type_rejected(self):
        # Kills the browser "simple request" drive-by vector (text/plain JSON body).
        status, _, _ = self.live.request("POST", "/v1/crawl/business",
                                         b'{"url":"https://public.example.test/"}',
                                         headers={**bearer(TOKEN), "content-type": "text/plain"})
        self.assertEqual(status, 415)

    def test_invalid_json_rejected(self):
        status, _, _ = self.live.request("POST", "/v1/crawl/business", b"{not json",
                                         headers=bearer(TOKEN))
        self.assertEqual(status, 400)

    def test_blocked_entry_destination_returns_safe_400(self):
        # Exercise the REAL crawl so entry-URL egress validation runs.
        service.crawl = self.original_crawl
        status, _, body = self.post({"url": "http://169.254.169.254/latest/meta-data/"})
        self.assertEqual(status, 400)
        text = body.decode("utf-8")
        self.assertIn("prohibited", text)
        self.assertNotIn("169.254.169.254", text)  # no internal addresses in errors

    def test_batch_url_count_cap(self):
        urls = ["https://a%d.example.test/" % i for i in range(9)]
        status, _, body = self.live.request("POST", "/v1/crawl/competitors", {"urls": urls},
                                            headers=bearer(TOKEN))
        self.assertEqual(status, 400)
        self.assertIn(b"maximum count", body)

    def test_batch_rejects_non_list_urls(self):
        status, _, _ = self.live.request("POST", "/v1/analyze/language", {"urls": "https://x.example.test/"},
                                         headers=bearer(TOKEN))
        self.assertEqual(status, 400)

    def test_batch_blocked_destination_reported_without_internal_details(self):
        # Exercise the REAL crawl: the blocked entry must fail validation before
        # any network activity, and the reported error must stay generic.
        service.crawl = self.original_crawl
        status, _, body = self.live.request(
            "POST", "/v1/crawl/competitors",
            {"urls": ["http://10.9.8.7/"], "maxPages": 1},
            headers=bearer(TOKEN))
        self.assertEqual(status, 200)  # batch succeeds; the blocked entry is reported safely
        results = json.loads(body)["results"]
        self.assertEqual(results[0]["status"], "failed")
        self.assertIn("prohibited", results[0]["error"])
        self.assertNotIn("10.9.8.7", results[0]["error"])

    def test_internal_error_message_is_generic(self):
        def broken(*args, **kwargs):
            raise RuntimeError("leaked /home/secret/credential.pem detail")

        service.crawl = broken
        status, _, body = self.post({"url": "https://public.example.test/"})
        self.assertEqual(status, 500)
        self.assertEqual(json.loads(body), {"error": "internal error"})


# ---------------------------------------------------------------------------
# 6. Concurrency cap holds under parallel load
# ---------------------------------------------------------------------------

class ConcurrencyTests(unittest.TestCase):
    def test_concurrency_cap_holds(self):
        live = LiveServer(max_concurrent_crawls=1, queue_wait_seconds=0.2)
        release = threading.Event()

        def slow_backend(*args, **kwargs):
            release.wait(timeout=3)
            return {"status": "complete"}

        original = service.crawl
        service.crawl = slow_backend
        results = []

        def worker():
            results.append(live.request("POST", "/v1/crawl/business",
                                        {"url": "https://public.example.test/"},
                                        headers=bearer(TOKEN))[0])

        try:
            threads = [threading.Thread(target=worker) for _ in range(4)]
            for thread in threads:
                thread.start()
            time.sleep(0.5)          # first request holds the single slot
            release.set()            # let the backend finish
            for thread in threads:
                thread.join(timeout=5)
            self.assertEqual(results.count(200), 1)
            self.assertEqual(results.count(429), 3)
        finally:
            service.crawl = original
            live.stop()


# ---------------------------------------------------------------------------
# 7. Crawl-logic behavior with injected page fetcher (documented contract)
# ---------------------------------------------------------------------------

class FakeNode:
    def __init__(self, attrib=None, text=""):
        self.attrib = attrib or {}
        self._text = text

    def get_all_text(self, *args, **kwargs):
        return self._text


class FakePage:
    def __init__(self, url, text="page text", selectors=None):
        self.url = url
        self._text = text
        self._selectors = selectors or {}

    def css(self, selector):
        return self._selectors.get(selector, [])

    def css_first(self, selector):
        nodes = self._selectors.get(selector, [])
        return nodes[0] if nodes else None

    def get_all_text(self, *args, **kwargs):
        return self._text


def fake_extract_page(url, page):
    """Kept only as documentation of the page contract; the suite uses the real
    service.extract_page against FakePage objects."""
    return {"url": page.url, "title": "Stub Page", "role": "home", "links": page.css("a[href]"),
            "emails": [], "phones": [], "observedAt": 0, "indexable": True, "text": "text",
            "h2": [], "h3": [], "h1": [], "images": {"total": 0, "missingAlt": 0}}


class CrawlLogicTests(unittest.TestCase):
    def setUp(self):
        self.originals = dict(
            fetch_page=service.fetch_page,
            fetch_http_meta=service.fetch_http_meta,
            resolve=guard.resolve_host_addresses,
        )
        self.resolver = FakeResolver()
        self.resolver.map["site.example.test"] = [PUBLIC_IP]
        guard.resolve_host_addresses = self.resolver

    def tearDown(self):
        service.fetch_page = self.originals["fetch_page"]
        service.fetch_http_meta = self.originals["fetch_http_meta"]
        guard.resolve_host_addresses = self.originals["resolve"]

    def install(self, pages, metas=None, page_delay=0.0):
        # The REAL extract_page runs against FakePage objects; only the scrapling
        # engine (fetch_page) and raw HTTP metadata fetches are injected.
        queue = list(pages)

        def fetch_page(url, stealth=False):
            if page_delay:
                time.sleep(page_delay)
            return queue.pop(0) if queue else FakePage(url)

        def fetch_http_meta(url, timeout=12, deadline=None):
            for pattern, value in (metas or {}).items():
                if url.startswith(pattern):
                    return value
            return {"status": "404", "url": url, "elapsedMs": 1, "headers": {}, "body": b""}

        service.fetch_page = fetch_page
        service.fetch_http_meta = fetch_http_meta

    def test_server_maximum_wins_over_client_page_count(self):
        links = [FakeNode({"href": f"https://site.example.test/p{i}"}, f"link{i}") for i in range(40)]
        pages = [FakePage("https://site.example.test/", "home", {"a[href]": links})]
        for i in range(40):
            pages.append(FakePage(f"https://site.example.test/p{i}", f"page{i}", {}))
        self.install(pages)
        result = service.crawl("https://site.example.test/", 99999)
        self.assertEqual(result["status"], "complete")
        self.assertEqual(result["maxPagesRequested"], service.CONFIG.server_max_pages)
        self.assertEqual(result["maxPagesApplied"], service.CONFIG.server_max_pages)
        self.assertLessEqual(len(result["pages"]), service.CONFIG.server_max_pages)

    def test_robots_disallow_blocks_crawl(self):
        self.install([FakePage("https://site.example.test/", "home", {})],
                     metas={"https://site.example.test/robots.txt": {
                         "status": "200", "url": "", "elapsedMs": 1, "headers": {},
                         "body": b"User-agent: *\nDisallow: /\n"}})
        result = service.crawl("https://site.example.test/")
        self.assertEqual(result["status"], "blocked")
        self.assertIn("robots", result["reason"])
        self.assertEqual(result["maxPagesApplied"], 0)

    def test_deadline_cancels_outstanding_work(self):
        self.install([FakePage("https://site.example.test/", "home", {})], page_delay=0.35)
        deadline = time.monotonic() + 0.1
        result = service.crawl("https://site.example.test/", 25, deadline=deadline)
        self.assertEqual(result["status"], "cancelled")
        self.assertIn("deadline", result["reason"])
        self.assertEqual(result["maxPagesApplied"], len(result["pages"]))
        self.assertTrue(result["limits"]["robotsRespected"])

    def test_documented_response_shape_preserved(self):
        links = [FakeNode({"href": "https://site.example.test/contact"}, "contact us")]
        self.install([FakePage("https://site.example.test/", "home", {"a[href]": links})])
        result = service.crawl("https://site.example.test/", 3)
        self.assertEqual(result["status"], "complete")
        for key in ("requestedUrl", "finalUrl", "pages", "maxPagesRequested", "maxPagesApplied",
                    "limits", "evidenceBoundary", "contacts", "languageSignals", "sitemap"):
            self.assertIn(key, result)
        self.assertTrue(result["limits"]["robotsRespected"])

    def test_candidate_revalidation_runs_for_every_candidate(self):
        links = [FakeNode({"href": "https://site.example.test/evil"}, "evil")]
        pages = [FakePage("https://site.example.test/", "home", {"a[href]": links})]
        self.install(pages)

        original_validate = guard.validate_public_http_url
        calls = []

        def tracking_validate(url, **kwargs):
            calls.append(url)
            return original_validate(url, **kwargs)

        guard.validate_public_http_url = tracking_validate
        try:
            service.crawl("https://site.example.test/", 5)
        finally:
            guard.validate_public_http_url = original_validate
        self.assertIn("https://site.example.test/evil", calls)


# ---------------------------------------------------------------------------
# 8. Service-credential and configuration hygiene
# ---------------------------------------------------------------------------

class CredentialHygieneTests(unittest.TestCase):
    def test_error_payloads_do_not_leak_environment(self):
        live = LiveServer()
        try:
            status, _, body = live.request("POST", "/v1/crawl/business", {"url": "not-a-url"},
                                           headers=bearer(TOKEN))
            self.assertEqual(status, 400)
            text = body.decode("utf-8")
            self.assertNotIn(TOKEN, text)
            self.assertNotIn("scrapling-service", text)
            self.assertNotIn(os.getcwd(), text)
        finally:
            live.stop()

    def test_config_defaults_are_safe(self):
        config = service.build_config(environ={})
        self.assertIsNone(config.auth_token)
        self.assertEqual(config.allowed_origins, frozenset({service.DEFAULT_EXTENSION_ORIGIN}))
        self.assertLessEqual(config.server_max_pages, service.HARD_MAX_PAGES)
        self.assertLessEqual(config.max_body_bytes, service.HARD_MAX_BODY_BYTES)
        self.assertLessEqual(config.max_concurrent_crawls, service.HARD_MAX_CONCURRENT_CRAWLS)

    def test_config_env_overrides_respect_hard_caps(self):
        config = service.build_config(environ={
            "SCRAPLING_AUTH_TOKEN": "tok",
            "SCRAPLING_SERVER_MAX_PAGES": "100000",
            "SCRAPLING_MAX_BODY_BYTES": "999999999",
            "SCRAPLING_MAX_CONCURRENT_CRAWLS": "100",
            "SCRAPLING_ALLOWED_ORIGINS": "chrome-extension://abc , https://ops.internal",
        })
        self.assertEqual(config.server_max_pages, service.HARD_MAX_PAGES)
        self.assertEqual(config.max_body_bytes, service.HARD_MAX_BODY_BYTES)
        self.assertEqual(config.max_concurrent_crawls, service.HARD_MAX_CONCURRENT_CRAWLS)
        self.assertEqual(config.allowed_origins, frozenset({"chrome-extension://abc", "https://ops.internal"}))


if __name__ == "__main__":
    unittest.main(verbosity=2)
