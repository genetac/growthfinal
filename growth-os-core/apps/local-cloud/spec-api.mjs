import crypto from 'node:crypto';
import { analyzeLead, normalizeLead } from '../../packages/core-engine/runtime.mjs';
import { createAuditEvent } from '../../packages/event-system/runtime.mjs';

const now = () => new Date().toISOString();
const id = prefix => `${prefix}_${crypto.randomUUID()}`;
const arrays = ['findings','tasks','dossiers','contentPlans','evidenceBundles','scans','aiJobs','reviews','auditEvents'];

function ensureSnapshot(snapshot, workspaceId) {
  const base = snapshot && typeof snapshot === 'object' ? structuredClone(snapshot) : {};
  base.version = '0.6.0';
  base.workspaceId = workspaceId;
  for (const key of ['leads','intakes','projects','proposals','activities', ...arrays]) if (!Array.isArray(base[key])) base[key] = [];
  base.settings = {
    workspaceName: 'Growth Workspace', currency: 'EUR', language: 'en', defaultPrice: 1200, defaultRecurringPrice: 99,
    ...(base.settings || {})
  };
  base.updatedAt = base.updatedAt || now();
  return base;
}
function businessToCanonicalInput(item = {}) {
  return {
    id: item.id, name: item.name, address: item.address || '', phone: item.phone || '', website: item.website || '',
    rating: item.rating ?? null, reviewCount: item.reviewCount ?? null, category: item.category || '', hours: item.hours || '',
    mapsUrl: item.mapsUrl || '', _mapsKey: item._mapsKey || '', city: item.city || '', description: item.description || '',
    source: { adapter: 'mobile-pwa', originalSource: item.source || 'manual' }, sourceName: item.source || 'manual'
  };
}
function replaceByLead(snapshot, key, leadId, items) {
  snapshot[key] = [...(snapshot[key] || []).filter(item => item.leadId !== leadId && item.businessId !== leadId), ...items];
}
function appendAudit(snapshot, type, principal, payload, leadId) {
  snapshot.auditEvents = [...(snapshot.auditEvents || []), createAuditEvent(type, principal.user.id, payload, { leadId })].slice(-1200);
}
function roleName(role) { return role === 'admin' ? 'Admin' : role === 'viewer' ? 'Viewer' : 'Member'; }

export function createSpecificationApi(ctx) {
  const { json, readBody, readWorkspace, writeWorkspace, safeWorkspaceId, canAccessWorkspace, workspaceSummaries, publicUser } = ctx;
  function resolveWorkspace(principal, url, body = {}, bind = false) {
    let workspaceId = safeWorkspaceId(body.workspaceId || url.searchParams.get('workspaceId') || principal.user.workspaceId);
    if (!workspaceId && principal.user.role !== 'admin' && bind) workspaceId = `workspace_${crypto.randomUUID().replaceAll('-', '')}`;
    if (!workspaceId && principal.user.role === 'admin') workspaceId = workspaceSummaries()[0]?.id || '';
    if (!workspaceId) return { error: 'workspace_required' };
    if (!canAccessWorkspace(principal, workspaceId, bind)) return { error: 'forbidden' };
    const record = readWorkspace(workspaceId);
    return { workspaceId, record, snapshot: ensureSnapshot(record.snapshot, workspaceId) };
  }
  function save(workspaceId, currentRecord, snapshot, principal) {
    const timestamp = now();
    const record = { version: Number(currentRecord.version || 0) + 1, snapshot: { ...snapshot, version: '0.6.0', updatedAt: timestamp }, updatedAt: timestamp, updatedBy: principal.user.id };
    writeWorkspace(workspaceId, record);
    return record;
  }
  function denyWorkspace(res, cors, resolved) {
    if (resolved.error === 'forbidden') json(res, 403, { ok: false, error: 'forbidden' }, cors);
    else json(res, 400, { ok: false, error: resolved.error || 'workspace_required' }, cors);
    return true;
  }

  return async function specificationApi(req, res, url, principal, cors) {
    const businessMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)$/);
    const dossierMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/dossier$/);
    const tasksMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/tasks$/);
    const taskMatch = url.pathname.match(/^\/api\/businesses\/([^/]+)\/tasks\/([^/]+)$/);
    const scanMatch = url.pathname.match(/^\/api\/scans\/([^/]+)$/);
    const reviewMatch = url.pathname.match(/^\/api\/reviews\/([^/]+)$/);
    const reviewGenerateMatch = url.pathname.match(/^\/api\/reviews\/([^/]+)\/generate$/);
    const contentMatch = url.pathname.match(/^\/api\/content-plan\/([^/]+)$/);

    if (url.pathname === '/api/spec-alignment' && req.method === 'GET') {
      json(res, 200, { ok: true, specification: 'SPEC-USEO-2025-001', implementationVersion: '0.6.0', architecture: ['Core Engine','Chrome Extension','Dashboard','SaaS'], evidenceStates: ['measured','observed','calculated','not-measured'], role: roleName(principal.user.role), endpoints: ['/api/businesses','/api/scans','/api/ai/generate','/api/ai/jobs','/api/reviews/:businessId','/api/content-plan/:businessId','/api/competitors/analyze','/api/settings'] }, cors); return true;
    }
    if (url.pathname === '/api/businesses' && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      json(res, 200, { ok: true, businesses: resolved.snapshot.leads.map(item => normalizeLead(businessToCanonicalInput(item))), workspaceId: resolved.workspaceId }, cors); return true;
    }
    if (url.pathname === '/api/businesses' && req.method === 'POST') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body, true); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const timestamp = now();
      const item = { id: body.id || id('lead'), name: String(body.name || '').trim(), category: String(body.category || '').trim(), city: String(body.city || '').trim(), website: String(body.website || '').trim(), phone: String(body.phone || '').trim(), description: String(body.description || '').trim(), address: String(body.address || '').trim(), hours: String(body.hours || '').trim(), rating: body.rating ?? null, reviewCount: body.reviewCount ?? null, mapsUrl: String(body.mapsUrl || '').trim(), _mapsKey: String(body._mapsKey || '').trim(), source: String(body.source || 'manual'), evidenceState: 'observed', contentState: 'client-supplied', createdAt: timestamp, updatedAt: timestamp };
      if (!item.name) { json(res, 422, { ok: false, error: 'validation_failed', message: 'Business name is required.' }, cors); return true; }
      resolved.snapshot.leads.push(item); appendAudit(resolved.snapshot, 'lead.captured', principal, { name: item.name, source: item.source }, item.id);
      const record = save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
      json(res, 201, { ok: true, business: normalizeLead(businessToCanonicalInput(item)), version: record.version, workspaceId: resolved.workspaceId }, cors); return true;
    }
    if (businessMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const item = resolved.snapshot.leads.find(lead => lead.id === decodeURIComponent(businessMatch[1]));
      if (!item) { json(res, 404, { ok: false, error: 'business_not_found' }, cors); return true; }
      json(res, 200, { ok: true, business: normalizeLead(businessToCanonicalInput(item)) }, cors); return true;
    }
    if (url.pathname === '/api/scans' && req.method === 'POST') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body, true); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const business = resolved.snapshot.leads.find(item => item.id === body.businessId);
      if (!business) { json(res, 404, { ok: false, error: 'business_not_found' }, cors); return true; }
      const scan = { id: id('scan'), businessId: business.id, status: 'running', version: '0.6.0', startedAt: now() };
      resolved.snapshot.scans.push(scan);
      try {
        const result = await analyzeLead(businessToCanonicalInput(business), body.audit || {});
        scan.status = 'completed'; scan.completedAt = now(); scan.result = result;
        replaceByLead(resolved.snapshot, 'findings', business.id, result.findings);
        replaceByLead(resolved.snapshot, 'tasks', business.id, result.tasks);
        replaceByLead(resolved.snapshot, 'dossiers', business.id, [result.dossier]);
        replaceByLead(resolved.snapshot, 'contentPlans', business.id, [result.contentPlan]);
        replaceByLead(resolved.snapshot, 'evidenceBundles', business.id, [result.evidenceBundle]);
        appendAudit(resolved.snapshot, 'evidence.bundle_locked', principal, { evidenceBundleId: result.evidenceBundle.id, sha256: result.evidenceBundle.payloadSha256 }, business.id);
        appendAudit(resolved.snapshot, 'analysis.local_completed', principal, { scanId: scan.id, opportunity: result.opportunity }, business.id);
        const record = save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
        json(res, 201, { ok: true, scan, result, version: record.version }, cors); return true;
      } catch (error) {
        scan.status = 'failed'; scan.completedAt = now(); scan.error = error.message; save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
        json(res, 500, { ok: false, error: 'scan_failed', message: error.message, scan }, cors); return true;
      }
    }
    if (scanMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const scan = resolved.snapshot.scans.find(item => item.id === decodeURIComponent(scanMatch[1]));
      if (!scan) { json(res, 404, { ok: false, error: 'scan_not_found' }, cors); return true; }
      json(res, 200, { ok: true, scan }, cors); return true;
    }
    if (dossierMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const leadId = decodeURIComponent(dossierMatch[1]); const dossier = [...resolved.snapshot.dossiers].reverse().find(item => item.leadId === leadId);
      if (!dossier) { json(res, 404, { ok: false, error: 'dossier_not_found', message: 'Run a local analysis first.' }, cors); return true; }
      json(res, 200, { ok: true, dossier }, cors); return true;
    }
    if (tasksMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      json(res, 200, { ok: true, tasks: resolved.snapshot.tasks.filter(item => item.leadId === decodeURIComponent(tasksMatch[1])) }, cors); return true;
    }
    if (taskMatch && req.method === 'PATCH') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const [leadId, taskId] = [decodeURIComponent(taskMatch[1]), decodeURIComponent(taskMatch[2])];
      const task = resolved.snapshot.tasks.find(item => item.id === taskId && item.leadId === leadId);
      if (!task) { json(res, 404, { ok: false, error: 'task_not_found' }, cors); return true; }
      const allowed = new Set(['pending','in-progress','completed','skipped']);
      if (body.status && !allowed.has(body.status)) { json(res, 422, { ok: false, error: 'invalid_task_status' }, cors); return true; }
      if (body.status) task.status = body.status; if (typeof body.assignee === 'string') task.assignee = body.assignee.slice(0, 160); task.updatedAt = now();
      appendAudit(resolved.snapshot, 'task.updated', principal, { taskId, status: task.status }, leadId); const record = save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
      json(res, 200, { ok: true, task, version: record.version }, cors); return true;
    }
    if (url.pathname === '/api/ai/generate' && req.method === 'POST') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const job = { id: id('ai_job'), businessId: String(body.businessId || ''), route: String(body.route || 'unspecified'), status: 'paused', provider: 'not-configured', model: '', error: 'No verified AI provider is configured in the local inspection adapter.', createdAt: now(), updatedAt: now() };
      resolved.snapshot.aiJobs.push(job); appendAudit(resolved.snapshot, 'final_review.paused', principal, { jobId: job.id, reason: job.error }, job.businessId || undefined); save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
      json(res, 202, { ok: true, job, evidenceBoundary: 'Queued/paused does not mean a provider call occurred.' }, cors); return true;
    }
    if (url.pathname === '/api/ai/jobs' && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      json(res, 200, { ok: true, jobs: resolved.snapshot.aiJobs }, cors); return true;
    }
    if (reviewGenerateMatch && req.method === 'POST') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const businessId = decodeURIComponent(reviewGenerateMatch[1]); appendAudit(resolved.snapshot, 'final_review.rejected_precondition', principal, { reason: 'No verified AI provider configured.' }, businessId); save(resolved.workspaceId, resolved.record, resolved.snapshot, principal);
      json(res, 409, { ok: false, error: 'provider_not_configured', message: 'Configure and verify an AI provider before generating a Final AI Client Review.' }, cors); return true;
    }
    if (reviewMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const review = [...resolved.snapshot.reviews].reverse().find(item => item.businessId === decodeURIComponent(reviewMatch[1]));
      if (!review) { json(res, 404, { ok: false, error: 'review_not_found' }, cors); return true; }
      json(res, 200, { ok: true, review }, cors); return true;
    }
    if (contentMatch && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const plan = [...resolved.snapshot.contentPlans].reverse().find(item => item.leadId === decodeURIComponent(contentMatch[1]));
      if (!plan) { json(res, 404, { ok: false, error: 'content_plan_not_found', message: 'Run a local analysis first.' }, cors); return true; }
      json(res, 200, { ok: true, contentPlan: plan }, cors); return true;
    }
    if (url.pathname === '/api/competitors/analyze' && req.method === 'POST') {
      const body = await readBody(req); const target = Number(body.targetSeoScore); const competitor = Number(body.competitorSeoScore);
      if (!Number.isFinite(target) || !Number.isFinite(competitor)) { json(res, 200, { ok: true, evidenceState: 'not-measured', gap: null, message: 'Provide source-backed target and competitor SEO scores.' }, cors); return true; }
      json(res, 200, { ok: true, evidenceState: 'calculated', targetSeoScore: target, competitorSeoScore: competitor, gap: Math.min(100, Math.max(0, Math.round((competitor - target) * 1.5))), formulaVersion: 'SPEC-6.4-v1' }, cors); return true;
    }
    if (url.pathname === '/api/settings' && req.method === 'GET') {
      const resolved = resolveWorkspace(principal, url); if (resolved.error) return denyWorkspace(res, cors, resolved);
      json(res, 200, { ok: true, settings: resolved.snapshot.settings }, cors); return true;
    }
    if (url.pathname === '/api/settings' && req.method === 'PUT') {
      const body = await readBody(req); const resolved = resolveWorkspace(principal, url, body); if (resolved.error) return denyWorkspace(res, cors, resolved);
      const allowed = ['workspaceName','currency','language','defaultPrice','defaultRecurringPrice'];
      for (const key of allowed) if (body[key] !== undefined) resolved.snapshot.settings[key] = body[key];
      const record = save(resolved.workspaceId, resolved.record, resolved.snapshot, principal); json(res, 200, { ok: true, settings: resolved.snapshot.settings, version: record.version }, cors); return true;
    }
    return false;
  };
}
