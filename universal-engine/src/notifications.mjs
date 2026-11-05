import { createHmac } from "node:crypto";
import { fail, id, digest } from "./core.mjs";
/** Targets and network policy are supplied only by the trusted operator runtime. */
export class Notifications {
  constructor(engine, { targets = {}, network } = {}) {
    this.e = engine;
    this.targets = targets;
    this.network = network;
  }
  async queue(token, business, key, { id: deliveryId, target, finding }) {
    id(deliveryId);
    id(target);
    if (!Object.hasOwn(this.targets, target))
      fail("unsupported", "Notification destination is not enabled");
    return this.e.execute(
      token,
      "notification.queue",
      business,
      key,
      { id: deliveryId, target, finding },
      async (s) => {
        const f = await this.e.required(s, business, "finding", finding);
        return {
          jobs: [
            {
              id: deliveryId,
              kind: "notification.webhook",
              data: { target, finding, state: f.data.state },
            },
          ],
          events: [
            {
              kind: "notification.queued",
              subject: deliveryId,
              data: { finding, target },
            },
          ],
          result: { id: deliveryId, state: "pending" },
        };
      },
    );
  }
  async deliver(job) {
    const target = this.targets[job.data.target];
    if (!target || !this.network)
      fail("destination_denied", "Target is not configured");
    const body = Buffer.from(
        JSON.stringify({
          id: job.id,
          business: job.business,
          finding: job.data.finding,
          state: job.data.state,
          classification: "recorded finding; not a promise of staffed response",
        }),
      ),
      timestamp = String(this.e.store.now()),
      signature = createHmac("sha256", target.signingSecret)
        .update(timestamp + ".")
        .update(body)
        .digest("hex");
    const r = await this.network.send(target.url, {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-ue-delivery-id": job.id,
        "x-ue-timestamp": timestamp,
        "x-ue-signature": signature,
      },
    });
    if (r.status < 200 || r.status >= 300)
      fail("delivery_rejected", "Notification receiver rejected delivery", 502);
    return {
      delivered: true,
      acknowledgment:
        "receiver HTTP response only; human acknowledgment is separate",
    };
  }
  async acknowledge(token, business, key, { id: ackId, delivery }) {
    id(ackId);
    return this.e.execute(
      token,
      "notification.acknowledge",
      business,
      key,
      { id: ackId, delivery },
      async (s) => {
        const job = await this.e.store.read(
          s.tenant,
          "SELECT * FROM ue_jobs WHERE tenant=? AND id=? AND business=?",
          [s.tenant, delivery, business],
        );
        if (!job || job.kind !== "notification.webhook" || job.state !== "done")
          fail(
            "delivery_unconfirmed",
            "Confirmed webhook delivery required",
            409,
          );
        return {
          changes: [
            {
              type: "notification-ack",
              id: ackId,
              expected: 0,
              data: {
                delivery,
                actor: s.actor,
                acknowledgedAt: this.e.store.now(),
              },
            },
          ],
          events: [{ kind: "notification.acknowledged", subject: delivery }],
          result: { id: ackId, acknowledged: true },
        };
      },
    );
  }
}
