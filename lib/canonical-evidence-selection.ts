export type ResolvedClaimSelection = Record<string, {
  claimId: string;
  competingClaimIds?: string[];
}>;

/** Return the complete set of canonical winner claims plus strong competitors. */
export function selectedCanonicalClaimIds(resolved: ResolvedClaimSelection) {
  const ids = new Set<string>();
  for (const fact of Object.values(resolved)) {
    if (fact.claimId) ids.add(fact.claimId);
    for (const claimId of fact.competingClaimIds || []) if (claimId) ids.add(claimId);
  }
  return [...ids].sort();
}
