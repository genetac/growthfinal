"""Marketplace listing adapter (Growth Decisions phase G).

Reads ONE public listing page (an ordering platform venue page, for example) that an
operator asked for, and extracts what the page itself publishes as structured data:
schema.org JSON-LD (name, cuisine, price range, rating and rating count, address,
menu items with prices) and Open Graph title/description. No login, no API, no
pagination, no browser automation; robots.txt is honoured by the caller.

Off by default: a host is read only when it is listed in SCRAPLING_MARKETPLACE_HOSTS
(comma separated, e.g. "wolt.com,food.bolt.eu"). The owner adds a host after checking
that platform's terms. The output is posted to Growth OS, which stores it as a market
observation like every other provider answer.
"""
from __future__ import annotations

import json
import os
import re
from html.parser import HTMLParser
from urllib.parse import urlparse

ADAPTER_VERSION = "marketplace-listing-v1"
MAX_ITEMS = 300


def allowed_hosts(environ=None) -> set[str]:
    env = os.environ if environ is None else environ
    return {h.strip().lower().lstrip(".") for h in (env.get("SCRAPLING_MARKETPLACE_HOSTS") or "").split(",") if h.strip()}


def host_allowed(url: str, hosts: set[str]) -> str | None:
    """Return the matching allow-listed host, or None."""
    host = (urlparse(url).hostname or "").lower()
    for h in hosts:
        if host == h or host.endswith("." + h):
            return h
    return None


class _Collect(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ld: list[str] = []
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_ld = False
        self._in_title = False
        self._buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_ld, self._buf = True, []
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key in {"og:title", "og:description", "og:site_name", "description"} and key not in self.meta:
                self.meta[key] = a.get("content", "")[:500]
        elif tag == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == "script" and self._in_ld:
            self.ld.append("".join(self._buf))
            self._in_ld = False
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_ld:
            self._buf.append(data)
        elif self._in_title and len(self.title) < 300:
            self.title += data


def _types(node) -> set[str]:
    t = node.get("@type") if isinstance(node, dict) else None
    return {str(x) for x in (t if isinstance(t, list) else [t]) if x}


def _walk(node):
    if isinstance(node, list):
        for x in node:
            yield from _walk(x)
    elif isinstance(node, dict):
        yield node
        for k, v in node.items():
            if k != "@context" and isinstance(v, (list, dict)):
                yield from _walk(v)


def _num(v):
    try:
        n = float(str(v).replace(",", ".").strip())
        return n if n == n else None
    except Exception:
        return None


def _text(v, n=300):
    if isinstance(v, list):
        v = ", ".join(str(x) for x in v if isinstance(x, (str, int, float)))
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


VENUE_TYPES = {"Restaurant", "FoodEstablishment", "LocalBusiness", "Store", "CafeOrCoffeeShop", "FastFoodRestaurant", "Bakery", "BarOrPub"}


def extract_listing(html: str, url: str) -> dict:
    """Pure extraction: what the page publishes. Unknown stays None; nothing is inferred."""
    p = _Collect()
    try:
        p.feed(html)
    except Exception:
        pass
    nodes = []
    for raw in p.ld:
        try:
            nodes.extend(_walk(json.loads(raw)))
        except Exception:
            continue
    venue = next((n for n in nodes if _types(n) & VENUE_TYPES), None)
    rating = venue.get("aggregateRating") if isinstance(venue, dict) and isinstance(venue.get("aggregateRating"), dict) else {}
    addr = venue.get("address") if isinstance(venue, dict) else None
    address = _text(" ".join(_text(addr.get(k), 120) for k in ("streetAddress", "addressLocality", "postalCode") if addr.get(k)) if isinstance(addr, dict) else addr, 300) or None
    items, seen = [], set()
    for n in nodes:
        if "MenuItem" not in _types(n) and "Product" not in _types(n):
            continue
        offers = n.get("offers")
        offer = offers[0] if isinstance(offers, list) and offers else offers if isinstance(offers, dict) else {}
        name = _text(n.get("name"), 160)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        items.append({"name": name, "price": _num(offer.get("price")) if isinstance(offer, dict) else None,
                      "currency": _text(offer.get("priceCurrency"), 8) or None if isinstance(offer, dict) else None,
                      "description": _text(n.get("description"), 300) or None})
        if len(items) >= MAX_ITEMS:
            break
    prices = [i["price"] for i in items if i["price"] is not None]
    return {
        "url": url,
        "name": _text(venue.get("name"), 200) if venue else (p.meta.get("og:title") or _text(p.title, 200) or None),
        "venueType": sorted(_types(venue))[0] if venue else None,
        "cuisine": _text(venue.get("servesCuisine"), 200) or None if venue else None,
        "priceRange": _text(venue.get("priceRange"), 20) or None if venue else None,
        "rating": _num(rating.get("ratingValue")) if rating else None,
        "ratingCount": int(_num(rating.get("ratingCount") or rating.get("reviewCount")) or 0) or None if rating else None,
        "address": address,
        "description": _text(p.meta.get("og:description") or p.meta.get("description"), 500) or None,
        "menuItems": items,
        "menuItemCount": len(items),
        "medianPrice": sorted(prices)[len(prices) // 2] if prices else None,
        "structuredData": bool(nodes),
        "adapterVersion": ADAPTER_VERSION,
    }
