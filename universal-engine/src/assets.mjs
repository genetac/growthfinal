import {
  mkdir,
  readFile,
  writeFile,
  link,
  unlink,
  open,
} from "node:fs/promises";
import { join } from "node:path";
import { fail, id, str, digest, uid } from "./core.mjs";
/** Persist a directory entry change. Windows has no directory handle sync (NTFS journals its metadata), so the call is
 * skipped there; POSIX hosts keep the durable rename/link guarantee. Repair 2026-11-05, Windows audit. */
async function syncDirectory(directory) {
  if (process.platform === "win32") return;
  const handle = await open(directory, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
export class LocalObjects {
  constructor(directory) {
    this.directory = directory;
  }
  path(key) {
    if (
      typeof key !== "string" ||
      key.length > 1024 ||
      key.split("/").some((p) => !p || p === "." || p === "..")
    )
      fail("invalid_input");
    return join(this.directory, digest(key) + ".object");
  }
  async health() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    return {
      healthy: true,
      capabilities: ["object.read", "object.write", "object.delete"],
      mode: "local-file",
    };
  }
  async put(key, body) {
    await this.health();
    const target = this.path(key),
      temp = target + "." + uid() + ".tmp";
    try {
      const f = await open(temp, "wx", 0o600);
      try {
        await f.writeFile(body);
        await f.sync();
      } finally {
        await f.close();
      }
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    try {
      await link(temp, target);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const existing = await readFile(target);
      if (digest(existing) !== digest(body))
        fail("conflict", "Immutable object differs", 409);
    } finally {
      await unlink(temp).catch(() => {});
    }
    await syncDirectory(this.directory);
    return { sha256: digest(body) };
  }
  async get(key) {
    try {
      return await readFile(this.path(key));
    } catch (e) {
      if (e.code === "ENOENT") fail("not_found", "Object unavailable", 404);
      throw e;
    }
  }
  async delete(key) {
    try {
      await unlink(this.path(key));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await syncDirectory(this.directory);
    return { deleted: true };
  }
}
export class Assets {
  constructor(engine, objects, { storageIdentity = { mode: "local" } } = {}) {
    this.e = engine;
    this.objects = objects;
    this.storageIdentity = storageIdentity;
  }
  async put(token, business, key, { id: assetId, name, contentType, bytes }) {
    id(assetId);
    id(key, "command key");
    str(name, "name", 200);
    str(contentType, "content type", 100);
    if (!Buffer.isBuffer(bytes) || bytes.length > 8 * 1024 * 1024)
      fail("too_large", "Maximum asset size is 8 MiB", 413);
    const hash = digest(bytes),
      s = await this.e.session(token, "asset.write", business),
      objectKey = `${s.tenant}/${business}/${assetId}`,
      scope = `object:${objectKey}`;
    await this.e.required(s, business, "business", business);
    let encrypted;
    try {
      encrypted = await this.objects.get(objectKey);
      const stored = this.e.store.codec.open(scope, encrypted.toString());
      if (digest(Buffer.from(stored.base64, "base64")) !== hash)
        fail("conflict", "Immutable asset identifier already used", 409);
    } catch (e) {
      if (e.code !== "not_found") throw e;
      encrypted = Buffer.from(
        this.e.store.codec.seal(scope, { base64: bytes.toString("base64") }),
      );
      try {
        await this.objects.put(objectKey, encrypted);
      } catch (e) {
        if (e.code !== "conflict") throw e;
        const old = await this.objects.get(objectKey);
        if (
          digest(
            Buffer.from(
              this.e.store.codec.open(scope, old.toString()).base64,
              "base64",
            ),
          ) !== hash
        )
          throw e;
      }
    }
    return this.e.execute(
      token,
      "asset.write",
      business,
      key,
      {
        id: assetId,
        name,
        contentType,
        sha256: hash,
        size: bytes.length,
        storage: this.storageIdentity,
      },
      async () => ({
        changes: [
          {
            type: "blob",
            id: assetId,
            expected: 0,
            data: {
              objectKey,
              name,
              contentType,
              sha256: hash,
              size: bytes.length,
              status: "stored",
              storage: this.storageIdentity,
            },
          },
        ],
        events: [{ kind: "asset.recorded", subject: assetId }],
        result: { id: assetId, sha256: hash, size: bytes.length },
      }),
    );
  }
  async get(token, business, assetId) {
    const s = await this.e.session(token, "asset.read", business),
      r = await this.e.required(s, business, "blob", assetId),
      storageMatches =
        digest(r.data.storage ?? { mode: "local" }) ===
        digest(this.storageIdentity),
      b = storageMatches
        ? await this.objects.get(r.data.objectKey)
        : fail(
            "binding_mismatch",
            "Asset belongs to a different storage binding",
            409,
          ),
      value = this.e.store.codec.open(
        `object:${r.data.objectKey}`,
        b.toString(),
      ),
      bytes = Buffer.from(value.base64, "base64");
    if (digest(bytes) !== r.data.sha256)
      fail("integrity_error", "Asset content differs", 500);
    return { bytes, contentType: r.data.contentType, name: r.data.name };
  }
}
