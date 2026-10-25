import { and, eq, getTableColumns } from "drizzle-orm";
import { getDb } from "@/db";
import {
  growthPrograms,
  programCommitments,
  programConstraints,
  programMilestones,
  programSources,
} from "@/db/schema";
import { chunkSizeForColumns } from "./d1-limits";
import type { GrowthProgramBundle } from "./types";

/**
 * FLOW-1 producer for the Growth Program implementation backlog.
 *
 * The canonical compiler (compileGrowthProgramFromSources) and the planning
 * safety assertion (assertGrowthProgramPlanningSafety) existed for tests only:
 * no production code ever wrote a compiled bundle into D1, so every consumer
 * (loadProgramGrowthActionState, /api/program-actions, /api/program-verifications,
 * mobile operator, public API) read a program that could never exist and the
 * implementation backlog permanently reported state "no-program".
 *
 * This module is the single write path that closes that defect:
 *   - one atomic D1 batch over the program row + 4 child tables, so a failed
 *     write leaves zero orphans (batch = transaction on real D1);
 *   - multi-row inserts chunked via chunkSizeForColumns so the real Alma-scale
 *     import (31 commitments x 26 columns) stays under the ~100-bind ceiling
 *     per statement (BK-1 discipline; node:sqlite stand-ins do not enforce it);
 *   - duplicate title+version guard per business names the existing program id
 *     instead of creating a shadow copy.
 *
 * Planning-only boundary: this module persists planning documents. It cannot
 * execute connectors, send outreach, publish, or alter websites — execution
 * remains behind the canonical GrowthAction/Policy workflow.
 */

const PROGRAM_COLUMNS = Object.keys(getTableColumns(growthPrograms)).length;
const SOURCE_COLUMNS = Object.keys(getTableColumns(programSources)).length;
const COMMITMENT_COLUMNS = Object.keys(getTableColumns(programCommitments)).length;
const CONSTRAINT_COLUMNS = Object.keys(getTableColumns(programConstraints)).length;
const MILESTONE_COLUMNS = Object.keys(getTableColumns(programMilestones)).length;

export type GrowthProgramPersistenceReceipt = {
  status: "created" | "existing";
  programId: string;
  workspaceId: string;
  businessId: string;
  title: string;
  version: number;
  insertedRows: number;
  statements: number;
};

type Db = ReturnType<typeof getDb>;

export async function findExistingGrowthProgram(
  db: Db,
  input: { workspaceId: string; businessId: string; title: string; version: number },
) {
  const rows = await db
    .select()
    .from(growthPrograms)
    .where(
      and(
        eq(growthPrograms.workspaceId, input.workspaceId),
        eq(growthPrograms.businessId, input.businessId),
        eq(growthPrograms.title, input.title),
        eq(growthPrograms.version, input.version),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Statement builders for the full bundle, chunked per the D1 bind ceiling.
 * Exposed separately so the write path stays inspectable and testable.
 */
export function growthProgramInsertStatements(db: Db, bundle: GrowthProgramBundle) {
  const statements: Promise<unknown>[] = [];
  const push = (table: Parameters<Db["insert"]>[0], rows: unknown[], columns: number) => {
    const chunkSize = chunkSizeForColumns(columns);
    for (let index = 0; index < rows.length; index += chunkSize) {
      statements.push(db.insert(table).values(rows.slice(index, index + chunkSize) as never));
    }
  };

  push(growthPrograms, [bundle.program], PROGRAM_COLUMNS);
  push(programSources, bundle.sources, SOURCE_COLUMNS);
  push(programCommitments, bundle.commitments, COMMITMENT_COLUMNS);
  push(programConstraints, bundle.constraints, CONSTRAINT_COLUMNS);
  push(programMilestones, bundle.milestones, MILESTONE_COLUMNS);
  return statements;
}

/**
 * Atomic persist of a compiled Growth Program bundle. Returns the created
 * receipt, or names the existing program when title+version already exist for
 * the business (duplicate guard — never creates a shadow copy).
 */
export async function persistGrowthProgramBundleWith(
  db: Db,
  bundle: GrowthProgramBundle,
): Promise<GrowthProgramPersistenceReceipt> {
  const existing = await findExistingGrowthProgram(db, {
    workspaceId: bundle.program.workspaceId,
    businessId: bundle.program.businessId,
    title: bundle.program.title,
    version: bundle.program.version,
  });
  if (existing) {
    return {
      status: "existing",
      programId: existing.id,
      workspaceId: existing.workspaceId,
      businessId: existing.businessId,
      title: existing.title,
      version: existing.version,
      insertedRows: 0,
      statements: 0,
    };
  }

  const statements = growthProgramInsertStatements(db, bundle);
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  const insertedRows =
    1 + bundle.sources.length + bundle.commitments.length + bundle.constraints.length + bundle.milestones.length;
  return {
    status: "created",
    programId: bundle.program.id,
    workspaceId: bundle.program.workspaceId,
    businessId: bundle.program.businessId,
    title: bundle.program.title,
    version: bundle.program.version,
    insertedRows,
    statements: statements.length,
  };
}

/** Production entry point (uses the workspace D1 binding). */
export async function persistGrowthProgramBundle(bundle: GrowthProgramBundle) {
  return persistGrowthProgramBundleWith(getDb(), bundle);
}
