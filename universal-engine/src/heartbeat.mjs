import { fail, id } from "./core.mjs";
/** Worker heartbeats. Each worker process records that it is alive (worker.heartbeat on the "system" business) about every
 * 30 seconds, together with the expiry of its own token. One record per worker is overwritten in place, so heartbeats do not
 * grow the command or event history. The health view and the public /health endpoint read them; nothing here can raise an
 * alert when the worker is down, because the worker is what sends alerts: external uptime monitoring must watch /health. */
const DAY = 86400000;
export class Heartbeats {
  constructor(engine, thresholds) {
    this.e = engine;
    this.t = thresholds; // { workerStaleMinutes }
  }
  async beat(token, { worker, kinds }) {
    const s = await this.e.session(token, "worker.heartbeat", "system");
    id(worker, "worker");
    if (!Array.isArray(kinds) || kinds.length > 100) fail("invalid_input", "Invalid job kinds");
    kinds.forEach((k) => id(k, "job kind"));
    const beatMs = this.e.store.now();
    await this.e.store.touch(s.tenant, s, "system", "ue-worker", worker, {
      worker,
      kinds: [...new Set(kinds)].sort(),
      beatMs,
      tokenExpiresMs: s.expiresAt,
      actor: s.actor,
    });
    return { beatMs, tokenExpiresMs: s.expiresAt };
  }
  async workers(tenant) {
    const page = await this.e.store.list(tenant, "system", "ue-worker", { limit: 200 });
    return page.items.map((x) => x.data);
  }
  /** Components for the UE service dimension; empty when no worker has ever reported. */
  async components(tenant, now) {
    const all = await this.workers(tenant);
    if (!all.length) return [];
    const staleMs = this.t.workerStaleMinutes * 60000,
      fresh = all.filter((w) => now - w.beatMs <= staleMs),
      last = Math.max(...all.map((w) => w.beatMs)),
      at = (ms) => new Date(ms).toISOString();
    const live = fresh.length
      ? { name: "worker", state: "HEALTHY", detail: `${fresh.length} worker(s) reported in the last ${this.t.workerStaleMinutes} minutes; handles ${[...new Set(fresh.flatMap((w) => w.kinds))].length} job kind(s).` }
      : { name: "worker", state: "UNAVAILABLE", detail: `Last worker heartbeat at ${at(last)}; the worker appears stopped, so no alert, email or escalation is being sent.` };
    const watched = fresh.length ? fresh : all,
      expires = Math.min(...watched.map((w) => w.tokenExpiresMs));
    const credential =
      expires <= now
        ? { name: "worker credential", state: "UNAVAILABLE", detail: `The worker token expired at ${at(expires)}; issue a new one and restart the worker.` }
        : expires - now < 14 * DAY
          ? { name: "worker credential", state: "DEGRADED", detail: `The worker token expires at ${at(expires)}; renew it before then.` }
          : { name: "worker credential", state: "HEALTHY", detail: `The worker token is valid until ${at(expires)}.` };
    return [live, credential];
  }
  /** For the public /health endpoint: no names, kinds or times beyond what an uptime monitor needs. */
  async status(tenant, now = this.e.store.now()) {
    const c = await this.components(tenant, now);
    if (!c.length) return { worker: "unknown" };
    return { worker: c[0].state === "HEALTHY" ? "alive" : "stopped", workerCredential: c[1].state === "HEALTHY" ? "valid" : c[1].state === "DEGRADED" ? "expires-soon" : "expired" };
  }
}
