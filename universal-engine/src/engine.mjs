import { Store } from "./store.mjs";
import { Security, SecretVault } from "./security.mjs";
import { businessSchemas, queryRows } from "./data.mjs";
import { fail, id, str, int, fields, digest, uid, canonical } from "./core.mjs";

export class Engine {
  constructor(store, { schemas = businessSchemas() } = {}) {
    this.store = store;
    this.schemas = schemas;
    this.security = new Security(store);
    this.vault = new SecretVault(store);
  }
  async session(token, operation, business) {
    id(business);
    return this.security.authenticate(token, operation, business);
  }
  async execute(token, operation, business, key, input, build) {
    const session = await this.session(token, operation, business),
      fingerprint = this.store.codec.sign({
        actor: session.actor,
        operation,
        input,
        business,
      });
    const replay = async () => {
      const r = await this.store.read(
        session.tenant,
        "SELECT * FROM ue_commands WHERE tenant=? AND id=?",
        [session.tenant, id(key)],
      );
      if (!r) return null;
      await this.store.driver.batch(
        session.tenant,
        this.store.guard(session.tenant, session, false),
      );
      if (r.fingerprint !== fingerprint)
        fail(
          "idempotency_conflict",
          "Command key already used for a different request",
          409,
        );
      return {
        result: this.store.codec.open(
          `command:${session.tenant}:${key}`,
          r.result,
        ),
      };
    };
    const prior = await replay();
    if (prior) return prior.result;
    try {
      return await this.store.commit({
        session,
        key,
        operation,
        input,
        business,
        ...(await build(session)),
      });
    } catch (e) {
      const retry = await replay();
      if (retry) return retry.result;
      throw e;
    }
  }
  async required(session, business, type, recordId) {
    const row = await this.store.get(session.tenant, business, type, recordId);
    if (!row) fail("not_found", "Scoped record unavailable", 404);
    return row;
  }
  async create(token, business, key, { type, id: recordId, data }) {
    id(type);
    id(recordId);
    const value = this.schemas.validate(type, data, { publicWrite: true });
    return this.execute(
      token,
      "data.create",
      business,
      key,
      { type, id: recordId, data: value },
      async (s) => {
        if (type !== "business") {
          const b = await this.required(s, business, "business", business);
          if (!b.data.identityConfirmed)
            fail(
              "identity_unconfirmed",
              "Confirm business identity first",
              409,
            );
        }
        if (type === "business" && recordId !== business)
          fail("invalid_input", "Business identity must match its scope");
        for (const k of ["contact", "owner", "subject"])
          if (value[k])
            await this.required(s, business, value[k].type, value[k].id);
        if (
          type === "evidence" &&
          (value.observedAt > this.store.now() + 60000 ||
            value.validUntil <= value.observedAt)
        )
          fail("invalid_input", "Invalid evidence time window");
        if (type === "proposal") {
          for (const e of value.evidence) {
            const row = await this.required(s, business, e.type, e.id);
            if (
              e.type !== "evidence" ||
              row.data.validUntil <= this.store.now()
            )
              fail("stale_evidence", "Fresh evidence required", 409);
          }
        }
        const refs = ["contact", "owner", "subject"]
          .filter((k) => value[k])
          .map((k) => value[k]);
        return {
          controlSteps: refs.map((r) => ({
            kind: "get",
            sql: "SELECT id FROM ue_entities WHERE tenant=? AND business=? AND type=? AND id=? AND deleted=0",
            params: [s.tenant, business, r.type, r.id],
            expect: 1,
          })),
          changes: [
            {
              type,
              id: recordId,
              expected: 0,
              data: { ...value, _meta: { createdBy: s.actor } },
            },
          ],
          events: [
            { kind: "record.created", subject: recordId, data: { type } },
          ],
          result: { type, id: recordId, revision: 1 },
        };
      },
    );
  }
  async update(token, business, key, { type, id: recordId, expected, data }) {
    const value = this.schemas.validate(type, data, { publicWrite: true });
    int(expected, "expected revision", 1);
    return this.execute(
      token,
      "data.update",
      business,
      key,
      { type, id: recordId, expected, data: value },
      async (s) => {
        const old = await this.required(s, business, type, recordId);
        if (type === "evidence")
          fail(
            "immutable",
            "Evidence is immutable; create a new observation",
            409,
          );
        if (type === "business" && recordId !== business) fail("invalid_input");
        for (const k of ["contact", "owner", "subject"])
          if (value[k])
            await this.required(s, business, value[k].type, value[k].id);
        return {
          changes: [
            {
              type,
              id: recordId,
              expected,
              data: { ...value, _meta: old.data._meta },
            },
          ],
          events: [
            {
              kind: "record.updated",
              subject: recordId,
              data: { type, previousRevision: expected },
            },
          ],
          result: { id: recordId, type, revision: expected + 1 },
        };
      },
    );
  }
  async get(token, business, type, recordId) {
    const s = await this.session(token, "data.read", business);
    if (type === "secret") fail("forbidden", "Secrets are server-only", 403);
    return this.required(s, business, type, recordId);
  }
  async list(token, business, type, options = {}) {
    const s = await this.session(token, "data.read", business);
    if (type === "secret") fail("forbidden", "Secrets are server-only", 403);
    return this.store.list(s.tenant, business, type, options);
  }
  async query(
    token,
    business,
    type,
    { filters = [], limit = 50, after = "" } = {},
  ) {
    const rows = await this.list(token, business, type, { limit, after });
    return {
      ...rows,
      items: queryRows(rows.items, { filters }),
      filterAppliedToPage: true,
    };
  }
  async relate(
    token,
    business,
    key,
    { id: recordId, source, target, relation },
  ) {
    return this.execute(
      token,
      "relation.create",
      business,
      key,
      { id: recordId, source, target, relation },
      async (s) => {
        this.schemas.validate("relationship", { source, target, relation });
        await this.required(s, business, source.type, source.id);
        await this.required(s, business, target.type, target.id);
        return {
          changes: [
            {
              type: "relationship",
              id: recordId,
              expected: 0,
              data: { source, target, relation },
            },
          ],
          events: [{ kind: "relationship.created", subject: recordId }],
          result: { id: recordId, revision: 1 },
        };
      },
    );
  }
  async audit(token, business, options) {
    const s = await this.session(token, "audit.read", business);
    return this.store.audit(s.tenant, business, options);
  }
  async exportBusiness(token, business) {
    const s = await this.session(token, "privacy.export", business),
      out = { business, entities: {}, truncated: false };
    for (const type of this.schemas.definitions.keys()) {
      if (type === "secret") continue;
      let after = "";
      const items = [];
      do {
        const page = await this.store.list(s.tenant, business, type, {
          limit: 200,
          after,
        });
        items.push(...page.items);
        after = page.next;
        if (items.length >= 10000 && after) {
          out.truncated = true;
          break;
        }
      } while (after);
      out.entities[type] = items;
    }
    return out;
  }
}

export class Workflows {
  constructor(engine) {
    this.e = engine;
  }
  async define(
    token,
    business,
    key,
    { id: definitionId, states, initial, transitions },
  ) {
    id(definitionId);
    if (
      !Array.isArray(states) ||
      states.length < 2 ||
      states.length > 50 ||
      new Set(states).size !== states.length
    )
      fail("invalid_input", "Invalid states");
    states.forEach((x) => id(x));
    if (
      !states.includes(initial) ||
      !Array.isArray(transitions) ||
      !transitions.length ||
      transitions.length > 100
    )
      fail("invalid_input", "Invalid workflow");
    for (const t of transitions) {
      fields(
        t,
        ["name", "from", "to", "requireEvidence"],
        ["name", "from", "to", "requireEvidence"],
      );
      id(t.name);
      if (
        !states.includes(t.from) ||
        !states.includes(t.to) ||
        typeof t.requireEvidence !== "boolean"
      )
        fail("invalid_input", "Invalid transition");
    }
    if (
      new Set(transitions.map((t) => t.name + ":" + t.from)).size !==
      transitions.length
    )
      fail("invalid_input", "Ambiguous transition");
    return this.e.execute(
      token,
      "workflow.define",
      business,
      key,
      { id: definitionId, states, initial, transitions },
      async () => ({
        changes: [
          {
            type: "workflow-definition",
            id: definitionId,
            expected: 0,
            data: { states, initial, transitions },
          },
        ],
        events: [{ kind: "workflow.defined", subject: definitionId }],
        result: { id: definitionId, revision: 1 },
      }),
    );
  }
  async start(token, business, key, { id: runId, definition, subject }) {
    id(runId);
    return this.e.execute(
      token,
      "workflow.start",
      business,
      key,
      { id: runId, definition, subject },
      async (s) => {
        const d = await this.e.required(
          s,
          business,
          "workflow-definition",
          definition,
        );
        await this.e.required(s, business, subject.type, subject.id);
        return {
          changes: [
            {
              type: "workflow-run",
              id: runId,
              expected: 0,
              data: {
                definition,
                definitionVersion: d.revision,
                subject,
                state: d.data.initial,
                history: [],
              },
            },
          ],
          events: [{ kind: "workflow.started", subject: runId }],
          result: { id: runId, state: d.data.initial, revision: 1 },
        };
      },
    );
  }
  async propose(
    token,
    business,
    key,
    { id: changeId, run, expected, action, evidence = [] },
  ) {
    id(changeId);
    int(expected, "revision", 1);
    return this.e.execute(
      token,
      "workflow.propose",
      business,
      key,
      { id: changeId, run, expected, action, evidence },
      async (s) => {
        const r = await this.e.required(s, business, "workflow-run", run),
          d = await this.e.required(
            s,
            business,
            "workflow-definition",
            r.data.definition,
          ),
          t = d.data.transitions.find(
            (t) => t.from === r.data.state && t.name === action,
          );
        if (r.revision !== expected || !t)
          fail("conflict", "Transition no longer available", 409);
        if (t.requireEvidence && !evidence.length)
          fail("evidence_required", "Evidence required", 409);
        for (const x of evidence) {
          if (x.type !== "evidence") fail("invalid_input");
          const ev = await this.e.required(s, business, x.type, x.id);
          if (
            ev.data.validUntil <= this.e.store.now() ||
            ["estimated", "generated"].includes(ev.data.classification)
          )
            fail(
              "stale_evidence",
              "Fresh non-generated evidence required",
              409,
            );
        }
        return {
          changes: [
            {
              type: "change",
              id: changeId,
              expected: 0,
              data: {
                run,
                expected,
                action,
                from: r.data.state,
                to: t.to,
                evidence,
                proposer: s.actor,
                status: "proposed",
                proposedAt: this.e.store.now(),
              },
            },
          ],
          events: [{ kind: "change.proposed", subject: changeId }],
          result: { id: changeId, status: "proposed", revision: 1 },
        };
      },
    );
  }
  async approve(token, business, key, { id: changeId, expected }) {
    return this.e.execute(
      token,
      "workflow.approve",
      business,
      key,
      { id: changeId, expected },
      async (s) => {
        const c = await this.e.required(s, business, "change", changeId);
        if (c.data.status !== "proposed" || c.data.proposer === s.actor)
          fail(
            "approval_required",
            "A different actor must approve a proposed change",
            409,
          );
        return {
          changes: [
            {
              type: "change",
              id: changeId,
              expected,
              data: {
                ...c.data,
                status: "approved",
                approvedBy: s.actor,
                approvedAt: this.e.store.now(),
              },
            },
          ],
          events: [{ kind: "change.approved", subject: changeId }],
          result: { id: changeId, status: "approved", revision: expected + 1 },
        };
      },
    );
  }
  async execute(token, business, key, { id: changeId, expected }) {
    return this.e.execute(
      token,
      "workflow.execute",
      business,
      key,
      { id: changeId, expected },
      async (s) => {
        const c = await this.e.required(s, business, "change", changeId);
        if (c.data.status !== "approved")
          fail("approval_required", "Approved change required", 409);
        const r = await this.e.required(
          s,
          business,
          "workflow-run",
          c.data.run,
        );
        if (r.revision !== c.data.expected || r.data.state !== c.data.from)
          fail("conflict", "Workflow changed after proposal", 409);
        for (const x of c.data.evidence) {
          const ev = await this.e.required(s, business, x.type, x.id);
          if (ev.data.validUntil <= this.e.store.now())
            fail("stale_evidence", "Evidence expired since approval", 409);
        }
        const now = this.e.store.now();
        return {
          changes: [
            {
              type: "workflow-run",
              id: r.id,
              expected: r.revision,
              data: {
                ...r.data,
                state: c.data.to,
                history: [
                  ...r.data.history,
                  { changeId, action: c.data.action, by: s.actor, at: now },
                ],
              },
            },
            {
              type: "change",
              id: changeId,
              expected,
              data: {
                ...c.data,
                status: "executed",
                executedBy: s.actor,
                executedAt: now,
              },
            },
          ],
          events: [
            {
              kind: "workflow.transitioned",
              subject: r.id,
              data: { changeId, from: c.data.from, to: c.data.to },
            },
          ],
          result: {
            id: r.id,
            state: c.data.to,
            revision: r.revision + 1,
            change: changeId,
          },
        };
      },
    );
  }
}
