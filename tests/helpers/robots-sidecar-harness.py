#!/usr/bin/env python3
"""Drives the Scrapling sidecar's robots.txt policy (ticket W0-02) against a local
stand-in origin. Used by tests/pairs/robots-fail-closed.

Input on stdin (JSON):
  {"standIn": [host, port], "refused": [host, port], "addresses": {hostname: ip},
   "refusedHosts": [...], "unresolvable": [...], "operations": [...]}

Every hostname resolves, through an injected resolver, to a public address so the
egress guard accepts it; the connect factory then dials the local stand-in (or a
closed port for refusedHosts) instead. No request leaves the machine. Each dial is
recorded with the validated address it pretended to reach.

Operations: "policy" (robots_policy + decisions), "allowed" (robots_allowed),
"rules" (pure rule evaluation) and "crawl" (crawl() with injected page fetches).
The result list is printed as one JSON document on stdout.
"""
import json
import os
import socket
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SERVICE_DIR = os.path.join(os.path.dirname(os.path.dirname(HERE)), "scrapling-service")
sys.path.insert(0, SERVICE_DIR)

import guard  # noqa: E402
import server  # noqa: E402

DEFAULT_ADDRESS = "93.184.216.34"
REFUSED_ADDRESS = "93.184.216.99"


class FakeNode:
    def __init__(self, attrib=None, text=""):
        self.attrib = attrib or {}
        self._text = text

    def get_all_text(self, *args, **kwargs):
        return self._text


class FakePage:
    def __init__(self, url, links=()):
        self.url = url
        self._selectors = {"a[href]": [FakeNode({"href": href}, href) for href in links]}

    def css(self, selector):
        return self._selectors.get(selector, [])

    def css_first(self, selector):
        nodes = self._selectors.get(selector, [])
        return nodes[0] if nodes else None

    def get_all_text(self, *args, **kwargs):
        return "stand-in page text"


def deadline_from(spec):
    if spec is None:
        return None
    if spec == "spent":
        return time.monotonic() - 1.0
    return time.monotonic() + float(spec)


def main():
    # UTF-8 explicitly: under -I the console code page would decode stdin on Windows.
    spec = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    stand_in = tuple(spec["standIn"])
    refused = tuple(spec["refused"])
    addresses = {k.lower(): v for k, v in (spec.get("addresses") or {}).items()}
    for host in spec.get("refusedHosts") or []:
        addresses[host.lower()] = REFUSED_ADDRESS
    unresolvable = {h.lower() for h in spec.get("unresolvable") or []}
    dials = []

    def resolver(host):
        host = host.lower().rstrip(".")
        if host in unresolvable:
            raise guard.GuardError("dns-resolution-failed", "destination could not be resolved")
        return [guard.ipaddress.ip_address(addresses.get(host, DEFAULT_ADDRESS))]

    class Dialer:
        # A callable object, not a function: the guard keeps connect_factory as a class
        # attribute of the connection, where a plain function would bind as a method.
        def __call__(self, addr, port, timeout):
            dials.append([str(addr), int(port)])
            target = refused if str(addr) == REFUSED_ADDRESS else stand_in
            return socket.create_connection(target, timeout=timeout if timeout else 5)

    dialer = Dialer()
    real_urlopen = guard.guarded_urlopen

    def routed_urlopen(url, **kwargs):
        kwargs.setdefault("resolver", resolver)
        kwargs.setdefault("connect_factory", dialer)
        return real_urlopen(url, **kwargs)

    guard.resolve_host_addresses = resolver
    guard.guarded_urlopen = routed_urlopen
    server.DEFAULT_DELAY = 0.0

    results = []
    real_stdout, sys.stdout = sys.stdout, sys.stderr
    try:
        for op in spec["operations"]:
            kind = op["op"]
            before = len(dials)
            if kind == "policy":
                saved_timeout = server.ROBOTS_FETCH_TIMEOUT_SECONDS
                if op.get("timeout") is not None:
                    server.ROBOTS_FETCH_TIMEOUT_SECONDS = float(op["timeout"])
                try:
                    policy = server.robots_policy(op["url"], deadline=deadline_from(op.get("deadline")))
                finally:
                    server.ROBOTS_FETCH_TIMEOUT_SECONDS = saved_timeout
                results.append({
                    "availability": policy.availability, "reason": policy.reason,
                    "httpStatus": policy.http_status, "finalUrl": policy.final_url,
                    "contentType": policy.content_type, "truncated": policy.truncated,
                    "decisions": {url: policy.decision(url) for url in op.get("check", [])},
                    "dials": dials[before:],
                })
            elif kind == "allowed":
                results.append({"allowed": server.robots_allowed(op["url"], deadline=deadline_from(op.get("deadline"))),
                                "dials": dials[before:]})
            elif kind == "rules":
                verdicts = []
                for vector in op["vectors"]:
                    groups = server.parse_robots_txt(vector["robots"])
                    verdicts.append(server.evaluate_robots_rules(groups, vector["url"], vector.get("token")))
                results.append({"verdicts": verdicts})
            elif kind == "crawl":
                site = op.get("pages") or {}
                fetched = []

                def fetch_page(url, stealth=False):
                    fetched.append(url)
                    return FakePage(url, site.get(url, []))

                saved_fetch = server.fetch_page
                server.fetch_page = fetch_page
                try:
                    result = server.crawl(op["url"], op.get("maxPages", 5), deadline=deadline_from(op.get("deadline", 60)))
                finally:
                    server.fetch_page = saved_fetch
                results.append({
                    "status": result.get("status"), "reason": result.get("reason"),
                    "robotsStatus": result.get("robotsStatus"), "robotsDecision": result.get("robotsDecision"),
                    "robots": {k: (result.get("robots") or {}).get(k) for k in ("status", "availability", "httpStatus", "sitemapReferences")},
                    "maxPagesApplied": result.get("maxPagesApplied"),
                    "pageUrls": [page.get("url") for page in result.get("pages", [])],
                    "fetchedPages": fetched,
                })
            else:
                raise ValueError("unknown operation: " + kind)
    finally:
        sys.stdout = real_stdout
    json.dump(results, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
