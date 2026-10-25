/*
 * ESM audit-ledger helper.
 *
 * The classic MV3 worker uses phase-a2-runtime.js until its legacy boundaries
 * are separated. This module is the reusable ESM counterpart for side-panel,
 * importer, and future web-shared code. Both paths redact credentials before
 * any local record is written.
 */
import { addEvent } from './event-bus.js';
import { createCanonicalRecord, validateCanonicalRecord } from './contracts/canonical-contracts.js';
import { EVENT_TYPES } from './events/event-registry.js';

export const AUDIT_LEDGER_KEY = 'mapsSeoAuditLedgerV9564';
export const MAX_AUDIT_EVENTS = 1200;
const SECRET_KEY = /(?:api[_-]?key|password|secret|token|authorization|cookie|credential|private[_-]?key|access[_-]?key|refresh[_-]?token|bearer|key)$/i;
const SECRET_TEXT = /(?:\bBearer\s+[A-Za-z0-9._~+\/-]+|\bsk-[A-Za-z0-9_-]{8,}|\bAIza[A-Za-z0-9_-]{12,}|\bsb_publishable_[A-Za-z0-9_-]{8,})/g;

export function redactAuditDetails(value, depth = 0) {
  if (depth > 12) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.map((entry) => redactAuditDetails(entry, depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, SECRET_KEY.test(key) ? '[REDACTED]' : redactAuditDetails(entry, depth + 1)]));
  return typeof value === 'string' ? value.replace(SECRET_TEXT, '[REDACTED]') : value;
}

export function createRedactedAuditEvent(action, details = {}, { actor = 'operator', actorType = 'operator', leadId = '', entityType = 'Workspace', entityId = 'workspace', idempotencyKey = '' } = {}) {
  const record = createCanonicalRecord('AuditEvent', {
    action: String(action || '').slice(0, 160),
    actor: String(actor || 'operator').slice(0, 160),
    actorType: String(actorType || 'operator').slice(0, 80),
    leadId: String(leadId || '').slice(0, 240),
    entityType: String(entityType || 'Workspace').slice(0, 80),
    entityId: String(entityId || leadId || 'workspace').slice(0, 240),
    idempotencyKey: String(idempotencyKey || '').slice(0, 300) || null,
    details: redactAuditDetails(details),
    status: 'recorded'
  }, { source: { system: 'extension', component: 'esm-audit-ledger' } });
  const validation = validateCanonicalRecord(record, 'AuditEvent');
  if (!validation.valid) throw new Error(`Invalid audit event: ${validation.errors.join(' ')}`);
  return record;
}

export async function getAuditLedger() {
  const stored = await chrome.storage.local.get(AUDIT_LEDGER_KEY);
  return Array.isArray(stored[AUDIT_LEDGER_KEY]) ? stored[AUDIT_LEDGER_KEY] : [];
}

export async function logAuditEvent(action, details = {}, options = {}) {
  const event = createRedactedAuditEvent(action, details, options);
  const ledger = await getAuditLedger();
  const existing = event.idempotencyKey ? ledger.find((entry) => String(entry?.idempotencyKey || '') === event.idempotencyKey) : null;
  if (existing) return existing;
  await chrome.storage.local.set({ [AUDIT_LEDGER_KEY]: [event, ...ledger].slice(0, MAX_AUDIT_EVENTS) });
  await addEvent(EVENT_TYPES.AUDIT_RECORDED, {
    leadId: event.leadId,
    entityType: event.entityType,
    entityId: event.entityId,
    idempotencyKey: `esm-audit:${event.id}`,
    payload: { auditEventId: event.id, action: event.action, actorType: event.actorType, detailKeys: Object.keys(event.details || {}).sort(), occurredAt: event.createdAt }
  });
  return event;
}
