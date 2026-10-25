import { runWrangler } from "./cloudflare-command.mjs";

export function parseDeploymentVersions(payload) {
  const versions = [];
  const visit = (node) => {
    if (!node) return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (typeof node !== "object") return;
    const id = String(node.version_id || node.versionId || node.id || "").trim();
    const rawPercent = node.percentage ?? node.percent ?? node.traffic_percentage ?? node.trafficPercentage;
    const percentage = Number(rawPercent);
    if (id && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
      versions.push({ id, percentage });
    }
    for (const [key, value] of Object.entries(node)) {
      if (["version_id","versionId","id","percentage","percent","traffic_percentage","trafficPercentage"].includes(key)) continue;
      visit(value);
    }
  };
  visit(payload);
  const dedup = new Map();
  for (const item of versions) {
    const existing = dedup.get(item.id);
    if (!existing || item.percentage > existing.percentage) dedup.set(item.id, item);
  }
  return [...dedup.values()].sort((a,b)=>b.percentage-a.percentage);
}

export function currentDeploymentState() {
  let payload;
  try {
    const raw = runWrangler(["deployments", "status", "--json"]);
    payload = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/not found|no deployments|does not exist|could not find/i.test(message)) {
      return { exists: false, versions: [], raw: null };
    }
    throw error;
  }
  const versions = parseDeploymentVersions(payload);
  if (!versions.length) return { exists: false, versions: [], raw: payload };
  return { exists: true, versions, raw: payload };
}

export function requireSingleStableDeployment() {
  const state = currentDeploymentState();
  if (!state.exists) throw new Error("No existing Worker deployment was found. Use the first-deployment launch path; Durable Object lifecycle creation cannot be previewed with versions upload.");
  const active = state.versions.filter((v)=>v.percentage > 0);
  if (active.length !== 1 || Math.round(active[0].percentage) !== 100) {
    throw new Error(`Candidate staging requires one stable 100% production version. Observed: ${state.versions.map(v=>`${v.id}@${v.percentage}%`).join(", ") || "none"}. Normalize the deployment before staging another candidate.`);
  }
  return { ...state, stableVersionId: active[0].id };
}
