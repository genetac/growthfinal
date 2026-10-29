/**
 * Growth Decisions phase G: marketplace listings (ordering platforms and similar) as market observations.
 *
 * The local Scrapling service reads one public listing page that an operator asked for (`POST /v1/marketplace/listing`,
 * off until the owner allow-lists a host after checking its terms) and returns what the page publishes as structured
 * data. That answer is posted here and stored like every other provider answer: provider `scrapling`, capability
 * `marketplace-listing`, subject the listing URL, market scope, cost 0. At most one stored listing per URL per day, so
 * repeated captures build a history (rating count, menu size, prices) for monitoring an area over time.
 */
import { env } from "cloudflare:workers";
import { storeObservation, requestHash, visibleObservations, type ObservationRequest } from "./market-observations";
import { DecisionError } from "./growth-decisions";

export const MARKETPLACE_ADAPTER_VERSION = "marketplace-listing-v1";

export interface ListingItem { name: string; price: number | null; currency: string | null }
export interface MarketplaceListing {
  url: string; platform: string; role: "own" | "competitor" | "market"; name: string | null; cuisine: string | null; priceRange: string | null;
  rating: number | null; ratingCount: number | null; address: string | null; menuItemCount: number; medianPrice: number | null; menuItems: ListingItem[]; structuredData: boolean;
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "") || null;
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Validate the Scrapling service answer. Only an `observed` answer from the current adapter is accepted. */
export function normalizeServiceAnswer(answer: unknown, role: string): { listing: MarketplaceListing; capturedAt: string } {
  const a = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>;
  if (a.status !== "observed") throw new DecisionError(`The service did not observe a listing (${String(a.status ?? "no status")}${a.reason ? `: ${String(a.reason)}` : ""}).`);
  const l = (a.listing && typeof a.listing === "object" ? a.listing : {}) as Record<string, unknown>;
  if (l.adapterVersion !== MARKETPLACE_ADAPTER_VERSION) throw new DecisionError(`Unsupported adapter version ${String(l.adapterVersion ?? "missing")}.`);
  const url = str(a.finalUrl ?? l.url, 2000);
  if (!url || !/^https?:\/\//.test(url)) throw new DecisionError("The answer has no listing URL.");
  const platform = str(a.platform, 120);
  if (!platform) throw new DecisionError("The answer has no platform.");
  const items = (Array.isArray(l.menuItems) ? l.menuItems : []).slice(0, 300).map((x) => {
    const i = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return { name: str(i.name, 160) ?? "", price: num(i.price), currency: str(i.currency, 8) };
  }).filter((i) => i.name);
  const captured = num(a.capturedAt);
  return {
    capturedAt: captured ? new Date(captured).toISOString() : new Date().toISOString(),
    listing: {
      url, platform, role: role === "own" || role === "competitor" ? role : "market", name: str(l.name, 200), cuisine: str(l.cuisine, 200), priceRange: str(l.priceRange, 20),
      rating: num(l.rating), ratingCount: num(l.ratingCount), address: str(l.address, 300), menuItemCount: items.length, medianPrice: num(l.medianPrice), menuItems: items, structuredData: l.structuredData === true,
    },
  };
}

/** Store one observed listing. The same URL on the same day returns the stored observation instead of a second one. */
export async function recordMarketplaceListing(workspaceId: string, businessId: string | null, answer: unknown, role: string) {
  if (businessId && !(await env.DB.prepare("SELECT id FROM businesses WHERE id=? AND workspace_id=?").bind(businessId, workspaceId).first())) throw new DecisionError("Business not found.", 404);
  const { listing, capturedAt } = normalizeServiceAnswer(answer, role);
  const req: ObservationRequest = {
    provider: "scrapling", endpoint: "v1/marketplace/listing", capability: "marketplace-listing", adapterVersion: MARKETPLACE_ADAPTER_VERSION, scope: "market",
    subjectKind: "url", subjectKey: listing.url, locationCode: "", language: "", device: "", request: { url: listing.url, platform: listing.platform, day: capturedAt.slice(0, 10) }, freshnessDays: 7,
  };
  const o = await storeObservation(workspaceId, businessId, req, { hash: await requestHash(req), raw: answer, rows: [listing], itemCount: 1, costUsd: 0, taskId: "", capturedAt, source: `scrapling:${listing.platform}` });
  return { observation: { id: o.id, capturedAt: o.capturedAt }, listing };
}

/** Listing history from the workspace archive (market scope: every business in the workspace sees it), newest capture per URL with the change since the previous one. */
export async function marketplaceHistory(workspaceId: string, businessId: string | null) {
  const obs = await visibleObservations(workspaceId, businessId, { capability: "marketplace-listing", limit: 200 });
  const byUrl = new Map<string, Array<{ capturedAt: string; listing: MarketplaceListing; id: string }>>();
  for (const o of obs) {
    const l = o.rows[0] as MarketplaceListing | undefined;
    if (!l) continue;
    byUrl.set(o.subjectKey, [...(byUrl.get(o.subjectKey) ?? []), { capturedAt: o.capturedAt, listing: l, id: o.id }]);
  }
  return [...byUrl.entries()].map(([url, xs]) => {
    const [now, before] = xs;
    const delta = (k: "rating" | "ratingCount" | "menuItemCount" | "medianPrice") => (before && now.listing[k] !== null && before.listing[k] !== null ? Math.round(((now.listing[k] as number) - (before.listing[k] as number)) * 100) / 100 : null);
    return { url, platform: now.listing.platform, capturedFor: obs.find((o) => o.id === now.id)?.businessId ?? null, role: now.listing.role, name: now.listing.name, latest: now, captures: xs.length,
      change: before ? { since: before.capturedAt, rating: delta("rating"), ratingCount: delta("ratingCount"), menuItemCount: delta("menuItemCount"), medianPrice: delta("medianPrice") } : null };
  });
}
