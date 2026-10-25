export const SOURCE_HEALTH_STATES = Object.freeze(["HEALTHY", "DEGRADED", "UNAVAILABLE", "AUTH_REQUIRED", "RATE_LIMITED", "ERROR"] as const);
export type SourceHealthState = (typeof SOURCE_HEALTH_STATES)[number];

export type LiveSourceConnectionState = {
  publicWebFetch?: boolean;
  publicSearchFallback?: boolean;
  dataForSeo?: boolean;
  googleMapsDiscovery?: boolean;
  registryDiscovery?: boolean;
  ga4?: boolean;
  searchConsole?: boolean;
  googleBusinessProfile?: boolean;
  pageSpeed?: boolean;
  crux?: boolean;
  githubPublic?: boolean;
  rssPublic?: boolean;
  youtube?: boolean;
  linkedin?: boolean;
  reddit?: boolean;
};

export type SourceCapabilityRow = {
  source: string;
  adapterId: string;
  capabilities: string[];
  state: SourceHealthState;
  mode: "NATIVE" | "PUBLIC_DISCOVERY_ONLY" | "OPTIONAL" | "NOT_CONFIGURED";
  reason: string;
  credentialRequired: boolean;
};

const row = (source: string, adapterId: string, capabilities: string[], state: SourceHealthState, mode: SourceCapabilityRow["mode"], reason: string, credentialRequired = false): SourceCapabilityRow => ({ source, adapterId, capabilities, state, mode, reason, credentialRequired });

export function sourceReachCapabilityInventory(state: LiveSourceConnectionState = {}): SourceCapabilityRow[] {
  const out: SourceCapabilityRow[] = [];
  out.push(row("web", "web.public-fetch", ["READ", "PROFILE"], state.publicWebFetch === false ? "UNAVAILABLE" : "HEALTHY", "NATIVE", state.publicWebFetch === false ? "Public website fetch is disabled by runtime policy." : "Native public website fetch/read path is available."));

  if (state.dataForSeo) out.push(row("search", "search.dataforseo", ["SEARCH", "DISCOVER", "HISTORICAL"], "HEALTHY", "NATIVE", "Server-side DataForSEO connection is configured.", true));
  else if (state.publicSearchFallback) out.push(row("search", "search.public-fallback", ["SEARCH", "DISCOVER"], "DEGRADED", "PUBLIC_DISCOVERY_ONLY", "Public search fallback is available, but paid SERP/backlink datasets are not connected."));
  else out.push(row("search", "search.dataforseo", ["SEARCH", "DISCOVER", "HISTORICAL"], "AUTH_REQUIRED", "OPTIONAL", "Connect DataForSEO or enable an approved public-search fallback.", true));

  out.push(state.googleMapsDiscovery
    ? row("google-maps", "maps.discovery", ["BUSINESS_PROFILE", "PROFILE", "SEARCH", "REVIEWS"], "HEALTHY", "NATIVE", "Business/Maps discovery provider is configured.")
    : row("google-maps", "maps.discovery", ["BUSINESS_PROFILE", "PROFILE", "SEARCH", "REVIEWS"], "AUTH_REQUIRED", "OPTIONAL", "Maps/business discovery is not configured; absence must not be treated as no listing.", true));

  out.push(state.registryDiscovery
    ? row("registry", "registry.discovery", ["BUSINESS_PROFILE", "HISTORICAL", "PEOPLE"], "HEALTHY", "NATIVE", "Registry discovery path is configured.")
    : row("registry", "registry.discovery", ["BUSINESS_PROFILE", "HISTORICAL", "PEOPLE"], "DEGRADED", "PUBLIC_DISCOVERY_ONLY", "Only public/heuristic registry discovery is available; legal absence must not be inferred."));

  const authRows: Array<[keyof LiveSourceConnectionState, string, string, string[]]> = [
    ["ga4", "ga4", "ga4.native", ["PROFILE", "HISTORICAL"]],
    ["searchConsole", "search-console", "gsc.native", ["SEARCH", "HISTORICAL"]],
    ["googleBusinessProfile", "google-business-profile", "gbp.native", ["BUSINESS_PROFILE", "REVIEWS", "MEDIA"]],
    ["pageSpeed", "page-speed", "pagespeed.native", ["PROFILE", "HISTORICAL"]],
    ["crux", "crux", "crux.native", ["PROFILE", "HISTORICAL"]],
  ];
  for (const [key, source, adapterId, capabilities] of authRows) {
    out.push(state[key]
      ? row(source, adapterId, capabilities, "HEALTHY", "NATIVE", `${source} connection/runtime capability is configured.`, key !== "pageSpeed")
      : row(source, adapterId, capabilities, key === "pageSpeed" ? "DEGRADED" : "AUTH_REQUIRED", "OPTIONAL", key === "pageSpeed" ? "PageSpeed may operate with public quota when available; no healthy live call is claimed here." : `${source} requires a business/workspace connection.`, key !== "pageSpeed"));
  }

  out.push(state.githubPublic ? row("github", "github.public", ["SEARCH", "READ", "PROFILE", "HISTORICAL"], "HEALTHY", "PUBLIC_DISCOVERY_ONLY", "Public GitHub discovery is enabled.") : row("github", "github.public", ["SEARCH", "READ", "PROFILE"], "UNAVAILABLE", "NOT_CONFIGURED", "GitHub public discovery is not enabled."));
  out.push(state.rssPublic ? row("rss", "rss.public", ["READ", "DISCOVER", "HISTORICAL"], "HEALTHY", "PUBLIC_DISCOVERY_ONLY", "Public RSS/Atom discovery is enabled.") : row("rss", "rss.public", ["READ", "DISCOVER"], "UNAVAILABLE", "NOT_CONFIGURED", "RSS discovery is not enabled."));

  for (const [key, source, capabilities] of [
    ["youtube", "youtube", ["SEARCH", "MEDIA", "TRANSCRIPT", "COMMENTS"]],
    ["linkedin", "linkedin", ["SEARCH", "PROFILE", "PEOPLE"]],
    ["reddit", "reddit", ["SEARCH", "COMMENTS", "REVIEWS"]],
  ] as const) {
    out.push(state[key]
      ? row(source, `${source}.connected`, [...capabilities], "HEALTHY", "OPTIONAL", `${source} connector is configured.`, true)
      : row(source, `${source}.connected`, [...capabilities], "AUTH_REQUIRED", "NOT_CONFIGURED", `${source} is optional and not connected; coverage remains partial rather than negative.`, true));
  }
  return out;
}

export function sourceReachCoverageSummary(rows: SourceCapabilityRow[]) {
  const healthy = rows.filter((r) => r.state === "HEALTHY").length;
  const degraded = rows.filter((r) => r.state === "DEGRADED").length;
  const credentialRequired = rows.filter((r) => r.credentialRequired && r.state === "AUTH_REQUIRED").length;
  return {
    total: rows.length,
    healthy,
    degraded,
    credentialRequired,
    unavailable: rows.filter((r) => r.state === "UNAVAILABLE").length,
    complete: rows.every((r) => r.state === "HEALTHY"),
    boundary: "Optional/unconfigured sources reduce coverage. They never create a negative business fact and installed code is not treated as a healthy source.",
  };
}
