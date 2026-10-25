/**
 * Test double for "@/db": drizzle wired over the transactional D1 shim.
 * Tests configure the shared shim via `configureTestDb(shim)`.
 */
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../db/schema.ts";

let currentShim = null;

export function configureTestDb(shim) {
  currentShim = shim;
}

export function getCurrentShim() {
  return currentShim;
}

export function getTestDb() {
  if (!currentShim) {
    throw new Error("stub-db: no shim configured — call configureTestDb(createD1Shim()) first.");
  }
  return drizzle(currentShim, { schema });
}

export function getDb() {
  return getTestDb();
}

export { schema };
