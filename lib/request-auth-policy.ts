export type RequestAuthPolicy = "workspace" | "capability" | "api-credential" | "stripe-signature" | "public" | "asset";

/** Only enumerated methods and paths may bypass workspace authentication.
 * Capability, credential and signature checks remain mandatory in their handlers.
 */
export function requestAuthPolicy(request: Request): RequestAuthPolicy {
  const path = new URL(request.url).pathname;
  const method = request.method;
  const read = method === "GET" || method === "HEAD";
  // Do not let encoded separators or alternate path spellings widen this boundary.
  if (path.includes("//") || /\\|%(?!3a)/i.test(path)) return "workspace";
  const segment = "[A-Za-z0-9_:-]+";
  const apiPath = path.replace(/%3a/gi, ":");
  if(read&&/^\/client-demo\/v1\/(frame\.html|provenance\.json)$/.test(path))return 'asset';
  if (read && /^\/client-reference\/rc15\/[A-Za-z0-9_./-]+$/.test(path) && !path.split('/').includes('..')) return 'asset';
  if (read && /^\/assets\/[A-Za-z0-9_./-]+$/.test(path)) return "asset";
  if (read && ["/favicon.svg", "/file.svg", "/globe.svg", "/window.svg"].includes(path)) return "asset";
  if (read && /^\/managed\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_./-]*)?$/.test(path) && !path.split("/").includes("..")) return "public";
  if (["POST", "OPTIONS"].includes(method) && path === "/api/analytics/events") return "public";
  if (read && path === "/_health/live") return "public";
  // The services landing contains public catalog data only. All workspace/admin APIs remain protected.
  if (read && ["/", "/welcome", "/app", "/project"].includes(path)) return "public";
  if (read && path === "/api/project-status") return "capability";
  if (method === "POST" && ["/api/welcome-intake", "/api/welcome-upload", "/api/website-assessment/public"].includes(path)) return "capability";
  if (read && new RegExp(`^/(proposal|grow|dossier)/${segment}$`).test(path)) return "capability";
  if (read && /^\/(?:api\/)?client-plan\/[A-Za-z0-9_-]{40,160}$/.test(path)) return "capability";
  if (method === 'POST' && /^\/api\/client-plan\/[A-Za-z0-9_-]{40,160}\/request$/.test(path)) return 'capability';
  if (read && new RegExp(`^/api/dossier/${segment}/pdf$`).test(path)) return "capability";
  if (method === "POST" && (
    ["/api/proposals/respond", "/api/orders/submit"].includes(path)
    || new RegExp(`^/api/dossier/${segment}/feedback$`).test(path)
  )) return "capability";
  if (method === "POST" && path === "/api/billing/webhook") return "stripe-signature";
  if (read && path === "/api/v1/openapi.json") return "public";
  if (read && (
    /^\/api\/v1\/(businesses|actions|evidence|metrics|opportunities|outcomes|scenarios)$/.test(apiPath)
    || new RegExp(`^/api/v1/(businesses|scans)/${segment}$`).test(apiPath)
    // The engine's HTTP interface (R1): credential-only, handled by lib/engine-host-api.ts.
    || /^\/api\/v1\/engine(?:\/(?:scope|authorize))?$/.test(apiPath)
    || new RegExp(`^/api/v1/engine/(approvals|runs|artifacts)/${segment}$`).test(apiPath)
  )) return "api-credential";
  if (method === "POST" && (
    /^\/api\/v1\/(businesses|outcomes|scenarios|scans)$/.test(apiPath)
    || new RegExp(`^/api/v1/actions/${segment}/(approve|execute)$`).test(apiPath)
    || /^\/api\/v1\/engine\/(approvals|reservations|runs|events|artifacts)$/.test(apiPath)
    || new RegExp(`^/api/v1/engine/runs/${segment}/cancel$`).test(apiPath)
  )) return "api-credential";
  return "workspace";
}

export function requestWithoutWorkspaceIdentity(request: Request): Request {
  const headers = new Headers(request.headers);
  for (const name of ["oai-authenticated-user-id", "oai-authenticated-user-email", "oai-authenticated-user-full-name", "oai-authenticated-user-full-name-encoding", "cf-access-authenticated-user-email"]) headers.delete(name);
  return new Request(request, { headers });
}
