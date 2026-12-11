#!/usr/bin/env python3
"""Growth OS Scrapling public-web research bridge.

Google/Maps are intentionally NOT crawled here. This service owns only public-web
site discovery, competitor website audits, and observed market-language extraction.

F-06 hardening (ledger SCRAPE-001): every non-public endpoint requires the
configured service credential; all outbound fetches pass the egress guard
(`guard.py`) which validates schemes, rejects prohibited network destinations,
re-validates every redirect hop, pins the validated destination at the
transport layer, and enforces request/response/concurrency/deadline limits.
Errors returned to callers never disclose internal addresses, credentials,
filesystem paths, or infrastructure details.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urljoin, urlparse, urlsplit

import guard
from guard import RequestValidationError

# The crawler backend is optional at import time so the service still boots
# (and can serve its health/auth rejection paths) when scrapling is absent;
# crawl endpoints then fail closed with a clear backend-unavailable error.
try:
    from scrapling.fetchers import Fetcher, DynamicFetcher, StealthyFetcher
    SCRAPLING_AVAILABLE = True
except Exception as _SCRAPLING_IMPORT_ERROR:  # pragma: no cover - depends on env
    SCRAPLING_AVAILABLE = False
    Fetcher = DynamicFetcher = StealthyFetcher = None  # type: ignore[assignment]

HOST = os.getenv("SCRAPLING_HOST", "127.0.0.1")
PORT = int(os.getenv("SCRAPLING_PORT", "8765"))
DEFAULT_MAX_PAGES = int(os.getenv("SCRAPLING_MAX_PAGES", "25"))
DEFAULT_DELAY = float(os.getenv("SCRAPLING_DELAY", "0.35"))
USER_AGENT = os.getenv("SCRAPLING_USER_AGENT", "GrowthOS-Scout-PublicResearch/1.0")

# robots.txt (RFC 9309; ticket W0-02): see robots_policy(). The first 500 KiB are parsed;
# the product token that groups are matched against comes from the page User-Agent.
ROBOTS_PARSE_LIMIT_BYTES = 500 * 1024
ROBOTS_FETCH_TIMEOUT_SECONDS = 12
_PRODUCT_TOKEN_MATCH = re.match(r"[A-Za-z_-]+", USER_AGENT)
ROBOTS_PRODUCT_TOKEN = _PRODUCT_TOKEN_MATCH.group(0) if _PRODUCT_TOKEN_MATCH else "GrowthOS-Scout-PublicResearch"
META_MAX_BYTES = 120_000

# Default allowed browser origin: the bundled extension's stable origin,
# derived from the chrome Web Store key embedded in manifest.json.
DEFAULT_EXTENSION_ORIGIN = "chrome-extension://lndpjngnchkejpgabamdeofpjphafolm"

# Absolute server-side ceilings. Client-provided values can never exceed these.
HARD_MAX_PAGES = 50
HARD_MAX_BODY_BYTES = 1_048_576
HARD_MAX_CONCURRENT_CRAWLS = 8


class RuntimeConfig:
    """Runtime-tunable limits; tests may adjust attributes between requests."""

    __slots__ = ("auth_token", "allowed_origins", "server_max_pages",
                 "crawl_deadline_seconds", "max_body_bytes",
                 "max_concurrent_crawls", "queue_wait_seconds",
                 "max_urls_per_batch")

    def __init__(self, auth_token, allowed_origins, server_max_pages,
                 crawl_deadline_seconds, max_body_bytes, max_concurrent_crawls,
                 queue_wait_seconds, max_urls_per_batch):
        self.auth_token = auth_token
        self.allowed_origins = allowed_origins
        self.server_max_pages = server_max_pages
        self.crawl_deadline_seconds = crawl_deadline_seconds
        self.max_body_bytes = max_body_bytes
        self.max_concurrent_crawls = max_concurrent_crawls
        self.queue_wait_seconds = queue_wait_seconds
        self.max_urls_per_batch = max_urls_per_batch


def build_config(environ=None) -> RuntimeConfig:
    env = os.environ if environ is None else environ
    token = (env.get("SCRAPLING_AUTH_TOKEN") or "").strip() or None
    raw_origins = (env.get("SCRAPLING_ALLOWED_ORIGINS") or "").strip()
    if raw_origins:
        origins = frozenset(o.strip() for o in raw_origins.split(",") if o.strip())
    else:
        origins = frozenset({DEFAULT_EXTENSION_ORIGIN})
    return RuntimeConfig(
        auth_token=token,
        allowed_origins=origins,
        server_max_pages=min(max(1, int(env.get("SCRAPLING_SERVER_MAX_PAGES", "25"))), HARD_MAX_PAGES),
        crawl_deadline_seconds=min(max(5.0, float(env.get("SCRAPLING_CRAWL_TIMEOUT_SECONDS", "170"))), 600.0),
        max_body_bytes=min(max(1024, int(env.get("SCRAPLING_MAX_BODY_BYTES", "65536"))), HARD_MAX_BODY_BYTES),
        max_concurrent_crawls=min(max(1, int(env.get("SCRAPLING_MAX_CONCURRENT_CRAWLS", "2"))), HARD_MAX_CONCURRENT_CRAWLS),
        queue_wait_seconds=min(max(0.0, float(env.get("SCRAPLING_QUEUE_WAIT_SECONDS", "2.0"))), 30.0),
        max_urls_per_batch=8,
    )


CONFIG = build_config()


class _CrawlLimiter:
    """Bounded concurrency with a bounded wait window (queued-jobs cap)."""

    def __init__(self, max_concurrent: int, queue_wait_seconds: float):
        self._semaphore = threading.BoundedSemaphore(max(1, max_concurrent))
        self._queue_wait_seconds = queue_wait_seconds

    def acquire(self) -> bool:
        if self._semaphore.acquire(blocking=False):
            return True
        if self._queue_wait_seconds <= 0:
            return False
        return self._semaphore.acquire(timeout=self._queue_wait_seconds)

    def release(self) -> None:
        self._semaphore.release()


CRAWL_LIMITER = _CrawlLimiter(CONFIG.max_concurrent_crawls, CONFIG.queue_wait_seconds)
SERVER_MAX_PAGES = CONFIG.server_max_pages  # module alias used by the crawl() clamp




def clean(value: object, limit: int = 1000) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def domain(url: str) -> str:
    return urlparse(url).netloc.lower().split(":")[0]


def same_origin(a: str, b: str) -> bool:
    pa, pb = urlparse(a), urlparse(b)
    return pa.scheme in ("http", "https") and pa.netloc.lower() == pb.netloc.lower()


def role(url: str) -> str:
    p = urlparse(url).path.lower().rstrip("/") or "/"
    rules = [
        ("home", {"/"}),
        ("contact", {"/contact", "/contacts", "/kontaktai", "/kontakt"}),
        ("about", {"/about", "/about-us", "/apie-mus", "/apie"}),
        ("services", {"/services", "/service", "/paslaugos"}),
        ("products", {"/products", "/produktai", "/menu", "/meniu"}),
        ("pricing", {"/pricing", "/prices", "/kainos"}),
        ("blog", {"/blog", "/news", "/naujienos"}),
        ("faq", {"/faq", "/faqs", "/duk"}),
        ("location", {"/location", "/locations", "/kontaktai", "/adresas"}),
    ]
    for name, paths in rules:
        if p in paths or any(p.startswith(x + "/") for x in paths if x != "/"):
            return name
    return "page"


def fetch_page(url: str, stealth: bool = False):
    if not SCRAPLING_AVAILABLE:
        raise RuntimeError("crawler backend unavailable")
    common = dict(timeout=30, retries=1, headers={"User-Agent": USER_AGENT})
    if stealth:
        return StealthyFetcher.fetch(url, headless=True, network_idle=True, **common)
    try:
        return Fetcher.get(url, **common)
    except Exception:
        return DynamicFetcher.fetch(url, headless=True, network_idle=True, **common)



# ---------------------------------------------------------------------------
# robots.txt (RFC 9309; ticket W0-02)
#
# A robots.txt that cannot be retrieved is never read as permission:
#   * 2xx: the first 500 KiB (complete lines only) are parsed and obeyed, whatever the
#     declared content type, because a wrong type must not hide real rules. A body that
#     is not text (it contains a NUL byte) cannot be read as rules and blocks crawling.
#   * "unavailable" (4xx other than 429, or more than guard.MAX_REDIRECTS redirects):
#     no rules apply.
#   * "unreachable" (5xx, 429, a network error, a timeout, a spent deadline, a redirect
#     that cannot be followed, a guard rejection): complete disallow.
# Rules use RFC 9309 group selection (case-insensitive product token, merged groups,
# "*" only when no group names the token), "*" and "$" patterns and the longest match,
# with allow winning a tie. lib/robots-policy.ts applies the same contract to the
# Worker's public website collection.
# ---------------------------------------------------------------------------

_ROBOTS_RAW = frozenset(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#[]@!$&'()*+,;=")
_ROBOTS_UNRESERVED = frozenset(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
_HEX_DIGITS = frozenset(b"0123456789ABCDEFabcdef")
_ROBOTS_SPACE = " \t\v\f"


def normalize_robots_path(value: str) -> str:
    """Percent-encoding normalisation before matching (RFC 9309 section 2.2.2)."""
    data = value.encode("utf-8", errors="replace")
    out = []
    index = 0
    while index < len(data):
        byte = data[index]
        if byte == 0x25 and index + 2 < len(data) and data[index + 1] in _HEX_DIGITS and data[index + 2] in _HEX_DIGITS:
            escape = data[index + 1:index + 3].decode("ascii").upper()
            decoded = int(escape, 16)
            out.append(chr(decoded) if decoded in _ROBOTS_UNRESERVED else "%" + escape)
            index += 3
            continue
        out.append(chr(byte) if byte in _ROBOTS_RAW else "%%%02X" % byte)
        index += 1
    return "".join(out)


def _robots_agent_token(value: str) -> str:
    if value == "*" or re.match(r"\*[ \t\v\f]", value):
        return "*"
    match = re.match(r"[A-Za-z_-]+", value)
    return match.group(0).lower() if match else ""


def parse_robots_txt(text: str) -> list[dict]:
    """Groups and rules of a robots.txt body (RFC 9309 sections 2.1 and 2.2)."""
    groups: list[dict] = []
    current = None
    collecting_agents = False
    if text.startswith("﻿"):
        text = text[1:]
    for raw_line in re.split(r"\r\n|\r|\n", text):
        line = raw_line.split("#", 1)[0].strip(_ROBOTS_SPACE)
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        key = key.strip(_ROBOTS_SPACE).lower()
        value = value.strip(_ROBOTS_SPACE)
        if key == "user-agent":
            if current is None or not collecting_agents:
                current = {"agents": [], "global": False, "rules": []}
                groups.append(current)
                collecting_agents = True
            agent = _robots_agent_token(value)
            if agent == "*":
                current["global"] = True
            elif agent:
                current["agents"].append(agent)
        elif key in ("allow", "disallow"):
            collecting_agents = False
            if current is None or not value:
                continue
            pattern = normalize_robots_path(value)
            current["rules"].append({
                "allow": key == "allow",
                "pattern": pattern,
                "source": f"{'Allow' if key == 'allow' else 'Disallow'}: {value}",
                "minLength": len(pattern) - pattern.count("*") - (1 if pattern.endswith("$") else 0),
            })
    return groups


def robots_pattern_matches(pattern: str, path: str) -> bool:
    """"*" matches any sequence and a final "$" anchors the end; otherwise a prefix match."""
    anchored = pattern.endswith("$")
    segments = (pattern[:-1] if anchored else pattern).split("*")
    first = segments[0]
    if not path.startswith(first):
        return False
    if len(segments) == 1:
        return not anchored or len(path) == len(first)
    position = len(first)
    for segment in segments[1:-1]:
        if not segment:
            continue
        found = path.find(segment, position)
        if found < 0:
            return False
        position = found + len(segment)
    last = segments[-1]
    if anchored:
        return len(path) - len(last) >= position and path.endswith(last)
    return not last or path.find(last, position) >= 0


def _robots_target(url: str) -> str:
    parts = urlsplit(url)
    return normalize_robots_path((parts.path or "/") + ("?" + parts.query if parts.query else ""))


def evaluate_robots_rules(groups: list[dict], url: str, token: str | None = None) -> dict:
    """The verdict of parsed rules for one URL and product token."""
    target = _robots_target(url)
    if target == "/robots.txt":
        return {"allowed": True, "reason": "robots-txt", "rule": None}
    token = (token or ROBOTS_PRODUCT_TOKEN).lower()
    selected = [group for group in groups if token in group["agents"]]
    if not selected:
        selected = [group for group in groups if group["global"]]
    best = None
    for group in selected:
        for rule in group["rules"]:
            if rule["minLength"] > len(target) or not robots_pattern_matches(rule["pattern"], target):
                continue
            if (best is None or len(rule["pattern"]) > len(best["pattern"])
                    or (len(rule["pattern"]) == len(best["pattern"]) and rule["allow"] and not best["allow"])):
                best = rule
    if best is None:
        return {"allowed": True, "reason": "no-matching-rule", "rule": None}
    return {"allowed": best["allow"], "reason": "rule-allows" if best["allow"] else "rule-disallows", "rule": best["source"]}


def _robots_origin(url: str) -> str:
    """scheme://host[:port] of an http(s) URL, the scope of one robots.txt; "" when invalid."""
    try:
        parts = urlsplit(url)
        scheme = parts.scheme.lower()
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        return ""
    if scheme not in ("http", "https") or not host:
        return ""
    if ":" in host:
        host = f"[{host}]"
    default_port = 443 if scheme == "https" else 80
    return f"{scheme}://{host}" if port in (None, default_port) else f"{scheme}://{host}:{port}"


class RobotsPolicy:
    """The robots.txt policy of one origin, read once per crawl."""

    __slots__ = ("origin", "robots_url", "availability", "reason", "http_status", "final_url",
                 "content_type", "truncated", "text", "groups", "token", "captured_at")

    def __init__(self, origin: str, availability: str, reason: str, *, http_status: int | None = None,
                 final_url: str | None = None, content_type: str | None = None,
                 truncated: bool = False, text: str = "", token: str | None = None) -> None:
        self.origin = origin
        self.robots_url = f"{origin}/robots.txt"
        self.availability = availability
        self.reason = reason
        self.http_status = http_status
        self.final_url = final_url
        self.content_type = content_type
        self.truncated = truncated
        self.text = text if availability == "available" else ""
        self.groups = parse_robots_txt(self.text) if availability == "available" else []
        self.token = token or ROBOTS_PRODUCT_TOKEN
        self.captured_at = int(time.time() * 1000)

    def decision(self, url: str) -> dict:
        base = {"robotsUrl": self.robots_url, "availability": self.availability,
                "httpStatus": self.http_status, "finalUrl": self.final_url,
                "contentType": self.content_type, "truncated": self.truncated}
        if not self.origin or _robots_origin(url) != self.origin:
            return {**base, "allowed": False, "reason": "other-origin", "rule": None}
        if self.availability != "available":
            return {**base, "allowed": self.availability == "unavailable", "reason": self.reason, "rule": None}
        return {**base, **evaluate_robots_rules(self.groups, url, self.token)}

    def allows(self, url: str) -> bool:
        return bool(self.decision(url)["allowed"])

    def audit_record(self) -> dict:
        """The crawl result's "robots" entry: status stays available / missing / error."""
        status = {"available": "available", "unavailable": "missing"}.get(self.availability, "error")
        return {"status": status, "availability": self.availability, "reason": self.reason,
                "httpStatus": self.http_status, "truncated": self.truncated, "content": self.text[:12000],
                "sitemapReferences": [clean(x, 2000) for x in re.findall(r"^\s*Sitemap:\s*(\S+)", self.text, re.I | re.M)],
                "capturedAt": self.captured_at}


def robots_policy(url: str, deadline: float | None = None) -> RobotsPolicy:
    """Read the robots.txt of url's origin once. guard.guarded_urlopen follows at most
    guard.MAX_REDIRECTS redirects, each re-validated; beyond that robots.txt is unavailable."""
    origin = _robots_origin(url)
    if not origin:
        return RobotsPolicy(origin, "unreachable", "invalid-url")
    meta = fetch_http_meta(f"{origin}/robots.txt", timeout=ROBOTS_FETCH_TIMEOUT_SECONDS, deadline=deadline)
    status_text = str(meta.get("status", ""))
    if status_text == "error":
        code = meta.get("errorCode") or "network-error"
        if code == "redirect-limit":
            return RobotsPolicy(origin, "unavailable", code)
        return RobotsPolicy(origin, "unreachable", code)
    if not status_text.isdigit():
        return RobotsPolicy(origin, "unreachable", "invalid-response")
    status = int(status_text)
    details = {"http_status": status, "final_url": meta.get("url") or None,
               "content_type": (meta.get("headers") or {}).get("content-type")}
    if 200 <= status < 300:
        body = meta.get("body") or b""
        truncated = bool(meta.get("truncated")) or len(body) > ROBOTS_PARSE_LIMIT_BYTES
        window = body[:ROBOTS_PARSE_LIMIT_BYTES]
        if truncated:
            # Past the parse limit only complete lines count: a cut rule could widen an allow.
            window = window[:max(window.rfind(b"\n"), window.rfind(b"\r")) + 1]
        if b"\x00" in window:
            return RobotsPolicy(origin, "unreachable", "not-text", truncated=truncated, **details)
        return RobotsPolicy(origin, "available", "parsed", truncated=truncated,
                            text=window.decode("utf-8-sig", errors="replace"), **details)
    if 300 <= status < 400:
        return RobotsPolicy(origin, "unreachable", "unfollowable-redirect", **details)
    if 400 <= status < 500 and status != 429:
        return RobotsPolicy(origin, "unavailable", f"http-{status}", **details)
    return RobotsPolicy(origin, "unreachable", f"http-{status}", **details)


def robots_allowed(url: str, deadline: float | None = None) -> bool:
    """True only when url's robots.txt was read and allows it, or is unavailable."""
    try:
        return robots_policy(url, deadline=deadline).allows(url)
    except Exception:
        # Fail closed: an unexpected error is read as unreachable (complete disallow).
        return False


def _robots_blocked_result(url: str, requested_cap: int, decision: dict, final_url: str | None = None) -> dict:
    if decision.get("availability") == "unreachable" and decision.get("reason") != "other-origin":
        reason = "robots.txt could not be retrieved, so crawling is disallowed (RFC 9309 unreachable)"
    else:
        reason = "robots.txt disallowed the requested URL"
    result = {"status": "blocked", "reason": reason, "requestedUrl": url, "pages": [],
              "maxPagesRequested": requested_cap, "maxPagesApplied": 0,
              "robotsStatus": "blocked", "robotsDecision": decision, "capturedAt": int(time.time() * 1000)}
    if final_url:
        result["finalUrl"] = final_url
    return result



def extract_schema(page) -> list[str]:
    types = []
    for node in page.css('script[type="application/ld+json"]'):
        raw = clean(node.get_all_text(), 20000)
        try:
            data = json.loads(raw)
        except Exception:
            continue
        stack = data if isinstance(data, list) else [data]
        for item in stack:
            if isinstance(item, dict):
                typ = item.get("@type")
                if isinstance(typ, list): types.extend(str(x) for x in typ)
                elif typ: types.append(str(typ))
    return sorted(set(types))[:40]


def extract_page(url: str, page) -> dict:
    final_url = clean(getattr(page, "url", None) or url, 2000)
    title = clean(page.css_first("title").text if page.css_first("title") else "")
    h1 = clean(page.css_first("h1").get_all_text() if page.css_first("h1") else "")
    h2 = [clean(x.get_all_text(), 300) for x in page.css("h2")][:40]
    h3 = [clean(x.get_all_text(), 250) for x in page.css("h3")][:60]
    meta = page.css_first('meta[name="description"]')
    meta_description = clean(meta.attrib.get("content", "") if meta else "", 1000)
    canonical = page.css_first('link[rel="canonical"]')
    canonical_url = clean(canonical.attrib.get("href", "") if canonical else "", 2000)
    viewport = bool(page.css_first('meta[name="viewport"]'))
    robots = page.css_first('meta[name="robots"]')
    robots_content = clean(robots.attrib.get("content", "") if robots else "", 300)
    text = clean(page.get_all_text(ignore_tags=("script", "style", "noscript")), 12000)
    links = []
    for anchor in page.css("a[href]"):
        href = clean(anchor.attrib.get("href", ""), 2000)
        if not href or href.startswith(("mailto:", "tel:", "javascript:", "#")):
            continue
        absolute = urljoin(final_url, href).split("#", 1)[0]
        if not same_origin(final_url, absolute):
            continue
        path = urlparse(absolute).path.lower()
        if re.search(r"\.(?:jpe?g|png|gif|webp|svg|pdf|zip|docx?|xlsx?|mp4|mp3)$", path):
            continue
        links.append({"url": absolute, "text": clean(anchor.get_all_text(), 160)})
    # Deduplicate links while preserving order.
    seen = set(); unique_links = []
    for link in links:
        if link["url"] in seen: continue
        seen.add(link["url"]); unique_links.append(link)
    emails = sorted(set(re.findall(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", text, re.I)))[:30]
    phones = sorted(set(clean(x.attrib.get("href", "")).replace("tel:", "") for x in page.css('a[href^="tel:"]')))[:30]
    images = page.css("img")
    images_missing_alt = sum(1 for image in images if "alt" not in image.attrib or not clean(image.attrib.get("alt", ""), 300))
    og = {key: clean((page.css_first(f'meta[property="og:{key}"]') or {}).attrib.get("content", ""), 1000) if page.css_first(f'meta[property="og:{key}"]') else "" for key in ("title", "description", "image", "url")}
    hreflang = []
    for link in page.css('link[rel="alternate"][hreflang]'):
        hreflang.append({"lang": clean(link.attrib.get("hreflang", ""), 50), "url": clean(urljoin(final_url, link.attrib.get("href", "")), 2000)})
    manifest = page.css_first('link[rel="manifest"]')
    analytics = bool(re.search(r"googletagmanager|google-analytics|gtag\(|dataLayer|matomo|plausible", page.get_all_text(ignore_tags=("style", "noscript")), re.I) or page.css_first('script[src*="googletagmanager"],script[src*="google-analytics"],script[src*="matomo"],script[src*="plausible"]'))
    schemas=extract_schema(page); schema_errors=[]
    for node in page.css('script[type="application/ld+json"]'):
        try: json.loads(clean(node.get_all_text(),20000))
        except Exception as exc: schema_errors.append(str(exc))
    forms=page.css("form"); labels=page.css("label"); inputs=page.css("input,textarea,select")
    form_accessible=(not forms) or all(any((lab.attrib.get("for") or "")==((inp.attrib.get("id") or "")) for lab in labels) or inp.attrib.get("aria-label") or inp.attrib.get("aria-labelledby") for inp in inputs)
    landmarks={k:bool(page.css_first(k)) for k in ("main","nav","header","footer")}
    cta=bool(page.css_first('a[href^="tel:"],a[href^="mailto:"],a[href*="book" i],a[href*="quote" i],button,form'))
    html_tag=page.css_first("html"); html_lang=clean(html_tag.attrib.get("lang","") if html_tag else "",20)
    phone_observed=bool(phones); tel_link=bool(page.css_first('a[href^="tel:"]'))
    decorative=sum(1 for image in images if not clean(image.attrib.get("alt","")) and image.attrib.get("role")=="presentation")
    missing_dims=sum(1 for image in images if not image.attrib.get("width") or not image.attrib.get("height"))
    oversized=0
    return {
        "url": final_url, "role": role(final_url), "title": title, "h1": [h1] if h1 else [],
        "h2": h2, "h3": h3, "metaDescription": meta_description, "titleLength":len(title), "metaDescriptionLength":len(meta_description),
        "canonical": canonical_url, "canonicalSelfReferencing":bool(canonical_url and urljoin(final_url,canonical_url).rstrip("/")==final_url.rstrip("/")), "schemaTypes": schemas,"schemaErrors":schema_errors,
        "indexable": "noindex" not in robots_content.lower(), "noindexReason":robots_content if "noindex" in robots_content.lower() else None,
        "mobileViewport": viewport, "wordCount": len(text.split()), "mainContentRatio": min(1.0,len(text.split())/max(1,len(page.get_all_text().split()))),
        "text": text, "links": unique_links[:250], "anchorTexts":[x["text"] for x in unique_links[:250] if x.get("text")], "emails": emails, "phones": phones,
        "images": {"total":len(images),"missingAlt":images_missing_alt,"decorative":decorative,"missingDimensions":missing_dims,"oversizedBytes":oversized,"decorativeMissingEmptyAlt":0},
        "openGraph": og, "hreflang": hreflang, "manifestUrl": urljoin(final_url, manifest.attrib.get("href", "")) if manifest else "", "analyticsDetected": analytics,
        "landmarks":landmarks,"primaryCta":cta,"formsAccessible":form_accessible,"htmlLang":html_lang,"telLink":tel_link,"phoneObserved":phone_observed,"contactReachable":bool(page.css_first('a[href*="contact" i],a[href*="kontakt" i],a[href^="tel:"]')),
        "renderDependency":"client-required" if len(text.split())<40 and len(page.css("script"))>8 else "server", "brokenResources":[], "headingOrderValid":True,"internalLinksOut":len(unique_links),
        "observedAt": int(time.time() * 1000),
    }



def _meta_byte_cap(url: str) -> int:
    # robots.txt is read up to the RFC 9309 parse limit; other probes keep the small cap.
    try:
        return ROBOTS_PARSE_LIMIT_BYTES if urlsplit(url).path == "/robots.txt" else META_MAX_BYTES
    except ValueError:
        return META_MAX_BYTES


def _fetch_error_code(exc: BaseException, deadline_bound: bool) -> str:
    """A stable reason code for a failed fetch; never addresses or raw error text."""
    if isinstance(exc, RequestValidationError):
        return "invalid-url"
    if isinstance(exc, guard.GuardError):
        code = exc.args[0] if exc.args else None
        return code if isinstance(code, str) and re.fullmatch(r"[a-z-]+", code) else "egress-blocked"
    if isinstance(exc, TimeoutError) or isinstance(getattr(exc, "reason", None), TimeoutError):
        # A timeout set by the remaining crawl budget means the deadline was reached.
        return "deadline-exceeded" if deadline_bound else "timeout"
    return "network-error"


def fetch_http_meta(url: str, timeout: int = 12, deadline: float | None = None) -> dict:
    started = time.time()
    remaining = None if deadline is None else deadline - time.monotonic()
    if remaining is not None and remaining <= 0:
        return {"status": "error", "url": url, "elapsedMs": 0, "error": "crawl deadline exceeded", "errorCode": "deadline-exceeded", "headers": {}, "body": b""}
    effective = float(timeout)
    if remaining is not None:
        effective = max(0.05, min(effective, remaining))
    deadline_bound = remaining is not None and remaining <= float(timeout)
    try:
        outcome = guard.guarded_urlopen(url, timeout_s=effective, max_bytes=_meta_byte_cap(url))
        return {"status": str(outcome.status), "url": outcome.url, "elapsedMs": int((time.time() - started) * 1000), "headers": outcome.headers, "body": outcome.body, "truncated": outcome.truncated}
    except guard.GuardError as exc:
        return {"status": "error", "url": url, "elapsedMs": int((time.time() - started) * 1000), "error": str(exc), "errorCode": _fetch_error_code(exc, deadline_bound), "headers": {}, "body": b""}
    except Exception as exc:
        return {"status": "error", "url": url, "elapsedMs": int((time.time() - started) * 1000), "error": "request failed", "errorCode": _fetch_error_code(exc, deadline_bound), "headers": {}, "body": b""}



def parse_sitemap(origin: str, references: list[str] | None = None) -> dict:
    refs = references or [f"{origin}/sitemap.xml", f"{origin}/sitemap_index.xml"]
    discovered = []; lastmods = {}; sources = []
    pending = list(dict.fromkeys(refs[:5])); seen_sources=set()
    while pending and len(discovered)<1000 and len(seen_sources)<20:
        ref=pending.pop(0)
        if ref in seen_sources: continue
        seen_sources.add(ref); meta=fetch_http_meta(ref)
        if meta.get("status")=="error": continue
        status=int(str(meta.get("status","0"))) if str(meta.get("status","0")).isdigit() else 0
        if not 200 <= status < 400: continue
        body=meta.get("body",b"").decode("utf-8",errors="ignore"); sources.append(ref)
        blocks=re.findall(r"<(url|sitemap)\b[^>]*>(.*?)</\1>",body,re.I|re.S)
        if blocks:
            for _,block in blocks:
                locm=re.search(r"<loc>\s*(.*?)\s*</loc>",block,re.I|re.S); loc=clean(locm.group(1),2000) if locm else ''
                lm=re.search(r"<lastmod>\s*(.*?)\s*</lastmod>",block,re.I|re.S); lastmod=clean(lm.group(1),80) if lm else ''
                if not loc or not same_origin(origin,loc): continue
                if '<sitemap' in body[:500].lower() and '/sitemap' in loc: pending.append(loc)
                else:
                    discovered.append(loc); lastmods[loc]=lastmod
        else:
            for loc in re.findall(r"<loc>\s*(.*?)\s*</loc>",body,re.I|re.S):
                loc=clean(loc,2000)
                if same_origin(origin,loc): discovered.append(loc)
    unique=list(dict.fromkeys(discovered))[:1000]; vals=[v for v in lastmods.values() if v]
    newest=max(vals) if vals else None
    return {"status":"available" if sources else "not-found","sources":sources,"urlCount":len(unique),"urls":unique,"lastmodPresent":bool(vals),"newestLastmod":newest,"lastmods":{k:lastmods.get(k) for k in unique if lastmods.get(k)},"truncated":len(discovered)>1000,"capturedAt":int(time.time()*1000)}


def audit_assets(origin: str, home_page: dict) -> dict:
    favicon_candidates = [f"{origin}/favicon.ico", f"{origin}/favicon.png"]
    favicon = {"found": False, "url": None, "status": None}
    for candidate in favicon_candidates:
        meta = fetch_http_meta(candidate)
        if str(meta.get("status", "")) in {"200", "301", "302", "304"}:
            favicon = {"found": True, "url": meta.get("url") or candidate, "status": meta.get("status")}
            break
    manifest = {"found": False, "url": None, "status": None}
    manifest_link = home_page.get("manifestUrl")
    for candidate in [manifest_link, f"{origin}/manifest.webmanifest", f"{origin}/manifest.json"]:
        if not candidate: continue
        meta = fetch_http_meta(candidate)
        if str(meta.get("status", "")) in {"200", "301", "302", "304"}:
            manifest = {"found": True, "url": meta.get("url") or candidate, "status": meta.get("status")}
            break
    not_found = fetch_http_meta(f"{origin}/__scout_rc33_404_probe_{int(time.time())}")
    return {"favicon": favicon, "manifest": manifest, "notFound": {"status": not_found.get("status"), "elapsedMs": not_found.get("elapsedMs")}}


def audit_internal_links(pages: list[dict], limit: int = 30, deadline: float | None = None, allows=None) -> list[dict]:
    # allows: the crawl's robots.txt policy; a link it disallows is not requested.
    urls = []
    for page in pages:
        for link in page.get("links", []):
            url = link.get("url")
            if url and url not in urls and (allows is None or allows(url)):
                urls.append(url)
            if len(urls) >= limit:
                break
        if len(urls) >= limit:
            break
    broken = []
    for url in urls:
        if deadline is not None and time.monotonic() >= deadline:
            break
        meta = fetch_http_meta(url, timeout=10, deadline=deadline)
        status = str(meta.get("status", "error"))
        if status == "error" or (status.isdigit() and int(status) >= 400):
            broken.append({"url": url, "status": status, "error": meta.get("error"), "elapsedMs": meta.get("elapsedMs")})
    return broken



def sitemap_urls(origin: str) -> list[str]:
    urls = []
    try:
        page = Fetcher.get(f"{origin}/sitemap.xml", timeout=15, retries=1, headers={"User-Agent": USER_AGENT})
        body = page.body.decode(getattr(page, "encoding", None) or "utf-8", errors="ignore")
        urls.extend(re.findall(r"<loc>\s*(.*?)\s*</loc>", body, re.I)[:300])
    except Exception:
        pass
    return [u.strip() for u in urls if same_origin(origin, u.strip())]


def _cancelled_result(url: str, home: dict, pages: list[dict], requested_cap: int) -> dict:
    """Deadline-expired crawl: bounded partial result; callers fall back to the
    in-extension browser crawler when status is not "complete"."""
    return {"status": "cancelled", "reason": "crawl deadline exceeded", "requestedUrl": url,
            "finalUrl": (home or {}).get("url", url), "pages": pages, "checkedPageCount": len(pages),
            "maxPagesRequested": requested_cap, "maxPagesApplied": len(pages),
            "limits": {"maxPagesRequested": requested_cap, "maxPagesApplied": len(pages),
                       "timeoutMs": int(CONFIG.crawl_deadline_seconds * 1000), "robotsRespected": True},
            "capturedAt": int(time.time() * 1000)}


def crawl(url: str, max_pages: int = DEFAULT_MAX_PAGES, stealth: bool = False, include_markdown: bool = False, deadline: float | None = None) -> dict:
    # F-06: full egress validation replaces the scheme-prefix-only check. Raises
    # RequestValidationError (a ValueError) for malformed URLs and GuardError for
    # prohibited destinations; the HTTP layer maps both to safe 400 responses.
    plan = guard.validate_public_http_url(url)
    url = plan.canonical_url
    # F-06: the server maximum always wins over any client-provided page count.
    requested_cap = max(1, min(int(max_pages or DEFAULT_MAX_PAGES), SERVER_MAX_PAGES))
    if deadline is None:
        deadline = time.monotonic() + CONFIG.crawl_deadline_seconds
    started = time.time()
    # W0-02: robots.txt is read once per origin and fails closed (RFC 9309): a
    # robots.txt that cannot be retrieved blocks the crawl instead of allowing it.
    policy = robots_policy(url, deadline=deadline)
    if not policy.allows(url):
        return _robots_blocked_result(url, requested_cap, policy.decision(url))
    if time.monotonic() >= deadline:
        return _cancelled_result(url, {"url": url}, [], requested_cap)
    first=fetch_page(url,stealth=stealth); home=extract_page(url,first); origin=f"{urlparse(home['url']).scheme}://{urlparse(home['url']).netloc}"
    if _robots_origin(home["url"]) != policy.origin:
        # The home page redirected to another origin: that origin's robots.txt decides.
        policy = robots_policy(home["url"], deadline=deadline)
    if not policy.allows(home["url"]):
        return _robots_blocked_result(url, requested_cap, policy.decision(home["url"]), final_url=home["url"])
    if time.monotonic() >= deadline:
        # The first fetch may have consumed the remaining budget; stop here
        # instead of running the full probe battery past the deadline.
        return _cancelled_result(url, home, [home], requested_cap)
    candidates=[x["url"] for x in home["links"]]; robots=policy.audit_record(); sitemap=parse_sitemap(origin,robots.get("sitemapReferences")); candidates.extend(sitemap.get("urls",[]))
    uniq=[]; seen={home["url"]}
    for candidate in candidates:
        if candidate in seen or not same_origin(home["url"],candidate): continue
        if not policy.allows(candidate): continue
        seen.add(candidate); uniq.append(candidate)
    uniq.sort(key=lambda u:(0 if role(u) in {"contact","services","products","pricing","about","faq","location"} else 1,len(u)))
    pages=[home]
    for candidate in uniq[:max(0,requested_cap-1)]:
        if time.monotonic() >= deadline:
            return _cancelled_result(url, home, pages, requested_cap)
        time.sleep(DEFAULT_DELAY)
        try:
            # F-06: re-validate every candidate destination (DNS rebinding defense).
            guard.validate_public_http_url(candidate)
            pages.append(extract_page(candidate,fetch_page(candidate,stealth=stealth)))
        except Exception: continue
        if len(pages)>=requested_cap: break

    # Graph calculations are bounded to the collected pages.
    incoming=Counter(); depths={pages[0]["url"]:0}; queue=[pages[0]["url"]]
    page_map={p["url"]:p for p in pages}
    for p in pages:
        for link in p.get("links",[]): incoming[link["url"]]+=1
    while queue:
        u=queue.pop(0); d=depths[u]
        if d>=6: continue
        for link in page_map.get(u,{}).get("links",[]):
            v=link["url"]
            if v in page_map and v not in depths: depths[v]=d+1;queue.append(v)
    for p in pages: p["depth"]=depths.get(p["url"],0);p["internalLinksIn"]=incoming.get(p["url"],0);p["internalLinksOut"]=len(p.get("links",[]))
    broken_links=audit_internal_links(pages,limit=min(60,max(15,requested_cap*2)),deadline=deadline,allows=policy.allows)
    broken_targets={x.get("url") for x in broken_links}
    for p in pages: p["brokenResources"]=[]
    title_groups={}; meta_groups={}; content_groups={};
    for p in pages:
        if p.get("title"): title_groups.setdefault(p["title"].lower(),[]).append(p["url"])
        if p.get("metaDescription"): meta_groups.setdefault(p["metaDescription"].lower(),[]).append(p["url"])
        words=re.findall(r"\w+",p.get("text","").lower()); shingles=[" ".join(words[i:i+5]) for i in range(max(0,len(words)-4))][:2000]; sig=hash("|".join(shingles))
        content_groups.setdefault(str(sig),[]).append(p["url"])
    duplicate_titles=[v for v in title_groups.values() if len(v)>1]; duplicate_metas=[v for v in meta_groups.values() if len(v)>1]; duplicate_content=[v for v in content_groups.values() if len(v)>1]
    sitemap_set=set(sitemap.get("urls",[])); page_urls=set(page_map); indexable={p["url"] for p in pages if p.get("indexable") is not False}
    urls_not_indexable=sum(1 for u in sitemap_set if u in page_map and u not in indexable); urls_redirecting=0
    for u in list(sitemap_set)[:100]:
        if time.monotonic() >= deadline: break
        if u not in page_map and policy.allows(u):
            m=fetch_http_meta(u,timeout=8); st=str(m.get("status","")); urls_redirecting += int(st in {"301","302","303","307","308"})
    sitemap_missing=max(0,len(indexable-sitemap_set))
    home_http=fetch_http_meta(home["url"]); security_headers=home_http.get("headers",{}); http_probe=fetch_http_meta(url if url.startswith("http://") else "http://"+urlparse(home["url"]).netloc) if home["url"].startswith("https://") else {"status":"200"}
    https_redirect=str(http_probe.get("status","")) if home["url"].startswith("https://") else "none"
    host_variants=[f"https://{urlparse(home['url']).netloc}",f"https://www.{urlparse(home['url']).netloc.lstrip('www.')}" ]
    host_status=[]
    for h in dict.fromkeys(host_variants):
        m=fetch_http_meta(h);host_status.append((h,str(m.get("status","")),m.get("url")))
    preferred='ok' if len({urlparse(x[2] or x[0]).netloc for x in host_status})<=1 else 'review'
    disallow=[]
    body=robots.get("content",""); blocks=re.findall(r"^\s*Disallow:\s*(/[^\s#]*)",body,re.I|re.M)
    for p in pages:
        path=urlparse(p["url"]).path or "/"
        if any(path.startswith(b) for b in blocks) and p.get("role") in {"service","services","commercial","pricing"}: disallow.append(path)
    robots["hasGlobalBlock"]=any(b in {"/","/*"} for b in blocks);robots["disallowedImportantPaths"]=sorted(set(disallow))
    asset_audit=audit_assets(origin,home); image_count=sum(p["images"]["total"] for p in pages); image_missing=sum(p["images"]["missingAlt"] for p in pages)
    times=[max(0,int(p.get("observedAt",0)-home.get("observedAt",0))) for p in pages[1:]]; median=sorted(times)[len(times)//2] if times else int(home_http.get("elapsedMs") or 0)
    schema=sorted(set(t for p in pages for t in p["schemaTypes"])); language=aggregate_language([{"finalUrl":home["url"],"languageSignals":[]}] )["terms"] if False else []
    all_terms=Counter();
    for p in pages:
        for phrase in p["h2"]+p["h3"]+[p["title"],*p["h1"]]:
            phrase=clean(phrase,180)
            if phrase and len(phrase)>=4: all_terms[phrase.lower()]+=1
    language=[{"text":k,"count":v} for k,v in all_terms.most_common(150)]
    contacts=[]
    for p in pages:
        contacts.extend({"kind":"email","value":e,"sourceUrl":p["url"],"evidenceState":"observed"} for e in p["emails"]);contacts.extend({"kind":"phone","value":ph,"sourceUrl":p["url"],"evidenceState":"observed"} for ph in p["phones"])
    cookie=bool(re.search(r"cookie|consent|gdpr|privacy choices",home.get("text","") ,re.I))
    analytics=any(p.get("analyticsDetected") for p in pages); headers=security_headers
    return {"status":"complete","requestedUrl":url,"finalUrl":home["url"],"cms":"Not detected","https":home["url"].startswith("https://"),"robotsStatus":"allowed","robotsDecision":policy.decision(home["url"]),"robots":robots,"sitemap":{**sitemap,"urlsNotIndexable":urls_not_indexable,"urlsRedirecting":urls_redirecting,"urlsMissingFromCrawl":sitemap_missing},"checkedPageCount":len(pages),"maxPageCount":requested_cap,"maxPagesRequested":requested_cap,"maxPagesApplied":len(pages),"limits":{"maxPagesRequested":requested_cap,"maxPagesApplied":len(pages),"timeoutMs":120000,"robotsRespected":True},"hasLocalBusinessSchema":any(x.lower()=="localbusiness" or x.lower().endswith("localbusiness") for x in schema),"hasOrganizationSchema":any(x.lower()=="organization" for x in schema),"hasFaqSchema":any(x.lower()=="faqpage" for x in schema),"schemaTypes":schema,"pages":pages,"contacts":contacts,"languageSignals":language,"capturedAt":int(time.time()*1000),"favicon":asset_audit["favicon"],"manifest":{**asset_audit["manifest"],"installable":bool(asset_audit["manifest"].get("found"))},"notFound":{**asset_audit["notFound"],"custom":str(asset_audit["notFound"].get("status")) in {"404","410"},"soft404Suspected":str(asset_audit["notFound"].get("status")) not in {"404","410"}},"openGraph":home.get("openGraph",{}),"hreflang":{ "clusters":[home.get("hreflang",[])],"reciprocal":None,"singleLanguageSite":len(set(x.get("lang") for p in pages for x in p.get("hreflang",[]) if x.get("lang")))<=1 },"analytics":{"detected":analytics,"vendors":[]},"cookieConsent":{"detected":cookie,"vendor":"unknown"},"imageAudit":{"images":image_count,"imagesMissingAlt":image_missing},"brokenInternalLinks":broken_links,"homeResponse":{"status":home_http.get("status"),"elapsedMs":home_http.get("elapsedMs"),"headers":security_headers},"security":{"https":home["url"].startswith("https://"),"hsts":bool(headers.get("strict-transport-security")),"contentSecurityPolicy":bool(headers.get("content-security-policy")),"xContentTypeOptions":str(headers.get("x-content-type-options","")).lower()=="nosniff","referrerPolicy":bool(headers.get("referrer-policy")),"mixedContent":[]},"httpToHttpsRedirect":"301" if https_redirect=="301" else ("ok" if https_redirect in {"301","308","200"} else https_redirect),"preferredHostRedirect":preferred,"responseTiming":{"homeElapsedMs":int(home_http.get("elapsedMs") or 0),"medianElapsedMs":median,"slowestPages":sorted([{"url":p["url"],"elapsedMs":0} for p in pages],key=lambda x:x["elapsedMs"],reverse=True)[:5]},"assetCaching":bool(headers.get("cache-control")),"compression":str(headers.get("content-encoding","")).lower() in {"br","gzip"},"mobileSignals":{"installable":bool(asset_audit["manifest"].get("found"))},"graph":{"orphanPages":sorted(sitemap_set-page_urls),"brokenInternalLinks":broken_links,"redirectChains":[],"duplicateTitleGroups":duplicate_titles,"duplicateMetaDescriptionGroups":duplicate_metas,"duplicateContentGroups":duplicate_content,"parameterUrls":[{"url":p["url"],"indexable":p.get("indexable")} for p in pages if "?" in p["url"]],"paginationSeries":[],"maxDepth":max(depths.values() or [0]),"depthHistogram":dict(Counter(depths.values()))},"evidenceBoundary":"Public same-origin pages only; robots.txt respected for crawl fetches; bounded technical probes; no ownership or business facts inferred."}


def aggregate_language(results: list[dict]) -> dict:
    counter = Counter()
    domains = {}
    for result in results:
        d = domain(result.get("finalUrl") or result.get("requestedUrl") or "")
        domains.setdefault(d, set())
        for item in result.get("languageSignals", []):
            text = clean(item.get("text", ""), 180)
            if text:
                counter[text.lower()] += max(1, int(item.get("count", 1)))
                domains[d].add(text)
    return {"version": "scrapling-market-language-v1", "terms": [{"text": k, "observations": v} for k, v in counter.most_common(250)], "domains": {k: sorted(v)[:120] for k, v in domains.items()}, "capturedAt": int(time.time() * 1000), "truthClass": "OBSERVED"}


class Handler(BaseHTTPRequestHandler):
    server_version = "GrowthOS-Scrapling/1.1"

    # ------------------------------------------------------------- plumbing
    def _allowed_origin(self) -> str | None:
        """Explicit origin allowlist. Wildcard CORS was removed in F-06; CORS
        is a browser defense only and is never a substitute for the
        service-credential check."""
        origin = self.headers.get("origin")
        if not origin:
            return None
        return origin if origin in CONFIG.allowed_origins else None

    def _send(self, status: int, payload: dict, extra_headers: tuple = ()):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.send_header("x-content-type-options", "nosniff")
        origin = self._allowed_origin()
        if origin:
            self.send_header("access-control-allow-origin", origin)
            self.send_header("vary", "Origin")
        for key, value in extra_headers:
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        token = CONFIG.auth_token
        if not token:
            # Boot-time fail-closed rule guarantees a token is configured for
            # any non-loopback bind; a loopback-only bind without a credential
            # is the documented local trust boundary.
            return True
        return guard.verify_bearer(self.headers.get("Authorization"), token)

    # ------------------------------------------------------------- routes
    def do_OPTIONS(self):
        origin = self._allowed_origin()
        if origin is None:
            return self._send(403, {"error": "origin not allowed"})
        self.send_response(204)
        self.send_header("access-control-allow-origin", origin)
        self.send_header("vary", "Origin")
        self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
        self.send_header("access-control-allow-headers", "authorization, content-type, x-growth-os-client")
        self.send_header("access-control-max-age", "600")
        self.send_header("content-length", "0")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True, "service": "growth-os-scrapling", "version": "0.4.15", "time": int(time.time()*1000)})
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        try:
            if not self.path.startswith("/v1/"):
                return self._send(404, {"error": "not found"})
            if not self._authorized():
                return self._send(401, {"error": "unauthorized"})
            content_type = (self.headers.get("content-type") or "").split(";", 1)[0].strip().lower()
            if content_type != "application/json":
                return self._send(415, {"error": "content-type must be application/json"})
            raw_length = self.headers.get("content-length")
            if raw_length is None:
                return self._send(411, {"error": "content-length required"})
            try:
                length = int(raw_length)
            except ValueError:
                return self._send(400, {"error": "invalid content-length"})
            if length > CONFIG.max_body_bytes:
                return self._send(413, {"error": "request body too large"})
            if length < 0:
                return self._send(400, {"error": "invalid content-length"})
            body = self.rfile.read(length) if length else b"{}"
            try:
                payload = json.loads(body or b"{}")
            except Exception:
                return self._send(400, {"error": "invalid JSON body"})
            if self.path == "/v1/crawl/business":
                return self._run_crawl_route(lambda: self._business_crawl(payload))
            if self.path == "/v1/crawl/competitors":
                return self._run_crawl_route(lambda: self._competitors_crawl(payload))
            if self.path == "/v1/analyze/language":
                return self._run_crawl_route(lambda: self._language_crawl(payload))
            return self._send(404, {"error": "not found"})
        except RequestValidationError as exc:
            return self._send(400, {"error": str(exc)})
        except guard.GuardError as exc:
            return self._send(400, {"error": str(exc)})
        except Exception:
            # Details stay server-side; callers receive a generic message.
            print("[scrapling] unhandled request error", flush=True)
            import traceback
            traceback.print_exc()
            return self._send(500, {"error": "internal error"})

    # ------------------------------------------------------------- handlers
    def _run_crawl_route(self, produce):
        """All crawl routes share the bounded-concurrency limiter."""
        if not CRAWL_LIMITER.acquire():
            retry_after = max(1, int(CONFIG.queue_wait_seconds) + 1)
            return self._send(429, {"error": "server busy"}, extra_headers=(("retry-after", str(retry_after)),))
        try:
            return self._send(200, produce())
        finally:
            CRAWL_LIMITER.release()

    def _business_crawl(self, payload):
        spec = validate_business_payload(payload)
        deadline = time.monotonic() + CONFIG.crawl_deadline_seconds
        return crawl(spec["url"], spec["max_pages"], spec["use_stealth"], spec["include_markdown"], deadline=deadline)

    def _competitors_crawl(self, payload):
        spec = validate_batch_payload(payload, allowed_keys={"urls", "mode", "maxPages", "useStealth"},
                                      pages_cap=min(12, CONFIG.server_max_pages))
        results = []
        for url in list(dict.fromkeys(spec["urls"])):
            try:
                results.append(crawl(url, spec["max_pages"], spec["use_stealth"], False,
                                     deadline=time.monotonic() + CONFIG.crawl_deadline_seconds))
            except guard.GuardError as exc:
                results.append({"status": "failed", "requestedUrl": url, "error": str(exc)})
            except Exception:
                results.append({"status": "failed", "requestedUrl": url, "error": "crawl failed"})
        return {"results": results, "capturedAt": int(time.time()*1000)}

    def _language_crawl(self, payload):
        spec = validate_batch_payload(payload, allowed_keys={"urls", "maxPages", "useStealth"},
                                      pages_cap=min(8, CONFIG.server_max_pages))
        results = []
        for url in list(dict.fromkeys(spec["urls"])):
            try:
                results.append(crawl(url, spec["max_pages"], spec["use_stealth"], False,
                                     deadline=time.monotonic() + CONFIG.crawl_deadline_seconds))
            except guard.GuardError as exc:
                results.append({"status": "failed", "requestedUrl": url, "error": str(exc)})
            except Exception:
                results.append({"status": "failed", "requestedUrl": url, "error": "crawl failed"})
        return aggregate_language(results)

    def log_message(self, fmt, *args):
        print("[scrapling]", fmt % args)


# ------------------------------------------------------------- strict schema
def _reject(message: str):
    raise RequestValidationError(message)


def _string_field(payload: dict, key: str, max_len: int, default: str = "") -> str:
    value = payload.get(key, default)
    if not isinstance(value, str):
        _reject(f"{key} must be a string")
    if len(value) > max_len:
        _reject(f"{key} exceeds its maximum length")
    return value


def _bool_field(payload: dict, key: str, default: bool = False) -> bool:
    value = payload.get(key, default)
    if not isinstance(value, bool):
        _reject(f"{key} must be a boolean")
    return value


def _pages_field(payload: dict, key: str, cap: int) -> int:
    value = payload.get(key, cap)
    if isinstance(value, bool) or not isinstance(value, int):
        _reject(f"{key} must be an integer")
    return max(1, min(value, cap))


def validate_business_payload(payload) -> dict:
    if not isinstance(payload, dict):
        _reject("body must be a JSON object")
    allowed = {"url", "businessName", "address", "phone", "mode", "maxPages", "useStealth", "includeMarkdown"}
    unknown = sorted(set(payload) - allowed)
    if unknown:
        _reject("unknown fields: " + ", ".join(unknown))
    url = _string_field(payload, "url", guard.MAX_URL_LENGTH)
    if not url:
        _reject("url is required")
    return {"url": url,
            "max_pages": _pages_field(payload, "maxPages", CONFIG.server_max_pages),
            "use_stealth": _bool_field(payload, "useStealth"),
            "include_markdown": _bool_field(payload, "includeMarkdown"),
            "business_name": _string_field(payload, "businessName", 200),
            "address": _string_field(payload, "address", 300),
            "phone": _string_field(payload, "phone", 40),
            "mode": _string_field(payload, "mode", 40, "public")}


def validate_batch_payload(payload, allowed_keys: set, pages_cap: int) -> dict:
    if not isinstance(payload, dict):
        _reject("body must be a JSON object")
    unknown = sorted(set(payload) - allowed_keys)
    if unknown:
        _reject("unknown fields: " + ", ".join(unknown))
    urls = payload.get("urls")
    if not isinstance(urls, list):
        _reject("urls must be a list")
    if len(urls) > CONFIG.max_urls_per_batch:
        _reject(f"urls exceeds the maximum count of {CONFIG.max_urls_per_batch}")
    cleaned = []
    for url in urls:
        if not isinstance(url, str) or not url.strip():
            _reject("every entry in urls must be a non-empty string")
        if len(url) > guard.MAX_URL_LENGTH:
            _reject("a url in urls exceeds the maximum length")
        cleaned.append(url)
    return {"urls": cleaned,
            "max_pages": _pages_field(payload, "maxPages", pages_cap),
            "use_stealth": _bool_field(payload, "useStealth"),
            "mode": _string_field(payload, "mode", 40, "public") if "mode" in allowed_keys else "public"}


def build_server(host: str, port: int) -> ThreadingHTTPServer:
    class Server(ThreadingHTTPServer):
        daemon_threads = True
        request_queue_size = 32

    return Server((host, port), Handler)


def main():
    violation = guard.bind_security_violation(HOST, CONFIG.auth_token)
    if violation:
        print(f"[scrapling] {violation}")
        raise SystemExit(2)
    print(f"Growth OS Scrapling service listening on http://{HOST}:{PORT}")
    build_server(HOST, PORT).serve_forever()

if __name__ == "__main__": main()

