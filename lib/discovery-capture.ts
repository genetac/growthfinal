import { discoveryObservationKey, normalizeDiscoveryObservation } from "./discovery-identity";

export type DiscoverySnapshot = { status?: string; results?: Array<Record<string, unknown>>; error?: string | null };
export type CandidateAcknowledgement = { key: string; status: string; businessId?: string; error?: string };
export type CandidateDelivery = { acknowledgements?: CandidateAcknowledgement[]; pending?: unknown[] };

export async function deliverDiscoverySnapshot(
  state: DiscoverySnapshot | undefined,
  market: { category?: string; city?: string; country?: string },
  acknowledged: Set<string>,
  post: (input: { market: typeof market; candidates: ReturnType<typeof normalizeDiscoveryObservation>[] }) => Promise<CandidateDelivery>,
) {
  const unique = new Map((state?.results || []).map(raw => {
    const observation = normalizeDiscoveryObservation(raw, market);
    return [discoveryObservationKey(observation), observation] as const;
  }));
  const fresh = [...unique].filter(([key, observation]) => observation.name && !acknowledged.has(key));
  if (!fresh.length) return;
  const result = await post({ market, candidates: fresh.map(([, observation]) => observation) });
  for (const ack of result.acknowledgements || []) {
    if (ack.businessId && ["persisted", "existing"].includes(ack.status) && unique.has(ack.key)) acknowledged.add(ack.key);
  }
  const missing = fresh.filter(([key]) => !acknowledged.has(key));
  if (missing.length) throw new Error(`${missing.length} observed candidate(s) are not yet saved. Retry capture; no research has started.`);
  return result;
}

export function discoveryResultState(state: DiscoverySnapshot, saved: number): "searching" | "paused" | "awaiting-confirmation" | "no-results" | "failed" {
  if (state.error || ["error", "failed", "blocked", "cancelled", "stopped", "interrupted"].includes(String(state.status))) return "failed";
  if (state.status === "paused") return "paused";
  if (["collecting", "running", "starting", "pending"].includes(String(state.status))) return "searching";
  if (["completed", "complete", "done", "finished"].includes(String(state.status))) return saved ? "awaiting-confirmation" : "no-results";
  return "failed"; // HTTP 200, an empty array or an unknown state never certifies discovery.
}
