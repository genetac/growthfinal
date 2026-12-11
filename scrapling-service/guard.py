"""F-06 egress guard for the Growth OS Scrapling public-web research service.

This module is the single decision point between an inbound crawl request and
the network. It is intentionally pure standard library (no `scrapling` import)
so the security decision path is testable in isolation.

Responsibilities (ledger SCRAPE-001, remediation F-06):
  * URL normalization and strict http(s)-only validation, including rejection
    of embedded credentials and over-long URLs.
  * Destination address validation for IPv4 and IPv6: loopback, private,
    link-local (incl. cloud metadata), unspecified, multicast, reserved,
    CGNAT, documentation, ULA, Teredo, and embedded-IPv4 forms (IPv4-mapped,
    NAT64, 6to4) are all prohibited. DNS resolution failure fails closed.
  * Hostnames that resolve to MULTIPLE addresses require every address to be
    allowed (one prohibited address rejects the destination).
  * Transport-layer destination pinning: the connection is opened to the
    address that was validated, preventing DNS rebinding between validation
    and connection, while TLS keeps verifying the original hostname
    certificate (SNI + check_hostname preserved).
  * Redirect handling: every hop is re-validated (scheme + resolved
    addresses) before the next connection is opened, and connects only to the
    addresses validated for its own host; at most MAX_REDIRECTS hops are
    followed (a self-redirect too) before "redirect-limit"; unsupported
    schemes and credentials in redirect targets are rejected.
  * Bearer service-credential verification (constant-time) and the fail-closed
    bind rule: a non-loopback bind without a configured credential is a boot
    error, never a warning.

Error messages carried by GuardError are safe to return to callers: they name
the rejection category, never resolved addresses, credentials, filesystem
paths, or infrastructure details.
"""
from __future__ import annotations

import hmac
import http.client
import ipaddress
import re
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request

MAX_URL_LENGTH = 2048
MAX_REDIRECTS = 5
DEFAULT_RESPONSE_BYTES = 120_000

_BEARER_RE = re.compile(r"\s*Bearer\s+(\S+)\s*", re.IGNORECASE)

# Hostname labels that must never be crawled regardless of what DNS says.
BLOCKED_HOST_EXACT = {"localhost"}
BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa")

# Prohibited IPv4 ranges (category order is documentation only).
PROHIBITED_V4 = tuple(
    ipaddress.ip_network(n)
    for n in (
        "0.0.0.0/8",           # "this network" / unspecified
        "10.0.0.0/8",          # private
        "100.64.0.0/10",       # CGNAT (RFC 6598)
        "127.0.0.0/8",         # loopback
        "169.254.0.0/16",      # link-local (incl. cloud metadata endpoints)
        "172.16.0.0/12",       # private
        "192.0.0.0/24",        # IETF protocol assignments
        "192.0.2.0/24",        # TEST-NET-1
        "192.88.99.0/24",      # 6to4 relay anycast (deprecated)
        "192.168.0.0/16",      # private
        "198.18.0.0/15",       # benchmarking
        "198.51.100.0/24",     # TEST-NET-2
        "203.0.113.0/24",      # TEST-NET-3
        "224.0.0.0/4",         # multicast
        "240.0.0.0/4",         # reserved
        "255.255.255.255/32",  # broadcast
    )
)

# Prohibited IPv6 ranges checked against the address itself.
PROHIBITED_V6 = tuple(
    ipaddress.ip_network(n)
    for n in (
        "::/128",        # unspecified
        "::1/128",       # loopback
        "100::/64",      # discard-only
        "2001::/32",     # Teredo (obfuscated embedded IPv4 — blocked outright)
        "2001:db8::/32", # documentation
        "fc00::/7",      # unique local addresses
        "fe80::/10",     # link-local
        "ff00::/8",      # multicast
    )
)

_NAT64_PREFIX = ipaddress.ip_network("64:ff9b::/96")
_V4MAPPED_PREFIX = ipaddress.ip_network("::ffff:0:0/96")
_SIXTO4_PREFIX = ipaddress.ip_network("2002::/16")


class GuardError(Exception):
    """A request was rejected by the guard. Message is safe for callers."""


class RequestValidationError(GuardError, ValueError):
    """The request payload/URL is invalid. Message is safe for callers."""


def _ipv4_prohibited(addr: ipaddress.IPv4Address) -> bool:
    return any(addr in net for net in PROHIBITED_V4)


def _ipv6_prohibited(addr: ipaddress.IPv6Address) -> bool:
    if addr in _V4MAPPED_PREFIX and addr.ipv4_mapped is not None:
        return _ipv4_prohibited(addr.ipv4_mapped)
    if addr in _NAT64_PREFIX:
        embedded = ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
        return _ipv4_prohibited(embedded)
    if addr in _SIXTO4_PREFIX:
        embedded = ipaddress.IPv4Address((int(addr) >> 80) & 0xFFFFFFFF)
        return _ipv4_prohibited(embedded)
    return any(addr in net for net in PROHIBITED_V6)


def address_prohibited(addr: ipaddress._BaseAddress) -> bool:
    """True when the destination address (after embedded-IPv4 decoding) is prohibited."""
    if isinstance(addr, ipaddress.IPv4Address):
        return _ipv4_prohibited(addr)
    if isinstance(addr, ipaddress.IPv6Address):
        return _ipv6_prohibited(addr)
    return True


def parse_address(text: str) -> ipaddress._BaseAddress | None:
    """Parse an address string, tolerating scope ids; None when not parseable."""
    candidate = text.split("%", 1)[0]
    try:
        return ipaddress.ip_address(candidate)
    except ValueError:
        return None


def resolve_host_addresses(host: str) -> list[ipaddress._BaseAddress]:
    """Resolve a hostname to every address the OS would use. Fails closed."""
    try:
        infos = socket.getaddrinfo(host, None, family=socket.AF_UNSPEC, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError, OSError):
        raise GuardError("dns-resolution-failed", "destination could not be resolved") from None
    addresses: list[ipaddress._BaseAddress] = []
    for info in infos:
        addr = parse_address(str(info[4][0]))
        if addr is not None and addr not in addresses:
            addresses.append(addr)
    if not addresses:
        raise GuardError("dns-resolution-failed", "destination could not be resolved")
    return addresses


def _hostname_blocked(host: str) -> bool:
    stripped = host.rstrip(".")
    if not stripped:
        return True
    if stripped.lower() in BLOCKED_HOST_EXACT:
        return True
    lowered = stripped.lower()
    return any(lowered.endswith(suffix) for suffix in BLOCKED_HOST_SUFFIXES)


class DestinationPlan:
    """A validated destination: what may be connected to, and under which name."""

    __slots__ = ("canonical_url", "scheme", "host", "port", "addresses")

    def __init__(self, canonical_url: str, scheme: str, host: str, port: int,
                 addresses: list[ipaddress._BaseAddress]) -> None:
        self.canonical_url = canonical_url
        self.scheme = scheme
        self.host = host
        self.port = port
        self.addresses = addresses

    @property
    def address_strings(self) -> list[str]:
        return [str(a) for a in self.addresses]


def _default_port(scheme: str) -> int:
    return 443 if scheme == "https" else 80


def _rebuild_url(parsed: urllib.parse.SplitResult, scheme: str) -> str:
    # netloc already carries IPv6 brackets; userinfo was rejected earlier.
    return urllib.parse.urlunsplit((scheme, parsed.netloc, parsed.path or "/", parsed.query, ""))


def validate_public_http_url(url: str, *, resolver=None) -> DestinationPlan:
    """Validate a crawl destination end to end. Raises RequestValidationError for
    malformed input and GuardError for prohibited destinations. On success the
    caller may connect ONLY to plan.addresses (transport pinning)."""
    resolver = resolver or resolve_host_addresses
    if not isinstance(url, str) or not url.strip():
        raise RequestValidationError("a target URL is required")
    if len(url) > MAX_URL_LENGTH:
        raise RequestValidationError("target URL exceeds the maximum length")
    if any(ord(ch) < 0x20 for ch in url):
        raise RequestValidationError("target URL contains control characters")

    parsed = urllib.parse.urlsplit(url)
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise RequestValidationError("only http(s) URLs are supported")
    if "\\" in parsed.netloc:
        raise RequestValidationError("target URL contains an invalid host")
    if parsed.username or parsed.password:
        raise RequestValidationError("credentials embedded in URLs are not allowed")

    host = parsed.hostname
    if not host or _hostname_blocked(host):
        raise GuardError("egress-blocked", "destination host is not allowed")
    try:
        port = parsed.port
    except ValueError:
        raise RequestValidationError("target URL contains an invalid port") from None
    if port is None:
        port = _default_port(scheme)
    if not (1 <= port <= 65535):
        raise RequestValidationError("target URL contains an invalid port")

    literal = parse_address(host)
    if literal is not None:
        addresses = [literal]
    else:
        addresses = list(resolver(host))

    for addr in addresses:
        if address_prohibited(addr):
            raise GuardError("egress-blocked", "destination resolves to a prohibited network")

    return DestinationPlan(_rebuild_url(parsed, scheme), scheme, host, port, addresses)


# ---------------------------------------------------------------------------
# Transport: pinned connections + validated redirects
# ---------------------------------------------------------------------------

class FetchOutcome:
    __slots__ = ("status", "url", "headers", "body", "truncated")

    def __init__(self, status: int, url: str, headers: dict, body: bytes, truncated: bool) -> None:
        self.status = status
        self.url = url
        self.headers = headers
        self.body = body
        self.truncated = truncated


class _PinnedConnectionMixin:
    """Connects to the address validated by the guard, not to a fresh lookup.

    TLS still verifies the original hostname: the SSL context used by
    HTTPSConnection keeps check_hostname=True and server_hostname=self.host.
    """

    validated_addresses: tuple = ()
    connect_factory = None  # test seam: callable(addr_str, port, timeout) -> connected socket

    def _open_pinned_socket(self, port: int, timeout: float):
        if not self.validated_addresses:
            raise GuardError("egress-blocked", "no validated destination address available")
        last_error: Exception | None = None
        for addr in self.validated_addresses:
            try:
                if self.connect_factory is not None:
                    return self.connect_factory(str(addr), port, timeout)
                return socket.create_connection((str(addr), port), timeout=timeout)
            except GuardError:
                raise
            except OSError as exc:  # try the next validated address
                last_error = exc
        raise last_error if last_error else GuardError(
            "egress-blocked", "no validated destination address available")

    def connect(self):
        port = self.port if self.port else (443 if isinstance(self, http.client.HTTPSConnection) else 80)
        self.sock = self._open_pinned_socket(port, self.timeout if self.timeout else socket.getdefaulttimeout())
        if isinstance(self, http.client.HTTPSConnection):
            context = getattr(self, "_context", None) or ssl.create_default_context()
            self.sock = context.wrap_socket(self.sock, server_hostname=self.host)


def _pinned_connection_class(addresses: tuple, connect_factory, tls: bool):
    base = http.client.HTTPSConnection if tls else http.client.HTTPConnection
    return type(
        "PinnedConnection",
        (_PinnedConnectionMixin, base),
        {"validated_addresses": addresses, "connect_factory": connect_factory},
    )


def _plan_for_request(plan: DestinationPlan, req) -> DestinationPlan:
    """The validated plan of the hop being opened. Every hop connects to the addresses
    validated for its own host: a redirect to another host never reuses the first
    host's addresses, and a request that no plan covers is refused."""
    parts = urllib.parse.urlsplit(req.full_url)
    try:
        port = parts.port or _default_port(parts.scheme.lower())
    except ValueError:
        port = None
    if (parts.hostname or "") != plan.host or port != plan.port:
        raise GuardError("egress-blocked", "no validated destination address available")
    return plan


class _PinnedHTTPHandler(urllib.request.HTTPHandler):
    def __init__(self, plans, connect_factory) -> None:
        super().__init__()
        self._plans = plans  # the redirect handler: its .plan is the hop being opened
        self._connect_factory = connect_factory

    def http_open(self, req):
        plan = _plan_for_request(self._plans.plan, req)
        cls = _pinned_connection_class(tuple(plan.addresses), self._connect_factory, tls=False)
        return self.do_open(cls, req)


class _PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    def __init__(self, plans, connect_factory) -> None:
        super().__init__(context=ssl.create_default_context())
        self._plans = plans  # the redirect handler: its .plan is the hop being opened
        self._connect_factory = connect_factory

    def https_open(self, req):
        plan = _plan_for_request(self._plans.plan, req)
        cls = _pinned_connection_class(tuple(plan.addresses), self._connect_factory, tls=True)
        return self.do_open(cls, req, context=self._context)


class _ValidatedRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Re-validates every redirect hop before the next connection is opened."""

    # urllib's own loop detection would end a self-redirect after four repeats with
    # the 3xx response; MAX_REDIRECTS hops are followed before "redirect-limit".
    max_repeats = MAX_REDIRECTS

    def __init__(self, plan: DestinationPlan, resolver, connect_factory) -> None:
        super().__init__()
        self._current_plan = plan
        self._resolver = resolver
        self._connect_factory = connect_factory
        self.hops = 0

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.hops += 1
        if self.hops > MAX_REDIRECTS:
            raise GuardError("redirect-limit", "too many redirects")
        target = urllib.parse.urljoin(req.full_url, newurl)
        plan = validate_public_http_url(target, resolver=self._resolver)
        self._current_plan = plan
        headers = {k: v for k, v in (req.headers or {}).items()
                   if k.lower() not in ("content-length", "content-type", "authorization")}
        return urllib.request.Request(plan.canonical_url, headers=headers,
                                      origin_req_host=req.origin_req_host, unverifiable=True)

    @property
    def plan(self) -> DestinationPlan:
        return self._current_plan


def guarded_urlopen(url: str, *, timeout_s: float = 12.0,
                    max_bytes: int = DEFAULT_RESPONSE_BYTES,
                    resolver=None, connect_factory=None,
                    extra_headers: dict | None = None) -> FetchOutcome:
    """Perform an HTTP GET whose every network decision passes the guard.

    Returns FetchOutcome. Raises GuardError for rejected destinations/redirects
    and urllib/socket errors for network failures (callers must not surface raw
    error text).
    """
    resolver = resolver or resolve_host_addresses
    plan = validate_public_http_url(url, resolver=resolver)
    redirect_handler = _ValidatedRedirectHandler(plan, resolver, connect_factory)
    # ProxyHandler({}) disables environment proxies: an HTTP_PROXY override must
    # not become an unvalidated egress path.
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        _PinnedHTTPHandler(redirect_handler, connect_factory),
        _PinnedHTTPSHandler(redirect_handler, connect_factory),
        redirect_handler,
    )
    headers = {"User-Agent": "GrowthOS-Scout-PublicResearch/1.0",
               "Accept-Encoding": "identity"}
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(plan.canonical_url, headers=headers)
    try:
        with opener.open(req, timeout=timeout_s) as response:
            body = response.read(max_bytes + 1)
            truncated = len(body) > max_bytes
            if truncated:
                body = body[:max_bytes]
            status = int(getattr(response, "status", 200))
            resp_headers = {str(k).lower(): str(v) for k, v in response.headers.items()}
            final_url = response.geturl()
    except GuardError:
        raise
    except urllib.error.HTTPError as exc:
        # HTTPError is raised for 4xx/5xx — surface status with a bounded body.
        body = exc.read(max_bytes + 1)
        truncated = len(body) > max_bytes
        if truncated:
            body = body[:max_bytes]
        resp_headers = {str(k).lower(): str(v) for k, v in (exc.headers or {}).items()}
        return FetchOutcome(exc.code, url, resp_headers, body, truncated)
    return FetchOutcome(status, final_url, resp_headers, body, truncated)


# ---------------------------------------------------------------------------
# Service identity (bearer credential) and fail-closed bind rule
# ---------------------------------------------------------------------------

def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(str(a).encode("utf-8"), str(b).encode("utf-8"))


def verify_bearer(header_value: str | None, expected_token: str | None) -> bool:
    """Constant-time bearer check. Missing/invalid credential always False."""
    if not expected_token or not header_value:
        return False
    match = _BEARER_RE.match(header_value)
    if not match:
        return False
    return constant_time_equals(match.group(1), expected_token)


def is_loopback_bind(host: str) -> bool:
    lowered = (host or "").lower().rstrip(".")
    return lowered in ("localhost", "::1") or lowered.startswith("127.")


def bind_security_violation(host: str, auth_token: str | None) -> str | None:
    """Return a human-safe boot error when the bind would create an
    unauthenticated network-reachable crawler; None when the bind is safe."""
    if is_loopback_bind(host):
        return None
    if not auth_token:
        return ("fail-closed: SCRAPLING_HOST is a non-loopback bind but no service "
                "credential is configured; set SCRAPLING_AUTH_TOKEN or bind to loopback")
    return None
