/**
 * Test double for "cloudflare:workers". `env.DB` resolves to the currently
 * configured D1 shim (stub-db), so modules that read the binding directly —
 * e.g. db/bootstrap.ts's ensureRuntimeSchema — run against the same in-memory
 * database as getDb().
 */
import { getCurrentShim } from "./stub-db.mjs";

export const testBindings = {};
export const env = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop in testBindings) return testBindings[prop];
      // Controlled service binding: production collection is covered separately
      // by DNS pinning/security tests; existing fixtures mock the target fetch.
      if (prop === "PUBLIC_WEB_FETCHER") return {fetch: async (_url,init) => {
        const {url}=JSON.parse(init.body);
        const response=await fetch(url,{redirect:'manual',signal:init.signal,headers:{Accept:'text/html','User-Agent':'GrowthOS-Test-Adapter'}});
        const body=Buffer.from(await response.arrayBuffer());
        if(body.length>1_500_000)throw Error('Fixture response exceeds limit.');
        return Response.json({status:response.status,headers:Object.fromEntries(response.headers),bodyBase64:body.toString('base64')});
      }};
      if (prop === "DB") {
        const shim = getCurrentShim();
        if (!shim) {
          throw new Error(
            "stub-workers-env: env.DB requested but no D1 shim configured — call configureTestDb(createD1Shim()) first.",
          );
        }
        return shim;
      }
      return undefined;
    },
  },
);

export const waitUntil = async (promise) => Promise.resolve(promise);
export const ctx = { waitUntil };
const stubWorkersEnv = { env, waitUntil, ctx };
export default stubWorkersEnv;
