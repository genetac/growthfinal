/**
 * D1/workerd per-statement bound-parameter ceiling.
 *
 * Cloudflare documents a maximum of 100 bound parameters per query for D1
 * (lib/product-data.ts already encodes the proven convention: four 23-column
 * rows = 92 variables "stay below the portable ceiling"). Statement limits are
 * enforced by workerd itself and are NOT reproduced by node:sqlite stand-ins,
 * which accept thousands of variables — the divergence that hid the evidence
 * claim batching defect (2,100 bound variables per insert) from the suite.
 */
export const D1_MAX_BOUND_PARAMETERS_PER_STATEMENT = 100;

/**
 * Largest number of same-shape rows that may be inserted in ONE statement
 * without exceeding the bound-parameter ceiling.
 *
 * Examples (ceiling 100):
 *   21 columns (evidence_claims) -> 4 rows/statement  = 84 variables
 *   23 columns (campaign tasks)  -> 4 rows/statement  = 92 variables
 *
 * Fails safe: invalid input degrades to single-row inserts.
 */
export function chunkSizeForColumns(
  columnCount: number,
  maxBinds: number = D1_MAX_BOUND_PARAMETERS_PER_STATEMENT,
): number {
  if (!Number.isInteger(columnCount) || columnCount < 1) return 1;
  if (!Number.isInteger(maxBinds) || maxBinds < 1) return 1;
  return Math.max(1, Math.floor(maxBinds / columnCount));
}
