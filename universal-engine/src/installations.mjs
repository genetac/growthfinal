import { fail, id, int, str, fields } from "./core.mjs";
/** Growthfinal installation registration and credential rotation (contracts/ue-bridge-v1.json "installations").
 * A manager with installation.* for a business registers an installation and receives its token once. The token can only
 * send bridge events for that business and, once registered, only for that installation. Rotation issues a new token and
 * lets the old one work for a short overlap (or ends it at once); revocation ends every token of the installation.
 * Token secrets are never stored in records: ue_tokens keeps a hash, and the plain token is shown in the reply only. */
const DAY = 86400000,
  HOUR = 3600000;
const RUNTIMES = ["node", "php"];
/** Reminder 14 days before a token expires (at once for a shorter-lived token), and a second check at expiry. */
export const REMIND_BEFORE_MS = 14 * DAY;
const expiryJobs = (installation, tokenId, expiresMs, now) => [
  { id: "cred-remind-" + tokenId, kind: "installation.expiry", data: { installation, tokenId, stage: "reminder" }, availableAt: Math.max(now, expiresMs - REMIND_BEFORE_MS) },
  { id: "cred-expired-" + tokenId, kind: "installation.expiry", data: { installation, tokenId, stage: "expired" }, availableAt: expiresMs },
];
export class Installations {
  constructor(engine) {
    this.e = engine;
  }
  /** One installation token: bridge.event for one business, at most 90 days (the engine's token limit). */
  issue(s, business, installationId, days) {
    return this.e.security.prepareIssue({
      tenant: s.tenant,
      actor: "installation-" + installationId.slice(0, 80).replace(/[^A-Za-z0-9_-]/g, "-"),
      grant: { actions: ["bridge.event"], businesses: [business] },
      expiresAt: this.e.store.now() + days * DAY,
    });
  }
  /** Rotation or revocation settles open reminder alerts: marked closed with the reason; people still acknowledge them. */
  async settleReminders(s, business, reg, why) {
    const changes = [],
      at = new Date(this.e.store.now()).toISOString();
    for (const alertId of reg.data.credentialAlerts ?? []) {
      const a = await this.e.store.get(s.tenant, business, "ue-alert", alertId);
      if (a && a.data.findingState === "open")
        changes.push({ type: "ue-alert", id: alertId, expected: a.revision, data: { ...a.data, findingState: "closed", closedAt: at, closedReason: why } });
    }
    return changes;
  }
  setup(business, installationId, token) {
    return {
      GROWTH_UE_MODE: "CONNECTED",
      GROWTH_UE_BUSINESS: business,
      GROWTH_UE_INSTALLATION: installationId,
      GROWTH_UE_TOKEN: token,
      note: "Set these in the installation's server environment with GROWTH_UE_URL (the engine's https address). The token is shown only now; store it as a secret and never in the site files.",
    };
  }
  async register(token, business, key, input) {
    fields(input, ["installation", "label", "runtime", "days"], ["installation", "label", "runtime"]);
    id(input.installation, "installation");
    str(input.label, "label", 120);
    if (!RUNTIMES.includes(input.runtime)) fail("invalid_input", "Runtime must be node or php");
    const days = input.days ?? 90;
    int(days, "days", 1, 90);
    return this.e.execute(token, "installation.register", business, key, input, async (s) => {
      if (await this.e.store.get(s.tenant, business, "ue-installation-registration", input.installation))
        fail("conflict", "This installation is already registered; rotate its credential instead", 409);
      const issued = this.issue(s, business, input.installation, days),
        now = this.e.store.now();
      return {
        controlSteps: [issued.step],
        changes: [
          {
            type: "ue-installation-registration",
            id: input.installation,
            expected: 0,
            data: {
              installationId: input.installation,
              label: input.label,
              runtime: input.runtime,
              state: "active",
              token: { id: issued.tokenId, issuedMs: now, expiresMs: issued.expiresAt },
              previous: null,
              registeredBy: s.actor,
              registeredMs: now,
              rotations: 0,
            },
          },
          { type: "ue-installation-token", id: issued.tokenId, expected: 0, data: { installationId: input.installation } },
        ],
        jobs: expiryJobs(input.installation, issued.tokenId, issued.expiresAt, now),
        events: [{ kind: "installation.registered", subject: input.installation }],
        result: { installation: input.installation, tokenId: issued.tokenId, expiresMs: issued.expiresAt, setup: this.setup(business, input.installation, issued.token) },
      };
    });
  }
  async rotate(token, business, key, input) {
    fields(input, ["installation", "graceHours", "days"], ["installation"]);
    id(input.installation, "installation");
    const grace = input.graceHours ?? 24,
      days = input.days ?? 90;
    int(grace, "graceHours", 0, 72);
    int(days, "days", 1, 90);
    return this.e.execute(token, "installation.rotate", business, key, input, async (s) => {
      const reg = await this.e.required(s, business, "ue-installation-registration", input.installation);
      if (reg.data.state !== "active") fail("invalid_state", "A revoked installation cannot be rotated", 409);
      const issued = this.issue(s, business, input.installation, days),
        now = this.e.store.now(),
        old = reg.data.token,
        until = now + grace * HOUR,
        // No overlap when none is asked for, or when the old token has already expired.
        overlap = grace > 0 && old.expiresMs > now;
      const controlSteps = [issued.step];
      // A token still in its overlap from an earlier rotation ends now; the current one gets the new overlap.
      if (reg.data.previous) controlSteps.push(revoke(s.tenant, reg.data.previous.id));
      controlSteps.push(
        !overlap
          ? revoke(s.tenant, old.id)
          : { sql: "UPDATE ue_tokens SET expires_ms=? WHERE tenant=? AND id=? AND expires_ms>?", params: [until, s.tenant, old.id, until] },
      );
      const settled = await this.settleReminders(s, business, reg, "the token was rotated");
      return {
        controlSteps,
        jobs: expiryJobs(input.installation, issued.tokenId, issued.expiresAt, now),
        changes: [
          ...settled,
          {
            type: "ue-installation-registration",
            id: input.installation,
            expected: reg.revision,
            data: {
              ...reg.data,
              credentialAlerts: [],
              token: { id: issued.tokenId, issuedMs: now, expiresMs: issued.expiresAt },
              previous: overlap ? { id: old.id, expiresMs: Math.min(until, old.expiresMs) } : null,
              rotations: reg.data.rotations + 1,
              rotatedBy: s.actor,
              rotatedMs: now,
            },
          },
          { type: "ue-installation-token", id: issued.tokenId, expected: 0, data: { installationId: input.installation } },
        ],
        events: [{ kind: "installation.credential_rotated", subject: input.installation }],
        result: {
          installation: input.installation,
          tokenId: issued.tokenId,
          expiresMs: issued.expiresAt,
          previousTokenEndsMs: overlap ? Math.min(until, old.expiresMs) : Math.min(now, old.expiresMs),
          setup: this.setup(business, input.installation, issued.token),
        },
      };
    });
  }
  async revoke(token, business, key, input) {
    fields(input, ["installation", "reason"], ["installation", "reason"]);
    id(input.installation, "installation");
    str(input.reason, "reason", 500);
    return this.e.execute(token, "installation.revoke", business, key, input, async (s) => {
      const reg = await this.e.required(s, business, "ue-installation-registration", input.installation);
      if (reg.data.state !== "active") fail("invalid_state", "Already revoked", 409);
      const ids = [reg.data.token.id, ...(reg.data.previous ? [reg.data.previous.id] : [])];
      const settled = await this.settleReminders(s, business, reg, "the installation was revoked");
      return {
        controlSteps: ids.map((x) => revoke(s.tenant, x)),
        changes: [
          ...settled,
          {
            type: "ue-installation-registration",
            id: input.installation,
            expected: reg.revision,
            data: { ...reg.data, credentialAlerts: [], state: "revoked", previous: null, revokedBy: s.actor, revokedMs: this.e.store.now(), revokedReason: input.reason },
          },
        ],
        events: [{ kind: "installation.revoked", subject: input.installation }],
        result: { installation: input.installation, state: "revoked", tokensEnded: ids.length },
      };
    });
  }
  /** Registrations for one business: never a token secret; token IDs are shortened for display. */
  async list(token, business) {
    await this.e.session(token, "data.read", business);
    const now = this.e.store.now(),
      out = [];
    let after;
    do {
      const page = await this.e.list(token, business, "ue-installation-registration", { limit: 200, ...(after ? { after } : {}) });
      for (const r of page.items) out.push(view(r.data, now, r.revision));
      after = page.next;
    } while (after && out.length < 2000);
    return { items: out };
  }
  /** Bridge events: a token registered to one installation cannot speak for another, and a registered installation only
   * accepts its own tokens. Tokens issued before registration existed (auth.issue) still work for unregistered IDs. */
  async check(s, business, installationId) {
    const [reg, tok] = await Promise.all([
      this.e.store.get(s.tenant, business, "ue-installation-registration", installationId),
      this.e.store.get(s.tenant, business, "ue-installation-token", s.tokenId),
    ]);
    if (tok && tok.data.installationId !== installationId)
      fail("forbidden", "This token belongs to another installation", 403);
    if (reg) {
      if (reg.data.state !== "active") fail("forbidden", "This installation has been revoked", 403);
      if (!tok) fail("forbidden", "This installation is registered; use its own token", 403);
    }
    return reg?.data ?? null;
  }
}
const revoke = (tenant, tokenId) => ({ sql: "UPDATE ue_tokens SET revoked=1 WHERE tenant=? AND id=?", params: [tenant, tokenId] });
export function view(d, now, revision) {
  const left = d.token.expiresMs - now;
  return {
    installationId: d.installationId,
    revision,
    label: d.label,
    runtime: d.runtime,
    state: d.state,
    token: { id: d.token.id.slice(0, 8), issuedMs: d.token.issuedMs, expiresMs: d.token.expiresMs },
    credential: d.state !== "active" ? "revoked" : left <= 0 ? "expired" : left < 14 * DAY ? "expires-soon" : "valid",
    ...(d.previous && d.previous.expiresMs > now ? { previousTokenEndsMs: d.previous.expiresMs } : {}),
    registeredBy: d.registeredBy,
    registeredMs: d.registeredMs,
    rotations: d.rotations,
    ...(d.rotatedMs ? { rotatedBy: d.rotatedBy, rotatedMs: d.rotatedMs } : {}),
    ...(d.state === "revoked" ? { revokedBy: d.revokedBy, revokedMs: d.revokedMs, revokedReason: d.revokedReason } : {}),
  };
}
