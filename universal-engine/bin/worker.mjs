import { openRuntime, privateRead } from "../src/runtime.mjs";
import { Worker } from "../src/care.mjs";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { safeError } from "../src/core.mjs";
const directory = process.env.UE_STATE_DIR ?? process.argv[2];
if (!directory) throw Error("Private state directory required");
const r = await openRuntime(directory),
  token = await privateRead(
    process.env.UE_WORKER_TOKEN_FILE ?? join(resolve(directory), "owner.token"),
  );
let stop = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => (stop = true));
const worker = new Worker(r.store, {
  tenant: r.config.tenant,
  id: "recorded-evidence-worker",
  handlers: {
    ...(r.alertEmail
      ? { "alert.email": (job) => r.bridge.sendEmail(job, token, r.alertEmail) }
      : {}),
    ...(Object.keys(r.alertWebhooks.targets).length
      ? { "alert.webhook": (job) => r.bridge.sendWebhook(job, token, r.alertWebhooks) }
      : {}),
    "alert.escalate": (job) => r.bridge.escalate(job, token),
    "health.stale": (job) => r.bridge.staleCheck(job, token),
    "installation.expiry": (job) => r.bridge.credentialCheck(job, token),
    "care.inspect": async (job) => {
      const s = await r.engine.session(token, "care.observe", job.business);
      await r.care.observe(token, job.business, "scheduled-" + job.id, {
        id: "observation-" + job.id,
        check: job.data.check,
      });
      await r.care.schedule(token, job.business, "reschedule-" + job.id, {
        check: job.data.check,
      });
    },
  },
});
// Heartbeat about every 30 seconds so the health view and /health can tell that alerts are being processed. A failed
// heartbeat (for example an expired worker token) is logged, and the next one is tried; job processing continues.
const kinds = [...worker.handlers.keys()];
let lastBeat = 0;
const beat = async () => {
  if (Date.now() - lastBeat < 30000) return;
  lastBeat = Date.now();
  try {
    const b = await r.bridge.heartbeats.beat(token, { worker: process.env.UE_WORKER_ID ?? "worker-1", kinds });
    if (b.tokenExpiresMs - Date.now() < 14 * 86400000)
      console.warn(JSON.stringify({ warning: "worker token expires soon", expiresAt: new Date(b.tokenExpiresMs).toISOString() }));
  } catch (e) {
    console.error(JSON.stringify({ heartbeat: "failed", ...safeError(e) }));
  }
};
try {
  while (!stop) {
    await beat();
    await worker.once();
    await setTimeout(1000);
  }
} catch (e) {
  console.error(JSON.stringify(safeError(e)));
  process.exitCode = 1;
} finally {
  await r.close();
}
