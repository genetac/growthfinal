import { fail, id, int, str, fields, digest } from "./core.mjs";
import { conditions } from "./data.mjs";
export class Care {
  constructor(engine) {
    this.e = engine;
  }
  async define(
    token,
    business,
    key,
    {
      id: checkId,
      subject,
      operator,
      expected,
      unit,
      intervalMs,
      maxAgeMs,
      owner,
    },
  ) {
    id(checkId);
    id(owner);
    str(unit, "unit", 100);
    if (!["number", "string", "boolean"].includes(typeof expected))
      fail("invalid_input", "Scalar expectation required");
    if (!Object.hasOwn(conditions, operator))
      fail("invalid_input", "Unsupported operator");
    int(intervalMs, "interval", 1000, 365 * 86400000);
    int(maxAgeMs, "freshness", 1000, 365 * 86400000);
    return this.e.execute(
      token,
      "care.define",
      business,
      key,
      {
        id: checkId,
        subject,
        operator,
        expected,
        unit,
        intervalMs,
        maxAgeMs,
        owner,
      },
      async (s) => {
        await this.e.required(s, business, subject.type, subject.id);
        return {
          changes: [
            {
              type: "check",
              id: checkId,
              expected: 0,
              data: {
                subject,
                operator,
                expected,
                unit,
                intervalMs,
                maxAgeMs,
                owner,
                nextDue: this.e.store.now() + intervalMs,
              },
            },
          ],
          events: [{ kind: "care.defined", subject: checkId }],
          result: { id: checkId, revision: 1 },
        };
      },
    );
  }
  async observe(token, business, key, { id: observationId, check, evidence }) {
    id(observationId);
    return this.e.execute(
      token,
      "care.observe",
      business,
      key,
      { id: observationId, check, evidence },
      async (s) => {
        const c = await this.e.required(s, business, "check", check),
          now = this.e.store.now();
        let result = "unknown",
          evidenceAt = null;
        if (evidence) {
          const ev = await this.e.required(s, business, "evidence", evidence);
          if (
            ev.data.subject.type !== c.data.subject.type ||
            ev.data.subject.id !== c.data.subject.id
          )
            fail("invalid_input", "Evidence subject differs from check");
          if (ev.data.unit !== c.data.unit)
            fail("invalid_input", "Evidence unit differs from check");
          const previous = c.data.lastObservation
            ? await this.e.store.get(
                s.tenant,
                business,
                "check-result",
                c.data.lastObservation,
              )
            : null;
          if (
            previous?.data.evidenceAt !== null &&
            previous?.data.evidenceAt > ev.data.observedAt
          )
            fail(
              "out_of_order_evidence",
              "Observation predates the previous evidence",
            );
          evidenceAt = ev.data.observedAt;
          if (
            ev.data.value !== null &&
            ev.data.observedAt <= now &&
            now - ev.data.observedAt <= c.data.maxAgeMs &&
            ev.data.validUntil > now &&
            !["generated", "estimated"].includes(ev.data.classification)
          )
            result = conditions[c.data.operator](ev.data.value, c.data.expected)
              ? "passed"
              : "failed";
        }
        const findingId = "finding-" + digest(check).slice(0, 24),
          prior = await this.e.store.get(
            s.tenant,
            business,
            "finding",
            findingId,
          );
        const changes = [
          {
            type: "check-result",
            id: observationId,
            expected: 0,
            data: {
              check,
              checkVersion: c.revision,
              evidence: evidence ?? null,
              evidenceAt,
              result,
              observedAt: now,
              recordedBy: s.actor,
            },
          },
          {
            type: "check",
            id: check,
            expected: c.revision,
            data: {
              ...c.data,
              nextDue: now + c.data.intervalMs,
              lastObservation: observationId,
              lastResult: result,
            },
          },
        ];
        if (result === "failed")
          changes.push({
            type: "finding",
            id: findingId,
            expected: prior?.revision ?? 0,
            data: {
              check,
              state: prior?.data.state === "closed" ? "reopened" : "open",
              owner: c.data.owner,
              firstObserved: prior?.data.firstObserved ?? now,
              lastObserved: now,
              lastFailure: observationId,
              history: [
                ...(prior?.data.history ?? []),
                { result, observation: observationId, at: now },
              ],
            },
          });
        return {
          changes,
          events: [
            {
              kind: "care.observed",
              subject: check,
              data: { result, observationId },
            },
          ],
          result: {
            id: observationId,
            result,
            finding: result === "failed" ? findingId : (prior?.id ?? null),
          },
        };
      },
    );
  }
  async status(token, business, checkId) {
    const s = await this.e.session(token, "care.read", business),
      c = await this.e.required(s, business, "check", checkId),
      now = this.e.store.now();
    const observation = c.data.lastObservation
      ? await this.e.store.get(
          s.tenant,
          business,
          "check-result",
          c.data.lastObservation,
        )
      : null;
    const ev = observation?.data.evidence
      ? await this.e.store.get(
          s.tenant,
          business,
          "evidence",
          observation.data.evidence,
        )
      : null;
    const stale =
      !observation ||
      !ev ||
      ev.data.validUntil <= now ||
      c.data.nextDue <= now ||
      observation.data.evidenceAt === null ||
      now - observation.data.evidenceAt > c.data.maxAgeMs;
    return {
      check: checkId,
      owner: c.data.owner,
      status: stale ? "unknown" : observation.data.result,
      reason: stale ? "missing or stale observation" : null,
      lastObservation: observation?.id ?? null,
      nextDue: c.data.nextDue,
      scope: "recorded evidence only; no implied live collection",
    };
  }
  async close(
    token,
    business,
    key,
    { finding, expected, change, observation },
  ) {
    return this.e.execute(
      token,
      "care.close",
      business,
      key,
      { finding, expected, change, observation },
      async (s) => {
        const f = await this.e.required(s, business, "finding", finding),
          c = await this.e.required(s, business, "change", change),
          o = await this.e.required(s, business, "check-result", observation),
          check = await this.e.required(s, business, "check", f.data.check);
        if (
          !["open", "reopened"].includes(f.data.state) ||
          c.data.status !== "executed" ||
          o.data.result !== "passed" ||
          o.data.check !== f.data.check ||
          check.data.lastObservation !== observation ||
          o.data.observedAt <= c.data.executedAt ||
          o.data.evidenceAt <= c.data.executedAt ||
          c.data.executedAt < f.data.lastObserved ||
          o.data.recordedBy === c.data.executedBy ||
          s.actor === c.data.executedBy ||
          check.data.nextDue <= this.e.store.now()
        )
          fail(
            "verification_required",
            "Fresh independent post-change verification required",
            409,
          );
        const ev = await this.e.required(
          s,
          business,
          "evidence",
          o.data.evidence,
        );
        if (
          ev.data.validUntil <= this.e.store.now() ||
          ev.data._meta?.createdBy === c.data.executedBy
        )
          fail(
            "verification_required",
            "Independent fresh evidence required",
            409,
          );
        const run = await this.e.required(
          s,
          business,
          "workflow-run",
          c.data.run,
        );
        if (
          run.data.subject.type !== check.data.subject.type ||
          run.data.subject.id !== check.data.subject.id
        )
          fail("invalid_input", "Change affected a different subject");
        return {
          changes: [
            {
              type: "finding",
              id: finding,
              expected,
              data: {
                ...f.data,
                state: "closed",
                verifiedBy: s.actor,
                verification: observation,
                change,
                closedAt: this.e.store.now(),
              },
            },
          ],
          events: [{ kind: "finding.verified-closed", subject: finding }],
          result: { id: finding, state: "closed", revision: expected + 1 },
        };
      },
    );
  }
  async schedule(token, business, key, { check }) {
    return this.e.execute(
      token,
      "care.schedule",
      business,
      key,
      { check },
      async (s) => {
        const c = await this.e.required(s, business, "check", check);
        return {
          jobs: [
            {
              id: "care-" + digest([check, c.data.nextDue]).slice(0, 32),
              kind: "care.inspect",
              availableAt: c.data.nextDue,
              data: { check },
            },
          ],
          events: [{ kind: "care.scheduled", subject: check }],
          result: { scheduledAt: c.data.nextDue },
        };
      },
    );
  }
}

export class Worker {
  constructor(
    store,
    { tenant, id: workerId, handlers, maxAttempts = 5, leaseMs = 30000 },
  ) {
    this.store = store;
    this.tenant = id(tenant);
    this.id = id(workerId);
    this.handlers = new Map(Object.entries(handlers));
    this.maxAttempts = maxAttempts;
    this.leaseMs = leaseMs;
  }
  async once() {
    const job = await this.store.claim(this.tenant, this.id, {
      leaseMs: this.leaseMs,
      kinds: [...this.handlers.keys()],
    });
    if (!job) return null;
    if (job.attempt > this.maxAttempts) {
      await this.store.finish(job, {
        state: "dead",
        error: "attempt_limit_after_expired_lease",
      });
      return { id: job.id, state: "dead" };
    }
    try {
      await this.handlers.get(job.kind)(job);
      await this.store.finish(job);
      return { id: job.id, state: "done" };
    } catch (e) {
      const uncertain = e.code === "uncertain_external_effect";
      const state = uncertain
        ? "uncertain"
        : job.attempt >= this.maxAttempts
          ? "dead"
          : "pending";
      await this.store.finish(job, {
        state,
        retryAt: this.store.now() + Math.min(3600000, 1000 * 2 ** job.attempt),
        error: e.code ?? "handler_error",
      });
      return { id: job.id, state };
    }
  }
}
