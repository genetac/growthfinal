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
try {
  while (!stop) {
    await worker.once();
    await setTimeout(1000);
  }
} catch (e) {
  console.error(JSON.stringify(safeError(e)));
  process.exitCode = 1;
} finally {
  await r.close();
}
