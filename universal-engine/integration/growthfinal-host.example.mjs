import { fail } from "../src/core.mjs";
/** Host hook, not a claim of registration in the current Growthfinal repository.
 * The host must supply its authenticated context and private credential resolver. */
export function createGrowthfinalEngineBridge({
  engine,
  workflows,
  care,
  resolveCredential,
  isEnabled,
  authorize,
}) {
  if (
    [resolveCredential, isEnabled, authorize].some(
      (f) => typeof f !== "function",
    )
  )
    throw Error("Real host hooks are required");
  async function checked(ctx, operation, business) {
    if (
      !ctx?.tenantId ||
      !ctx.actorId ||
      ctx.businessId !== business ||
      !(await isEnabled(ctx, "universal-engine")) ||
      !(await authorize(ctx, operation, { business }))
    )
      fail("forbidden", "Host scope denied", 403);
    const token = await resolveCredential(ctx),
      session = await engine.session(token, operation, business);
    if (session.tenant !== ctx.tenantId || session.actor !== ctx.actorId)
      fail("forbidden", "Credential identity differs from host context", 403);
    return token;
  }
  return Object.freeze({
    async create(ctx, key, payload) {
      const token = await checked(ctx, "data.create", ctx.businessId);
      return engine.create(token, ctx.businessId, key, payload);
    },
    async read(ctx, type, id) {
      const token = await checked(ctx, "data.read", ctx.businessId);
      return engine.get(token, ctx.businessId, type, id);
    },
    async approveChange(ctx, key, payload) {
      const token = await checked(ctx, "workflow.approve", ctx.businessId);
      return workflows.approve(token, ctx.businessId, key, payload);
    },
    async checkStatus(ctx, check) {
      const token = await checked(ctx, "care.read", ctx.businessId);
      return care.status(token, ctx.businessId, check);
    },
  });
}
