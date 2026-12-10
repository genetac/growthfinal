/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { consumeExecutionDispatchBatch, type GrowthOrchestrationEnv, type GrowthOrchestrationEnvelope } from "./orchestration";
import { deliverDueWebhooks } from "../lib/webhook-delivery";
import { processAgencyBatchQueue } from "../lib/agency-command-center";
import { processDueContinuousMonitoring, processDueScanProjections } from "../lib/product-data";
import { processDueResearchJobs } from "../lib/research-requests";
import { requestWithVerifiedCloudflareIdentity, verifiedCloudflareAccessIdentity } from "../lib/cloudflare-access";
import { requestAuthPolicy, requestWithoutWorkspaceIdentity } from "../lib/request-auth-policy";
import { assertWorkspaceMutation, localRequestAllowed, readBoundedBytes, RequestBoundaryError } from '../lib/request-boundary';
import { hasLocalSession, localSessionCookie } from '../lib/local-session';
import {purgeExpiredWelcomeArchives} from '../lib/welcome-intake';
import {processApiReceiptOutbox} from '../lib/public-api-receipts';
import {createCspNonce, requestWithCsp, withSecurityHeaders, type SecurityHeaderOptions} from '../lib/security-headers';
import {guardPublicWrite, guardRefusal, purgeExpiredRateLimits, type GuardDb} from '../lib/public-write-guard';
import {sealActivityLog, type SealDb} from '../lib/activity-seal';

export { BusinessCoordinator, GrowthActionWorkflow } from "./orchestration";

interface Env extends GrowthOrchestrationEnv {
  GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN?: string;
  GROWTH_OS_CLOUDFLARE_ACCESS_AUD?: string;
  GROWTH_OS_CERTIFICATION_SERVICE_KEY?: string;
  GROWTH_OS_CERTIFICATION_OWNER_EMAIL?: string;
  GROWTH_OS_RELEASE_VERSION?: string;
  GROWTH_OS_REQUIRE_AUTH?: string;
  GROWTH_OS_DEPLOYMENT_MODE?: string;
  GROWTH_OS_LOCAL?: string;
  GROWTH_OS_LOCAL_SESSION_KEY?: string;
  GROWTH_OS_PREVIEW_PROXY?: string;
  CF_VERSION_METADATA?: { id?: string; tag?: string; timestamp?: string };
  ASSETS: Fetcher;
  DB: D1Database;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

async function secureTextEqual(left: string, right: string) {
  if (!left || !right) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i += 1) diff |= av[i] ^ bv[i];
  return diff === 0;
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim().toLowerCase());
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

async function route(request: Request, env: Env, ctx: ExecutionContext, security: SecurityHeaderOptions): Promise<Response> {
    const initialUrl = new URL(request.url);
    const authPolicy = requestAuthPolicy(request);
    const readEnv = (name: string) => String((env as unknown as Record<string, unknown>)[name] || '').trim();
    const local = security.local;
    if (authPolicy === "public" && initialUrl.pathname === "/_health/live") {
      return Response.json({ ok: true, service: "growth-os", release: String(env.GROWTH_OS_RELEASE_VERSION || ""), workerVersion: env.CF_VERSION_METADATA ? { id: String(env.CF_VERSION_METADATA.id || ""), tag: String(env.CF_VERSION_METADATA.tag || ""), timestamp: String(env.CF_VERSION_METADATA.timestamp || "") } : null }, {
        headers: { "Cache-Control": "no-store" },
      });
    }
    try {
      if (authPolicy !== "workspace") request = requestWithoutWorkspaceIdentity(request);
      const sitesIdentity = authPolicy === 'workspace' && env.GROWTH_OS_DEPLOYMENT_MODE === 'sites';
      const accessIdentity = authPolicy === "workspace" && !sitesIdentity ? await verifiedCloudflareAccessIdentity(request, env) : null;
      if (sitesIdentity) {
        if (!/^[^\s,\u0000-\u001f\u007f]{1,200}$/.test(request.headers.get('oai-authenticated-user-id') || '') || !validEmail(request.headers.get('oai-authenticated-user-email') || '')) {
          throw new RequestBoundaryError(401, 'authentication_required', 'Sign in to open this Growth OS workspace.');
        }
      } else if (accessIdentity?.kind === "user") {
        request = requestWithVerifiedCloudflareIdentity(request, accessIdentity);
      } else if (accessIdentity?.kind === "service") {
        const certificationPath = initialUrl.pathname.startsWith("/api/launch/");
        const expectedKey = String(env.GROWTH_OS_CERTIFICATION_SERVICE_KEY || "").trim();
        const presentedKey = request.headers.get("x-growth-os-certification-key")?.trim() || "";
        const ownerEmail = String(env.GROWTH_OS_CERTIFICATION_OWNER_EMAIL || "").trim().toLowerCase();
        if (!certificationPath || !validEmail(ownerEmail) || !(await secureTextEqual(expectedKey, presentedKey))) {
          throw new Error("Cloudflare Access service identities are restricted to the certification-only launch boundary.");
        }
        request = requestWithVerifiedCloudflareIdentity(request, {
          email: ownerEmail,
          name: `Production certification service (${accessIdentity.subject})`,
        });
      } else if (authPolicy === "workspace") {
        // Cloudflare Access is not configured, so no caller can be verified at
        // this boundary. Fail closed when authentication is required: a missing
        // production identity provider is a denial, never a trusted-header
        // fallback. Otherwise strip every client-supplied identity header so
        // the application can only resolve the pinned local owner identity.
        if (String(env.GROWTH_OS_REQUIRE_AUTH || "").trim().toLowerCase() === "true" || !local) {
          throw new Error("Growth OS requires authenticated access, but Cloudflare Access is not configured for this deployment.");
        }
        request = requestWithoutWorkspaceIdentity(request);
      }
      if (authPolicy === 'workspace') {
        assertWorkspaceMutation(request);
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
          if (local && !(await hasLocalSession(request, readEnv('GROWTH_OS_LOCAL_SESSION_KEY')))) {
            throw new RequestBoundaryError(403, 'local_session_required', 'Refresh the Growth OS window, then retry this action.');
          }
          const multipart = (request.headers.get('content-type') || '').startsWith('multipart/form-data');
          const projectArchive = initialUrl.pathname === '/api/project-archive' && (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() === 'application/octet-stream';
          if (request.body) {
            // Archives and call recordings may be several megabytes, so they get a longer read deadline.
            const longUpload = projectArchive || (multipart && initialUrl.pathname === '/api/voice-desk/audio');
            const body = await readBoundedBytes(request, multipart || projectArchive ? 8_388_608 : 524_288, longUpload ? 30_000 : 10_000);
            request = new Request(request, {body: new Uint8Array(body).buffer});
          }
        }
      }
    } catch (error) {
      return Response.json({error: error instanceof RequestBoundaryError ? error.message : 'Authentication is required for this Growth OS workspace.'}, {
        status: error instanceof RequestBoundaryError ? error.status : 403,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const url = new URL(request.url);
    // Never fall back to application routing for publicly served asset paths.
    if (authPolicy === "asset") return env.ASSETS.fetch(request);

    if (authPolicy === 'capability' || authPolicy === 'public') {
      const guarded = await guardPublicWrite({request, db: env.DB as unknown as GuardDb, turnstileSecret: readEnv('GROWTH_OS_TURNSTILE_SECRET_KEY')});
      if (guarded && !guarded.ok) return guardRefusal(guarded);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    const response = await handler.fetch(requestWithCsp(request, security), env, ctx);
    if (local && authPolicy === 'workspace' && request.method === 'GET') {
      const headers = new Headers(response.headers);
      headers.append('Set-Cookie', await localSessionCookie(request, readEnv('GROWTH_OS_LOCAL_SESSION_KEY')));
      return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
    }
    return response;
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const readEnv = (name: string) => String((env as unknown as Record<string, unknown>)[name] || '').trim();
    const security: SecurityHeaderOptions = {
      nonce: createCspNonce(),
      local: localRequestAllowed(request, readEnv),
      https: new URL(request.url).protocol === 'https:',
      turnstile: Boolean(readEnv('GROWTH_OS_TURNSTILE_SITE_KEY')),
      staticAsset: requestAuthPolicy(request) === 'asset',
    };
    return withSecurityHeaders(await route(request, env, ctx, security), security);
  },
  async queue(batch: MessageBatch<GrowthOrchestrationEnvelope>, env: Env): Promise<void> {
    await consumeExecutionDispatchBatch(batch, env);
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      const tasks = [
        ["scan-projections", () => processDueScanProjections(5)],
        ["confirmed-research-jobs", () => processDueResearchJobs(5)],
        ["webhook-delivery", () => deliverDueWebhooks(50)],
        ['api-receipts', () => processApiReceiptOutbox(25)],
        ['welcome-archive-retention', () => purgeExpiredWelcomeArchives()],
        ["agency-batches", () => processAgencyBatchQueue({ limit: 10 })],
        ["continuous-monitoring", () => processDueContinuousMonitoring({ limit: 5 })],
        ['activity-seal', () => sealActivityLog(env.DB as unknown as SealDb)],
        ['rate-limit-purge', () => purgeExpiredRateLimits(env.DB)],
      ] as const;
      const results = await Promise.allSettled(tasks.map(([, run]) => run()));
      results.forEach((result, index) => {
        if (result.status === "rejected") {
          console.error("growth-os scheduled task failed", {
            task: tasks[index][0],
            error: result.reason instanceof Error ? result.reason.message : String(result.reason || "unknown error"),
          });
        }
      });
    })());
  },
};

export default worker;
