import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { businesses, evidenceClaims, findings, scans, researchCommitChecks, usageEvents, workspaces, operationReservations, engineOutbox } from "@/db/schema";
import { evidenceClaimInsertStatements } from "./canonical-evidence";
import {currentUsagePeriodStart} from './entitlements';

type Db = ReturnType<typeof getDb>;
type ScanRow = typeof scans.$inferInsert;
type EvidenceClaimRow = typeof evidenceClaims.$inferInsert;
type FindingRow = typeof findings.$inferInsert;

export type ScanCompletionInput = {
  settlement?: { workspaceId:string;source:string;cost:number;reservationId:string;leaseToken:string;derivation:unknown };
  jobGuard?: { jobId: string; leaseToken: string };
  scan: ScanRow;
  claimRows: EvidenceClaimRow[];
  findingRows: FindingRow[];
  businessUpdate: {
    businessId: string;
    status: string;
    visibilityScore: number;
    websiteScore: number;
    localScore: number;
    authorityScore: number;
    updatedAt: string;
  };
};

/**
 * Atomic scan completion for runScan.
 *
 * The scan row, its canonical evidence claims, the measured findings and the
 * business status transition previously wrote as four independent awaited
 * statements with no transaction. A failure of the evidence insert (e.g. the
 * D1 bound-parameter ceiling) left a lying status='complete' scan with zero
 * evidence and an unscanned business.
 *
 * D1 batches are atomic (workerd executes them as one transaction), so the
 * whole terminal write-set commits together or not at all. Evidence claim
 * statements keep the per-statement bound-parameter chunking from
 * lib/canonical-evidence.ts.
 *
 * rebuildBusinessDigitalTwin intentionally stays OUTSIDE the batch: it
 * interleaves reads with its own writes (not expressible as one pre-built
 * statement list) and is idempotent/re-derivable from committed evidence, so
 * a failure after the batch leaves consistent data, never a lying scan.
 */
export async function persistScanCompletion(db: Db, input: ScanCompletionInput) {
  if(input.scan.businessId!==input.businessUpdate.businessId)throw Error('Scan and business settlement scope differ.');
  if(input.settlement&&(!Number.isFinite(input.settlement.cost)||input.settlement.cost<0))throw Error('Invalid scan cost.');
  // Heterogeneous drizzle builder array; d1 batch executes all statements as
  // one atomic transaction (the cast only satisfies drizzle's tuple typing).
  const statements: Promise<unknown>[] = [
    ...(input.jobGuard ? [db.insert(researchCommitChecks).values({ id: input.jobGuard.jobId, allowed: sql`
      CASE WHEN EXISTS(SELECT 1 FROM research_jobs j JOIN research_requests r ON r.id=j.request_id
        WHERE j.id=${input.jobGuard.jobId} AND j.lease_token=${input.jobGuard.leaseToken} AND j.status='running'
        AND r.identity_state='confirmed' AND r.revision=j.revision AND r.selected_business_id=j.business_id)
      THEN 1 ELSE NULL END` }).onConflictDoUpdate({ target: researchCommitChecks.id, set: { allowed: sql`excluded.allowed` } })] : []),
    ...(input.settlement ? [db.insert(researchCommitChecks).values({id:`quota:${input.scan.id}`,allowed:sql`CASE WHEN EXISTS(SELECT 1 FROM operation_reservations r JOIN businesses b ON b.id=r.business_id AND b.workspace_id=r.workspace_id WHERE r.id=${input.settlement.reservationId} AND r.lease_token=${input.settlement.leaseToken} AND r.workspace_id=${input.settlement.workspaceId} AND r.business_id=${input.businessUpdate.businessId} AND r.meter='scan' AND r.operation_key=${String(input.scan.id)} AND r.quantity=1 AND r.period_start=${currentUsagePeriodStart()} AND r.state='reserved' AND r.expires_at>${new Date().toISOString()}) THEN 1 ELSE NULL END`}).onConflictDoUpdate({target:researchCommitChecks.id,set:{allowed:sql`excluded.allowed`}})] : []),
    db.insert(scans).values(input.scan),
    ...evidenceClaimInsertStatements(db, input.claimRows),
    ...(input.findingRows.length
      ? [db.insert(findings).values(input.findingRows)]
      : []),
    db
      .update(businesses)
      .set({
        status: input.businessUpdate.status,
        visibilityScore: input.businessUpdate.visibilityScore,
        websiteScore: input.businessUpdate.websiteScore,
        localScore: input.businessUpdate.localScore,
        authorityScore: input.businessUpdate.authorityScore,
        updatedAt: input.businessUpdate.updatedAt,
      })
      .where(eq(businesses.id, input.businessUpdate.businessId)),
  ];
  if(input.settlement) {
    const settlement=input.settlement,timestamp=new Date().toISOString();
    statements.push(
      db.insert(usageEvents).values({id:`usage_scan_${input.scan.id}`,workspaceId:settlement.workspaceId,businessId:input.businessUpdate.businessId,meter:'scan',referenceId:String(input.scan.id),quantity:1,unitCost:settlement.cost,totalCost:settlement.cost,source:settlement.source}).onConflictDoNothing(),
      db.update(workspaces).set({scanCredits:sql`MAX(0, ${workspaces.scanCredits}-1)`,updatedAt:timestamp}).where(eq(workspaces.id,settlement.workspaceId)),
      db.update(operationReservations).set({state:'settled',actualCost:settlement.cost,updatedAt:timestamp}).where(and(eq(operationReservations.id,settlement.reservationId),eq(operationReservations.leaseToken,settlement.leaseToken))),
      db.insert(engineOutbox).values({id:`scan-derived:${input.scan.id}`,workspaceId:settlement.workspaceId,businessId:input.businessUpdate.businessId,kind:'scan-derived',payloadJson:JSON.stringify(settlement.derivation),state:'pending',nextAttemptAt:timestamp,updatedAt:timestamp}).onConflictDoNothing(),
    );
  }
  await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
  return statements.length;
}
