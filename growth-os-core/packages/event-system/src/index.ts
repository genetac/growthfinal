import type { AuditEvent } from '../../contracts/src/index.js';
export type CanonicalEventType =
  | 'lead.captured' | 'evidence.captured' | 'evidence.bundle_locked' | 'analysis.local_completed'
  | 'final_review.requested' | 'final_review.started' | 'final_review.completed' | 'final_review.failed'
  | 'final_review.cancelled' | 'final_review.paused' | 'final_review.rejected_precondition'
  | 'approved_fact.proposed' | 'approved_fact.approved' | 'artifact.created' | 'outbox.queued'
  | 'delivery.attempted' | 'provider_query.requested' | 'provider_query.completed'
  | 'recovery_checkpoint.created' | 'audit.recorded'
  | 'workflow.queued' | 'workflow.started' | 'workflow.waiting_human' | 'workflow.succeeded'
  | 'workflow.failed' | 'workflow.cancelled' | 'workflow.rollback_requested' | 'workflow.rolled_back' | 'workflow.dead_lettered'
  | 'workflow.lease_expired' | 'outbox.acked' | 'scout.event_received'
  | 'verification.requested' | 'verification.verified' | 'verification.failed' | 'verification.inconclusive'
  | 'measurement.collecting' | 'measurement.observed' | 'measurement.insufficient_data';
export interface EventDefinition { type: CanonicalEventType | string; domain: string; description: string; }
export interface EventContext { now?: () => string; idFactory?: (prefix: string) => string; }
export declare const CANONICAL_EVENTS: Readonly<Record<string, EventDefinition>>;
export declare const LEGACY_EVENT_ALIASES: Readonly<Record<string, CanonicalEventType>>;
export declare function canonicalizeEventType(type: string): string;
export declare function createAuditEvent(type: string, actor: string, payload?: Record<string, unknown>, options?: { leadId?: string; context?: EventContext }): AuditEvent;
