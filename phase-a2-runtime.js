/*
 * Phase A.2 classic worker bridge — reliability, recovery, diagnostics,
 * budget accounting, and deterministic local export manifests.
 *
 * This remains dependency-free because background.js is still a classic MV3
 * worker. The ESM/server split follows after the legacy worker boundary has
 * been mapped. No secrets are included in audit records, checkpoints, or
 * export manifests.
 */
(() => {
  const A1 = globalThis.MapsSeoPhaseA1;
  if (!A1) throw new Error('Phase A.2 requires the Phase A.1 runtime bridge.');

  const VERSION = '1.0.1';
  const AUDIT_LEDGER_KEY = 'mapsSeoAuditLedgerV9564';
  const CHECKPOINTS_KEY = 'mapsSeoRecoveryCheckpointsV9564';
  const AI_BUDGET_POLICY_KEY = 'mapsSeoAiBudgetPolicyV9564';
  const AI_USAGE_LEDGER_KEY = 'mapsSeoAiUsageLedgerV9564';
  const EXPORT_MANIFEST_KEY = 'mapsSeoCanonicalExportManifestV9564';
  const MAX_AUDIT_EVENTS = 1200;
  const MAX_CHECKPOINTS = 5;
  const MAX_CHECKPOINT_BYTES = 8 * 1024 * 1024;
  const SECRET_KEY = /(?:api[_-]?key|password|secret|token|authorization|cookie|credential|private[_-]?key|access[_-]?key|refresh[_-]?token|bearer|key)$/i;
  const SECRET_TEXT = /(?:\bBearer\s+[A-Za-z0-9._~+\/-]+|\bsk-[A-Za-z0-9_-]{8,}|\bAIza[A-Za-z0-9_-]{12,}|\bsb_publishable_[A-Za-z0-9_-]{8,})/g;
  const object = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

  function deepClone(value) {
    return value === undefined ? undefined : value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }

  async function sha256Hex(value) {
    const source = typeof value === 'string' ? value : stableStringify(value);
    if (!globalThis.crypto?.subtle) throw new Error('Secure SHA-256 is unavailable. This operation was not performed.');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function redactText(value) {
    return String(value || '').replace(SECRET_TEXT, '[REDACTED]');
  }

  function redactSensitive(value, depth = 0) {
    if (depth > 12) return '[TRUNCATED]';
    if (Array.isArray(value)) return value.map((entry) => redactSensitive(entry, depth + 1));
    if (object(value)) {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
        key,
        SECRET_KEY.test(key) ? '[REDACTED]' : redactSensitive(entry, depth + 1)
      ]));
    }
    if (typeof value === 'string') return redactText(value);
    return value;
  }

  function isoNow(value = Date.now()) {
    return new Date(Number(value) || Date.now()).toISOString();
  }

  function createAuditEvent(action, details = {}, context = {}) {
    const now = context.occurredAt || isoNow();
    return {
      id: A1.generateUUID(),
      type: 'AuditEvent',
      contractVersion: A1.CONTRACT_VERSION,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      source: { system: 'extension', component: 'phase-a2-reliability' },
      status: 'recorded',
      action: String(action || 'unknown').slice(0, 160),
      actor: String(context.actor || 'operator').slice(0, 160),
      actorType: String(context.actorType || 'operator').slice(0, 80),
      entityType: String(context.entityType || 'Workspace').slice(0, 80),
      entityId: String(context.entityId || context.leadId || 'workspace').slice(0, 240),
      leadId: String(context.leadId || '').slice(0, 240),
      idempotencyKey: String(context.idempotencyKey || '').slice(0, 300) || null,
      details: redactSensitive(details)
    };
  }

  function redactCheckpointPayload(value) {
    return redactSensitive(deepClone(value));
  }

  function checkpointPayloadEntries(payload = {}) {
    const entries = {};
    for (const key of Object.keys(payload || {}).sort()) {
      const serialized = stableStringify(payload[key]);
      entries[key] = { bytes: new TextEncoder().encode(serialized).byteLength, serialized };
    }
    return entries;
  }

  function checkpointContentSummary(payload = {}) {
    const state = object(payload?.scanState) ? payload.scanState : {};
    const results = Array.isArray(state?.results) ? state.results : [];
    const jobs = Array.isArray(payload?.aiJobs) ? payload.aiJobs : [];
    const events = Array.isArray(payload?.mapsSeoUnifiedEvents) ? payload.mapsSeoUnifiedEvents : [];
    const approvedFacts = Array.isArray(payload?.reusableMemoryV78) ? payload.reusableMemoryV78 : [];
    const capturedLeads = results.filter((item) => object(item) && Boolean(String(item?.name || item?._mapsKey || item?.mapsUrl || item?.address || '').trim()));
    const lockedEvidenceBundles = capturedLeads.filter((item) => item?.clientVisibilityReview?.evidenceBundle?.status === 'locked' && /^[a-f0-9]{64}$/i.test(String(item?.clientVisibilityReview?.evidenceBundle?.payloadSha256 || '')));
    const finalReviewJobs = jobs.filter((job) => {
      const type = String(job?.type || job?.jobType || '').toLowerCase();
      return type.includes('client-review') || type.includes('final_review') || type.includes('final-review') || type.includes('visibility-review');
    });
    const populatedSourceKeys = Object.keys(payload || {}).sort().filter((key) => {
      const value = payload[key];
      if (value == null) return false;
      if (Array.isArray(value)) return value.length > 0;
      if (!object(value)) return String(value).trim().length > 0;
      if (key === 'scanState') return capturedLeads.length > 0 || Boolean(state?.status && state.status !== 'idle') || (Array.isArray(state?.queue) && state.queue.length > 0);
      return Object.keys(value).length > 0;
    });
    return {
      capturedLeadCount: capturedLeads.length,
      lockedEvidenceBundleCount: lockedEvidenceBundles.length,
      finalReviewJobCount: finalReviewJobs.length,
      canonicalEventCount: events.length,
      approvedFactCount: approvedFacts.length,
      populatedSourceKeys,
      hasCapturedScan: capturedLeads.length > 0,
      hasRestorableOperationalData: capturedLeads.length > 0 || finalReviewJobs.length > 0 || approvedFacts.length > 0 || events.length > 0
    };
  }

  async function buildRecoveryCheckpoint({ payload = {}, reason = 'manual recovery checkpoint', label = '', extensionVersion = '', now = Date.now() } = {}) {
    if (!object(payload)) throw new Error('Recovery checkpoint payload must be a keyed local-state object.');
    const safePayload = redactCheckpointPayload(payload);
    const entries = checkpointPayloadEntries(safePayload);
    const manifestEntries = {};
    for (const [key, entry] of Object.entries(entries)) {
      manifestEntries[key] = { bytes: entry.bytes, sha256: await sha256Hex(entry.serialized) };
    }
    const canonicalPayload = stableStringify(safePayload);
    const serializedPayloadBytes = new TextEncoder().encode(canonicalPayload).byteLength;
    const bytes = Object.values(manifestEntries).reduce((total, entry) => total + Number(entry.bytes || 0), 0);
    if (serializedPayloadBytes > MAX_CHECKPOINT_BYTES) {
      throw new Error(`Checkpoint payload is ${(serializedPayloadBytes / 1024 / 1024).toFixed(1)} MB, above the ${(MAX_CHECKPOINT_BYTES / 1024 / 1024).toFixed(0)} MB local safety limit. Export or reduce retained local history before creating a checkpoint.`);
    }
    const createdAt = isoNow(now);
    const checkpoint = {
      id: A1.generateUUID(),
      type: 'RecoveryCheckpoint',
      contractVersion: A1.CONTRACT_VERSION,
      schemaVersion: 1,
      createdAt,
      updatedAt: createdAt,
      source: { system: 'extension', component: 'phase-a2-reliability' },
      status: 'created',
      checkpointType: 'local-extension-state',
      checkpointVersion: VERSION,
      label: String(label || '').trim().slice(0, 160) || 'Manual local checkpoint',
      reason: String(reason || '').trim().slice(0, 200) || 'manual recovery checkpoint',
      extensionVersion: String(extensionVersion || ''),
      payload,
      manifest: {
        format: 'maps-seo-local-recovery-v1',
        createdAt,
        payloadBytes: bytes,
        serializedPayloadBytes,
        payloadSha256: await sha256Hex(canonicalPayload),
        sourceKeys: Object.keys(safePayload).sort(),
        populatedSourceKeys: checkpointContentSummary(safePayload).populatedSourceKeys,
        contentSummary: checkpointContentSummary(safePayload),
        entries: manifestEntries
      }
    };
    checkpoint.payload = safePayload;
    const verification = await verifyRecoveryCheckpoint(checkpoint);
    checkpoint.status = verification.valid ? 'verified' : 'invalid';
    checkpoint.verifiedAt = isoNow();
    checkpoint.verification = { valid: verification.valid, errors: verification.errors };
    checkpoint.updatedAt = checkpoint.verifiedAt;
    return checkpoint;
  }

  async function verifyRecoveryCheckpoint(checkpoint = {}) {
    const errors = [];
    if (!object(checkpoint) || checkpoint.type !== 'RecoveryCheckpoint') errors.push('Checkpoint record type is invalid.');
    if (!object(checkpoint.manifest) || !object(checkpoint.payload)) errors.push('Checkpoint payload or manifest is missing.');
    if (!checkpoint.id || !checkpoint.createdAt || !checkpoint.checkpointType) errors.push('Checkpoint identity is incomplete.');
    if (errors.length) return { valid: false, errors, checkedAt: isoNow() };
    const expected = checkpoint.manifest;
    const sourceKeys = Object.keys(checkpoint.payload).sort();
    if (stableStringify(sourceKeys) !== stableStringify([...(expected.sourceKeys || [])].sort())) errors.push('Checkpoint source key list does not match its manifest.');
    const entries = checkpointPayloadEntries(checkpoint.payload);
    let bytes = 0;
    for (const [key, entry] of Object.entries(entries)) {
      bytes += entry.bytes;
      const declared = expected.entries?.[key];
      if (!declared) { errors.push(`Checkpoint manifest is missing ${key}.`); continue; }
      if (Number(declared.bytes) !== entry.bytes) errors.push(`Checkpoint byte count changed for ${key}.`);
      const digest = await sha256Hex(entry.serialized);
      if (String(declared.sha256 || '') !== digest) errors.push(`Checkpoint hash changed for ${key}.`);
    }
    if (Number(expected.payloadBytes) !== bytes) errors.push('Checkpoint payload byte count changed.');
    const digest = await sha256Hex(stableStringify(checkpoint.payload));
    if (String(expected.payloadSha256 || '') !== digest) errors.push('Checkpoint payload hash changed.');
    const contentSummary = checkpointContentSummary(checkpoint.payload);
    if (expected.contentSummary && stableStringify(expected.contentSummary) !== stableStringify(contentSummary)) errors.push('Checkpoint content summary changed.');
    return { valid: errors.length === 0, errors, checkedAt: isoNow(), payloadBytes: bytes, sourceKeys, contentSummary };
  }

  async function buildExportManifest({ payload = {}, extensionVersion = '', exportedAt = isoNow(), contractVersion = A1.CONTRACT_VERSION } = {}) {
    if (!object(payload)) throw new Error('Export payload must be a keyed object.');
    const safePayload = redactSensitive(deepClone(payload));
    const entries = checkpointPayloadEntries(safePayload);
    const manifestEntries = {};
    for (const [key, entry] of Object.entries(entries)) manifestEntries[key] = { bytes: entry.bytes, sha256: await sha256Hex(entry.serialized) };
    const serial = stableStringify(safePayload);
    return {
      format: 'maps-seo-canonical-export-manifest-v1',
      contractVersion,
      extensionVersion: String(extensionVersion || ''),
      exportedAt,
      sourceKeys: Object.keys(safePayload).sort(),
      payloadBytes: new TextEncoder().encode(serial).byteLength,
      payloadSha256: await sha256Hex(serial),
      entries: manifestEntries
    };
  }

  function diffExportManifests(left = {}, right = {}) {
    const keys = new Set([...(left.sourceKeys || []), ...(right.sourceKeys || [])]);
    const changed = [];
    const added = [];
    const removed = [];
    for (const key of [...keys].sort()) {
      const a = left.entries?.[key]; const b = right.entries?.[key];
      if (!a && b) added.push(key);
      else if (a && !b) removed.push(key);
      else if (String(a?.sha256 || '') !== String(b?.sha256 || '') || Number(a?.bytes || 0) !== Number(b?.bytes || 0)) changed.push(key);
    }
    return { same: !changed.length && !added.length && !removed.length && String(left.payloadSha256 || '') === String(right.payloadSha256 || ''), changed, added, removed };
  }

  function dateKey(epoch = Date.now()) {
    return new Date(Number(epoch) || Date.now()).toISOString().slice(0, 10);
  }

  function normalizeBudgetPolicy(input = {}) {
    return {
      version: VERSION,
      batchReviewEnabled: input.batchReviewEnabled === true,
      dailyRequestLimit: Math.max(0, Math.floor(Number(input.dailyRequestLimit || 0))),
      dailyTokenLimit: Math.max(0, Math.floor(Number(input.dailyTokenLimit || 0))),
      dailyCostLimit: Math.max(0, Number(input.dailyCostLimit || 0)),
      inputCostPerMillion: Math.max(0, Number(input.inputCostPerMillion || 0)),
      outputCostPerMillion: Math.max(0, Number(input.outputCostPerMillion || 0)),
      currency: /^[A-Z]{3}$/.test(String(input.currency || '').toUpperCase()) ? String(input.currency).toUpperCase() : 'USD',
      updatedAt: Number(input.updatedAt || Date.now()) || Date.now()
    };
  }

  function summarizeAiUsage(entries = [], epoch = Date.now()) {
    const target = dateKey(epoch);
    const current = (Array.isArray(entries) ? entries : []).filter((entry) => dateKey(entry?.at || 0) === target);
    return current.reduce((summary, entry) => ({
      date: target,
      requests: summary.requests + 1,
      actualTokens: summary.actualTokens + Math.max(0, Number(entry?.actualTokens || 0)),
      estimatedTokens: summary.estimatedTokens + Math.max(0, Number(entry?.estimatedTokens || 0)),
      actualCost: summary.actualCost + Math.max(0, Number(entry?.actualCost || 0)),
      estimatedCost: summary.estimatedCost + Math.max(0, Number(entry?.estimatedCost || 0)),
      notReported: summary.notReported + (entry?.usageSource === 'provider-not-reported' ? 1 : 0)
    }), { date: target, requests: 0, actualTokens: 0, estimatedTokens: 0, actualCost: 0, estimatedCost: 0, notReported: 0 });
  }

  function canStartBatchReview({ policy = {}, usage = {}, requestedRequests = 0 } = {}) {
    const normalized = normalizeBudgetPolicy(policy);
    const requested = Math.max(0, Math.floor(Number(requestedRequests || 0)));
    if (!normalized.batchReviewEnabled) return { allowed: false, code: 'batch_review_budget_not_enabled', message: 'Batch Review all is disabled until you explicitly enable it and set a daily request limit.' };
    if (normalized.dailyRequestLimit < 1) return { allowed: false, code: 'daily_request_limit_missing', message: 'Set a daily Final AI Review request limit before using Review all.' };
    const used = Math.max(0, Number(usage.requests || 0));
    if (used + requested > normalized.dailyRequestLimit) return { allowed: false, code: 'daily_request_limit_exceeded', message: `Review all would use ${requested} request${requested === 1 ? '' : 's'}, but only ${Math.max(0, normalized.dailyRequestLimit - used)} remain in today’s configured limit.` };
    return { allowed: true, code: 'allowed', message: `${requested} review request${requested === 1 ? '' : 's'} fit within today’s configured limit.`, remainingAfter: normalized.dailyRequestLimit - used - requested };
  }

  function estimateUsageFromText({ inputChars = 0, outputChars = 0, policy = {}, provider = '', model = '' } = {}) {
    const normalized = normalizeBudgetPolicy(policy);
    const estimatedInputTokens = Math.max(0, Math.ceil(Number(inputChars || 0) / 4));
    const estimatedOutputTokens = Math.max(0, Math.ceil(Number(outputChars || 0) / 4));
    const estimatedTokens = estimatedInputTokens + estimatedOutputTokens;
    const estimatedCost = ((estimatedInputTokens / 1_000_000) * normalized.inputCostPerMillion) + ((estimatedOutputTokens / 1_000_000) * normalized.outputCostPerMillion);
    return {
      at: Date.now(), provider: String(provider || ''), model: String(model || ''),
      usageSource: 'estimated-from-request-and-result-size',
      actualTokens: 0, actualCost: 0,
      estimatedInputTokens, estimatedOutputTokens, estimatedTokens,
      estimatedCost: Number.isFinite(estimatedCost) && estimatedCost > 0 ? Number(estimatedCost.toFixed(8)) : 0
    };
  }

  function isFinalReviewJob(job = {}) {
    const type = String(job?.type || job?.jobType || '').toLowerCase();
    return type.includes('client-review') || type.includes('final_review') || type.includes('final-review') || type.includes('visibility-review');
  }

  function diagnosticCheck(id, label, status, detail, required = false, meta = {}) {
    return { id, label, status, detail, required: Boolean(required), meta };
  }

  function diagnostics({ state = {}, jobs = [], auditEvents = [], checkpoints = [], checkpointVerification = null, aiSettings = {}, places = {}, migrations = [], online = true, contractVersion = A1.CONTRACT_VERSION, now = Date.now(), serviceWorkerControllerIds = [] } = {}) {
    const checks = [];
    const results = Array.isArray(state?.results) ? state.results : null;
    const jobList = Array.isArray(jobs) ? jobs : null;
    const auditList = Array.isArray(auditEvents) ? auditEvents : null;
    checks.push(diagnosticCheck('storage_integrity', 'Storage integrity', results && jobList && auditList ? 'pass' : 'fail', results && jobList && auditList ? 'Local state, job list, and audit ledger are structurally readable.' : 'One or more local records are missing or malformed.', true));

    const canonicalEvents = Array.isArray(state?.canonicalEvents) ? state.canonicalEvents : null;
    const contractLooksValid = String(contractVersion || '') === String(A1.CONTRACT_VERSION || '');
    checks.push(diagnosticCheck('canonical_contract', 'Canonical contract', contractLooksValid ? 'pass' : 'fail', contractLooksValid ? `Contract ${A1.CONTRACT_VERSION} is loaded by the reliability runtime.` : 'The active contract version does not match the frozen baseline.', true));

    const capturedLeads = (results || []).filter((item) => object(item) && Boolean(String(item?.name || item?._mapsKey || item?.mapsUrl || item?.address || '').trim()));
    const captureStatus = !results ? 'fail' : capturedLeads.length ? 'pass' : 'not_run';
    const captureDetail = !results
      ? 'Scan results cannot be read from local staging.'
      : capturedLeads.length
        ? `${capturedLeads.length} captured lead${capturedLeads.length === 1 ? '' : 's'} are available in local staging.`
        : 'No captured lead or scan evidence exists yet. Health cannot be green before the first scan.';
    checks.push(diagnosticCheck('captured_evidence', 'Captured scan evidence', captureStatus, captureDetail, true, { capturedLeadCount: capturedLeads.length }));

    const reviewJobs = (jobList || []).filter(isFinalReviewJob);
    const staleRunning = reviewJobs.filter((job) => String(job?.status || '') === 'running' && Number(job?.heartbeatAt || job?.updatedAt || job?.startedAt || 0) > 0 && now - Number(job?.heartbeatAt || job?.updatedAt || job?.startedAt || 0) > 45_000 && !serviceWorkerControllerIds.includes(String(job?.id || '')));
    const badBundle = reviewJobs.filter((job) => ['queued', 'running', 'paused'].includes(String(job?.status || '')) && (job?.evidenceBundle?.status !== 'locked' || !/^[a-f0-9]{64}$/i.test(String(job?.evidenceBundle?.payloadSha256 || ''))));
    const paused = reviewJobs.filter((job) => String(job?.status || '') === 'paused');
    const reviewStatus = badBundle.length || staleRunning.length ? 'fail' : paused.length ? 'warn' : 'pass';
    const reviewDetail = badBundle.length ? `${badBundle.length} Final AI Review job(s) have no valid locked evidence bundle.` : staleRunning.length ? `${staleRunning.length} running Final AI Review job(s) are stale and need manual recovery.` : paused.length ? `${paused.length} Final AI Review job(s) are paused; Continue is required.` : 'No Final AI Review integrity issue was found.';
    checks.push(diagnosticCheck('review_integrity', 'Final AI Review integrity', reviewStatus, reviewDetail, true, { paused: paused.length, stale: staleRunning.length, missingBundle: badBundle.length }));

    const lastAudit = auditList?.[0] || null;
    checks.push(diagnosticCheck('audit_ledger', 'Audit ledger', auditList && auditList.length ? 'pass' : 'not_run', auditList && auditList.length ? `${auditList.length} local audit event(s) are available; latest action: ${lastAudit?.action || 'recorded'}.` : 'No Phase A.2 audit event has been recorded yet.', true, { count: auditList?.length || 0 }));

    const latestCheckpoint = Array.isArray(checkpoints) ? checkpoints[0] : null;
    const verification = checkpointVerification || (latestCheckpoint?.verification ? { valid: latestCheckpoint.verification.valid, errors: latestCheckpoint.verification.errors || [] } : null);
    const checkpointStatus = !latestCheckpoint ? 'not_run' : verification?.valid === true ? 'pass' : 'fail';
    const checkpointDetail = !latestCheckpoint ? 'No verified local checkpoint exists yet. Create one before risky changes.' : verification?.valid === true ? `Latest checkpoint “${latestCheckpoint.label || 'unnamed'}” passed hash verification.` : `Latest checkpoint could not be verified: ${(verification?.errors || ['unknown verification failure']).join(' ')}`;
    checks.push(diagnosticCheck('recovery_checkpoint', 'Recovery checkpoint', checkpointStatus, checkpointDetail, true, { checkpointId: latestCheckpoint?.id || null }));

    const connectionVerification = aiSettings?.connectionVerification || {};
    const provider = String(aiSettings?.aiProvider || aiSettings?.cloudProvider || (aiSettings?.aiRunMode === 'local' ? 'ollama' : '')).trim();
    const route = `${String(aiSettings?.aiRunMode || 'cloud')}:${provider || 'unknown'}`;
    const keyedProviderState = connectionVerification?.[route] || null;
    const providerState = keyedProviderState || (connectionVerification?.status ? connectionVerification : null);
    const providerStatus = !provider ? 'not_run' : providerState?.status === 'verified' ? 'pass' : providerState?.status === 'failed' ? 'fail' : 'warn';
    const providerDetail = !provider ? 'No active AI route is configured.' : providerState?.status === 'verified' ? `${provider} is verified for the saved route.` : providerState?.status === 'failed' ? `${provider} last failed: ${String(providerState.reason || providerState.message || 'unknown error')}` : `${provider} is not verified for the active route.`;
    checks.push(diagnosticCheck('ai_provider', 'AI provider route', providerStatus, providerDetail, false));

    const placesTest = places?.lastTest || null;
    const placesStatus = places?.enabled !== true ? 'not_run' : !places?.hasApiKey && !places?.apiKey ? 'warn' : placesTest?.status === 'verified' ? 'pass' : placesTest?.status === 'failed' ? 'fail' : 'warn';
    const placesDetail = placesStatus === 'pass' ? 'Google Places API is test-verified.' : placesStatus === 'fail' ? `Google Places API failed: ${String(placesTest?.message || 'unknown error')}` : places?.enabled ? 'Google Places API is not test-verified.' : 'Google Places verification is not enabled.';
    checks.push(diagnosticCheck('google_places', 'Google Places verification', placesStatus, placesDetail, false));

    const migrationStatus = Array.isArray(migrations) && migrations.length ? 'pass' : 'warn';
    checks.push(diagnosticCheck('migration_ledger', 'Migration ledger', migrationStatus, migrationStatus === 'pass' ? `${migrations.length} migration ledger entry/entries are present.` : 'No local migration entry was found.', true));

    const onlineStatus = online === false ? 'fail' : 'pass';
    checks.push(diagnosticCheck('network', 'Network readiness', onlineStatus, online === false ? 'Browser reports offline. New provider calls are blocked; queued work is preserved.' : 'Browser reports online. Provider calls may still fail for endpoint, credential, quota, or service reasons.', true));

    const required = checks.filter((check) => check.required);
    const healthy = required.length > 0 && required.every((check) => check.status === 'pass');
    const failed = checks.filter((check) => check.status === 'fail').length;
    const warnings = checks.filter((check) => check.status === 'warn' || check.status === 'not_run').length;
    return {
      version: VERSION,
      generatedAt: isoNow(now),
      overall: healthy ? 'healthy' : failed ? 'needs_attention' : 'not_ready',
      healthy,
      failed,
      warnings,
      checks
    };
  }

  globalThis.MapsSeoPhaseA2 = Object.freeze({
    VERSION,
    AUDIT_LEDGER_KEY,
    CHECKPOINTS_KEY,
    AI_BUDGET_POLICY_KEY,
    AI_USAGE_LEDGER_KEY,
    EXPORT_MANIFEST_KEY,
    MAX_AUDIT_EVENTS,
    MAX_CHECKPOINTS,
    redactSensitive,
    stableStringify,
    sha256Hex,
    createAuditEvent,
    checkpointContentSummary,
    buildRecoveryCheckpoint,
    verifyRecoveryCheckpoint,
    buildExportManifest,
    diffExportManifests,
    normalizeBudgetPolicy,
    summarizeAiUsage,
    canStartBatchReview,
    estimateUsageFromText,
    diagnostics
  });
})();
