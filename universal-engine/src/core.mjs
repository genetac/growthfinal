import {
  createHash,
  createHmac,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
export class EngineError extends Error {
  constructor(code, message = code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export const fail = (code, message, status) => {
  throw new EngineError(code, message, status);
};
export const id = (x, name = "id") => {
  if (typeof x !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(x))
    fail("invalid_input", `Invalid ${name}`);
  return x;
};
export const str = (x, name = "value", max = 2048) => {
  if (typeof x !== "string" || !x.trim() || x.length > max || !x.isWellFormed())
    fail("invalid_input", `Invalid ${name}`);
  return x;
};
export const int = (
  x,
  name = "integer",
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
) => {
  if (!Number.isSafeInteger(x) || x < min || x > max)
    fail("invalid_input", `Invalid ${name}`);
  return x;
};
export function canonical(x, depth = 0) {
  if (depth > 64) fail("invalid_input", "Maximum JSON nesting exceeded");
  if (x === null || typeof x === "boolean" || typeof x === "string")
    return JSON.stringify(x);
  if (typeof x === "number" && Number.isFinite(x)) return JSON.stringify(x);
  if (Array.isArray(x))
    return "[" + x.map((v) => canonical(v, depth + 1)).join(",") + "]";
  if (
    x &&
    (Object.getPrototypeOf(x) === Object.prototype ||
      Object.getPrototypeOf(x) === null)
  )
    return (
      "{" +
      Object.keys(x)
        .filter((k) => x[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(x[k], depth + 1))
        .join(",") +
      "}"
    );
  fail("invalid_input", "Only JSON data is supported");
}
export const digest = (x) =>
  createHash("sha256")
    .update(typeof x === "string" || Buffer.isBuffer(x) ? x : canonical(x))
    .digest("hex");
export const uid = () => randomBytes(16).toString("hex");
export function json(x, max = 262144) {
  const s = canonical(x);
  if (Buffer.byteLength(s) > max) fail("too_large", "Payload too large", 413);
  return s;
}
export function fields(x, allowed, required = []) {
  if (
    !x ||
    typeof x !== "object" ||
    Array.isArray(x) ||
    Object.keys(x).some((k) => !allowed.includes(k)) ||
    required.some((k) => !Object.hasOwn(x, k))
  )
    fail("invalid_input", "Invalid fields");
  return x;
}
export function codec(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw Error("32-byte encryption key required");
  const privateKey = Buffer.from(key);
  return Object.freeze({
    seal(scope, value) {
      const iv = randomBytes(12),
        c = createCipheriv("aes-256-gcm", privateKey, iv);
      c.setAAD(Buffer.from(scope));
      const body = Buffer.concat([
        c.update(json(value, 64 * 1024 * 1024), "utf8"),
        c.final(),
      ]);
      return [
        "ue1",
        iv.toString("base64url"),
        c.getAuthTag().toString("base64url"),
        body.toString("base64url"),
      ].join(".");
    },
    open(scope, value) {
      try {
        const [v, iv, tag, body, ...rest] = String(value).split(".");
        if (v !== "ue1" || rest.length) throw Error();
        const d = createDecipheriv(
          "aes-256-gcm",
          privateKey,
          Buffer.from(iv, "base64url"),
        );
        d.setAAD(Buffer.from(scope));
        d.setAuthTag(Buffer.from(tag, "base64url"));
        return JSON.parse(
          Buffer.concat([
            d.update(Buffer.from(body, "base64url")),
            d.final(),
          ]).toString(),
        );
      } catch {
        fail("integrity_error", "Encrypted data failed authentication", 500);
      }
    },
    sign(value) {
      return createHmac("sha256", privateKey)
        .update(json(value, 64 * 1024 * 1024))
        .digest("hex");
    },
    verify(value, sig) {
      const a = Buffer.from(this.sign(value)),
        b = Buffer.from(String(sig));
      return a.length === b.length && timingSafeEqual(a, b);
    },
  });
}
export function timestamp(value) {
  int(value, "timestamp", 0, 8640000000000000);
  return value;
}
export const ref = (type, recordId) => ({ type: id(type), id: id(recordId) });
export const scopeOf = (tenant, business, type, recordId) =>
  json([tenant, business, type, recordId]);
export function httpsUrl(value) {
  let u;
  try {
    u = new URL(str(value, "URL"));
  } catch {
    fail("invalid_input", "Invalid URL");
  }
  if (u.protocol !== "https:" || u.username || u.password || u.hash)
    fail("invalid_input", "HTTPS URL without credentials or fragment required");
  return u;
}
export const safeError = (e) => ({
  code: e instanceof EngineError ? e.code : "internal_error",
  message: e instanceof EngineError ? e.message : "Internal error",
});
