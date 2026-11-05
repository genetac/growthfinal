import { performance } from "node:perf_hooks";
import { uid, id, int, fail } from "./core.mjs";
export class Telemetry {
  constructor({ maxEvents = 2000, clock = Date.now, sink = null } = {}) {
    int(maxEvents, "events", 1, 100000);
    this.max = maxEvents;
    this.clock = clock;
    this.sink = sink;
    this.events = [];
    this.counters = new Map();
  }
  emit({ trace = uid(), component, event, outcome, durationMs }) {
    id(component);
    id(event);
    if (!["ok", "failed", "unknown"].includes(outcome)) fail("invalid_input");
    const row = {
      trace,
      component,
      event,
      outcome,
      at: this.clock(),
      ...(durationMs !== undefined
        ? { durationMs: Math.max(0, Math.round(durationMs)) }
        : {}),
    };
    this.events.push(row);
    if (this.events.length > this.max) this.events.shift();
    const k = component + ":" + event + ":" + outcome;
    this.counters.set(k, (this.counters.get(k) ?? 0) + 1);
    if (this.sink) {
      try {
        this.sink(row);
      } catch {
        /* telemetry must not change the business commit result */
      }
    }
    return row;
  }
  async run(component, event, fn) {
    const start = performance.now();
    try {
      const result = await fn();
      this.emit({
        component,
        event,
        outcome: "ok",
        durationMs: performance.now() - start,
      });
      return result;
    } catch (e) {
      this.emit({
        component,
        event,
        outcome: "failed",
        durationMs: performance.now() - start,
      });
      throw e;
    }
  }
  snapshot() {
    return {
      counters: Object.fromEntries(this.counters),
      events: structuredClone(this.events),
      retention:
        "bounded in-process operational telemetry; durable business audit is in the store",
    };
  }
}
