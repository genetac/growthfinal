import { Assets } from "./assets.mjs";
import { fail } from "./core.mjs";
/** Application-bound data path. Relational scope is the prepared primary store;
 * selecting another relational resource requires an actual migration. Object
 * operations use the selected resource's real adapter rather than a fallback. */
export class Applications {
  constructor(engine, integrations, { primaryResourceId } = {}) {
    this.e = engine;
    this.integrations = integrations;
    this.primaryResourceId = primaryResourceId;
  }
  async relational(token, business, binding) {
    const route = await this.integrations.route(token, business, binding);
    if (route.kind !== "relational")
      fail("invalid_input", "Relational binding required");
    if (!this.primaryResourceId || route.resource !== this.primaryResourceId)
      fail(
        "migration_required",
        "Resource is not the prepared primary data store",
        409,
      );
    if (route.status !== "verified")
      fail("connection_unverified", "Connection requires re-verification", 409);
    return route;
  }
  async createRecord(token, business, binding, key, input) {
    await this.relational(token, business, binding);
    return this.e.create(token, business, key, input);
  }
  async readRecord(token, business, binding, type, recordId) {
    await this.relational(token, business, binding);
    return this.e.get(token, business, type, recordId);
  }
  async objectPort(token, business, binding) {
    const session = await this.e.session(token, "binding.read", business),
      route = await this.integrations.route(token, business, binding);
    if (route.kind !== "object" || route.status !== "verified")
      fail("connection_unverified", "Verified object binding required", 409);
    const adapter = await this.integrations.adapter(
      session,
      business,
      route.connection,
    );
    if (
      !["put", "get", "delete"].every((k) => typeof adapter[k] === "function")
    )
      fail("unsupported", "Connection does not expose object operations");
    return new Assets(this.e, adapter, {
      storageIdentity: {
        binding,
        version: route.version,
        resource: route.resource,
      },
    });
  }
  async putAsset(token, business, binding, key, input) {
    return (await this.objectPort(token, business, binding)).put(
      token,
      business,
      key,
      input,
    );
  }
  async getAsset(token, business, binding, recordId) {
    return (await this.objectPort(token, business, binding)).get(
      token,
      business,
      recordId,
    );
  }
}
