import { fail, id, digest } from "../src/core.mjs";
import { operations } from "../expansion-reference/src/operations.mjs";
/** Server-only bridge. Each core actor is mapped to their own restricted kit token.
 * The two stores have separate transactions; stable kit command keys reconcile retries. */
export class ExpansionBridge {
  constructor(engine, runtime) {
    this.e = engine;
    this.runtime = runtime;
  }
  async link(token, business, key, { secretRef }) {
    const s = await this.e.session(token, "expansion.link", business),
      delegated = await this.e.vault.resolve(s.tenant, secretRef),
      kit = this.runtime.access.authenticate(delegated);
    if (kit.tenant !== s.tenant || kit.actor !== s.actor)
      fail(
        "forbidden",
        "Kit identity must match the core actor and tenant",
        403,
      );
    const businessRecord = await this.e.required(
      s,
      business,
      "business",
      business,
    );
    if (!businessRecord.data.identityConfirmed) fail("identity_unconfirmed");
    const mapping = "kit-" + digest([business, s.actor]).slice(0, 32);
    return this.e.execute(
      token,
      "expansion.link",
      business,
      key,
      { secretRef },
      async () => ({
        changes: [
          {
            type: "expansion-bridge",
            id: mapping,
            expected: 0,
            data: {
              secretRef,
              installation: kit.installationId,
              actor: s.actor,
            },
          },
        ],
        events: [{ kind: "expansion.linked", subject: mapping }],
        result: { id: mapping, installation: kit.installationId },
      }),
    );
  }
  async credentials(token, business) {
    const s = await this.e.session(token, "expansion.execute", business),
      mapping = "kit-" + digest([business, s.actor]).slice(0, 32),
      row = await this.e.required(s, business, "expansion-bridge", mapping),
      delegated = await this.e.vault.resolve(s.tenant, row.data.secretRef),
      kit = this.runtime.access.authenticate(delegated);
    if (
      kit.tenant !== s.tenant ||
      kit.actor !== s.actor ||
      kit.installationId !== row.data.installation
    )
      fail("forbidden", "Kit grant no longer matches", 403);
    return { s, delegated };
  }
  async execute(token, business, key, { operation, input }) {
    if (!Object.hasOwn(operations, operation))
      fail("unsupported", "Unknown kit operation");
    if (input?.tenant || input?.actor)
      fail("invalid_input", "Identity is supplied by the server");
    const { s, delegated } = await this.credentials(token, business),
      def = operations[operation];
    if (!def.write)
      return this.runtime.handle(delegated, {
        operation,
        commandKey: null,
        input,
      });
    id(key);
    const commandId =
        "kit-" + digest([s.tenant, business, s.actor, key]).slice(0, 48),
      hash = this.e.store.codec.sign({ operation, input });
    await this.e.execute(
      token,
      "expansion.execute",
      business,
      key,
      { operation, inputDigest: hash },
      async () => ({
        changes: [
          {
            type: "expansion-command",
            id: commandId,
            expected: 0,
            data: { operation, inputDigest: hash, state: "pending" },
          },
        ],
        events: [{ kind: "expansion.command-prepared", subject: commandId }],
        result: { id: commandId },
      }),
    );
    const result = this.runtime.handle(delegated, {
      operation,
      commandKey: commandId,
      input,
    });
    const row = await this.e.store.get(
      s.tenant,
      business,
      "expansion-command",
      commandId,
    );
    if (row.data.state !== "completed")
      await this.e.store.commit({
        session: s,
        key: "finish-" + commandId,
        operation: "expansion.complete",
        input: { commandId },
        business,
        changes: [
          {
            type: "expansion-command",
            id: commandId,
            expected: row.revision,
            data: {
              ...row.data,
              state: "completed",
              resultDigest: digest(result),
            },
          },
        ],
        events: [{ kind: "expansion.command-completed", subject: commandId }],
        result: { id: commandId },
      });
    return result;
  }
}
