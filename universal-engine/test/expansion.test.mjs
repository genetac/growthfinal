import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./helpers.mjs";
import { harness } from "../expansion-reference/fixtures/workflow-harness.mjs";
import { stories } from "../expansion-reference/fixtures/workflow-stories.mjs";
import {
  SecureRuntime,
  allOperatorGrants,
} from "../expansion-reference/src/secure-runtime.mjs";
import { createEncryptedCodec } from "../expansion-reference/src/storage-codec.mjs";
import { ExpansionBridge } from "../integration/expansion-bridge.mjs";
for (const moduleId of Object.keys(stories))
  test(`separate expansion bridge: ${moduleId} retains tenant, actor and workflow receipts`, async (t) => {
    const f = await fixture();
    t.after(() => f.close());
    await f.store.bootstrap("tenant", "Kit tenant");
    const root = await f.e.security.issue({
      tenant: "tenant",
      actor: "owner",
      grant: { actions: ["*"], businesses: "all" },
      expiresAt: f.clock.now + 60000,
    });
    await f.e.create(root.token, "biz", "business", {
      type: "business",
      id: "biz",
      data: {
        name: "Kit fixture",
        location: "Synthetic",
        identityConfirmed: true,
        identitySource: "test",
      },
    });
    const h = harness(moduleId, {
      codec: createEncryptedCodec({
        keyId: "synthetic",
        keys: { synthetic: Buffer.alloc(32, 1) },
        fingerprintKey: Buffer.alloc(32, 2),
      }),
    });
    t.after(() => h.w.close());
    const runtime = new SecureRuntime({ workspace: h.w }),
      grant = allOperatorGrants(),
      kit = runtime.access.issueToken({
        ...h.scope,
        actor: "owner",
        grants: grant,
        expiresAtMs: h.now() + 60000,
      }),
      session = await f.e.security.authenticate(root.token);
    await f.e.vault.put(session, "secret", "kit-token", kit.token);
    const bridge = new ExpansionBridge(f.e, runtime);
    await bridge.link(root.token, "biz", "link", { secretRef: "kit-token" });
    const request = {
      operation: "createWorkflow",
      input: {
        moduleId,
        recordId: h.scope.recordId,
        config: stories[moduleId].config,
        expectedRevision: 0,
      },
    };
    const result = await bridge.execute(root.token, "biz", "workflow", request);
    assert.equal(result.moduleId, moduleId);
    assert.deepEqual(
      await bridge.execute(root.token, "biz", "workflow", request),
      result,
    );
    await assert.rejects(
      bridge.execute(root.token, "biz", "different", {
        ...request,
        input: { ...request.input, tenant: "other" },
      }),
      { code: "invalid_input" },
    );
    const read = await bridge.execute(root.token, "biz", "read", {
      operation: "getWorkflow",
      input: { moduleId, recordId: h.scope.recordId },
    });
    assert.equal(read.createdBy, "owner");
    assert(
      !JSON.stringify(await f.e.audit(root.token, "biz")).includes(kit.token),
    );
  });
