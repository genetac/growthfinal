/*
 * Canonical local event staging and local outbox helper.
 *
 * Events are append-only browser staging records. They are not a job queue and
 * they are not the future server ledger. Phase B will upload these records to
 * the canonical backend with the same idempotency keys.
 */
import { createCanonicalRecord, validateCanonicalRecord } from './contracts/canonical-contracts.js';
import { normalizeEventType, validateEventType } from './events/event-registry.js';

const EVENTS_KEY = 'mapsSeoUnifiedEvents';
const OUTBOX_KEY = 'mapsSeoOutboxMessages';

async function getEvents() {
  const stored = await chrome.storage.local.get(EVENTS_KEY);
  return Array.isArray(stored[EVENTS_KEY]) ? stored[EVENTS_KEY] : [];
}

async function saveEvents(events) {
  await chrome.storage.local.set({ [EVENTS_KEY]: events });
}

export async function addEvent(eventType, {
  leadId = '',
  userId = '',
  entityType = 'Lead',
  entityId = '',
  payload = {},
  idempotencyKey = ''
} = {}) {
  const normalizedType = validateEventType(eventType);
  const events = await getEvents();
  const key = String(idempotencyKey || '').trim();
  if (key) {
    const prior = events.find((event) => String(event?.idempotencyKey || '') === key);
    if (prior) return prior;
  }
  const event = createCanonicalRecord('IntakeEvent', {
    eventType: normalizedType,
    leadId: String(leadId || ''),
    userId: String(userId || ''),
    entityType: String(entityType || 'Lead'),
    entityId: String(entityId || leadId || 'workspace'),
    payload: payload && typeof payload === 'object' ? payload : { value: payload },
    idempotencyKey: key || null,
    status: 'recorded'
  });
  const validation = validateCanonicalRecord(event, 'IntakeEvent');
  if (!validation.valid) throw new Error(`Invalid canonical event: ${validation.errors.join(' ')}`);
  events.unshift(event);
  await saveEvents(events);
  return event;
}

export async function getEventsForLead(leadId) {
  const events = await getEvents();
  return events.filter((event) => String(event?.leadId || '') === String(leadId || ''));
}

async function getOutboxMessages() {
  const stored = await chrome.storage.local.get(OUTBOX_KEY);
  return Array.isArray(stored[OUTBOX_KEY]) ? stored[OUTBOX_KEY] : [];
}

async function saveOutbox(messages) {
  await chrome.storage.local.set({ [OUTBOX_KEY]: messages });
}

export async function addOutboxMessage({ leadId = '', channel = '', recipient = '', threadId = '', templateId = '', subject = '', body = '', status = 'queued', meta = {} } = {}) {
  const message = createCanonicalRecord('OutboxMessage', {
    leadId: String(leadId || ''),
    channel: String(channel || ''),
    recipient: String(recipient || ''),
    threadId: String(threadId || ''),
    templateId: String(templateId || ''),
    subject: String(subject || ''),
    body: String(body || ''),
    status: String(status || 'queued'),
    meta: meta && typeof meta === 'object' ? meta : {}
  });
  const validation = validateCanonicalRecord(message, 'OutboxMessage');
  if (!validation.valid) throw new Error(`Invalid canonical outbox message: ${validation.errors.join(' ')}`);
  const messages = await getOutboxMessages();
  messages.unshift(message);
  await saveOutbox(messages);
  return message;
}

export async function getOutboxForLead(leadId) {
  const messages = await getOutboxMessages();
  return messages.filter((message) => String(message?.leadId || '') === String(leadId || ''));
}

export { normalizeEventType };
