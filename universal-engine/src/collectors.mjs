import { fail, id, digest } from "./core.mjs";
export class HTTPChecks {
  constructor(engine, care, network) {
    this.e = engine;
    this.care = care;
    this.network = network;
  }
  async collect(token, business, key, { website, check, validForMs = 60000 }) {
    const s = await this.e.session(token, "care.collect", business),
      w = await this.e.required(s, business, "website", website),
      c = await this.e.required(s, business, "check", check);
    if (c.data.subject.type !== "website" || c.data.subject.id !== website)
      fail("invalid_input", "Check must target this website");
    if (
      !Number.isSafeInteger(validForMs) ||
      validForMs < 1000 ||
      validForMs > 3600000
    )
      fail("invalid_input");
    let value,
      classification = "measured";
    try {
      const response = await this.network.send(w.data.url);
      value = response.status;
    } catch (e) {
      if (e.code === "destination_denied") throw e;
      return this.care.observe(token, business, key, {
        id: "http-unknown-" + digest(key).slice(0, 24),
        check,
      });
    }
    const observedAt = this.e.store.now(),
      evidence = "http-" + digest([business, website, key]).slice(0, 32);
    await this.e.create(token, business, "evidence-" + key, {
      type: "evidence",
      id: evidence,
      data: {
        subject: { type: "website", id: website },
        source: "HTTP collector",
        sourceUrl: w.data.url,
        observedAt,
        validUntil: observedAt + validForMs,
        classification,
        value,
        unit: "http-status",
        method:
          "single approved HTTP request; does not test the full booking or checkout journey",
      },
    });
    return this.care.observe(token, business, key, {
      id: "observation-" + digest(key).slice(0, 24),
      check,
      evidence,
    });
  }
}
