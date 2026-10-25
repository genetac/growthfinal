const ALLOWED_CURRENCIES = new Set(['EUR', 'USD', 'GBP']);
const ALLOWED_LANGUAGES = new Set(['en', 'lt']);
const ALLOWED_TEMPLATES = new Set(['local-service', 'restaurant']);
const ALLOWED_STYLES = new Set(['clean', 'bold', 'warm']);
const ALLOWED_PROJECT_STATUS = new Set(['draft', 'review', 'approved', 'ready', 'published', 'archived']);
const ALLOWED_PROPOSAL_STATUS = new Set(['draft', 'sent', 'accepted', 'declined']);
const ALLOWED_EVIDENCE_STATES = new Set(['measured', 'observed', 'calculated', 'not-measured']);
const ALLOWED_FINDING_CATEGORIES = new Set(['seo','performance','gbp','review','geo','local','schema','content','trust','security','accessibility','analytics']);
const ALLOWED_FINDING_SEVERITIES = new Set(['critical','high','medium','low','info','win']);
const ALLOWED_TASK_CATEGORIES = new Set(['SEO','Performance','Local','Conversion','AI Search','Accessibility','Analytics','Content','Trust','Schema','Security']);
const ALLOWED_TASK_PRIORITIES = new Set(['very-high','high','medium','low']);

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isString = value => typeof value === 'string';
const isIsoDate = value => isString(value) && !Number.isNaN(Date.parse(value));
const requireString = (errors, object, key, prefix) => { if (!isString(object[key])) errors.push(`${prefix}.${key} must be a string.`); };

export function validateBaseRecord(value, expectedType = '') {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Record must be an object.'] };
  for (const key of ['id','type','contractVersion','createdAt','updatedAt','status']) requireString(errors, value, key, 'BaseRecord');
  if (expectedType && value.type !== expectedType) errors.push(`Record.type must be ${expectedType}.`);
  if (value.contractVersion !== '1.0.0') errors.push('Record.contractVersion must be 1.0.0.');
  if (!Number.isInteger(value.schemaVersion) || value.schemaVersion < 1) errors.push('Record.schemaVersion must be a positive integer.');
  if (value.createdAt && !isIsoDate(value.createdAt)) errors.push('Record.createdAt must be ISO-8601.');
  if (value.updatedAt && !isIsoDate(value.updatedAt)) errors.push('Record.updatedAt must be ISO-8601.');
  if (!isObject(value.source)) errors.push('Record.source must be an object.');
  return { ok: errors.length === 0, errors };
}

export function validateUnifiedLead(value) {
  const errors = [...validateBaseRecord(value, 'Lead').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['name','address','phone','website','category','hours','mapsUrl','_mapsKey','city','description']) requireString(errors, value, key, 'Lead');
  if (!value.name?.trim()) errors.push('Lead.name is required.');
  if (value.rating !== null && (!Number.isFinite(value.rating) || value.rating < 1 || value.rating > 5)) errors.push('Lead.rating must be null or 1-5.');
  if (value.reviewCount !== null && (!Number.isInteger(value.reviewCount) || value.reviewCount < 0)) errors.push('Lead.reviewCount must be null or a non-negative integer.');
  if (!isObject(value.socialMedia)) errors.push('Lead.socialMedia must be an object.');
  return { ok: errors.length === 0, errors };
}

export function validateFinding(value) {
  const errors = [...validateBaseRecord(value, 'Finding').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['leadId','category','severity','title','description','reason','businessImpact','implementation','validation']) requireString(errors, value, key, 'Finding');
  if (!ALLOWED_FINDING_CATEGORIES.has(value.category)) errors.push('Finding.category is unsupported.');
  if (!ALLOWED_FINDING_SEVERITIES.has(value.severity)) errors.push('Finding.severity is unsupported.');
  if (!Array.isArray(value.evidenceIds) || value.evidenceIds.some(item => !isString(item))) errors.push('Finding.evidenceIds must be strings.');
  if (typeof value.aiReady !== 'boolean' || typeof value.completed !== 'boolean') errors.push('Finding.aiReady and completed must be booleans.');
  return { ok: errors.length === 0, errors };
}

export function validateTask(value) {
  const errors = [...validateBaseRecord(value, 'Task').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['leadId','category','title','problem','reason','businessImpact','implementation','validation','priority','aiAction','status','assignee']) requireString(errors, value, key, 'Task');
  if (!ALLOWED_TASK_CATEGORIES.has(value.category)) errors.push('Task.category is unsupported.');
  if (!ALLOWED_TASK_PRIORITIES.has(value.priority)) errors.push('Task.priority is unsupported.');
  if (!Array.isArray(value.findingIds) || value.findingIds.some(item => !isString(item))) errors.push('Task.findingIds must be strings.');
  if (!Number.isFinite(value.estimatedHours) || value.estimatedHours < 0) errors.push('Task.estimatedHours must be non-negative.');
  if (!Number.isFinite(value.revenuePotential) || value.revenuePotential < 0) errors.push('Task.revenuePotential must be non-negative.');
  return { ok: errors.length === 0, errors };
}

export function validateEvidence(value) {
  const errors = [...validateBaseRecord(value, 'EvidenceItem').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['leadId','evidenceType','evidenceState','capturedAt','sourceUrl','payloadSha256']) requireString(errors, value, key, 'Evidence');
  if (!ALLOWED_EVIDENCE_STATES.has(value.evidenceState)) errors.push('Evidence.evidenceState is unsupported.');
  if (!isObject(value.payload)) errors.push('Evidence.payload must be an object.');
  return { ok: errors.length === 0, errors };
}

export function validateDossier(value) {
  const errors = [...validateBaseRecord(value, 'UnifiedDossier').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['leadId','evidenceBundleId','evidenceBundleSha256','headline','executiveSummary','evidenceBoundary','generatedAt','generatorVersion']) requireString(errors, value, key, 'Dossier');
  errors.push(...validateUnifiedLead(value.lead).errors.map(error => `Dossier.lead: ${error}`));
  if (!Array.isArray(value.findings)) errors.push('Dossier.findings must be an array.');
  else value.findings.forEach((item, index) => validateFinding(item).errors.forEach(error => errors.push(`Dossier.findings[${index}]: ${error}`)));
  if (!Array.isArray(value.tasks)) errors.push('Dossier.tasks must be an array.');
  else value.tasks.forEach((item, index) => validateTask(item).errors.forEach(error => errors.push(`Dossier.tasks[${index}]: ${error}`)));
  return { ok: errors.length === 0, errors };
}

export function validateBusiness(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Business must be an object.'] };
  for (const key of ['id', 'name', 'category', 'city', 'website', 'phone', 'description', 'source', 'evidenceState', 'createdAt']) {
    if (!isString(value[key])) errors.push(`Business.${key} must be a string.`);
  }
  if (!value.name?.trim()) errors.push('Business.name is required.');
  if (!ALLOWED_EVIDENCE_STATES.has(value.evidenceState)) errors.push('Business.evidenceState must use a canonical evidence state.');
  if (value.createdAt && !isIsoDate(value.createdAt)) errors.push('Business.createdAt must be ISO-8601.');
  return { ok: errors.length === 0, errors };
}

export function validateWebsiteSpecification(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Website specification must be an object.'] };
  if (value.schemaVersion !== '1.0.0') errors.push('Unsupported website specification version.');
  if (!ALLOWED_TEMPLATES.has(value.template)) errors.push('Unsupported template.');
  if (!ALLOWED_STYLES.has(value.style)) errors.push('Unsupported visual style.');
  if (!/^#[0-9a-f]{6}$/i.test(value.accent || '')) errors.push('Accent must be a six-digit hex color.');
  if (!Array.isArray(value.services) || value.services.some(item => !isString(item))) errors.push('Services must be strings.');
  if (!Array.isArray(value.facts) || value.facts.some(item => !isString(item))) errors.push('Facts must be strings.');
  errors.push(...validateBusiness(value.business).errors);
  return { ok: errors.length === 0, errors };
}

export function validateProposal(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Proposal must be an object.'] };
  for (const key of ['id', 'businessId', 'packageName', 'notes', 'status', 'createdAt', 'updatedAt']) if (!isString(value[key])) errors.push(`Proposal.${key} must be a string.`);
  if (!ALLOWED_PROPOSAL_STATUS.has(value.status)) errors.push('Unsupported proposal status.');
  if (!ALLOWED_CURRENCIES.has(value.currency)) errors.push('Unsupported currency.');
  if (!Number.isFinite(value.price) || value.price < 0) errors.push('Proposal.price must be a non-negative number.');
  if (!Number.isFinite(value.recurringPrice) || value.recurringPrice < 0) errors.push('Proposal.recurringPrice must be a non-negative number.');
  if (!Array.isArray(value.scope) || value.scope.some(item => !isString(item))) errors.push('Proposal.scope must be strings.');
  return { ok: errors.length === 0, errors };
}

export function validateClientIntake(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Client intake must be an object.'] };
  for (const key of ['id','businessId','tagline','email','hours','address','primaryColor','contactName','notes','logoImage','coverImage','createdAt','updatedAt']) if (!isString(value[key])) errors.push(`ClientIntake.${key} must be a string.`);
  if (!Array.isArray(value.services) || value.services.some(item => !isString(item))) errors.push('ClientIntake.services must be strings.');
  if (!Array.isArray(value.facts) || value.facts.some(item => !isString(item))) errors.push('ClientIntake.facts must be strings.');
  if (typeof value.approved !== 'boolean') errors.push('ClientIntake.approved must be boolean.');
  if (value.primaryColor && !/^#[0-9a-f]{6}$/i.test(value.primaryColor)) errors.push('ClientIntake.primaryColor must be a six-digit hex color.');
  return { ok: errors.length === 0, errors };
}

export function validateWorkspaceSnapshot(value) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ['Workspace snapshot must be an object.'] };
  if (!['0.2.0','0.3.0','0.3.1','0.4.0','0.5.0','0.6.0'].includes(value.version)) errors.push('Unsupported workspace version.');
  if (!isString(value.workspaceId) || !/^[a-zA-Z0-9_-]{8,160}$/.test(value.workspaceId)) errors.push('Invalid workspaceId.');
  if (!Array.isArray(value.leads)) errors.push('Workspace.leads must be an array.');
  else value.leads.forEach((item, index) => validateBusiness(item).errors.forEach(error => errors.push(`leads[${index}]: ${error}`)));
  if (value.intakes !== undefined && !Array.isArray(value.intakes)) errors.push('Workspace.intakes must be an array.');
  else if (Array.isArray(value.intakes)) value.intakes.forEach((item, index) => validateClientIntake(item).errors.forEach(error => errors.push(`intakes[${index}]: ${error}`)));
  if (!Array.isArray(value.projects)) errors.push('Workspace.projects must be an array.');
  else value.projects.forEach((item, index) => {
    if (!isObject(item)) errors.push(`projects[${index}] must be an object.`);
    else {
      if (!ALLOWED_PROJECT_STATUS.has(item.status)) errors.push(`projects[${index}] has unsupported status.`);
      validateWebsiteSpecification(item.specification).errors.forEach(error => errors.push(`projects[${index}]: ${error}`));
    }
  });
  if (!Array.isArray(value.proposals)) errors.push('Workspace.proposals must be an array.');
  else value.proposals.forEach((item, index) => validateProposal(item).errors.forEach(error => errors.push(`proposals[${index}]: ${error}`)));
  if (Array.isArray(value.findings)) value.findings.forEach((item, index) => validateFinding(item).errors.forEach(error => errors.push(`findings[${index}]: ${error}`)));
  if (Array.isArray(value.tasks)) value.tasks.forEach((item, index) => validateTask(item).errors.forEach(error => errors.push(`tasks[${index}]: ${error}`)));
  if (Array.isArray(value.dossiers)) value.dossiers.forEach((item, index) => validateDossier(item).errors.forEach(error => errors.push(`dossiers[${index}]: ${error}`)));
  if (!isObject(value.settings)) errors.push('Workspace.settings must be an object.');
  else {
    if (!ALLOWED_CURRENCIES.has(value.settings.currency)) errors.push('Unsupported settings currency.');
    if (!ALLOWED_LANGUAGES.has(value.settings.language)) errors.push('Unsupported settings language.');
  }
  return { ok: errors.length === 0, errors };
}
export function assertWorkspaceSnapshot(value) { const result = validateWorkspaceSnapshot(value); if (!result.ok) throw new Error(result.errors.join(' ')); return value; }
export const CONTRACT_VERSION = '1.0.0';
export const CANONICAL_EVIDENCE_STATES = Object.freeze([...ALLOWED_EVIDENCE_STATES]);

// Canonical growth architecture validators (v9.19.0 foundation)
const ALLOWED_PROVENANCE = new Set(['direct-observation','google-first-party','first-party-measured','external-dataset','owner-reported','calculated','ai-inference','unknown']);
const ALLOWED_QUALITY = new Set(['verified','supported','suggested','unknown','conflicted']);

export function validateEvidenceClaim(value) {
  const errors = [...validateBaseRecord(value, 'EvidenceClaim').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['businessId','field','provenance','qualityState','provider','sourceUrl','observedAt','note']) requireString(errors, value, key, 'EvidenceClaim');
  if (!ALLOWED_PROVENANCE.has(value.provenance)) errors.push('EvidenceClaim.provenance is unsupported.');
  if (!ALLOWED_QUALITY.has(value.qualityState)) errors.push('EvidenceClaim.qualityState is unsupported.');
  if (!Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 100) errors.push('EvidenceClaim.confidence must be 0-100.');
  if (!isObject(value.confidenceComponents)) errors.push('EvidenceClaim.confidenceComponents must be an object.');
  if (!Array.isArray(value.evidenceIds) || value.evidenceIds.some(item => !isString(item))) errors.push('EvidenceClaim.evidenceIds must be strings.');
  if (!isObject(value.scope)) errors.push('EvidenceClaim.scope must be an object.');
  if (!isString(value.payloadHash)) errors.push('EvidenceClaim.payloadHash must be a string.');
  if (!isString(value.supersededBy)) errors.push('EvidenceClaim.supersededBy must be a string.');
  return { ok: errors.length === 0, errors };
}

export function validateBusinessDigitalTwin(value) {
  const errors = [...validateBaseRecord(value, 'BusinessDigitalTwin').errors];
  if (!isObject(value)) return { ok: false, errors };
  requireString(errors, value, 'businessId', 'BusinessDigitalTwin');
  if (!isObject(value.identity)) errors.push('BusinessDigitalTwin.identity must be an object.');
  if (!isObject(value.executionGraph)) errors.push('BusinessDigitalTwin.executionGraph must be an object.');
  if (!Array.isArray(value.evidenceClaimIds)) errors.push('BusinessDigitalTwin.evidenceClaimIds must be an array.');
  return { ok: errors.length === 0, errors };
}

export function validateGrowthAction(value) {
  const errors = [...validateBaseRecord({ ...value, status: value?.status || 'draft' }, 'GrowthAction').errors];
  if (!isObject(value)) return { ok: false, errors };
  for (const key of ['businessId','objective','actionType','target','reason','approvalPolicy','executionConnector','idempotencyKey','status']) requireString(errors, value, key, 'GrowthAction');
  if (!Array.isArray(value.evidenceClaimIds)) errors.push('GrowthAction.evidenceClaimIds must be an array.');
  if (!Array.isArray(value.dependencies)) errors.push('GrowthAction.dependencies must be an array.');
  if (typeof value.reversible !== 'boolean') errors.push('GrowthAction.reversible must be boolean.');
  return { ok: errors.length === 0, errors };
}
