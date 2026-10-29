#!/usr/bin/env python3
"""Marketplace listing adapter: pure extraction and the off-by-default endpoint. No network."""
import os
import sys
import unittest

SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, SERVICE_DIR)
import guard  # noqa: E402
import marketplace  # noqa: E402
import server as service  # noqa: E402

PAGE = """<html><head><title>Alma Chaab | Wolt</title>
<meta property="og:description" content="Lebanese street food in Kedainiai">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Restaurant","name":"Alma Chaab","servesCuisine":["Lebanese","Falafel"],
"priceRange":"€€","aggregateRating":{"@type":"AggregateRating","ratingValue":"9,2","ratingCount":"148"},
"address":{"@type":"PostalAddress","streetAddress":"Didžioji g. 1","addressLocality":"Kėdainiai"},
"hasMenu":{"@type":"Menu","hasMenuSection":[{"@type":"MenuSection","hasMenuItem":[
 {"@type":"MenuItem","name":"Falafel wrap","offers":{"@type":"Offer","price":"6.50","priceCurrency":"EUR"}},
 {"@type":"MenuItem","name":"Hummus","offers":{"@type":"Offer","price":"4.90","priceCurrency":"EUR"}},
 {"@type":"MenuItem","name":"Shawarma","offers":[{"@type":"Offer","price":"8.20","priceCurrency":"EUR"}]},
 {"@type":"MenuItem","name":"Hummus","offers":{"price":"4.90"}}]}]}}</script>
<script type="application/ld+json">not json</script></head><body></body></html>"""


class Extraction(unittest.TestCase):
    def test_reads_only_what_the_page_publishes(self):
        x = marketplace.extract_listing(PAGE, "https://wolt.com/lt/ltu/kedainiai/restaurant/alma-chaab")
        self.assertEqual(x["name"], "Alma Chaab")
        self.assertEqual(x["venueType"], "Restaurant")
        self.assertEqual(x["cuisine"], "Lebanese, Falafel")
        self.assertEqual(x["rating"], 9.2)
        self.assertEqual(x["ratingCount"], 148)
        self.assertEqual(x["address"], "Didžioji g. 1 Kėdainiai")
        self.assertEqual([i["name"] for i in x["menuItems"]], ["Falafel wrap", "Hummus", "Shawarma"], "duplicates dropped")
        self.assertEqual(x["medianPrice"], 6.5)
        self.assertEqual(x["description"], "Lebanese street food in Kedainiai")
        self.assertTrue(x["structuredData"])

    def test_no_structured_data_stays_unknown(self):
        x = marketplace.extract_listing("<html><head><title>Venue</title></head></html>", "https://food.bolt.eu/x")
        self.assertEqual([x["name"], x["rating"], x["ratingCount"], x["menuItemCount"], x["structuredData"]], ["Venue", None, None, 0, False])

    def test_hosts_are_off_by_default_and_match_subdomains(self):
        self.assertEqual(marketplace.allowed_hosts({}), set())
        hosts = marketplace.allowed_hosts({"SCRAPLING_MARKETPLACE_HOSTS": "wolt.com, food.bolt.eu"})
        self.assertEqual(marketplace.host_allowed("https://www.wolt.com/a", hosts), "wolt.com")
        self.assertIsNone(marketplace.host_allowed("https://notwolt.com/a", hosts))


class Endpoint(unittest.TestCase):
    def setUp(self):
        self._validate, self._open, self._robots = guard.validate_public_http_url, guard.guarded_urlopen, service.robots_allowed
        guard.validate_public_http_url = lambda url, **_: type("P", (), {"canonical_url": url})()
        self.fetched = []

        def fake_open(url, **kw):
            self.fetched.append(url)
            return type("O", (), {"status": 200, "url": url, "body": PAGE.encode(), "truncated": False})()
        guard.guarded_urlopen = fake_open
        service.robots_allowed = lambda url, deadline=None: True

    def tearDown(self):
        guard.validate_public_http_url, guard.guarded_urlopen, service.robots_allowed = self._validate, self._open, self._robots

    def test_not_enabled_fetches_nothing(self):
        r = service.marketplace_listing({"url": "https://wolt.com/x"}, environ={})
        self.assertEqual(r["status"], "not_enabled")
        self.assertEqual(self.fetched, [])

    def test_robots_block_fetches_nothing(self):
        service.robots_allowed = lambda url, deadline=None: False
        r = service.marketplace_listing({"url": "https://wolt.com/x"}, environ={"SCRAPLING_MARKETPLACE_HOSTS": "wolt.com"})
        self.assertEqual(r["status"], "blocked")
        self.assertEqual(self.fetched, [])

    def test_allowed_host_reads_one_page(self):
        r = service.marketplace_listing({"url": "https://wolt.com/x"}, environ={"SCRAPLING_MARKETPLACE_HOSTS": "wolt.com"})
        self.assertEqual([r["status"], r["platform"], r["listing"]["ratingCount"]], ["observed", "wolt.com", 148])
        self.assertEqual(self.fetched, ["https://wolt.com/x"])

    def test_unknown_fields_rejected(self):
        with self.assertRaises(Exception):
            service.marketplace_listing({"url": "https://wolt.com/x", "pages": 5}, environ={"SCRAPLING_MARKETPLACE_HOSTS": "wolt.com"})


if __name__ == "__main__":
    unittest.main()
