/*
 * Research dataset foundation — v9.5.8.4
 *
 * This module holds immutable, source-aware research records in extension
 * storage until the server-owned provider adapter is released. It never calls
 * a provider and it never accepts browser-entered metrics as measured data.
 */
;(() => {
  const VERSION = '1.0.0';
  const STORE_KEY = 'mapsSeoResearchDatasetStoreV9584';
  // B0 §C.3.2: export the server-owned-adapter origin as a shared constant
  // so future edge functions (B1+) import it instead of hardcoding the
  // magic string. Any server-owned adapter MUST use this exact value as
  // serverAttestation.origin when calling appendServerOwnedResult.
  const SERVER_OWNED_ADAPTER_ORIGIN = 'server-owned-adapter';
  const RECORD_TYPES = Object.freeze([
    'ProviderConnection', 'ResearchRun', 'ProviderQuery', 'SERPSnapshot',
    'KeywordMetric', 'SearchConsoleMetric', 'CompetitorCandidate',
    'ApprovedCompetitor', 'CompetitorProfile', 'BacklinkSnapshot',
    'KeywordCluster', 'PageTarget'
  ]);
  const RESULT_RECORD_TYPES = Object.freeze([
    'SERPSnapshot', 'KeywordMetric', 'SearchConsoleMetric',
    'CompetitorCandidate', 'CompetitorProfile', 'BacklinkSnapshot'
  ]);
  const MODULES = Object.freeze(['backlinks', 'serp', 'keywords', 'localMarket']);
  const STATUS = Object.freeze(['queued', 'running', 'completed', 'partial', 'failed', 'cancelled', 'saved', 'approved', 'proposed']);
  const REQUIRED = Object.freeze({
    ProviderConnection: ['provider', 'connectionStatus'],
    ResearchRun: ['leadId', 'provider', 'requestedModules', 'requestedAt', 'status'],
    ProviderQuery: ['provider', 'queryType', 'status'],
    SERPSnapshot: ['leadId', 'researchRunId', 'query', 'capturedAt'],
    KeywordMetric: ['leadId', 'researchRunId', 'keyword', 'database', 'fetchedAt'],
    SearchConsoleMetric: ['leadId', 'property', 'query', 'page', 'startDate', 'endDate', 'fetchedAt'],
    CompetitorCandidate: ['leadId', 'researchRunId', 'domain', 'sourceSerpSnapshotId'],
    ApprovedCompetitor: ['leadId', 'candidateId', 'approvalStatus'],
    CompetitorProfile: ['leadId', 'competitorId', 'profiledAt'],
    BacklinkSnapshot: ['leadId', 'researchRunId', 'target', 'capturedAt'],
    KeywordCluster: ['leadId', 'name', 'approvalStatus', 'keywordMetricIds'],
    PageTarget: ['leadId', 'targetUrl', 'approvalStatus']
  });
  const uuid = () => {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16); globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    }
    throw new Error('Secure UUID generation is unavailable.');
  };
  const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
  const object = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const iso = (value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(String(value || '')) && Number.isFinite(Date.parse(String(value)));
  const stable = (value) => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  };
  const sha256 = async (value) => {
    if (!globalThis.crypto?.subtle) throw new Error('Secure SHA-256 is unavailable. Research snapshots cannot be accepted.');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof value === 'string' ? value : stable(value)));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  };
  const hasCredentialField = (value) => {
    if (!value || typeof value !== 'object') return false;
    return Object.entries(value).some(([key, nested]) => /(?:api[_-]?key|secret|token|password|authorization|credential|login)/i.test(key) || hasCredentialField(nested));
  };
  const emptyStore = () => ({ version: VERSION, records: [], rawSnapshots: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

  function createRecord(type, fields = {}, now = new Date().toISOString()) {
    if (!RECORD_TYPES.includes(String(type || ''))) throw new Error(`Unknown research dataset record type: ${String(type || '(missing)')}.`);
    const record = {
      ...clone(fields),
      id: fields.id || uuid(),
      type,
      contractVersion: fields.contractVersion || VERSION,
      schemaVersion: Number(fields.schemaVersion || 1),
      createdAt: fields.createdAt || now,
      updatedAt: fields.updatedAt || now,
      status: fields.status || 'proposed',
      source: fields.source || { system:'research-dataset-foundation', provenance:'unmeasured' }
    };
    const check = validateRecord(record, type);
    if (!check.valid) throw new Error(`Invalid ${type}: ${check.errors.join(' ')}`);
    return record;
  }

  function validateRecord(record, expectedType = '') {
    const errors = [];
    if (!object(record)) return { valid:false, errors:['Research dataset record must be an object.'] };
    const type = String(expectedType || record.type || '');
    if (!RECORD_TYPES.includes(type)) errors.push(`Unknown research dataset record type: ${type || '(missing)'}.`);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(record.id || ''))) errors.push('Research dataset record id must be an RFC 4122 v4 UUID.');
    if (record.type !== type) errors.push('Research dataset record type does not match expected type.');
    if (String(record.contractVersion || '') !== VERSION) errors.push(`Research dataset contractVersion must be ${VERSION}.`);
    if (!Number.isInteger(Number(record.schemaVersion)) || Number(record.schemaVersion) < 1) errors.push('Research dataset schemaVersion must be a positive integer.');
    if (!iso(record.createdAt) || !iso(record.updatedAt)) errors.push('Research dataset timestamps must be ISO-8601.');
    for (const field of REQUIRED[type] || []) {
      const value = record[field];
      if (Array.isArray(value) ? value.length === 0 : value === null || value === undefined || value === '') errors.push(`${field} is required.`);
    }
    if (type === 'ResearchRun') {
      if (!Array.isArray(record.requestedModules) || record.requestedModules.some((module) => !MODULES.includes(module))) errors.push('ResearchRun requestedModules must use supported research modules.');
      if (!STATUS.includes(String(record.status || ''))) errors.push('ResearchRun status is invalid.');
    }
    if (type === 'ProviderConnection' && hasCredentialField(record)) errors.push('ProviderConnection metadata must never contain credentials.');
    if (RESULT_RECORD_TYPES.includes(type) && !String(record.rawSnapshotId || '').trim()) errors.push(`${type} must reference an immutable rawSnapshotId.`);
    return { valid: errors.length === 0, errors };
  }

  async function readStore() {
    const stored = await chrome.storage.local.get(STORE_KEY);
    const candidate = stored?.[STORE_KEY];
    if (!object(candidate)) return emptyStore();
    return {
      version: String(candidate.version || VERSION),
      records: Array.isArray(candidate.records) ? candidate.records.map(clone) : [],
      rawSnapshots: Array.isArray(candidate.rawSnapshots) ? candidate.rawSnapshots.map(clone) : [],
      createdAt: candidate.createdAt || new Date().toISOString(),
      updatedAt: candidate.updatedAt || new Date().toISOString()
    };
  }
  async function writeStore(store) {
    const next = { ...store, version: VERSION, updatedAt:new Date().toISOString() };
    await chrome.storage.local.set({ [STORE_KEY]: next });
    return next;
  }

  async function appendServerOwnedResult({ serverAttestation = {}, records = [], rawSnapshots = [] } = {}) {
    const origin = String(serverAttestation?.origin || '');
    const runId = String(serverAttestation?.researchRunId || '');
    if (origin !== SERVER_OWNED_ADAPTER_ORIGIN || !runId) throw new Error('Research datasets may be appended only by a server-owned adapter with a researchRunId.');
    if (!Array.isArray(records) || !records.length) throw new Error('A completed server result must contain immutable research records.');
    if (hasCredentialField({ records, rawSnapshots, serverAttestation })) throw new Error('Research dataset records must never contain provider credentials.');

    const store = await readStore();
    const normalizedSnapshots = [];
    for (const snapshot of rawSnapshots) {
      if (!object(snapshot) || !object(snapshot.payload)) throw new Error('Each raw research snapshot must include a structured payload.');
      const payload = clone(snapshot.payload);
      const payloadSha256 = await sha256(payload);
      const normalized = {
        id: String(snapshot.id || uuid()),
        researchRunId: String(snapshot.researchRunId || runId),
        provider: String(snapshot.provider || ''),
        capturedAt: String(snapshot.capturedAt || new Date().toISOString()),
        payloadSha256,
        payload,
        source: clone(snapshot.source || { system: SERVER_OWNED_ADAPTER_ORIGIN })
      };
      if (!normalized.provider || !iso(normalized.capturedAt)) throw new Error('Raw snapshot provider and capturedAt are required.');
      const previous = store.rawSnapshots.find((entry) => entry.id === normalized.id);
      if (previous && stable(previous) !== stable(normalized)) throw new Error(`Immutable raw snapshot collision: ${normalized.id}.`);
      if (!previous) normalizedSnapshots.push(normalized);
    }
    const availableSnapshots = new Set([...store.rawSnapshots, ...normalizedSnapshots].map((snapshot) => String(snapshot.id)));
    const normalizedRecords = records.map((record) => {
      const normalized = createRecord(record?.type, { ...record, researchRunId: record?.researchRunId || (record?.type === 'ResearchRun' ? undefined : runId) });
      if (RESULT_RECORD_TYPES.includes(normalized.type) && !availableSnapshots.has(String(normalized.rawSnapshotId))) throw new Error(`${normalized.type} references an unknown immutable raw snapshot.`);
      return normalized;
    });
    const run = normalizedRecords.find((record) => record.type === 'ResearchRun' && record.id === runId) || store.records.find((record) => record.type === 'ResearchRun' && record.id === runId);
    if (!run) throw new Error('A server-owned result must append or reference its immutable ResearchRun record.');
    const appended = [];
    for (const record of normalizedRecords) {
      const previous = store.records.find((entry) => entry.id === record.id);
      if (previous && stable(previous) !== stable(record)) throw new Error(`Immutable research record collision: ${record.id}.`);
      if (!previous) appended.push(record);
    }
    const next = await writeStore({ ...store, records:[...store.records, ...appended], rawSnapshots:[...store.rawSnapshots, ...normalizedSnapshots] });
    return { appendedRecords: appended.length, appendedSnapshots: normalizedSnapshots.length, summary: summarizeStore(next, run.leadId || '') };
  }

  function summarizeStore(store, leadId = '') {
    const records = (store?.records || []).filter((record) => !leadId || String(record?.leadId || '') === String(leadId));
    const rawSnapshots = (store?.rawSnapshots || []).filter((snapshot) => !leadId || records.some((record) => String(record?.researchRunId || '') === String(snapshot?.researchRunId || '')));
    const count = (type) => records.filter((record) => record.type === type).length;
    const completedRuns = records.filter((record) => record.type === 'ResearchRun' && ['completed','partial'].includes(String(record.status || '')));
    const moduleStatus = (module, types) => {
      const resultCount = types.reduce((total, type) => total + count(type), 0);
      return resultCount ? 'measured' : 'unmeasured';
    };
    return {
      version: VERSION,
      leadId: String(leadId || ''),
      status: completedRuns.length ? 'dated-results-available' : 'no-dated-results',
      totalRecords: records.length,
      rawSnapshotCount: rawSnapshots.length,
      completedRunCount: completedRuns.length,
      latestCompletedAt: completedRuns.map((run) => String(run.completedAt || run.updatedAt || '')).filter(Boolean).sort().at(-1) || null,
      recordsByType: Object.fromEntries(RECORD_TYPES.map((type) => [type, count(type)])),
      modules: {
        backlinks: moduleStatus('backlinks', ['BacklinkSnapshot']),
        serp: moduleStatus('serp', ['SERPSnapshot']),
        keywords: moduleStatus('keywords', ['KeywordMetric','SearchConsoleMetric']),
        localMarket: moduleStatus('localMarket', ['SERPSnapshot'])
      },
      boundary: completedRuns.length
        ? 'Dated research records are present. Use their provider, database, device, locale, fetch date, cost, and raw snapshot reference before making a claim.'
        : 'No dated external research record is stored for this lead. Provider connections and scan observations are not a measurement.'
    };
  }
  async function getSummary(leadId = '') { return summarizeStore(await readStore(), leadId); }

  globalThis.MapsSeoResearchDatasetFoundationV9584 = Object.freeze({
    VERSION, STORE_KEY, RECORD_TYPES, RESULT_RECORD_TYPES, MODULES,
    SERVER_OWNED_ADAPTER_ORIGIN,
    createRecord, validateRecord, appendServerOwnedResult, getSummary,
    summarizeStore, readStore, stableStringify:stable
  });
})();
