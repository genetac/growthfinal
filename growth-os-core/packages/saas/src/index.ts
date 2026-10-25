export interface TenantContext { tenantId: string; userId: string; role: 'Admin' | 'Member' | 'Viewer'; }
export interface TenantScopedQuery { tenantId: string; }
export interface WorkerJob<T = unknown> { id: string; tenantId: string; kind: string; payload: T; attempts: number; status: 'queued' | 'running' | 'completed' | 'failed'; }
export interface BillingPlan { id: 'starter' | 'pro' | 'agency' | 'enterprise'; monthlyPriceEur: number | null; businessLimit: number | null; userLimit: number | null; }
export interface CrmAdapter { pushLead(tenantId: string, leadId: string): Promise<{ externalId: string }>; }
