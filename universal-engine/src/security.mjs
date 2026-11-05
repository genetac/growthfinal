import { randomBytes, timingSafeEqual } from "node:crypto";
import { fail, id, int, str, fields, digest, uid } from "./core.mjs";
export const allows = (grants, op) =>
  grants.includes("*") ||
  grants.includes(op) ||
  grants.includes(op.split(".")[0] + ".*");
function grants(value) {
  fields(value, ["actions", "businesses"], ["actions", "businesses"]);
  if (
    !Array.isArray(value.actions) ||
    !value.actions.length ||
    value.actions.length > 100 ||
    value.actions.some(
      (x) =>
        typeof x !== "string" ||
        !/^([a-z][a-z0-9-]*\.(?:[a-z][a-z0-9-]*|\*)|\*)$/.test(x),
    )
  )
    fail("invalid_input", "Invalid actions");
  if (
    value.businesses !== "all" &&
    (!Array.isArray(value.businesses) ||
      value.businesses.length > 100 ||
      !value.businesses.length)
  )
    fail("invalid_input", "Invalid business grants");
  if (value.businesses !== "all") value.businesses.forEach((x) => id(x));
  return structuredClone(value);
}
export class Security {
  constructor(store) {
    this.store = store;
  }
  prepareIssue({ tenant, actor, grant, expiresAt }, parent = null) {
    id(tenant);
    id(actor);
    grant = grants(grant);
    const now = this.store.now();
    int(expiresAt, "expiry", now + 1000, now + 90 * 86400000);
    if (parent) {
      if (!allows(parent.grants.actions, "auth.issue"))
        fail("forbidden", "Delegation denied", 403);
      if (
        tenant !== parent.tenant ||
        expiresAt > parent.expiresAt ||
        grant.actions.some((a) => !allows(parent.grants.actions, a)) ||
        (parent.grants.businesses !== "all" &&
          (grant.businesses === "all" ||
            grant.businesses.some(
              (b) => !parent.grants.businesses.includes(b),
            )))
      )
        fail("forbidden", "Delegation exceeds parent authority", 403);
    }
    const tokenId = uid(),
      secret = randomBytes(32).toString("base64url");
    return {
      token: `ue1.${Buffer.from(tenant).toString("base64url")}.${tokenId}.${secret}`,
      tokenId,
      expiresAt,
      step: {
        sql: "INSERT INTO ue_tokens VALUES(?,?,?,?,?,?,0)",
        params: [
          tenant,
          tokenId,
          digest(secret),
          actor,
          this.store.codec.seal(`grant:${tenant}:${tokenId}`, grant),
          expiresAt,
        ],
      },
    };
  }
  async issue(input, parent = null) {
    const issued = this.prepareIssue(input, parent);
    await this.store.driver.batch(input.tenant, [
      ...this.store.guard(input.tenant, parent, !!parent),
      issued.step,
    ]);
    return {
      token: issued.token,
      tokenId: issued.tokenId,
      expiresAt: issued.expiresAt,
    };
  }
  async issueCommand(engine, token, key, input) {
    return engine.execute(
      token,
      "auth.issue",
      "system",
      key,
      input,
      async (parent) => {
        const issued = this.prepareIssue(
          { tenant: parent.tenant, ...input },
          parent,
        );
        return {
          controlSteps: [issued.step],
          events: [{ kind: "credential.issued", subject: issued.tokenId }],
          result: {
            token: issued.token,
            tokenId: issued.tokenId,
            expiresAt: issued.expiresAt,
          },
        };
      },
    );
  }
  async revokeCommand(engine, token, key, { tokenId }) {
    id(tokenId);
    return engine.execute(
      token,
      "auth.revoke",
      "system",
      key,
      { tokenId },
      async (parent) => ({
        controlSteps: [
          {
            sql: "UPDATE ue_tokens SET revoked=1 WHERE tenant=? AND id=?",
            params: [parent.tenant, tokenId],
            expect: 1,
          },
        ],
        events: [{ kind: "credential.revoked", subject: tokenId }],
        result: { revoked: true },
      }),
    );
  }
  async authenticate(token, op, business) {
    if (typeof token !== "string" || token.length > 400)
      fail("unauthorized", "Invalid credentials", 401);
    const [v, t, tokenId, secret, ...rest] = token.split(".");
    let tenant;
    try {
      tenant = Buffer.from(t ?? "", "base64url").toString();
      id(tenant);
    } catch {
      fail("unauthorized", "Invalid credentials", 401);
    }
    if (
      v !== "ue1" ||
      rest.length ||
      !/^[a-f0-9]{32}$/.test(tokenId ?? "") ||
      !/^[A-Za-z0-9_-]{43}$/.test(secret ?? "")
    )
      fail("unauthorized", "Invalid credentials", 401);
    const row = await this.store.token(tenant, tokenId),
      actual = Buffer.from(digest(secret), "hex"),
      expected = Buffer.from(row?.hash ?? "0".repeat(64), "hex");
    if (
      !row ||
      row.revoked ||
      Number(row.expires_ms) <= this.store.now() ||
      expected.length !== actual.length ||
      !timingSafeEqual(actual, expected)
    )
      fail("unauthorized", "Invalid credentials", 401);
    const g = grants(
      this.store.codec.open(`grant:${tenant}:${tokenId}`, row.grants),
    );
    if (
      (op && !allows(g.actions, op)) ||
      (business && g.businesses !== "all" && !g.businesses.includes(business))
    )
      fail("forbidden", "Operation outside granted scope", 403);
    return Object.freeze({
      tenant,
      tokenId,
      actor: row.actor,
      grants: g,
      expiresAt: Number(row.expires_ms),
    });
  }
  async revoke(token, tokenId) {
    const s = await this.authenticate(token, "auth.revoke");
    id(tokenId);
    await this.store.driver.batch(s.tenant, [
      ...this.store.guard(s.tenant, s),
      {
        sql: "UPDATE ue_tokens SET revoked=1 WHERE tenant=? AND id=?",
        params: [s.tenant, tokenId],
        expect: 1,
      },
    ]);
    return { revoked: true };
  }
}
export class SecretVault {
  constructor(store) {
    this.store = store;
  }
  async put(session, key, secretId, value) {
    id(secretId);
    str(value, "secret", 16000);
    return this.store.commit({
      session,
      key,
      operation: "secret.put",
      input: { secretId, digest: digest(value) },
      business: "system",
      changes: [{ type: "secret", id: secretId, expected: 0, data: { value } }],
      events: [{ kind: "secret.created", subject: secretId }],
      result: { id: secretId },
    });
  }
  async resolve(tenant, secretId) {
    const r = await this.store.get(tenant, "system", "secret", secretId);
    if (!r) fail("not_found", "Secret unavailable", 404);
    return r.data.value;
  }
}
