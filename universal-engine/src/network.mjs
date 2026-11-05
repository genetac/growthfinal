import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpsRequest } from "node:https";
import { request as httpRequest } from "node:http";
import { fail, int, EngineError } from "./core.mjs";
export function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || b === 2)) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) === 6) {
    const s = address.toLowerCase();
    return (
      /^[23]/.test(s) && !s.startsWith("2001:db8") && !s.includes("::ffff:")
    );
  }
  return false;
}
export class NetworkPolicy {
  constructor({
    allowHosts = [],
    allowLoopbackForTests = false,
    timeoutMs = 10000,
    maxBytes = 12 * 1024 * 1024,
  } = {}) {
    this.hosts = new Set(allowHosts.map((x) => x.toLowerCase()));
    this.test = allowLoopbackForTests;
    this.timeoutMs = timeoutMs;
    this.maxBytes = maxBytes;
  }
  async resolve(url) {
    const u = new URL(url),
      hostname = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!this.hosts.has(hostname) || u.username || u.password || u.hash)
      fail(
        "destination_denied",
        "Destination is not operator-allowlisted",
        403,
      );
    const loop = this.test && ["127.0.0.1", "::1"].includes(hostname);
    if (u.protocol !== "https:" && !(loop && u.protocol === "http:"))
      fail("destination_denied", "Verified HTTPS required", 403);
    const results = isIP(hostname)
      ? [{ address: hostname, family: isIP(hostname) }]
      : await lookup(hostname, { all: true });
    if (
      !results.length ||
      (!loop && results.some((x) => !publicAddress(x.address)))
    )
      fail("destination_denied", "Non-public destination denied", 403);
    return { u, hostname, pinned: results[0] };
  }
  async send(url, { method = "GET", headers = {}, body = null } = {}) {
    const { u, hostname, pinned } = await this.resolve(url);
    if (!["GET", "HEAD", "PUT", "POST", "DELETE"].includes(method))
      fail("invalid_input", "Unsupported HTTP method");
    if (body !== null && !Buffer.isBuffer(body))
      throw Error("Buffer body required");
    if (body?.length > this.maxBytes) fail("too_large");
    for (const [k, v] of Object.entries(headers))
      if (!/^[a-zA-Z0-9-]+$/.test(k) || /[\r\n]/.test(String(v)))
        fail("invalid_input", "Invalid HTTP header");
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        err ? reject(err) : resolve(value);
      };
      const req = (u.protocol === "https:" ? httpsRequest : httpRequest)(
        {
          protocol: u.protocol,
          hostname,
          port: u.port || undefined,
          path: u.pathname + u.search,
          method,
          headers: {
            ...headers,
            ...(body ? { "Content-Length": body.length } : {}),
          },
          agent: false,
          rejectUnauthorized: true,
          minVersion: "TLSv1.2",
          lookup: (_h, opts, cb) =>
            opts?.all
              ? cb(null, [pinned])
              : cb(null, pinned.address, pinned.family),
        },
        (res) => {
          const chunks = [];
          let bytes = 0;
          res.on("data", (c) => {
            bytes += c.length;
            if (bytes > this.maxBytes) {
              req.destroy();
              finish(new EngineError("response_too_large"));
            } else chunks.push(c);
          });
          res.on("end", () =>
            finish(null, {
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks),
            }),
          );
          res.on("error", () =>
            finish(new EngineError("network_error", "Response failed", 502)),
          );
        },
      );
      req.setTimeout(this.timeoutMs, () => req.destroy(new Error("timeout")));
      req.on("error", () =>
        finish(
          new EngineError(
            ["PUT", "POST", "DELETE"].includes(method)
              ? "uncertain_external_effect"
              : "network_error",
            "Remote outcome unavailable",
            502,
          ),
        ),
      );
      if (body) req.write(body);
      req.end();
    });
  }
}
