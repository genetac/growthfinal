import { createHmac } from "node:crypto";
import { digest, fail, id, str } from "./core.mjs";
import { NetworkPolicy } from "./network.mjs";
const hmac = (key, value) => createHmac("sha256", key).update(value).digest();
export const encodePath = (x) =>
  encodeURIComponent(x).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
export function signS3({
  method,
  url,
  body = Buffer.alloc(0),
  accessKeyId,
  secretAccessKey,
  region = "auto",
  date = new Date(),
  headers = {},
}) {
  const u = new URL(url),
    stamp = date.toISOString().replace(/[-:]|\.\d{3}/g, ""),
    day = stamp.slice(0, 8),
    payload = digest(body);
  const map = Object.fromEntries(
    Object.entries({
      ...headers,
      host: u.host,
      "x-amz-date": stamp,
      "x-amz-content-sha256": payload,
    }).map(([k, v]) => [
      k.toLowerCase(),
      String(v).trim().replace(/\s+/g, " "),
    ]),
  );
  const names = Object.keys(map).sort(),
    canonicalHeaders = names.map((k) => k + ":" + map[k] + "\n").join(""),
    signedHeaders = names.join(";");
  const query = [...u.searchParams]
    .map(([k, v]) => [encodePath(k), encodePath(v)])
    .sort((a, b) =>
      a[0] < b[0]
        ? -1
        : a[0] > b[0]
          ? 1
          : a[1] < b[1]
            ? -1
            : a[1] > b[1]
              ? 1
              : 0,
    )
    .map((x) => x.join("="))
    .join("&");
  const canonicalRequest = [
      method,
      u.pathname,
      query,
      canonicalHeaders,
      signedHeaders,
      payload,
    ].join("\n"),
    scope = `${day}/${region}/s3/aws4_request`,
    stringToSign = [
      "AWS4-HMAC-SHA256",
      stamp,
      scope,
      digest(canonicalRequest),
    ].join("\n"),
    key = hmac(
      hmac(hmac(hmac("AWS4" + secretAccessKey, day), region), "s3"),
      "aws4_request",
    ),
    signature = hmac(key, stringToSign).toString("hex");
  return {
    headers: {
      ...map,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    canonicalRequest,
    stringToSign,
    signature,
  };
}
export class R2Objects {
  constructor({
    accountId,
    bucket,
    accessKeyId,
    secretAccessKey,
    jurisdiction,
    network,
    endpoint,
    clock = () => new Date(),
  }) {
    if (
      !/^[a-f0-9]{32}$/.test(accountId) ||
      !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)
    )
      fail("invalid_input", "Invalid R2 account or bucket");
    str(accessKeyId, "access key");
    str(secretAccessKey, "secret");
    if (jurisdiction && !["eu", "us", "fedramp"].includes(jurisdiction))
      fail("invalid_input");
    const standard = `https://${accountId}.${jurisdiction ? jurisdiction + "." : ""}r2.cloudflarestorage.com`;
    if (
      endpoint &&
      (!network?.test ||
        !["127.0.0.1", "[::1]"].includes(new URL(endpoint).hostname))
    )
      fail(
        "destination_denied",
        "Custom endpoint is limited to explicit loopback tests",
        403,
      );
    this.endpoint = endpoint ?? standard;
    this.bucket = bucket;
    this.accessKeyId = accessKeyId;
    this.secretAccessKey = secretAccessKey;
    this.clock = clock;
    this.network =
      network ??
      new NetworkPolicy({
        allowHosts: [new URL(standard).hostname],
        maxBytes: 16 * 1024 * 1024,
      });
  }
  path(key = "") {
    if (
      key &&
      (key.length > 1024 ||
        key.split("/").some((x) => !x || x === "." || x === ".."))
    )
      fail("invalid_input", "Invalid object key");
    return (
      this.endpoint +
      "/" +
      encodePath(this.bucket) +
      (key ? "/" + key.split("/").map(encodePath).join("/") : "")
    );
  }
  async call(method, key = "", body = Buffer.alloc(0), headers = {}) {
    const url = this.path(key),
      signed = signS3({
        method,
        url,
        body,
        headers,
        accessKeyId: this.accessKeyId,
        secretAccessKey: this.secretAccessKey,
        date: this.clock(),
      });
    const response = await this.network.send(url, {
      method,
      headers: signed.headers,
      body: ["PUT", "POST"].includes(method) ? body : null,
    });
    if (response.status >= 300 && response.status < 400)
      fail("redirect_denied", "Provider redirects are not followed", 502);
    return response;
  }
  async health() {
    const r = await this.call("HEAD");
    return {
      healthy: r.status === 200,
      status: r.status,
      supportedCapabilities: ["object.read", "object.write", "object.delete"],
      verifiedCapabilities: r.status === 200 ? ["bucket.head"] : [],
      discovery: "configured bucket only; no account-wide enumeration",
    };
  }
  async put(key, body) {
    const r = await this.call("PUT", key, body, {
      "content-type": "application/octet-stream",
      "if-none-match": "*",
      "x-amz-meta-sha256": digest(body),
    });
    if (r.status === 412) {
      const old = await this.get(key);
      if (digest(old) !== digest(body))
        fail("conflict", "Immutable object differs", 409);
      return { existing: true };
    }
    if (r.status < 200 || r.status >= 300)
      fail("provider_error", `Object write rejected (${r.status})`, 502);
    return { existing: false };
  }
  async get(key) {
    const r = await this.call("GET", key);
    if (r.status === 404) fail("not_found", "Object unavailable", 404);
    if (r.status !== 200)
      fail("provider_error", `Object read rejected (${r.status})`, 502);
    return r.body;
  }
  async delete(key) {
    const r = await this.call("DELETE", key);
    if (![200, 204, 404].includes(r.status))
      fail("provider_error", "Object deletion rejected", 502);
    return { deleted: true };
  }
}
