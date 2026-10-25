import { researchWebsite } from "./business-link-classification";
import { and, eq } from "drizzle-orm";
import { businesses } from "../db/schema";
import type { getDb } from "../db/index";
import { discoveryObservationKey, normalizeDiscoveryObservation, readDiscoveryObservation, sameBusinessLocation } from "./discovery-identity";

type Db = ReturnType<typeof getDb>;
type Business = typeof businesses.$inferSelect;
export const observationOfBusiness = (row: Business) => ({ ...row, ...readDiscoveryObservation(row.discoveryJson) });

export async function persistDiscoveryCandidates(db: Db, workspaceId: string, market: { category?: string; city?: string; country?: string }, candidates: Array<Record<string, unknown>>) {
  const rows = await db.select().from(businesses).where(eq(businesses.workspaceId, workspaceId));
  const acknowledgements: Array<{ key: string; businessId?: string; status: "persisted" | "existing" | "failed" | "invalid"; error?: string }> = [];
  const queued = new Set<string>();
  const existingIds = new Set<string>();
  for (const raw of candidates) {
    const observation = normalizeDiscoveryObservation(raw, market);
    const key = discoveryObservationKey(observation);
    if (!observation.name) { acknowledgements.push({ key, status: "invalid", error: "Observed business name is required." }); continue; }
    try {
      let existing = rows.find(row => row.identityKey === key || sameBusinessLocation(observationOfBusiness(row), observation));
      if (!existing) {
        const businessId = `biz_${crypto.randomUUID()}`;
        await db.insert(businesses).values({
          id: businessId, workspaceId, name: observation.name, category: observation.category,
          city: observation.city, country: observation.country, website: researchWebsite(observation.website),
          phone: observation.phone, address: observation.address, status: "pending-approval",
          primaryGoal: "Increase qualified local enquiries", updatedAt: new Date().toISOString(),
          identityKey: key, discoveryJson: JSON.stringify(observation),
        }).onConflictDoNothing();
        // A simultaneous/retried batch converges through the workspace-scoped unique key.
        [existing] = await db.select().from(businesses).where(and(eq(businesses.workspaceId, workspaceId), eq(businesses.identityKey, key)));
        if (!existing) throw new Error("Candidate was not persisted.");
        rows.push(existing);
      }
      if (existing.status === "pending-approval") {
        const old = readDiscoveryObservation(existing.discoveryJson);
        const fresh = !old.observedAt || observation.observedAt >= old.observedAt;
        if (fresh) {
          const merged = { ...observation,
            placeId: observation.placeId || old.placeId || "", mapsUrl: observation.mapsUrl || old.mapsUrl || "",
            sourceUrl: observation.sourceUrl || old.sourceUrl || "", website: observation.website || existing.website,
            phone: observation.phone || existing.phone, address: observation.address || existing.address,
          };
          const patch = { category: observation.category, website: researchWebsite(merged.website), phone: merged.phone,
            address: merged.address, discoveryJson: JSON.stringify(merged), updatedAt: new Date().toISOString() };
          await db.update(businesses).set(patch).where(and(eq(businesses.id, existing.id), eq(businesses.status, "pending-approval")));
          Object.assign(existing, patch);
        }
        queued.add(existing.id);
        acknowledgements.push({ key, businessId: existing.id, status: "persisted" });
      } else {
        existingIds.add(existing.id);
        acknowledgements.push({ key, businessId: existing.id, status: "existing" });
      }
    } catch (error) {
      acknowledgements.push({ key, status: "failed", error: error instanceof Error ? error.message : "Candidate persistence failed." });
    }
  }
  return { queued: queued.size, alreadyInDossiers: existingIds.size, acknowledgements };
}
