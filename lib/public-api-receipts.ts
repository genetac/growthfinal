import {env} from 'cloudflare:workers';
import {enqueueWebhookEvent} from './webhook-delivery';
import type {PublicWebhookEventType} from './public-api-contract';

export type ApiAuditIntent = {
  id: string; requestId: string; workspaceId: string; credentialId: string;
  businessId: string | null; actor: string; method: string; path: string;
  requiredScope: string; outcome: string; statusCode: number;
  idempotencyKey: string; requestHash: string; ipHash: string;
  userAgent: string; detail: string; createdAt: string;
};
export type ApiEventIntent = {type: PublicWebhookEventType; businessId?: string | null; data: Record<string, unknown>};

/** Response + durable audit intent are committed together. The audit sink and
 * webhook fanout may fail later without changing this response receipt. */
export async function commitApiResponse(input: {
  recordId: string; token: string; workspaceId: string; status: number;
  headers: Record<string, string>; body: string; errorCode?: string;
  audit: ApiAuditIntent; event?: ApiEventIntent;
}) {
  const at = new Date().toISOString(), guard = 'api-response:' + crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(
      SELECT 1 FROM public_api_idempotency_records WHERE id=? AND workspace_id=? AND lease_token=? AND state IN ('processing','review-needed')
    ) THEN 1 ELSE NULL END)`).bind(guard, input.recordId, input.workspaceId, input.token),
    env.DB.prepare(`UPDATE public_api_idempotency_records SET state='completed',response_status=?,response_headers_json=?,response_body=?,error_code=?,completed_at=?,updated_at=?,lease_expires_at=NULL WHERE id=? AND workspace_id=? AND lease_token=?`).bind(input.status, JSON.stringify(input.headers), input.body, input.errorCode || '', at, at, input.recordId, input.workspaceId, input.token),
    env.DB.prepare(`INSERT INTO public_api_receipt_outbox(id,workspace_id,record_id,audit_json,event_json,next_attempt_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`).bind('api-receipt:' + input.recordId, input.workspaceId, input.recordId, JSON.stringify(input.audit), input.event ? JSON.stringify(input.event) : '', at, at, at),
    env.DB.prepare('DELETE FROM research_commit_checks WHERE id=?').bind(guard),
  ]);
}

export async function processApiReceiptOutbox(limit = 25, workspaceId = '') {
  const at = new Date().toISOString();
  await env.DB.prepare(`UPDATE public_api_receipt_outbox SET state='failed',last_error='Receipt delivery exhausted after an interrupted worker. The committed API response is preserved.',lease_token='',lease_expires_at=NULL,updated_at=? WHERE state='running' AND attempts>=5 AND lease_expires_at<=? AND (?='' OR workspace_id=?)`).bind(at,at,workspaceId,workspaceId).run();
  const rows = await env.DB.prepare(`SELECT id,workspace_id,audit_json,event_json,attempts,created_at FROM public_api_receipt_outbox
    WHERE (state='pending' OR (state='running' AND lease_expires_at<=?)) AND attempts<5 AND next_attempt_at<=?
    AND (?='' OR workspace_id=?) ORDER BY next_attempt_at,id LIMIT ?`).bind(at, at, workspaceId, workspaceId, Math.min(100, Math.max(1, limit))).all<{
      id: string; workspace_id: string; audit_json: string; event_json: string; attempts: number; created_at: string;
    }>();
  let delivered = 0;
  for (const row of rows.results || []) {
    const token = crypto.randomUUID(), expiry = new Date(Date.now() + 60_000).toISOString();
    const claim = await env.DB.prepare(`UPDATE public_api_receipt_outbox SET state='running',attempts=attempts+1,lease_token=?,lease_expires_at=?,updated_at=?
      WHERE id=? AND attempts<5 AND (state='pending' OR (state='running' AND lease_expires_at<=?)) AND next_attempt_at<=? RETURNING id`).bind(token, expiry, at, row.id, at, at).all();
    if (!claim.results?.length) continue;
    try {
      const audit = JSON.parse(row.audit_json) as ApiAuditIntent;
      if (audit.workspaceId !== row.workspace_id || !audit.requestId) throw Error('Receipt scope mismatch.');
      if (row.event_json) {
        const event = JSON.parse(row.event_json) as ApiEventIntent;
        // A restart can repeat fanout safely: delivery IDs use this stable ID.
        await enqueueWebhookEvent({workspaceId: row.workspace_id, businessId: event.businessId, eventType: event.type, data: event.data, eventId: row.id, createdAt: row.created_at});
      }
      const guard = 'api-audit:' + crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM public_api_receipt_outbox WHERE id=? AND lease_token=? AND state='running') THEN 1 ELSE NULL END)`).bind(guard, row.id, token),
        env.DB.prepare(`INSERT INTO public_api_audit_events(id,request_id,workspace_id,credential_id,business_id,actor,method,path,required_scope,outcome,status_code,idempotency_key,request_hash,ip_hash,user_agent,detail,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING`).bind(audit.id, audit.requestId, audit.workspaceId, audit.credentialId, audit.businessId, audit.actor, audit.method, audit.path, audit.requiredScope, audit.outcome, audit.statusCode, audit.idempotencyKey, audit.requestHash, audit.ipHash, audit.userAgent, audit.detail, audit.createdAt),
        env.DB.prepare(`UPDATE public_api_receipt_outbox SET state='complete',last_error='',lease_token='',lease_expires_at=NULL,updated_at=? WHERE id=? AND lease_token=?`).bind(at, row.id, token),
        env.DB.prepare('DELETE FROM research_commit_checks WHERE id=?').bind(guard),
      ]);
      delivered++;
    } catch {
      const attempts = row.attempts + 1;
      await env.DB.prepare(`UPDATE public_api_receipt_outbox SET state=?,attempts=?,last_error=?,next_attempt_at=?,lease_token='',lease_expires_at=NULL,updated_at=? WHERE id=? AND lease_token=?`).bind(attempts >= 5 ? 'failed' : 'pending', attempts, 'Receipt delivery failed. The committed API response is preserved.', new Date(Date.now() + Math.min(600_000, 5_000 * 2 ** (attempts - 1))).toISOString(), at, row.id, token).run();
    }
  }
  return {delivered};
}
