import {
  openSync,
  readFileSync,
  writeSync,
  fsyncSync,
  closeSync,
  unlinkSync,
  existsSync,
  chmodSync,
} from "node:fs";
import { TABLES } from "./store.mjs";
import { fail, id, int, digest, json, canonical } from "./core.mjs";

export class ErasureJournal {
  constructor(path, codec) {
    this.path = path;
    this.codec = codec;
    if (!existsSync(path)) {
      const fd = openSync(path, "wx", 0o600);
      closeSync(fd);
    }
    chmodSync(path, 0o600);
  }
  entries() {
    const raw = readFileSync(this.path, "utf8");
    if (raw && !raw.endsWith("\n"))
      fail(
        "journal_corrupt",
        "Incomplete erasure journal requires operator recovery",
        500,
      );
    const out = [];
    let previous = "genesis";
    for (const line of raw.split("\n").filter(Boolean)) {
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        fail("journal_corrupt", "Invalid journal JSON", 500);
      }
      if (
        row.sequence !== out.length + 1 ||
        row.previous !== previous ||
        !this.codec.verify(
          { sequence: row.sequence, previous: row.previous, body: row.body },
          row.signature,
        )
      )
        fail("journal_corrupt", "Journal chain failed verification", 500);
      out.push(this.codec.open(`erasure:${row.sequence}`, row.body));
      previous = digest(line);
    }
    return out;
  }
  append(intent) {
    const lock = this.path + ".lock";
    let fd;
    try {
      fd = openSync(lock, "wx", 0o600);
    } catch {
      fail(
        "journal_locked",
        "Erasure writer lock exists; inspect before recovery",
        409,
      );
    }
    try {
      const entries = this.entries(),
        raw = readFileSync(this.path, "utf8"),
        last = raw.trim().split("\n").at(-1),
        sequence = entries.length + 1,
        record = {
          sequence,
          previous: raw ? digest(last) : "genesis",
          body: this.codec.seal(`erasure:${sequence}`, intent),
        };
      const line =
          JSON.stringify({ ...record, signature: this.codec.sign(record) }) +
          "\n",
        f = openSync(this.path, "a", 0o600);
      try {
        const buffer = Buffer.from(line);
        let offset = 0;
        while (offset < buffer.length) {
          const written = writeSync(f, buffer, offset, buffer.length - offset);
          if (written <= 0)
            throw Error("Erasure journal write did not progress");
          offset += written;
        }
        fsyncSync(f);
      } finally {
        closeSync(f);
      }
      return sequence;
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }
  export() {
    const entries = this.entries(),
      body = { version: 1, sequence: entries.length, entries };
    return { ...body, signature: this.codec.sign(body) };
  }
  verify(journal, minimum = 0) {
    if (
      !journal ||
      !Array.isArray(journal.entries) ||
      journal.sequence !== journal.entries.length ||
      journal.sequence < minimum
    )
      fail(
        "journal_stale",
        "Current complete erasure history is required",
        409,
      );
    const { signature, ...body } = journal;
    if (body.version !== 1 || !this.codec.verify(body, signature))
      fail("journal_corrupt", "Journal signature invalid", 500);
    return body;
  }
}
export class Maintenance {
  constructor(engine, { journal, objects = null } = {}) {
    this.e = engine;
    this.journal = journal;
    this.objects = objects;
  }
  async requestErasure(
    token,
    business,
    key,
    { id: requestId, records, reason },
  ) {
    id(requestId);
    if (
      !Array.isArray(records) ||
      !records.length ||
      records.length > 200 ||
      typeof reason !== "string" ||
      reason.length > 2000
    )
      fail("invalid_input");
    for (const r of records) {
      id(r.id);
      if (
        ![
          "contact",
          "intake",
          "document",
          "evidence",
          "proposal",
          "relationship",
        ].includes(r.type)
      )
        fail(
          "unsupported",
          "This entity type needs specialist retention handling",
        );
    }
    return this.e.execute(
      token,
      "privacy.request",
      business,
      key,
      { id: requestId, records, reason },
      async (s) => {
        for (const r of records)
          await this.e.required(s, business, r.type, r.id);
        return {
          changes: [
            {
              type: "erasure",
              id: requestId,
              expected: 0,
              data: {
                records,
                reason,
                status: "requested",
                requestedBy: s.actor,
              },
            },
          ],
          events: [{ kind: "privacy.requested", subject: requestId }],
          result: { id: requestId, status: "requested" },
        };
      },
    );
  }
  async approveErasure(token, business, key, { id: requestId, expected }) {
    return this.e.execute(
      token,
      "privacy.approve",
      business,
      key,
      { id: requestId, expected },
      async (s) => {
        const r = await this.e.required(s, business, "erasure", requestId);
        if (r.data.status !== "requested" || r.data.requestedBy === s.actor)
          fail("approval_required", "Independent review required", 409);
        return {
          changes: [
            {
              type: "erasure",
              id: requestId,
              expected,
              data: { ...r.data, status: "approved", approvedBy: s.actor },
            },
          ],
          events: [{ kind: "privacy.approved", subject: requestId }],
          result: { id: requestId, status: "approved" },
        };
      },
    );
  }
  async executeErasure(token, business, key, { id: requestId }) {
    if (!this.journal)
      fail("journal_required", "Independent erasure journal required", 409);
    const session = await this.e.session(token, "privacy.execute", business),
      request = await this.e.required(session, business, "erasure", requestId);
    if (request.data.status === "executed")
      return { id: requestId, status: "executed" };
    if (request.data.status !== "approved")
      fail("approval_required", "Approved erasure required", 409);
    const selected = new Set(
      request.data.records.map((r) => r.type + ":" + r.id),
    );
    const refers = (x, type, recordId) => {
      if (!x || typeof x !== "object") return false;
      if (x.type === type && x.id === recordId) return true;
      return Object.values(x).some((v) => refers(v, type, recordId));
    };
    // Object deletion is an explicit external operation. A failed or uncertain deletion
    // blocks completion; retries reconcile the same immutable object key.
    for (const r of request.data.records)
      if (r.type === "blob") {
        if (!this.objects) fail("object_store_required");
        const blob = await this.e.required(session, business, "blob", r.id);
        await this.objects.delete(blob.data.objectKey);
      }
    let sequence = 0;
    const steps = [
      ...this.e.store.guard(session.tenant, session),
      {
        kind: "all",
        sql: "SELECT * FROM ue_entities WHERE tenant=? AND business=? AND deleted=0",
        params: [session.tenant, business],
      },
    ];
    steps.push({
      effect: (prior) => {
        const rows = prior.at(-1);
        const freshRequest = rows.find(
          (r) => r.type === "erasure" && r.id === requestId,
        );
        if (!freshRequest || Number(freshRequest.revision) !== request.revision)
          fail("conflict", "Erasure request changed", 409);
        for (const row of rows) {
          if (row.type === "erasure" || selected.has(row.type + ":" + row.id))
            continue;
          const data = this.e.store.codec.open(
            this.e.store._scope(session.tenant, business, row.type, row.id),
            row.body,
          );
          if (request.data.records.some((r) => refers(data, r.type, r.id)))
            fail(
              "dependent_records",
              "Resolve declared dependent records or legal holds first",
              409,
            );
        }
        sequence = this.journal.append({
          tenant: session.tenant,
          business,
          request: requestId,
          records: request.data.records,
          approvedBy: request.data.approvedBy,
          actor: session.actor,
          at: this.e.store.now(),
          key,
        });
        return sequence;
      },
    });
    for (const r of request.data.records)
      steps.push({
        sql: "UPDATE ue_entities SET body=?,deleted=1,revision=revision+1 WHERE tenant=? AND business=? AND type=? AND id=? AND deleted=0",
        params: () => [
          this.e.store.codec.seal(
            this.e.store._scope(session.tenant, business, r.type, r.id),
            { erased: true, journalSequence: sequence },
          ),
          session.tenant,
          business,
          r.type,
          r.id,
        ],
        expect: 1,
      });
    steps.push({
      sql: "UPDATE ue_entities SET body=?,revision=revision+1 WHERE tenant=? AND business=? AND type=? AND id=? AND revision=?",
      params: () => [
        this.e.store.codec.seal(
          this.e.store._scope(session.tenant, business, "erasure", requestId),
          {
            records: request.data.records,
            status: "executed",
            approvedBy: request.data.approvedBy,
            sequence,
          },
        ),
        session.tenant,
        business,
        "erasure",
        requestId,
        request.revision,
      ],
      expect: 1,
    });
    steps.push({
      sql: "INSERT INTO ue_entities VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(tenant,business,type,id) DO UPDATE SET body=excluded.body,revision=ue_entities.revision+1",
      params: () => [
        session.tenant,
        "system",
        "erasure-watermark",
        "current",
        1,
        this.e.store.codec.seal(
          this.e.store._scope(
            session.tenant,
            "system",
            "erasure-watermark",
            "current",
          ),
          { sequence },
        ),
        this.e.store.now(),
      ],
    });
    await this.e.store.driver.batch(session.tenant, steps);
    return { id: requestId, status: "executed" };
  }
  async recover(tenant) {
    if (!this.journal) return { replayed: 0 };
    const entries = this.journal.entries();
    if (tenant) {
      const watermark = await this.e.store.get(
        tenant,
        "system",
        "erasure-watermark",
        "current",
      );
      if (Number(watermark?.data.sequence ?? 0) > entries.length)
        fail("journal_stale", "Erasure history is behind the database", 500);
    }
    let replayed = 0;
    for (let i = 0; i < entries.length; i++) {
      const x = entries[i],
        steps = [];
      if (!(await this.e.store.tenant(x.tenant))) continue;
      const watermark = await this.e.store.get(
        x.tenant,
        "system",
        "erasure-watermark",
        "current",
      );
      if (Number(watermark?.data.sequence ?? 0) > entries.length)
        fail(
          "journal_stale",
          "Local erasure journal is older than database history",
          500,
        );
      for (const r of x.records) {
        const row = await this.e.store.get(x.tenant, x.business, r.type, r.id, {
          includeDeleted: true,
        });
        if (!row || row.deleted) continue;
        if (r.type === "blob") {
          if (!this.objects)
            fail(
              "object_store_required",
              "Object erasure requires original object store",
              409,
            );
          await this.objects.delete(row.data.objectKey);
        }
        steps.push({
          sql: "UPDATE ue_entities SET body=?,deleted=1,revision=revision+1 WHERE tenant=? AND business=? AND type=? AND id=? AND revision=?",
          params: [
            this.e.store.codec.seal(
              this.e.store._scope(x.tenant, x.business, r.type, r.id),
              { erased: true, journalSequence: i + 1 },
            ),
            x.tenant,
            x.business,
            r.type,
            r.id,
            row.revision,
          ],
          expect: 1,
        });
      }
      const request = await this.e.store.get(
        x.tenant,
        x.business,
        "erasure",
        x.request,
      );
      if (request && request.data.status !== "executed")
        steps.push({
          sql: "UPDATE ue_entities SET body=?,revision=revision+1 WHERE tenant=? AND business=? AND type=? AND id=? AND revision=?",
          params: [
            this.e.store.codec.seal(
              this.e.store._scope(x.tenant, x.business, "erasure", x.request),
              {
                records: x.records,
                status: "executed",
                approvedBy: x.approvedBy,
                sequence: i + 1,
              },
            ),
            x.tenant,
            x.business,
            "erasure",
            x.request,
            request.revision,
          ],
          expect: 1,
        });
      const seq = Math.max(Number(watermark?.data.sequence ?? 0), i + 1),
        body = this.e.store.codec.seal(
          this.e.store._scope(
            x.tenant,
            "system",
            "erasure-watermark",
            "current",
          ),
          { sequence: seq },
        );
      if (watermark)
        steps.push({
          sql: "UPDATE ue_entities SET body=?,revision=revision+1 WHERE tenant=? AND business=? AND type=? AND id=?",
          params: [body, x.tenant, "system", "erasure-watermark", "current"],
        });
      else
        steps.push({
          sql: "INSERT INTO ue_entities VALUES(?,?,?,?,?,?,?,0)",
          params: [
            x.tenant,
            "system",
            "erasure-watermark",
            "current",
            1,
            body,
            this.e.store.now(),
          ],
        });
      await this.e.store.driver.batch(x.tenant, steps);
      replayed++;
    }
    return { replayed };
  }
  async backup(token) {
    const s = await this.e.session(token, "recovery.backup", "system");
    if (!this.journal) fail("journal_required");
    await this.recover(s.tenant);
    const snapshot = await this.e.store.snapshot(s.tenant),
      body = {
        version: 1,
        tenant: s.tenant,
        createdAt: this.e.store.now(),
        keyCheck: this.e.store.codec.sign({ purpose: "ue-backup-key-check" }),
        journalSequence: this.journal.entries().length,
        snapshot,
      };
    return {
      tenant: s.tenant,
      format: "ue-encrypted-logical-v1",
      ciphertext: this.e.store.codec.seal(`backup:${s.tenant}`, body),
      scope:
        "engine database only; objects and external services require their own backups",
    };
  }
  async freeze(token, key) {
    const s = await this.e.security.authenticate(token, "migration.manage");
    return this.e.execute(
      token,
      "migration.manage",
      "system",
      key,
      { freeze: true },
      async () => ({
        controlSteps: [
          {
            kind: "get",
            sql: "SELECT id FROM ue_jobs WHERE tenant=? AND state='running' AND lease_until>? LIMIT 1",
            params: [s.tenant, this.e.store.now()],
            expect: 0,
          },
          {
            sql: "UPDATE ue_tenants SET status='frozen',epoch=epoch+1 WHERE id=? AND status='active'",
            params: [s.tenant],
            expect: 1,
          },
        ],
        events: [{ kind: "migration.source-frozen", subject: s.tenant }],
        result: { tenant: s.tenant, status: "frozen" },
      }),
    );
  }
  async restore(
    targetStore,
    archive,
    journal,
    { minimumJournalSequence, stage = true } = {},
  ) {
    if (!this.journal) fail("journal_required");
    int(minimumJournalSequence, "trusted minimum sequence", 0);
    const body = this.e.store.codec.open(
      `backup:${id(archive.tenant)}`,
      archive.ciphertext,
    );
    if (
      body.version !== 1 ||
      body.tenant !== archive.tenant ||
      body.keyCheck !==
        targetStore.codec.sign({ purpose: "ue-backup-key-check" })
    )
      fail("integrity_error", "Backup key or tenant differs", 500);
    this.journal.verify(
      journal,
      Math.max(minimumJournalSequence, body.journalSequence),
    );
    if (journal.sequence < this.journal.entries().length)
      fail("journal_stale", "Supplied journal is older than live journal");
    if (await targetStore.tenant(body.tenant))
      fail("conflict", "Restore destination tenant must be empty", 409);
    const rows = structuredClone(body.snapshot);
    for (const table of Object.keys(TABLES))
      if (!Array.isArray(rows[table]))
        fail("integrity_error", "Missing snapshot table");
    const erased = new Set(
      journal.entries
        .filter((x) => x.tenant === body.tenant)
        .flatMap((x) =>
          x.records.map((r) => JSON.stringify([x.business, r.type, r.id])),
        ),
    );
    rows.ue_tokens = rows.ue_tokens.map((r) => ({ ...r, revoked: 1 }));
    rows.ue_tenants = rows.ue_tenants.map((r) => ({
      ...r,
      status: stage ? "staged" : "active",
      epoch: Number(r.epoch) + 1,
    }));
    rows.ue_jobs = rows.ue_jobs.map((r) => ({
      ...r,
      state: "dead",
      lease_owner: "",
      lease_until: 0,
      error: "restored; explicit reconciliation required",
    }));
    for (const r of rows.ue_entities) {
      const scope = targetStore._scope(r.tenant, r.business, r.type, r.id);
      if (erased.has(JSON.stringify([r.business, r.type, r.id]))) {
        if (r.type === "blob" && !r.deleted) {
          if (!this.objects) fail("object_store_required");
          const original = targetStore.codec.open(scope, r.body);
          await this.objects.delete(original.objectKey);
        }
        r.deleted = 1;
        r.revision = Number(r.revision) + 1;
        r.body = targetStore.codec.seal(scope, {
          erased: true,
          restoredFromJournal: true,
        });
        continue;
      }
      if (r.deleted) continue;
      const v = targetStore.codec.open(scope, r.body);
      if (r.type === "binding")
        r.body = targetStore.codec.seal(scope, { ...v, active: false });
      if (r.type === "connection")
        r.body = targetStore.codec.seal(scope, {
          ...v,
          status: "untested",
          testedAt: null,
        });
      if (r.type === "erasure-watermark")
        r.body = targetStore.codec.seal(scope, { sequence: journal.sequence });
    }
    if (
      !rows.ue_entities.some(
        (r) => r.business === "system" && r.type === "erasure-watermark",
      )
    )
      rows.ue_entities.push({
        tenant: body.tenant,
        business: "system",
        type: "erasure-watermark",
        id: "current",
        revision: 1,
        body: targetStore.codec.seal(
          targetStore._scope(
            body.tenant,
            "system",
            "erasure-watermark",
            "current",
          ),
          { sequence: journal.sequence },
        ),
        updated_ms: this.e.store.now(),
        deleted: 0,
      });
    const steps = [];
    for (const [table, columns] of Object.entries(TABLES))
      for (const row of rows[table]) {
        if ((table === "ue_tenants" ? row.id : row.tenant) !== body.tenant)
          fail("integrity_error", "Cross-tenant backup row");
        steps.push({
          sql: `INSERT INTO ${table}(${columns.join(",")}) VALUES(${columns.map(() => "?").join(",")})`,
          params: columns.map((c) => row[c]),
        });
      }
    await targetStore.driver.batch(body.tenant, steps);
    return {
      tenant: body.tenant,
      status: stage ? "staged" : "active",
      tokensRevoked: true,
      connectionsRequireReverification: true,
      jobReplayDisabled: true,
    };
  }
  async activate(token, key, { reviewer, evidence }) {
    id(reviewer);
    id(evidence);
    const s = await this.e.security.authenticate(token, "migration.manage");
    if (reviewer === s.actor)
      fail("approval_required", "Independent review reference required", 409);
    return this.e.execute(
      token,
      "migration.manage",
      "system",
      key,
      { activate: true, reviewer, evidence },
      async () => ({
        allowFrozen: true,
        controlSteps: [
          {
            sql: "UPDATE ue_tenants SET status='active' WHERE id=? AND status='staged'",
            params: [s.tenant],
            expect: 1,
          },
        ],
        events: [
          {
            kind: "migration.target-activated",
            subject: s.tenant,
            data: { reviewer, evidence },
          },
        ],
        result: {
          tenant: s.tenant,
          status: "active",
          reviewReceipt:
            "operator-supplied; reviewer authenticity must be checked separately",
        },
      }),
    );
  }
}
