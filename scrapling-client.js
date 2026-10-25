/* Growth OS Scout — Scrapling bridge (rc.31)
 * Optional local/remote public-web crawler. Google/Maps remain browser-evidence surfaces.
 *
 * F-06: the hardened sidecar authenticates every non-public endpoint with a
 * shared service credential. Configure both sides with the same value:
 *   - service: SCRAPLING_AUTH_TOKEN environment variable
 *   - extension: globalThis.__GROWTH_OS_SCRAPLING_AUTH_TOKEN (same override
 *     pattern as __GROWTH_OS_SCRAPLING_BASE_URL)
 * When no token is configured the client behaves exactly as before; the
 * service only accepts unauthenticated calls on a loopback bind (it refuses
 * to boot non-loopback without a credential).
 */
(() => {
  const DEFAULT_BASE = 'http://127.0.0.1:8765';
  const HEALTH_TTL_MS = 30_000;
  let health = { ok: false, checkedAt: 0 };

  function baseUrl() {
    try {
      const stored = globalThis.__GROWTH_OS_SCRAPLING_BASE_URL;
      return String(stored || DEFAULT_BASE).replace(/\/$/, '');
    } catch (_) { return DEFAULT_BASE; }
  }

  function authToken() {
    try {
      const stored = globalThis.__GROWTH_OS_SCRAPLING_AUTH_TOKEN;
      return stored ? String(stored) : '';
    } catch { return ''; }
  }

  async function request(path, payload, timeoutMs = 95_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = { 'content-type': 'application/json', 'x-growth-os-client': 'scout-extension' };
    const token = authToken();
    if (token) headers.authorization = `Bearer ${token}`;
    try {
      const response = await fetch(`${baseUrl()}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload || {}),
        signal: controller.signal,
      });
      const text = await response.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = { error: text }; }
      if (!response.ok) throw new Error(data?.error || `Scrapling service HTTP ${response.status}`);
      return data;
    } finally { clearTimeout(timer); }
  }

  async function isAvailable(force = false) {
    if (!force && Date.now() - health.checkedAt < HEALTH_TTL_MS) return health.ok;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const response = await fetch(`${baseUrl()}/health`, { signal: controller.signal });
      clearTimeout(timer);
      health = { ok: response.ok, checkedAt: Date.now() };
    } catch (_) { health = { ok: false, checkedAt: Date.now() }; }
    return health.ok;
  }

  async function crawlBusiness(url, options = {}) {
    if (!url || !(await isAvailable())) return null;
    return request('/v1/crawl/business', {
      url: String(url),
      businessName: String(options.businessName || ''),
      address: String(options.address || ''),
      phone: String(options.phone || ''),
      mode: options.mode || 'public',
      maxPages: Math.max(1, Math.min(20, Number(options.maxPages || 10))),
      useStealth: Boolean(options.useStealth),
      includeMarkdown: Boolean(options.includeMarkdown),
    }, Number(options.timeoutMs || 95_000));
  }

  async function crawlCompetitors(urls = [], options = {}) {
    const clean = [...new Set((urls || []).filter(Boolean).map(String))].slice(0, Number(options.maxCompetitors || 5));
    if (!clean.length || !(await isAvailable())) return null;
    return request('/v1/crawl/competitors', {
      urls: clean,
      mode: options.mode || 'public',
      maxPages: Math.max(1, Math.min(12, Number(options.maxPages || 8))),
      useStealth: Boolean(options.useStealth),
    }, Number(options.timeoutMs || 180_000));
  }

  async function marketLanguage(urls = [], options = {}) {
    const clean = [...new Set((urls || []).filter(Boolean).map(String))].slice(0, 8);
    if (!clean.length || !(await isAvailable())) return null;
    return request('/v1/analyze/language', {
      urls: clean,
      maxPages: Math.max(1, Math.min(8, Number(options.maxPages || 5))),
      useStealth: Boolean(options.useStealth),
    }, Number(options.timeoutMs || 180_000));
  }

  globalThis.GrowthOsScraplingV1 = Object.freeze({
    isAvailable, crawlBusiness, crawlCompetitors, marketLanguage,
    getBaseUrl: baseUrl,
  });
})();
